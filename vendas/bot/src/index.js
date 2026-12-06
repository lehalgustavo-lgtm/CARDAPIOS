// Bot de WhatsApp: aborda leads, faz follow-up, responde conversas sozinho e,
// depois do pagamento, atende o restaurante e muda o cardápio dele no site.
// Uso: npm start  (na primeira vez, escaneie o QR code: o bot entra como um "WhatsApp Web" do número)
import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  Browsers,
} from "@whiskeysockets/baileys";
import qrcode from "qrcode-terminal";
import pino from "pino";
import * as E from "./estado.js";
import { decidir, pareceOptout } from "./agente.js";
import { atender, pareceConfirmacao } from "./atendimento.js";
import { aplicar, validar } from "./cardapio.js";
import * as GH from "./github.js";

const config = E.carregarConfig();
const L = config.limites;
const FUSO = config.fuso_horario || "America/Sao_Paulo";
const DONO = E.soDigitos(config.vendedor.whatsapp_dono);

let sock = null;
let agendadorRodando = false;
const enviadasPeloBot = new Set(); // ids de mensagens que o próprio bot mandou
const esperas = new Map(); // telefone -> timer (agrupa mensagens seguidas do cliente)
const ocupados = new Set(); // telefones com resposta sendo gerada

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const aleatorio = (min, max) => min + Math.random() * (max - min);

function agora() {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: FUSO, hour: "numeric", hourCycle: "h23", weekday: "short" })
      .formatToParts(new Date())
      .map((x) => [x.type, x.value]),
  );
  const dia = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday);
  return { hora: Number(p.hour), dia };
}

function emHorarioComercial() {
  const { hora, dia } = agora();
  return L.dias_semana.includes(dia) && hora >= L.horario_inicio && hora < L.horario_fim;
}

// Acha o contato por telefone ou pelo JID que o WhatsApp devolveu (números antigos sem o 9).
function acharContato(digitos) {
  const cs = E.estadoAtual().contatos;
  return cs[digitos] ?? Object.values(cs).find((c) => E.soDigitos(c.jid) === digitos);
}

async function enviar(jid, textos) {
  for (const texto of textos) {
    await sock.presenceSubscribe(jid).catch(() => {});
    await sock.sendPresenceUpdate("composing", jid).catch(() => {});
    await dormir(Math.min(2000 + texto.length * 45, 9000));
    await sock.sendPresenceUpdate("paused", jid).catch(() => {});
    const r = await sock.sendMessage(jid, { text: texto });
    if (r?.key?.id) enviadasPeloBot.add(r.key.id);
    await dormir(aleatorio(1200, 3000));
  }
}

async function avisarDono(texto) {
  if (!DONO) return;
  try {
    await enviar(`${DONO}@s.whatsapp.net`, [texto]);
  } catch (e) {
    E.log("Falha ao avisar o dono:", e.message);
  }
}

// Envia a decisão do agente e aplica a ação (opt-out, passar para humano...).
async function executar(c, d) {
  if (d.mensagens.length) {
    await enviar(c.jid, d.mensagens);
    for (const m of d.mensagens) E.registrar(c, "eu", m);
  }
  c.etapa = d.etapa;
  if (d.acao === "optout") E.marcarOptout(c.telefone);
  if (d.acao === "perdido") c.etapa = "perdido";
  if (d.acao === "passar_para_humano" || d.etapa === "fechamento") {
    c.etapa = "humano";
    c.resumo_para_dono = d.resumo_para_dono;
    await avisarDono(
      `🔔 Lead para você assumir: ${c.lead.nome} (wa.me/${E.soDigitos(c.jid)})\n\n${d.resumo_para_dono || "(sem resumo)"}\n\nO bot parou de responder esse contato.`,
    );
  }
  E.salvar();
  E.log(`[${c.lead.nome}] etapa=${c.etapa} acao=${d.acao} enviou=${d.mensagens.length}`);
}

// ---------- prospecção ativa ----------
function followupPendente() {
  const prazo = L.followup_apos_dias * 24 * 3600 * 1000;
  return Object.values(E.estadoAtual().contatos).find(
    (c) =>
      c.etapa === "abordado" &&
      !c.ultima_resposta &&
      c.followups < L.max_followups &&
      Date.now() - new Date(c.ultimo_envio).getTime() > prazo,
  );
}

function encerrarSemResposta() {
  const prazo = L.followup_apos_dias * 24 * 3600 * 1000;
  for (const c of Object.values(E.estadoAtual().contatos)) {
    if (
      c.etapa === "abordado" &&
      !c.ultima_resposta &&
      c.followups >= L.max_followups &&
      Date.now() - new Date(c.ultimo_envio).getTime() > prazo
    ) {
      c.etapa = "perdido";
      E.log(`[${c.lead.nome}] sem resposta após follow-up: perdido`);
    }
  }
}

