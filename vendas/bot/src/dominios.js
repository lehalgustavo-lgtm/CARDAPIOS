// Domínio próprio para o site do cliente (ex.: barbeariagobato.com.br), sozinho, pela Cloudflare (grátis):
//  1. o bot cria a "zona" do domínio na Cloudflare e diz quais 2 servidores DNS colocar no registro.br;
//  2. publica (ou atualiza) um pequeno programa na Cloudflare (Worker "sites-clientes") que, para cada
//     domínio, mostra o site do cliente direto do GitHub Pages (as alterações aparecem sozinhas);
//  3. quando a Cloudflare confirma o domínio, liga o domínio e o www ao programa (com https grátis).
// config.cloudflare = { token: "..." }   (a conta é descoberta sozinha)
const API = "https://api.cloudflare.com/client/v4";
export const NOME_WORKER = "sites-clientes";

export const PASSOS_CF = `Como conectar a Cloudflare (grátis, uns 3 minutos):
1. Crie a conta: https://dash.cloudflare.com/sign-up
2. Abra: https://dash.cloudflare.com/profile/api-tokens e toque em "Criar token"
3. Escolha o modelo "Editar Cloudflare Workers" e toque em "Usar modelo"
4. Em "Permissões", adicione mais duas linhas: Zona > Zona > Editar  e  Zona > DNS > Editar
5. Em "Recursos da conta", escolha a sua conta. Em "Recursos da zona", escolha "Todas as zonas da conta"
6. Toque em "Continuar para resumo" e depois em "Criar token". Copie a chave
7. Mande aqui:  cloudflare SUA-CHAVE`;

async function cf(token, metodo, caminho, corpo, tipo = "json") {
  const headers = { authorization: `Bearer ${token}` };
  let body;
  if (tipo === "json" && corpo !== undefined) { headers["content-type"] = "application/json"; body = JSON.stringify(corpo); }
  else if (tipo === "form") body = corpo;
  const r = await fetch(`${API}${caminho}`, { method: metodo, headers, body });
  let j = null;
  try { j = await r.json(); } catch {}
  if (!r.ok || j?.success === false) {
    const erro = j?.errors?.[0];
    const msg = erro ? `${erro.message}${erro.code ? ` (código ${erro.code})` : ""}` : `a Cloudflare respondeu ${r.status}`;
    if (r.status === 401 || r.status === 403 || /authentication|unauthori[sz]ed|permission/i.test(msg))
      throw Object.assign(new Error(`a chave da Cloudflare não tem permissão para isso (${msg}). Confira os passos 3 a 5`), { semPermissao: true });
    throw Object.assign(new Error(msg), { status: r.status, codigo: erro?.code });
  }
  return j?.result;
}

// "https://www.BarbeariaGobato.com.br/" -> "barbeariagobato.com.br"
export function limparDominio(t) {
  const d = String(t || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/^www\./, "").replace(/\.$/, "");
  return /^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(d) ? d : null;
}

export async function testarChave(token) {
  try {
    const v = await cf(token, "GET", "/user/tokens/verify");
    if (v?.status && v.status !== "active") return { ok: false, motivo: `a chave está "${v.status}" (precisa estar ativa)` };
    const contas = await cf(token, "GET", "/accounts");
    if (!contas?.length) return { ok: false, motivo: 'a chave não enxerga nenhuma conta. No passo 5, em "Recursos da conta", escolha a sua conta' };
    return { ok: true, conta: contas[0].id, nomeConta: contas[0].name };
  } catch (e) {
    return { ok: false, motivo: e.semPermissao ? "a Cloudflare não aceitou essa chave (copiada pela metade, apagada ou sem as permissões dos passos 3 a 5)" : e.message };
  }
}

async function contaDe(config) {
  if (config.cloudflare?.conta_id) return config.cloudflare.conta_id;
  const contas = await cf(config.cloudflare.token, "GET", "/accounts");
  if (!contas?.length) throw new Error("a chave da Cloudflare não enxerga nenhuma conta");
  config.cloudflare.conta_id = contas[0].id;
  return contas[0].id;
}

