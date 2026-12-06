// Bot de WhatsApp: aborda leads, faz follow-up, responde conversas sozinho e,
// depois do pagamento, atende o restaurante e muda o cardápio dele no site.
// Uso: npm start  (na primeira vez, escaneie o QR code: o bot entra como um "WhatsApp Web" do número)
import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  fetchLatestWaWebVersion,
  Browsers,
} from "@whiskeysockets/baileys";
import qrcode from "qrcode-terminal";
import pino from "pino";
import fs from "node:fs";
import { execFile } from "node:child_process";
import * as E from "./estado.js";
import { decidir, pareceOptout } from "./agente.js";
import { atender, pareceConfirmacao } from "./atendimento.js";
import { aplicar, validar } from "./cardapio.js";
import * as GH from "./github.js";
import * as CK from "./cakto.js";
import { buscarLote, achadosHoje } from "./buscador.js";

const config = E.carregarConfig();
const L = config.limites;
const FUSO = config.fuso_horario || "America/Sao_Paulo";
const DONO = E.soDigitos(config.vendedor.whatsapp_dono);

let sock = null;
let agendadorRodando = false;
let vigiaIniciada = false;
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

// ---------- ritmo e proteção do número contra banimento ----------
// • aquecimento: começa com poucos contatos novos por dia e sobe aos poucos até a meta
// • limite por hora e intervalos sorteados, espalhados pelo dia (nunca em rajada)
// • só nas horas em que restaurante não está no corre, no fuso de cada cidade
// • pausa sozinho se alguém reclamar e reduz o ritmo se pouca gente responder
const R = {
  meta: L.novos_contatos_por_dia ?? 50,
  inicio: L.aquecimento?.inicio ?? 5,
  porDia: L.aquecimento?.aumento_por_dia ?? 3,
  porHora: L.max_por_hora ?? 6,
  janelas: L.janelas ?? [[9.5, 11.5], [14.5, 17.5]],
  dias: L.dias_semana ?? [1, 2, 3, 4, 5],
  minimoSeg: Math.max(180, L.intervalo_min_seg ?? 240),
  pausaDenunciaH: L.pausa_se_reclamarem_horas ?? 48,
};

function horaLocal(fuso) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: fuso, hour: "numeric", minute: "numeric", hourCycle: "h23", weekday: "short" })
      .formatToParts(new Date())
      .map((x) => [x.type, x.value]),
  );
  return { hora: Number(p.hour) + Number(p.minute) / 60, dia: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday) };
}

const fusoDo = (lead) => lead?.fuso || FUSO;
function naJanela(fuso) {
  const { hora, dia } = horaLocal(fuso);
  return R.dias.includes(dia) && R.janelas.some(([a, b]) => hora >= a && hora < b);
}

function limiteDeHoje() {
  const est = E.estadoAtual();
  const dias = est.inicio_envios ? Math.floor((Date.now() - new Date(est.inicio_envios).getTime()) / 86_400_000) : 0;
  let cap = Math.min(R.meta, R.inicio + R.porDia * dias);
  if (est.saude?.reduzido_ate && Date.now() < new Date(est.saude.reduzido_ate).getTime()) cap = Math.max(R.inicio, Math.floor(cap / 2));
  return cap;
}

function registrarEnvio() {
  const est = E.estadoAtual();
  const dia = Date.now() - 86_400_000;
  est.envios_recentes = [...(est.envios_recentes ?? []).filter((t) => t > dia), Date.now()];
}
const enviosUltimaHora = () => (E.estadoAtual().envios_recentes ?? []).filter((t) => t > Date.now() - 3_600_000).length;

// Espera até o próximo contato novo: o que falta da janela de hoje dividido pelos envios que faltam, sorteado.
function proximaEspera(faltam) {
  const { hora } = horaLocal(FUSO);
  const restanteH = R.janelas.reduce((s, [a, b]) => s + Math.max(0, b - Math.max(a, hora)), 0);
  const base = faltam > 0 && restanteH > 0 ? (restanteH * 3600) / faltam : R.minimoSeg * 2;
  let seg = Math.max(R.minimoSeg, base * aleatorio(0.6, 1.5));
  if (Math.random() < 0.12) seg += aleatorio(12, 30) * 60; // de vez em quando, uma pausa maior, como gente
  return seg * 1000;
}

const RECLAMACAO = /\b(spam|denunci\w*|bloque(ar|ei|ado|io)|quem (te |lhe )?(deu|passou) (o |meu |esse )?(n[uú]mero|contato)|como (voc[eê] )?conseguiu (o |meu |esse )?(n[uú]mero|contato)|n[aã]o autorizei|golpe|procon|lgpd)\b/i;