// Últimas primeiras mensagens enviadas a outros leads: a IA evita repetir (mensagens iguais em massa viram spam).
function aberturasRecentes(exceto) {
  return Object.values(E.estadoAtual().contatos)
    .filter((c) => c.telefone !== exceto && c.historico[0]?.de === "eu")
    .sort((a, b) => b.historico[0].em.localeCompare(a.historico[0].em))
    .slice(0, 5)
    .map((c) => {
      const fim = c.historico.findIndex((m) => m.de !== "eu");
      return c.historico.slice(0, fim === -1 ? undefined : fim).map((m) => m.texto).join(" ").slice(0, 400);
    });
}

async function passoDoAgendador() {
  if (!emHorarioComercial()) return 5 * 60 * 1000;
  const estrategia = E.carregarEstrategia(); // relê a cada envio: edições valem na hora
  encerrarSemResposta();

  const fu = followupPendente();
  if (fu) {
    const d = await decidir({ config, estrategia, contato: fu, tarefa: "followup" });
    fu.followups += 1;
    await executar(fu, d);
    return aleatorio(L.intervalo_min_seg, L.intervalo_max_seg) * 1000;
  }

  if (E.enviosHoje(FUSO) >= L.novos_contatos_por_dia) return 15 * 60 * 1000;

  const [lead] = E.proximosLeads();
  if (!lead) return 15 * 60 * 1000;

  const tel = E.soDigitos(lead.telefone);
  const c = E.criarContato(lead);
  const [resultado] = (await sock.onWhatsApp(`${tel}@s.whatsapp.net`)) ?? [];
  if (!resultado?.exists) {
    c.etapa = "sem_whatsapp";
    E.salvar();
    E.log(`[${lead.nome}] ${tel} não tem WhatsApp: pulado`);
    return 5000;
  }
  c.jid = resultado.jid;
  let d;
  try {
    d = await decidir({ config, estrategia, contato: c, tarefa: "abordagem", recentes: aberturasRecentes(tel) });
  } catch (e) {
    delete E.estadoAtual().contatos[tel]; // volta para a fila; tenta de novo mais tarde
    throw e;
  }
  E.contarEnvioNovo(FUSO);
  await executar(c, { ...d, etapa: "abordado", acao: "nenhuma" });
  return aleatorio(L.intervalo_min_seg, L.intervalo_max_seg) * 1000;
}

async function agendador() {
  if (agendadorRodando) return;
  agendadorRodando = true;
  E.log("Agendador iniciado.");
  while (true) {
    let espera = 60_000;
    try {
      if (sock?.user) espera = await passoDoAgendador();
    } catch (e) {
      E.log("Erro no agendador:", e.message);
      espera = 2 * 60 * 1000;
    }
    await dormir(espera);
  }
}

// ---------- mensagens recebidas ----------
function textoDa(m) {
  const msg = m.message ?? {};
  return (
    msg.conversation ||
    msg.extendedTextMessage?.text ||
    msg.imageMessage?.caption ||
    msg.videoMessage?.caption ||
    (msg.audioMessage && "[o cliente mandou um áudio, que você não consegue ouvir]") ||
    (msg.imageMessage && "[o cliente mandou uma imagem]") ||
    (msg.documentMessage && "[o cliente mandou um documento]") ||
    (msg.stickerMessage && "[figurinha]") ||
    ""
  );
}

function telefoneDa(key) {
  for (const j of [key.remoteJid, key.remoteJidAlt]) {
    if (j?.endsWith("@s.whatsapp.net")) return E.soDigitos(j.split("@")[0].split(":")[0]);
  }
  return null;
}

async function responder(tel) {
  if (ocupados.has(tel)) {
    // Chegou mensagem nova enquanto respondia: tenta de novo logo depois.
    esperas.set(tel, setTimeout(() => responder(tel), 10_000));
    return;
  }
  const c = acharContato(tel);
  if (!c || ["humano", "optout", "sem_whatsapp"].includes(c.etapa)) return;
  ocupados.add(tel);
  try {
    if (c.etapa === "cliente") {
      await atenderCliente(c);
    } else {
      const d = await decidir({ config, estrategia: E.carregarEstrategia(), contato: c, tarefa: "resposta" });
      await executar(c, d);
    }
  } catch (e) {
    E.log(`[${c.lead.nome}] erro ao responder:`, e.message);
    c.etapa = "humano";
    E.salvar();
    const ultima = [...c.historico].reverse().find((m) => m.de === "cliente")?.texto ?? "";
    await avisarDono(
      `⚠️ O bot não conseguiu responder ${c.lead.nome} (wa.me/${E.soDigitos(c.jid)}) e passou para você.\nÚltima mensagem: "${ultima}"\nMotivo: ${e.message}`,
    );
  } finally {
    ocupados.delete(tel);
  }
}

