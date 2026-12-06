// Bot de WhatsApp: aborda leads, faz follow-up e responde conversas sozinho.
// Uso: npm start  (na primeira vez, escaneie o QR code com o WhatsApp do número que vai vender)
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
    const d = await decidir({ config, estrategia: E.carregarEstrategia(), contato: c, tarefa: "resposta" });
    await executar(c, d);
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
    const c = acharContato(tel);
    if (!c) continue; // só conversa com quem o próprio bot abordou

    const texto = textoDa(m).trim();
    if (!texto) continue;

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
    if (pareceOptout(texto)) {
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
