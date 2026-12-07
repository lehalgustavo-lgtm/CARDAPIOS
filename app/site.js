// Site institucional de uma empresa, gerado a partir de sites/<slug>.json.
// Um modelo só para todo mundo: muda nome, cores, estilo, textos, serviços, fotos e contatos.
// Campos opcionais aparecem só quando existem (nada é inventado pelo modelo).
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const soDig = (s) => String(s ?? "").replace(/\D/g, "");
const corClara = (hex) => parseInt(hex.slice(1, 3), 16) * 0.299 + parseInt(hex.slice(3, 5), 16) * 0.587 + parseInt(hex.slice(5, 7), 16) * 0.114 > 160;
const iniciais = (nome) =>
  String(nome).split(/\s+/).filter((p) => p.length > 2).slice(0, 2).map((p) => p[0].toUpperCase()).join("") || String(nome)[0].toUpperCase();
const cidadeCurta = (c) => String(c || "").split(/[\/(]/)[0].trim();

// ---------- estilos (tipografia e clima) ----------
const ESTILOS = {
  classico: { titulo: '"Fraunces", Georgia, serif', corpo: '"Plus Jakarta Sans", system-ui, sans-serif', fontes: "family=Fraunces:opsz,wght@9..144,600;9..144,700&family=Plus+Jakarta+Sans:wght@400;500;600;700", peso: 700, espaco: "-.01em", caixa: "none" },
  moderno: { titulo: '"Sora", system-ui, sans-serif', corpo: '"Manrope", system-ui, sans-serif', fontes: "family=Sora:wght@600;700&family=Manrope:wght@400;500;600;700", peso: 700, espaco: "-.03em", caixa: "none" },
  elegante: { titulo: '"Cormorant Garamond", Georgia, serif', corpo: '"Manrope", system-ui, sans-serif', fontes: "family=Cormorant+Garamond:wght@500;600;700&family=Manrope:wght@400;500;600;700", peso: 600, espaco: "-.01em", caixa: "none", grande: 1.12 },
  forte: { titulo: '"Archivo", system-ui, sans-serif', corpo: '"Plus Jakarta Sans", system-ui, sans-serif', fontes: "family=Archivo:wght@700;800;900&family=Plus+Jakarta+Sans:wght@400;500;600;700", peso: 800, espaco: "-.02em", caixa: "uppercase", escuro: true },
};

export function validarSite(s) {
  const e = [];
  if (!/^[a-z0-9-]+$/.test(s.slug || "")) e.push("slug inválido");
  if (!s.nome) e.push("falta nome");
  if (!/^#[0-9a-fA-F]{6}$/.test(s.cor || "")) e.push("cor inválida (use #RRGGBB)");
  if (s.whatsapp && !/^\d{12,13}$/.test(soDig(s.whatsapp))) e.push("whatsapp inválido (55 + DDD + número)");
  if (!Array.isArray(s.servicos)) e.push("servicos precisa ser uma lista");
  if (s.estilo && !ESTILOS[s.estilo]) e.push(`estilo inválido (${Object.keys(ESTILOS).join(", ")})`);
  return e;
}

// ---------- ícones (traço), escolhidos pelo nome do serviço ----------
const P = {
  estrela: '<path d="M12 2l3 7h7l-5.5 4.5 2 7.5L12 16.5 5.5 21l2-7.5L2 9h7z"/>',
  ok: '<circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-6"/>',
  pino: '<path d="M12 21s-7-4.5-7-11a7 7 0 0114 0c0 6.5-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  calendario: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4"/>',
  coracao: '<path d="M20.8 4.6a5.5 5.5 0 00-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 00-7.8 7.8l8.8 8.8 8.8-8.8a5.5 5.5 0 000-7.8z"/>',
  raio: '<path d="M13 2L3 14h8l-1 8 10-12h-8z"/>',
  pessoa: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"/>',
  tesoura: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4L8.1 15.9M14.5 14.5L20 20M8.1 8.1L12 12"/>',
  dente: '<path d="M7 3c-2.5 0-4 2-4 4.5 0 3 1.5 4.5 2 7 .5 2.5 1 6.5 2.5 6.5s1.5-4 2.5-6c.5-1 1.5-1 2 0 1 2 1 6 2.5 6s2-4 2.5-6.5c.5-2.5 2-4 2-7C21 5 19.5 3 17 3c-2 0-3 1-5 1S9 3 7 3z"/>',
  carro: '<path d="M3 13l2-6h14l2 6v5H3z"/><path d="M3 13h18"/><circle cx="7.5" cy="16" r="1.2"/><circle cx="16.5" cy="16" r="1.2"/>',
  chave: '<path d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z"/>',
  pata: '<circle cx="11" cy="4" r="2"/><circle cx="18" cy="8" r="2"/><circle cx="20" cy="16" r="2"/><path d="M9 10a5 5 0 015 5v3.5a3.5 3.5 0 01-6.84 1.05Q6.52 17.48 4.46 16.84A3.5 3.5 0 015.5 10z"/>',
  gota: '<path d="M12 22a7 7 0 007-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5S5 13 5 15a7 7 0 007 7z"/>',
  casa: '<path d="M3 10l9-7 9 7v10a1 1 0 01-1 1h-5v-6H9v6H4a1 1 0 01-1-1z"/>',
  haltere: '<path d="M6.5 6.5v11M17.5 6.5v11M3 9v6M21 9v6M6.5 12h11"/>',
  pulso: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
  balanca: '<path d="M12 3v18M7 21h10M4 7h16M7 7l-3 7a3 3 0 006 0zM17 7l-3 7a3 3 0 006 0z"/>',
  calculadora: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M8 6h8M8 11h.01M12 11h.01M16 11h.01M8 15h.01M12 15h.01M16 15h.01M8 19h8"/>',
  camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 00-2 2v9a2 2 0 002 2h16a2 2 0 002-2V9a2 2 0 00-2-2h-3z"/><circle cx="12" cy="13" r="3"/>',
  livro: '<path d="M2 4h6a4 4 0 014 4v13a3 3 0 00-3-3H2zM22 4h-6a4 4 0 00-4 4v13a3 3 0 013-3h7z"/>',
  caminhao: '<path d="M1 4h14v12H1zM15 8h4l3 3v5h-7z"/><circle cx="5.5" cy="18.5" r="2"/><circle cx="18.5" cy="18.5" r="2"/>',
  brilho: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 3v4M17 5h4M5 17v4M3 19h4"/>',
  sacola: '<path d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4z"/><path d="M3 6h18M16 10a4 4 0 01-8 0"/>',
  presente: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M19 12v7a2 2 0 01-2 2H7a2 2 0 01-2-2v-7M7.5 8a2.5 2.5 0 010-5C11 3 12 8 12 8s1-5 4.5-5a2.5 2.5 0 010 5"/>',
  folha: '<path d="M11 20A7 7 0 019.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>',
  olho: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  celular: '<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M11 18h2"/>',
  notebook: '<rect x="4" y="4" width="16" height="11" rx="1.5"/><path d="M2 19h20"/>',
  conversa: '<path d="M21 12a8 8 0 01-11.6 7.1L4 21l1.9-5.4A8 8 0 1121 12z"/>',
  prancheta: '<rect x="5" y="4" width="14" height="18" rx="2"/><path d="M9 2h6v4H9zM9 12h6M9 16h4"/>',
  pincel: '<path d="M18 2l4 4-12 12H6v-4z"/><path d="M2 22l4-4"/>',
  bolo: '<path d="M20 21v-9a2 2 0 00-2-2H6a2 2 0 00-2 2v9M2 21h20M4 16s1.5 1 4 1 4-2 4-2 1.5 2 4 2 4-1 4-1M12 10V6M12 3.5h.01"/>',
  relogio: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  escudo: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  email: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  insta: '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r=".8"/>',
  telefone: '<path d="M22 16.9v3a2 2 0 01-2.2 2 19.8 19.8 0 01-8.6-3.1 19.5 19.5 0 01-6-6A19.8 19.8 0 012.1 4.2 2 2 0 014.1 2h3a2 2 0 012 1.7c.1 1 .4 1.9.7 2.8a2 2 0 01-.5 2.1L8 9.9a16 16 0 006 6l1.3-1.3a2 2 0 012.1-.4c.9.3 1.8.6 2.8.7a2 2 0 011.7 2z"/>',
  seta: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  fechar: '<path d="M6 6l12 12M18 6L6 18"/>',
};
const REGRAS_ICONE = [
  [/dent|sorriso|clarea|ortodon|implant|prótese|protese/, "dente"],
  [/inglês|ingles|espanhol|idioma|curso|criança|crianca|experimental/, "livro"],
  [/cort|barba|cabel|escova|penteado|sobrancelha|pigmenta|tosa|pezinho/, "tesoura"],
  [/banho|pet|ração|racao|petisc|cão|gato/, "pata"],
  [/vacina|consult|check|exame|retorno|cirurg|castra|saúde|saude|atestado|laudo|ortopéd|neurol|fisio/, "pulso"],
  [/óleo|oleo/, "gota"],
  [/injeç|injec|diagnóst|diagnost|scanner/, "pulso"],
  [/suspens|alinhamento/, "carro"],
  [/freio/, "escudo"],
  [/revis|motor|alternador|bateria/, "chave"],
  [/lavag|polim|encer|higieniz/, "brilho"],
  [/carro|auto/, "carro"],
  [/elétric|eletric|energia|chuveiro|tomada|ilumina|quadro|ar-condicionado/, "raio"],
  [/vazam|desentup|hidrául|hidraul|água|agua|caixa d|aquecedor|torneira/, "gota"],
  [/muscula|treino|hipertrof|aeróbic|aerobic|aula|pilates|academia|esportiv|emagrec|postura|rpg/, "haltere"],
  [/direito|jurídic|juridic|contrato|previd|família|familia|consumidor|trabalhist/, "balanca"],
  [/contab|imposto|mei\b|folha|fiscal|abertura|declara/, "calculadora"],
  [/foto|ensaio|casamento|newborn|gestante|making/, "camera"],
  [/entreg|leva e traz|delivery/, "caminhao"],
  [/limpeza|pele|facial|estétic|estetic|massag|depila|tratament|corporal|manicure|unha|maquiag/, "brilho"],
  [/bolo|doce|pão|pao|salgad|café|cafe|sobremesa|encomend|kit|frios/, "bolo"],
  [/festa|evento|aniversár|aniversar|buffet|decora|cardápio|cardapio/, "presente"],
  [/buquê|buque|flor|arranjo|planta|cesta/, "folha"],
  [/óculos|oculos|lente|visão|visao/, "olho"],
  [/tela|celular|conector|película|pelicula/, "celular"],
  [/notebook|computador|formata/, "notebook"],
  [/tatu|fine line|cobertura|piercing|autoral|cicatriz/, "pincel"],
  [/moda|roupa|look|coleç|colec|novidade|feminin|masculin|acessór|acessor/, "sacola"],
  [/cozinha|dormit|banheiro|móve|move|obra|constru|reforma|acabamento|materia|tinta|venda|aluguel|imóve|imove|comercial/, "casa"],
  [/whats|online|conversa|orienta|terapia|ansied|autoconhec|escuta/, "conversa"],
  [/orçamento|orcamento|projeto|planej|document|financ|avaliação|avaliacao|administra|consultoria/, "prancheta"],
  [/agend|horário|horario|reserva|plano/, "calendario"],
  [/segur|garantia|qualidade|compromisso/, "escudo"],
  [/personaliz|atenç|atenc|cuidado/, "coracao"],
  [/encontrar|endereço|endereco|mapa/, "pino"],
];
const RODIZIO = ["estrela", "ok", "coracao", "raio", "pessoa", "calendario"];
const svg = (nome) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[nome] || P.estrela}</svg>`;
// Numa mesma lista, evita repetir o ícone: se o do serviço já foi usado, tenta outro que combine ou um genérico.
const RESERVA = ["estrela", "ok", "escudo", "coracao", "raio", "relogio", "prancheta", "pessoa", "calendario", "brilho"];
const iconeDe = (texto, i, usados) => {
  const t = String(texto || "").toLowerCase();
  const casam = REGRAS_ICONE.filter(([re]) => re.test(t)).map(([, n]) => n);
  const nome = usados
    ? casam.find((n) => !usados.has(n)) || RESERVA.find((n) => !usados.has(n)) || RODIZIO[i % RODIZIO.length]
    : casam[0] || RODIZIO[i % RODIZIO.length];
  usados?.add(nome);
  return svg(nome);
};
const WHATS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 00-8.6 15.1L2 22l5-1.3A10 10 0 1012 2zm0 18.2a8.2 8.2 0 01-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1112 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 01-3.3-2.9c-.3-.4.3-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 00-.7.3 3 3 0 00-.9 2.2 5.2 5.2 0 001.1 2.8 11.9 11.9 0 004.6 4c1.7.7 2.4.8 3.2.7a2.8 2.8 0 001.8-1.3 2.3 2.3 0 00.2-1.3c-.1-.1-.3-.2-.5-.3z"/></svg>';

// Estrelas proporcionais à nota (4,3 mostra 4 estrelas e um pouco).
const estrelas = (nota) => {
  const n = Math.max(0, Math.min(5, Number(String(nota).replace(",", ".")) || 0));
  return `<span class="estrelas" role="img" aria-label="Nota ${esc(String(nota))} de 5"><span>★★★★★</span><span class="cheias" style="width:${(n / 5) * 100}%">★★★★★</span></span>`;
};

export function renderSite(s, base) {
  const est = ESTILOS[s.estilo] || ESTILOS.classico;
  const cor = s.cor;
  const sobreCor = corClara(cor) ? "#14130f" : "#ffffff";
  const wa = soDig(s.whatsapp);
  const tel = soDig(s.telefone) || wa;
  const msgPadrao = s.mensagem_whatsapp || `Olá! Vim pelo site da ${s.nome} e gostaria de mais informações.`;
  const waCom = (texto) => (wa ? `https://wa.me/${wa}?text=${encodeURIComponent(texto)}` : "");
  const linkWa = waCom(msgPadrao);
  const insta = s.instagram ? String(s.instagram).replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//, "").replace(/[/?].*$/, "") : "";
  const url = `${base}/s/${s.slug}/`;
  const cidade = cidadeCurta(s.cidade);
  const titulo = s.titulo || s.nome;
  const descricao = s.subtitulo || `${s.nome}${s.cidade ? ` em ${s.cidade}` : ""}`;
  const cta = s.cta || "Fale com a gente no WhatsApp";
  const galeria = (s.galeria || []).filter(Boolean);
  const servicos = s.servicos || [];
  const difs = (s.diferenciais || []).map((d) => (typeof d === "string" ? { titulo: d } : d)).filter((d) => d?.titulo);
  const faq = (s.faq || []).filter((f) => f?.pergunta && f?.resposta);
  const dep = (s.depoimentos || []).filter((d) => d?.texto);
  const passos = (s.passos || []).filter((p) => p?.titulo);
  const area = (Array.isArray(s.area_atendimento) ? s.area_atendimento : String(s.area_atendimento || "").split(/[,;\n]/)).map((a) => String(a).trim()).filter(Boolean);
  const horarios = (Array.isArray(s.horarios) ? s.horarios : String(s.horarios || "").split(/\n|;/)).map((h) => String(h).trim()).filter(Boolean);
  const local = `${s.endereco || ""}${s.cidade ? `, ${s.cidade}` : ""}`;
  const mapa = s.endereco ? `https://www.google.com/maps?q=${encodeURIComponent(local)}&output=embed` : "";
  const rota = s.endereco ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${s.nome}, ${local}`)}` : "";
  const googleLink = s.link_google || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${s.nome} ${s.endereco || ""} ${cidade}`.replace(/\s+/g, " ").trim())}`;
  const botaoWa = (txt, cls = "btn", texto = msgPadrao) => (wa ? `<a class="${cls}" href="${waCom(texto)}" target="_blank" rel="noopener">${WHATS}<span>${esc(txt)}</span></a>` : "");
  const marca = s.logo ? `<img class="logo" src="${esc(s.logo)}" alt="${esc(s.nome)}">` : `<span class="logo-txt" aria-hidden="true">${esc(iniciais(s.nome))}</span>`;
  const escuro = !!est.escuro && !s.capa;
  const temNota = !!s.nota_google;
  const rotuloTopo = `${s.nicho ? esc(s.nicho) : ""}${s.nicho && cidade ? " · " : ""}${esc(cidade)}`;

  const jsonLd = [
    {
      "@context": "https://schema.org", "@type": "LocalBusiness", name: s.nome, description: descricao, url,
      ...(tel ? { telephone: `+${tel}` } : {}),
      ...(s.endereco ? { address: { "@type": "PostalAddress", streetAddress: s.endereco, addressLocality: cidade } } : {}),
      ...(s.capa || s.logo ? { image: `${url}${s.capa || s.logo}` } : {}),
      ...(insta ? { sameAs: [`https://instagram.com/${insta}`] } : {}),
    },
    ...(faq.length ? [{ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faq.map((f) => ({ "@type": "Question", name: f.pergunta, acceptedAnswer: { "@type": "Answer", text: f.resposta } })) }] : []),
  ];

  // Arte do topo: foto do cliente ou uma vitrine montada com os dados dele.
  const chipNota = temNota ? `<div class="chip chip-nota">${estrelas(s.nota_google)}<span><b>${esc(s.nota_google)}</b> no Google</span></div>` : "";
  const chipWa = wa ? `<div class="chip chip-wa"><span class="ponto"></span><span><b>Atendimento pelo WhatsApp</b><small>Resposta rápida, é só chamar</small></span></div>` : "";
  const arte = s.capa
    ? `<div class="hero-arte foto"><img src="${esc(s.capa)}" alt="${esc(s.nome)}" fetchpriority="high">${chipNota}${chipWa}</div>`
    : `<div class="hero-arte vitrine" aria-hidden="true">
        <div class="bolha b1"></div><div class="bolha b2"></div>
        <div class="vit-card">
          <div class="vit-topo">${s.logo ? `<img class="logo" src="${esc(s.logo)}" alt="">` : `<span class="logo-txt g">${esc(iniciais(s.nome))}</span>`}<div><b>${esc(s.nome)}</b><small>${rotuloTopo}</small></div></div>
          <ul>${((u) => servicos.slice(0, 3).map((v, i) => `<li><span class="ic">${iconeDe(v.nome, i, u)}</span><span><b>${esc(v.nome)}</b>${v.descricao ? `<small>${esc(v.descricao)}</small>` : ""}</span></li>`).join(""))(new Set())}</ul>
          ${wa ? `<div class="vit-cta">${WHATS}<span>${esc(cta)}</span></div>` : ""}
        </div>
        ${chipNota}${temNota ? "" : chipWa}
      </div>`;

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(s.nome)}${s.nicho ? ` | ${esc(s.nicho)}` : ""}${cidade ? ` em ${esc(cidade)}` : ""}</title>
<meta name="description" content="${esc(descricao)}">
<meta name="robots" content="${s.demo ? "noindex, nofollow" : "index, follow"}">
<meta name="theme-color" content="${cor}">
<meta property="og:title" content="${esc(s.nome)}${cidade ? ` em ${esc(cidade)}` : ""}">
<meta property="og:description" content="${esc(descricao)}">
<meta property="og:type" content="website">
<meta property="og:locale" content="pt_BR">
<meta property="og:url" content="${url}">
${s.capa || s.logo ? `<meta property="og:image" content="${url}${esc(s.capa || s.logo)}">` : ""}
<link rel="canonical" href="${url}">
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${cor}"/><text x="50%" y="56%" text-anchor="middle" dominant-baseline="middle" font-family="Arial" font-weight="700" font-size="28" fill="${sobreCor}">${iniciais(s.nome)}</text></svg>`)}">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?${est.fontes}&display=swap">
<script type="application/ld+json">${JSON.stringify(jsonLd.length === 1 ? jsonLd[0] : jsonLd).replace(/</g, "\\u003c")}</script>
<style>
:root { --cor: ${cor}; --sobre: ${sobreCor}; --tinta: #16150f; --suave: #5d5a52; --fundo: #faf8f4; --cartao: #ffffff; --linha: #e8e4db;
  --cor-texto: color-mix(in srgb, var(--cor) 82%, #000); --cor-clara: color-mix(in srgb, var(--cor) 10%, #fff);
  --f-titulo: ${est.titulo}; --f-corpo: ${est.corpo}; --raio: 22px; }
* { box-sizing: border-box; }
html { scroll-behavior: smooth; scroll-padding-top: 84px; }
body { margin: 0; font: 400 17px/1.65 var(--f-corpo); color: var(--tinta); background: var(--fundo); -webkit-font-smoothing: antialiased; }
img { max-width: 100%; display: block; }
a { color: inherit; }
.wrap { width: min(1160px, 100% - 40px); margin-inline: auto; }
h1, h2, h3 { font-family: var(--f-titulo); font-weight: ${est.peso}; line-height: 1.08; margin: 0 0 .5em; letter-spacing: ${est.espaco}; text-wrap: balance; }
h1 { text-transform: ${est.caixa}; }
h2 { font-size: calc(clamp(1.9rem, 3.8vw, 2.9rem) * ${est.grande || 1}); }
h3 { font-size: calc(1.22rem * ${est.grande || 1}); line-height: 1.25; }
p { text-wrap: pretty; }
.rotulo { display: inline-flex; align-items: center; gap: 10px; font-size: .78rem; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; color: var(--cor-texto); margin-bottom: 1rem; }
.rotulo::before { content: ""; width: 22px; height: 2px; background: currentColor; border-radius: 2px; }
section { padding: clamp(68px, 9vw, 116px) 0; }
.cab { max-width: 680px; margin-bottom: 48px; }
.cab.centro { margin-inline: auto; text-align: center; }
.cab.centro .rotulo { justify-content: center; }
.cab p { color: var(--suave); margin: 0; font-size: 1.08rem; }

/* faixa da prévia */
.demo { background: #16150f; color: #fff; font-size: .88rem; text-align: center; padding: 10px 16px; }
.demo b { color: #ffd84d; }

/* topo */
header.topo { position: sticky; top: 0; z-index: 40; background: color-mix(in srgb, var(--fundo) 86%, transparent); backdrop-filter: saturate(1.6) blur(12px); -webkit-backdrop-filter: saturate(1.6) blur(12px); border-bottom: 1px solid transparent; transition: border-color .2s, box-shadow .2s; }
header.topo.rolou { border-color: var(--linha); box-shadow: 0 6px 24px -18px rgba(0,0,0,.35); }
.topo .wrap { display: flex; align-items: center; justify-content: space-between; gap: 16px; height: 72px; }
.marca { display: flex; align-items: center; gap: 12px; text-decoration: none; font-weight: 700; font-size: 1.05rem; min-width: 0; }
.marca span:last-child { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.logo { height: 44px; width: auto; max-width: 140px; object-fit: contain; border-radius: 8px; }
.logo-txt { width: 42px; height: 42px; flex: none; border-radius: 12px; display: grid; place-items: center; background: var(--cor); color: var(--sobre); font: ${est.peso} 1rem var(--f-titulo); letter-spacing: 0; }
nav.menu { display: flex; gap: 28px; font-size: .95rem; font-weight: 500; }
nav.menu a { text-decoration: none; color: var(--suave); position: relative; }
nav.menu a::after { content: ""; position: absolute; left: 0; right: 0; bottom: -6px; height: 2px; background: var(--cor); transform: scaleX(0); transition: transform .2s; }
nav.menu a:hover { color: var(--tinta); }
nav.menu a:hover::after { transform: scaleX(1); }
.topo-acoes { display: flex; align-items: center; gap: 10px; }
.abrir-menu { display: none; width: 44px; height: 44px; border-radius: 12px; border: 1px solid var(--linha); background: var(--cartao); color: var(--tinta); place-items: center; cursor: pointer; }
.abrir-menu svg { width: 22px; height: 22px; }

/* botões */
.btn { display: inline-flex; align-items: center; justify-content: center; gap: 10px; background: var(--cor); color: var(--sobre); text-decoration: none; padding: 15px 26px; border-radius: 999px; border: 0; font: inherit; font-weight: 700; cursor: pointer; transition: transform .15s ease, box-shadow .15s ease, filter .15s; box-shadow: 0 10px 26px -8px color-mix(in srgb, var(--cor) 60%, transparent); }
.btn:hover { transform: translateY(-2px); filter: brightness(1.06); }
.btn svg { width: 22px; height: 22px; flex: none; }
.btn-sec { display: inline-flex; align-items: center; justify-content: center; gap: 8px; padding: 14px 22px; border-radius: 999px; border: 1.5px solid var(--linha); text-decoration: none; font-weight: 600; background: var(--cartao); transition: border-color .15s; }
.btn-sec:hover { border-color: var(--cor); }
.btn-sec svg { width: 18px; height: 18px; }
.topo .btn { padding: 10px 18px; font-size: .92rem; box-shadow: none; }

/* hero */
.hero { position: relative; overflow: hidden; padding: clamp(48px, 7vw, 96px) 0 clamp(64px, 8vw, 110px); background:
  radial-gradient(1100px 520px at 88% -12%, color-mix(in srgb, var(--cor) 20%, transparent), transparent 62%),
  radial-gradient(760px 420px at -12% 112%, color-mix(in srgb, var(--cor) 12%, transparent), transparent 62%); }
.hero::after { content: ""; position: absolute; inset: 0; pointer-events: none; background-image: radial-gradient(color-mix(in srgb, var(--tinta) 9%, transparent) 1px, transparent 1px); background-size: 22px 22px; mask-image: linear-gradient(180deg, #000, transparent 70%); -webkit-mask-image: linear-gradient(180deg, #000, transparent 70%); }
.hero .wrap { position: relative; z-index: 1; display: grid; grid-template-columns: 1.1fr .9fr; gap: clamp(36px, 6vw, 72px); align-items: center; }
.hero h1 { font-size: calc(clamp(2.5rem, 5.8vw, 4.5rem) * ${est.grande || 1}); }
.hero p.sub { font-size: clamp(1.06rem, 1.6vw, 1.26rem); color: var(--suave); max-width: 34em; margin: 0 0 2rem; }
.acoes { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; }
.selos { display: flex; flex-wrap: wrap; gap: 10px 22px; margin-top: 2rem; color: var(--suave); font-size: .92rem; }
.selos span { display: inline-flex; align-items: center; gap: 8px; }
.selos svg { width: 18px; height: 18px; color: var(--cor-texto); }
.nota-linha { display: inline-flex; align-items: center; gap: 10px; margin-top: 1.6rem; font-size: .95rem; color: var(--suave); text-decoration: none; }
.nota-linha b { color: var(--tinta); }
.estrelas { position: relative; display: inline-block; color: #d9d4c7; letter-spacing: 2px; line-height: 1; font-size: 1rem; white-space: nowrap; }
.estrelas .cheias { position: absolute; inset: 0 auto 0 0; overflow: hidden; color: #f5b301; }
.hero.escuro { background: radial-gradient(1000px 520px at 85% -10%, color-mix(in srgb, var(--cor) 55%, transparent), transparent 60%), radial-gradient(700px 400px at -10% 110%, color-mix(in srgb, var(--cor) 35%, transparent), transparent 60%), #121212; color: #fff; }
.hero.escuro::after { background-image: radial-gradient(rgba(255,255,255,.07) 1px, transparent 1px); }
.hero.escuro p.sub, .hero.escuro .selos, .hero.escuro .nota-linha { color: rgba(255,255,255,.72); }
.hero.escuro .nota-linha b { color: #fff; }
.hero.escuro .rotulo, .hero.escuro .selos svg { color: color-mix(in srgb, var(--cor) 45%, #fff); }
.hero.escuro .btn-sec { background: transparent; border-color: rgba(255,255,255,.3); color: #fff; }
.hero.escuro .btn { background: #fff; color: #111; box-shadow: 0 10px 30px -10px rgba(255,255,255,.35); }

.hero-arte { position: relative; aspect-ratio: 4/4.6; border-radius: 32px; }
.hero-arte.foto img { width: 100%; height: 100%; object-fit: cover; border-radius: 32px; box-shadow: 0 40px 80px -30px rgba(0,0,0,.45); }
.hero-arte.vitrine { background: linear-gradient(150deg, color-mix(in srgb, var(--cor) 92%, #fff), color-mix(in srgb, var(--cor) 60%, #000)); overflow: hidden; display: grid; place-items: center; padding: 28px; box-shadow: 0 40px 80px -34px color-mix(in srgb, var(--cor) 80%, #000); }
.hero.escuro .hero-arte.vitrine { box-shadow: 0 40px 80px -30px rgba(0,0,0,.8); border: 1px solid rgba(255,255,255,.1); }
.bolha { position: absolute; border-radius: 50%; border: 1.5px solid color-mix(in srgb, var(--sobre) 22%, transparent); }
.b1 { width: 420px; height: 420px; right: -160px; top: -160px; }
.b2 { width: 300px; height: 300px; left: -120px; bottom: -130px; background: color-mix(in srgb, var(--sobre) 7%, transparent); }
.vit-card { position: relative; width: min(360px, 100%); background: #fff; color: var(--tinta); border-radius: 24px; padding: 22px; box-shadow: 0 30px 60px -20px rgba(0,0,0,.45); transform: rotate(-1.5deg); animation: flutua 7s ease-in-out infinite; }
@keyframes flutua { 50% { transform: rotate(-1.5deg) translateY(-8px); } }
.vit-topo { display: flex; gap: 12px; align-items: center; padding-bottom: 16px; border-bottom: 1px solid var(--linha); }
.vit-topo b { display: block; line-height: 1.2; }
.vit-topo small { color: var(--suave); font-size: .8rem; }
.logo-txt.g { width: 48px; height: 48px; font-size: 1.1rem; border-radius: 14px; }
.vit-card ul { list-style: none; margin: 0; padding: 6px 0; }
.vit-card li { display: flex; gap: 12px; align-items: flex-start; padding: 11px 0; font-size: .93rem; line-height: 1.35; }
.vit-card li + li { border-top: 1px dashed var(--linha); }
.vit-card li small { display: block; color: var(--suave); font-size: .82rem; margin-top: 2px; }
.vit-card .ic { flex: none; width: 36px; height: 36px; border-radius: 11px; background: var(--cor-clara); color: var(--cor-texto); display: grid; place-items: center; }
.vit-card .ic svg { width: 19px; height: 19px; }
.vit-cta { margin-top: 8px; display: flex; align-items: center; justify-content: center; gap: 8px; background: #25d366; color: #fff; font-weight: 700; font-size: .92rem; padding: 12px; border-radius: 14px; }
.vit-cta svg { width: 20px; height: 20px; }
.chip { position: absolute; z-index: 2; display: flex; align-items: center; gap: 10px; background: rgba(255,255,255,.97); color: var(--tinta); border-radius: 16px; padding: 12px 16px; font-size: .88rem; line-height: 1.3; box-shadow: 0 18px 40px -16px rgba(0,0,0,.45); }
.chip small { display: block; color: var(--suave); }
.chip-nota { left: 22px; bottom: 24px; animation: flutua2 6s ease-in-out infinite; }
.chip-wa { right: 22px; top: 24px; animation: flutua2 6s 1.5s ease-in-out infinite; }
.hero-arte.foto .chip-wa { right: auto; left: 22px; top: auto; bottom: 24px; }
.hero-arte.foto .chip-nota + .chip-wa { left: auto; right: 22px; top: 24px; bottom: auto; }
@keyframes flutua2 { 50% { transform: translateY(-6px); } }
.ponto { width: 10px; height: 10px; border-radius: 50%; background: #22c55e; box-shadow: 0 0 0 4px #22c55e33; flex: none; }

/* faixa com os serviços */
.faixa { background: var(--tinta); color: #fff; overflow: hidden; padding: 18px 0; }
.faixa .trilho { display: flex; width: max-content; animation: corre 40s linear infinite; }
.faixa span { font: ${est.peso} clamp(1.05rem, 2vw, 1.35rem) var(--f-titulo); text-transform: ${est.caixa}; white-space: nowrap; padding-left: 26px; display: inline-flex; align-items: center; gap: 26px; }
.faixa span::after { content: "✦"; color: color-mix(in srgb, var(--cor) 45%, #fff); font-size: .9rem; }
@keyframes corre { to { transform: translateX(-50%); } }

/* sobre */
.sobre .wrap { display: grid; grid-template-columns: 1fr 1fr; gap: clamp(36px, 6vw, 72px); align-items: start; }
.sobre p { color: var(--suave); font-size: 1.1rem; margin: 0 0 1em; }
.sobre .foto-sobre { border-radius: var(--raio); overflow: hidden; aspect-ratio: 4/3; margin-top: 28px; }
.sobre .foto-sobre img { width: 100%; height: 100%; object-fit: cover; }
.difs { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
.dif { background: var(--cartao); border: 1px solid var(--linha); border-radius: 20px; padding: 22px; }
.dif .ic { width: 44px; height: 44px; border-radius: 13px; background: var(--cor-clara); color: var(--cor-texto); display: grid; place-items: center; margin-bottom: 14px; }
.dif .ic svg { width: 22px; height: 22px; }
.dif b { display: block; font-size: 1.02rem; line-height: 1.3; }
.dif p { color: var(--suave); font-size: .93rem; margin: 6px 0 0; }

/* serviços */
.servicos { background: var(--cartao); border-block: 1px solid var(--linha); }
.grade { display: grid; grid-template-columns: repeat(3, 1fr); gap: 18px; }
.card { position: relative; display: flex; flex-direction: column; border: 1px solid var(--linha); border-radius: var(--raio); padding: 28px; background: var(--fundo); transition: transform .25s ease, border-color .25s ease, box-shadow .25s ease; }
.card:hover { transform: translateY(-5px); border-color: color-mix(in srgb, var(--cor) 45%, var(--linha)); box-shadow: 0 24px 48px -28px color-mix(in srgb, var(--cor) 70%, #000); }
.card .ic { width: 52px; height: 52px; border-radius: 16px; background: var(--cor); color: var(--sobre); display: grid; place-items: center; margin-bottom: 20px; }
.card .ic svg { width: 25px; height: 25px; }
.card .num { position: absolute; right: 24px; top: 22px; font: ${est.peso} 1rem var(--f-titulo); color: color-mix(in srgb, var(--tinta) 22%, transparent); }
.card p { color: var(--suave); margin: 0 0 18px; font-size: .98rem; }
.card .preco { font-weight: 700; color: var(--cor-texto); margin: 0 0 14px; }
.card .pedir { margin-top: auto; display: inline-flex; align-items: center; gap: 6px; font-weight: 700; font-size: .92rem; color: var(--cor-texto); text-decoration: none; }
.card .pedir svg { width: 18px; height: 18px; transition: transform .2s; }
.card:hover .pedir svg { transform: translateX(4px); }

/* como funciona */
.passos .lista { display: grid; grid-template-columns: repeat(var(--n, 3), 1fr); gap: 18px; counter-reset: p; }
.passo { position: relative; padding: 30px 28px; border-radius: var(--raio); background: var(--cartao); border: 1px solid var(--linha); }
.passo::before { counter-increment: p; content: counter(p, decimal-leading-zero); display: block; font: ${est.peso} 2.6rem/1 var(--f-titulo); color: var(--cor); margin-bottom: 18px; }
.passo p { color: var(--suave); margin: 0; font-size: .98rem; }
.passos .acoes { justify-content: center; margin-top: 40px; }

/* fotos */
.galeria .fotos { display: grid; grid-template-columns: repeat(4, 1fr); grid-auto-rows: 220px; gap: 14px; }
.galeria button { padding: 0; border: 0; background: none; cursor: zoom-in; border-radius: 18px; overflow: hidden; }
.galeria button:nth-child(5n+1) { grid-column: span 2; grid-row: span 2; }
.galeria img { width: 100%; height: 100%; object-fit: cover; transition: transform .5s ease; }
.galeria button:hover img { transform: scale(1.05); }
dialog.zoom { border: 0; padding: 0; background: transparent; max-width: 92vw; max-height: 90vh; overflow: visible; }
dialog.zoom::backdrop { background: rgba(10,10,10,.85); }
dialog.zoom img { max-width: 92vw; max-height: 86vh; border-radius: 14px; }
dialog.zoom form { position: fixed; top: 16px; right: 16px; }
dialog.zoom button { width: 46px; height: 46px; border-radius: 50%; border: 0; background: #fff; display: grid; place-items: center; cursor: pointer; }
dialog.zoom button svg { width: 22px; height: 22px; }

/* avaliações */
.aval { background: var(--cartao); border-block: 1px solid var(--linha); }
.aval .topo-aval { display: grid; grid-template-columns: auto 1fr auto; gap: 28px; align-items: center; padding: 30px 34px; border-radius: 26px; background: var(--fundo); border: 1px solid var(--linha); margin-bottom: 18px; }
.aval .grande { font: ${est.peso} clamp(3rem, 6vw, 4.4rem)/1 var(--f-titulo); }
.aval .topo-aval .estrelas { font-size: 1.4rem; }
.aval .topo-aval p { margin: 6px 0 0; color: var(--suave); }
.depo .card p { color: var(--tinta); font-size: 1.04rem; margin: 0 0 18px; }
.depo .card::before { content: "“"; font: 700 4rem/0.6 Georgia, serif; color: var(--cor); display: block; height: 28px; }
.depo .card b { margin-top: auto; color: var(--suave); font-size: .92rem; }

/* dúvidas */
.faq .wrap { display: grid; grid-template-columns: .8fr 1.2fr; gap: clamp(32px, 5vw, 64px); align-items: start; }
.faq .cab { position: sticky; top: 100px; }
.faq details { background: var(--cartao); border: 1px solid var(--linha); border-radius: 18px; padding: 20px 24px; margin-bottom: 12px; transition: border-color .2s; }
.faq details[open] { border-color: color-mix(in srgb, var(--cor) 40%, var(--linha)); }
.faq summary { cursor: pointer; font-weight: 600; list-style: none; display: flex; justify-content: space-between; align-items: center; gap: 16px; }
.faq summary::-webkit-details-marker { display: none; }
.faq summary::after { content: "+"; flex: none; width: 30px; height: 30px; border-radius: 50%; display: grid; place-items: center; background: var(--cor-clara); color: var(--cor-texto); font-size: 1.3rem; line-height: 1; transition: transform .2s; }
.faq details[open] summary::after { transform: rotate(45deg); }
.faq details p { color: var(--suave); margin: 12px 0 0; }

/* contato e orçamento */
.contato .wrap { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; }
.caixa { background: var(--cartao); border: 1px solid var(--linha); border-radius: 26px; padding: clamp(24px, 3.5vw, 36px); }
.linha-c { display: flex; gap: 14px; padding: 15px 0; border-bottom: 1px solid var(--linha); align-items: flex-start; }
.linha-c:last-of-type { border-bottom: 0; }
.linha-c .ic { color: var(--cor-texto); flex: none; width: 40px; height: 40px; border-radius: 12px; background: var(--cor-clara); display: grid; place-items: center; }
.linha-c .ic svg { width: 20px; height: 20px; }
.linha-c small { display: block; color: var(--suave); font-size: .78rem; text-transform: uppercase; letter-spacing: .1em; font-weight: 600; }
.linha-c a { text-decoration: none; font-weight: 600; }
.linha-c a:hover { color: var(--cor-texto); }
.areas { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px; }
.areas span { background: var(--fundo); border: 1px solid var(--linha); border-radius: 999px; padding: 4px 12px; font-size: .88rem; }
.mapa { border-radius: 26px; overflow: hidden; border: 1px solid var(--linha); min-height: 360px; background: #eee; position: relative; }
.mapa iframe { width: 100%; height: 100%; min-height: 360px; border: 0; display: block; position: absolute; inset: 0; }
.mapa .btn { position: absolute; left: 16px; bottom: 16px; padding: 12px 18px; font-size: .92rem; }
.orc { background: var(--cor); color: var(--sobre); position: relative; overflow: hidden; }
.orc::before { content: ""; position: absolute; width: 620px; height: 620px; border-radius: 50%; right: -220px; top: -260px; border: 1.5px solid color-mix(in srgb, var(--sobre) 18%, transparent); }
.orc::after { content: ""; position: absolute; width: 380px; height: 380px; border-radius: 50%; left: -160px; bottom: -200px; background: color-mix(in srgb, var(--sobre) 7%, transparent); }
.orc .wrap { position: relative; z-index: 1; display: grid; grid-template-columns: 1fr 1fr; gap: clamp(32px, 6vw, 72px); align-items: center; }
.orc .rotulo { color: inherit; opacity: .85; }
.orc p { opacity: .88; font-size: 1.1rem; max-width: 30em; }
.orc .nota-linha { color: inherit; opacity: .92; margin-top: .5rem; }
.orc .nota-linha b { color: inherit; }
.orc .estrelas { color: color-mix(in srgb, var(--sobre) 30%, transparent); }
form.pedido { background: #fff; color: var(--tinta); border-radius: 26px; padding: clamp(22px, 3.5vw, 34px); box-shadow: 0 40px 80px -40px rgba(0,0,0,.55); display: grid; gap: 14px; }
form.pedido > b { font: ${est.peso} 1.35rem var(--f-titulo); }
form.pedido label { display: grid; gap: 6px; font-size: .88rem; font-weight: 600; color: var(--suave); }
form.pedido input, form.pedido select, form.pedido textarea { font: inherit; font-size: 1rem; color: var(--tinta); padding: 13px 15px; border-radius: 13px; border: 1.5px solid var(--linha); background: var(--fundo); width: 100%; }
form.pedido input:focus, form.pedido select:focus, form.pedido textarea:focus { outline: none; border-color: var(--cor); background: #fff; }
form.pedido textarea { resize: vertical; min-height: 92px; }
form.pedido .btn { width: 100%; background: #25d366; color: #fff; box-shadow: none; }
form.pedido small { color: var(--suave); text-align: center; }

/* rodapé */
footer { background: var(--tinta); color: rgba(255,255,255,.72); padding: 64px 0 40px; font-size: .95rem; }
footer .colunas { display: grid; grid-template-columns: 1.4fr 1fr 1fr; gap: 40px; padding-bottom: 40px; border-bottom: 1px solid rgba(255,255,255,.12); }
footer .marca { color: #fff; margin-bottom: 14px; }
footer h4 { color: #fff; font-size: .82rem; text-transform: uppercase; letter-spacing: .12em; margin: 0 0 14px; }
footer ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
footer a { text-decoration: none; }
footer a:hover { color: #fff; }
footer .final { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 12px; padding-top: 24px; font-size: .85rem; }
footer .redes { display: flex; gap: 10px; margin-top: 18px; }
footer .redes a { width: 42px; height: 42px; border-radius: 12px; border: 1px solid rgba(255,255,255,.18); display: grid; place-items: center; color: #fff; }
footer .redes svg { width: 20px; height: 20px; }

/* WhatsApp flutuante e barra do celular */
.flutuante { position: fixed; right: 20px; bottom: 20px; z-index: 30; width: 62px; height: 62px; border-radius: 50%; background: #25d366; color: #fff; display: grid; place-items: center; box-shadow: 0 12px 30px rgba(0,0,0,.28); isolation: isolate; }
.flutuante::before { content: ""; position: absolute; inset: 0; border-radius: 50%; background: #25d366; animation: pulsa 2.4s ease-out infinite; z-index: -1; }
@keyframes pulsa { from { transform: scale(1); opacity: .55; } to { transform: scale(1.7); opacity: 0; } }
.flutuante svg { width: 32px; height: 32px; }
.barra { display: none; }

/* animações de entrada */
.surge { opacity: 0; transform: translateY(22px); transition: opacity .8s cubic-bezier(.2,.7,.2,1), transform .8s cubic-bezier(.2,.7,.2,1); }
.surge.vis { opacity: 1; transform: none; }
.grade > .surge:nth-child(3n+2), .lista > .surge:nth-child(3n+2), .difs > .surge:nth-child(2n) { transition-delay: .08s; }
.grade > .surge:nth-child(3n), .lista > .surge:nth-child(3n) { transition-delay: .16s; }
@media (prefers-reduced-motion: reduce) {
  .surge { opacity: 1; transform: none; transition: none; }
  html { scroll-behavior: auto; }
  .faixa .trilho, .vit-card, .chip, .flutuante::before { animation: none; }
}

@media (max-width: 960px) {
  .hero .wrap, .sobre .wrap, .contato .wrap, .orc .wrap, .faq .wrap { grid-template-columns: 1fr; }
  .faq .cab { position: static; margin-bottom: 28px; }
  .hero-arte { aspect-ratio: auto; min-height: 460px; max-width: 560px; width: 100%; margin-inline: auto; }
  .hero-arte.foto { aspect-ratio: 4/3; min-height: 0; }
  .grade { grid-template-columns: 1fr 1fr; }
  .passos .lista { grid-template-columns: 1fr; }
  .galeria .fotos { grid-template-columns: repeat(2, 1fr); grid-auto-rows: 180px; }
  .aval .topo-aval { grid-template-columns: 1fr; text-align: center; justify-items: center; }
  footer .colunas { grid-template-columns: 1fr 1fr; }
  footer .colunas > div:first-child { grid-column: 1 / -1; }
}
@media (max-width: 860px) {
  nav.menu { display: none; position: absolute; top: 72px; left: 0; right: 0; flex-direction: column; gap: 0; background: var(--fundo); border-bottom: 1px solid var(--linha); padding: 8px 20px 18px; box-shadow: 0 20px 30px -20px rgba(0,0,0,.3); }
  nav.menu a { padding: 13px 0; border-bottom: 1px solid var(--linha); font-size: 1.05rem; color: var(--tinta); }
  nav.menu a::after { display: none; }
  header.topo.aberto nav.menu { display: flex; }
  .abrir-menu { display: grid; }
}
@media (max-width: 640px) {
  body { font-size: 16px; }
  .grade, .difs { grid-template-columns: 1fr; }
  .topo .btn { display: none; }
  .hero-arte.vitrine { min-height: 0; padding: 28px 18px 86px; }
  .hero-arte .chip-wa { display: none; }
  .chip-nota { left: 50%; translate: -50% 0; bottom: 20px; white-space: nowrap; }
  .acoes > * { width: 100%; }
  .flutuante { display: none; }
  .barra { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; position: fixed; left: 0; right: 0; bottom: 0; z-index: 35; background: #fff; border-top: 1px solid var(--linha); padding: 8px 8px calc(8px + env(safe-area-inset-bottom)); gap: 8px; box-shadow: 0 -10px 30px -16px rgba(0,0,0,.3); }
  .barra a { display: flex; flex-direction: column; align-items: center; gap: 3px; padding: 7px 4px; border-radius: 12px; text-decoration: none; font-size: .76rem; font-weight: 700; color: var(--tinta); }
  .barra a svg { width: 22px; height: 22px; }
  .barra a.wa { background: #25d366; color: #fff; }
  footer { padding-bottom: 110px; }
  footer .colunas { grid-template-columns: 1fr; }
}
</style>
</head>
<body>
${s.demo ? `<div class="demo">Prévia criada por <b>${esc(s.vendedor?.nome || "")}</b> para ${esc(s.nome)}. Os textos são um modelo: tudo é ajustado com as informações e fotos de vocês.</div>` : ""}
<header class="topo"><div class="wrap">
  <a class="marca" href="#inicio">${marca}<span>${esc(s.nome)}</span></a>
  <nav class="menu" id="menu"><a href="#sobre">Sobre</a>${servicos.length ? '<a href="#servicos">Serviços</a>' : ""}${galeria.length ? '<a href="#fotos">Fotos</a>' : ""}${temNota || dep.length ? '<a href="#avaliacoes">Avaliações</a>' : ""}${faq.length ? '<a href="#duvidas">Dúvidas</a>' : ""}<a href="#contato">Contato</a></nav>
  <div class="topo-acoes">${botaoWa("WhatsApp")}<button class="abrir-menu" type="button" aria-label="Abrir menu" aria-controls="menu" aria-expanded="false">${svg("menu")}</button></div>
</div></header>

<main id="inicio">
<section class="hero${escuro ? " escuro" : ""}"><div class="wrap">
  <div>
    ${rotuloTopo ? `<span class="rotulo">${rotuloTopo}</span>` : ""}
    <h1>${esc(titulo)}</h1>
    <p class="sub">${esc(descricao)}</p>
    <div class="acoes">${botaoWa(cta)}${servicos.length ? `<a class="btn-sec" href="#servicos">Ver serviços ${svg("seta")}</a>` : ""}</div>
    ${temNota ? `<a class="nota-linha" href="${esc(googleLink)}" target="_blank" rel="noopener">${estrelas(s.nota_google)}<span><b>${esc(s.nota_google)}</b> no Google${s.avaliacoes ? ` · mais de ${esc(s.avaliacoes)} avaliações` : ""}</span></a>` : ""}
    ${difs.length ? `<div class="selos">${difs.slice(0, 3).map((d) => `<span>${svg("ok")}${esc(d.titulo)}</span>`).join("")}</div>` : ""}
  </div>
  ${arte}
</div></section>

${servicos.length > 2 ? `<div class="faixa" aria-hidden="true"><div class="trilho">${[0, 1].map(() => servicos.map((v) => `<span>${esc(v.nome)}</span>`).join("")).join("")}</div></div>` : ""}

<section class="sobre" id="sobre"><div class="wrap">
  <div class="surge"><span class="rotulo">Sobre nós</span><h2>${esc(s.sobre_titulo || (cidade ? `${s.nome}, em ${cidade}` : "Quem somos"))}</h2>
    ${String(s.sobre || "").split(/\n+/).filter(Boolean).map((p) => `<p>${esc(p)}</p>`).join("")}
    ${s.foto_sobre ? `<div class="foto-sobre"><img loading="lazy" src="${esc(s.foto_sobre)}" alt="${esc(s.nome)}"></div>` : ""}
  </div>
  ${difs.length ? `<div class="difs">${((u) => difs.map((d, i) => `<div class="dif surge"><span class="ic">${iconeDe(d.titulo, i + 1, u)}</span><b>${esc(d.titulo)}</b>${d.texto ? `<p>${esc(d.texto)}</p>` : ""}</div>`).join(""))(new Set())}</div>` : ""}
</div></section>

${servicos.length ? `<section class="servicos" id="servicos"><div class="wrap">
  <div class="cab surge"><span class="rotulo">${esc(s.servicos_rotulo || "Serviços")}</span><h2>${esc(s.servicos_titulo || "O que fazemos por você")}</h2><p>${esc(s.servicos_texto || "Escolha o serviço e fale direto com a gente pelo WhatsApp.")}</p></div>
  <div class="grade">${((u) => servicos.map((v, i) => `<article class="card surge"><span class="num">${String(i + 1).padStart(2, "0")}</span><span class="ic">${iconeDe(v.nome, i, u)}</span><h3>${esc(v.nome)}</h3>${v.descricao ? `<p>${esc(v.descricao)}</p>` : ""}${v.preco ? `<div class="preco">${esc(v.preco)}</div>` : ""}${wa ? `<a class="pedir" href="${waCom(`Olá! Vim pelo site e quero saber mais sobre: ${v.nome}.`)}" target="_blank" rel="noopener">Quero saber mais ${svg("seta")}</a>` : ""}</article>`).join(""))(new Set())}</div>
</div></section>` : ""}

${passos.length ? `<section class="passos"><div class="wrap">
  <div class="cab centro surge"><span class="rotulo">Como funciona</span><h2>${esc(s.passos_titulo || "Simples assim")}</h2></div>
  <div class="lista" style="--n:${Math.min(passos.length, 4)}">${passos.map((p) => `<div class="passo surge"><h3>${esc(p.titulo)}</h3>${p.texto ? `<p>${esc(p.texto)}</p>` : ""}</div>`).join("")}</div>
  ${wa ? `<div class="acoes">${botaoWa(cta)}</div>` : ""}
</div></section>` : ""}

${galeria.length ? `<section class="galeria" id="fotos"><div class="wrap">
  <div class="cab surge"><span class="rotulo">Fotos</span><h2>${esc(s.galeria_titulo || "Um pouco do nosso dia a dia")}</h2></div>
  <div class="fotos">${galeria.map((g, i) => `<button type="button" class="surge" data-foto="${esc(g)}" aria-label="Ampliar foto ${i + 1}"><img loading="lazy" src="${esc(g)}" alt="${esc(s.nome)}, foto ${i + 1}"></button>`).join("")}</div>
</div></section>
<dialog class="zoom" id="zoom"><form method="dialog"><button aria-label="Fechar">${svg("fechar")}</button></form><img alt=""></dialog>` : ""}

${temNota || dep.length ? `<section class="aval depo" id="avaliacoes"><div class="wrap">
  <div class="cab surge"><span class="rotulo">Avaliações</span><h2>Quem conhece, recomenda</h2></div>
  ${temNota ? `<div class="topo-aval surge"><span class="grande">${esc(s.nota_google)}</span><div>${estrelas(s.nota_google)}<p>Nota no Google${s.avaliacoes ? `, com mais de ${esc(s.avaliacoes)} avaliações de clientes` : ""}.</p></div><a class="btn-sec" href="${esc(googleLink)}" target="_blank" rel="noopener">Ver no Google ${svg("seta")}</a></div>` : ""}
  ${dep.length ? `<div class="grade">${dep.map((d) => `<article class="card surge"><p>${esc(d.texto)}</p>${d.nome ? `<b>${esc(d.nome)}</b>` : ""}</article>`).join("")}</div>` : ""}
</div></section>` : ""}

${faq.length ? `<section class="faq" id="duvidas"><div class="wrap">
  <div class="cab surge"><span class="rotulo">Dúvidas</span><h2>Perguntas frequentes</h2><p>Não achou o que procurava? Fale com a gente pelo WhatsApp.</p></div>
  <div>${faq.map((f, i) => `<details class="surge"${i === 0 ? " open" : ""}><summary>${esc(f.pergunta)}</summary><p>${esc(f.resposta)}</p></details>`).join("")}</div>
</div></section>` : ""}

<section class="contato" id="contato"><div class="wrap">
  <div class="caixa surge"><span class="rotulo">Contato</span><h2>Onde nos encontrar</h2>
    ${wa ? `<div class="linha-c"><span class="ic">${WHATS}</span><div><small>WhatsApp</small><a href="${linkWa}" target="_blank" rel="noopener">${esc(formatarTel(wa))}</a></div></div>` : ""}
    ${s.telefone && soDig(s.telefone) !== wa ? `<div class="linha-c"><span class="ic">${svg("telefone")}</span><div><small>Telefone</small><a href="tel:+${soDig(s.telefone)}">${esc(formatarTel(soDig(s.telefone)))}</a></div></div>` : ""}
    ${s.endereco ? `<div class="linha-c"><span class="ic">${svg("pino")}</span><div><small>Endereço</small><a href="${rota}" target="_blank" rel="noopener">${esc(s.endereco)}${s.cidade ? ` · ${esc(s.cidade)}` : ""}</a></div></div>` : s.cidade ? `<div class="linha-c"><span class="ic">${svg("pino")}</span><div><small>Cidade</small>${esc(s.cidade)}</div></div>` : ""}
    ${area.length ? `<div class="linha-c"><span class="ic">${svg("caminhao")}</span><div><small>Atendemos em</small><div class="areas">${area.map((a) => `<span>${esc(a)}</span>`).join("")}</div></div></div>` : ""}
    ${horarios.length ? `<div class="linha-c"><span class="ic">${svg("relogio")}</span><div><small>Horário de atendimento</small>${horarios.map(esc).join("<br>")}</div></div>` : ""}
    ${insta ? `<div class="linha-c"><span class="ic">${svg("insta")}</span><div><small>Instagram</small><a href="https://instagram.com/${esc(insta)}" target="_blank" rel="noopener">@${esc(insta)}</a></div></div>` : ""}
    ${s.email ? `<div class="linha-c"><span class="ic">${svg("email")}</span><div><small>E-mail</small><a href="mailto:${esc(s.email)}">${esc(s.email)}</a></div></div>` : ""}
  </div>
  ${mapa ? `<div class="mapa surge"><iframe loading="lazy" title="Mapa de ${esc(s.nome)}" src="${mapa}" referrerpolicy="no-referrer-when-downgrade"></iframe><a class="btn" href="${rota}" target="_blank" rel="noopener">${svg("pino")}<span>Como chegar</span></a></div>`
    : `<div class="caixa surge" style="display:flex;flex-direction:column;justify-content:center"><span class="rotulo">Atendimento</span><h2 style="font-size:1.9rem">Fale direto com a gente</h2><p style="color:var(--suave)">Tire suas dúvidas pelo WhatsApp, sem compromisso.</p><div class="acoes">${botaoWa(cta)}</div></div>`}
</div></section>

${wa ? `<section class="orc" id="orcamento"><div class="wrap">
  <div class="surge"><span class="rotulo">${/agend/i.test(cta) ? "Agendamento" : "Atendimento"}</span><h2>${esc(s.chamada_titulo || "Vamos conversar?")}</h2>
    <p>${esc(s.chamada_texto || "Preencha o formulário e sua mensagem chega pronta no nosso WhatsApp. É rápido e sem compromisso.")}</p>
    ${temNota ? `<span class="nota-linha">${estrelas(s.nota_google)}<span><b>${esc(s.nota_google)}</b> no Google</span></span>` : ""}
  </div>
  <form class="pedido surge" id="pedido" data-wa="${wa}">
    <b>${esc(cta)}</b>
    <label>Seu nome<input name="nome" autocomplete="name" required placeholder="Como podemos te chamar?"></label>
    ${servicos.length ? `<label>Interesse<select name="servico">${servicos.map((v) => `<option>${esc(v.nome)}</option>`).join("")}<option>Outro assunto</option></select></label>` : ""}
    <label>Mensagem<textarea name="msg" placeholder="Conte um pouco do que você precisa (opcional)"></textarea></label>
    <button class="btn" type="submit">${WHATS}<span>Enviar pelo WhatsApp</span></button>
    <small>Abre o WhatsApp com a mensagem pronta.</small>
  </form>
</div></section>` : ""}
</main>

<footer><div class="wrap">
  <div class="colunas">
    <div><a class="marca" href="#inicio">${marca}<span>${esc(s.nome)}</span></a><div>${esc(descricao)}</div>
      ${insta || wa ? `<div class="redes">${wa ? `<a href="${linkWa}" target="_blank" rel="noopener" aria-label="WhatsApp">${WHATS}</a>` : ""}${insta ? `<a href="https://instagram.com/${esc(insta)}" target="_blank" rel="noopener" aria-label="Instagram">${svg("insta")}</a>` : ""}</div>` : ""}</div>
    <div><h4>Navegue</h4><ul><li><a href="#sobre">Sobre</a></li>${servicos.length ? '<li><a href="#servicos">Serviços</a></li>' : ""}${faq.length ? '<li><a href="#duvidas">Dúvidas</a></li>' : ""}<li><a href="#contato">Contato</a></li></ul></div>
    <div><h4>Contato</h4><ul>${wa ? `<li><a href="${linkWa}" target="_blank" rel="noopener">${esc(formatarTel(wa))}</a></li>` : ""}${s.endereco ? `<li>${esc(s.endereco)}</li>` : ""}${s.cidade ? `<li>${esc(s.cidade)}</li>` : ""}${horarios.length ? `<li>${esc(horarios[0])}</li>` : ""}</ul></div>
  </div>
  <div class="final"><span>© ${new Date().getFullYear()} ${esc(s.nome)}. Todos os direitos reservados.</span>${s.cnpj ? `<span>CNPJ ${esc(s.cnpj)}</span>` : ""}</div>
</div></footer>

${wa ? `<a class="flutuante" href="${linkWa}" target="_blank" rel="noopener" aria-label="Chamar no WhatsApp">${WHATS}</a>` : ""}
${wa || tel || rota ? `<nav class="barra" aria-label="Atalhos">${tel ? `<a href="tel:+${tel}">${svg("telefone")}Ligar</a>` : ""}${rota ? `<a href="${rota}" target="_blank" rel="noopener">${svg("pino")}Como chegar</a>` : insta ? `<a href="https://instagram.com/${esc(insta)}" target="_blank" rel="noopener">${svg("insta")}Instagram</a>` : ""}${wa ? `<a class="wa" href="${linkWa}" target="_blank" rel="noopener">${WHATS}WhatsApp</a>` : ""}</nav>` : ""}
<script>
(() => {
  const topo = document.querySelector("header.topo");
  const rolou = () => topo.classList.toggle("rolou", scrollY > 8);
  addEventListener("scroll", rolou, { passive: true }); rolou();
  const bm = document.querySelector(".abrir-menu");
  bm.addEventListener("click", () => { const a = topo.classList.toggle("aberto"); bm.setAttribute("aria-expanded", a); });
  document.querySelectorAll("#menu a").forEach((a) => a.addEventListener("click", () => { topo.classList.remove("aberto"); bm.setAttribute("aria-expanded", false); }));
  const io = "IntersectionObserver" in window ? new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("vis"); io.unobserve(e.target); } }), { threshold: .12, rootMargin: "0px 0px -40px 0px" }) : null;
  document.querySelectorAll(".surge").forEach((el) => io ? io.observe(el) : el.classList.add("vis"));
  const z = document.getElementById("zoom");
  if (z && z.showModal) document.querySelectorAll("[data-foto]").forEach((b) => b.addEventListener("click", () => { z.querySelector("img").src = b.dataset.foto; z.showModal(); }));
  if (z) z.addEventListener("click", (e) => { if (e.target === z) z.close(); });
  const f = document.getElementById("pedido");
  if (f) f.addEventListener("submit", (e) => {
    e.preventDefault();
    const d = new FormData(f);
    const t = ["Olá! Vim pelo site.", d.get("nome") ? "Meu nome é " + d.get("nome") + "." : "", d.get("servico") ? "Tenho interesse em: " + d.get("servico") + "." : "", d.get("msg") || ""].filter(Boolean).join(" ");
    window.open("https://wa.me/" + f.dataset.wa + "?text=" + encodeURIComponent(t), "_blank", "noopener");
  });
})();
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
