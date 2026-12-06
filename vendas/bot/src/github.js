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
  if (r.status === 403) throw new Error("o token do GitHub não tem permissão de escrita no repositório (Contents: Read and write)");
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
