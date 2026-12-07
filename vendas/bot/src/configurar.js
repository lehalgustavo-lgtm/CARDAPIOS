// Assistente de configuração da Mesa Digital: faz perguntas no terminal e grava o config.json.
// Uso: node src/configurar.js   (o Instalar.command chama sozinho; pode rodar de novo quando quiser)
import fs from "node:fs";
import { criarLeitor } from "./perguntas.js";
import * as E from "./estado.js";

const arq = E.caminho("config.json");
const exemplo = JSON.parse(fs.readFileSync(E.caminho("config.example.json"), "utf8"));
const atual = fs.existsSync(arq) ? JSON.parse(fs.readFileSync(arq, "utf8")) : {};
// Preço, link de pagamento e roteiro vêm sempre do pacote; seus dados e chaves são mantidos.
const base = {
  ...exemplo,
  ...atual,
  vendedor: { ...exemplo.vendedor, ...(atual.vendedor || {}) },
  // oferta e links de pagamento vêm sempre do pacote (sites); a de cardápio fica para as conversas antigas
  oferta: { ...exemplo.oferta },
  oferta_cardapio: { ...exemplo.oferta_cardapio, link_pagamento: atual.oferta_cardapio?.link_pagamento || exemplo.oferta_cardapio.link_pagamento },
  mensagens: exemplo.mensagens,
  limites: { ...exemplo.limites, ...(atual.limites || {}) },
  ia: { ...exemplo.ia, ...(atual.ia || {}) },
  github: { ...exemplo.github, ...(atual.github || {}) },
  cakto: { ...exemplo.cakto, ...(atual.cakto || {}) },
};
if (!atual.vendedor?.portfolio_url || /seuportfolio/.test(atual.vendedor.portfolio_url)) base.vendedor.portfolio_url = exemplo.vendedor.portfolio_url;
if (base.vendedor.whatsapp_dono === "5519999990000") base.vendedor.whatsapp_dono = "";

const io = criarLeitor();

async function perguntar(texto, sugestao = "") {
  const r = await io.perguntar(`${texto}${sugestao ? ` [${sugestao}]` : ""}: `);
  if (r === null) {
    console.log("\nConfiguração interrompida. Rode de novo para terminar.");
    process.exit(1);
  }
  return r.trim() || sugestao;
}

async function obrigatoria(texto, sugestao) {
  let r = "";
  while (!r) r = await perguntar(texto, sugestao);
  return r;
}

async function githubOk(token) {
  try {
    const r = await fetch(`https://api.github.com/repos/${base.github.repo}`, {
      headers: { authorization: `Bearer ${token}`, "user-agent": "mesa-digital-bot", accept: "application/vnd.github+json" },
    });
    if (!r.ok) return false;
    // "permissions.push" mostra o acesso da CONTA, não da chave: testa gravando de verdade (um blob solto, não muda nada)
    const w = await fetch(`https://api.github.com/repos/${base.github.repo}/git/blobs`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "user-agent": "mesa-digital-bot", accept: "application/vnd.github+json", "content-type": "application/json" },
      body: JSON.stringify({ content: "teste de permissao do bot", encoding: "utf-8" }),
    });
    return w.status === 201;
  } catch {
    return false;
  }
}

async function caktoOk(id, segredo) {
  try {
    const r = await fetch("https://api.cakto.com.br/public_api/token/", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: id, client_secret: segredo }),
    });
    return r.ok;
  } catch {
    return false;
  }
}

console.log("\n=== Mesa Digital: configuração do bot ===");
console.log("Aperte Enter para manter o valor entre colchetes.\n");

const v = base.vendedor;
v.nome = await obrigatoria("Seu nome (como vai aparecer nas mensagens)", v.nome);
v.empresa = await obrigatoria("Nome da empresa", v.empresa);
v.cidade = await obrigatoria("Cidade onde você atende", v.cidade);
let tel = "";
while (E.soDigitos(tel).length < 12) {
  tel = await perguntar("Seu WhatsApp PESSOAL com DDD, para receber avisos e mandar comandos (ex.: 19999998888)", v.whatsapp_dono);
  const d = E.soDigitos(tel);
  if (d.length === 10 || d.length === 11) tel = "55" + d;
}
v.whatsapp_dono = E.soDigitos(tel);

console.log(`\nProduto: ${base.oferta.produto}. Preço: ${base.oferta.preco}.`);
console.log(`Link do valor integral: ${base.oferta.link_pagamento}\nLink da metade (entrada, segunda parte e última oferta): ${base.oferta.link_metade}`);
// mudança para sites: tipos de negócio da busca antiga (restaurantes) não valem mais
if (!base.migrado_sites_v1) {
  base.busca.nichos = [];
  base.migrado_sites_v1 = true;
}

