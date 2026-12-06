// Monta o cardápio a partir do que o restaurante manda no WhatsApp:
// fotos ou PDF do cardápio, link (iFood, Instagram, site), fotos dos pratos, logo e fachada.
// Quem lê as imagens é o Claude da sua assinatura (Claude Code com a ferramenta de leitura).
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { rodarClaude } from "./agente.js";
import { norm } from "./cardapio.js";

const Variacao = z.object({ nome: z.string(), preco: z.number() });
const Item = z.object({
  nome: z.string(),
  descricao: z.string().optional(),
  preco: z.number().optional().describe("Preço em reais (número). Ex.: 39.9"),
  variacoes: z.array(Variacao).optional().describe("Tamanhos com preço, se o item tiver."),
});
const Leitura = z.object({
  categorias: z.array(z.object({ nome: z.string(), itens: z.array(Item) })).describe("Cardápio completo lido. Vazio se nenhum arquivo for cardápio."),
  fotos: z
    .array(
      z.object({
        arquivo: z.string().describe("Nome do arquivo, exatamente como foi listado."),
        tipo: z.enum(["prato", "logo", "capa", "cardapio", "outro"]),
        item: z.string().optional().describe("Se tipo=prato: nome do item do cardápio que aparece na foto."),
      }),
    )
    .describe("Uma entrada para CADA imagem recebida."),
  info: z
    .object({
      endereco: z.string().optional(),
      instagram: z.string().optional(),
      descricao: z.string().optional().describe("Frase curta e verdadeira sobre a casa, se aparecer no material."),
      cor: z.string().optional().describe("Cor principal da marca em hexadecimal (#rrggbb), tirada do logo."),
    })
    .optional(),
  sem_preco: z.array(z.string()).describe("Itens que aparecem no cardápio mas com preço ilegível ou ausente."),
});

const Dossie = z.object({
  nota: z.string().optional().describe("Nota no Google Maps, ex.: 4,6"),
  avaliacoes: z.string().optional().describe("Quantidade de avaliações no Google"),
  elogios: z.array(z.string()).optional().describe("Até 3 coisas que os clientes elogiam (das avaliações)."),
  reclamacoes: z.array(z.string()).optional().describe("Até 3 reclamações que se repetem nas avaliações (demora, atendimento, pedido errado, cardápio desatualizado...)."),
  movimento: z.string().optional().describe("Quando enche (dias/horários de pico), se aparecer."),
  observacoes: z.string().optional().describe("Algo útil para a venda: tem delivery próprio, usa iFood, ambiente família, música ao vivo..."),
});
const LeituraPesquisa = Leitura.extend({ dossie: Dossie.optional().describe("O que a pesquisa revelou sobre a casa, para personalizar a venda.") });

const EXT = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };

// Baixa a mídia de uma mensagem do WhatsApp. Devolve o caminho salvo ou null.
export async function salvarMidia(baileys, sock, m, pasta) {
  const msg = m.message ?? {};
  const doc = msg.documentMessage || msg.documentWithCaptionMessage?.message?.documentMessage;
  const tipoMime = msg.imageMessage?.mimetype || doc?.mimetype || "";
  const ext = EXT[tipoMime.split(";")[0]];
  if (!ext) return null;
  const buffer = await baileys.downloadMediaMessage(m, "buffer", {}, { reuploadRequest: sock.updateMediaMessage });
  fs.mkdirSync(pasta, { recursive: true });
  const arq = path.join(pasta, `${Date.now()}-${String(m.key.id).slice(-6)}.${ext}`);
  fs.writeFileSync(arq, buffer);
  return arq;
}

export const legendaDa = (m) => {
  const msg = m.message ?? {};
  return msg.imageMessage?.caption || msg.documentMessage?.caption || msg.documentWithCaptionMessage?.message?.documentMessage?.caption || "";
};

export const temMidia = (m) => {
  const msg = m.message ?? {};
  return Boolean(msg.imageMessage || msg.documentMessage || msg.documentWithCaptionMessage);
};

