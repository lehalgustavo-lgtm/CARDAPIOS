// Acha empresas SEM SITE pelo Brasil todo, sozinho: o Claude da sua assinatura pesquisa na web
// (Claude Code com busca) e devolve nome, celular/WhatsApp comercial, cidade e um detalhe real.
// Os achados vão para data/leads-auto.csv; o bot lê esse arquivo junto com o leads.csv.
import fs from "node:fs";
import { z } from "zod";
import { parse } from "csv-parse/sync";
import * as E from "./estado.js";
import { rodarClaude } from "./agente.js";
import { NICHOS_SITE } from "./sites.js";

// [cidade, UF, fuso]. Capitais e cidades grandes e médias de todas as regiões.
const SP = "America/Sao_Paulo";
export const CIDADES = [
  ["São Paulo", "SP", SP], ["Campinas", "SP", SP], ["Ribeirão Preto", "SP", SP], ["Sorocaba", "SP", SP],
  ["São José dos Campos", "SP", SP], ["Santos", "SP", SP], ["Jundiaí", "SP", SP], ["Piracicaba", "SP", SP],
  ["Bauru", "SP", SP], ["São José do Rio Preto", "SP", SP], ["Guarulhos", "SP", SP], ["Santo André", "SP", SP],
  ["Osasco", "SP", SP], ["Limeira", "SP", SP], ["Americana", "SP", SP], ["Araraquara", "SP", SP],
  ["São Carlos", "SP", SP], ["Taubaté", "SP", SP], ["Presidente Prudente", "SP", SP], ["Marília", "SP", SP],
  ["Indaiatuba", "SP", SP], ["Franca", "SP", SP], ["Rio de Janeiro", "RJ", SP], ["Niterói", "RJ", SP],
  ["Petrópolis", "RJ", SP], ["Volta Redonda", "RJ", SP], ["Campos dos Goytacazes", "RJ", SP], ["Macaé", "RJ", SP],
  ["Belo Horizonte", "MG", SP], ["Uberlândia", "MG", SP], ["Juiz de Fora", "MG", SP], ["Contagem", "MG", SP],
  ["Montes Claros", "MG", SP], ["Uberaba", "MG", SP], ["Poços de Caldas", "MG", SP], ["Divinópolis", "MG", SP],
  ["Ipatinga", "MG", SP], ["Varginha", "MG", SP], ["Vitória", "ES", SP], ["Vila Velha", "ES", SP],
  ["Serra", "ES", SP], ["Curitiba", "PR", SP], ["Londrina", "PR", SP], ["Maringá", "PR", SP],
  ["Ponta Grossa", "PR", SP], ["Cascavel", "PR", SP], ["Foz do Iguaçu", "PR", SP], ["Florianópolis", "SC", SP],
  ["Joinville", "SC", SP], ["Blumenau", "SC", SP], ["Balneário Camboriú", "SC", SP], ["Chapecó", "SC", SP],
  ["Itajaí", "SC", SP], ["Criciúma", "SC", SP], ["Porto Alegre", "RS", SP], ["Caxias do Sul", "RS", SP],
  ["Pelotas", "RS", SP], ["Santa Maria", "RS", SP], ["Passo Fundo", "RS", SP], ["Novo Hamburgo", "RS", SP],
  ["Goiânia", "GO", SP], ["Anápolis", "GO", SP], ["Aparecida de Goiânia", "GO", SP], ["Rio Verde", "GO", SP],
  ["Brasília", "DF", SP], ["Campo Grande", "MS", "America/Campo_Grande"], ["Dourados", "MS", "America/Campo_Grande"],
  ["Cuiabá", "MT", "America/Cuiaba"], ["Rondonópolis", "MT", "America/Cuiaba"], ["Sinop", "MT", "America/Cuiaba"],
  ["Salvador", "BA", "America/Bahia"], ["Feira de Santana", "BA", "America/Bahia"], ["Vitória da Conquista", "BA", "America/Bahia"],
  ["Ilhéus", "BA", "America/Bahia"], ["Recife", "PE", "America/Recife"], ["Olinda", "PE", "America/Recife"],
  ["Caruaru", "PE", "America/Recife"], ["Petrolina", "PE", "America/Recife"], ["Fortaleza", "CE", "America/Fortaleza"],
  ["Juazeiro do Norte", "CE", "America/Fortaleza"], ["Sobral", "CE", "America/Fortaleza"], ["Natal", "RN", "America/Fortaleza"],
  ["Mossoró", "RN", "America/Fortaleza"], ["João Pessoa", "PB", "America/Fortaleza"], ["Campina Grande", "PB", "America/Fortaleza"],
  ["Maceió", "AL", "America/Maceio"], ["Aracaju", "SE", "America/Maceio"], ["Teresina", "PI", "America/Fortaleza"],
  ["São Luís", "MA", "America/Fortaleza"], ["Imperatriz", "MA", "America/Fortaleza"], ["Belém", "PA", "America/Belem"],
  ["Santarém", "PA", "America/Santarem"], ["Marabá", "PA", "America/Belem"], ["Palmas", "TO", "America/Araguaina"],
  ["Manaus", "AM", "America/Manaus"], ["Porto Velho", "RO", "America/Porto_Velho"], ["Rio Branco", "AC", "America/Rio_Branco"],
  ["Macapá", "AP", "America/Belem"], ["Boa Vista", "RR", "America/Boa_Vista"],
];

