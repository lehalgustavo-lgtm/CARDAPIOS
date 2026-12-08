// O bot aprende a vender melhor com o tempo:
//  1. Lições: quando uma conversa termina (venda ou perda), o Claude lê a conversa e anota o que
//     funcionou e o que evitar. As lições entram nas próximas conversas.
//  2. Estudo: uma vez por dia, o Claude pesquisa na internet um tema de vendas para restaurantes
//     (objeções, como o dono pensa, argumentos) e guarda as ideias.
//  3. Aberturas: mede quais estruturas de primeira mensagem geram mais respostas e usa mais as melhores
//     (sem parar de testar as outras).
import fs from "node:fs";
import { z } from "zod";
import * as E from "./estado.js";
import { rodarClaude } from "./agente.js";

const ARQ = () => E.caminho("data", "aprendizados.json");
const ler = () => {
  try {
    return { licoes: [], principios: [], estudos: [], temas_estudados: {}, ...JSON.parse(fs.readFileSync(ARQ(), "utf8")) };
  } catch {
    return { licoes: [], principios: [], estudos: [], temas_estudados: {} };
  }
};
const gravar = (a) => fs.writeFileSync(ARQ(), JSON.stringify(a, null, 2));

async function claudeJson(config, Esquema, sistema, pedido, { ferramentas = "", limiteMs = 5 * 60_000 } = {}) {
  const args = [
    "-p",
    "--output-format", "json",
    "--json-schema", JSON.stringify((({ $schema, ...r }) => r)(z.toJSONSchema(Esquema))),
    "--system-prompt", sistema,
    "--model", config.aprendizado?.modelo || "haiku", // lições e estudo: modelo leve, gasta bem menos
    "--tools", ferramentas,
    ...(ferramentas ? ["--allowedTools", ferramentas] : []),
    "--no-session-persistence",
    "--setting-sources", "",
    "--strict-mcp-config",
  ];
  const { saida } = await rodarClaude(args, pedido, limiteMs);
  const j = JSON.parse(saida);
  if (j.is_error) throw new Error(String(j.result || j.subtype).slice(0, 200));
  const ok = Esquema.safeParse(j.structured_output);
  if (!ok.success) throw new Error("resposta fora do formato");
  return ok.data;
}

// As lições não podem inventar condições: só as que existem na oferta.
const REGRA = (config) =>
  `Regras: as únicas condições comerciais que existem são as da oferta (${[config.oferta?.preco, config.oferta?.facilidade, config.oferta?.ultima_oferta].filter(Boolean).join("; ")}). NUNCA sugira outro desconto, teste grátis, brinde, parcelamento ou qualquer condição ou função que não exista`;

// ---------- 1. lições de cada conversa ----------
const Licao = z.object({
  licoes: z.array(z.string()).describe("1 ou 2 lições práticas e específicas (até 30 palavras cada), escritas como instrução para o próximo vendedor."),
});

export async function aprenderComConversa(config, c, resultado) {
  const conversa = c.historico.filter((m) => !m.auto).map((m) => `${m.de === "eu" ? "VENDEDOR" : "CLIENTE"}: ${m.texto}`).join("\n").slice(-6000);
  if (c.historico.filter((m) => m.de === "cliente" && !m.auto).length < 2) return; // conversa curta demais para ensinar algo
  const { licoes } = await claudeJson(
    config,
    Licao,
    "Você é um treinador de vendas consultivas. Analisa conversas de WhatsApp e tira lições práticas e honestas.",
    `Produto: ${c.produto === "cardapio" ? "cardápio digital por QR code para restaurantes, R$ 49,90/mês" : `${config.oferta?.produto || "site profissional"}, ${config.oferta?.preco || ""}`}.
Tipo de negócio do cliente: ${c.lead.nicho || "restaurante"}
Resultado: ${resultado === "ganho" ? "VENDEU (o cliente pagou)" : "NÃO vendeu (o cliente recusou ou sumiu)"}

<conversa>
${conversa}
</conversa>

${resultado === "ganho" ? "O que o vendedor fez que levou à venda e deve ser repetido?" : "Em que momento a venda se perdeu e o que o vendedor deveria ter feito diferente? (Se o cliente simplesmente não tinha perfil, diga como perceber isso mais cedo.)"}
Seja específico (cite o tipo de frase ou o momento), nada genérico como "seja simpático".
${REGRA(config)}; as lições são sobre COMO conversar.`,
  );
  const a = ler();
  for (const l of licoes.slice(0, 2)) a.licoes.push({ resultado, nicho: c.lead.nicho || "", licao: l.trim(), em: new Date().toISOString() });
  a.licoes = a.licoes.slice(-80);
  gravar(a);
  E.log(`🧠 Aprendi com ${c.lead.nome} (${resultado}): ${licoes[0]}`);
  if (a.licoes.length >= 20 && a.licoes.length % 10 === 0) await consolidar(config).catch((e) => E.log("Erro ao consolidar lições:", e.message));
}

