// Site institucional de uma empresa, gerado a partir de sites/<slug>.json.
// Um modelo só para todo mundo: muda nome, cores, textos, serviços, fotos e contatos.
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const soDig = (s) => String(s ?? "").replace(/\D/g, "");
const corClara = (hex) => parseInt(hex.slice(1, 3), 16) * 0.299 + parseInt(hex.slice(3, 5), 16) * 0.587 + parseInt(hex.slice(5, 7), 16) * 0.114 > 160;
const iniciais = (nome) =>
  String(nome).split(/\s+/).filter((p) => p.length > 2).slice(0, 2).map((p) => p[0].toUpperCase()).join("") || String(nome)[0].toUpperCase();

export function validarSite(s) {
  const e = [];
  if (!/^[a-z0-9-]+$/.test(s.slug || "")) e.push("slug inválido");
  if (!s.nome) e.push("falta nome");
  if (!/^#[0-9a-fA-F]{6}$/.test(s.cor || "")) e.push("cor inválida (use #RRGGBB)");
  if (s.whatsapp && !/^\d{12,13}$/.test(soDig(s.whatsapp))) e.push("whatsapp inválido (55 + DDD + número)");
  if (!Array.isArray(s.servicos)) e.push("servicos precisa ser uma lista");
  return e;
}

// Ícones simples (traço), escolhidos pela posição do serviço.
const ICONES = [
  '<path d="M12 2l3 7h7l-5.5 4.5 2 7.5L12 16.5 5.5 21l2-7.5L2 9h7z"/>',
  '<circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-6"/>',
  '<path d="M4 7h16M4 12h16M4 17h10"/>',
  '<path d="M12 21s-7-4.5-7-11a7 7 0 0114 0c0 6.5-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4"/>',
  '<path d="M20.8 4.6a5.5 5.5 0 00-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 00-7.8 7.8l8.8 8.8 8.8-8.8a5.5 5.5 0 000-7.8z"/>',
  '<path d="M13 2L3 14h8l-1 8 10-12h-8z"/>',
  '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"/>',
];
const icone = (i) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONES[i % ICONES.length]}</svg>`;
const WHATS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 00-8.6 15.1L2 22l5-1.3A10 10 0 1012 2zm0 18.2a8.2 8.2 0 01-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1112 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 01-3.3-2.9c-.3-.4.3-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 00-.7.3 3 3 0 00-.9 2.2 5.2 5.2 0 001.1 2.8 11.9 11.9 0 004.6 4c1.7.7 2.4.8 3.2.7a2.8 2.8 0 001.8-1.3 2.3 2.3 0 00.2-1.3c-.1-.1-.3-.2-.5-.3z"/></svg>';

export function renderSite(s, base) {
  const cor = s.cor;
  const sobreCor = corClara(cor) ? "#14130f" : "#ffffff";
  const wa = soDig(s.whatsapp);
  const linkWa = wa ? `https://wa.me/${wa}?text=${encodeURIComponent(s.mensagem_whatsapp || `Olá! Vim pelo site da ${s.nome} e gostaria de mais informações.`)}` : "";
  const insta = s.instagram ? String(s.instagram).replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//, "").replace(/\/.*$/, "") : "";
  const url = `${base}/s/${s.slug}/`;
  const titulo = s.titulo || s.nome;
  const descricao = s.subtitulo || `${s.nome}${s.cidade ? ` em ${s.cidade}` : ""}`;
  const cta = s.cta || "Fale com a gente no WhatsApp";
  const galeria = (s.galeria || []).filter(Boolean);
  const servicos = s.servicos || [];
  const difs = s.diferenciais || [];
  const faq = s.faq || [];
  const dep = (s.depoimentos || []).filter((d) => d?.texto);
  const horarios = (Array.isArray(s.horarios) ? s.horarios : String(s.horarios || "").split(/\n|;/)).map((h) => h.trim()).filter(Boolean);
  const mapa = s.endereco ? `https://www.google.com/maps?q=${encodeURIComponent(`${s.endereco}${s.cidade ? `, ${s.cidade}` : ""}`)}&output=embed` : "";
  const rota = s.endereco ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${s.nome} ${s.endereco} ${s.cidade || ""}`)}` : "";
  const botaoWa = (txt, cls = "btn") => (linkWa ? `<a class="${cls}" href="${linkWa}" target="_blank" rel="noopener">${WHATS}<span>${esc(txt)}</span></a>` : "");
  const marca = s.logo ? `<img class="logo" src="${esc(s.logo)}" alt="${esc(s.nome)}">` : `<span class="logo-txt" aria-hidden="true">${esc(iniciais(s.nome))}</span>`;
  const jsonLd = JSON.stringify({
    "@context": "https://schema.org", "@type": "LocalBusiness", name: s.nome, description: descricao, url,
    ...(s.telefone || wa ? { telephone: `+${soDig(s.telefone) || wa}` } : {}),
    ...(s.endereco ? { address: `${s.endereco}${s.cidade ? `, ${s.cidade}` : ""}` } : {}),
    ...(s.capa || s.logo ? { image: `${url}${s.capa || s.logo}` } : {}),
  }).replace(/</g, "\\u003c");

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(s.nome)}${s.nicho ? ` | ${esc(s.nicho)}` : ""}${s.cidade ? ` em ${esc(String(s.cidade).split(/[\/(]/)[0].trim())}` : ""}</title>
<meta name="description" content="${esc(descricao)}">
<meta name="robots" content="${s.demo ? "noindex, nofollow" : "index, follow"}">
<meta name="theme-color" content="${cor}">
<meta property="og:title" content="${esc(s.nome)}">
<meta property="og:description" content="${esc(descricao)}">
<meta property="og:type" content="website">
<meta property="og:url" content="${url}">
${s.capa ? `<meta property="og:image" content="${url}${esc(s.capa)}">` : ""}
<link rel="canonical" href="${url}">
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${cor}"/><text x="50%" y="56%" text-anchor="middle" dominant-baseline="middle" font-family="Arial" font-weight="700" font-size="28" fill="${sobreCor}">${iniciais(s.nome)}</text></svg>`)}">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600;9..144,700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap">
<script type="application/ld+json">${jsonLd}</script>
<style>
:root { --cor: ${cor}; --sobre: ${sobreCor}; --tinta: #16150f; --suave: #5d5a52; --fundo: #faf8f4; --cartao: #ffffff; --linha: #e8e4db; }
* { box-sizing: border-box; }
html { scroll-behavior: smooth; }
body { margin: 0; font: 400 17px/1.6 "Plus Jakarta Sans", system-ui, sans-serif; color: var(--tinta); background: var(--fundo); -webkit-font-smoothing: antialiased; }
img { max-width: 100%; display: block; }
a { color: inherit; }
.wrap { width: min(1120px, 100% - 40px); margin-inline: auto; }
h1, h2, h3 { font-family: Fraunces, Georgia, serif; line-height: 1.12; margin: 0 0 .5em; letter-spacing: -.01em; }
h2 { font-size: clamp(1.8rem, 3.6vw, 2.6rem); }
.rotulo { display: inline-block; font-size: .78rem; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; color: var(--cor); margin-bottom: .8rem; }
section { padding: clamp(64px, 9vw, 110px) 0; }
.demo { background: #16150f; color: #fff; font-size: .9rem; text-align: center; padding: 10px 16px; }
.demo b { color: #ffd84d; }
header.topo { position: sticky; top: 0; z-index: 20; background: color-mix(in srgb, var(--fundo) 88%, transparent); backdrop-filter: blur(10px); border-bottom: 1px solid var(--linha); }
.topo .wrap { display: flex; align-items: center; justify-content: space-between; gap: 16px; height: 68px; }
.marca { display: flex; align-items: center; gap: 12px; text-decoration: none; font-weight: 700; font-size: 1.05rem; }
.logo { height: 44px; width: auto; border-radius: 8px; }
.logo-txt { width: 42px; height: 42px; border-radius: 12px; display: grid; place-items: center; background: var(--cor); color: var(--sobre); font: 700 1rem Fraunces, serif; }
nav.menu { display: flex; gap: 26px; font-size: .95rem; font-weight: 500; }
nav.menu a { text-decoration: none; color: var(--suave); }
nav.menu a:hover { color: var(--tinta); }
.btn { display: inline-flex; align-items: center; gap: 10px; background: var(--cor); color: var(--sobre); text-decoration: none; font-weight: 700; padding: 14px 24px; border-radius: 999px; transition: transform .15s ease, box-shadow .15s ease; box-shadow: 0 8px 24px color-mix(in srgb, var(--cor) 35%, transparent); }
.btn:hover { transform: translateY(-2px); }
.btn svg { width: 22px; height: 22px; }
.btn-sec { display: inline-flex; align-items: center; padding: 14px 22px; border-radius: 999px; border: 1.5px solid var(--linha); text-decoration: none; font-weight: 600; background: var(--cartao); }
.topo .btn { padding: 10px 18px; font-size: .92rem; box-shadow: none; }
.hero { position: relative; overflow: hidden; padding: clamp(56px, 8vw, 100px) 0; background:
  radial-gradient(1200px 500px at 85% -10%, color-mix(in srgb, var(--cor) 22%, transparent), transparent 60%),
  radial-gradient(800px 400px at -10% 110%, color-mix(in srgb, var(--cor) 14%, transparent), transparent 60%); }
.hero .wrap { display: grid; grid-template-columns: 1.15fr .85fr; gap: 56px; align-items: center; }
.hero h1 { font-size: clamp(2.4rem, 5.6vw, 4.2rem); }
.hero p.sub { font-size: clamp(1.05rem, 1.6vw, 1.25rem); color: var(--suave); max-width: 34em; margin: 0 0 2rem; }
.acoes { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; }
.nota { display: inline-flex; align-items: center; gap: 10px; margin-top: 1.6rem; background: var(--cartao); border: 1px solid var(--linha); border-radius: 999px; padding: 8px 16px; font-size: .95rem; }
.nota .estrelas { color: #f5b301; letter-spacing: 2px; }
.selos { display: flex; flex-wrap: wrap; gap: 10px 22px; margin-top: 2rem; color: var(--suave); font-size: .92rem; }
.selos span::before { content: "✓"; color: var(--cor); font-weight: 700; margin-right: 8px; }
.hero-arte { aspect-ratio: 4/5; border-radius: 28px; overflow: hidden; background: linear-gradient(150deg, var(--cor), color-mix(in srgb, var(--cor) 55%, #000)); display: grid; place-items: center; box-shadow: 0 30px 60px -20px color-mix(in srgb, var(--cor) 55%, transparent); position: relative; }
.hero-arte img { width: 100%; height: 100%; object-fit: cover; }
.hero-arte .mono { font: 700 clamp(4rem, 12vw, 8rem) Fraunces, serif; color: color-mix(in srgb, var(--sobre) 92%, transparent); }
.hero-arte .tag { position: absolute; left: 18px; bottom: 18px; right: 18px; background: rgba(255,255,255,.94); color: var(--tinta); border-radius: 16px; padding: 14px 16px; font-size: .92rem; display: flex; gap: 12px; align-items: center; }
.hero-arte .tag b { display: block; }
.ponto { width: 10px; height: 10px; border-radius: 50%; background: #22c55e; box-shadow: 0 0 0 4px #22c55e33; flex: none; }
.sobre .wrap { display: grid; grid-template-columns: 1fr 1fr; gap: 56px; align-items: start; }
.sobre p { color: var(--suave); font-size: 1.08rem; margin: 0 0 1em; }
.difs { display: grid; gap: 14px; }
.dif { background: var(--cartao); border: 1px solid var(--linha); border-radius: 18px; padding: 18px 20px; display: flex; gap: 14px; align-items: flex-start; }
.dif .ic { flex: none; width: 40px; height: 40px; border-radius: 12px; background: color-mix(in srgb, var(--cor) 14%, #fff); color: var(--cor); display: grid; place-items: center; }
.dif .ic svg { width: 22px; height: 22px; }
.servicos { background: var(--cartao); border-block: 1px solid var(--linha); }
.cab { max-width: 640px; margin-bottom: 44px; }
.cab p { color: var(--suave); margin: 0; }
.grade { display: grid; grid-template-columns: repeat(3, 1fr); gap: 18px; }
.card { border: 1px solid var(--linha); border-radius: 22px; padding: 26px; background: var(--fundo); transition: transform .2s ease, border-color .2s ease; }
.card:hover { transform: translateY(-4px); border-color: color-mix(in srgb, var(--cor) 45%, var(--linha)); }
.card .ic { width: 48px; height: 48px; border-radius: 14px; background: var(--cor); color: var(--sobre); display: grid; place-items: center; margin-bottom: 18px; }
.card .ic svg { width: 24px; height: 24px; }
.card h3 { font-size: 1.25rem; }
.card p { color: var(--suave); margin: 0; font-size: .98rem; }
.galeria .fotos { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; }
.galeria img { width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 18px; }
.depo .grade .card p { color: var(--tinta); font-size: 1.02rem; }
.depo .card b { display: block; margin-top: 14px; color: var(--suave); font-size: .92rem; }
.faq details { background: var(--cartao); border: 1px solid var(--linha); border-radius: 16px; padding: 18px 22px; margin-bottom: 12px; }
.faq summary { cursor: pointer; font-weight: 600; list-style: none; display: flex; justify-content: space-between; gap: 16px; }
.faq summary::after { content: "+"; color: var(--cor); font-size: 1.4rem; line-height: 1; }
.faq details[open] summary::after { content: "–"; }
.faq details p { color: var(--suave); margin: 12px 0 0; }
.contato .wrap { display: grid; grid-template-columns: 1fr 1fr; gap: 28px; }
.caixa { background: var(--cartao); border: 1px solid var(--linha); border-radius: 24px; padding: 30px; }
.linha-c { display: flex; gap: 14px; padding: 14px 0; border-bottom: 1px solid var(--linha); }
.linha-c:last-child { border-bottom: 0; }
.linha-c .ic { color: var(--cor); flex: none; width: 24px; }
.linha-c small { display: block; color: var(--suave); font-size: .82rem; text-transform: uppercase; letter-spacing: .08em; }
.mapa { border-radius: 24px; overflow: hidden; border: 1px solid var(--linha); min-height: 340px; background: #eee; }
.mapa iframe { width: 100%; height: 100%; min-height: 340px; border: 0; display: block; }
.chamada { background: var(--cor); color: var(--sobre); text-align: center; }
.chamada p { opacity: .9; max-width: 36em; margin: 0 auto 1.8rem; }
.chamada .btn { background: var(--sobre); color: var(--cor); box-shadow: none; }
footer { padding: 34px 0 100px; color: var(--suave); font-size: .9rem; }
footer .wrap { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 12px; }
.flutuante { position: fixed; right: 18px; bottom: 18px; z-index: 30; width: 60px; height: 60px; border-radius: 50%; background: #25d366; color: #fff; display: grid; place-items: center; box-shadow: 0 10px 28px rgba(0,0,0,.25); }
.flutuante svg { width: 32px; height: 32px; }
.surge { opacity: 0; transform: translateY(18px); transition: opacity .7s ease, transform .7s ease; }
.surge.vis { opacity: 1; transform: none; }
@media (prefers-reduced-motion: reduce) { .surge { opacity: 1; transform: none; transition: none; } html { scroll-behavior: auto; } }
@media (max-width: 860px) {
  nav.menu { display: none; }
  .hero .wrap, .sobre .wrap, .contato .wrap { grid-template-columns: 1fr; }
  .hero-arte { aspect-ratio: 16/11; }
  .grade, .galeria .fotos { grid-template-columns: 1fr 1fr; }
}
@media (max-width: 560px) { .grade { grid-template-columns: 1fr; } .topo .btn span { display: none; } .topo .btn { padding: 10px; } }
</style>
</head>
<body>
${s.demo ? `<div class="demo">Prévia criada por <b>${esc(s.vendedor?.nome || "")}</b> para ${esc(s.nome)}. Os textos são um modelo: tudo é ajustado com as informações e fotos de vocês.</div>` : ""}
<header class="topo"><div class="wrap">
  <a class="marca" href="#inicio">${marca}<span>${esc(s.nome)}</span></a>
  <nav class="menu"><a href="#sobre">Sobre</a>${servicos.length ? '<a href="#servicos">Serviços</a>' : ""}${galeria.length ? '<a href="#fotos">Fotos</a>' : ""}${faq.length ? '<a href="#duvidas">Dúvidas</a>' : ""}<a href="#contato">Contato</a></nav>
  ${botaoWa("WhatsApp")}
</div></header>

<main id="inicio">
<section class="hero"><div class="wrap">
  <div>
    ${s.nicho ? `<span class="rotulo">${esc(s.nicho)}${s.cidade ? ` · ${esc(String(s.cidade).split(/[\/(]/)[0].trim())}` : ""}</span>` : ""}
    <h1>${esc(titulo)}</h1>
    <p class="sub">${esc(descricao)}</p>
    <div class="acoes">${botaoWa(cta)}${servicos.length ? '<a class="btn-sec" href="#servicos">Conheça os serviços</a>' : ""}</div>
    ${s.nota_google ? `<div class="nota"><span class="estrelas" aria-hidden="true">★★★★★</span><span><b>${esc(s.nota_google)}</b> no Google${s.avaliacoes ? ` · mais de ${esc(s.avaliacoes)} avaliações` : ""}</span></div>` : ""}
    ${difs.length ? `<div class="selos">${difs.slice(0, 3).map((d) => `<span>${esc(typeof d === "string" ? d : d.titulo)}</span>`).join("")}</div>` : ""}
  </div>
  <div class="hero-arte">${s.capa ? `<img src="${esc(s.capa)}" alt="${esc(s.nome)}">` : `<span class="mono">${esc(iniciais(s.nome))}</span>`}
    ${linkWa ? `<div class="tag"><span class="ponto"></span><div><b>Atendimento pelo WhatsApp</b>Resposta rápida, é só chamar</div></div>` : ""}
  </div>
</div></section>

<section class="sobre" id="sobre"><div class="wrap">
  <div class="surge"><span class="rotulo">Sobre nós</span><h2>${esc(s.sobre_titulo || "Quem somos")}</h2>
    ${String(s.sobre || "").split(/\n+/).filter(Boolean).map((p) => `<p>${esc(p)}</p>`).join("")}
  </div>
  ${difs.length ? `<div class="difs surge">${difs.map((d, i) => { const t = typeof d === "string" ? { titulo: d } : d; return `<div class="dif"><span class="ic">${icone(i + 1)}</span><div><b>${esc(t.titulo)}</b>${t.texto ? `<div style="color:var(--suave);font-size:.95rem">${esc(t.texto)}</div>` : ""}</div></div>`; }).join("")}</div>` : ""}
</div></section>

${servicos.length ? `<section class="servicos" id="servicos"><div class="wrap">
  <div class="cab surge"><span class="rotulo">${esc(s.servicos_rotulo || "Serviços")}</span><h2>${esc(s.servicos_titulo || "O que fazemos por você")}</h2>${s.servicos_texto ? `<p>${esc(s.servicos_texto)}</p>` : ""}</div>
  <div class="grade">${servicos.map((v, i) => `<article class="card surge"><span class="ic">${icone(i)}</span><h3>${esc(v.nome)}</h3>${v.descricao ? `<p>${esc(v.descricao)}</p>` : ""}</article>`).join("")}</div>
</div></section>` : ""}

${galeria.length ? `<section class="galeria" id="fotos"><div class="wrap">
  <div class="cab surge"><span class="rotulo">Fotos</span><h2>Um pouco do nosso dia a dia</h2></div>
  <div class="fotos">${galeria.map((g) => `<img class="surge" loading="lazy" src="${esc(g)}" alt="${esc(s.nome)}">`).join("")}</div>
</div></section>` : ""}

${dep.length ? `<section class="depo"><div class="wrap">
  <div class="cab surge"><span class="rotulo">Depoimentos</span><h2>Quem conhece, recomenda</h2></div>
  <div class="grade">${dep.map((d) => `<article class="card surge"><p>“${esc(d.texto)}”</p>${d.nome ? `<b>${esc(d.nome)}</b>` : ""}</article>`).join("")}</div>
</div></section>` : ""}

${faq.length ? `<section class="faq" id="duvidas"><div class="wrap" style="max-width:820px">
  <div class="cab surge"><span class="rotulo">Dúvidas</span><h2>Perguntas frequentes</h2></div>
  ${faq.map((f) => `<details class="surge"><summary>${esc(f.pergunta)}</summary><p>${esc(f.resposta)}</p></details>`).join("")}
</div></section>` : ""}

<section class="contato" id="contato"><div class="wrap">
  <div class="caixa surge"><span class="rotulo">Contato</span><h2>Fale com a gente</h2>
    ${wa ? `<div class="linha-c"><span class="ic">${WHATS}</span><div><small>WhatsApp</small><a href="${linkWa}" target="_blank" rel="noopener">${esc(formatarTel(wa))}</a></div></div>` : ""}
    ${s.telefone && soDig(s.telefone) !== wa ? `<div class="linha-c"><span class="ic">${icone(6)}</span><div><small>Telefone</small><a href="tel:+${soDig(s.telefone)}">${esc(formatarTel(soDig(s.telefone)))}</a></div></div>` : ""}
    ${s.endereco ? `<div class="linha-c"><span class="ic">${icone(3)}</span><div><small>Endereço</small><a href="${rota}" target="_blank" rel="noopener">${esc(s.endereco)}${s.cidade ? ` · ${esc(s.cidade)}` : ""}</a></div></div>` : s.cidade ? `<div class="linha-c"><span class="ic">${icone(3)}</span><div><small>Cidade</small>${esc(s.cidade)}</div></div>` : ""}
    ${horarios.length ? `<div class="linha-c"><span class="ic">${icone(4)}</span><div><small>Horário de atendimento</small>${horarios.map(esc).join("<br>")}</div></div>` : ""}
    ${insta ? `<div class="linha-c"><span class="ic">${icone(5)}</span><div><small>Instagram</small><a href="https://instagram.com/${esc(insta)}" target="_blank" rel="noopener">@${esc(insta)}</a></div></div>` : ""}
    ${s.email ? `<div class="linha-c"><span class="ic">${icone(2)}</span><div><small>E-mail</small><a href="mailto:${esc(s.email)}">${esc(s.email)}</a></div></div>` : ""}
  </div>
  ${mapa ? `<div class="mapa surge"><iframe loading="lazy" title="Mapa" src="${mapa}" referrerpolicy="no-referrer-when-downgrade"></iframe></div>`
    : `<div class="caixa surge" style="display:flex;flex-direction:column;justify-content:center"><h2 style="font-size:1.8rem">${esc(s.chamada_titulo || "Pronto para começar?")}</h2><p style="color:var(--suave)">Chame no WhatsApp e tire suas dúvidas sem compromisso.</p><div>${botaoWa(cta)}</div></div>`}
</div></section>

<section class="chamada"><div class="wrap surge">
  <h2>${esc(s.chamada_titulo || "Vamos conversar?")}</h2>
  <p>${esc(s.chamada_texto || "Atendimento rápido e atencioso. Chame no WhatsApp e tire suas dúvidas.")}</p>
  ${botaoWa(cta)}
</div></section>
</main>

<footer><div class="wrap"><span>© ${new Date().getFullYear()} ${esc(s.nome)}${s.cidade ? ` · ${esc(s.cidade)}` : ""}</span>${s.cnpj ? `<span>CNPJ ${esc(s.cnpj)}</span>` : ""}</div></footer>
${linkWa ? `<a class="flutuante" href="${linkWa}" target="_blank" rel="noopener" aria-label="Chamar no WhatsApp">${WHATS}</a>` : ""}
<script>
const io = "IntersectionObserver" in window ? new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("vis"); io.unobserve(e.target); } }), { threshold: .12 }) : null;
document.querySelectorAll(".surge").forEach((el) => io ? io.observe(el) : el.classList.add("vis"));
</script>
</body>
</html>`;
}

function formatarTel(d) {
  d = String(d).replace(/^55/, "");
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return d;
}