// Acha a zona do domínio na Cloudflare ou cria. Devolve { id, status, ns }.
export async function prepararZona(config, dominio) {
  const token = config.cloudflare.token;
  const achadas = await cf(token, "GET", `/zones?name=${encodeURIComponent(dominio)}`);
  let z = achadas?.[0];
  if (!z) {
    try {
      z = await cf(token, "POST", "/zones", { name: dominio, account: { id: await contaDe(config) }, type: "full" });
    } catch (e) {
      if (/already exists|1061|1097/i.test(e.message)) throw new Error("esse domínio já está em outra conta da Cloudflare. Peça para tirarem de lá (ou use a mesma conta)");
      if (/not a registered domain|invalid domain|1049|1099/i.test(e.message)) throw new Error("a Cloudflare diz que esse domínio ainda não está registrado. Registre no registro.br primeiro e mande de novo");
      throw e;
    }
  }
  return { id: z.id, status: z.status, ns: z.name_servers || [] };
}

export async function statusZona(config, id) {
  const z = await cf(config.cloudflare.token, "GET", `/zones/${id}`);
  return { status: z.status, ns: z.name_servers || [] };
}

// Pede para a Cloudflare conferir o DNS agora (em vez de esperar a checagem dela). Erro aqui não importa.
export async function pedirChecagem(config, id) {
  try { await cf(config.cloudflare.token, "PUT", `/zones/${id}/activation_check`); } catch {}
}

// O programa que mostra o site de cada domínio, direto do GitHub Pages.
export function codigoWorker(mapa, origem) {
  return `// Gerado pelo bot de vendas. Cada domínio mostra o site do cliente, direto do GitHub Pages.
const MAPA = ${JSON.stringify(mapa)};
const ORIGEM = ${JSON.stringify(origem.replace(/\/$/, ""))};
export default {
  async fetch(req) {
    const url = new URL(req.url);
    const host = url.hostname.toLowerCase();
    if (host.startsWith("www.") && MAPA[host.slice(4)]) return Response.redirect("https://" + host.slice(4) + url.pathname + url.search, 301);
    const slug = MAPA[host];
    if (!slug) return new Response("Site não encontrado", { status: 404 });
    const base = new URL(ORIGEM);
    const prefixo = base.pathname.replace(/\\/$/, "");
    const caminho = prefixo && url.pathname.startsWith(prefixo + "/") ? url.pathname : prefixo + "/s/" + slug + url.pathname;
    const r = await fetch(base.origin + caminho + url.search, { redirect: "manual", headers: { accept: req.headers.get("accept") || "*/*" } });
    const h = new Headers(r.headers);
    const loc = h.get("location");
    if (loc) h.set("location", loc.split(ORIGEM + "/s/" + slug).join("https://" + host).split(prefixo + "/s/" + slug).join(""));
    if ((h.get("content-type") || "").includes("text/html")) {
      const t = (await r.text()).split(ORIGEM + "/s/" + slug + "/").join("https://" + host + "/");
      h.delete("content-length");
      return new Response(t, { status: r.status, headers: h });
    }
    return new Response(r.body, { status: r.status, headers: h });
  },
};
`;
}

export async function publicarWorker(config, mapa) {
  const conta = await contaDe(config);
  const fd = new FormData();
  fd.append("metadata", new Blob([JSON.stringify({ main_module: "worker.js", compatibility_date: "2024-09-23" })], { type: "application/json" }));
  fd.append("worker.js", new Blob([codigoWorker(mapa, config.github?.site || "https://lehalgustavo-lgtm.github.io/CARDAPIOS")], { type: "application/javascript+module" }), "worker.js");
  await cf(config.cloudflare.token, "PUT", `/accounts/${conta}/workers/scripts/${NOME_WORKER}`, fd, "form");
}

// Liga um endereço (domínio ou www.domínio) ao programa. A Cloudflare cria o DNS e o https sozinha.
export async function ligarEndereco(config, zonaId, hostname) {
  const conta = await contaDe(config);
  await cf(config.cloudflare.token, "PUT", `/accounts/${conta}/workers/domains`, { environment: "production", hostname, service: NOME_WORKER, zone_id: zonaId });
}

// mapa domínio -> slug (com o www) a partir do estado
export function mapaDe(dominios) {
  const m = {};
  for (const [d, x] of Object.entries(dominios || {})) if (x.slug) { m[d] = x.slug; m[`www.${d}`] = x.slug; }
  return m;
}