// De tempos em tempos, junta as lições em poucos princípios (para o prompt não crescer sem fim).
const Principios = z.object({ principios: z.array(z.string()).describe("Até 12 princípios, do mais importante para o menos.") });
async function consolidar(config) {
  const a = ler();
  const { principios } = await claudeJson(
    config,
    Principios,
    "Você é um treinador de vendas. Resume lições de campo em princípios práticos.",
    `Lições tiradas de conversas reais de venda (ganho = vendeu, perda = não vendeu):
${a.licoes.map((l) => `- [${l.resultado}${l.nicho ? `, ${l.nicho}` : ""}] ${l.licao}`).join("\n")}

Princípios atuais (atualize, junte ou descarte):
${a.principios.map((p) => `- ${p}`).join("\n") || "(nenhum)"}

Escreva até 12 princípios práticos (até 30 palavras cada). Dê mais peso ao que se repete e ao que levou a vendas.
${REGRA(config)}; as lições são sobre COMO conversar. Descarte lições que contrariem isso.`,
  );
  a.principios = principios.slice(0, 12);
  gravar(a);
  E.log(`🧠 Princípios de venda atualizados (${a.principios.length}).`);
}

// ---------- 2. estudo diário na internet ----------
const TEMAS = [
  "por que pequenas empresas no Brasil ainda não têm site e quais objeções os donos têm para contratar um",
  "argumentos que convencem o dono de pequena empresa a investir em site: credibilidade, Google, clientes que pesquisam antes de comprar",
  "técnicas de venda consultiva pelo WhatsApp para pequenos empresários (abertura, perguntas, fechamento)",
  "como chegar ao dono ou responsável quando quem atende o WhatsApp é um funcionário",
  "como responder 'já tenho Instagram, não preciso de site' em vendas para pequenas empresas",
  "como contornar 'vou pensar' e 'está caro' em vendas para pequenos negócios",
  "negociação: ancoragem de preço, facilidade de pagamento e última oferta sem desvalorizar o produto",
  "follow-up de vendas: como retomar contato sem ser chato, com exemplos",
  "como valorizar o trabalho do cliente na abordagem de vendas sem parecer bajulação",
  "comportamento do consumidor brasileiro: pesquisa no Google antes de contratar serviços locais",
  "barbearias, salões e clínicas de estética: como conseguem clientes e o que valorizam na divulgação",
  "oficinas, prestadores de serviço e profissionais liberais: como conseguem clientes pela internet",
  "gatilhos de persuasão éticos em vendas B2B pequenas: reciprocidade, compromisso, prova",
  "como pequenas empresas usam o WhatsApp no dia a dia e o que as incomoda em abordagens de venda",
];
const Estudo = z.object({
  ideias: z
    .array(z.object({ ideia: z.string().describe("Insight prático para usar na conversa de venda, até 40 palavras."), fonte: z.string().describe("Site de onde veio.") }))
    .describe("3 a 5 ideias práticas, cada uma baseada no que você leu."),
});