async function aoReceber({ messages, type }) {
  if (type !== "notify") return;
  for (const m of messages) {
    const jid = m.key.remoteJid ?? "";
    if (jid.endsWith("@g.us") || jid === "status@broadcast" || jid.endsWith("@newsletter")) continue;
    const tel = telefoneDa(m.key);
    if (!tel) continue;
    const texto = textoDa(m).trim();
    if (!texto) continue;

    // Comandos seus: mandados do seu WhatsApp pessoal para o número do bot,
    // ou na conversa "Mensagem para mim", se o bot roda no seu próprio número.
    const meu = E.soDigitos((sock.user?.id || "").split(":")[0].split("@")[0]);
    const doDono = (!m.key.fromMe && DONO && tel === DONO) || (m.key.fromMe && tel === meu && !enviadasPeloBot.has(m.key.id));
    if (doDono && !acharContato(tel)) {
      if (COMANDO.test(texto) || !m.key.fromMe) await comandoDoDono(texto);
      continue;
    }

    const c = acharContato(tel);
    if (!c) continue; // só conversa com quem o próprio bot abordou (suas outras conversas ficam intocadas)

    if (m.key.fromMe) {
      // Mensagem enviada por você pelo celular: o humano assumiu esse contato.
      if (!enviadasPeloBot.has(m.key.id) && c.etapa !== "humano") {
        E.registrar(c, "eu", texto);
        c.etapa = "humano";
        E.salvar();
        E.log(`[${c.lead.nome}] você respondeu pelo celular: bot pausado para esse contato`);
      }
      continue;
    }

    c.jid = c.jid ?? `${tel}@s.whatsapp.net`;
    E.registrar(c, "cliente", texto);
    E.salvar();
    E.log(`[${c.lead.nome}] cliente: ${texto.slice(0, 80)}`);

    if (c.etapa === "optout") continue;
    if (c.etapa === "humano") {
      continue; // você está cuidando; o bot fica quieto
    }
    if (c.etapa !== "cliente" && pareceOptout(texto)) {
      clearTimeout(esperas.get(tel));
      const despedida = "Tudo bem, desculpe o incômodo! Não vou mais te mandar mensagens. Sucesso para vocês.";
      await enviar(c.jid, [despedida]);
      E.registrar(c, "eu", despedida);
      E.marcarOptout(tel);
      E.salvar();
      E.log(`[${c.lead.nome}] opt-out`);
      continue;
    }

    // Espera o cliente terminar de digitar (várias mensagens seguidas viram uma resposta só).
    clearTimeout(esperas.get(tel));
    esperas.set(tel, setTimeout(() => responder(tel), L.espera_antes_de_responder_seg * 1000));
  }
}

// ---------- clientes (depois do pagamento) ----------
const ultimaDoCliente = (c) => [...c.historico].reverse().find((m) => m.de === "cliente")?.texto ?? "";

async function falar(c, textos) {
  if (!textos.length) return;
  await enviar(c.jid, textos);
  for (const t of textos) E.registrar(c, "eu", t);
  E.salvar();
}

async function passarClienteParaHumano(c, motivo) {
  c.etapa = "humano";
  E.salvar();
  await avisarDono(
    `🔔 Cliente precisa de você: ${c.lead.nome} (wa.me/${E.soDigitos(c.jid)})\n\n${motivo}\n\nO bot parou de responder. Para devolver: voltar ${E.soDigitos(c.jid)}`,
  );
}

async function atenderCliente(c) {
  const url = c.cliente.url;
  if (c.cliente.pendente?.length && pareceConfirmacao(ultimaDoCliente(c))) return publicar(c);

  const { json } = await GH.lerCardapio(config, c.cliente.slug);
  const d = await atender({ config, contato: c, cardapio: json, url, ativacao: json.demo });

  if (d.acao === "passar_para_humano") {
    await falar(c, d.mensagens);
    return passarClienteParaHumano(c, d.resumo_para_dono || `Última mensagem: "${ultimaDoCliente(c)}"`);
  }
  if (d.acao === "publicar" && c.cliente.pendente?.length) return publicar(c);
  if (d.acao === "confirmar" && d.alteracoes.length) {
    const { resumo, erros } = aplicar(json, d.alteracoes);
    if (erros.length) {
      c.cliente.pendente = [];
      await falar(c, [`Só para eu acertar: ${erros.join("; ")}`]);
      return;
    }
    c.cliente.pendente = d.alteracoes;
    await falar(c, [...d.mensagens.slice(0, 1), `Vou mudar:\n• ${resumo.join("\n• ")}`, "Posso publicar?"]);
    return;
  }
  await falar(c, d.mensagens);
}