async function conferirReclamacao(c, texto) {
  if (!RECLAMACAO.test(texto)) return;
  const saude = (E.estadoAtual().saude ??= {});
  saude.pausado_ate = new Date(Date.now() + R.pausaDenunciaH * 3_600_000).toISOString();
  saude.ultima_reclamacao = { quem: c.lead.nome, texto: texto.slice(0, 200), em: new Date().toISOString() };
  E.salvar();
  E.log(`⚠️  Reclamação de ${c.lead.nome}: envios novos pausados por ${R.pausaDenunciaH}h para proteger o número.`);
  await avisarDono(
    `⚠️ ${c.lead.nome} reclamou: "${texto.slice(0, 150)}"\nPara proteger o número, pausei os contatos novos por ${R.pausaDenunciaH}h. As conversas em andamento continuam.`,
  );
}

// Poucas respostas = mensagens sendo ignoradas ou bloqueadas: reduz o ritmo por 3 dias.
async function conferirTaxaDeResposta() {
  const est = E.estadoAtual();
  const saude = (est.saude ??= {});
  if (saude.reduzido_ate && Date.now() < new Date(saude.reduzido_ate).getTime()) return;
  const agoraMs = Date.now();
  const janela = Object.values(est.contatos).filter((c) => {
    const t = c.historico[0]?.de === "eu" ? new Date(c.historico[0].em).getTime() : 0;
    return t && agoraMs - t > 2 * 86_400_000 && agoraMs - t < 9 * 86_400_000;
  });
  if (janela.length < 30) return;
  const taxa = janela.filter((c) => c.ultima_resposta).length / janela.length;
  if (taxa >= 0.08) return;
  saude.reduzido_ate = new Date(agoraMs + 3 * 86_400_000).toISOString();
  E.salvar();
  E.log(`⚠️  Só ${Math.round(taxa * 100)}% responderam: ritmo reduzido pela metade por 3 dias.`);
  await avisarDono(`⚠️ Só ${Math.round(taxa * 100)}% dos últimos ${janela.length} restaurantes responderam. Reduzi o ritmo pela metade por 3 dias para proteger o número.`);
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
  const link = config.oferta?.link_pagamento;
  if (link && d.mensagens.some((m) => m.includes(link))) c.link_enviado_em ??= new Date().toISOString();
  if (d.acao === "optout") E.marcarOptout(c.telefone);
  if (d.acao === "perdido") c.etapa = "perdido";
  if (d.etapa === "fechamento" && CK.caktoConfigurada(config) && c.link_enviado_em) {
    // Link de pagamento enviado: o bot fica de olho na Cakto e ativa sozinho quando cair.
    c.etapa = "aguardando_pagamento";
    if (!c.avisado_fechamento) {
      c.avisado_fechamento = true;
      await avisarDono(`💳 ${c.lead.nome} recebeu o link de pagamento (wa.me/${E.soDigitos(c.jid)}). Assim que o pagamento aparecer na Cakto, eu ativo sozinho.`);
    }
  } else if (d.acao === "passar_para_humano" || d.etapa === "fechamento") {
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
    .slice(0, 8)
    .map((c) => {
      const fim = c.historico.findIndex((m) => m.de !== "eu");
      return c.historico.slice(0, fim === -1 ? undefined : fim).map((m) => m.texto).join(" ").slice(0, 400);
    });
}

async function passoDoAgendador() {
  const est = E.estadoAtual();
  if (est.saude?.pausado_ate && Date.now() < new Date(est.saude.pausado_ate).getTime()) return 30 * 60 * 1000;
  const estrategia = E.carregarEstrategia(); // relê a cada envio: edições valem na hora
  encerrarSemResposta();
  await conferirTaxaDeResposta();
  if (enviosUltimaHora() >= R.porHora) return aleatorio(8, 15) * 60 * 1000;

  const fu = followupPendente();
  if (fu && naJanela(fusoDo(fu.lead))) {
    const d = await decidir({ config, estrategia, contato: fu, tarefa: "followup" });
    fu.followups += 1;
    await executar(fu, d);
    registrarEnvio();
    E.salvar();
    return proximaEspera(Math.max(1, limiteDeHoje() - E.enviosHoje(FUSO)));
  }

  const cap = limiteDeHoje();
  if (E.enviosHoje(FUSO) >= cap) return 30 * 60 * 1000;

  const lead = E.proximosLeads().find((l) => naJanela(fusoDo(l)));
  if (!lead) return 10 * 60 * 1000;

  const tel = E.soDigitos(lead.telefone);
  const c = E.criarContato(lead);
  const [resultado] = (await sock.onWhatsApp(`${tel}@s.whatsapp.net`)) ?? [];
  if (!resultado?.exists) {
    c.etapa = "sem_whatsapp";
    E.salvar();
    E.log(`[${lead.nome}] ${tel} não tem WhatsApp: pulado`);
    return aleatorio(60, 150) * 1000; // consultas em sequência também chamam atenção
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
  est.inicio_envios ??= new Date().toISOString();
  await executar(c, { ...d, etapa: "abordado", acao: "nenhuma" });
  registrarEnvio();
  E.salvar();
  E.log(`Hoje: ${E.enviosHoje(FUSO)}/${cap} contatos novos (aquecimento até ${R.meta}/dia).`);
  return proximaEspera(cap - E.enviosHoje(FUSO));
}

// ---------- busca automática de leads ----------
async function vigiarBusca() {
  if ((config.ia?.provedor || "assinatura") !== "assinatura" || config.busca?.ativa === false) {
    E.log("Busca automática de leads desligada (precisa do Claude da assinatura).");
    return;
  }
  const meta = config.busca?.leads_por_dia ?? 50;
  const maxBuscas = config.busca?.max_buscas_por_dia ?? 25;
  E.log(`Busca automática: até ${meta} leads novos por dia, pelo Brasil todo.`);
  while (true) {
    let espera = 20 * 60 * 1000;
    try {
      const hoje = achadosHoje(FUSO);
      if (hoje.leads < meta && hoje.buscas < maxBuscas && E.proximosLeads().length < 400) {
        await buscarLote(config, 10);
        espera = aleatorio(2, 5) * 60 * 1000;
      }
    } catch (e) {
      E.log("Erro na busca de leads:", e.message);
      espera = 30 * 60 * 1000;
    }
    await dormir(espera);
  }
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
    } else if (c.link_enviado_em && CK.caktoConfigurada(config) && CK.parecePagamento(ultimaDoCliente(c))) {
      await clienteDizQuePagou(c);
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
    // marca como lida depois de alguns segundos, como uma pessoa faria
    setTimeout(() => sock?.readMessages?.([m.key]).catch(() => {}), aleatorio(3000, 25000));
    if (c.etapa !== "cliente") await conferirReclamacao(c, texto);

    if (c.etapa === "optout") continue;
    if (c.etapa === "humano") {
      // você está cuidando; o bot fica quieto, a não ser para conferir um pagamento
      if (!(c.link_enviado_em && !c.cliente && CK.caktoConfigurada(config) && CK.parecePagamento(texto))) continue;
      clearTimeout(esperas.get(tel));
      esperas.set(tel, setTimeout(() => clienteDizQuePagou(c).catch((e) => E.log("Erro ao conferir pagamento:", e.message)), 5000));
      continue;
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
  const slug = slugDado || slugDoLead(c);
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
  await ativarCliente(c, slug, json);
  return responderDono(`✅ ${c.lead.nome} agora é cliente. O bot vai confirmar WhatsApp e mesas, ativar o cardápio e cuidar das mudanças.\n${c.cliente.url}`);
}

const slugDoLead = (c) => (c.lead.demo ? new URL(c.lead.demo).pathname.split("/").filter(Boolean).pop() : null);

async function ativarCliente(c, slug, json) {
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
}

// ---------- pagamentos (Cakto) ----------
const aguardandoPagamento = () =>
  Object.values(E.estadoAtual().contatos).filter((c) => c.link_enviado_em && !c.cliente && c.etapa !== "optout");

let vigiando = false;
// Confere os pedidos pagos e ativa quem pagou. Devolve os pedidos novos que não casaram com ninguém.
async function conferirPagamentos() {
  if (vigiando) return [];
  vigiando = true;
  try {
    const est = E.estadoAtual();
    est.cakto ??= { vistos: [] };
    const pedidos = await CK.pedidosPagos(config);
    if (!est.cakto.iniciado) {
      // primeira vez: o que já estava pago antes do bot não conta
      est.cakto.vistos = pedidos.map(CK.idDoPedido);
      est.cakto.iniciado = true;
      E.salvar();
      return [];
    }
    const sobras = [];
    for (const p of pedidos) {
      const id = CK.idDoPedido(p);
      if (est.cakto.vistos.includes(id)) continue;
      const c = aguardandoPagamento().find((x) => CK.mesmoTelefone(p, x.telefone) || CK.mesmoTelefone(p, E.soDigitos(x.jid)));
      if (!c) { sobras.push(p); continue; }
      est.cakto.vistos.push(id);
      E.salvar();
      await pagamentoIdentificado(c, p);
    }
    return sobras;
  } finally {
    vigiando = false;
  }
}

async function pagamentoIdentificado(c, p) {
  E.log(`[${c.lead.nome}] pagamento identificado na Cakto: ${CK.descrever(p)}`);
  const slug = slugDoLead(c);
  c.pagamento = { em: new Date().toISOString(), pedido: CK.idDoPedido(p) };
  let json = null;
  try {
    if (slug && config.github?.token) ({ json } = await GH.lerCardapio(config, slug));
  } catch (e) {
    E.log(`[${c.lead.nome}] não abri o cardápio ${slug}:`, e.message);
  }
  if (!json) {
    c.etapa = "humano";
    E.salvar();
    await falar(c, ["Pagamento confirmado, muito obrigado! 🎉 Já vou preparar tudo e te chamo por aqui."]);
    return avisarDono(`💰 ${c.lead.nome} pagou (${CK.descrever(p)}), mas não consegui abrir o cardápio dele${slug ? ` (${slug})` : ""} no GitHub. Ative à mão: pago ${E.soDigitos(c.jid)} nome-do-cardapio`);
  }
  await ativarCliente(c, slug, json);
  await avisarDono(`💰 Pagamento identificado na Cakto: ${c.lead.nome}\n${CK.descrever(p)}\nO bot já está ativando o cardápio: ${c.cliente.url}`);
}

// O cliente escreveu "paguei" (ou mandou comprovante).
async function clienteDizQuePagou(c) {
  if (c.cliente) return;
  let sobras = [];
  try {
    sobras = await conferirPagamentos();
  } catch (e) {
    E.log("Erro ao consultar a Cakto:", e.message);
  }
  if (c.cliente) return; // achou e ativou
  if (!c.avisado_paguei) {
    c.avisado_paguei = true;
    c.etapa = c.etapa === "humano" ? "humano" : "aguardando_pagamento";
    await falar(c, [
      "Obrigado! 🙌 Assim que o pagamento aparecer aqui eu já ativo o cardápio de vocês e te aviso.",
      "No cartão e no Pix costuma ser na hora; boleto pode levar até 2 dias úteis.",
    ]);
  }
  const extra = sobras.length
    ? `\nPedidos pagos novos sem telefone igual ao dele:\n• ${sobras.slice(0, 5).map(CK.descrever).join("\n• ")}\nSe um deles for dele, mande: pago ${E.soDigitos(c.jid)}`
    : `\nAinda não achei pedido pago com o telefone dele. Eu sigo conferindo a cada 3 minutos. Se você confirmar por fora, mande: pago ${E.soDigitos(c.jid)}`;
  await avisarDono(`🧾 ${c.lead.nome} disse que pagou: "${ultimaDoCliente(c).slice(0, 120)}"${extra}`);
}

async function vigiarPagamentos() {
  if (!CK.caktoConfigurada(config)) return;
  E.log("Conferindo pagamentos na Cakto a cada 3 minutos.");
  let falhou = false;
  while (true) {
    try {
      if (sock?.user && aguardandoPagamento().length) await conferirPagamentos();
      else if (!E.estadoAtual().cakto?.iniciado && sock?.user) await conferirPagamentos();
      falhou = false;
    } catch (e) {
      E.log("Erro ao consultar a Cakto:", e.message);
      if (!falhou) await avisarDono(`⚠️ Não consegui consultar a Cakto: ${e.message}`);
      falhou = true;
    }
    await dormir(3 * 60 * 1000);
  }
}

// ---------- conexão ----------
// Versão do WhatsApp Web: a de dentro da biblioteca envelhece e o WhatsApp passa a recusar (erro 428/405).
// Ordem: config.whatsapp_versao (manual) > site do WhatsApp Web > lista da Baileys > a da biblioteca.
let versaoWA = null;
const VERSAO_RESERVA = [2, 3000, 1057592915]; // conferida em dez/2026
async function versaoWhatsApp(forcar = false) {
  if (Array.isArray(config.whatsapp_versao)) return config.whatsapp_versao;
  if (versaoWA && !forcar) return versaoWA;
  for (const [nome, buscar] of [["WhatsApp Web", fetchLatestWaWebVersion], ["Baileys", fetchLatestBaileysVersion]]) {
    try {
      const r = await buscar();
      if (r?.isLatest && r.version) {
        versaoWA = r.version;
        E.log(`Versão do WhatsApp Web: ${r.version.join(".")} (via ${nome})`);
        return versaoWA;
      }
    } catch {}
  }
  E.log(`Não consegui consultar a versão do WhatsApp Web; usando ${VERSAO_RESERVA.join(".")}.`);
  return VERSAO_RESERVA;
}
let quedasSeguidas = 0;
// Como o bot se apresenta ao WhatsApp. "Mac + app Desktop" passou a ser recusado (erro 428 antes do QR);
// "navegador Chrome" funciona. Se uma for recusada várias vezes seguidas, tenta a próxima.
const IDENTIDADES = [Browsers.macOS("Chrome"), Browsers.windows("Chrome"), Browsers.ubuntu("Chrome")];
// Depois de conectar, a identidade que funcionou fica gravada e é sempre reutilizada.
const ARQ_IDENT = E.caminho("data", "identidade.txt");
let identAtual = 0;
const identidade = () => {
  const salva = fs.existsSync(ARQ_IDENT) && fs.existsSync(E.caminho("auth", "creds.json")) ? Number(fs.readFileSync(ARQ_IDENT, "utf8")) : NaN;
  identAtual = Number.isInteger(salva) && IDENTIDADES[salva] ? salva : Math.floor(quedasSeguidas / 4) % IDENTIDADES.length;
  return IDENTIDADES[identAtual];
};
let estadoAuth = null;
// Registro detalhado da conexão (para diagnóstico): data/whatsapp.log, recomeça a cada vez que o bot liga.
const logWA = pino({ level: "debug" }, pino.destination({ dest: E.caminho("data", "whatsapp.log"), append: false, sync: true }));
async function conectar() {
  const { state, saveCreds } = await useMultiFileAuthState(E.caminho("auth"));
  estadoAuth = state;
  const version = await versaoWhatsApp(quedasSeguidas > 0 && quedasSeguidas % 3 === 0);
  sock = makeWASocket({
    version,
    auth: state,
    logger: logWA,
    browser: identidade(),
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
      quedasSeguidas = 0;
      fs.writeFileSync(ARQ_IDENT, String(identAtual));
      E.log(`Conectado como ${sock.user?.id}. Leads na fila: ${E.proximosLeads().length}`);
      agendador();
      if (!vigiaIniciada) { vigiaIniciada = true; vigiarPagamentos(); vigiarBusca(); }
    }
    if (connection === "close") {
      const codigo = lastDisconnect?.error?.output?.statusCode;
      if (codigo === DisconnectReason.loggedOut || codigo === 403) {
        const registrado = estadoAuth?.creds?.registered || estadoAuth?.creds?.me;
        const aviso = codigo === 403
          ? "O WhatsApp BLOQUEOU este número (código 403). O bot parou de enviar."
          : "O WhatsApp desconectou o bot (sessão encerrada no celular ou número banido).";
        E.log(`🚫 ${aviso}`);
        E.log("   Abra o WhatsApp no celular: se aparecer aviso de banimento, peça revisão pelo próprio app.");
        E.log("   Se foi só desconectado, apague a pasta bot/auth e rode o Iniciar de novo para escanear o QR.");
        fs.writeFileSync(E.caminho("data", "ALERTA.txt"), `${new Date().toISOString()} ${aviso}\n`);
        // aviso na tela do Mac (o WhatsApp do número pode estar bloqueado)
        execFile("osascript", ["-e", `display notification "${aviso}" with title "Mesa Digital" sound name "Basso"`], () => {});
        if (registrado) process.exit(1);
        fs.rmSync(E.caminho("auth"), { recursive: true, force: true });
        setTimeout(conectar, 5000);
        return;
      }
      quedasSeguidas++;
      const erro = lastDisconnect?.error;
      const detalhe = [erro?.message, erro?.data ? JSON.stringify(erro.data).slice(0, 200) : ""].filter(Boolean).join(" | ");
      E.log(`Conexão caiu (código ${codigo}${detalhe ? `: ${detalhe}` : ""}). Reconectando...`);
      // Sessão que nunca terminou de conectar (sem QR escaneado): começa do zero depois de 3 falhas.
      if (quedasSeguidas === 3 && !estadoAuth?.creds?.registered && !estadoAuth?.creds?.me) {
        fs.rmSync(E.caminho("auth"), { recursive: true, force: true });
        E.log("Limpei a sessão incompleta das tentativas anteriores; tentando do zero.");
      }
      if (quedasSeguidas === 5) {
        E.log(
          "⚠️  O WhatsApp está recusando a conexão antes do QR code. Confira: internet ok? VPN ou bloqueador desligado?" +
            " Se continuar, mande esta tela para o Claude.",
        );
      }
      setTimeout(conectar, quedasSeguidas < 5 ? 3000 : Math.min(60_000, 5000 * quedasSeguidas));
    }
  });
}

conectar();