// Lê o material com o Claude. material: [{ arquivo, legenda }] e links: [url]
export async function lerMaterial(config, { nome, material, links, cardapioAtual }) {
  const pasta = material.length ? path.dirname(material[0].arquivo) : process.cwd();
  const lista = material.map((x) => `- ${path.basename(x.arquivo)}${x.legenda ? ` (legenda do cliente: "${x.legenda}")` : ""}`).join("\n");
  const itensAtuais = (cardapioAtual?.categorias || []).flatMap((c) => c.itens.map((i) => i.nome));
  const pedido = `Restaurante: ${nome}

Arquivos que o restaurante mandou pelo WhatsApp (estão na pasta ${pasta}; abra cada um com a ferramenta Read):
${lista || "(nenhum arquivo)"}
${links.length ? `\nLinks que o restaurante mandou com o cardápio (abra com WebFetch):\n${links.map((l) => `- ${l}`).join("\n")}\n` : ""}
${itensAtuais.length ? `\nItens que já estão no cardápio de hoje: ${itensAtuais.slice(0, 150).join("; ")}\n` : ""}
Tarefas:
1. Para CADA imagem, diga o tipo: "cardapio" (página do cardápio), "prato" (foto de comida ou bebida; diga qual item do cardápio é, usando a legenda se houver), "logo", "capa" (fachada, salão, ambiente) ou "outro".
2. Se houver cardápio (imagem, PDF ou link), transcreva TODAS as categorias e itens com nome, descrição curta (se tiver) e preço em número. Itens com tamanhos viram "variacoes". Copie fielmente, sem inventar nada. Item sem preço legível vai em "sem_preco" e fica fora das categorias.
3. Em "info", só o que aparecer no material (endereço, Instagram, frase da casa) e a cor principal do logo.`;
  const args = [
    "-p",
    "--output-format", "json",
    "--json-schema", JSON.stringify((({ $schema, ...r }) => r)(z.toJSONSchema(Leitura))),
    "--system-prompt", "Você transcreve cardápios de restaurantes com precisão total: cada nome e preço exatamente como está. Nunca inventa.",
    "--model", config.ia?.modelo_material || "sonnet",
    "--tools", "Read,WebFetch",
    "--allowedTools", "Read,WebFetch",
    "--add-dir", pasta,
    "--no-session-persistence",
    "--setting-sources", "",
    "--strict-mcp-config",
  ];
  const { saida } = await rodarClaude(args, pedido, 15 * 60_000);
  let j;
  try {
    j = JSON.parse(saida);
  } catch {
    throw new Error("a leitura do cardápio não devolveu uma resposta válida");
  }
  if (j.is_error) throw new Error(`a leitura do cardápio falhou: ${String(j.result || j.subtype).slice(0, 200)}`);
  const ok = Leitura.safeParse(j.structured_output);
  if (!ok.success) throw new Error("a leitura do cardápio voltou fora do formato");
  return ok.data;
}

// Procura na web o cardápio de um restaurante (iFood, site, Instagram, Google...) para montar a demonstração.
export async function pesquisarCardapio(config, lead) {
  const cidade = String(lead.cidade || "").trim();
  const pedido = `Restaurante: ${lead.nome}
Cidade: ${cidade}
Tipo: ${lead.nicho || "restaurante"}
${lead.site ? `Site: ${lead.site}\n` : ""}${lead.instagram ? `Instagram: ${lead.instagram}\n` : ""}Telefone: ${lead.telefone}

Ache o cardápio ATUAL deste restaurante na web e transcreva. Procure, nesta ordem: iFood, site próprio,
Goomer/Anota Aí/AiqFome/cardápio online, Google (fotos do cardápio, perfil da empresa), Instagram, TripAdvisor.
Confira que é o MESMO restaurante (nome e cidade; telefone ou endereço, se aparecerem).
Regras:
- Copie nomes e preços exatamente como estão. Nunca invente prato, descrição ou preço.
- Item sem preço vai em "sem_preco" e fica fora das categorias.
- Se não achar o cardápio deste restaurante com segurança, devolva "categorias" vazio.
- "fotos" sempre vazio.
- Em "info": endereço e Instagram, se achar, e uma frase curta e verdadeira sobre a casa (só se aparecer em fonte confiável).
- Em "dossie": leia as avaliações do Google/TripAdvisor/iFood e anote nota, elogios e reclamações que se repetem, quando a casa enche e o que mais ajudar a vender um cardápio digital com pedido pela mesa. Só o que leu; mesmo que não ache o cardápio, preencha o dossiê.`;
  const args = [
    "-p",
    "--output-format", "json",
    "--json-schema", JSON.stringify((({ $schema, ...r }) => r)(z.toJSONSchema(LeituraPesquisa))),
    "--system-prompt", "Você pesquisa cardápios de restaurantes brasileiros na web e transcreve com precisão total. Nunca inventa nada.",
    "--model", config.busca?.modelo || "sonnet",
    "--tools", "WebSearch,WebFetch",
    "--allowedTools", "WebSearch,WebFetch",
    "--no-session-persistence",
    "--setting-sources", "",
    "--strict-mcp-config",
  ];
  const { saida } = await rodarClaude(args, pedido, 10 * 60_000);
  let j;
  try {
    j = JSON.parse(saida);
  } catch {
    throw new Error("a pesquisa do cardápio não devolveu uma resposta válida");
  }
  if (j.is_error) throw new Error(`a pesquisa do cardápio falhou: ${String(j.result || j.subtype).slice(0, 200)}`);
  const ok = LeituraPesquisa.safeParse(j.structured_output);
  if (!ok.success) throw new Error("a pesquisa do cardápio voltou fora do formato");
  return { ...ok.data, fotos: [] };
}

