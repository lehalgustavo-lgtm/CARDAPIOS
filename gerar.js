// Gera o app de cardápio de cada restaurante.
// Uso: node gerar.js                 -> todos os arquivos de restaurantes/
//      node gerar.js padaria-x        -> só restaurantes/padaria-x.json
// Saída: dist/<slug>/ (index.html, manifest, ícone, service worker, qr/ e mesas.html para imprimir)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import QRCode from "qrcode";
import { renderSite, validarSite } from "./app/site.js";

const raiz = path.dirname(fileURLToPath(import.meta.url));
const cfgArq = path.join(raiz, "config.json");
const config = JSON.parse(fs.readFileSync(fs.existsSync(cfgArq) ? cfgArq : path.join(raiz, "config.example.json"), "utf8"));
const template = fs.readFileSync(path.join(raiz, "app", "template.html"), "utf8");

// Endereço público (vai dentro dos QR codes). Ordem: variável BASE_URL, config.json,
// domínio de produção da Vercel (preenchido automaticamente no build da Vercel).
const BASE_URL = (
  process.env.BASE_URL ||
  config.base_url ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL && `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`) ||
  "https://SEU-PROJETO.vercel.app"
).replace(/\/$/, "");

const ESTILOS = {
  classico: { familia: "Young+Serif", titulo: '"Young Serif", Georgia, serif', peso: 400 },
  moderno: { familia: "Bricolage+Grotesque:opsz,wght@12..96,700", titulo: '"Bricolage Grotesque", system-ui, sans-serif', peso: 700 },
  boteco: { familia: "Alfa+Slab+One", titulo: '"Alfa Slab One", Rockwell, serif', peso: 400 },
};
const DIAS = ["seg", "ter", "qua", "qui", "sex", "sab", "dom"];

