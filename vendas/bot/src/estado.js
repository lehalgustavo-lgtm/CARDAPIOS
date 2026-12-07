// Estado persistente do bot: contatos, histórico, opt-outs e contagem diária.
// Tudo em arquivos JSON/CSV simples dentro de data/, fácil de ler e corrigir à mão.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "csv-parse/sync";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const caminho = (...p) => path.join(raiz, ...p);

const ARQ_ESTADO = caminho("data", "estado.json");
const ARQ_OPTOUT = caminho("data", "optout.txt");
const ARQ_LEADS = caminho("data", "leads.csv");
const ARQ_LOG = caminho("data", "atividade.log");

export function carregarConfig() {
  const arq = caminho("config.json");
  if (!fs.existsSync(arq)) {
    throw new Error("Falta o config.json. Copie config.example.json para config.json e preencha.");
  }
  return JSON.parse(fs.readFileSync(arq, "utf8"));
}

// produto "site" (padrão): roteiro de sites; "cardapio": conversas antigas de cardápio digital.
export function carregarEstrategia(produto = "site") {
  const arq = produto === "cardapio" ? "estrategia-cardapio.md" : "estrategia-negociacao.md";
  return fs.readFileSync(path.join(raiz, "..", "references", arq), "utf8");
}

export const soDigitos = (s) => String(s ?? "").replace(/\D/g, "");

export function log(...partes) {
  const linha = `[${new Date().toISOString()}] ${partes.join(" ")}`;
  console.log(linha);
  fs.appendFileSync(ARQ_LOG, linha + "\n");
}

// ---------- estado.json ----------
let estado = null;

export function estadoAtual() {
  if (!estado) {
    estado = fs.existsSync(ARQ_ESTADO)
      ? { contatos: {}, envios_por_dia: {}, ...JSON.parse(fs.readFileSync(ARQ_ESTADO, "utf8")) }
      : { contatos: {}, envios_por_dia: {} };
  }
  return estado;
}

export function salvar() {
  const tmp = ARQ_ESTADO + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(estadoAtual(), null, 2));
  fs.renameSync(tmp, ARQ_ESTADO);
}

export function contato(telefone) {
  return estadoAtual().contatos[soDigitos(telefone)];
}

export function criarContato(lead) {
  const tel = soDigitos(lead.telefone);
  const c = {
    telefone: tel,
    jid: null,
    lead,
    etapa: "novo",
    historico: [], // { de: "eu" | "cliente", texto, em }
    followups: 0,
    ultimo_envio: null,
    ultima_resposta: null,
    resumo_para_dono: null,
  };
  estadoAtual().contatos[tel] = c;
  return c;
}

export function registrar(c, de, texto) {
  c.historico.push({ de, texto, em: new Date().toISOString() });
  if (de === "eu") c.ultimo_envio = new Date().toISOString();
  else c.ultima_resposta = new Date().toISOString();
}

export function hojeChave(fuso) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: fuso }).format(new Date());
}

export function enviosHoje(fuso) {
  return estadoAtual().envios_por_dia[hojeChave(fuso)] ?? 0;
}

export function contarEnvioNovo(fuso) {
  const k = hojeChave(fuso);
  estadoAtual().envios_por_dia[k] = (estadoAtual().envios_por_dia[k] ?? 0) + 1;
}

// ---------- opt-out ----------
export function optouts() {
  if (!fs.existsSync(ARQ_OPTOUT)) return new Set();
  return new Set(fs.readFileSync(ARQ_OPTOUT, "utf8").split(/\r?\n/).map(soDigitos).filter(Boolean));
}

export function marcarOptout(telefone) {
  const tel = soDigitos(telefone);
  if (!optouts().has(tel)) fs.appendFileSync(ARQ_OPTOUT, tel + "\n");
  const c = contato(tel);
  if (c) c.etapa = "optout";
}

// ---------- leads.csv ----------
// Junta a sua lista (leads.csv) com a que o bot acha sozinho (leads-auto.csv). A sua vem primeiro.
export function todosLeads() {
  const linhas = [];
  for (const arq of [ARQ_LEADS, caminho("data", "leads-auto.csv")]) {
    if (!fs.existsSync(arq)) continue;
    linhas.push(...parse(fs.readFileSync(arq, "utf8"), { columns: true, skip_empty_lines: true, trim: true, bom: true, relax_column_count: true }));
  }
  return linhas;
}

export function proximosLeads() {
  const linhas = todosLeads();
  const bloqueados = optouts();
  const vistos = new Set();
  return linhas.filter((l) => {
    const tel = soDigitos(l.telefone);
    if (tel.length < 12 || vistos.has(tel)) return false;
    vistos.add(tel);
    return !bloqueados.has(tel) && !contato(tel);
  })
    // os mais qualificados primeiro (a sua lista, sem pontuação, continua na frente)
    .map((l, i) => ({ l, i, p: l.pontos ? Number(l.pontos) : l.produto ? 0 : 1000 }))
    .sort((a, b) => b.p - a.p || a.i - b.i)
    .map((x) => x.l);
}
