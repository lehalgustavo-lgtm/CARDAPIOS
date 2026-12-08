// Compra de domínio pela Hostinger (API oficial: https://developers.hostinger.com).
// config.hostinger = { token: "...", limite: 80 }   limite = preço máximo por domínio (1º ano), na moeda da conta
const API = "https://developers.hostinger.com";

export const PASSOS_HOSTINGER = `Como conectar a Hostinger (uns 2 minutos):
1. Entre em https://hpanel.hostinger.com/profile/api
2. Toque em "Gerar token" (ou "Novo token"), dê o nome "bot" e escolha validade de 1 ano
3. Copie a chave e mande aqui:  hostinger SUA-CHAVE
4. Confira se tem um cartão salvo como forma de pagamento padrão: https://hpanel.hostinger.com/billing/payment-methods
5. Para .com.br: em https://hpanel.hostinger.com/domains, os dados do dono (com CPF ou CNPJ) precisam estar cadastrados para .br`;

async function api(token, metodo, caminho, corpo) {
  const headers = { authorization: `Bearer ${token}`, accept: "application/json" };
  if (corpo !== undefined) headers["content-type"] = "application/json";
  const r = await fetch(`${API}${caminho}`, { method: metodo, headers, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  let j = null;
  try { j = await r.json(); } catch {}
  if (!r.ok) {
    const detalhes = j?.errors ? Object.values(j.errors).flat().join("; ") : "";
    const msg = [j?.message || j?.error, detalhes].filter(Boolean).join(": ") || `a Hostinger respondeu ${r.status}`;
    throw Object.assign(new Error(r.status === 401 ? "a Hostinger não aceitou a chave (copiada pela metade, apagada ou vencida)" : msg), { status: r.status });
  }
  return { status: r.status, dados: j?.data ?? j };
}

export async function testarChave(token) {
  try {
    const { dados } = await api(token, "GET", "/api/billing/v1/payment-methods");
    const lista = Array.isArray(dados) ? dados : [];
    const padrao = lista.find((p) => p.is_default) || null;
    return { ok: true, temCartao: Boolean(padrao), cartao: padrao ? `${padrao.name || padrao.identifier || "cartão"}` : null };
  } catch (e) {
    return { ok: false, motivo: e.message };
  }
}

// barbeariagobato.com.br -> { nome: "barbeariagobato", tld: "com.br" }
export function partes(dominio) {
  const i = dominio.indexOf(".");
  return { nome: dominio.slice(0, i), tld: dominio.slice(i + 1) };
}

// Confere se está livre e quanto custa o 1º ano. Devolve { livre, premium, restricao, item, preco, renovacao, moeda }
export async function consultar(config, dominio) {
  const token = config.hostinger.token;
  const { nome, tld } = partes(dominio);
  const { dados: disp } = await api(token, "POST", "/api/domains/v1/availability", { domain: nome, tlds: [tld], with_alternatives: false });
  const achado = (Array.isArray(disp) ? disp : []).find((d) => (d.domain || "").toLowerCase() === dominio) || (Array.isArray(disp) ? disp[0] : null);
  if (!achado?.is_available) return { livre: false, restricao: achado?.restriction || null };

  const { dados: cat } = await api(token, "GET", `/api/billing/v1/catalog?category=DOMAIN&name=${encodeURIComponent(`.${tld.toUpperCase()}*`)}`);
  const alvo = `.${tld.toUpperCase()}`;
  const itens = (Array.isArray(cat) ? cat : []).filter((it) => {
    const n = String(it.name || "").toUpperCase().trim();
    return n === alvo || (n.startsWith(alvo) && !/^[.A-Z0-9-]/.test(n.slice(alvo.length)));
  });
  let melhor = null;
  for (const it of itens) for (const p of it.prices || []) {
    if (Number(p.period) !== 1 || !/year/i.test(p.period_unit || "")) continue;
    const preco = (p.first_period_price ?? p.price) / 100;
    if (!melhor || preco < melhor.preco) melhor = { item: p.id, preco, renovacao: p.price / 100, moeda: p.currency || "" };
  }
  if (!melhor) throw new Error(`não achei o preço de 1 ano para .${tld} na Hostinger (talvez ela não venda .${tld} pela API)`);
  return { livre: true, premium: Boolean(achado.is_premium), restricao: achado.restriction || null, ...melhor };
}

export function limiteDe(config, moeda) {
  if (Number(config.hostinger?.limite) > 0) return Number(config.hostinger.limite);
  return /BRL/i.test(moeda) ? 80 : 15;
}

// Compra 1 ano. Devolve { registrado: true } ou { pagamentoPendente: true } (202: a Hostinger ainda está cobrando)
export async function comprar(config, dominio, item) {
  const { status, dados } = await api(config.hostinger.token, "POST", "/api/domains/v1/portfolio", { domain: dominio, item_id: item });
  return status === 202 ? { pagamentoPendente: true, pedido: dados?.id } : { registrado: true, pedido: dados?.id };
}

// Situação do domínio na conta: "registrado", "esperando" (verificação/processando) ou "nao_achei"
export async function situacao(config, dominio) {
  try {
    const { dados } = await api(config.hostinger.token, "GET", `/api/domains/v1/portfolio/${encodeURIComponent(dominio)}`);
    return { estado: "registrado", status: dados?.status, vence: dados?.expires_at };
  } catch (e) {
    if (e.status !== 404 && e.status !== 422) throw e;
  }
  const { dados: lista } = await api(config.hostinger.token, "GET", "/api/domains/v1/portfolio");
  const d = (Array.isArray(lista) ? lista : []).find((x) => (x.domain || "").toLowerCase() === dominio);
  if (!d) return { estado: "nao_achei" };
  return { estado: "esperando", status: d.status, verificacao: d.verification || null };
}

export async function trocarNameservers(config, dominio, ns) {
  const [ns1, ns2, ns3, ns4] = ns;
  const corpo = { ns1, ns2 };
  if (ns3) corpo.ns3 = ns3;
  if (ns4) corpo.ns4 = ns4;
  await api(config.hostinger.token, "PUT", `/api/domains/v1/portfolio/${encodeURIComponent(dominio)}/nameservers`, corpo);
}

// Assinaturas (cada domínio comprado vira uma). Usado para desligar a renovação automática.
export async function assinaturas(config) {
  const { dados } = await api(config.hostinger.token, "GET", "/api/billing/v1/subscriptions");
  return Array.isArray(dados) ? dados : [];
}

// Acha a assinatura do domínio: pelo nome, ou a que apareceu depois da compra (não estava na lista de antes)
export function assinaturaDo(lista, dominio, idsAntes = []) {
  const dom = dominio.toLowerCase();
  return lista.find((s) => String(s.name || "").toLowerCase().includes(dom))
    || lista.filter((s) => !idsAntes.includes(String(s.id)) && /domain|dom[ií]nio/i.test(String(s.name || ""))).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0]
    || null;
}

export async function desligarRenovacao(config, id) {
  await api(config.hostinger.token, "DELETE", `/api/billing/v1/subscriptions/${encodeURIComponent(id)}/auto-renewal/disable`);
}