async function publicar(c) {
  const { slug, url } = c.cliente;
  const { json, sha } = await GH.lerCardapio(config, slug);
  const { novo, resumo, erros } = aplicar(json, c.cliente.pendente);
  if (erros.length) {
    c.cliente.pendente = [];
    await falar(c, [`Antes de publicar: ${erros.join("; ")}. Me fala de novo como fica?`]);
    return;
  }
  let ativou = false;
  if (novo.demo && c.cliente.pendente.some((a) => a.tipo === "mudar_info" && a.campo === "whatsapp")) {
    novo.demo = false;
    ativou = true;
    resumo.push("Cardápio ativado: os pedidos agora chegam no WhatsApp");
  }
  const problemas = validar(novo);
  if (problemas.length) {
    await falar(c, ["Vou conferir um detalhe aqui e já te retorno."]);
    return passarClienteParaHumano(c, `Não publiquei: o cardápio ficaria inválido (${problemas.join("; ")}).\nMudanças pedidas:\n• ${resumo.join("\n• ")}`);
  }

  await falar(c, ["Publicando agora, leva uns 2 minutinhos ⏳"]);
  const commit = await GH.gravarCardapio(config, slug, novo, sha, `${slug}: ${resumo.join("; ")} (pedido pelo WhatsApp)`);
  c.cliente.pendente = [];
  (c.cliente.alteracoes ??= []).push({ em: new Date().toISOString(), resumo });
  E.salvar();
  E.log(`[${c.lead.nome}] cardápio alterado: ${resumo.join("; ")}`);

  const ok = await GH.esperarPublicacao(config, commit);
  if (ok === false) {
    await falar(c, ["A publicação deu um probleminha. Já estou vendo e te aviso por aqui."]);
    return passarClienteParaHumano(c, `A publicação no GitHub falhou depois destas mudanças:\n• ${resumo.join("\n• ")}\nVeja a aba Actions do repositório.`);
  }
  const msgs = [ok ? `Pronto, já está no ar ✅ ${url}` : `Pronto, enviei ✅ Em 2 ou 3 minutos já aparece aqui: ${url}`];
  if (ativou) {
    msgs.push(`Os QR codes das mesas estão prontos para imprimir (4 por folha A4): ${url}mesas.html`);
    msgs.push("Cola um em cada mesa e pronto. Quando quiser mudar preço ou prato, é só me escrever aqui 🙂");
  } else if (novo.demo) {
    msgs.push("Para ativar os pedidos, só falta me dizer qual WhatsApp vai receber os pedidos.");
  }
  await falar(c, msgs);
  await avisarDono(`✏️ ${c.lead.nome} mudou o cardápio:\n• ${resumo.join("\n• ")}\n${url}`);
}

// ---------- seus comandos ----------
const COMANDO = /^\s*(pago|paga|pagou|voltar|parar|ajuda|comandos)\b/i;
const AJUDA = `Comandos (mande para este número):
• pago 19999999999 → o restaurante pagou: o bot confirma WhatsApp e mesas, ativa o cardápio e passa a atender as mudanças. Se o lead não tinha link de demonstração: pago 19999999999 nome-do-cardapio
• parar 19999999999 → o bot para de responder esse contato
• voltar 19999999999 → o bot volta a responder esse contato`;

function acharPorNumero(digitos) {
  if (digitos.length < 10) return null;
  const com55 = digitos.startsWith("55") ? digitos : "55" + digitos;
  const cs = Object.values(E.estadoAtual().contatos);
  return (
    acharContato(digitos) ||
    acharContato(com55) ||
    cs.find((c) => {
      const a = E.soDigitos(c.jid || c.telefone);
      return a.slice(-8) === com55.slice(-8) && a.slice(2, 4) === com55.slice(2, 4);
    })
  );
}

