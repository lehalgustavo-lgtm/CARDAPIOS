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

export function abordagemSite(config, lead, estrutura) {
  const fuso = lead.fuso || config.fuso_horario;
  const a = argumentoDe(lead);
  const empresa = nomeCurto(lead.nome);
  const pessoa = pessoaDe(lead);
  const v = pessoa
    ? { vcs: "você", tem: "tem", de: "seu", da: `o seu trabalho`, deVcs: "seu", aparece: "você aparece", fica: "você fica" }
    : { vcs: "vocês", tem: "têm", de: "de vocês", da: `a ${empresa}`, deVcs: "de vocês", aparece: `a ${empresa} aparece`, fica: "vocês ficam" };
  const per = periodo(fuso);
  const oi = pessoa
    ? sorteio([`Oi, ${pessoa}, tudo bem?`, `Olá, ${pessoa}, tudo bem?`, `${per}, ${pessoa}! Tudo bem?`])
    : sorteio(["Oi, tudo bem?", "Olá, tudo bem?", `${per}, tudo bem?`, `${per}! Tudo bem?`]);
  const eu = (() => {
    const nome = config.vendedor?.nome || "";
    const marca = marcaDeSite(config);
    return nome ? sorteio([`Aqui é o ${nome}${marca ? `, da ${marca}` : ""}.`, `Meu nome é ${nome}${marca ? `, da ${marca}` : ""}.`]) : "";
  })();
  const elogio = maiuscula(elogioCurto(lead, empresa, !!pessoa));
  const temNota = /nota\s*\d/i.test(elogio);
  const comPrevia = Boolean(lead.demo);
  // o pedido de permissão (com prévia pronta, oferece a prévia)
  // sem link na primeira mensagem: com prévia pronta, oferece a prévia; sem prévia, pede para explicar.
  // O link vai quando a pessoa responder (ou no 1º follow-up).
  // pergunta pelo responsável (empresa) junto com a oferta da prévia; com profissional que atende em
  // nome próprio, fala direto com ela/ele
  const pedir = pessoa
    ? comPrevia
      ? sorteio([
          `Inclusive já montei uma prévia do site com o seu nome para você ver como ficaria. Posso te mandar?`,
          `Posso te mostrar em 2 minutos como ficaria? Já deixei uma prévia pronta com o seu nome.`,
        ])
      : sorteio([`Posso te explicar em 2 minutos como funciona?`, `Faz sentido eu te explicar rapidamente como funciona?`])
    : comPrevia
      ? sorteio([
          `Já deixei pronta uma prévia de como ficaria o site de vocês. Estou falando com o responsável pela ${empresa}? Se for, te mando agora para dar uma olhada.`,
          `Inclusive já montei uma prévia do site da ${empresa} para mostrar como ficaria. Você é o responsável pela empresa? Se for, te mando agora.`,
          `Consigo falar com o responsável pela ${empresa}? Já deixei uma prévia do site pronta e queria mostrar como ficaria.`,
        ])
      : sorteio([
          `Estou falando com o responsável pela ${empresa}? Queria te explicar em 2 minutos como um site simples transforma essas pesquisas em pedidos no WhatsApp de vocês.`,
          `Você é o responsável pela ${empresa}? Se for, te explico rapidamente como funciona.`,
          `Consigo falar com o responsável pela ${empresa}? Queria mostrar como um site resolve isso, leva 2 minutos.`,
        ]);
  const busca = `"${a.busca}"`;
  const textos = [
    // 0) elogio → não tem site → concorrente → permissão (como o seu modelo 1)
    `${oi} ${elogio}. Percebi que ${v.vcs} ainda não ${v.tem} um site próprio, e hoje muita gente pesquisa no Google antes de fechar e acaba indo no concorrente que aparece primeiro. ${pedir}`,
    // 1) perda de oportunidade e credibilidade (como o seu modelo 2)
    `${oi} Quando um cliente pesquisa ${busca} no Google e ${pessoa ? `não encontra um site com o seu nome, ele costuma confiar menos e escolher outro profissional que aparece com tudo organizado${a.nota && !temNota ? `, mesmo você tendo nota ${a.nota} no Google` : ""}` : `não encontra um site claro da ${empresa}, ele costuma achar que a empresa é menor ou menos estruturada do que realmente é${a.nota && !temNota ? `, mesmo com a nota ${a.nota} no Google` : ""}`}. Eu ajudo negócios locais a ter uma vitrine profissional, que passa confiança e leva o cliente direto para o WhatsApp. ${pedir}`,
    // 2) apresentação → elogio → o cliente que vai para o concorrente
    `${oi} ${eu} ${elogio}. Notei só uma coisa: quem procura ${busca} no Google não encontra um site ${v.de}, e esse cliente acaba fechando com quem aparece primeiro. ${pedir}`,
    // 3) pergunta que faz pensar
    `${oi} ${elogio}. Uma pergunta rápida: quando alguém pesquisa ${busca} no Google, encontra ${pessoa ? "você" : `a ${empresa}`}? Sem site próprio, a maioria desses clientes acaba indo para o concorrente. ${pedir}`,
    // 4) Instagram não basta (ou a confiança de quem pesquisa)
    lead.instagram
      ? `${oi} ${elogio}. O Instagram funciona muito bem para quem já ${pessoa ? "te segue" : "segue vocês"}, mas quem pesquisa no Google antes de contratar não encontra um site ${v.de} e acaba escolhendo outro. ${pedir}`
      : `${oi} ${eu} ${elogio}. Hoje quase todo mundo pesquisa no Google antes de contratar, e quem não tem site passa menos confiança e perde esse cliente para o concorrente. ${pedir}`,
    // 5) o site como vendedor 24 horas
    `${oi} ${elogio}. Percebi que ${v.vcs} ainda não ${v.tem} site, e é por ele que muita gente decide quem chamar: pesquisa ${busca}, vê os serviços, as avaliações e chama no WhatsApp, inclusive à noite e no fim de semana. ${pedir}`,
  ];
  return [textos[(Number(estrutura) || 0) % textos.length].replace(/[ \t]+/g, " ").replace(/ +([,.?!])/g, "$1").replace(/ *\n */g, "\n").trim()];
}

// Follow-up: curto, um argumento por vez, sempre terminando com uma pergunta fácil de responder.
// O primeiro (se a prévia ainda não foi mandada) já entrega a prévia: valor antes de pedir de novo.
export function followupSite(config, lead, n = 0, mandouLink = true) {
  const a = argumentoDe(lead);
  const empresa = nomeCurto(lead.nome);
  const pessoa = pessoaDe(lead);
  const per = periodo(lead.fuso || config.fuso_horario);
  const abre = pessoa ? sorteio([`${per}, ${pessoa}!`, `Oi, ${pessoa}!`]) : sorteio([`${per}!`, "Oi!", `${per}, tudo bem?`]);
  const vcs = pessoa ? "você" : "vocês";
  const zap = pessoa ? "seu WhatsApp" : "WhatsApp de vocês";
  const ver = lead.demo ? (mandouLink ? "Conseguiu abrir a prévia que te mandei?" : `Quer ver como ficaria o ${pessoa ? "seu" : "de vocês"}?`) : "Faz sentido conversarmos?";
  if (!mandouLink && lead.demo && (Number(n) || 0) === 0)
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
