// Mostra o funil: quantos leads em cada etapa e quem precisa de você.
// Uso: npm run relatorio
import fs from "node:fs";
import * as E from "./estado.js";

const contatos = Object.values(E.estadoAtual().contatos);
const fila = E.proximosLeads().length;
const porEtapa = {};
for (const c of contatos) porEtapa[c.etapa] = (porEtapa[c.etapa] ?? 0) + 1;

const ordem = ["abordado", "interessado", "diagnostico", "proposta", "negociacao", "aguardando_pagamento", "cliente", "humano", "perdido", "optout", "sem_whatsapp"];
console.log(`\nLeads na fila (ainda não abordados): ${fila}`);
console.log(`Contatos abordados: ${contatos.length}`);
const responderam = contatos.filter((c) => c.ultima_resposta).length;
if (contatos.length) console.log(`Responderam: ${responderam} (${Math.round((100 * responderam) / contatos.length)}%)\n`);
for (const e of ordem) if (porEtapa[e]) console.log(`  ${e.padEnd(14)} ${porEtapa[e]}`);

const comVoce = contatos.filter((c) => c.etapa === "humano");
if (comVoce.length) {
  console.log("\nPrecisam de você:");
  for (const c of comVoce) {
    console.log(`  • ${c.lead.nome} - wa.me/${E.soDigitos(c.jid || c.telefone)}`);
    if (c.resumo_para_dono) console.log(`    ${c.resumo_para_dono}`);
  }
}

const clientes = contatos.filter((c) => c.cliente);
if (clientes.length) {
  console.log(`\nClientes pagantes: ${clientes.length}`);
  for (const c of clientes) console.log(`  • ${c.lead.nome} - ${c.cliente.url} (${(c.cliente.alteracoes || []).length} alterações)`);
}

// ritmo e proteção do número
const est = E.estadoAtual();
const L = E.carregarConfig().limites || {};
const meta = L.novos_contatos_por_dia ?? 50;
const ini = L.aquecimento?.inicio ?? 5, porDia = L.aquecimento?.aumento_por_dia ?? 3;
const diasEnvio = est.inicio_envios ? Math.floor((Date.now() - new Date(est.inicio_envios).getTime()) / 86_400_000) : 0;
console.log(`\nRitmo: dia ${diasEnvio + 1} de aquecimento, limite de hoje ${Math.min(meta, ini + porDia * diasEnvio)} (meta ${meta}/dia).`);
if (est.saude?.pausado_ate && Date.now() < new Date(est.saude.pausado_ate).getTime()) {
  console.log(`⚠️  Contatos novos PAUSADOS até ${new Date(est.saude.pausado_ate).toLocaleString("pt-BR")} (reclamação de ${est.saude.ultima_reclamacao?.quem}).`);
}
if (est.saude?.reduzido_ate && Date.now() < new Date(est.saude.reduzido_ate).getTime()) console.log("⚠️  Ritmo reduzido pela metade (poucas respostas).");
try {
  const b = JSON.parse(fs.readFileSync(E.caminho("data", "busca.json"), "utf8"));
  const ult = Object.entries(b.por_dia).slice(-7);
  if (ult.length) {
    console.log("\nLeads achados pela busca automática (últimos 7 dias):");
    for (const [d, v] of ult) console.log(`  ${d}  ${v.leads} leads em ${v.buscas} buscas`);
  }
} catch {
  console.log("\n⚠️  A busca automática de leads ainda não rodou. Ela começa quando o bot conecta no WhatsApp (Iniciar.command)");
  console.log("   e precisa do Claude da sua assinatura funcionando.");
}
// últimas buscas e erros, direto do registro de atividade
try {
  const log = fs.readFileSync(E.caminho("data", "atividade.log"), "utf8").split("\n");
  const buscas = log.filter((l) => /Busca: \d+ lead|Erro na busca|busca de leads (falhou|devolveu)|Busca automática de leads desligada/.test(l)).slice(-6);
  if (buscas.length) {
    console.log("\nÚltimas buscas:");
    for (const l of buscas) console.log("  " + l.replace(/^\[(\d{4}-\d\d-\d\d)T(\d\d:\d\d)[^\]]*\]/, "$1 $2"));
  }
} catch {}

const demos = Object.values(est.demos || {});
const previas = demos.filter((d) => d.tipo === "site" && d.url).length;
if (previas) console.log(`\nPrévias de site montadas: ${previas}.`);
const sites = Object.values(est.contatos || {}).filter((c) => c.cliente?.tipo === "site");
if (sites.length) {
  console.log(`\n🌐 Sites vendidos: ${sites.length}`);
  for (const c of sites) console.log(`  • ${c.lead.nome}: ${c.cliente.url}${c.cliente.saldo > 0 ? `  (falta a 2ª metade: R$ ${c.cliente.saldo.toFixed(2).replace(".", ",")}${c.cliente.saldo_cobrado_em ? ", já cobrada" : ", cobra na entrega"})` : "  (quitado)"}`);
}

try {
  const a = JSON.parse(fs.readFileSync(E.caminho("data", "aprendizados.json"), "utf8"));
  console.log(`\n🧠 Aprendizado: ${a.licoes?.length || 0} lições de conversas, ${a.principios?.length || 0} princípios, ${a.estudos?.length || 0} ideias de estudo na internet.`);
  for (const p of (a.principios || []).slice(0, 5)) console.log(`  • ${p}`);
} catch {}

const dias = Object.entries(E.estadoAtual().envios_por_dia).slice(-7);
if (dias.length) {
  console.log("\nNovos contatos por dia (últimos 7):");
  for (const [d, n] of dias) console.log(`  ${d}  ${n}`);
}
console.log();