const ESTILO = { pizzaria: "classico", restaurante: "classico", cafeteria: "moderno", hamburgueria: "moderno", "açaí e sorveteria": "moderno", "restaurante japonês": "moderno" };

// Cardápio inicial de um cliente que ainda não tem nenhum (veio da busca automática).
export function cardapioNovo(slug, lead) {
  return {
    slug,
    nome: lead.nome,
    descricao: "",
    cidade: String(lead.cidade || "").split(/[\/(]/)[0].trim(),
    cor: "#1f6f50",
    estilo: ESTILO[lead.nicho] || "boteco",
    pedido: { modos: ["mesa"] },
    demo: true,
    categorias: [],
  };
}

// Junta a leitura no cardápio. Devolve { novo, fotos: [{caminho, base64}], resumo, avisos }
export function juntar(cardapio, leitura, material, slug) {
  const r = structuredClone(cardapio);
  const resumo = [];
  const avisos = [];
  const fotosAntigas = new Map();
  for (const c of r.categorias || []) for (const i of c.itens || []) if (i.foto) fotosAntigas.set(norm(i.nome), i.foto);

  const cats = leitura.categorias
    .map((c) => ({
      nome: c.nome.trim(),
      itens: c.itens
        .filter((i) => i.nome?.trim() && (typeof i.preco === "number" && i.preco > 0 || i.variacoes?.some((v) => v.preco > 0)))
        .map((i) => {
          const it = { nome: i.nome.trim() };
          if (i.descricao?.trim()) it.descricao = i.descricao.trim();
          if (i.variacoes?.length) it.variacoes = i.variacoes.filter((v) => v.nome && v.preco > 0);
          else it.preco = Math.round(i.preco * 100) / 100;
          const foto = fotosAntigas.get(norm(it.nome));
          if (foto) it.foto = foto;
          return it;
        }),
    }))
    .filter((c) => c.nome && c.itens.length);
  if (cats.length) {
    r.categorias = cats;
    resumo.push(`${cats.length} categorias e ${cats.reduce((s, c) => s + c.itens.length, 0)} itens`);
  }
  if (leitura.sem_preco?.length) avisos.push(`sem preço legível: ${leitura.sem_preco.slice(0, 8).join(", ")}`);

  const fotos = [];
  const porNome = new Map(material.map((x) => [path.basename(x.arquivo), x]));
  const todos = (r.categorias || []).flatMap((c) => c.itens);
  let pratos = 0;
  for (const f of leitura.fotos || []) {
    const mat = porNome.get(f.arquivo);
    if (!mat || /\.pdf$/i.test(f.arquivo)) continue;
    const destino = `fotos/${f.arquivo}`;
    const anexar = () => fotos.push({ caminho: `restaurantes/fotos/${slug}/${f.arquivo}`, base64: fs.readFileSync(mat.arquivo).toString("base64") });
    if (f.tipo === "logo") { r.logo = destino; anexar(); resumo.push("logo"); }
    else if (f.tipo === "capa") { r.capa = destino; anexar(); resumo.push("foto de capa"); }
    else if (f.tipo === "prato" && f.item) {
      const alvo = norm(f.item);
      const it = todos.find((i) => norm(i.nome) === alvo) || todos.find((i) => norm(i.nome).includes(alvo) || alvo.includes(norm(i.nome)));
      if (it) { it.foto = destino; anexar(); pratos++; }
      else avisos.push(`não achei no cardápio o prato da foto "${f.item}"`);
    }
  }
  if (pratos) resumo.push(`${pratos} foto(s) de prato`);

  const info = leitura.info || {};
  if (info.endereco && !r.endereco) r.endereco = info.endereco;
  if (info.instagram && !r.instagram) r.instagram = info.instagram.replace(/^@/, "");
  if (info.descricao && !r.descricao) r.descricao = info.descricao;
  if (info.cor && /^#[0-9a-f]{6}$/i.test(info.cor) && (r.cor === "#1f6f50" || !r.cor)) r.cor = info.cor;
  return { novo: r, fotos, resumo, avisos };
}
