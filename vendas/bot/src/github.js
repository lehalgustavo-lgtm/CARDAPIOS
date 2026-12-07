// Lê e grava os cardápios no repositório do GitHub (o site se publica sozinho a cada mudança).
// config.github = { repo: "usuario/CARDAPIOS", token: "github_pat_...", site: "https://usuario.github.io/CARDAPIOS" }

const API = "https://api.github.com";
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

function cabecalhos(config) {
  const token = config.github?.token;
  if (!token) throw new Error("falta o token do GitHub no config.json (rode o instalador de novo)");
  return {
    authorization: `Bearer ${token}`,
    accept: "application/vnd.github+json",
    "x-github-api-version": "2022-11-28",
    "user-agent": "mesa-digital-bot",
  };
}

async function chamar(config, metodo, caminho, corpo) {
  const r = await fetch(`${API}${caminho}`, {
    method: metodo,
    headers: { ...cabecalhos(config), ...(corpo ? { "content-type": "application/json" } : {}) },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  if (r.status === 401) throw new Error("o GitHub recusou o token (vencido ou errado). Crie outro e rode o instalador de novo");
  if (r.status === 403) {
    const msg = (await r.text().catch(() => "")).slice(0, 300);
    if (/rate limit/i.test(msg)) throw new Error("o GitHub pediu para esperar um pouco (limite de uso); tento de novo daqui a pouco");
    throw new Error("o token do GitHub não tem permissão de escrita no repositório (Contents: Read and write)");
  }
  if (r.status === 404) throw new Error(`não achei ${caminho.split("/contents/")[1] || caminho} no GitHub`);
  if (r.status === 409) throw new Error("o arquivo mudou no GitHub enquanto eu editava; tente de novo");
  if (!r.ok) throw new Error(`GitHub respondeu ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r.json();
}

export async function lerCardapio(config, slug) {
  const caminho = `/repos/${config.github.repo}/contents/restaurantes/${encodeURIComponent(slug)}.json`;
  const d = await chamar(config, "GET", caminho);
  return { json: JSON.parse(Buffer.from(d.content, "base64").toString("utf8")), sha: d.sha };
}

export async function gravarCardapio(config, slug, json, sha, mensagem) {
  const caminho = `/repos/${config.github.repo}/contents/restaurantes/${encodeURIComponent(slug)}.json`;
  const d = await chamar(config, "PUT", caminho, {
    message: mensagem.slice(0, 200),
    content: Buffer.from(JSON.stringify(json, null, 2) + "\n", "utf8").toString("base64"),
    sha,
  });
  return d.commit.sha;
}

// Espera o GitHub Actions publicar o site. true = no ar; false = falhou; null = não deu para saber.
export async function esperarPublicacao(config, commitSha, { limiteMs = 8 * 60_000, intervaloMs = 15_000 } = {}) {
  const fim = Date.now() + limiteMs;
  while (Date.now() < fim) {
    await dormir(intervaloMs);
    let runs;
    try {
      runs = (await chamar(config, "GET", `/repos/${config.github.repo}/actions/runs?head_sha=${commitSha}&per_page=5`)).workflow_runs;
    } catch {
      return null; // token sem permissão de ler Actions: não dá para confirmar
    }
    if (runs?.length && runs.every((r) => r.status === "completed")) {
      return runs.every((r) => r.conclusion === "success");
    }
  }
  return null;
}

export const urlDoCardapio = (config, slug) => `${String(config.github?.site || "").replace(/\/$/, "")}/${slug}/`;

// Grava vários arquivos num commit só (cardápio + fotos): o site publica uma vez.
// arquivos: [{ caminho: "restaurantes/x.json", texto }] ou [{ caminho: "restaurantes/fotos/x/1.jpg", base64 }]
export async function gravarVarios(config, arquivos, mensagem) {
  const repo = config.github.repo;
  const ramo = config.github.branch || "main";
  const ref = await chamar(config, "GET", `/repos/${repo}/git/ref/heads/${ramo}`);
  const pai = ref.object.sha;
  const commitPai = await chamar(config, "GET", `/repos/${repo}/git/commits/${pai}`);
  const arvore = [];
  for (const a of arquivos) {
    const blob = await chamar(config, "POST", `/repos/${repo}/git/blobs`, {
      content: a.base64 ?? Buffer.from(a.texto, "utf8").toString("base64"),
      encoding: "base64",
    });
    arvore.push({ path: a.caminho, mode: "100644", type: "blob", sha: blob.sha });
  }
  const tree = await chamar(config, "POST", `/repos/${repo}/git/trees`, { base_tree: commitPai.tree.sha, tree: arvore });
  const commit = await chamar(config, "POST", `/repos/${repo}/git/commits`, { message: mensagem.slice(0, 200), tree: tree.sha, parents: [pai] });
  await chamar(config, "PATCH", `/repos/${repo}/git/refs/heads/${ramo}`, { sha: commit.sha });
  return commit.sha;
}

// Cardápio que talvez ainda não exista (cliente novo, vindo da busca automática).
export async function lerCardapioSeExistir(config, slug) {
  try {
    return await lerCardapio(config, slug);
  } catch (e) {
    if (/não achei/.test(e.message)) return null;
    throw e;
  }
}

// Endereço livre para um cliente novo: nome-da-casa-cidade, sem acento.
export async function slugLivre(config, nome, cidade) {
  const base = `${nome} ${String(cidade || "").split(/[\/(]/)[0]}`
    .normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50) || "restaurante";
  for (let i = 0; i < 20; i++) {
    const slug = i ? `${base}-${i + 1}` : base;
    if (!(await lerCardapioSeExistir(config, slug))) return slug;
  }
  return `${base}-${Date.now().toString(36)}`;
}

// ---------- sites (sites/<slug>.json) ----------
export async function lerSiteSeExistir(config, slug) {
  try {
    const d = await chamar(config, "GET", `/repos/${config.github.repo}/contents/sites/${encodeURIComponent(slug)}.json`);
    return { json: JSON.parse(Buffer.from(d.content, "base64").toString("utf8")), sha: d.sha };
  } catch (e) {
    if (/não achei/.test(e.message)) return null;
    throw e;
  }
}

export async function slugLivreSite(config, nome, cidade, reservados = new Set()) {
  const base = `${nome} ${String(cidade || "").split(/[\/(]/)[0]}`
    .normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50) || "empresa";
  for (let i = 0; i < 20; i++) {
    const slug = i ? `${base}-${i + 1}` : base;
    if (!reservados.has(slug) && !(await lerSiteSeExistir(config, slug))) return slug;
  }
  return `${base}-${Date.now().toString(36)}`;
}

// Confere se uma chave do GitHub consegue GRAVAR no repositório (cria um blob solto, que não muda nada no site).
export async function testarToken(repo, token) {
  const h = { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", "user-agent": "mesa-digital-bot" };
  try {
    const r = await fetch(`${API}/repos/${repo}`, { headers: h });
    if (r.status === 401) return { ok: false, motivo: "o GitHub não reconheceu essa chave (copiada pela metade, apagada ou vencida)" };
    if (r.status === 404 || r.status === 403) return { ok: false, motivo: `essa chave não tem acesso ao repositório ${repo.split("/")[1]} (no passo "Repository access", escolha Only select repositories > ${repo.split("/")[1]})` };
    if (!r.ok) return { ok: false, motivo: `o GitHub respondeu ${r.status}` };
    const w = await fetch(`${API}/repos/${repo}/git/blobs`, { method: "POST", headers: { ...h, "content-type": "application/json" }, body: JSON.stringify({ content: "teste de permissao do bot", encoding: "utf-8" }) });
    if (w.status === 201) return { ok: true };
    if (w.status === 403 || w.status === 404) return { ok: false, motivo: 'a chave só consegue LER. Em "Permissions", coloque Contents: Read and write' };
    return { ok: false, motivo: `o GitHub respondeu ${w.status} ao testar a gravação` };
  } catch (e) {
    return { ok: false, motivo: `não consegui falar com o GitHub (${e.message})` };
  }
}
