// Diagnóstico da busca de leads: testa, passo a passo, tudo de que a busca depende e faz uma busca de verdade.
// Uso: Diagnostico.command (ou node src/diagnostico.js). Grava tudo em data/diagnostico.txt.
import fs from "node:fs";
import os from "node:os";
import { execFileSync } from "node:child_process";
import * as E from "./estado.js";

const linhas = [];
const dizer = (t = "") => { console.log(t); linhas.push(t); };
const ok = (t) => dizer(`  ✅ ${t}`);
const ruim = (t) => dizer(`  ❌ ${t}`);
const info = (t) => dizer(`  • ${t}`);
let problemas = 0;
const falhou = (t) => { problemas++; ruim(t); };
const salvar = () => { try { fs.writeFileSync(E.caminho("data", "diagnostico.txt"), linhas.join("\n") + "\n"); } catch {} };

const env = { ...process.env };
delete env.ANTHROPIC_API_KEY;
env.PATH = [`${os.homedir()}/.local/bin`, `${os.homedir()}/.claude/local`, "/opt/homebrew/bin", "/usr/local/bin", env.PATH].join(":");
const rodar = (cmd, args, ms = 60_000, entrada) => {
  try {
    return { saida: execFileSync(cmd, args, { env, cwd: os.tmpdir(), timeout: ms, encoding: "utf8", input: entrada, stdio: ["pipe", "pipe", "pipe"], maxBuffer: 20 * 1024 * 1024 }), codigo: 0 };
  } catch (e) {
    return { saida: String(e.stdout || ""), erros: String(e.stderr || e.message || ""), codigo: e.status ?? (e.code === "ENOENT" ? "ENOENT" : 1) };
  }
};

dizer("=== Diagnóstico da busca de leads ===");
dizer(new Date().toLocaleString("pt-BR"));
let versao = "?";
try { versao = fs.readFileSync(E.caminho("..", "VERSAO.txt"), "utf8").trim(); } catch {}
info(`Versão do bot: ${versao}`);
info(`Pasta: ${E.caminho()}`);
info(`Node: ${process.version}`);

// 1) configuração
dizer("\n1) Configuração");
let config = {};
try {
  config = JSON.parse(fs.readFileSync(E.caminho("config.json"), "utf8"));
  ok("config.json lido");
} catch (e) {
  falhou(`não consegui ler o config.json (${e.message}). Rode o Instalar.command.`);
}
const prov = config.ia?.provedor || "assinatura";
if (prov !== "assinatura") falhou(`a IA está como "${prov}": a busca só funciona com o Claude da assinatura ("assinatura"). Rode o Instalar.command.`);
else ok("IA: Claude da sua assinatura");
const b = config.busca || {};
if (b.ativa === false) falhou('a busca está DESLIGADA no config.json ("busca": {"ativa": false}). Troque para true.');
else ok("busca automática ligada");
info(`modelo da busca: ${b.modelo || "haiku"} | meta: ${b.leads_por_dia ?? 50} leads/dia | até ${b.max_buscas_por_dia ?? 40} buscas/dia (o dobro com a fila vazia) | qualificação mínima: ${b.pontuacao_minima ?? 4} pontos`);
info(`cidades: ${b.cidades?.length ? b.cidades.join(", ") : "Brasil todo"} | tipos: ${b.nichos?.length ? b.nichos.join(", ") : "todos"}`);

// 2) Claude Code
dizer("\n2) Claude Code (é ele que pesquisa na internet)");
const v = rodar("claude", ["--version"], 30_000);
let claudeOk = false;
if (v.codigo === "ENOENT") falhou("o Claude Code NÃO está instalado (ou não está no caminho). Rode o Instalar.command.");
else if (v.codigo !== 0) falhou(`o Claude Code não abriu: ${(v.erros || v.saida).trim().slice(0, 200)}`);
else {
  ok(`Claude Code instalado: ${v.saida.trim()}`);
  claudeOk = true;
  const a = rodar("claude", ["auth", "status", "--json"], 30_000);
  if (/"loggedIn"\s*:\s*true/.test(a.saida)) ok("logado na sua conta do claude.ai");
  else if (a.codigo === 0 || a.saida) { falhou("o Claude Code NÃO está logado. Abra o Terminal, digite: claude   e entre com a sua conta do claude.ai."); claudeOk = false; }
  else info("não consegui conferir o login por aqui; o teste abaixo confirma");
}