// tipos de negócio pesquisados (cada um tem textos-modelo próprios no site, em sites.js)
// (sem restaurantes, padarias e confeitarias: o foco agora são empresas variadas)
const FORA_DA_BUSCA = new Set(["restaurante", "padaria", "confeitaria"]);
export const NICHOS = Object.fromEntries(Object.keys(NICHOS_SITE).filter((n) => !FORA_DA_BUSCA.has(n)).map((n) => [n, n]));

const ARQ_AUTO = E.caminho("data", "leads-auto.csv");
const ARQ_BUSCA = E.caminho("data", "busca.json");
const ARQ_ANTIGOS = E.caminho("data", "leads-restaurantes-antigos.csv");

// Tira da fila os restaurantes da época do cardápio digital (e qualquer lead de comida que ainda não
// recebeu mensagem). Eles vão para data/leads-restaurantes-antigos.csv e nunca mais são buscados.
const COMIDA = /restaurante|pizz|hamb|burg|lanch|bar\b|boteco|pub|cervej|chop|caf[eé]|a[çc]a[ií]|sorvet|japon|sushi|temak|churras|cantina|padaria|confeit|doceria|marmit/i;
export function tirarRestaurantesDaFila() {
  let movidos = 0;
  const antigos = [];
  for (const arq of [E.caminho("data", "leads.csv"), ARQ_AUTO]) {
    if (!fs.existsSync(arq)) continue;
    let txt = fs.readFileSync(arq, "utf8");
    const [cab] = txt.split("\n", 1);
    // arquivo antigo (sem a coluna "produto"): completa o cabeçalho para não perder dados
    if (arq === ARQ_AUTO && cab.trim() !== COLUNAS.join(",") && COLUNAS.join(",").startsWith(cab.trim() + ",")) txt = COLUNAS.join(",") + txt.slice(cab.length);
    const linhas = parse(txt, { columns: true, skip_empty_lines: true, relax_column_count: true, bom: true });
    const ehComida = (l) => !E.contato(E.soDigitos(l.telefone)) && (Boolean(l.exemplo) || COMIDA.test(l.nicho || ""));
    const sai = linhas.filter(ehComida);
    if (!sai.length) continue;
    antigos.push(...sai);
    const cols = [...new Set([...COLUNAS, ...Object.keys(linhas[0] || {})])];
    fs.writeFileSync(arq, [cols.join(","), ...linhas.filter((l) => !ehComida(l)).map((l) => cols.map((c) => aspas(l[c])).join(","))].join("\n") + "\n");
    movidos += sai.length;
  }
  if (antigos.length) {
    const novo = !fs.existsSync(ARQ_ANTIGOS);
    fs.appendFileSync(ARQ_ANTIGOS, (novo ? COLUNAS.join(",") + "\n" : "") + antigos.map((l) => COLUNAS.map((c) => aspas(l[c])).join(",")).join("\n") + "\n");
  }
  return movidos;
}
export const COLUNAS = ["nome", "telefone", "cidade", "nicho", "tem_site", "site", "instagram", "gancho", "fonte", "mensagem", "followup", "demo", "exemplo", "fuso", "produto", "nota_google", "avaliacoes", "endereco", "pontos"];