async function comandoDoDono(texto) {
  const [, cmdBruto, resto = ""] = texto.match(/^\s*(\S+)\s*(.*)$/s) || [];
  const cmd = (cmdBruto || "").toLowerCase();
  const partes = resto.split(/\s+/).filter(Boolean);
  const slugDado = partes.find((p) => /[a-z]/.test(p) && /^[a-z0-9-]+$/.test(p) && !p.startsWith("wa"));
  const numero = E.soDigitos(partes.filter((p) => p !== slugDado).join(""));
  const responderDono = (t) => avisarDono(t);

  if (!["pago", "paga", "pagou", "voltar", "parar"].includes(cmd)) return responderDono(AJUDA);
  let c = acharPorNumero(numero);

  if (cmd === "parar" || cmd === "voltar") {
    if (!c) return responderDono(`Não achei o contato ${numero || "(sem número)"}.`);
    c.etapa = cmd === "parar" ? "humano" : c.cliente ? "cliente" : "interessado";
    E.salvar();
    return responderDono(`${cmd === "parar" ? "⏸️ Bot parado" : "▶️ Bot de volta"} para ${c.lead.nome}.`);
  }

  // pago
  if (!config.github?.token) return responderDono("Falta conectar o GitHub (token) para eu editar os cardápios. Rode o instalador de novo.");
  if (!c && !slugDado) return responderDono(`Não achei o contato ${numero || "(sem número)"}. Mande: pago 19999999999 nome-do-cardapio`);
  const slug = slugDado || (c.lead.demo ? new URL(c.lead.demo).pathname.split("/").filter(Boolean).pop() : null);
  if (!slug) return responderDono(`${c.lead.nome} não tem link de demonstração na lista. Mande: pago ${numero} nome-do-cardapio`);
  let json;
  try {
    ({ json } = await GH.lerCardapio(config, slug));
  } catch (e) {
    return responderDono(`Não consegui abrir o cardápio "${slug}": ${e.message}`);
  }
  if (!c) {
    const tel = numero.startsWith("55") ? numero : "55" + numero;
    c = E.criarContato({ nome: json.nome, telefone: tel, demo: GH.urlDoCardapio(config, slug) });
    c.jid = `${tel}@s.whatsapp.net`;
  }
  c.cliente = { slug, url: GH.urlDoCardapio(config, slug), desde: new Date().toISOString(), pendente: [], alteracoes: [] };
  c.etapa = "cliente";
  E.salvar();

  const msgs = [`Pagamento confirmado, muito obrigado! 🎉 Bem-vindos à ${config.vendedor.empresa}.`];
  if (json.demo) {
    msgs.push(
      `Para deixar o cardápio da ${json.nome} valendo, me confirma 2 coisas:\n1. Qual WhatsApp vai receber os pedidos?${json.whatsapp ? ` (hoje está ${json.whatsapp})` : ""} De preferência o celular que fica no caixa.\n2. Quantas mesas vocês têm?`,
    );
    msgs.push("E se quiser mudar algum preço ou prato antes, é só me falar aqui.");
  } else {
    msgs.push("Sempre que quiser mudar preço, prato ou horário, é só me escrever aqui que eu atualizo.");
  }
  await falar(c, msgs);
  E.log(`[${c.lead.nome}] virou cliente (${slug})`);
  return responderDono(`✅ ${c.lead.nome} agora é cliente. O bot vai confirmar WhatsApp e mesas, ativar o cardápio e cuidar das mudanças.\n${c.cliente.url}`);
}

// ---------- conexão ----------
async function conectar() {
  const { state, saveCreds } = await useMultiFileAuthState(E.caminho("auth"));
  const { version } = await fetchLatestBaileysVersion();
  sock = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: "silent" }),
    browser: Browsers.macOS("Desktop"),
    markOnlineOnConnect: false,
  });

  sock.ev.on("creds.update", saveCreds);
  sock.ev.on("messages.upsert", (ev) => aoReceber(ev).catch((e) => E.log("Erro ao receber:", e.message)));
  sock.ev.on("connection.update", ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      console.log("\nEscaneie com o WhatsApp do número de vendas (Aparelhos conectados > Conectar aparelho):\n");
      qrcode.generate(qr, { small: true });
    }
    if (connection === "open") {
      E.log(`Conectado como ${sock.user?.id}. Leads na fila: ${E.proximosLeads().length}`);
      agendador();
    }
    if (connection === "close") {
      const codigo = lastDisconnect?.error?.output?.statusCode;
      if (codigo === DisconnectReason.loggedOut) {
        E.log("Sessão encerrada no celular. Apague a pasta auth/ e rode de novo para escanear outro QR.");
        process.exit(1);
      }
      E.log(`Conexão caiu (código ${codigo}). Reconectando...`);
      setTimeout(conectar, 3000);
    }
  });
}

conectar();