function validar(r, arq) {
  const erros = [];
  if (!/^[a-z0-9-]+$/.test(r.slug || "")) erros.push("slug: use só letras minúsculas, números e hífen");
  if (!r.nome) erros.push("nome é obrigatório");
  if (!/^#[0-9a-fA-F]{6}$/.test(r.cor || "")) erros.push("cor: use hexadecimal, ex. #1f6f50");
  if (r.mesas !== undefined && !(Number.isInteger(r.mesas) && r.mesas >= 0 && r.mesas <= 300)) erros.push("mesas: número inteiro de 0 a 300");
  if (r.estilo && !ESTILOS[r.estilo]) erros.push(`estilo: use ${Object.keys(ESTILOS).join(", ")}`);
  if (!Array.isArray(r.categorias) || !r.categorias.length) erros.push("categorias: precisa de pelo menos uma");
  for (const [d, h] of Object.entries(r.horarios || {})) {
    if (!DIAS.includes(d)) erros.push(`horarios: dia "${d}" inválido (use ${DIAS.join(", ")})`);
    else if (h && !/^(\d{1,2}:\d{2}-\d{1,2}:\d{2})(,\s*\d{1,2}:\d{2}-\d{1,2}:\d{2})*$/.test(h)) erros.push(`horarios.${d}: use "11:00-15:00" ou "11:00-15:00, 18:00-23:00"`);
  }
  (r.categorias || []).forEach((c, ci) =>
    (c.itens || []).forEach((it, ii) => {
      const onde = `categorias[${ci}].itens[${ii}] (${it.nome || "sem nome"})`;
      if (!it.nome) erros.push(`${onde}: falta nome`);
      if (it.variacoes?.length) {
        if (it.variacoes.some((v) => !v.nome || typeof v.preco !== "number")) erros.push(`${onde}: cada variação precisa de nome e preco (número)`);
      } else if (typeof it.preco !== "number") erros.push(`${onde}: preco precisa ser número (ex. 39.9)`);
    }),
  );
  if (r.pedido?.ativo !== false && r.pedido?.modos?.length && !r.demo && !/^\d{12,13}$/.test(r.whatsapp || "")) {
    erros.push("whatsapp: obrigatório para receber pedidos (55 + DDD + número, só dígitos)");
  }
  if (erros.length) throw new Error(`${arq}:\n  - ${erros.join("\n  - ")}`);
}

const escAttr = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const iniciais = (nome) =>
  nome.split(/\s+/).filter((p) => p.length > 2 || /^[A-Z]/.test(p)).slice(0, 2).map((p) => p[0].toUpperCase()).join("") || nome[0].toUpperCase();

const corClara = (hex) => parseInt(hex.slice(1, 3), 16) * 0.299 + parseInt(hex.slice(3, 5), 16) * 0.587 + parseInt(hex.slice(5, 7), 16) * 0.114 > 160;

function icone(r, est) {
  const claro = corClara(r.cor);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="${r.cor}"/><text x="50%" y="54%" text-anchor="middle" dominant-baseline="middle" font-family='${est.titulo.replaceAll('"', "")}' font-weight="${est.peso}" font-size="220" fill="${claro ? "#1d1c1a" : "#ffffff"}">${escAttr(iniciais(r.nome))}</text></svg>`;
}

function sw(r) {
  return `const CACHE = "cardapio-${r.slug}-${Date.now()}";
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(["./", "index.html", "icone.svg"]))); self.skipWaiting(); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))); self.clients.claim(); });
self.addEventListener("fetch", (e) => { if (e.request.method !== "GET") return;
  e.respondWith(fetch(e.request).then((res) => { const copia = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copia)); return res; }).catch(() => caches.match(e.request))); });
`;
}

function cartazes(r, est, cartoes, fontes) {
  const html = cartoes
    .map((c) => `<div class="cartao"><h1>${escAttr(r.nome)}</h1>${c.mesa ? `<p class="num">Mesa ${c.mesa}</p>` : ""}<div class="qr">${c.svg}</div><p>Aponte a câmera do celular para ver o cardápio${r.pedido?.modos?.includes("mesa") ? " e pedir" : ""}</p></div>`)
    .join("");
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>QR codes das mesas - ${escAttr(r.nome)}</title>
<link rel="stylesheet" href="${fontes}"><style>
@page { size: A4; margin: 0; }
body { margin: 0; font-family: "Instrument Sans", sans-serif; color: #1d1c1a; }
.folhas { display: grid; grid-template-columns: 105mm 105mm; grid-auto-rows: 148.5mm; width: 210mm; }
.cartao { border: 1px dashed #bbb; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 10mm; gap: 4mm; break-inside: avoid; }
.cartao:nth-child(4n) { break-after: page; }
h1 { font: ${est.peso} 26px/1.1 ${est.titulo}; color: ${corClara(r.cor) ? "#1d1c1a" : r.cor}; margin: 0; }
.num { font: 700 22px/1 "Instrument Sans", sans-serif; margin: 0; }
.qr svg { width: 58mm; height: 58mm; display: block; }
p { margin: 0; font-size: 14px; max-width: 70mm; }
.dica { font-size: 14px; padding: 10px 16px; background: #fff7d6; max-width: none; }
@media print { .dica { display: none; } }
</style></head><body><p class="dica">Imprima em A4 (Ctrl+P ou ⌘P, margens "nenhuma") e recorte nas linhas tracejadas. São 4 cartões por folha, um por mesa${cartoes.some((c) => !c.mesa) ? ", mais um geral para o balcão ou a vitrine" : ""}. Para gráfica, use os arquivos PNG da pasta qr/.</p><div class="folhas">${html}</div></body></html>`;
}

async function gerar(arq) {
  const r = JSON.parse(fs.readFileSync(arq, "utf8"));
  r.vendedor = r.vendedor ?? config.vendedor;
  validar(r, path.basename(arq));
  const est = ESTILOS[r.estilo || "classico"];
  const fontes = `https://fonts.googleapis.com/css2?family=${est.familia}&family=Instrument+Sans:wght@400;500;600;700&family=Courier+Prime:wght@400;700&display=swap`;
  const url = `${BASE_URL}/${r.slug}/`;
  const descricao = r.descricao || `Cardápio de ${r.nome}${r.cidade ? ` em ${r.cidade}` : ""}`;
  // JSON dentro de <script>: impede que "</script>" no texto feche a tag
  const dados = JSON.stringify(r).replace(/</g, "\\u003c");

  const html = template
    .replaceAll("{{TITULO}}", escAttr(`${r.nome} | Cardápio`))
    .replaceAll("{{DESCRICAO}}", escAttr(descricao))
    .replaceAll("{{ROBOTS}}", r.demo ? "noindex, nofollow" : "index, follow")
    .replaceAll("{{COR}}", r.cor)
    .replaceAll("{{FONTES}}", escAttr(fontes))
    .replaceAll("{{FONTE_TITULO}}", est.titulo)
    .replaceAll("{{PESO_TITULO}}", String(est.peso))
    .replace("{{DADOS}}", () => dados);

  const pasta = path.join(raiz, "dist", r.slug);
  fs.rmSync(pasta, { recursive: true, force: true });
  fs.mkdirSync(pasta, { recursive: true });
  // fotos do cliente (pratos, logo, capa): restaurantes/fotos/<slug>/ -> dist/<slug>/fotos/
  const fotos = path.join(raiz, "restaurantes", "fotos", r.slug);
  if (fs.existsSync(fotos)) fs.cpSync(fotos, path.join(pasta, "fotos"), { recursive: true });
  fs.writeFileSync(path.join(pasta, "index.html"), html);
  fs.writeFileSync(path.join(pasta, "icone.svg"), icone(r, est));
  fs.writeFileSync(
    path.join(pasta, "manifest.webmanifest"),
    JSON.stringify({ name: r.nome, short_name: r.nome.slice(0, 12), start_url: "./", scope: "./", display: "standalone", background_color: "#ffffff", theme_color: r.cor, icons: [{ src: "icone.svg", sizes: "any", type: "image/svg+xml" }] }, null, 2),
  );
  if (!r.demo) fs.writeFileSync(path.join(pasta, "sw.js"), sw(r));
  // QR codes: um por mesa (já leva o número) e um geral, sem mesa
  fs.mkdirSync(path.join(pasta, "qr"));
  const opcoesQR = { margin: 1, errorCorrectionLevel: "M", color: { dark: "#1d1c1a", light: "#ffffff" } };
  const cartoes = [];
  const mesas = Array.from({ length: r.mesas || 0 }, (_, i) => String(i + 1));
  for (const m of [...mesas, null]) {
    const alvo = m ? `${url}?mesa=${m}` : url;
    const nome = m ? `mesa-${m.padStart(2, "0")}` : "geral";
    const svg = await QRCode.toString(alvo, { ...opcoesQR, type: "svg" });
    fs.writeFileSync(path.join(pasta, "qr", `${nome}.svg`), svg);
    await QRCode.toFile(path.join(pasta, "qr", `${nome}.png`), alvo, { ...opcoesQR, width: 1200 });
    cartoes.push({ mesa: m, svg });
  }
  fs.writeFileSync(path.join(pasta, "mesas.html"), cartazes(r, est, cartoes, fontes));
  const n = r.categorias.reduce((s, c) => s + c.itens.length, 0);
  console.log(`✓ ${r.slug.padEnd(28)} ${String(n).padStart(3)} itens  ${String(r.mesas || 0).padStart(3)} mesas  ${r.demo ? "DEMO " : "FINAL"}  ${url}`);
}

const pastaR = path.join(raiz, "restaurantes");
const pedido = process.argv[2];
const arquivos = fs.readdirSync(pastaR).filter((f) => f.endsWith(".json") && (!pedido || f === `${pedido}.json`));
if (!arquivos.length) {
  console.error(pedido ? `Não achei restaurantes/${pedido}.json` : "Nenhum restaurante em restaurantes/");
  process.exit(1);
}
let falhas = 0;
for (const f of arquivos) {
  try {
    await gerar(path.join(pastaR, f));
  } catch (e) {
    falhas++;
    console.error(`✗ ${e.message}`);
  }
}
// Sites das empresas: sites/<slug>.json -> dist/s/<slug>/ (fotos em sites/fotos/<slug>/).
// Um site com erro é pulado (avisa no log) e não impede os outros de publicar.
const pastaS = path.join(raiz, "sites");
if (!pedido && fs.existsSync(pastaS)) {
  for (const f of fs.readdirSync(pastaS).filter((f) => f.endsWith(".json"))) {
    try {
      const s = JSON.parse(fs.readFileSync(path.join(pastaS, f), "utf8"));
      s.vendedor = s.vendedor ?? config.vendedor;
      const erros = validarSite(s);
      if (erros.length) throw new Error(erros.join("; "));
      const pasta = path.join(raiz, "dist", "s", s.slug);
      fs.rmSync(pasta, { recursive: true, force: true });
      fs.mkdirSync(pasta, { recursive: true });
      const fotos = path.join(pastaS, "fotos", s.slug);
      if (fs.existsSync(fotos)) fs.cpSync(fotos, path.join(pasta, "fotos"), { recursive: true });
      fs.writeFileSync(path.join(pasta, "index.html"), renderSite(s, BASE_URL));
      console.log(`✓ site ${s.slug.padEnd(30)} ${s.demo ? "DEMO " : "FINAL"}  ${BASE_URL}/s/${s.slug}/`);
    } catch (e) {
      console.error(`✗ sites/${f}: ${e.message} (pulado)`);
    }
  }
}
// Página raiz vazia: não lista os clientes.
if (!fs.existsSync(path.join(raiz, "dist", "index.html"))) {
  fs.writeFileSync(path.join(raiz, "dist", "index.html"), '<!DOCTYPE html><meta charset="utf-8"><meta name="robots" content="noindex"><title>Cardápios</title>');
}
process.exit(falhas ? 1 : 0);