const Achados = z.object({
  leads: z.array(
    z.object({
      nome: z.string(),
      telefone: z.string().describe("Celular/WhatsApp comercial com DDD, como aparece na fonte."),
      bairro: z.string().optional(),
      instagram: z.string().optional(),
      site: z.string().optional().describe("Site próprio, se tiver (deixe vazio se só tem Instagram/Facebook/Google)."),
      gancho: z.string().describe("Detalhe real e curto do trabalho deles (até 15 palavras), escrito para completar a frase 'Vi que ...'. Ex.: 'vocês têm nota 4,9 no Google com mais de 300 avaliações', 'o atendimento de vocês é muito elogiado nas avaliações'."),
      nota_google: z.string().optional().describe("Nota (Google ou outra plataforma), se viu (ex.: '4,8')."),
      avaliacoes: z.string().optional().describe("Quantidade de avaliações (Google ou outra plataforma), se viu (só o número)."),
      instagram_seguidores: z.string().optional().describe("Seguidores no Instagram, se viu (ex.: '2.300')."),
      posta_com_frequencia: z.boolean().optional().describe("true só se você viu postagens no Instagram ou no Google do último mês."),
      anos_de_mercado: z.string().optional().describe("Há quantos anos existe, se ELA divulga (ex.: '12')."),
      sem_site_conferido: z.boolean().describe("true só se você pesquisou o nome da empresa + cidade e NÃO achou site próprio."),
      sinais: z.array(z.string()).optional().describe("Provas de que a empresa é ativa e tem clientes, do jeito que você viu (ex.: '187 avaliações no Google', 'postou ontem no Instagram')."),
      endereco: z.string().optional().describe("Endereço, se aparecer na fonte."),
      fonte: z.string().describe("Link onde o telefone aparece."),
    }),
  ),
});

function estadoBusca() {
  return fs.existsSync(ARQ_BUSCA) ? JSON.parse(fs.readFileSync(ARQ_BUSCA, "utf8")) : { feitos: {}, por_dia: {} };
}
const salvarBusca = (b) => fs.writeFileSync(ARQ_BUSCA, JSON.stringify(b, null, 2));

export function achadosHoje(fuso) {
  return estadoBusca().por_dia[E.hojeChave(fuso)] ?? { buscas: 0, leads: 0 };
}

// Celular brasileiro: 55 + DDD + 9 + 8 dígitos. Fixo não tem WhatsApp na maioria das vezes: fica de fora.
export function celular(t) {
  let d = String(t ?? "").replace(/\D/g, "");
  if (d.startsWith("0")) d = d.replace(/^0+/, "");
  if (d.length === 10 || d.length === 11) d = "55" + d;
  if (d.length === 12 && /^55\d\d[6-9]/.test(d)) d = d.slice(0, 4) + "9" + d.slice(4); // celular antigo sem o 9
  return /^55[1-9]\d9\d{8}$/.test(d) ? d : null;
}

// Quão qualificada é a empresa (já tem clientes e fatura, mas não tem site). Só entra na fila com a
// pontuação mínima (config busca.pontuacao_minima, padrão 4).
const numero = (t) => { const m = String(t ?? "").toLowerCase().replace(/\s/g, "").match(/(\d+(?:[.,]\d+)?)(mil|k)?/); if (!m) return 0; const n = m[2] ? parseFloat(m[1].replace(",", ".")) * 1000 : Number(m[1].replace(/[.,]/g, "")); return Number.isFinite(n) ? n : 0; };
export function pontuar(l) {
  if (l.sem_site_conferido === false) return 0;
  let p = 0;
  const nota = parseFloat(String(l.nota_google || "").replace(",", ".")) || 0;
  const av = numero(l.avaliacoes);
  const seg = numero(l.instagram_seguidores);
  if (nota >= 4.5) p += 2; else if (nota >= 4.0) p += 1; else if (nota && nota < 3.8) p -= 2;
  if (av >= 100) p += 3; else if (av >= 40) p += 2; else if (av >= 15) p += 1;
  if (seg >= 2000) p += 2; else if (seg >= 500) p += 1;
  if (l.posta_com_frequencia) p += 1;
  if (l.endereco) p += 1;
  if (numero(l.anos_de_mercado) >= 3) p += 1;
  if (l.instagram) p += 1;
  const sinais = (l.sinais || []).join(" | ");
  if (/jornal|tribuna|g1\b|mat[ée]ria|reportagem|pr[êe]mi/i.test(sinais)) p += 1;
  // a própria IA ficou em dúvida (número antigo, outro ramo, ficha automática): perde pontos
  if (/aten[çc][ãa]o|confirmar|n[ãa]o [ée] (um|uma|pet|barb|sal|cl[íi]n)|pode ter mudado|gerad[ao] automaticamente|fechad/i.test(sinais)) p -= 2;
  if ((l.sinais || []).length >= 2) p += 1;
  return p;
}

