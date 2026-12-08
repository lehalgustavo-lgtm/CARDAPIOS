// Primeira mensagem e follow-up montados aqui, sem IA (não gastam nada do plano Claude).
// Cada mensagem sorteia peças diferentes (saudação, apresentação, benefício, convite, saída),
// então quase nenhuma sai igual à outra. O Claude só entra quando o restaurante responde.
const sorteio = (l) => l[Math.floor(Math.random() * l.length)];
import { argumentoDe, problemaDe } from "./argumentos.js";
const maiuscula = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const semPonto = (s) => String(s || "").trim().replace(/[.!;,]+$/, "");

// "pizzaria" -> "pizzarias", "bar e boteco" -> "bares"...
const TIPOS = [
  [/pizz/i, "pizzarias", "pizzaria"],
  [/hamb|burg/i, "hamburguerias", "hamburgueria"],
  [/japon|sushi|temaki/i, "restaurantes japoneses", "restaurante japonês"],
  [/a[çc]a[ií]/i, "açaiterias", "açaiteria"],
  [/caf[eé]|cafeteria/i, "cafeterias", "cafeteria"],
  [/padaria|panifica/i, "padarias", "padaria"],
  [/lanch/i, "lanchonetes", "lanchonete"],
  [/sorvet/i, "sorveterias", "sorveteria"],
  [/churras/i, "churrascarias", "churrascaria"],
  [/bar|boteco|pub|choperia/i, "bares", "bar"],
];
export function tipoDe(nicho) {
  const t = TIPOS.find(([re]) => re.test(nicho || ""));
  return t ? { plural: t[1], singular: t[2] } : { plural: "restaurantes", singular: "restaurante" };
}

