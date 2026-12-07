// Confere na Cakto quem pagou. config.cakto = { client_id, client_secret }
// Chaves criadas no painel da Cakto (área de API). Docs: https://docs.cakto.com.br
const API = "https://api.cakto.com.br/public_api";
let token = null;
let venceEm = 0;

export const caktoConfigurada = (config) => Boolean(config.cakto?.client_id && config.cakto?.client_secret);

async function obterToken(config) {
  if (token && Date.now() < venceEm) return token;
  const r = await fetch(`${API}/token/`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: config.cakto.client_id, client_secret: config.cakto.client_secret }),
  });
  if (r.status === 401) throw new Error("a Cakto recusou as chaves de API (client_id/client_secret)");
  if (!r.ok) throw new Error(`Cakto respondeu ${r.status} ao pedir o token: ${(await r.text()).slice(0, 200)}`);
  const d = await r.json();
  token = d.access_token;
  venceEm = Date.now() + Math.max(60, (d.expires_in || 3600) - 120) * 1000;
  return token;
}

// Pedidos pagos mais recentes.
export async function pedidosPagos(config) {
  const url = `${API}/orders/?status=paid&limit=50&ordering=-paidAt`;
  let r = await fetch(url, { headers: { authorization: `Bearer ${await obterToken(config)}` } });
  if (r.status === 401) {
    token = null;
    r = await fetch(url, { headers: { authorization: `Bearer ${await obterToken(config)}` } });
  }
  if (r.status === 403) throw new Error("as chaves da Cakto não têm permissão de ler pedidos (ative o escopo de pedidos/orders)");
  if (!r.ok) throw new Error(`Cakto respondeu ${r.status} ao listar pedidos: ${(await r.text()).slice(0, 200)}`);
  const d = await r.json();
  const lista = Array.isArray(d) ? d : d.results ?? d.data ?? d.orders ?? [];
  return lista.filter((p) => !p.status || /paid|approved|aprovad|pago/i.test(String(p.status)));
}

// ---------- reconhecer o comprador ----------
function valores(o, out = [], prof = 0) {
  if (o == null || prof > 5) return out;
  if (typeof o === "string" || typeof o === "number") out.push(String(o));
  else if (Array.isArray(o)) o.forEach((v) => valores(v, out, prof + 1));
  else if (typeof o === "object") Object.values(o).forEach((v) => valores(v, out, prof + 1));
  return out;
}

// DDD + últimos 8 dígitos: casa números com ou sem 55 e com ou sem o 9 da frente.
function chaveTelefone(s) {
  let d = String(s ?? "").replace(/\D/g, "");
  if (d.length >= 12 && d.startsWith("55")) d = d.slice(2);
  if (d.length !== 10 && d.length !== 11) return null;
  return d.slice(0, 2) + d.slice(-8);
}

// Campos com cara de telefone (phone, cellphone, telefone, whatsapp...), em qualquer nível do pedido.
function camposTelefone(o, out = [], prof = 0) {
  if (!o || typeof o !== "object" || prof > 5) return out;
  for (const [k, v] of Object.entries(o)) {
    if (/phone|celular|telefone|fone|whats|mobile/i.test(k)) valores(v, out);
    else if (typeof v === "object") camposTelefone(v, out, prof + 1);
  }
  return out;
}

export function telefonesDoPedido(p) {
  return new Set(camposTelefone(p).map(chaveTelefone).filter(Boolean));
}

export const mesmoTelefone = (pedido, telefone) => {
  const k = chaveTelefone(telefone);
  return Boolean(k) && telefonesDoPedido(pedido).has(k);
};

function campo(o, re, prof = 0) {
  if (!o || typeof o !== "object" || prof > 4) return null;
  for (const [k, v] of Object.entries(o)) if (re.test(k) && typeof v === "string" && v) return v;
  for (const v of Object.values(o)) {
    const achado = campo(v, re, prof + 1);
    if (achado) return achado;
  }
  return null;
}

export function descrever(p) {
  const nome = campo(p.customer ?? p, /^(name|nome|full_?name)$/i) || "?";
  const email = campo(p, /e-?mail/i) || "?";
  const valor = p.amount ?? p.total ?? p.value ?? p.baseAmount ?? "";
  return `pedido ${p.id ?? p.refId ?? "?"} · ${nome} · ${email}${valor !== "" ? ` · R$ ${valor}` : ""}`;
}

export const idDoPedido = (p) => String(p.id ?? p.refId ?? JSON.stringify(p).slice(0, 80));

// Mensagem do cliente dizendo que pagou.
export const parecePagamento = (t) =>
  /\b(paguei|pago|pagamento\s+(feito|realizado|efetuado)|fiz\s+o\s+(pix|pagamento)|pix\s+(feito|enviado|realizado)|transferi|assinei|j[aá]\s+assinei|comprovante|t[aá]\s+pago|acabei\s+de\s+pagar)\b/i.test(t) ||
  /\[o cliente mandou (uma imagem|um documento)\]/.test(t);

// Valor pago no pedido, em reais (algumas APIs mandam em centavos).
export function valorDoPedido(p) {
  const v = Number(String(p.amount ?? p.total ?? p.value ?? p.baseAmount ?? "").replace(",", "."));
  if (!Number.isFinite(v) || v <= 0) return null;
  return v > 2000 ? v / 100 : v;
}