export async function estudarUmTema(config) {
  const a = ler();
  const tema = [...TEMAS].sort((x, y) => (a.temas_estudados[x] || "").localeCompare(a.temas_estudados[y] || ""))[0];
  const { ideias } = await claudeJson(
    config,
    Estudo,
    "Você pesquisa na internet para treinar um vendedor de sites para pequenas empresas no Brasil. Só registra o que leu em fontes reais.",
    `Tema de estudo de hoje: ${tema}

Pesquise na web (procure fontes brasileiras: Sebrae, blogs de marketing e vendas para pequenas empresas) e leia pelo menos 3 páginas.
Depois escreva de 3 a 5 ideias PRÁTICAS para um vendedor usar no WhatsApp com donos de pequenas empresas: o que dizer, que pergunta fazer, que medo tratar.
Regras: nada inventado; nenhuma promessa de resultado em porcentagem; cada ideia com a fonte.
O produto tem preço e condições fixos (os da oferta): não sugira outros descontos, teste grátis nem condição especial.`,
    { ferramentas: "WebSearch,WebFetch", limiteMs: 12 * 60_000 },
  );
  for (const i of ideias.slice(0, 5)) a.estudos.push({ tema, ideia: i.ideia.trim(), fonte: i.fonte, em: new Date().toISOString() });
  a.estudos = a.estudos.slice(-40);
  a.temas_estudados[tema] = new Date().toISOString();
  gravar(a);
  E.log(`📚 Estudei "${tema}": ${ideias.length} ideias novas.`);
}

// Texto que entra nas conversas (o que o bot aprendeu até agora).
export function textoAprendizado(nicho) {
  const a = ler();
  const partes = [];
  if (a.principios.length) partes.push(`Princípios tirados das suas conversas reais:\n${a.principios.map((p) => `- ${p}`).join("\n")}`);
  const recentes = [...a.licoes.filter((l) => l.nicho === nicho).slice(-4), ...a.licoes.slice(-6)];
  const vistas = new Set();
  const licoes = recentes.filter((l) => !vistas.has(l.licao) && vistas.add(l.licao)).slice(-8);
  if (licoes.length) partes.push(`Lições recentes (${licoes.length}):\n${licoes.map((l) => `- [${l.resultado === "ganho" ? "vendeu" : "perdeu"}] ${l.licao}`).join("\n")}`);
  if (a.estudos.length) partes.push(`Ideias do seu estudo na internet:\n${a.estudos.slice(-8).map((e) => `- ${e.ideia}`).join("\n")}`);
  return partes.join("\n\n");
}

// ---------- 3. aberturas que dão mais resposta ----------
// Amostragem de Thompson: cada estrutura tem uma "nota" sorteada da sua taxa de resposta; vence a maior.
// Assim as melhores são mais usadas e as outras continuam sendo testadas de vez em quando.
function beta(a, b) {
  const gama = (k) => { let s = 0; for (let i = 0; i < k; i++) s -= Math.log(Math.random()); return s; }; // k inteiro
  const x = gama(a), y = gama(b);
  return x / (x + y);
}
export function escolherAbertura(contatos, total, versao = 1) {
  const st = Array.from({ length: total }, () => ({ env: 0, resp: 0 }));
  for (const c of contatos) {
    const i = c.abertura?.estrutura;
    if (!Number.isInteger(i) || !st[i] || !c.ultimo_envio || (c.abertura.v ?? 1) !== versao) continue;
    // só conta quem teve 2 dias para responder
    if (!c.ultima_resposta && Date.now() - new Date(c.historico?.[0]?.em || c.ultimo_envio).getTime() < 2 * 86_400_000) continue;
    st[i].env++;
    if (c.ultima_resposta) st[i].resp++;
  }
  let melhor = 0, nota = -1;
  st.forEach((s, i) => { const n = beta(1 + Math.min(s.resp, 200), 1 + Math.min(s.env - s.resp, 200)); if (n > nota) { nota = n; melhor = i; } });
  return { estrutura: melhor, estatisticas: st };
}