function periodo(fuso) {
  const h = Number(new Intl.DateTimeFormat("en-US", { timeZone: fuso || "America/Sao_Paulo", hour: "numeric", hourCycle: "h23" }).format(new Date()));
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

function saudacao(fuso) {
  const p = periodo(fuso);
  return sorteio([`${p}!`, `Olá, ${p.toLowerCase()}!`, "Olá, tudo bem?", `${p}, tudo bem?`, "Olá! Como vai?", `${p}, como vai?`, `${p}, espero que esteja tudo bem!`]);
}

function apresentacao(config) {
  const nome = config.vendedor?.nome || "";
  const marca = config.vendedor?.empresa || "";
  const opcoes = [`meu nome é ${nome}`, `aqui é o ${nome}`, `me chamo ${nome}`];
  if (marca) opcoes.push(`meu nome é ${nome}, da ${marca}`, `aqui é o ${nome}, da ${marca}`, `sou o ${nome}, da ${marca}`);
  return sorteio(opcoes);
}

const faco = (t) => sorteio([
  `Eu faço cardápios digitais para ${t.plural}.`,
  `Eu crio cardápios digitais por QR code para ${t.plural}.`,
  `Trabalho fazendo cardápios digitais para ${t.plural}.`,
  `Eu monto cardápios digitais com QR code para ${t.plural}.`,
]);

const porQue = (gancho) => {
  const g = semPonto(gancho);
  if (!g) return "";
  return sorteio([
    `Encontrei vocês no Google e me chamou a atenção: ${g}.`,
    `Pensei em vocês por um motivo: ${g}.`,
    `O que me fez escrever para vocês: ${g}.`,
    `Pesquisando a região, vocês se destacaram: ${g}.`,
  ]);
};

const beneficio = () => sorteio([
  "O cliente aponta a câmera para o QR code da mesa, vê o cardápio no celular e o pedido chega direto no WhatsApp de vocês, com o número da mesa.",
  "O cliente escaneia o QR code da mesa, escolhe pelo celular e o pedido chega no WhatsApp da casa, já com o número da mesa.",
  "Pelo QR code da mesa, o cliente vê os pratos, faz o pedido, chama o garçom e pede a conta pelo celular, e tudo chega no WhatsApp de vocês.",
  "Com o cardápio digital, vocês não precisam reimprimir nada quando o preço muda, e o pedido do cliente chega no WhatsApp com o número da mesa.",
  "No horário cheio, o cliente pede pelo celular sem esperar o garçom, e o pedido chega organizado no WhatsApp de vocês, com o número da mesa.",
]);

const saida = () => sorteio([
  "Se não for o momento, sem problema.",
  "Se não fizer sentido para vocês, é só me avisar.",
  "Caso prefira que eu não envie mais mensagens, é só dizer.",
  "Se agora não for a hora, fico à disposição.",
]);

// estrutura: 0 a 5 (a mesma numeração que o bot usa para medir qual abertura dá mais resposta)
export const TOTAL_ESTRUTURAS = 6;
export function abordagemPronta(config, lead, estrutura, comLink) {
  const t = tipoDe(lead.nicho);
  const ola = `${saudacao(lead.fuso || config.fuso_horario)} ${maiuscula(apresentacao(config))}.`;
  const motivo = porQue(lead.gancho);
  const link = lead.demo || lead.exemplo;
  const partes = {
    0: [ola, faco(t), motivo, beneficio()],
    1: [ola, faco(t), motivo, beneficio()],
    2: [ola, faco(t), beneficio()],
    3: [ola, `Eu faço cardápios digitais por QR code para ${t.plural}.`, motivo],
    4: [ola, faco(t), "Com o cardápio digital, vocês não precisam reimprimir nada quando o preço muda, e o pedido chega no WhatsApp de vocês com o número da mesa."],
    5: [ola, faco(t), motivo, comLink && link ? beneficio() : lead.demo ? "Já deixei um cardápio pronto com os pratos de vocês." : "Posso deixar um pronto com os pratos de vocês, sem compromisso."],
  }[estrutura] ?? [ola, faco(t), motivo, beneficio()];
  const b1 = partes.filter(Boolean).join(" ");

  if (!comLink || !link) {
    const pedir = sorteio([
      "Posso te mostrar como ficaria o de vocês?",
      "Posso te apresentar rapidamente como funciona?",
      "Posso te mandar um exemplo para você ver?",
      "Posso te mostrar? Leva um minuto.",
    ]);
    return [`${b1} ${pedir} ${saida()}`];
  }
  const fraseLink = lead.demo
    ? sorteio([
        `Já deixei o cardápio de vocês pronto, com os pratos e preços que encontrei na internet. Basta abrir no celular e tocar em um prato: ${link}`,
        `Montei o cardápio de vocês para verem como fica. É só abrir no celular: ${link}`,
      ])
    : sorteio([
        `Este é um exemplo de cardápio de ${t.singular} para vocês verem como funciona. Basta abrir no celular e tocar em um prato: ${link}`,
        `Veja um exemplo de como funciona, é só abrir no celular e tocar em um prato: ${link}`,
        `Deixo aqui um exemplo de cardápio de ${t.singular}, para vocês verem na prática: ${link}`,
      ]);
  const pergunta = lead.demo
    ? sorteio(["Ficou parecido com o de vocês?", "O que achou?"])
    : sorteio(["O que achou? Se gostar, eu monto o de vocês.", "Quer que eu monte o de vocês?", "Posso montar o de vocês, com os pratos da casa?"]);
  return [b1, `${fraseLink}\n\n${pergunta} ${saida()}`];
}

// Follow-up: algo novo, curto, sem link.
export function followupPronto(config, lead, n = 0, mandouLink = true) {
  const t = tipoDe(lead.nicho);
  const abre = sorteio([`${periodo(lead.fuso || config.fuso_horario)}!`, "Olá!", `${periodo(lead.fuso || config.fuso_horario)}, tudo bem?`]);
  const corpo = sorteio([
    ...(mandouLink ? ["Passando para saber se conseguiu ver o exemplo que mandei. Se quiser, monto o cardápio de vocês com os pratos da casa, para verem antes de decidir."] : []),
    "Uma coisa que não comentei: qualquer mudança de preço ou prato eu faço por mensagem, sem custo e sem reimprimir nada. Quer que eu monte o cardápio de vocês para verem como fica?",
    "Só complementando: o cardápio também tem botões para o cliente chamar o garçom e pedir a conta pelo celular, o que ajuda muito no horário cheio. Posso montar o de vocês, sem compromisso?",
    `Para ${t.plural}, o maior ganho é no horário cheio: o cliente pede pelo celular sem esperar o garçom. Faz sentido eu montar o de vocês para verem?`,
    "Sei que a rotina é corrida, então serei breve: eu faço tudo, vocês só conferem os preços. O cardápio fica pronto no mesmo dia. Posso montar o de vocês?",
  ]);
  const fim = n > 0 ? " Se não for o momento, prometo não insistir." : ` ${saida()}`;
  return [`${abre} ${corpo}${fim}`];
}

// ---------- sites ----------
// Marca da época do cardápio não serve para vender site: nesse caso ele se apresenta só pelo nome.
const marcaDeSite = (config) => (/mesa\s*digital/i.test(config.vendedor?.empresa || "") ? "" : config.vendedor?.empresa || "");
function apresentacaoSite(config) {
  const nome = config.vendedor?.nome || "";
  const marca = marcaDeSite(config);
  const opcoes = [`meu nome é ${nome}`, `aqui é o ${nome}`, `me chamo ${nome}`];
  if (marca) opcoes.push(`meu nome é ${nome}, da ${marca}`, `aqui é o ${nome}, da ${marca}`, `sou o ${nome}, da ${marca}`);
  return sorteio(opcoes);
}

// "4.9" -> "4,9"; tira ponto final
const ganchoLimpo = (g) => semPonto(g).replace(/(\d)\.(\d)/g, "$1,$2");
// O gancho pode vir como frase ("vocês têm nota 4,9 no Google") ou como detalhe solto ("nota 4,9 no Google").
const ganchoEhFrase = (g) => /^(voc[eê]s|o |a |os |as |a equipe|o trabalho|o atendimento|a casa|o espa[çc]o)/i.test(g);

function elogioSite(lead) {
  const g = ganchoLimpo(lead.gancho);
  if (!g) return sorteio(["Vi o trabalho de vocês e gostei muito do que encontrei.", "Pelo que vi, vocês fazem um trabalho muito caprichado."]);
  const nota = g.match(/nota\s*(\d,\d)/i);
  if (nota) {
    const av = g.match(/(\d[\d.]*)\s*\+?\s*avalia/i);
    return sorteio([
      `Vi que vocês têm nota ${nota[1]} no Google${av ? `, com mais de ${av[1]} avaliações` : ""}. Isso mostra um trabalho muito bem feito.`,
      `Nota ${nota[1]} no Google${av ? ` com mais de ${av[1]} avaliações` : ""} não é por acaso: dá para ver o cuidado de vocês com os clientes.`,
      `Parabéns pela nota ${nota[1]} no Google${av ? ` e pelas mais de ${av[1]} avaliações` : ""}. Isso é fruto de muito trabalho.`,
    ]);
  }
  if (ganchoEhFrase(g)) return sorteio([`Vi que ${g}. Parabéns pelo trabalho.`, `Vi que ${g}, e isso chamou minha atenção.`]);
  return sorteio([
    `Vi o trabalho de vocês e chamou minha atenção: ${g}.`,
    `Parabéns pelo trabalho de vocês, em especial por isto: ${g}.`,
    `O que me chamou a atenção em vocês foi isto: ${g}.`,
  ]);
}

// ---------- primeira mensagem de SITES ----------
// Uma mensagem só, curta, no estilo de quem escreve à mão: elogio real → o problema (quem pesquisa no
// Google não acha a empresa, vai para o concorrente ou acha que ela é menor do que é) → como o site
// resolve, em uma frase → pede PERMISSÃO para mostrar a prévia. Sem link (mensagem com link para quem
// não te conhece parece spam); a prévia vai quando a pessoa responder.

// "Patrícia Marques (Psicóloga clínica)" -> "Patrícia Marques"; "Barbearia X - Centro" -> "Barbearia X"
export function nomeCurto(nome) {
  let n = String(nome || "").replace(/\s*[\(\[].*?[\)\]]\s*/g, " ").split(/\s+[-|–—]\s+|\s*\|\s*/)[0].replace(/\s+/g, " ").trim();
  if (n.length > 42) n = n.split(" ").slice(0, 4).join(" ");
  return n || String(nome || "").trim();
}
// profissional que atende em nome próprio (psicóloga, nutricionista...): fala com a pessoa, no singular
const LIBERAIS = /psic|nutri|personal|fot[óo]graf|advoca|advogad|fisio|dentist|m[ée]dic|terapeut|coach|tatua/i;
const EMPRESA = /cl[ií]nica|consult[óo]rio|studio|est[úu]dio|espa[çc]o|instituto|centro|escrit[óo]rio|advogados|associados|ltda|odonto|&|grupo|equipe|academia|barbearia|sal[ãa]o|pet|oficina|loja|ateli/i;
export function pessoaDe(lead) {
  const n = nomeCurto(lead.nome);
  if (!LIBERAIS.test(lead.nicho || "") || EMPRESA.test(n)) return null;
  const palavras = n.replace(/^(dra?\.?|doutora?|psic[óo]log[ao]|nutricionista|personal)\s+/i, "").split(" ");
  const primeiro = palavras[0] || "";
  return /^[A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-záéíóúâêôãõç]{2,}$/.test(primeiro) && palavras.length >= 2 ? primeiro : null;
}

function elogioCurto(lead, empresa, voce) {
  const g = ganchoLimpo(lead.gancho);
  const nota = g.match(/nota\s*(\d,\d)/i);
  if (nota) {
    const av = g.match(/(\d[\d.]*)\s*\+?\s*avalia/i);
    return sorteio([
      `vi que ${voce ? "você tem" : "vocês têm"} nota ${nota[1]} no Google${av ? ` com mais de ${av[1]} avaliações` : ""}, parabéns pelo trabalho`,
      `vi a nota ${nota[1]} ${voce ? "que você tem" : "da " + empresa} no Google${av ? `, com mais de ${av[1]} avaliações` : ""}, e curti muito`,
    ]);
  }
  if (g && ganchoEhFrase(g) && g.length <= 110) return `vi que ${voce ? g.replace(/^voc[eê]s\s+(t[eê]m|s[ãa]o|fazem|oferecem|atendem|trabalham)/i, (m, v) => "você " + ({ "têm": "tem", "tem": "tem", "são": "é", "sao": "é", "fazem": "faz", "oferecem": "oferece", "atendem": "atende", "trabalham": "trabalha" }[v.toLowerCase()] || v)) : g} ${/trabalho/i.test(g) ? ", parabéns" : ", parabéns pelo trabalho"}`;
  return voce ? `vi o seu perfil e curti muito o seu trabalho` : `vi o perfil da ${empresa} e curti muito o trabalho de vocês`;
}

// como chamar os clientes de cada ramo
function clientesDe(nicho) {
  const n = String(nicho || "").toLowerCase();
  if (/dentist|cl[ií]nica m[ée]dica|fisio|psic|nutri|m[ée]dic/.test(n)) return "pacientes";
  if (/academia|personal|escola|idiomas|curso/.test(n)) return "alunos";
  return "clientes";
}

// Primeira mensagem de SITES, no modelo de referência do dono:
//   Olá, tudo bem?
//   Me chamo Gustavo. Pesquisando <ramo> em <cidade>, vi que <empresa> tem 4,8 estrelas e 158 avaliações
//   no Google. Parabéns, isso não é fácil de conquistar!
//   Fiquei curioso: hoje os <clientes> novos chegam mais por indicação ou pela internet?
//   Pergunto porque trabalho com sites pra negócios da região e fiz um rascunho pra vocês. Se tiver
//   curiosidade, te mando o link.
// Sem link (vai quando a pessoa responde). As variações mudam pouco, para medir qual responde mais.
export function abordagemSiteCompleta(config, lead, estrutura) {
  const e = Number(estrutura) || 0;
  const empresa = nomeCurto(lead.nome);
  const pessoa = pessoaDe(lead);
  const nomeEu = config.vendedor?.nome || "";
  const cidade = String(lead.cidade || "").split(/[\/(]/)[0].trim();
  const ramo = String(lead.nicho || "").toLowerCase() || "empresas";
  const clientes = clientesDe(lead.nicho);
  const vcs = pessoa ? "você" : "vocês";

  // a prova real: nota e avaliações (dos campos da busca ou do gancho)
  const g = ganchoLimpo(lead.gancho);
  const nota = String(lead.nota_google || g.match(/nota\s*(\d[,.]\d)/i)?.[1] || "").replace(".", ",");
  const av = String(lead.avaliacoes || g.match(/(\d[\d.]*)\s*\+?\s*avalia/i)?.[1] || "").replace(/\D/g, "");
  const quem = pessoa ? "o seu trabalho" : empresa;
  let vi;
  if (nota && Number(av) >= 5) {
    vi = `vi que ${pessoa ? "você tem" : `${empresa} tem`} ${nota} estrelas e ${av} avaliações no Google. ${sorteio(["Parabéns, isso não é fácil de conquistar!", "Parabéns, isso é fruto de muito trabalho!", "Parabéns, isso não é fácil de conquistar!"])}`;
  } else if (nota) {
    vi = `vi que ${pessoa ? "você tem" : `${empresa} tem`} ${nota} estrelas no Google. Parabéns, isso não é fácil de conquistar!`;
  } else if (g && ganchoEhFrase(g) && g.length <= 110) {
    vi = `encontrei ${pessoa ? "o seu perfil" : empresa} e vi que ${g}. Parabéns pelo trabalho!`;
  } else {
    vi = `encontrei ${pessoa ? "o seu perfil" : empresa} e gostei muito do ${pessoa ? "seu trabalho" : "trabalho de vocês"}. Parabéns!`;
  }
  vi = vi.replace(/\s+([,.!?])/g, "$1");

  const ola = pessoa ? sorteio([`Olá, ${pessoa}, tudo bem?`, `Oi, ${pessoa}, tudo bem?`]) : sorteio(["Olá, tudo bem?", "Oi, tudo bem?"]);
  const intro = nomeEu ? `Me chamo ${nomeEu}. ` : "";
  const pergunta = [
    `Fiquei curioso: hoje os ${clientes} novos chegam mais por indicação ou pela internet?`,
    `Fiquei curioso: hoje os ${clientes} novos chegam mais por indicação ou pela internet?`,
    `Fiquei curioso: hoje a maioria dos ${clientes} novos chega por indicação ou pela internet?`,
    `Fiquei curioso: como os ${clientes} novos costumam encontrar ${vcs} hoje, mais por indicação ou pela internet?`,
    `Fiquei curioso: hoje os ${clientes} novos chegam mais por indicação ou pela internet?`,
    `Fiquei curioso: hoje os ${clientes} novos chegam mais pelo boca a boca ou pela internet?`,
  ][e % 6];
  const rascunho = lead.demo
    ? [
        `Pergunto porque trabalho com sites pra negócios da região e fiz um rascunho pra ${vcs}. Se tiver curiosidade, te mando o link.`,
        `Pergunto porque trabalho com sites pra negócios da região e já fiz um rascunho do site ${pessoa ? "com o seu nome" : `da ${empresa}`}. Se tiver curiosidade, te mando o link.`,
      ][Math.floor(e / 3) % 2]
    : `Pergunto porque trabalho com sites pra negócios da região e tenho uma ideia pra ${vcs}. Se tiver curiosidade, te explico rapidinho.`;
  return [`${ola}\n${intro}Pesquisando ${ramo} em ${cidade}, ${vi}\n${pergunta}\n${rascunho}`.replace(/[ \t]+/g, " ")];
}

// ---------- fluxo em 3 passos (atual) ----------
// 1) só um cumprimento ("Oi, tudo bem?");
// 2) quando a pessoa responde: "me chamo Gustavo, trabalho na Presença Web, faço sites para <ramo>;
//    vi que vocês ainda não têm site e fiz um pra vocês, quer ver?" (escrito pelo Claude, humanizado);
// 3) quando ela aceita: o link da prévia.
export const marcaDe = (config) => String(config.vendedor?.marca || "Presença Web").trim();

// "clínica veterinária" -> "clínicas veterinárias"; "salão de beleza" -> "salões de beleza"
const NAO_PLURALIZA = /^(auto|pet|personal|self|home|moto|bar|spa|nail|lash|design)$/i;
function pluralPalavra(w) {
  if (NAO_PLURALIZA.test(w) || w.length < 3) return w;
  if (/ão$/.test(w)) return w.replace(/ão$/, "ões");
  if (/[aeiouáéíóúâêô]$/i.test(w)) return w + "s";
  if (/m$/.test(w)) return w.replace(/m$/, "ns");
  if (/(trainer|designer|center|shop|studio|buffet|food|truck)$/i.test(w)) return w + "s";
  if (/[aeiou]l$/i.test(w)) return w.replace(/l$/, "is");
  if (/[rz]$/i.test(w)) return w + "es";
  if (/s$/i.test(w)) return w;
  return w + "s";
}
export function ramoNoPlural(nicho) {
  const n = String(nicho || "").toLowerCase().trim();
  if (!n) return "empresas da região";
  const m = n.match(/^(.*?)(\s+(?:de|do|da|dos|das|para|pra|e)\s+.*)?$/);
  const cabeca = m[1].split(/\s+/).map(pluralPalavra).join(" ");
  return cabeca + (m[2] || "");
}

export function abordagemSite(config, lead, estrutura) {
  const e = Number(estrutura) || 0;
  const pessoa = pessoaDe(lead);
  const per = periodo(lead.fuso || config.fuso_horario).toLowerCase();
  const opcoes = pessoa
    ? [`Oi, ${pessoa}, tudo bem?`, `Olá, ${pessoa}, tudo bem?`, `Oi, ${pessoa}, ${per}! Tudo bem?`]
    : ["Oi, tudo bem?", "Olá, tudo bem?", `Oi, ${per}! Tudo bem?`, `Olá, ${per}! Tudo bem?`, "Oi! Tudo bem?", `${per.charAt(0).toUpperCase() + per.slice(1)}! Tudo bem?`];
  return [opcoes[e % opcoes.length]];
}

// a apresentação (passo 2) já foi feita nesta conversa? (conversas antigas, com a primeira mensagem completa, contam como sim)
export function jaSeApresentou(config, historico) {
  const marca = marcaDe(config).toLowerCase();
  return historico.some((m) => m.de === "eu" && (m.texto.toLowerCase().includes(marca) || /Fiquei curioso|Me chamo|me chamo/.test(m.texto)));
}

// follow-up de quem não respondeu ao "Oi, tudo bem?": a apresentação completa, perguntando se quer ver o site
export function apresentacaoInicial(config, lead) {
  const pessoa = pessoaDe(lead);
  const empresa = nomeCurto(lead.nome);
  const nome = config.vendedor?.nome || "Gustavo";
  const marca = marcaDe(config);
  const ramo = ramoNoPlural(lead.nicho);
  const temSite = lead.site && !/^(n[ãa]o|sem|-)/i.test(String(lead.tem_site || ""));
  const vi = temSite
    ? `Vi o site ${pessoa ? "que você tem" : `da ${empresa}`} e acho que dá pra deixar ele bem mais completo`
    : `Vi que ${pessoa ? "você ainda não tem" : `a ${empresa} ainda não tem`} site`;
  const oferta = lead.demo
    ? sorteio([`então tomei a liberdade de fazer um ${pessoa ? "pra você" : "pra vocês"}. Quer ver como ficou?`, `e fiz um ${pessoa ? "com o seu nome" : "com o nome de vocês"} pra mostrar como ficaria. Quer ver?`])
    : `e tive uma ideia de como ficaria ${pessoa ? "o seu" : "o de vocês"}. Posso te mostrar?`;
  return [`Oi! Me chamo ${nome} e trabalho na ${marca}, fazendo sites pra ${ramo}. ${vi}, ${oferta}`];
}

// Follow-up: curto, um argumento por vez, sempre terminando com uma pergunta fácil de responder.
// O primeiro (se a prévia ainda não foi mandada) já entrega a prévia: valor antes de pedir de novo.
export function followupSite(config, lead, n = 0, mandouLink = true, apresentou = true) {
  if (!apresentou) return apresentacaoInicial(config, lead);
  const a = argumentoDe(lead);
  const empresa = nomeCurto(lead.nome);
  const pessoa = pessoaDe(lead);
  const per = periodo(lead.fuso || config.fuso_horario);
  const abre = pessoa ? sorteio([`${per}, ${pessoa}!`, `Oi, ${pessoa}!`]) : sorteio([`${per}!`, "Oi!", `${per}, tudo bem?`]);
  const vcs = pessoa ? "você" : "vocês";
  const zap = pessoa ? "seu WhatsApp" : "WhatsApp de vocês";
  const ver = lead.demo ? (mandouLink ? "Conseguiu abrir a prévia que te mandei?" : `Quer ver como ficaria o ${pessoa ? "seu" : "de vocês"}?`) : "Faz sentido conversarmos?";
  if (!mandouLink && lead.demo && (Number(n) || 0) <= 1)
    return [`${abre} Para facilitar, já deixei pronta a prévia do site ${pessoa ? "com o seu nome" : `da ${empresa}`}: ${lead.demo}\nDá uma olhada quando puder e me diz o que achou?${pessoa ? "" : " Se o responsável for outra pessoa, pode repassar para ele."}`];
  const angulos = [
    `${abre} Só retomando: hoje quem pesquisa "${a.busca}" no Google encontra os concorrentes e não encontra ${pessoa ? "você" : `a ${empresa}`}. Um site simples resolve isso e leva o cliente direto para o ${zap}. Faz sentido conversarmos?`,
    `${abre} Pensa assim: ${a.valor}. Como o site é pagamento único, sem mensalidade, um cliente novo já paga o investimento. ${ver}`,
    `${abre} Sei que a rotina é corrida, por isso eu faço tudo: ${vcs} me ${pessoa ? "manda" : "mandam"} as fotos e as informações por aqui e o site fica pronto no mesmo dia. ${lead.demo ? (mandouLink ? "O que achou da prévia?" : "Posso te mostrar como ficaria?") : "Faz sentido para vocês?"}`,
    `${abre} Quem pesquisa no Google antes de contratar confia mais em quem tem site, e é ele que leva esse cliente até o ${zap}. ${mandouLink && lead.demo ? "A prévia que te mandei continua no ar. O que achou?" : lead.demo ? "Posso te mandar a prévia que montei?" : "Posso te explicar como funciona?"}`,
  ];
  const semente = [...String(lead.nome || "")].reduce((t, c) => t + c.charCodeAt(0), 0);
  return [angulos[(semente + (Number(n) || 0)) % angulos.length].replace(/\s+([,.?!])/g, "$1")];
}
