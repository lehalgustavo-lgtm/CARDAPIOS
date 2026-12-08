// Bot de WhatsApp: acha empresas sem site, aborda com uma prévia do site delas, negocia e,
// depois do pagamento, monta o site final com o material do cliente e cobra a segunda metade.
// (Conversas e clientes antigos de cardápio digital continuam sendo atendidos como antes.)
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
import { execFile, execFileSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import * as E from "./estado.js";
import { pareceAutomatica } from "./automatica.js";
import { decidir, pareceOptout, ESTRUTURAS, ESTRUTURAS_VERSAO } from "./agente.js";
import { aprenderComConversa, estudarUmTema, textoAprendizado, escolherAbertura } from "./aprendizados.js";
import { atender, pareceConfirmacao } from "./atendimento.js";
import { aplicar, validar } from "./cardapio.js";
import * as GH from "./github.js";
import * as CF from "./dominios.js";
import * as HG from "./hostinger.js";
import * as CK from "./cakto.js";
import { buscarLote, achadosHoje, tirarRestaurantesDaFila } from "./buscador.js";
import * as Baileys from "@whiskeysockets/baileys";
import { salvarMidia, legendaDa, temMidia, lerMaterial, cardapioNovo, juntar, pesquisarCardapio } from "./material.js";
import { siteDemo, urlDoSite, editarSite, aplicarEdicao } from "./sites.js";

const config = E.carregarConfig();
const L = config.limites;
// regra antiga (seg a sex, 9h30-11h30 e 14h30-17h30) vira a nova: todos os dias, 8h às 21h
if (JSON.stringify(L.janelas) === "[[9.5,11.5],[14.5,17.5]]") delete L.janelas;
if (JSON.stringify(L.dias_semana) === "[1,2,3,4,5]") delete L.dias_semana;
const FUSO = config.fuso_horario || "America/Sao_Paulo";

// Produto de cada conversa: "site" (novas) ou "cardapio" (as que já existiam antes da mudança).
{
  const est = E.estadoAtual();
  if (!est.migrado_sites) {
    for (const c of Object.values(est.contatos || {})) c.produto ??= "cardapio";
    // o que o bot aprendeu vendendo cardápio não vale para sites: guarda e começa de novo
    const ap = E.caminho("data", "aprendizados.json");
    if (fs.existsSync(ap)) fs.renameSync(ap, E.caminho("data", "aprendizados-cardapio.json"));
    est.migrado_sites = new Date().toISOString();
    E.salvar();
  }
}
const produtoDe = (c) => c.produto || "site";
const cfgDe = (c) => (produtoDe(c) === "cardapio" && config.oferta_cardapio ? { ...config, oferta: config.oferta_cardapio } : config);
const roteiroDe = (c) => E.carregarEstrategia(produtoDe(c)); // relê a cada mensagem: edições valem na hora
// leads de site: os da busca nova (produto=site) e os da sua lista sem cardápio de exemplo
// Sites já entregues e aprovados: o bot pode mostrar como prova real (os do mesmo ramo primeiro).
function portfolioPara(c) {
  if (produtoDe(c) !== "site") return [];
  const entregues = Object.values(E.estadoAtual().contatos)
    .filter((x) => x !== c && x.cliente?.tipo === "site" && x.cliente.publicado_em && (x.cliente.saldo_cobrado_em || x.cliente.quitado_em || !(x.cliente.saldo > 0)) && x.cliente.url)
    .map((x) => ({ nome: x.lead.nome, nicho: x.lead.nicho, cidade: x.lead.cidade, url: x.cliente.url }));
  return [...entregues.filter((p) => p.nicho === c.lead.nicho), ...entregues.filter((p) => p.nicho !== c.lead.nicho)].slice(0, 5);
}
const leadDeSite = (l) => l.produto === "site" || (!l.produto && !l.exemplo);
// fila só com empresas variadas: restaurantes que ainda não receberam mensagem saem da fila
try {
  const n = tirarRestaurantesDaFila();
  if (n) E.log(`${n} restaurante(s) tirado(s) da fila (guardados em data/leads-restaurantes-antigos.csv).`);
} catch (e) {
  E.log("Não consegui limpar os restaurantes da fila:", e.message);
}
const DONO = E.soDigitos(config.vendedor.whatsapp_dono);

let sock = null;
let agendadorRodando = false;
let vigiaIniciada = false;
const enviadasPeloBot = new Set(); // ids de mensagens que o próprio bot mandou
const esperas = new Map(); // telefone -> timer (agrupa mensagens seguidas do cliente)
const prazos = new Map(); // telefone -> horário sorteado para responder (entre 1 e 5 minutos depois da 1ª mensagem)

// Demora humana para responder: sorteia um horário entre resposta_min_seg e resposta_max_seg depois da
// primeira mensagem do cliente. Mensagens que chegam antes disso não reiniciam a conta; só garantem
// alguns segundos depois da última (para o cliente terminar de escrever). O tempo que o Claude leva
// para escrever é descontado do sorteio, para o total ficar entre 1 e 5 minutos.
function agendarResposta(tel, minimoMs = 0, acao = () => responder(tel)) {
  const L = config.limites || {};
  const min = (L.resposta_min_seg ?? 60) * 1000;
  const max = Math.max(min, (L.resposta_max_seg ?? 300) * 1000);
  const ia = (L.tempo_medio_ia_seg ?? 30) * 1000;
  const agora = Date.now();
  let prazo = prazos.get(tel);
  if (!prazo || prazo < agora) {
    prazo = agora + Math.max(5000, aleatorio(min, max) - ia);
    prazos.set(tel, prazo);
  }
  const ms = Math.max(prazo - agora, (L.espera_antes_de_responder_seg ?? 25) * 1000, minimoMs);
  clearTimeout(esperas.get(tel));
  esperas.set(tel, setTimeout(() => { prazos.delete(tel); acao(); }, ms));
  return ms;
}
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
// • todos os dias, de dia (8h às 21h), no fuso de cada cidade
// • pausa sozinho se alguém reclamar e reduz o ritmo se pouca gente responder
const R = {
  meta: L.novos_contatos_por_dia ?? 50,
  inicio: L.aquecimento?.inicio ?? 5,
  porDia: L.aquecimento?.aumento_por_dia ?? 3,
  porHora: L.max_por_hora ?? 6,
  // todos os dias, das 8h às 21h no horário de cada cidade (de madrugada, não: além de incomodar, é sinal de robô)
  janelas: L.janelas ?? [[8, 21]],
  dias: L.dias_semana ?? [0, 1, 2, 3, 4, 5, 6],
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

// Comando "resetar": zera os contadores de hoje (envios, limite por hora e buscas) sem desligar o bot.
function resetarHoje(liberarPausa = false) {
  const fusos = new Set([FUSO, "America/Sao_Paulo", "America/Manaus", "America/Rio_Branco", "America/Noronha", "America/Cuiaba", "America/Belem", "America/Fortaleza"]);
  const dias = new Set([...fusos].map((f) => { try { return E.hojeChave(f); } catch { return null; } }).filter(Boolean));
  const est = E.estadoAtual();
  let envios = 0;
  est.envios_por_dia ??= {};
  for (const d of dias) { envios += est.envios_por_dia[d] ?? 0; delete est.envios_por_dia[d]; }
  est.envios_recentes = [];
  const s = est.saude ?? {};
  const pausado = s.pausado_ate && Date.now() < new Date(s.pausado_ate).getTime();
  const reduzido = s.reduzido_ate && Date.now() < new Date(s.reduzido_ate).getTime();
  if (liberarPausa) { delete s.pausado_ate; delete s.reduzido_ate; }
  E.salvar();
  let buscas = 0, achadas = 0, liberadas = 0;
  const arqBusca = E.caminho("data", "busca.json");
  try {
    if (fs.existsSync(arqBusca)) {
      const b = JSON.parse(fs.readFileSync(arqBusca, "utf8"));
      b.por_dia ??= {};
      for (const d of dias) { buscas += b.por_dia[d]?.buscas ?? 0; achadas += b.por_dia[d]?.leads ?? 0; delete b.por_dia[d]; }
      if ((config.busca?.cidades || []).length && b.feitos) { liberadas = Object.keys(b.feitos).length; b.feitos = {}; }
      fs.copyFileSync(arqBusca, arqBusca + ".antes-reset");
      fs.writeFileSync(arqBusca + ".tmp", JSON.stringify(b, null, 2));
      fs.renameSync(arqBusca + ".tmp", arqBusca);
    }
  } catch (e) {
    E.log("Resetar: não consegui zerar as buscas:", e.message);
  }
  E.log(`Comando "resetar": envios de hoje (${envios}) e buscas de hoje (${buscas}) zerados.`);
  acordarBusca();
  acordarAgendador();
  const linhas = [
    "🔄 Limites de hoje zerados:",
    `• envios: estavam em ${envios}, agora 0/${limiteDeHoje()}`,
    `• buscas: estavam em ${buscas} (${achadas} empresas), agora 0${liberadas ? ` (e ${liberadas} pesquisa(s) das suas cidades liberadas de novo)` : ""}`,
    "A busca já começou de novo e as mensagens voltam a sair (no máximo " + R.porHora + " por hora, das " + R.janelas[0][0] + "h às " + R.janelas[0][1] + "h).",
  ];
  if (liberarPausa && (pausado || reduzido)) linhas.push("✅ Pausa de proteção retirada.");
  else if (pausado) linhas.push(`⚠️ Mas os contatos novos estão PAUSADOS até ${new Date(s.pausado_ate).toLocaleString("pt-BR", { timeZone: FUSO })} porque alguém reclamou. Para tirar mesmo assim, mande: resetar pausa`);
  else if (reduzido) linhas.push(`⚠️ O ritmo está pela metade até ${new Date(s.reduzido_ate).toLocaleString("pt-BR", { timeZone: FUSO })} porque pouca gente respondeu. Para tirar mesmo assim, mande: resetar pausa`);
  linhas.push('Mande "status" para acompanhar.');
  return linhas.join("\n");
}

// Extras de hoje pedidos pelo comando "mais" (empresas a buscar e contatos novos além do normal).
function extraDeHoje() {
  const e = E.estadoAtual().extra_por_dia?.[E.hojeChave(FUSO)];
  return { leads: e?.leads ?? 0, envios: e?.envios ?? 0 };
}
function limiteDeHoje() {
  return limiteNormal() + extraDeHoje().envios;
}
function limiteNormal() {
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

// Espera o WhatsApp reconectar (as quedas rápidas do WhatsApp não perdem mensagem).
let conectado = false;
async function esperarConexao(maxMs = 5 * 60_000) {
  const ate = Date.now() + maxMs;
  while (!(conectado && sock?.user) && Date.now() < ate) await dormir(1000);
  if (!conectado) throw new Error("WhatsApp desconectado");
}
async function enviar(jid, textos) {
  for (const texto of textos) {
    await esperarConexao();
    await sock.presenceSubscribe(jid).catch(() => {});
    await sock.sendPresenceUpdate("composing", jid).catch(() => {});
    await dormir(Math.min(2000 + texto.length * 45, 9000));
    await sock.sendPresenceUpdate("paused", jid).catch(() => {});
    let r;
    try {
      r = await sock.sendMessage(jid, { text: texto });
    } catch (e) {
      // caiu bem na hora de enviar: espera voltar e tenta de novo uma vez
      E.log(`Envio falhou (${e.message}); tento de novo quando o WhatsApp reconectar.`);
      await dormir(3000);
      await esperarConexao();
      r = await sock.sendMessage(jid, { text: texto });
    }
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
// Chegou mensagem do cliente depois de eu começar a preparar um envio automático (ou há resposta agendada)?
const respondeuNoMeioTempo = (c, n0) =>
  c.historico.slice(n0).some((m) => m.de === "cliente") || prazos.has(E.soDigitos(c.telefone || c.jid)) || prazos.has(E.soDigitos(c.jid));

async function executar(c, d) {
  if (d.mensagens.length) {
    await enviar(c.jid, d.mensagens);
    for (const m of d.mensagens) E.registrar(c, "eu", m);
  }
  const antes = c.etapa;
  c.etapa = d.etapa;
  const of = cfgDe(c).oferta || {};
  const links = [of.link_pagamento, of.link_metade].filter(Boolean);
  if (d.mensagens.some((m) => links.some((l) => m.includes(l)))) c.link_enviado_em ??= new Date().toISOString();
  if (d.condicao_pagamento) c.condicao = d.condicao_pagamento;
  if (d.acao === "optout") E.marcarOptout(c.telefone);
  if (d.acao === "perdido") c.etapa = "perdido";
  if (d.acao === "optout") c.etapa = "optout";
  if (["perdido", "optout"].includes(c.etapa) && !["perdido", "optout"].includes(antes)) aprender(c, "perda");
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

// Conversa de site que parou no meio (viu preço, pediu para pensar, recebeu o link e não pagou):
// uma única retomada depois de alguns dias, escrita pelo Claude a partir da conversa.
const ETAPAS_RETOMADA = ["interessado", "diagnostico", "proposta", "negociacao", "aguardando_pagamento"];
function retomadaPendente() {
  const prazo = (L.retomada_apos_dias ?? 2) * 24 * 3600 * 1000;
  return Object.values(E.estadoAtual().contatos).find((c) => {
    const ultima = c.historico?.[c.historico.length - 1];
    return produtoDe(c) === "site" && !c.cliente && c.jid && !c.retomado_em && ETAPAS_RETOMADA.includes(c.etapa) &&
      ultima?.de === "eu" && Date.now() - new Date(ultima.em).getTime() > prazo;
  });
}

async function passoDoAgendador() {
  const est = E.estadoAtual();
  if (est.saude?.pausado_ate && Date.now() < new Date(est.saude.pausado_ate).getTime()) return 30 * 60 * 1000;
  encerrarSemResposta();
  await conferirTaxaDeResposta();
  if (enviosUltimaHora() >= R.porHora) return aleatorio(8, 15) * 60 * 1000;
  // nunca dois envios colados: mínimo de segurança (sorteado) desde o último
  const ultimo = Math.max(0, ...(est.envios_recentes ?? []));
  const folga = ultimo + R.minimoSeg * 1000 * aleatorio(1, 1.6) - Date.now();
  if (folga > 0) return folga;

  const rt = L.retomada !== false && retomadaPendente();
  if (rt && naJanela(fusoDo(rt.lead))) {
    rt.retomado_em = new Date().toISOString();
    E.salvar();
    const n0 = rt.historico.length;
    const d = await decidir({ config: cfgDe(rt), estrategia: roteiroDe(rt), contato: rt, tarefa: "retomada", aprendizado: textoAprendizado(rt.lead.nicho), portfolio: portfolioPara(rt) });
    // o cliente escreveu enquanto eu preparava a retomada: a resposta normal cuida disso
    if (respondeuNoMeioTempo(rt, n0)) return 5000;
    if (rt.etapa === "aguardando_pagamento" && d.etapa === "fechamento") d.etapa = "aguardando_pagamento";
    await executar(rt, d);
    registrarEnvio();
    E.salvar();
    return proximaEspera(Math.max(1, limiteDeHoje() - E.enviosHoje(FUSO)));
  }

  const fu = followupPendente();
  if (fu && naJanela(fusoDo(fu.lead))) {
    const n0 = fu.historico.length;
    const d = await decidir({ config: cfgDe(fu), estrategia: roteiroDe(fu), contato: fu, tarefa: "followup", aprendizado: textoAprendizado(fu.lead.nicho) });
    if (respondeuNoMeioTempo(fu, n0)) return 5000;
    fu.followups += 1;
    await executar(fu, d);
    registrarEnvio();
    E.salvar();
    return proximaEspera(Math.max(1, limiteDeHoje() - E.enviosHoje(FUSO)));
  }

  const cap = limiteDeHoje();
  if (E.enviosHoje(FUSO) >= cap) return 30 * 60 * 1000;

  // só sai quem já tem a prévia do site publicada (o GitHub leva uns minutos para pôr no ar)
  const lead = E.proximosLeads().find((l) => leadDeSite(l) && naJanela(fusoDo(l)) && previaPronta(l));
  if (!lead) return E.proximosLeads().some(leadDeSite) ? 2 * 60 * 1000 : 10 * 60 * 1000;

  const tel = E.soDigitos(lead.telefone);
  const demo = est.demos?.[tel];
  if (demo?.url && !lead.demo) lead.demo = demo.url; // prévia do site montada para ele
  const c = E.criarContato(lead);
  c.produto = "site";
  if (demo?.url) c.demo_slug = demo.slug;
  if (demo?.dossie) c.lead.dossie = demo.dossie;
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
    const abertura = escolherAbertura(Object.values(est.contatos), ESTRUTURAS.length, ESTRUTURAS_VERSAO);
    d = await decidir({ config, estrategia: roteiroDe(c), contato: c, tarefa: "abordagem", recentes: aberturasRecentes(tel), abertura, aprendizado: textoAprendizado(lead.nicho) });
    c.abertura = { estrutura: abertura.estrutura, v: ESTRUTURAS_VERSAO };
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

// ---------- prévia do site de cada lead (sem IA, zero tokens) ----------
// Antes de abordar, o bot monta o site de demonstração da empresa (nome, cidade, WhatsApp, Instagram e
// textos-modelo do ramo) e publica no GitHub. A primeira mensagem já leva o link da prévia.
const demosLigadas = () => config.demos?.ativa !== false && Boolean(config.github?.token);
const ESPERA_PUBLICAR = (config.demos?.espera_publicar_seg ?? 240) * 1000; // o GitHub Pages leva uns minutos para pôr no ar
function previaPronta(l) {
  if (!demosLigadas() || l.demo) return true;
  const d = E.estadoAtual().demos?.[E.soDigitos(l.telefone)];
  if (!d) return false;
  return !d.url || Date.now() - new Date(d.em).getTime() > ESPERA_PUBLICAR; // sem url = falhou: vai sem link
}

async function montarPrevias(leads) {
  const est = E.estadoAtual();
  est.demos ??= {};
  const reservados = new Set();
  const arquivos = [];
  const feitos = [];
  for (const lead of leads) {
    const slug = await GH.slugLivreSite(config, lead.nome, lead.cidade, reservados);
    reservados.add(slug);
    const site = siteDemo(lead, slug, config.vendedor);
    arquivos.push({ caminho: `sites/${slug}.json`, texto: JSON.stringify(site, null, 2) + "\n" });
    feitos.push({ lead, slug });
  }
  await GH.gravarVarios(config, arquivos, `prévias de site: ${feitos.map((f) => f.slug).join(", ")}`.slice(0, 190));
  const em = new Date().toISOString();
  for (const { lead, slug } of feitos) {
    est.demos[E.soDigitos(lead.telefone)] = { achou: true, tipo: "site", slug, url: urlDoSite(config, slug), em };
    E.log(`[${lead.nome}] prévia do site montada: ${urlDoSite(config, slug)}`);
  }
  E.salvar();
}

let errosPrevias = 0, ultimoErroPrevias = "", demosRodando = false, avisoToken = 0;
let acordarDemos = () => {};
const PASSOS_TOKEN = `Como criar a chave do GitHub (2 minutos, dá para fazer no celular):
1. Abra: https://github.com/settings/personal-access-tokens/new
2. Token name: mesa-digital-bot | Expiration: 1 ano (ou "No expiration")
3. Repository access: Only select repositories > CARDAPIOS
4. Permissions > Repository permissions > Contents: Read and write (e Actions: Read-only)
5. Generate token e copie a chave (começa com github_pat_)`;
async function vigiarDemos() {
  if (demosRodando) return;
  if (!demosLigadas()) {
    E.log("Prévia do site desligada (falta conectar o GitHub): as mensagens saem sem link.");
    return;
  }
  demosRodando = true;
  E.log("Prévia do site: o bot monta o site de cada empresa antes de abordar (sem gastar tokens).");
  while (true) {
    let espera = 45_000;
    try {
      const est = E.estadoAtual();
      est.demos ??= {};
      const fila = E.proximosLeads().filter(leadDeSite);
      const tem = (l) => est.demos[E.soDigitos(l.telefone)] || l.demo;
      const prontas = fila.filter(tem).length;
      const faltam = fila.filter((l) => !tem(l));
      // mantém umas 8 prévias à frente dos envios; monta em lotes (um commit só)
      if (prontas < 8 && faltam.length) await montarPrevias(faltam.slice(0, 10));
      else espera = 2 * 60_000;
      errosPrevias = 0;
      ultimoErroPrevias = "";
    } catch (e) {
      E.log("Erro ao montar as prévias de site:", e.message);
      espera = 10 * 60_000;
      ultimoErroPrevias = e.message.slice(0, 160);
      // falhou de novo (qualquer motivo): as empresas saem sem o link da prévia, em vez de ficarem presas
      // chave sem permissão: te avisa no WhatsApp (no máximo a cada 12 h), com o passo a passo
      if (/token|permiss/i.test(e.message) && Date.now() - avisoToken > 12 * 3600_000) {
        avisoToken = Date.now();
        avisarDono(`⚠️ As prévias de site não estão saindo: ${e.message}. As mensagens continuam saindo, só que sem o link da prévia.\n\n${PASSOS_TOKEN}\n\nDepois mande aqui:  github SUA-CHAVE\n(eu confiro, salvo e já volto a montar as prévias; depois apague a mensagem com a chave)`).catch(() => {});
      }
      if (/token|permiss/i.test(e.message) || ++errosPrevias >= 2) {
        // sem acesso ao GitHub: marca a fila para sair sem link, em vez de travar
        const est = E.estadoAtual();
        for (const l of E.proximosLeads().filter(leadDeSite).slice(0, 10)) est.demos[E.soDigitos(l.telefone)] ??= { achou: false, erro: e.message.slice(0, 120), em: new Date().toISOString() };
        E.salvar();
      }
    }
    await new Promise((r) => { const t = setTimeout(r, espera); acordarDemos = () => { clearTimeout(t); r(); }; });
    acordarDemos = () => {};
  }
}

// Comando "github CHAVE": confere se a chave grava no repositório, salva no config.json e volta a montar as prévias.
async function trocarTokenGithub(token) {
  token = String(token || "").trim();
  if (!token) return `Mande assim:  github SUA-CHAVE\n\n${PASSOS_TOKEN}`;
  if (!/^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$/.test(token)) return "Isso não parece uma chave do GitHub (ela começa com github_pat_). Copie a chave inteira e mande de novo:  github SUA-CHAVE";
  const repo = config.github?.repo || "lehalgustavo-lgtm/CARDAPIOS";
  const t = await GH.testarToken(repo, token);
  if (!t.ok) return `❌ Essa chave não serve: ${t.motivo}.\n\n${PASSOS_TOKEN}`;
  const arq = E.caminho("config.json");
  const cfg = JSON.parse(fs.readFileSync(arq, "utf8"));
  cfg.github = { ...(cfg.github || {}), repo, token };
  fs.copyFileSync(arq, arq + ".antes-token");
  fs.writeFileSync(arq + ".tmp", JSON.stringify(cfg, null, 2));
  fs.renameSync(arq + ".tmp", arq);
  config.github = { ...(config.github || {}), repo, token };
  // as empresas que ficaram marcadas "sem prévia" por causa da chave (e ainda não receberam mensagem) ganham prévia
  const est = E.estadoAtual();
  let liberadas = 0;
  for (const l of E.proximosLeads().filter(leadDeSite)) {
    const d = est.demos?.[E.soDigitos(l.telefone)];
    if (d && d.achou === false && /token|permiss/i.test(d.erro || "")) { delete est.demos[E.soDigitos(l.telefone)]; liberadas++; }
  }
  E.salvar();
  errosPrevias = 0; ultimoErroPrevias = ""; avisoToken = 0;
  E.log("GitHub: chave nova conferida e salva (pelo WhatsApp).");
  if (demosRodando) acordarDemos(); else vigiarDemos();
  return `✅ Chave do GitHub conferida (consegue gravar no ${repo.split("/")[1]}) e salva. Já voltei a montar as prévias de site${liberadas ? ` (${liberadas} empresa(s) da fila vão ganhar a prévia)` : ""}.\nPor segurança, apague a mensagem em que você mandou a chave.`;
}

// ---------- domínio próprio para o site do cliente (Cloudflare, automático) ----------
function salvarNoConfig(chave, valor, sufixo) {
  const arq = E.caminho("config.json");
  const cfg = JSON.parse(fs.readFileSync(arq, "utf8"));
  cfg[chave] = valor;
  fs.copyFileSync(arq, arq + sufixo);
  fs.writeFileSync(arq + ".tmp", JSON.stringify(cfg, null, 2));
  fs.renameSync(arq + ".tmp", arq);
  config[chave] = valor;
}

// Comando "cloudflare CHAVE": confere a chave e salva no config.json.
async function trocarChaveCloudflare(token) {
  token = String(token || "").trim();
  if (!token) return `Mande assim:  cloudflare SUA-CHAVE\n\n${CF.PASSOS_CF}`;
  if (!/^[A-Za-z0-9_-]{30,}$/.test(token)) return "Isso não parece uma chave da Cloudflare (é um texto comprido de letras e números). Copie a chave inteira e mande de novo:  cloudflare SUA-CHAVE";
  const t = await CF.testarChave(token);
  if (!t.ok) return `❌ Essa chave não serve: ${t.motivo}.\n\n${CF.PASSOS_CF}`;
  salvarNoConfig("cloudflare", { ...(config.cloudflare || {}), token, conta_id: t.conta }, ".antes-cloudflare");
  E.log(`Cloudflare: chave conferida e salva (conta "${t.nomeConta}").`);
  const pend = Object.values(E.estadoAtual().dominios || {}).some((d) => !d.no_ar);
  if (pend) acordarDominios();
  return `✅ Chave da Cloudflare conferida (conta "${t.nomeConta}") e salva.\nAgora, para ligar um domínio ao site de um cliente, mande:  dominio 19999999999 nomedaempresa.com.br\nPor segurança, apague a mensagem em que você mandou a chave.`;
}

// acha o site (slug) pelo número do cliente ou pelo próprio nome do site
function siteDoAlvo(alvo) {
  const est = E.estadoAtual();
  const cs = Object.values(est.contatos || {});
  if (/[a-z]/i.test(alvo)) {
    const s = alvo.toLowerCase().replace(/^.*\/s\//, "").replace(/\/.*$/, "");
    const c = cs.find((x) => x.cliente?.slug === s);
    return { slug: s, nome: c?.lead?.nome || s, contato: c };
  }
  const dig = E.soDigitos(alvo);
  const c = dig.length >= 10 ? acharPorNumero(dig) : null;
  if (!c) return null;
  const slug = c.cliente?.slug || est.demos?.[E.soDigitos(c.telefone || c.jid)]?.slug;
  return slug ? { slug, nome: c.lead?.nome || slug, contato: c } : { semSite: true, nome: c.lead?.nome };
}

const textoNS = (ns) => ns.map((n, i) => `   Servidor ${i + 1}: ${n}`).join("\n");

async function ligarDominioNoAr(dom, d) {
  for (const h of [dom, `www.${dom}`]) await CF.ligarEndereco(config, d.zona, h);
  d.no_ar = new Date().toISOString();
  delete d.erro;
  const c = Object.values(E.estadoAtual().contatos || {}).find((x) => x.cliente?.slug === d.slug);
  if (c?.cliente) c.cliente.dominio = dom;
  E.salvar();
  E.log(`Domínio ${dom} no ar (site ${d.slug}).`);
}

async function comandoDominio(partes) {
  if (!config.cloudflare?.token) return `Para ligar domínios sozinho, o bot precisa da chave da Cloudflare (grátis).\n\n${CF.PASSOS_CF}`;
  const est = E.estadoAtual();
  est.dominios ??= {};
  if (/^(apagar|remover|tirar|desligar)$/i.test(partes[0] || "")) {
    const dom = CF.limparDominio(partes[1]);
    if (!dom || !est.dominios[dom]) return `Não achei o domínio ${partes[1] || ""} na lista. Mande "dominios" para ver a lista.`;
    delete est.dominios[dom];
    E.salvar();
    await CF.publicarWorker(config, CF.mapaDe(est.dominios));
    return `✅ ${dom} desligado: ele não mostra mais o site. (O domínio continua registrado no registro.br e na Cloudflare.)`;
  }
  const domBruto = partes.find((p) => p.includes("."));
  const dom = CF.limparDominio(domBruto);
  const alvo = partes.filter((p) => p !== domBruto).join("");
  if (!dom || !alvo) return "Mande assim:  dominio 19999999999 nomedaempresa.com.br\n(o número do cliente e o domínio que ele registrou. Também serve o nome do site no lugar do número)";
  const s = siteDoAlvo(alvo);
  if (!s) return `Não achei o cliente ${alvo}. Confira o número (ou mande o nome do site, o final do link depois de /s/).`;
  if (s.semSite) return `${s.nome} ainda não tem site montado. Quando o site estiver pronto, mande de novo.`;
  const z = await CF.prepararZona(config, dom);
  est.dominios[dom] = { ...(est.dominios[dom] || {}), slug: s.slug, nome: s.nome, zona: z.id, ns: z.ns, em: est.dominios[dom]?.em || new Date().toISOString() };
  delete est.dominios[dom].no_ar;
  E.salvar();
  await CF.publicarWorker(config, CF.mapaDe(est.dominios));
  E.log(`Domínio ${dom} -> site ${s.slug} (zona ${z.status}).`);
  if (z.status === "active") {
    await ligarDominioNoAr(dom, est.dominios[dom]);
    return `✅ Pronto! O site de ${s.nome} já está no ar em https://${dom} (e www.${dom}). O cadeado (https) pode levar uns 15 minutos para aparecer.`;
  }
  await CF.pedirChecagem(config, z.id);
  acordarDominios();
  return (
    `✅ Preparei tudo na Cloudflare para ${dom} → site de ${s.nome}.\n\n` +
    `Falta só 1 coisa (uns 2 minutos), no registro.br:\n` +
    `1. Entre em https://registro.br e abra o domínio ${dom}\n` +
    `2. Em "DNS", toque em "Alterar servidores DNS"\n` +
    `3. Apague os que estiverem lá e coloque estes 2:\n${textoNS(z.ns)}\n` +
    `4. Salve.\n\n` +
    `Depois disso eu confiro sozinho a cada 10 minutos e te aviso quando o site estiver no ar (costuma levar de 30 minutos a algumas horas). Não precisa mandar mais nada.`
  );
}

function listaDominios() {
  const ds = Object.entries(E.estadoAtual().dominios || {});
  if (!ds.length) return `Nenhum domínio ligado ainda. Para ligar:  dominio 19999999999 nomedaempresa.com.br${config.cloudflare?.token ? "" : `\n(antes, conecte a Cloudflare: mande "cloudflare")`}`;
  return "Domínios:\n" + ds.map(([dom, d]) => d.no_ar
    ? `✅ https://${dom} → ${d.nome} (no ar desde ${new Date(d.no_ar).toLocaleDateString("pt-BR")})`
    : d.hostinger
      ? `⏳ ${dom} → ${d.nome}: comprado na Hostinger, ${!d.zona ? "esperando o registro" : !d.hostinger.ns_ok ? "apontando para a Cloudflare" : "esperando a Cloudflare confirmar"}${d.erro ? `\n   ⚠️ ${d.erro}` : ""}`
      : `⏳ ${dom} → ${d.nome}: esperando trocar os servidores DNS no registro.br para:\n${textoNS(d.ns || [])}${d.erro ? `\n   ⚠️ ${d.erro}` : ""}`).join("\n");
}

// ---------- compra de domínio pela Hostinger (com o seu "sim" antes) ----------
async function trocarChaveHostinger(token) {
  token = String(token || "").trim();
  if (!token) return `Mande assim:  hostinger SUA-CHAVE\n\n${HG.PASSOS_HOSTINGER}`;
  if (!/^\S{20,}$/.test(token)) return "Isso não parece uma chave da Hostinger (é um texto comprido). Copie a chave inteira e mande de novo:  hostinger SUA-CHAVE";
  const t = await HG.testarChave(token);
  if (!t.ok) return `❌ Essa chave não serve: ${t.motivo}.\n\n${HG.PASSOS_HOSTINGER}`;
  salvarNoConfig("hostinger", { ...(config.hostinger || {}), token }, ".antes-hostinger");
  E.log("Hostinger: chave conferida e salva.");
  return (
    `✅ Chave da Hostinger conferida e salva.\n` +
    (t.temCartao ? `Forma de pagamento padrão: ${t.cartao}.\n` : `⚠️ Não achei forma de pagamento padrão. Salve um cartão em https://hpanel.hostinger.com/billing/payment-methods antes de comprar.\n`) +
    (config.cloudflare?.token ? "" : `⚠️ Falta conectar a Cloudflare (é ela que liga o domínio ao site). Mande:  cloudflare\n`) +
    `Para comprar:  comprar 19999999999 nomedaempresa.com.br\nPor segurança, apague a mensagem em que você mandou a chave.`
  );
}

const dinheiro = (v, moeda) => /BRL/i.test(moeda) ? `R$ ${v.toFixed(2).replace(".", ",")}` : `${v.toFixed(2)} ${moeda}`;

async function pedirCompra(partes) {
  if (!config.hostinger?.token) return `Para comprar domínios sozinho, o bot precisa da chave da Hostinger.\n\n${HG.PASSOS_HOSTINGER}`;
  if (!config.cloudflare?.token) return `Antes de comprar, conecte a Cloudflare (é ela que liga o domínio ao site, de graça).\n\n${CF.PASSOS_CF}`;
  partes = partes.filter((p) => !/^dom[ií]nio$/i.test(p));
  const domBruto = partes.find((p) => p.includes("."));
  const dom = CF.limparDominio(domBruto);
  const alvo = partes.filter((p) => p !== domBruto).join("");
  if (!dom || !alvo) return "Mande assim:  comprar 19999999999 nomedaempresa.com.br\n(o número do cliente e o domínio que você quer comprar para ele)";
  const s = siteDoAlvo(alvo);
  if (!s) return `Não achei o cliente ${alvo}. Confira o número (ou mande o nome do site, o final do link depois de /s/).`;
  if (s.semSite) return `${s.nome} ainda não tem site montado. Quando o site estiver pronto, mande de novo.`;
  const est = E.estadoAtual();
  if (est.dominios?.[dom]) return `${dom} já está na sua lista (mande "dominios" para ver).`;
  const q = await HG.consultar(config, dom);
  if (!q.livre) return `❌ ${dom} não está livre para compra${q.restricao ? ` (${q.restricao})` : ""}. Tente outro nome.`;
  const limite = HG.limiteDe(config, q.moeda);
  if (q.premium) return `❌ ${dom} é um domínio "premium" (mais caro que o normal): ${dinheiro(q.preco, q.moeda)}. Por segurança o bot não compra esse. Tente outro nome.`;
  if (q.preco > limite) return `❌ ${dom} custa ${dinheiro(q.preco, q.moeda)} no 1º ano, acima do seu limite de ${dinheiro(limite, q.moeda)}. O bot não comprou.`;
  est.compra_pendente = { dominio: dom, slug: s.slug, nome: s.nome, item: q.item, preco: q.preco, renovacao: q.renovacao, moeda: q.moeda, em: new Date().toISOString() };
  E.salvar();
  return (
    `🛒 ${dom} está livre!\n` +
    `Preço: ${dinheiro(q.preco, q.moeda)} pelo 1º ano${q.renovacao && q.renovacao !== q.preco ? ` (a renovação depois custa ${dinheiro(q.renovacao, q.moeda)}/ano)` : ""}, no cartão padrão da Hostinger.\n` +
    `Site: ${s.nome}${q.restricao ? `\nRegra deste tipo de domínio: ${q.restricao}` : ""}\n\n` +
    `Confirma a compra? Responda  sim  (ou  não). Vale por 30 minutos.`
  );
}

async function confirmarCompra(sim) {
  const est = E.estadoAtual();
  const p = est.compra_pendente;
  if (!p || Date.now() - new Date(p.em).getTime() > 30 * 60_000) {
    if (p) { delete est.compra_pendente; E.salvar(); }
    return sim ? 'Não tem nenhuma compra esperando confirmação. Para comprar:  comprar 19999999999 nomedaempresa.com.br' : null;
  }
  delete est.compra_pendente;
  E.salvar();
  if (!sim) return `Ok, não comprei ${p.dominio}.`;
  const idsAntes = (await HG.assinaturas(config).catch(() => [])).map((x) => String(x.id));
  const r = await HG.comprar(config, p.dominio, p.item);
  est.dominios ??= {};
  est.dominios[p.dominio] = { slug: p.slug, nome: p.nome, em: new Date().toISOString(), hostinger: { comprado_em: new Date().toISOString(), pedido: r.pedido ?? null, preco: p.preco, moeda: p.moeda, ids_antes: idsAntes } };
  E.salvar();
  const renovOff = await desligarRenovacaoDe(p.dominio, est.dominios[p.dominio]).catch(() => false);
  if (!renovOff) { est.dominios[p.dominio].hostinger.avisar_renovacao = true; E.salvar(); }
  E.log(`Hostinger: comprado ${p.dominio} (${dinheiro(p.preco, p.moeda)}) para o site ${p.slug}${r.pagamentoPendente ? " (pagamento ainda processando)" : ""}.`);
  acordarDominios();
  return (
    `✅ Compra feita: ${p.dominio} (${dinheiro(p.preco, p.moeda)}, 1 ano).\n` +
    (r.pagamentoPendente ? `A Hostinger ainda está processando o pagamento. Se não registrar sozinho, abra https://hpanel.hostinger.com/domains e termine o registro lá.\n` : "") +
    `Agora eu faço o resto sozinho: espero o registro, aponto o domínio para a Cloudflare e ligo ao site de ${p.nome}. Te aviso quando estiver no ar (costuma levar de 30 minutos a algumas horas).\n` +
    (renovOff ? `🔒 Renovação automática DESLIGADA: depois de 1 ano a Hostinger não cobra de novo.` : `🔒 Vou desligar a renovação automática assim que a Hostinger criar a assinatura (te aviso). Depois de 1 ano ela não cobra de novo.`) +
    ` 30 dias antes de vencer eu te aviso, caso o cliente queira pagar mais um ano.`
  );
}

// desliga a renovação automática do domínio (só 1 ano). Devolve true se já está desligada.
async function desligarRenovacaoDe(dom, d) {
  if (d.hostinger.renovacao_off) return true;
  const a = HG.assinaturaDo(await HG.assinaturas(config), dom, d.hostinger.ids_antes || []);
  if (!a) return false;
  if (a.is_auto_renewed !== false) await HG.desligarRenovacao(config, a.id);
  d.hostinger.assinatura = String(a.id);
  d.hostinger.renovacao_off = new Date().toISOString();
  if (a.expires_at) d.vence = a.expires_at;
  E.salvar();
  E.log(`Hostinger: renovação automática de ${dom} desligada (assinatura ${a.id}).`);
  return true;
}

// passos de um domínio comprado na Hostinger: registro -> zona na Cloudflare -> servidores DNS
async function avancarHostinger(dom, d) {
  if (!d.hostinger.renovacao_off) {
    const ok = await desligarRenovacaoDe(dom, d).catch((e) => { E.log(`Hostinger: não consegui desligar a renovação de ${dom}: ${e.message}`); return false; });
    if (ok && d.hostinger.avisar_renovacao) { delete d.hostinger.avisar_renovacao; E.salvar(); await avisarDono(`🔒 Renovação automática de ${dom} desligada: depois de 1 ano a Hostinger não cobra de novo.`).catch(() => {}); }
    if (!ok && !d.hostinger.lembrado_renovacao && Date.now() - new Date(d.em).getTime() > 6 * 3_600_000) {
      d.hostinger.lembrado_renovacao = true;
      E.salvar();
      await avisarDono(`⚠️ Não consegui desligar sozinho a renovação automática de ${dom}. Desligue em https://hpanel.hostinger.com/billing/subscriptions (procure o domínio e toque em "Desativar renovação automática"), senão ela cobra de novo daqui 1 ano.`).catch(() => {});
    }
  }
  if (!d.zona) {
    const s = await HG.situacao(config, dom);
    if (s.estado !== "registrado") {
      const horas = (Date.now() - new Date(d.em).getTime()) / 3_600_000;
      if (horas > 3 && !d.lembrado_registro) {
        d.lembrado_registro = true;
        E.salvar();
        const v = s.verificacao ? ` A Hostinger pede: ${JSON.stringify(s.verificacao).slice(0, 200)}` : "";
        await avisarDono(`⏳ ${dom} ainda não foi registrado pela Hostinger (situação: ${s.status || s.estado}).${v}\nConfira em https://hpanel.hostinger.com/domains (às vezes ela pede para confirmar um e-mail ou um código por SMS).`).catch(() => {});
      }
      return false;
    }
    d.vence = s.vence || d.vence;
    const z = await CF.prepararZona(config, dom);
    d.zona = z.id;
    d.ns = z.ns;
    E.salvar();
    await CF.publicarWorker(config, CF.mapaDe(E.estadoAtual().dominios));
  }
  if (!d.hostinger.ns_ok) {
    await HG.trocarNameservers(config, dom, d.ns);
    d.hostinger.ns_ok = new Date().toISOString();
    E.salvar();
    E.log(`Hostinger: servidores DNS de ${dom} apontados para a Cloudflare.`);
    await CF.pedirChecagem(config, d.zona);
  }
  return true;
}

// 30 dias antes de vencer, avisa (uma vez por domínio e vencimento)
async function avisarVencimentos() {
  const est = E.estadoAtual();
  for (const [dom, d] of Object.entries(est.dominios || {})) {
    if (!d.vence) continue;
    const dias = Math.ceil((new Date(d.vence).getTime() - Date.now()) / 86_400_000);
    if (dias > 30 || dias < -40 || d.avisado_vence === d.vence) continue;
    d.avisado_vence = d.vence;
    E.salvar();
    await avisarDono(`📅 O domínio ${dom} (${d.nome}) vence em ${new Date(d.vence).toLocaleDateString("pt-BR")}${dias > 0 ? ` (daqui ${dias} dias)` : " (já venceu)"}. ${d.hostinger ? "A renovação automática está desligada: se não fizer nada, ele NÃO renova e o site sai do ar nesse endereço (continua no link do GitHub). Se o cliente quiser pagar mais um ano, renove em https://hpanel.hostinger.com/domains." : "Se não renovar, o site sai do ar nesse endereço (continua no link do GitHub)."}`).catch(() => {});
  }
}

// a cada 10 minutos confere os domínios que estão esperando o registro.br
let dominiosRodando = false, acordarDominios = () => {};
async function vigiarDominios() {
  if (dominiosRodando) return acordarDominios();
  dominiosRodando = true;
  let voltas = 0;
  try {
    while (true) {
      const est = E.estadoAtual();
      if (voltas % 144 === 0) await avisarVencimentos().catch((e) => E.log("Erro ao checar vencimentos:", e.message));
      const pend = Object.entries(est.dominios || {}).filter(([, d]) => (!d.no_ar && (d.zona || d.hostinger)) || (d.hostinger && !d.hostinger.renovacao_off));
      if (!config.cloudflare?.token || (!pend.length && !Object.values(est.dominios || {}).some((d) => d.vence))) break;
      voltas++;
      for (const [dom, d] of pend) {
        try {
          if (d.hostinger && config.hostinger?.token && !(await avancarHostinger(dom, d))) continue;
          if (!d.zona || d.no_ar) continue;
          if (voltas % 6 === 0) await CF.pedirChecagem(config, d.zona);
          const z = await CF.statusZona(config, d.zona);
          if (z.status !== "active") {
            const horas = (Date.now() - new Date(d.em).getTime()) / 3_600_000;
            if (horas > 24 && !d.lembrado) {
              d.lembrado = true;
              E.salvar();
              await avisarDono(d.hostinger
                ? `⏳ O domínio ${dom} (${d.nome}) ainda não foi confirmado pela Cloudflare. Já apontei os servidores DNS na Hostinger; às vezes leva até 48 horas. Eu continuo conferindo.`
                : `⏳ O domínio ${dom} (${d.nome}) ainda não foi confirmado. Confira no registro.br se os servidores DNS são estes:\n${textoNS(z.ns.length ? z.ns : d.ns || [])}`).catch(() => {});
            }
            continue;
          }
          await ligarDominioNoAr(dom, d);
          await avisarDono(`🌐 O site de ${d.nome} está no ar em https://${dom} (e www.${dom}). O cadeado (https) pode levar uns 15 minutos para aparecer.`).catch(() => {});
        } catch (e) {
          d.erro = e.message.slice(0, 160);
          E.salvar();
          E.log(`Domínio ${dom}: ${e.message}`);
        }
      }
      await new Promise((ok) => { const t = setTimeout(ok, 10 * 60_000); acordarDominios = () => { clearTimeout(t); ok(); }; });
    }
  } finally {
    dominiosRodando = false;
    acordarDominios = () => { vigiarDominios(); };
  }
}
acordarDominios = () => { vigiarDominios(); };

// ---------- aprendizado: lições de cada conversa e estudo diário ----------
let filaAprender = Promise.resolve();
const aprendizadoLigado = () => config.aprendizado?.ativo !== false && (config.ia?.provedor || "assinatura") === "assinatura";
function aprender(c, resultado) {
  if (!aprendizadoLigado()) return;
  filaAprender = filaAprender.then(() => aprenderComConversa(config, c, resultado)).catch((e) => E.log("Erro ao aprender com a conversa:", e.message));
}

async function vigiarEstudo() {
  if (!aprendizadoLigado() || config.aprendizado?.estudo_diario === false) return;
  while (true) {
    let espera = 60 * 60_000;
    try {
      const est = E.estadoAtual();
      const hoje = E.hojeChave(FUSO);
      if (est.ultimo_estudo !== hoje) {
        await estudarUmTema(config);
        est.ultimo_estudo = hoje;
        E.salvar();
      }
    } catch (e) {
      E.log("Erro no estudo diário:", e.message);
      espera = 3 * 60 * 60_000;
    }
    await new Promise((r) => setTimeout(r, espera));
  }
}

// ---------- busca automática de leads ----------
let errosBusca = 0, avisoBusca = 0, ultimaBusca = null;
async function vigiarBusca() {
  if ((config.ia?.provedor || "assinatura") !== "assinatura" || config.busca?.ativa === false) {
    E.log("Busca automática de leads desligada (precisa do Claude da assinatura).");
    return;
  }
  const metaNormal = config.busca?.leads_por_dia ?? 50;
  const maxNormal = config.busca?.max_buscas_por_dia ?? 25;
  const meta0 = metaNormal;
  E.log(`Busca automática: até ${meta0} leads novos por dia, pelo Brasil todo.`);
  while (true) {
    let espera = 20 * 60 * 1000;
    // o comando "mais" aumenta a meta de hoje (e as buscas permitidas para chegar nela)
    const ex = extraDeHoje();
    const meta = metaNormal + ex.leads;
    const maxBuscas = maxNormal + Math.ceil(ex.leads * 1.5);
    try {
      const hoje = achadosHoje(FUSO);
      const naFila = E.proximosLeads().filter(leadDeSite).length;
      if (hoje.leads >= meta) E.log(`Busca: meta de hoje atingida (${hoje.leads} leads). Volta amanhã.`);
      // fila quase vazia: o limite diário dobra, para o bot nunca ficar parado sem ninguém para abordar
      const limite = naFila < 10 ? maxBuscas * 2 : maxBuscas;
      if (hoje.leads >= meta) {}
      else if (hoje.buscas >= limite) E.log(`Busca: limite de ${limite} buscas por dia atingido. Volta amanhã.`);
      else if (naFila >= 400) E.log(`Busca: pausada, já há ${naFila} empresas na fila esperando mensagem.`);
      if (hoje.leads < meta && hoje.buscas < limite && naFila < 400) {
        const novos = await buscarLote(config, 10);
        ultimaBusca = { em: Date.now(), texto: novos < 0 ? `as cidades escolhidas (${(config.busca?.cidades || []).join(", ")}) já foram todas pesquisadas nesta semana; deixe a busca no Brasil todo para achar mais` : `${novos} empresa(s) nova(s)` };
        if (novos < 0) espera = 3 * 3600_000;
        if (novos > 0) acordarAgendador();
        if (novos >= 0) espera = aleatorio(2, 5) * 60 * 1000;
      }
      errosBusca = 0;
    } catch (e) {
      E.log("Erro na busca de leads:", e.message);
      ultimaBusca = { em: Date.now(), texto: `ERRO: ${e.message.slice(0, 160)}` };
      espera = 30 * 60 * 1000;
      // avisa você no WhatsApp (no máximo a cada 6 horas), em vez de falhar em silêncio
      if (++errosBusca >= 2 && Date.now() - avisoBusca > 6 * 3600_000) {
        avisoBusca = Date.now();
        await avisarDono(`⚠️ A busca de leads não está funcionando: ${e.message}\nDepois de resolver, rode o Diagnostico.command para conferir.`).catch(() => {});
      }
    }
    await new Promise((r) => { const t = setTimeout(r, espera); acordarBusca = () => { clearTimeout(t); r(); }; });
    acordarBusca = () => {};
  }
}
let acordarBusca = () => {};

async function agendador() {
  if (agendadorRodando) return;
  agendadorRodando = true;
  E.log("Agendador iniciado.");
  while (true) {
    let espera = 60_000;
    try {
      if (sock?.user) espera = await passoDoAgendador();
      await conferirSilencio();
    } catch (e) {
      E.log("Erro no agendador:", e.message);
      espera = 2 * 60 * 1000;
    }
    await new Promise((r) => {
      const t = setTimeout(r, espera);
      acordarAgendador = () => { clearTimeout(t); r(); };
    });
    acordarAgendador = () => {};
  }
}
// a busca chama isto quando acha leads novos: a mensagem sai assim que for seguro
let acordarAgendador = () => {};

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
  // nada novo do cliente desde a minha última mensagem (ex.: já respondi tudo junto): não responde de novo
  const ultimoMeu = c.historico.map((h) => h.de).lastIndexOf("eu");
  if (c.etapa !== "cliente" && !c.historico.slice(ultimoMeu + 1).some((h) => h.de === "cliente")) return;
  ocupados.add(tel);
  try {
    if (c.etapa === "cliente" && c.cliente?.tipo === "site") {
      await atenderSite(c);
    } else if (c.etapa === "cliente") {
      await atenderCliente(c);
    } else if (c.link_enviado_em && CK.caktoConfigurada(config) && CK.parecePagamento(ultimaDoCliente(c))) {
      await clienteDizQuePagou(c);
    } else {
      const d = await decidir({ config: cfgDe(c), estrategia: roteiroDe(c), contato: c, tarefa: "resposta", aprendizado: textoAprendizado(c.lead.nicho), portfolio: portfolioPara(c) });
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
    const respostaAntes = c.ultima_resposta;
    const humanoAntes = c.historico.some((h) => h.de === "cliente" && !h.auto);
    const nossaUltima = [...c.historico].reverse().find((h) => h.de === "eu");
    const desdeNossa = nossaUltima ? Date.now() - new Date(nossaUltima.em).getTime() : Infinity;
    E.registrar(c, "cliente", texto);
    // resposta automática do WhatsApp Business: o bot responde normalmente (sem dizer que viu que é automática),
    // mas só UMA vez por conversa, para não ficar respondendo a robô em círculo.
    if (!["cliente", "humano", "optout"].includes(c.etapa) && !temMidia(m) && pareceAutomatica(texto, desdeNossa, humanoAntes)) {
      const ultimaAuto = c.historico.slice(0, -1).map((h, i) => (h.auto ? i : -1)).filter((i) => i >= 0).pop();
      const jaRespondeuAuto = ultimaAuto !== undefined && c.historico.slice(ultimaAuto + 1, -1).some((h) => h.de === "eu");
      c.historico[c.historico.length - 1].auto = true;
      if (jaRespondeuAuto && !humanoAntes) {
        c.ultima_resposta = respostaAntes;
        E.salvar();
        E.log(`[${c.lead.nome}] outra mensagem automática da empresa (já respondi uma; espero a pessoa): ${texto.slice(0, 80)}`);
        setTimeout(() => sock?.readMessages?.([m.key]).catch(() => {}), aleatorio(5000, 40000));
        continue;
      }
      E.log(`[${c.lead.nome}] mensagem automática da empresa (respondo normalmente): ${texto.slice(0, 80)}`);
    }
    E.salvar();
    E.log(`[${c.lead.nome}] cliente: ${texto.slice(0, 80)}`);
    // marca como lida depois de alguns segundos, como uma pessoa faria
    setTimeout(() => sock?.readMessages?.([m.key]).catch(() => {}), aleatorio(3000, 25000));
    if (c.etapa !== "cliente") await conferirReclamacao(c, texto);

    // cliente de site: guarda fotos/logo/documentos e atualiza o site depois que ele terminar de mandar
    if (c.etapa === "cliente" && c.cliente?.tipo === "site") {
      let midia = false;
      if (temMidia(m)) {
        try {
          const arq = await salvarMidia(Baileys, sock, m, pastaMidia(c));
          if (arq) {
            (c.material ??= []).push({ arquivo: arq, legenda: legendaDa(m) });
            midia = true;
          }
        } catch (e) {
          E.log(`[${c.lead.nome}] não consegui baixar o arquivo:`, e.message);
        }
      }
      E.salvar();
      // "pronto" que chega enquanto monto (ou logo depois): não precisa de outra resposta
      if (!midia && PRONTO.test(texto) && texto.length < 30 && !c.material?.length && (ocupados.has(tel) || Date.now() - new Date(c.cliente.publicado_em || 0).getTime() < 15 * 60_000)) continue;
      agendarResposta(tel, midia ? 90_000 : 0); // fotos: espera também o resto chegar
      continue;
    }

    // material do cardápio: fotos, PDF ou link (o bot monta sozinho)
    if (aceitaMaterial(c)) {
      let recebeu = false;
      if (temMidia(m)) {
        try {
          const arq = await salvarMidia(Baileys, sock, m, pastaMidia(c));
          if (arq) {
            (c.material ??= []).push({ arquivo: arq, legenda: legendaDa(m) });
            recebeu = true;
          }
        } catch (e) {
          E.log(`[${c.lead.nome}] não consegui baixar o arquivo:`, e.message);
        }
      }
      const site = String(config.github?.site || "").toLowerCase();
      const links = (texto.match(URL_CLIENTE) || []).filter((u) => !site || !u.toLowerCase().startsWith(site));
      if (links.length && (c.etapa !== "cliente" || !c.cliente?.publicado || /card[aá]pio|ifood|menu/i.test(texto))) {
        c.links_material = [...(c.links_material || []), ...links];
        recebeu = true;
      }
      if (recebeu) {
        E.salvar();
        agendarMaterial(c, PRONTO.test(texto) ? 3000 : 90_000); // espera o resto chegar
        continue;
      }
      if ((c.material?.length || c.links_material?.length) && PRONTO.test(texto)) {
        agendarMaterial(c, 2000);
        continue;
      }
      // "pronto" que chega quando já estou montando (ou acabei de montar): não precisa de outra resposta
      if (PRONTO.test(texto) && texto.length < 30 && (ocupados.has(tel) || Date.now() - (c.material_em || 0) < 15 * 60_000)) continue;
    }

    if (c.etapa === "optout") continue;
    if (c.etapa === "humano") {
      // você está cuidando; o bot fica quieto, a não ser para conferir um pagamento
      if (!(c.link_enviado_em && !c.cliente && CK.caktoConfigurada(config) && CK.parecePagamento(texto))) continue;
      clearTimeout(esperas.get(tel));
      esperas.set(tel, setTimeout(() => clienteDizQuePagou(c).catch((e) => E.log("Erro ao conferir pagamento:", e.message)), 5000));
      continue;
    }
    if (c.etapa !== "cliente" && pareceOptout(texto, produtoDe(c))) {
      clearTimeout(esperas.get(tel));
      const despedida = "Tudo bem, desculpe o incômodo! Não vou mais te mandar mensagens. Sucesso para vocês.";
      await enviar(c.jid, [despedida]);
      E.registrar(c, "eu", despedida);
      E.marcarOptout(tel);
      E.salvar();
      E.log(`[${c.lead.nome}] opt-out`);
      continue;
    }

    // Demora de 1 a 5 minutos, como uma pessoa; várias mensagens seguidas viram uma resposta só.
    const ms = agendarResposta(tel);
    E.log(`[${c.lead.nome}] respondo em ~${Math.round(ms / 60_000 * 10) / 10} min`);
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

  const lido = await GH.lerCardapioSeExistir(config, c.cliente.slug);
  const json = lido?.json || c.cliente.rascunho || cardapioNovo(c.cliente.slug, c.lead);
  const d = await atender({ config, contato: c, cardapio: json, url, ativacao: json.demo, semCardapio: !lido });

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
  const lido = await GH.lerCardapioSeExistir(config, slug);
  if (!lido) {
    // cardápio ainda não montado: guarda no rascunho e usa quando o material chegar
    const { novo, resumo, erros } = aplicar(c.cliente.rascunho || cardapioNovo(slug, c.lead), c.cliente.pendente);
    if (erros.length) {
      c.cliente.pendente = [];
      return falar(c, [`Só para eu acertar: ${erros.join("; ")}`]);
    }
    if (c.cliente.pendente.some((a) => a.tipo === "mudar_info" && a.campo === "whatsapp")) c.cliente.whatsapp_confirmado = true;
    c.cliente.rascunho = novo;
    c.cliente.pendente = [];
    E.salvar();
    return falar(c, [`Anotado ✅ (${resumo.join("; ")}). Assim que chegar o cardápio (fotos, PDF ou link), eu monto tudo e te mando o link.`]);
  }
  const { json, sha } = lido;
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

// ---------- clientes de site (depois do pagamento) ----------
const reais = (v) => `R$ ${Number(v).toFixed(2).replace(".", ",")}`;
const slugDoSite = (url) => (url && /\/s\/[^/]+/.test(url) ? new URL(url).pathname.split("/").filter(Boolean).pop() : null);

async function ativarClienteSite(c, { valorPago = null, entrada = null } = {}) {
  const of = config.oferta || {};
  const metade = of.valor_metade || 148.5;
  const total = of.valor_total || 297;
  // segunda metade: só no "metade agora, metade depois"
  let saldo = 0;
  if (entrada === true) saldo = metade;
  else if (entrada === false) saldo = 0;
  else if (valorPago != null) saldo = valorPago >= total - 1 || c.condicao === "metade_do_valor" ? 0 : metade;
  else saldo = c.condicao === "entrada_50" ? metade : 0;
  const demo = E.estadoAtual().demos?.[E.soDigitos(c.telefone)];
  let slug = c.cliente?.slug || demo?.slug || slugDoSite(c.lead.demo);
  if (!slug && config.github?.token) slug = await GH.slugLivreSite(config, c.lead.nome, c.lead.cidade);
  c.cliente = {
    tipo: "site",
    slug,
    url: slug ? urlDoSite(config, slug) : "",
    desde: new Date().toISOString(),
    pago: valorPago,
    saldo,
    saldo_cobrado_em: null,
  };
  c.etapa = "cliente";
  E.salvar();
  await falar(c, [
    `Pagamento confirmado, muito obrigado pela confiança! Agora vou deixar o site da empresa completo, com a cara de vocês.`,
    "Me mande por aqui, no seu tempo:\n" +
      "• O logo da empresa\n" +
      "• Fotos do trabalho, do local ou da equipe (quanto mais, melhor)\n" +
      "• Os serviços ou produtos que vocês oferecem (se puder, com uma frase sobre cada)\n" +
      "• Um pouco da história da empresa e o que vocês têm de diferente\n" +
      "• Endereço e horário de atendimento\n" +
      "• Instagram e e-mail, se tiverem",
    'Pode mandar em várias mensagens. Quando terminar, escreva "pronto" que eu monto e te mando o link.',
  ]);
  E.log(`[${c.lead.nome}] virou cliente de site (${slug || "sem slug"}), saldo ${reais(saldo)}`);
  await avisarDono(`💰 ${c.lead.nome} fechou o site${valorPago ? ` (${reais(valorPago)})` : ""}${saldo ? `, falta a segunda metade (${reais(saldo)}) na entrega` : ""}. O bot já pediu o material.\n${c.cliente.url}`);
  aprender(c, "ganho");
}

async function atenderSite(c) {
  const cl = c.cliente;
  const of = config.oferta || {};
  if (cl.saldo > 0 && cl.saldo_cobrado_em && CK.parecePagamento(ultimaDoCliente(c))) {
    if (CK.caktoConfigurada(config)) await conferirPagamentos().catch((e) => E.log("Erro ao consultar a Cakto:", e.message));
    if (!(c.cliente.saldo > 0)) return; // achou e já agradeceu
    await falar(c, ["Obrigado! Assim que o pagamento aparecer aqui eu te confirmo."]);
    return avisarDono(`🧾 ${c.lead.nome} disse que pagou a segunda metade (${reais(cl.saldo)}). Se confirmar por fora, mande: pago ${E.soDigitos(c.jid)}`);
  }
  if (!config.github?.token || !cl.slug) {
    await falar(c, ["Recebi, obrigado! Já vou preparar e te mando por aqui."]);
    return passarClienteParaHumano(c, "Falta conectar o GitHub para o bot publicar o site sozinho (rode o Instalar de novo).");
  }
  const arquivos = (c.material || []).filter((a) => fs.existsSync(a.arquivo));
  const lido = await GH.lerSiteSeExistir(config, cl.slug);
  const site = lido?.json || siteDemo(c.lead, cl.slug, config.vendedor);
  if (arquivos.length) await falar(c, [sorteio(["Recebi! Já estou montando o site, te mando o link em alguns minutos.", "Chegou tudo aqui. Montando o site, já te mando o link.", "Perfeito, recebi. Vou atualizar o site e em alguns minutos te mando."])]);
  const conversa = c.historico.slice(-16).map((m) => `${m.de === "eu" ? "VOCÊ" : "CLIENTE"}: ${m.texto}`).join("\n");
  c.material = []; // o que chegar enquanto monto entra na próxima rodada
  E.salvar();
  let ed;
  try {
    ed = await editarSite(config, { site, conversa, arquivos, primeira: Boolean(site.demo), saldo: cl.saldo || 0 });
  } catch (e) {
    c.material = [...arquivos, ...(c.material || [])];
    E.salvar();
    throw e;
  }
  if (ed.acao === "passar_para_humano") {
    await falar(c, ed.mensagens.slice(0, 2));
    return passarClienteParaHumano(c, ed.resumo_para_dono || `Última mensagem: "${ultimaDoCliente(c)}"`);
  }
  if (!ed.publicar) {
    await falar(c, ed.mensagens.slice(0, 3));
    if (ed.aprovado && cl.publicado_em) await cobrarSaldo(c);
    return;
  }

  const { novo, fotos } = aplicarEdicao(site, ed, arquivos);
  const primeiraVersao = Boolean(site.demo);
  novo.demo = false;
  const commit = await GH.gravarVarios(
    config,
    [{ caminho: `sites/${cl.slug}.json`, texto: JSON.stringify(novo, null, 2) + "\n" }, ...fotos],
    `${cl.slug}: site ${primeiraVersao ? "montado" : "atualizado"} pelo WhatsApp`,
  );
  cl.publicado_em = new Date().toISOString();
  E.salvar();
  E.log(`[${c.lead.nome}] site ${primeiraVersao ? "montado" : "atualizado"} (${fotos.length} foto(s))`);
  const ok = await GH.esperarPublicacao(config, commit);
  if (ok === false) {
    await falar(c, ["Deu um problema para publicar, já estou vendo e te aviso por aqui."]);
    return passarClienteParaHumano(c, "A publicação do site no GitHub falhou. Veja a aba Actions do repositório.");
  }
  const msgs = [`${ok ? "O site já está no ar" : "Enviei. Em 2 ou 3 minutos o site aparece aqui"}: ${cl.url}`, ...ed.mensagens.slice(0, 2)];
  await falar(c, msgs);
  if (ed.aprovado) await cobrarSaldo(c);
  await avisarDono(`🌐 Site da ${c.lead.nome} ${primeiraVersao ? "montado com o material do cliente" : "atualizado"}: ${cl.url}`);
}

// Segunda metade: cobrada quando o cliente aprova o site pronto.
async function cobrarSaldo(c) {
  const cl = c.cliente;
  const link = config.oferta?.link_metade;
  if (!(cl.saldo > 0) || cl.saldo_cobrado_em || !link) return;
  await falar(c, [`Para finalizar, a segunda metade (${reais(cl.saldo)}) é por este link: ${link}`, "É só pagar por Pix ou cartão. Depois disso, sempre que precisar ajustar algo, é só me chamar aqui."]);
  cl.saldo_cobrado_em = new Date().toISOString();
  c.link_enviado_em = cl.saldo_cobrado_em;
  E.salvar();
  await avisarDono(`💳 ${c.lead.nome} aprovou o site. Segunda metade cobrada (${reais(cl.saldo)}): ${cl.url}`);
}

async function saldoPago(c, valor) {
  const cl = c.cliente;
  cl.saldo = 0;
  cl.quitado_em = new Date().toISOString();
  E.salvar();
  await falar(c, ["Pagamento da segunda metade confirmado, muito obrigado! O site está quitado. Sempre que precisar ajustar algo, é só me chamar aqui."]);
  await avisarDono(`💰 ${c.lead.nome} pagou a segunda metade${valor ? ` (${reais(valor)})` : ""}. Site quitado: ${cl.url}`);
}


// ---------- status pelo WhatsApp, aviso quando o bot fica parado e atualização a distância ----------
const VERSAO = (() => { try { return fs.readFileSync(E.caminho("..", "VERSAO.txt"), "utf8").trim(); } catch { return "?"; } })();
const haQuanto = (t) => { const m = Math.round((Date.now() - t) / 60_000); return m < 60 ? `${m} min` : m < 2880 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} dias`; };

// Por que não está saindo mensagem para empresas novas agora? ("" = está enviando normalmente)
function motivoParado() {
  const est = E.estadoAtual();
  if (!sock?.user || !conectado) return "o WhatsApp está desconectado (reconectando)";
  if (est.saude?.pausado_ate && Date.now() < new Date(est.saude.pausado_ate).getTime())
    return `pausado por segurança até ${new Date(est.saude.pausado_ate).toLocaleString("pt-BR")} (alguém reclamou: ${est.saude.ultima_reclamacao?.quem || "?"})`;
  const fila = E.proximosLeads().filter(leadDeSite);
  if (!fila.length) {
    const b = ultimaBusca ? ` Última busca (há ${haQuanto(ultimaBusca.em)}): ${ultimaBusca.texto}.` : " A busca ainda não terminou nenhuma pesquisa desde que o bot ligou.";
    return `não há empresas na fila: a busca ainda não achou nenhuma.${b}`;
  }
  if (E.enviosHoje(FUSO) >= limiteDeHoje()) return `limite de hoje atingido (${E.enviosHoje(FUSO)}/${limiteDeHoje()}, aquecimento do número). Amanhã sobe, ou mande "resetar" para zerar hoje.`;
  const naHora = fila.filter((l) => naJanela(fusoDo(l)));
  if (!naHora.length) return "fora do horário de envio (8h às 21h no horário de cada cidade)";
  if (!naHora.some(previaPronta)) return `esperando as prévias dos sites ficarem prontas (${naHora.length} empresa(s))${ultimoErroPrevias ? `. Último erro ao montar: ${ultimoErroPrevias}` : ""}`;
  return "";
}

function statusTexto() {
  const est = E.estadoAtual();
  const cs = Object.values(est.contatos || {});
  const conta = (f) => cs.filter(f).length;
  const fila = E.proximosLeads().filter(leadDeSite);
  const hoje = achadosHoje(FUSO);
  const ultimoEnvio = Math.max(0, ...(est.envios_recentes ?? []));
  const motivo = motivoParado();
  return [
    `📊 Status do bot (versão ${VERSAO})`,
    `WhatsApp: ${sock?.user && conectado ? "conectado ✅" : "reconectando ⏳"}`,
    `Empresas novas abordadas hoje: ${E.enviosHoje(FUSO)}/${limiteDeHoje()}${ultimoEnvio ? ` (última mensagem há ${haQuanto(ultimoEnvio)})` : ""}`,
    `Fila: ${fila.length} empresa(s) esperando a primeira mensagem`,
    `Busca hoje: ${hoje.leads} empresa(s) em ${hoje.buscas} busca(s)${ultimaBusca ? ` | última há ${haQuanto(ultimaBusca.em)}: ${ultimaBusca.texto}` : ""}`,
    `Conversas: ${conta((c) => c.etapa === "abordado")} abordadas, ${conta((c) => ["interessado", "diagnostico", "proposta", "negociacao"].includes(c.etapa))} em negociação, ${conta((c) => ["fechamento", "aguardando_pagamento"].includes(c.etapa))} aguardando pagamento, ${conta((c) => c.cliente)} cliente(s)`,
    motivo ? `⚠️ Por que não está mandando agora: ${motivo}` : "✅ Mandando mensagens normalmente.",
  ].join("\n");
}

// Avisa você se passar 3 horas sem nenhuma mensagem para empresa nova, quando deveria estar enviando.
let avisoSilencio = 0;
const ligouEm = Date.now();
async function conferirSilencio() {
  const est = E.estadoAtual();
  const ultimo = Math.max(ligouEm, ...(est.envios_recentes ?? []));
  if (Date.now() - ultimo < 3 * 3600_000 || Date.now() - avisoSilencio < 6 * 3600_000) return;
  const motivo = motivoParado();
  if (!motivo || /fora do horário|limite de hoje/.test(motivo)) return;
  avisoSilencio = Date.now();
  await avisarDono(`⚠️ Faz ${haQuanto(ultimo)} que não mando mensagem para nenhuma empresa nova.\nMotivo: ${motivo}\nMande "status" para ver mais.`).catch(() => {});
}

// Baixa a versão mais nova do pacote (GitHub), troca os arquivos (config, conversas e WhatsApp ficam) e reinicia.
const URL_PACOTE = config.atualizacao?.url || "https://raw.githubusercontent.com/lehalgustavo-lgtm/CARDAPIOS/main/vendas/Mesa-Digital.zip";
async function autoAtualizar() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mesa-atualizar-"));
  const zip = path.join(tmp, "pacote.zip");
  const r = await fetch(`${URL_PACOTE}?t=${Date.now()}`);
  if (!r.ok) throw new Error(`não consegui baixar a versão nova (HTTP ${r.status})`);
  fs.writeFileSync(zip, Buffer.from(await r.arrayBuffer()));
  execFileSync("unzip", ["-q", "-o", zip, "-d", tmp], { timeout: 120_000 });
  const novo = path.join(tmp, "mesa-digital");
  if (!fs.existsSync(path.join(novo, "bot", "src", "index.js"))) throw new Error("o pacote baixado veio incompleto");
  const versaoNova = (() => { try { return fs.readFileSync(path.join(novo, "VERSAO.txt"), "utf8").trim(); } catch { return "?"; } })();
  const raiz = E.caminho("..");
  const pkg = (d) => { try { return fs.readFileSync(path.join(d, "bot", "package.json"), "utf8"); } catch { return ""; } };
  const mudouPacotes = pkg(novo) !== pkg(raiz);
  execFileSync("cp", ["-R", `${novo}/.`, `${raiz}/`], { timeout: 120_000 });
  if (mudouPacotes) {
    const env = { ...process.env, PATH: `${path.dirname(process.execPath)}:${process.env.PATH}` };
    execFileSync("npm", ["install", "--omit=dev", "--no-audit", "--no-fund"], { cwd: E.caminho(), env, timeout: 10 * 60_000, stdio: "ignore" });
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  return versaoNova;
}

// ---------- seus comandos ----------
const COMANDO = /^\s*(pago|paga|pagou|voltar|parar|ajuda|comandos|status|situa[çc][ãa]o|atualizar|mais|resetar|reset|zerar|github|token|limite|cloudflare|dom[ií]nios?|hostinger|comprar|sim|n[ãa]o)\b/i;
const AJUDA = `Comandos (mande para este número):
• status → o que o bot está fazendo agora e, se não estiver mandando mensagens, o motivo
• github SUA-CHAVE → troca a chave do GitHub (eu confiro se ela grava antes de salvar). Só "github" mostra como criar a chave
• cloudflare SUA-CHAVE → conecta a Cloudflare (grátis) para o bot ligar domínios sozinho. Só "cloudflare" mostra como criar a chave
• dominio 19999999999 empresa.com.br → liga o domínio que o cliente registrou ao site dele (com https). O bot diz o que trocar no registro.br e avisa quando estiver no ar
• hostinger SUA-CHAVE → conecta a Hostinger para o bot comprar domínios. Só "hostinger" mostra como criar a chave
• comprar 19999999999 empresa.com.br → o bot confere se está livre e o preço, pede o seu "sim", compra só 1 ano (sem renovação automática) e liga ao site sozinho
• dominios → lista os domínios e se já estão no ar
• limite 50 → contatos novos por dia, já valendo hoje (sem a subida gradual)
• resetar → zera as buscas e os envios de hoje: os limites diários voltam do zero ("resetar pausa" também tira a pausa de proteção, se houver)
• mais 50 20 → hoje o bot busca mais 50 empresas e aborda mais 20, além do normal (os números você escolhe)
• atualizar → o bot baixa a versão mais nova e reinicia sozinho (não precisa do Mac na mão)
• pago 19999999999 → a empresa pagou o site: o bot pede o material e monta o site (escreva "pago 19999999999 entrada" se foi só a metade). Se ela já é cliente, registra a segunda metade
• (cardápio) pago 19999999999 → o restaurante pagou: o bot confirma WhatsApp e mesas, ativa o cardápio e passa a atender as mudanças. Se o lead não tinha link de demonstração: pago 19999999999 nome-do-cardapio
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
    }) ||
    leadAindaSemConversa(com55)
  );
}

// Restaurante da lista que ainda não recebeu mensagem (ex.: fechou com você por fora)
function leadAindaSemConversa(com55) {
  const lead = E.todosLeads().find((l) => {
    const a = E.soDigitos(l.telefone);
    return a.length >= 10 && a.slice(-8) === com55.slice(-8) && (a.startsWith("55") ? a : "55" + a).slice(2, 4) === com55.slice(2, 4);
  });
  if (!lead) return null;
  const c = E.criarContato(lead);
  c.jid = `${E.soDigitos(c.telefone)}@s.whatsapp.net`;
  return c;
}

async function comandoDoDono(texto) {
  const [, cmdBruto, resto = ""] = texto.match(/^\s*(\S+)\s*(.*)$/s) || [];
  const cmd = (cmdBruto || "").toLowerCase();
  const partes = resto.split(/\s+/).filter(Boolean);
  const slugDado = partes.find((p) => /[a-z]/.test(p) && /^[a-z0-9-]+$/.test(p) && !p.startsWith("wa"));
  const numero = E.soDigitos(partes.filter((p) => p !== slugDado).join(""));
  const responderDono = (t) => avisarDono(t);

  // "resetar": zera as buscas e os envios de hoje (os limites diários voltam do zero)
  // "limite 50": contatos novos por dia, já a partir de hoje (sem a subida gradual do aquecimento)
  if (cmd === "limite") {
    const n = parseInt(partes[0], 10);
    if (!Number.isFinite(n) || n < 1 || n > 200) return responderDono(`Mande assim:  limite 50\n(hoje o limite é ${limiteDeHoje()} contatos novos por dia)`);
    const arq = E.caminho("config.json");
    const cfg = JSON.parse(fs.readFileSync(arq, "utf8"));
    cfg.limites = { ...(cfg.limites || {}), novos_contatos_por_dia: n, aquecimento: { ...(cfg.limites?.aquecimento || {}), inicio: n } };
    cfg.busca = { ...(cfg.busca || {}), leads_por_dia: Math.max(n, cfg.busca?.leads_por_dia ?? 50) };
    fs.copyFileSync(arq, arq + ".antes-limite");
    fs.writeFileSync(arq + ".tmp", JSON.stringify(cfg, null, 2));
    fs.renameSync(arq + ".tmp", arq);
    config.limites = cfg.limites;
    config.busca = cfg.busca;
    R.meta = n;
    R.inicio = n;
    E.log(`Comando "limite": ${n} contatos novos por dia, a partir de hoje.`);
    acordarAgendador();
    acordarBusca();
    const feitos = E.enviosHoje(FUSO);
    const faltam = Math.max(0, limiteDeHoje() - feitos);
    const fila = E.proximosLeads().filter(leadDeSite).length;
    const reduzido = E.estadoAtual().saude?.reduzido_ate && Date.now() < new Date(E.estadoAtual().saude.reduzido_ate).getTime();
    return responderDono(
      `✅ Limite: ${n} contatos novos por dia, já valendo hoje (${feitos}/${limiteDeHoje()}).\n` +
        `Continua no máximo ${R.porHora} por hora e só das ${R.janelas[0][0]}h às ${R.janelas[0][1]}h, para o envio não parecer robô: os ${faltam} que faltam hoje levam umas ${Math.ceil(faltam / R.porHora)} hora(s).\n` +
        `Fila agora: ${fila} empresa(s)${fila < faltam ? "; a busca continua achando mais ao longo do dia" : ""}.` +
        (reduzido ? `\n⚠️ O ritmo está pela metade por proteção (pouca gente respondeu). Para tirar: resetar pausa` : "") +
        `\n⚠️ Número novo mandando muito de uma vez tem mais risco de bloqueio do WhatsApp. Se aparecer reclamação, o bot pausa sozinho e te avisa.`,
    );
  }

  if (cmd === "github" || cmd === "token") return responderDono(await trocarTokenGithub(resto));
  if (cmd === "cloudflare") return responderDono(await trocarChaveCloudflare(resto));
  if (cmd === "hostinger") return responderDono(await trocarChaveHostinger(resto));
  if (cmd === "comprar") {
    try { return responderDono(await pedirCompra(partes)); }
    catch (e) { E.log("Erro no comando comprar:", e.message); return responderDono(`❌ Não consegui consultar o domínio: ${e.message}`); }
  }
  if (/^(sim|n[ãa]o)$/.test(cmd) && E.estadoAtual().compra_pendente) {
    try { const t = await confirmarCompra(cmd === "sim"); if (t) return responderDono(t); return; }
    catch (e) { E.log("Erro na compra do domínio:", e.message); return responderDono(`❌ A compra NÃO foi feita: ${e.message}
Confira em https://hpanel.hostinger.com/domains e, se quiser, tente de novo.`); }
  }
  if (/^dom[ií]nios$/.test(cmd)) return responderDono(listaDominios());
  if (/^dom[ií]nio$/.test(cmd)) {
    try { return responderDono(await comandoDominio(partes)); }
    catch (e) { E.log("Erro no comando dominio:", e.message); return responderDono(`❌ Não consegui ligar o domínio: ${e.message}`); }
  }

  if (cmd === "resetar" || cmd === "reset" || cmd === "zerar") return responderDono(resetarHoje(partes.some((p) => /pausa|liberar/i.test(p))));

  // "mais 50 20": busca mais 50 empresas e aborda mais 20 hoje, além do normal
  if (cmd === "mais") {
    const [nl, ne] = partes.map((p) => parseInt(p, 10)).filter((n) => Number.isFinite(n) && n >= 0);
    const leads = Math.min(200, nl ?? 50);
    const envios = Math.min(50, ne ?? 20);
    const est = E.estadoAtual();
    const dia = E.hojeChave(FUSO);
    est.extra_por_dia = Object.fromEntries(Object.entries(est.extra_por_dia ?? {}).filter(([d]) => d >= dia));
    const x = (est.extra_por_dia[dia] ??= { leads: 0, envios: 0 });
    x.leads += leads;
    x.envios += envios;
    E.salvar();
    E.log(`Comando "mais": +${leads} empresas para buscar e +${envios} contatos novos hoje.`);
    acordarBusca();
    acordarAgendador();
    const fila = E.proximosLeads().filter(leadDeSite).length;
    const faltam = Math.max(0, limiteDeHoje() - E.enviosHoje(FUSO));
    const horas = Math.ceil(faltam / R.porHora);
    return responderDono(
      `✅ Combinado: hoje o bot busca mais ${leads} empresas qualificadas e aborda mais ${envios} além do normal.\n` +
        `Agora: ${E.enviosHoje(FUSO)}/${limiteDeHoje()} contatos novos hoje, ${fila} empresa(s) na fila.\n` +
        `Para proteger o número, continua no máximo ${R.porHora} por hora e só das ${R.janelas[0][0]}h às ${R.janelas[0][1]}h: os ${faltam} que faltam levam umas ${horas} hora(s)` +
        `${fila < faltam ? `, e as que faltam na fila vão chegando conforme a busca acha (cada busca leva de 1 a 5 minutos)` : ""}.\n` +
        `Mande "status" para acompanhar.`,
    );
  }

  if (cmd === "status" || /^situa/.test(cmd)) { await esperarConexao(60_000).catch(() => {}); return responderDono(statusTexto()); }
  if (cmd === "atualizar") {
    await responderDono(`⏳ Baixando a versão mais nova (agora: ${VERSAO})...`);
    try {
      const v = await autoAtualizar();
      await responderDono(`✅ Atualizado para a versão ${v}. Reiniciando o bot (leva uns 30 segundos). Depois mande "status".`);
      E.log(`Atualizado para ${v}: reiniciando.`);
      E.salvar();
      setTimeout(() => process.exit(75), 3000); // 75 = "reinicie": o Iniciar.command (e o servidor) ligam de novo
    } catch (e) {
      await responderDono(`❌ Não consegui atualizar: ${e.message}`);
    }
    return;
  }
  if (!["pago", "paga", "pagou", "voltar", "parar"].includes(cmd)) return responderDono(AJUDA);
  let c = acharPorNumero(numero);

  if (cmd === "parar" || cmd === "voltar") {
    if (!c) return responderDono(`Não achei o contato ${numero || "(sem número)"}.`);
    c.etapa = cmd === "parar" ? "humano" : c.cliente ? "cliente" : "interessado";
    E.salvar();
    return responderDono(`${cmd === "parar" ? "⏸️ Bot parado" : "▶️ Bot de volta"} para ${c.lead.nome}.`);
  }

  // pago (site): primeira vez ativa; se já é cliente com segunda metade pendente, dá baixa
  if (c && produtoDe(c) === "site") {
    if (c.cliente?.tipo === "site") {
      if (c.cliente.saldo > 0) {
        await saldoPago(c, null);
        return responderDono(`✅ Segunda metade de ${c.lead.nome} registrada. Site quitado.`);
      }
      return responderDono(`${c.lead.nome} já é cliente e não tem nada pendente.`);
    }
    const entrada = /\bentrada|metade\b/i.test(resto) ? true : /\b(total|integral|tudo)\b/i.test(resto) ? false : null;
    await ativarClienteSite(c, { entrada });
    return responderDono(`✅ ${c.lead.nome} agora é cliente de site${c.cliente.saldo ? ` (falta a segunda metade: ${reais(c.cliente.saldo)})` : ""}. O bot já pediu o material.\n${c.cliente.url}`);
  }
  // pago
  if (!config.github?.token) return responderDono("Falta conectar o GitHub (token) para eu editar os cardápios. Rode o instalador de novo.");
  if (!c && !slugDado) return responderDono(`Não achei o contato ${numero || "(sem número)"}. Mande: pago 19999999999 nome-do-cardapio`);
  let slug = slugDado || slugDoLead(c);
  let json = null;
  try {
    if (slug) json = (await GH.lerCardapioSeExistir(config, slug))?.json ?? null;
    if (!json && c) slug = await GH.slugLivre(config, c.lead.nome, c.lead.cidade); // monta do zero com o material
  } catch (e) {
    return responderDono(`Não consegui abrir o cardápio "${slug}": ${e.message}`);
  }
  if (!json && !c) return responderDono(`Não achei o cardápio "${slug}".`);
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
  c.cliente = {
    slug,
    url: GH.urlDoCardapio(config, slug),
    desde: new Date().toISOString(),
    pendente: [],
    alteracoes: [],
    publicado: Boolean(json),
    rascunho: json ? null : cardapioNovo(slug, c.lead),
  };
  c.etapa = "cliente";
  E.salvar();

  const msgs = [`Pagamento confirmado, muito obrigado! 🎉 Bem-vindos à ${config.vendedor.empresa}.`];
  const temCardapio = json?.categorias?.length;
  if (!json || json.demo) {
    msgs.push(
      `Agora vou montar o cardápio da ${c.lead.nome} completinho. Me manda por aqui, no seu tempo:\n` +
        `${temCardapio ? "" : "• O cardápio completo (fotos de cada página, PDF ou o link do iFood/Instagram/site)\n"}` +
        "• Fotos dos pratos (se puder, escreve o nome do prato na legenda)\n" +
        "• O logo da casa\n" +
        `• Qual WhatsApp vai receber os pedidos${json?.whatsapp ? ` (hoje está ${json.whatsapp})` : ""}, de preferência o do caixa\n` +
        "• Quantas mesas vocês têm\n" +
        "• Endereço e horário de funcionamento",
    );
    msgs.push("Pode mandar tudo junto, em várias mensagens. Quando terminar, escreve \"pronto\" que eu monto e te mando o link 🙂");
  } else {
    msgs.push("Sempre que quiser mudar preço, prato, foto ou horário, é só me mandar aqui que eu atualizo.");
  }
  await falar(c, msgs);
  E.log(`[${c.lead.nome}] virou cliente (${slug})`);
  aprender(c, "ganho");
}

// ---------- material do restaurante (cardápio, fotos, logo) ----------
const timersMaterial = new Map();
const sorteio = (lista) => lista[Math.floor(Math.random() * lista.length)];
const pastaMidia = (c) => E.caminho("data", "midia", E.soDigitos(c.telefone || c.jid));
const PRONTO = /^\s*(pronto|terminei|acabei|[eé] isso|s[oó] isso|foi tudo|mandei tudo|t[aá] a[ií]|segue)\b/i;
const URL_CLIENTE = /https?:\/\/[^\s]+/gi;

// Quem pode mandar material: cliente que pagou, ou restaurante interessado ainda sem demonstração própria.
const aceitaMaterial = (c) =>
  c.cliente?.tipo !== "site" &&
  (c.etapa === "cliente" || (produtoDe(c) === "cardapio" && !c.cliente && !["optout", "humano", "sem_whatsapp", "perdido"].includes(c.etapa) && c.ultima_resposta));

function agendarMaterial(c, ms) {
  const tel = E.soDigitos(c.telefone);
  clearTimeout(esperas.get(tel)); // a resposta vem depois de montar
  clearTimeout(timersMaterial.get(tel));
  timersMaterial.set(tel, setTimeout(() => processarMaterial(c).catch((e) => E.log("Erro no material:", e.message)), ms));
}

async function processarMaterial(c) {
  const tel = E.soDigitos(c.telefone);
  if (ocupados.has(tel)) return agendarMaterial(c, 20_000);
  const material = c.material || [];
  const links = c.links_material || [];
  if (!material.length && !links.length) return;
  if (!config.github?.token) {
    await falar(c, ["Recebi, obrigado! Já vou montar e te mando por aqui."]);
    return avisarDono(`📎 ${c.lead.nome} mandou o cardápio/fotos, mas falta conectar o GitHub para eu montar sozinho. Rode o instalador de novo.`);
  }
  ocupados.add(tel);
  try {
    c.material = [];
    c.links_material = [];
    c.material_em = Date.now();
    E.salvar();
    await falar(c, [sorteio(["Recebi! Já estou montando, te mando o link em alguns minutos ✍️", "Chegou tudo aqui! Montando o cardápio, já te mando ✍️", "Perfeito, recebi. Vou montar e em alguns minutos te mando o link."])]);

    let slug = c.cliente?.slug || c.demo_slug || slugDoLead(c);
    const lido = slug ? await GH.lerCardapioSeExistir(config, slug) : null;
    if (!slug) slug = await GH.slugLivre(config, c.lead.nome, c.lead.cidade);
    const atual = lido?.json || c.cliente?.rascunho || cardapioNovo(slug, c.lead);
    const leitura = await lerMaterial(config, { nome: c.lead.nome, material, links, cardapioAtual: atual });
    const { novo, fotos, resumo, avisos } = juntar(atual, leitura, material, slug);

    if (!novo.categorias?.length) {
      c.material = material; // guarda as fotos para quando o cardápio chegar
      E.salvar();
      await falar(c, ["Ainda não consegui ler o cardápio. Me manda fotos nítidas de cada página, um PDF ou o link (iFood, Instagram ou site)?"]);
      return;
    }
    // WhatsApp dos pedidos já confirmado por mensagem: já ativa
    let ativou = false;
    if (c.cliente?.whatsapp_confirmado && novo.demo && /^\d{12,13}$/.test(novo.whatsapp || "")) {
      novo.demo = false;
      ativou = true;
      resumo.push("cardápio ativado");
    }
    const problemas = validar(novo);
    if (problemas.length) {
      await falar(c, ["Montei quase tudo, só vou conferir um detalhe e já te mando."]);
      if (c.cliente) return passarClienteParaHumano(c, `O cardápio montado ficou inválido (${problemas.join("; ")}).`);
      return avisarDono(`⚠️ O cardápio montado para ${c.lead.nome} ficou inválido: ${problemas.join("; ")}`);
    }
    const commit = await GH.gravarVarios(
      config,
      [{ caminho: `restaurantes/${slug}.json`, texto: JSON.stringify(novo, null, 2) + "\n" }, ...fotos],
      `${slug}: cardápio montado pelo WhatsApp (${resumo.join(", ") || "atualização"})`,
    );
    const url = GH.urlDoCardapio(config, slug);
    if (c.cliente) Object.assign(c.cliente, { slug, url, rascunho: null, publicado: true });
    else {
      c.demo_slug = slug;
      c.lead.demo = url;
    }
    E.salvar();
    E.log(`[${c.lead.nome}] cardápio montado: ${resumo.join(", ")}`);
    const ok = await GH.esperarPublicacao(config, commit);
    if (ok === false) {
      await falar(c, ["Deu um probleminha para publicar, já estou vendo e te aviso."]);
      return avisarDono(`⚠️ A publicação do cardápio de ${c.lead.nome} falhou. Veja a aba Actions do repositório.`);
    }
    const msgs = [`Pronto! Montei o cardápio da ${c.lead.nome}${resumo.length ? ` com ${resumo.join(", ")}` : ""}: ${url}`];
    if (avisos.length) msgs.push(`Só me ajuda com isto: ${avisos.join("; ")}.`);
    if (!c.cliente) msgs.push("Abre no celular e dá uma olhada. O que achou?");
    else if (ativou) msgs.push(`Já está valendo: os pedidos chegam no WhatsApp ${novo.whatsapp}. Os QR codes das mesas para imprimir estão aqui (4 por folha A4): ${url}mesas.html`, "Confere com calma e me diz se quer mudar algo 🙂");
    else if (novo.demo) msgs.push("Confere com calma e me diz se quer mudar algo. Quando estiver tudo certo, me confirma o WhatsApp dos pedidos e quantas mesas vocês têm, que eu ativo e te mando os QR codes.");
    else msgs.push("Já está no ar, nos mesmos QR codes. Quer mudar mais alguma coisa?");
    await falar(c, msgs);
    await avisarDono(`🧾 Cardápio da ${c.lead.nome} ${c.cliente ? "atualizado" : "montado (demonstração)"}: ${resumo.join(", ")}\n${url}`);
  } catch (e) {
    E.log(`[${c.lead.nome}] erro ao montar o cardápio:`, e.message);
    await falar(c, ["Vou precisar de um minutinho a mais para montar, já te retorno."]).catch(() => {});
    await avisarDono(`⚠️ Não consegui montar o cardápio de ${c.lead.nome} sozinho: ${e.message}`);
  } finally {
    ocupados.delete(tel);
  }
}

// ---------- pagamentos (Cakto) ----------
const aguardandoPagamento = () =>
  Object.values(E.estadoAtual().contatos).filter(
    (c) => (c.link_enviado_em && !c.cliente && c.etapa !== "optout") || (c.cliente?.tipo === "site" && c.cliente.saldo > 0 && c.cliente.saldo_cobrado_em),
  );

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
      if (c.cliente?.tipo === "site") await saldoPago(c, CK.valorDoPedido(p));
      else await pagamentoIdentificado(c, p);
    }
    return sobras;
  } finally {
    vigiando = false;
  }
}

async function pagamentoIdentificado(c, p) {
  E.log(`[${c.lead.nome}] pagamento identificado na Cakto: ${CK.descrever(p)}`);
  if (produtoDe(c) === "site") {
    c.pagamento = { em: new Date().toISOString(), pedido: CK.idDoPedido(p) };
    return ativarClienteSite(c, { valorPago: CK.valorDoPedido(p) });
  }
  const slug = slugDoLead(c);
  c.pagamento = { em: new Date().toISOString(), pedido: CK.idDoPedido(p) };
  let json = null;
  try {
    if (slug && config.github?.token) ({ json } = await GH.lerCardapio(config, slug));
  } catch (e) {
    E.log(`[${c.lead.nome}] não abri o cardápio ${slug}:`, e.message);
  }
  if (!json && !config.github?.token) {
    c.etapa = "humano";
    E.salvar();
    await falar(c, ["Pagamento confirmado, muito obrigado! 🎉 Já vou preparar tudo e te chamo por aqui."]);
    return avisarDono(`💰 ${c.lead.nome} pagou (${CK.descrever(p)}), mas falta conectar o GitHub para eu montar o cardápio sozinho.`);
  }
  // sem demonstração própria (veio da busca): cria um endereço novo e pede o material
  await ativarCliente(c, json ? slug : await GH.slugLivre(config, c.lead.nome, c.lead.cidade), json);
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
      produtoDe(c) === "site"
        ? "Obrigado! Assim que o pagamento aparecer aqui eu te confirmo e já começo o site de vocês."
        : "Obrigado! 🙌 Assim que o pagamento aparecer aqui eu já ativo o cardápio de vocês e te aviso.",
      "No cartão e no Pix costuma ser na hora.",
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
let ultimaQueda = 0;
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
    // sinal de vida a cada 15 s: impede que o roteador ou a rede derrubem a conexão parada
    keepAliveIntervalMs: 15_000,
    connectTimeoutMs: 60_000,
    defaultQueryTimeoutMs: 90_000,
    retryRequestDelayMs: 500,
  });

  sock.ev.on("creds.update", saveCreds);
  sock.ev.on("messages.upsert", (ev) => aoReceber(ev).catch((e) => E.log("Erro ao receber:", e.message)));
  // No servidor (sem tela para escanear QR): PAREAR=5511999998888 npm start mostra um código de 8 letras.
  const numeroParear = ((d) => (d.length === 10 || d.length === 11 ? "55" + d : d))(E.soDigitos(process.env.PAREAR || ""));
  let pediuCodigo = false;
  sock.ev.on("connection.update", ({ connection, lastDisconnect, qr }) => {
    if (qr && numeroParear.length >= 12) {
      if (!pediuCodigo) {
        pediuCodigo = true;
        sock
          .requestPairingCode(numeroParear)
          .then((cod) => {
            const bonito = String(cod).replace(/(.{4})(?=.)/, "$1-");
            console.log(`\n================  CÓDIGO: ${bonito}  ================`);
            console.log("No celular do número de vendas: WhatsApp > Aparelhos conectados > Conectar aparelho >");
            console.log('"Conectar com número de telefone" e digite o código acima (vale por poucos minutos).\n');
          })
          .catch((e) => E.log("Não consegui pedir o código de pareamento:", e.message));
      }
    } else if (qr) {
      console.log("\nEscaneie com o WhatsApp do número de vendas (Aparelhos conectados > Conectar aparelho):\n");
      qrcode.generate(qr, { small: true });
    }
    if (connection === "open") {
      conectado = true;
      if (quedasSeguidas > 0 && ultimaQueda) E.log(`WhatsApp reconectado em ${Math.round((Date.now() - ultimaQueda) / 1000)} s (nenhuma mensagem se perde).`);
      quedasSeguidas = 0;
      fs.writeFileSync(ARQ_IDENT, String(identAtual));
      E.log(`Conectado como ${sock.user?.id}. Empresas na fila: ${E.proximosLeads().filter(leadDeSite).length}`);
      if (numeroParear) {
        // modo pareamento: só conecta, salva a sessão e sai (o serviço do servidor liga o bot de verdade)
        E.log("Pareamento concluído.");
        setTimeout(() => process.exit(0), 4000);
        return;
      }
      agendador();
      if (!vigiaIniciada) {
        vigiaIniciada = true; vigiarPagamentos(); vigiarBusca(); vigiarDemos(); vigiarEstudo(); vigiarDominios();
        setTimeout(() => avisarDono(`✅ Bot ligado (versão ${VERSAO}). Mande "status" a qualquer hora para ver o que ele está fazendo.`).catch(() => {}), 20_000);
      }
    }
    if (connection === "close") {
      conectado = false;
      ultimaQueda = Date.now();
      const codigo = lastDisconnect?.error?.output?.statusCode;
      if (codigo === DisconnectReason.loggedOut || codigo === 403) {
        const registrado = estadoAuth?.creds?.registered || estadoAuth?.creds?.me;
        const aviso = codigo === 403
          ? "O WhatsApp BLOQUEOU este número (código 403). O bot parou de enviar."
          : "O WhatsApp desconectou o bot (sessão encerrada no celular ou número banido).";
        E.log(`🚫 ${aviso}`);
        E.log("   Abra o WhatsApp no celular: se aparecer aviso de banimento, peça revisão pelo próprio app.");
        E.log("   Se foi só desconectado, apague a pasta bot/auth e conecte de novo (Iniciar no Mac, ou parear no servidor).");
        fs.writeFileSync(E.caminho("data", "ALERTA.txt"), `${new Date().toISOString()} ${aviso}\n`);
        // aviso na tela do Mac (o WhatsApp do número pode estar bloqueado)
        if (process.platform === "darwin") execFile("osascript", ["-e", `display notification "${aviso}" with title "Mesa Digital" sound name "Basso"`], () => {});
        if (registrado) process.exit(3); // 3 = não reiniciar sozinho (o servidor respeita)
        fs.rmSync(E.caminho("auth"), { recursive: true, force: true });
        setTimeout(conectar, 5000);
        return;
      }
      quedasSeguidas++;
      const erro = lastDisconnect?.error;
      const detalhe = [erro?.message, erro?.data ? JSON.stringify(erro.data).slice(0, 200) : ""].filter(Boolean).join(" | ");
      // 428/408/503: queda comum do WhatsApp (renova a conexão de tempos em tempos); volta em 1 s.
      const rotineira = [428, 408, 503, 515].includes(codigo) && quedasSeguidas <= 2;
      E.log(rotineira ? `WhatsApp renovou a conexão (código ${codigo}); reconectando em 1 s...` : `Conexão caiu (código ${codigo}${detalhe ? `: ${detalhe}` : ""}). Reconectando...`);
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
      try { sock?.end?.(undefined); } catch {}
      setTimeout(conectar, rotineira ? 1000 : quedasSeguidas < 5 ? 3000 : Math.min(60_000, 5000 * quedasSeguidas));
    }
  });
}

conectar();
