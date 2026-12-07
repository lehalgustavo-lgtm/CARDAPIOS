// Primeira mensagem e follow-up montados aqui, sem IA (não gastam nada do plano Claude).
// Cada mensagem sorteia peças diferentes (saudação, apresentação, benefício, convite, saída),
// então quase nenhuma sai igual à outra. O Claude só entra quando o restaurante responde.
const sorteio = (l) => l[Math.floor(Math.random() * l.length)];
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
// Pergunta pelo responsável, valoriza o trabalho da empresa e já mostra a prévia do site (sem oferecer "saída").
export function abordagemSite(config, lead, estrutura, comLink) {
  const fuso = lead.fuso || config.fuso_horario;
  const ola = `${saudacao(fuso)} ${maiuscula(apresentacao(config))}.`;
  const cidade = String(lead.cidade || "").split(/[\/(]/)[0].trim();
  const g = semPonto(lead.gancho);
  const elogio = g
    ? sorteio([
        `Vi o trabalho de vocês e chamou minha atenção: ${g}.`,
        `${cidade ? `Pesquisando empresas em ${cidade}, ` : ""}o trabalho de vocês se destacou: ${g}.`,
        `Dá para ver que vocês fazem um trabalho caprichado: ${g}.`,
        `Parabéns pelo trabalho de vocês: ${g}.`,
      ]).replace(/^./, (c) => c.toUpperCase())
    : sorteio(["Vi o trabalho de vocês e gostei muito do que encontrei.", "Dá para ver que vocês fazem um trabalho caprichado."]);
  const faco = sorteio([
    "Eu crio sites profissionais para empresas.",
    "Eu faço sites profissionais para empresas da região.",
    "Trabalho criando sites profissionais para empresas.",
  ]);
  const valor = sorteio([
    "Um trabalho desse merece ser encontrado por quem procura no Google.",
    "Quem faz um trabalho bom assim precisa aparecer para quem pesquisa na internet.",
    "Hoje quem pesquisa e não encontra um site acaba chamando o concorrente, e vocês merecem esses clientes.",
    "Notei que vocês ainda não têm um site, e um trabalho desse merece uma vitrine à altura.",
  ]);
  const responsavel = sorteio([
    "Estou falando com o responsável pela empresa?",
    "Você é o responsável pela empresa?",
    "Com quem eu falo sobre a divulgação da empresa?",
    "Posso falar com o responsável pela empresa para mostrar?",
  ]);
  const ordem = {
    0: [ola, faco, elogio, valor],
    1: [ola, elogio, faco, valor],
    2: [ola, faco, valor],
    3: [ola, elogio, valor],
    4: [ola, faco, elogio],
    5: [ola, elogio, faco],
  }[estrutura] ?? [ola, faco, elogio, valor];
  const b1 = ordem.join(" ");
  const link = lead.demo;
  if (!comLink || !link) {
    return [`${b1} Gostaria de mostrar como ficaria o site de vocês. ${responsavel}`];
  }
  const fraseLink = sorteio([
    `Montei uma prévia do site de vocês, com o nome e o WhatsApp da empresa, para você ver como fica: ${link}`,
    `Já deixei pronta uma prévia de como ficaria o site de vocês: ${link}`,
    `Fiz uma prévia do site de vocês para você ver na prática, é só abrir: ${link}`,
  ]);
  return [b1, `${fraseLink}\n\n${responsavel}`];
}

export function followupSite(config, lead, n = 0, mandouLink = true) {
  const per = periodo(lead.fuso || config.fuso_horario);
  const abre = sorteio([`${per}!`, "Olá!", `${per}, tudo bem?`]);
  const corpo = sorteio([
    ...(mandouLink ? ["Passando para saber se o responsável conseguiu ver a prévia do site que montei para vocês. Eu ajusto tudo com as informações e fotos de vocês, e fica pronto no mesmo dia. Quem é a melhor pessoa para eu conversar?"] : []),
    "Uma informação que não comentei: o site é pagamento único, sem mensalidade, e eu cuido de tudo. Você é o responsável pela empresa, ou pode me indicar quem é?",
    "Hoje, quando alguém pesquisa vocês no Google, encontra um site com os serviços e o WhatsApp? Foi por isso que pensei em vocês. Posso mostrar ao responsável como fica?",
    "Sei que a rotina é corrida, então serei breve: vocês me mandam as fotos e informações e eu deixo o site pronto no mesmo dia. Posso falar com o responsável pela empresa?",
  ]);
  const fim = n > 0 ? (mandouLink ? " O link da prévia continua disponível." : "") : "";
  return [`${abre} ${corpo}${fim}`];
}