// Ritmo seguro: chaves novas entram; as antigas de horário fixo saem (agora são janelas por fuso).
for (const k of ["horario_inicio", "horario_fim", "intervalo_max_seg"]) delete base.limites[k];
for (const [k, v] of Object.entries(exemplo.limites)) if (!(k in (atual.limites || {})) || k === "intervalo_min_seg") base.limites[k] = atual.limites?.[k] ?? v;
base.limites.intervalo_min_seg = Math.max(240, base.limites.intervalo_min_seg || 0);
// horário: todos os dias, 8h às 21h (troca a regra antiga de seg a sex em janelas curtas)
if (JSON.stringify(base.limites.janelas) === "[[9.5,11.5],[14.5,17.5]]" || !base.limites.janelas) base.limites.janelas = exemplo.limites.janelas;
if (JSON.stringify(base.limites.dias_semana) === "[1,2,3,4,5]") base.limites.dias_semana = exemplo.limites.dias_semana;
// v3: o exemplo de cardápio vai já na primeira mensagem (pedido do dono do bot)
if (!base.limites.migrado_link_v3) { base.limites.link_na_primeira_mensagem = true; base.limites.migrado_link_v3 = true; }
base.busca = { ...exemplo.busca, ...(atual.busca || {}) };
// v2 da busca: rende ~1,7 lead por busca; 40 buscas por dia para chegar na meta
if (!base.busca.migrado_busca_v2) { if ((base.busca.max_buscas_por_dia ?? 25) <= 25) base.busca.max_buscas_por_dia = 40; base.busca.migrado_busca_v2 = true; }
console.log(`
O bot acha empresas sem site pelo Brasil todo e aborda aos poucos, para proteger o número:
começa com ${base.limites.aquecimento.inicio} por dia e sobe ${base.limites.aquecimento.aumento_por_dia} por dia até a meta.`);
const lim = await perguntar("Meta de empresas novas por dia", String(base.limites.novos_contatos_por_dia > 25 ? base.limites.novos_contatos_por_dia : 50));
base.limites.novos_contatos_por_dia = Math.max(5, Math.min(60, Number(lim) || 50));
const numeroNovo = await perguntar("Esse número de WhatsApp é novo (menos de 1 mês de uso)? (s/n)", "s");
if (/^n/i.test(numeroNovo)) base.limites.aquecimento.inicio = Math.max(base.limites.aquecimento.inicio, 10);
const cidades = await perguntar("Cidades para buscar (Enter = Brasil todo; ou ex.: Campinas, Curitiba)", (base.busca.cidades || []).join(", "));
base.busca.cidades = cidades.split(",").map((c) => c.trim()).filter(Boolean);

// ---------- GitHub: o bot edita os cardápios dos clientes ----------
console.log("\n--- GitHub (para o bot ativar e editar os cardápios sozinho) ---");
if (base.github.token && (await githubOk(base.github.token))) {
  console.log("✓ GitHub já conectado");
} else {
  console.log(`Crie uma chave de acesso (leva 1 minuto):
 1. Abra: https://github.com/settings/personal-access-tokens/new
 2. Token name: mesa-digital-bot    Expiration: 1 year
 3. Repository access: Only select repositories → CARDAPIOS
 4. Repository permissions:  Contents: Read and write   |   Actions: Read-only
 5. Generate token e copie (começa com github_pat_)`);
  while (true) {
    const t = await perguntar("Cole a chave do GitHub (ou só Enter para pular)");
    if (!t) { console.log("Pulado: o bot vende, mas não edita cardápios até você rodar o Instalar de novo."); break; }
    if (await githubOk(t)) { base.github.token = t; console.log("✓ GitHub conectado"); break; }
    console.log("✗ Essa chave não consegue gravar no repositório CARDAPIOS. Confira os passos 3 e 4.");
  }
}

// ---------- Cakto: o bot descobre quem pagou ----------
console.log("\n--- Cakto (para o bot saber sozinho quem pagou) ---");
if (base.cakto.client_id && (await caktoOk(base.cakto.client_id, base.cakto.client_secret))) {
  console.log("✓ Cakto já conectada");
} else {
  console.log(`No painel da Cakto, abra a área de API e crie uma chave com permissão de ler pedidos.
Ela tem duas partes: client_id e client_secret (o secret só aparece na criação: copie logo).`);
  while (true) {
    const id = await perguntar("client_id (ou só Enter para pular)");
    if (!id) { console.log("Pulado: quando alguém pagar, mande 'pago 19999999999' do seu WhatsApp para o bot."); break; }
    const segredo = await obrigatoria("client_secret");
    if (await caktoOk(id, segredo)) { base.cakto = { client_id: id, client_secret: segredo }; console.log("✓ Cakto conectada"); break; }
    console.log("✗ A Cakto recusou essa chave. Confira se copiou sem espaços.");
  }
}

// IA: o Claude da sua conta claude.ai, pelo Claude Code (sem Ollama).
if (!base.ia.provedor || base.ia.provedor === "ollama") base.ia.provedor = "assinatura";
base.ia.modelo_assinatura ||= "sonnet";
// economia de tokens (v1): busca de leads no modelo leve; primeira mensagem e follow-up sem IA;
// demonstração só para quem responde. Para desfazer, mude em config.json.
if (!base.economia?.migrado_v1) {
  base.busca.modelo = "haiku";
  base.economia = { aberturas_sem_ia: true, demo_so_quem_responde: true, ...(base.economia || {}), migrado_v1: true };
}

fs.writeFileSync(arq, JSON.stringify(base, null, 2));
console.log(`\nConfiguração salva em ${arq}`);
io.fechar();