// 3) teste rápido e teste com pesquisa na web
const testar = (titulo, args, pedido, ms) => {
  const r = rodar("claude", args, ms, pedido);
  let j = null;
  try { j = JSON.parse(r.saida); } catch {}
  if (!j) {
    const msg = (r.erros || r.saida || "").trim();
    if (/unknown option|unrecognized|invalid option/i.test(msg)) falhou(`${titulo}: o Claude Code está DESATUALIZADO. No Terminal, rode:  claude update`);
    else if (/log ?in|not logged|authenticat/i.test(msg)) falhou(`${titulo}: o Claude Code não está logado. No Terminal, digite: claude`);
    else falhou(`${titulo}: resposta estranha: ${msg.slice(0, 300) || "(vazia)"}`);
    return null;
  }
  if (j.is_error) {
    const msg = String(j.result || j.subtype);
    if (/limit|quota|usage/i.test(msg)) falhou(`${titulo}: o limite do seu plano Claude acabou por agora (${msg.slice(0, 160)}). Ele volta sozinho em algumas horas.`);
    else falhou(`${titulo}: ${msg.slice(0, 300)}`);
    return null;
  }
  return j;
};
dizer("\n3) Teste rápido do Claude");
if (claudeOk) {
  const j = testar("teste rápido", ["-p", "--output-format", "json", "--model", "haiku", "--tools", "", "--no-session-persistence", "--setting-sources", "", "--strict-mcp-config"], "Responda só: OK", 120_000);
  if (j) ok(`o Claude respondeu: "${String(j.result).trim().slice(0, 40)}"`);
  else claudeOk = false;
}
dizer("\n4) Teste de pesquisa na internet");
if (claudeOk) {
  const j = testar("pesquisa na web", ["-p", "--output-format", "json", "--model", b.modelo || "haiku", "--tools", "WebSearch,WebFetch", "--allowedTools", "WebSearch,WebFetch", "--no-session-persistence", "--setting-sources", "", "--strict-mcp-config"], "Use a ferramenta de busca na web e pesquise: barbearia em Campinas whatsapp. Responda só com o nome de UMA barbearia que apareceu nos resultados.", 300_000);
  if (j) ok(`pesquisa funcionou (${j.num_turns} passos): "${String(j.result).trim().slice(0, 120)}"`);
  else claudeOk = false;
} else info("pulado (o Claude não está funcionando)");

// 5) o bot e a fila
dizer("\n5) O bot e a fila de leads");
const rodando = rodar("pgrep", ["-fl", "src/index.js"], 10_000);
if (rodando.saida.trim()) ok("o bot está rodando agora (Iniciar.command aberto)");
else info("o bot NÃO está rodando agora. A busca só acontece com o Iniciar.command aberto e o WhatsApp conectado.");
let fila = 0;
try {
  fila = E.proximosLeads().filter((l) => l.produto === "site" || (!l.produto && !l.exemplo)).length;
  info(`empresas na fila esperando a primeira mensagem: ${fila}`);
  if (fila >= (b.fila_alvo ?? 250)) info(`a fila tem ${b.fila_alvo ?? 250} ou mais: a busca para e volta quando a fila zerar (isso é normal).`);
} catch (e) { info(`não consegui ler a fila: ${e.message}`); }
try {
  const bj = JSON.parse(fs.readFileSync(E.caminho("data", "busca.json"), "utf8"));
  const dias = Object.entries(bj.por_dia || {}).slice(-5);
  if (dias.length) for (const [d, x] of dias) info(`${d}: ${x.leads} leads em ${x.buscas} buscas`);
  else info("a busca nunca terminou nenhuma pesquisa");
} catch { info("a busca nunca terminou nenhuma pesquisa (não existe data/busca.json)"); }
try {
  const log = fs.readFileSync(E.caminho("data", "atividade.log"), "utf8").split("\n");
  const rel = log.filter((l) => /Busca|busca|Agendador iniciado|Conectado|conectad/i.test(l)).slice(-12);
  if (rel.length) { info("últimos registros da busca:"); for (const l of rel) dizer("      " + l.slice(0, 220)); }
  else info("nenhum registro de busca no atividade.log (a busca nunca começou: o bot conectou no WhatsApp?)");
} catch { info("sem atividade.log ainda"); }

// 6) busca de verdade
dizer("\n6) Uma busca de verdade (leva de 1 a 5 minutos)");
salvar();
if (claudeOk && prov === "assinatura") {
  try {
    process.env.DEPURAR = "1";
    const { buscarLote } = await import("./buscador.js");
    const n = await buscarLote(config, 10);
    if (n > 0) ok(`${n} empresa(s) nova(s) encontrada(s) e colocada(s) na fila (data/leads-auto.csv)`);
    else if (n < 0) falhou(`as cidades escolhidas (${(b.cidades || []).join(", ")}) já foram todas pesquisadas nesta semana. Rode o Instalar e aperte Enter na pergunta das cidades para buscar no Brasil todo.`);
    else info("esta busca não trouxe empresas novas (acontece em algumas cidades e tipos de negócio; o bot passa para a próxima)");
  } catch (e) {
    falhou(`a busca deu erro: ${e.message}`);
  }
} else info("pulado (resolva os itens com ❌ acima primeiro)");

dizer(problemas ? `\nResultado: ${problemas} problema(s) encontrado(s). Resolva os itens com ❌ e rode o diagnóstico de novo.` : "\nResultado: tudo certo com a busca.");
dizer(`(Este relatório foi salvo em ${E.caminho("data", "diagnostico.txt")})`);
salvar();