// Endereço vai para a prévia do site: só fica se vier limpo (sem "a confirmar", notas ou CEP solto).
function enderecoLimpo(e, cidade = "") {
  const t = String(e || "").trim();
  if (!t || /n[aã]o (encontrad|informad|confirmad)|a confirmar|verificar|incert|outra listagem|\?/i.test(t)) return "";
  return t.replace(/\s*\([^)]*\)\s*/g, " ").replace(/,?\s*-?\s*\d{5}-?\d{3}\s*$/, "").replace(/\s*[-,/]\s*[A-Z]{2}\s*$/, "").replace(new RegExp(`\\s*[-,]\\s*${cidade.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`, "i"), "").replace(/\s+/g, " ").trim().slice(0, 120);
}

const ok0 = (j) => (Array.isArray(j?.structured_output?.leads) ? j.structured_output.leads.length : 0);

const aspas = (v) => {
  const s = String(v ?? "").replace(/[\r\n]+/g, " ").trim();
  return /[",]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

// Nome comparável: sem acento, sem palavras genéricas ("pizzaria", "bar", "restaurante"...).
const GENERICAS = /\b(restaurante|pizzaria|pizza|bar|boteco|lanchonete|lanches|hamburgueria|burger|cafeteria|cafe|acai|churrascaria|sushi|temakeria|japones|cozinha|casa|barbearia|salao|clinica|studio|estudio|pet|shop|oficina|loja|consultorio|escritorio|academia|do|da|de|dos|das|e|o|a|the|ltda|me)\b/g;
export const nomeChave = (nome) =>
  String(nome || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(GENERICAS, " ").replace(/\s+/g, " ").trim();
const cidadeChave = (cidade) => nomeChave(String(cidade || "").split(/[\/(]/)[0]);

// Tudo o que já foi achado ou contatado: telefones (normalizados) e nome+cidade.
function conhecidos() {
  const tels = new Set();
  const nomes = new Set();
  const porCidade = {};
  const add = (l) => {
    const d = E.soDigitos(l.telefone);
    if (d) tels.add(celular(d) || d);
    const n = nomeChave(l.nome), c = cidadeChave(l.cidade);
    if (n) {
      nomes.add(`${n}|${c}`);
      (porCidade[c] ??= []).push(String(l.nome).trim());
    }
  };
  for (const c of Object.values(E.estadoAtual().contatos)) add({ ...c.lead, telefone: c.telefone || c.lead?.telefone });
  for (const arq of [E.caminho("data", "leads.csv"), ARQ_AUTO, ARQ_ANTIGOS]) {
    if (!fs.existsSync(arq)) continue;
    for (const l of parse(fs.readFileSync(arq, "utf8"), { columns: true, skip_empty_lines: true, relax_column_count: true, bom: true })) add(l);
  }
  for (const t of E.optouts()) tels.add(celular(t) || t);
  return { tels, nomes, porCidade };
}

// Próxima combinação cidade + tipo de negócio, girando pelo Brasil (não repete a mesma em 60 dias).
function proximaBusca(b, config) {
  const cidades = config.busca?.cidades?.length
    ? CIDADES.filter(([c]) => config.busca.cidades.some((x) => x.toLowerCase() === c.toLowerCase()))
    : CIDADES;
  const nichos = config.busca?.nichos?.length ? Object.keys(NICHOS).filter((n) => config.busca.nichos.includes(n)) : Object.keys(NICHOS);
  const limite = Date.now() - 60 * 24 * 3600 * 1000;
  const opcoes = [];
  for (const cidade of cidades) {
    for (const nicho of nichos) {
      const k = `${cidade[0]}|${nicho}`;
      if (!b.feitos[k] || new Date(b.feitos[k]).getTime() < limite) opcoes.push({ cidade, nicho, k });
    }
  }
  if (!opcoes.length) {
    // poucas cidades escolhidas: tudo já foi pesquisado nos últimos 60 dias. Volta às combinações mais
    // antigas (pesquisadas há mais de 7 dias): aparecem empresas novas e a pesquisa sai diferente.
    const semana = Date.now() - 7 * 24 * 3600 * 1000;
    const antigas = [];
    for (const cidade of cidades) for (const nicho of nichos) {
      const k = `${cidade[0]}|${nicho}`;
      if (new Date(b.feitos[k] || 0).getTime() < semana) antigas.push({ cidade, nicho, k, em: new Date(b.feitos[k] || 0).getTime() });
    }
    if (!antigas.length) return null;
    antigas.sort((x, y) => x.em - y.em);
    return antigas[Math.floor(Math.random() * Math.min(5, antigas.length))];
  }
  // espalha: cidade menos usada recentemente primeiro, com um pouco de sorte
  const usoCidade = {};
  for (const k of Object.keys(b.feitos)) usoCidade[k.split("|")[0]] = (usoCidade[k.split("|")[0]] ?? 0) + 1;
  opcoes.sort((x, y) => (usoCidade[x.cidade[0]] ?? 0) - (usoCidade[y.cidade[0]] ?? 0) || Math.random() - 0.5);
  const menorUso = usoCidade[opcoes[0].cidade[0]] ?? 0;
  const empatadas = opcoes.filter((o) => (usoCidade[o.cidade[0]] ?? 0) === menorUso);
  // aprende quais tipos de negócio rendem empresas qualificadas e pesquisa mais esses
  // (sem abandonar os outros: quem ainda foi pouco pesquisado continua tendo chance)
  const peso = (o) => { const r = b.rendimento?.[o.nicho] || { buscas: 0, leads: 0 }; return (r.leads + 1) / (r.buscas + 1); };
  let sorteio = Math.random() * empatadas.reduce((t, o) => t + peso(o), 0);
  for (const o of empatadas) if ((sorteio -= peso(o)) <= 0) return o;
  return empatadas[empatadas.length - 1];
}

// Faz uma busca (uma cidade + um tipo de negócio) e grava os leads novos. Devolve quantos entraram.
export async function buscarLote(config, quantos = 10) {
  const b = estadoBusca();
  const alvo = proximaBusca(b, config);
  if (!alvo) {
    E.log("Busca: todas as cidades e tipos de negócio escolhidos já foram pesquisados nesta semana. Para achar mais, deixe a busca no Brasil todo (rode o Instalar e aperte Enter na pergunta das cidades).");
    return -1;
  }
  const [cidade, uf, fuso] = alvo.cidade;
  const jaTenho = [...new Set(conhecidos().porCidade[cidadeChave(cidade)] || [])].slice(-120);
  const pedido = `Ache ${quantos} empresas QUALIFICADAS do tipo "${alvo.nicho}" em ${cidade} (${uf}) que NÃO TENHAM SITE PRÓPRIO (podem ter só Instagram, Facebook, perfil no Google ou página em plataforma de agendamento) e que divulguem publicamente um número de CELULAR ou WhatsApp comercial (não telefone fixo).

Empresa QUALIFICADA é a que já tem clientes e movimento, mas não tem site. Dê preferência às que mostram isso, e ANOTE as provas que você viu:
- avaliações (Google, Solutudo, Fresha, Booksy, Trinks, Doctoralia, Facebook...): a nota e QUANTAS avaliações
- seguidores no Instagram (aparecem no resultado da busca, ex.: "2.345 seguidores")
- tempo de mercado que ela divulga, endereço físico, postagens recentes
Não deixe de trazer uma empresa boa só porque faltou um desses dados: traga e anote o que viu. Evite as que parecem paradas ou abandonadas.

Como pesquisar (faça VÁRIAS buscas; não pare na primeira):
1. Comece por: site:instagram.com ${alvo.nicho} ${cidade} (o resultado mostra seguidores e o celular da bio). Depois busque variações como: "${alvo.nicho} ${cidade} whatsapp", "${alvo.nicho} ${cidade} instagram", "${alvo.nicho} em ${cidade} (99" e "${alvo.nicho}" + nomes de bairros de ${cidade}.
2. Olhe guias e plataformas que mostram celular: Instagram (bio), Facebook, Google Maps, GuiaMais, Solutudo, Apontador, Fresha, Booksy, Trinks, Doctoralia, Telelistas, páginas de "melhores de ${cidade}".
3. Muitos resultados só têm telefone fixo: ignore esses e continue procurando até ter ${quantos} empresas com celular, ou até ter feito pelo menos 15 buscas.

Para cada empresa:
- confira que não tem site próprio: pesquise o NOME da empresa + ${cidade} e veja o perfil do Google e a bio do Instagram. Se achar um site próprio (domínio da empresa), deixe de fora. Instagram, Linktree, WhatsApp ou página de plataforma não contam como site.
- anote as provas de que ela é ativa e tem clientes (avaliações, seguidores, anos de mercado, postagens recentes)
- telefone exatamente como aparece na fonte (só celular com DDD, que começa com 9 depois do DDD)
- fonte: o link (URL) onde esse telefone aparece
- gancho: um detalhe REAL e curto do trabalho deles que dê para elogiar, escrito para completar a frase "Vi que ..." Prefira, nesta ordem: nota e avaliações no Google; algo que os clientes elogiam; uma especialidade ou serviço que eles destacam; tempo de mercado que ELES divulgam. Ex.: "vocês têm nota 4,9 no Google com mais de 300 avaliações", "o trabalho de vocês com coloração é muito elogiado". Nada inventado.
- nota_google, avaliacoes, instagram_seguidores e endereco: só se você viu. Endereço é só a rua, número e bairro, sem comentários; se houver dúvida sobre o endereço, deixe vazio.

Deixe de fora: redes e franquias grandes, quem já tem site próprio, empresas fechadas definitivamente, e qualquer uma em que você não tenha certeza do número.${jaTenho.length ? `

Estes eu JÁ TENHO em ${cidade}: não traga nenhum deles de novo (procure outros):
${jaTenho.join("; ")}` : ""}`;
  const args = [
    "-p",
    "--output-format", "json",
    "--json-schema", JSON.stringify((({ $schema, ...r }) => r)(z.toJSONSchema(Achados))),
    "--system-prompt", "Você é um pesquisador de mercado. Busca dados comerciais públicos de pequenas empresas na web com precisão e nunca inventa contatos.",
    "--model", config.busca?.modelo || "haiku",
    "--tools", "WebSearch,WebFetch",
    "--allowedTools", "WebSearch,WebFetch",
    "--no-session-persistence",
    "--setting-sources", "",
    "--strict-mcp-config",
  ];
  E.log(`Busca: procurando ${alvo.nicho} em ${cidade}/${uf}...`);
  const { saida, erros } = await rodarClaude(args, pedido, 15 * 60_000);
  let j;
  try {
    j = JSON.parse(saida);
  } catch {
    const msg = String(erros || saida || "").trim();
    if (/unknown option|unrecognized|invalid option/i.test(msg)) throw new Error("o Claude Code está desatualizado: no Terminal, rode  claude update");
    if (/log ?in|not logged|authenticat/i.test(msg)) throw new Error("o Claude Code não está logado: no Terminal, digite  claude  e entre com a sua conta do claude.ai");
    throw new Error(`a busca de leads não devolveu uma resposta válida (${msg.slice(0, 200) || "resposta vazia"})`);
  }
  if (process.env.DEPURAR) console.log(`  (busca: ${j.num_turns} passos${j.is_error ? "" : `, ${ok0(j)} empresas na resposta`})`, "");
  if (j.is_error) {
    const msg = String(j.result || j.subtype);
    if (/limit|quota|usage/i.test(msg)) throw new Error(`o limite do seu plano Claude acabou por agora (${msg.slice(0, 150)})`);
    if (/log ?in|not logged|authenticat|invalid api key/i.test(msg)) throw new Error("o Claude Code não está logado: no Terminal, digite  claude  e entre com a sua conta do claude.ai");
    throw new Error(`a busca de leads falhou: ${msg.slice(0, 200)}`);
  }
  const ok = Achados.safeParse(j.structured_output);
  if (!ok.success) throw new Error("a busca de leads devolveu dados fora do formato");

  const { tels: conhecidosTel, nomes: conhecidosNome } = conhecidos();
  const novas = [];
  const minimo = config.busca?.pontuacao_minima ?? 4;
  let fracos = 0;
  for (const l of ok.data.leads) {
    const pontos = pontuar(l);
    if (process.env.DEPURAR === "2") console.log(`   ${pontos >= minimo ? "✔" : "✘"} ${pontos} pts  ${l.nome} | nota ${l.nota_google || "-"} (${l.avaliacoes || "-"}) | seg ${l.instagram_seguidores || "-"} | ${(l.sinais || []).join("; ").slice(0, 160)}`);
    if (pontos < minimo) { fracos++; continue; }
    const tel = celular(l.telefone);
    const chave = `${nomeChave(l.nome)}|${cidadeChave(cidade)}`;
    if (l.site && !/instagram|facebook|linktr|wa\.me|whatsapp|google|ifood/i.test(l.site)) continue; // já tem site
    if (!tel || !l.nome?.trim() || conhecidosTel.has(tel) || (nomeChave(l.nome) && conhecidosNome.has(chave))) continue;
    conhecidosTel.add(tel);
    conhecidosNome.add(chave);
    const linha = {
      nome: l.nome.trim(),
      telefone: tel,
      cidade: `${cidade}/${uf}${l.bairro && !/n[aã]o (encontrad|confirmad)/i.test(l.bairro) ? ` (${l.bairro})` : ""}`,
      nicho: alvo.nicho,
      tem_site: l.site ? "sim" : "nao",
      site: l.site || "",
      instagram: l.instagram && !/n[aã]o encontrad/i.test(l.instagram) ? l.instagram : "",
      gancho: l.gancho,
      fonte: l.fonte,
      mensagem: "",
      followup: "",
      demo: "",
      exemplo: "",
      fuso,
      produto: "site",
      nota_google: /^\d[.,]\d$/.test(String(l.nota_google || "").trim()) ? String(l.nota_google).trim().replace(".", ",") : "",
      avaliacoes: String(l.avaliacoes || "").replace(/\D/g, ""),
      endereco: enderecoLimpo(l.endereco, cidade),
      pontos: String(pontos),
    };
    novas.push(COLUNAS.map((c) => aspas(linha[c])).join(","));
  }
  if (!fs.existsSync(ARQ_AUTO)) fs.writeFileSync(ARQ_AUTO, COLUNAS.join(",") + "\n");
  else {
    // arquivo da versão antiga (sem a coluna "produto"): atualiza o cabeçalho
    const txt = fs.readFileSync(ARQ_AUTO, "utf8");
    const [cab] = txt.split("\n", 1);
    if (cab.trim() !== COLUNAS.join(",") && COLUNAS.join(",").startsWith(cab.trim() + ",")) fs.writeFileSync(ARQ_AUTO, COLUNAS.join(",") + txt.slice(cab.length));
  }
  if (novas.length) fs.appendFileSync(ARQ_AUTO, novas.join("\n") + "\n");

  b.feitos[alvo.k] = new Date().toISOString();
  b.rendimento ??= {};
  const r = (b.rendimento[alvo.nicho] ??= { buscas: 0, leads: 0 });
  r.buscas++; r.leads += novas.length;
  const dia = E.hojeChave(config.fuso_horario || SP);
  b.por_dia[dia] = { buscas: (b.por_dia[dia]?.buscas ?? 0) + 1, leads: (b.por_dia[dia]?.leads ?? 0) + novas.length };
  salvarBusca(b);
  E.log(`Busca: ${novas.length} lead(s) novo(s) de ${alvo.nicho} em ${cidade}/${uf} (de ${ok.data.leads.length} achados${fracos ? `; ${fracos} descartado(s) por serem pouco qualificados` : ""}).`);
  return novas.length;
}
