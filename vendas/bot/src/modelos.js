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

// Primeira mensagem: quem é + elogio real → o problema da empresa e por que perde clientes →
// como o site traz esses clientes → por que vira dinheiro → prévia + pergunta pelo responsável.
// Sem oferecer "saída".
export function abordagemSite(config, lead, estrutura, comLink) {
  const fuso = lead.fuso || config.fuso_horario;
  const a = argumentoDe(lead);
  const ola = `${saudacao(fuso)} ${maiuscula(apresentacaoSite(config))}.`;
  const elogio = elogioSite(lead);
  const faco = sorteio([
    "Eu crio sites profissionais para empresas.",
    "Eu faço sites profissionais para empresas.",
    "Trabalho criando sites profissionais para empresas.",
  ]);
  const e = Number(estrutura) || 0;
  // 1º balão: apresentação e elogio (a ordem muda)
  const b1 = (e % 2 ? [ola, elogio, faco] : [ola, faco, elogio]).join(" ");
  // 2º balão: o problema e como ele faz perder clientes (3 jeitos de abrir)
  const cena = maiuscula(a.momento) + ".";
  const problema = [
    `${problemaDe(lead, /nota\s*\d/i.test(elogio))} E isso pesa, porque ${a.momento}.`,
    `Uma pergunta: quando alguém pesquisa "${a.busca}" no Google, encontra o site de vocês? ${a.nota ? `${/nota\s*\d/i.test(elogio) ? "Mesmo com essa nota" : `Mesmo com nota ${a.nota} no Google`}, a resposta hoje é não: ainda não existe um site de vocês para o cliente ver os serviços e chamar no WhatsApp.` : "Hoje a resposta é não."} ${cena} Esse cliente está procurando exatamente o que vocês fazem, e acaba indo para outro.`,
    `${cena} Hoje, quem faz essa pesquisa em ${a.cidade} não encontra um site de vocês${a.nota && !/nota\s*\d/i.test(elogio) ? `, mesmo com a nota ${a.nota} no Google` : ""}, e esse cliente vai para quem aparece.`,
  ][Math.floor(e / 2) % 3];
  const como = sorteio([
    "O site resolve isso: ele é preparado para o Google, mostra os serviços, o endereço e as avaliações, e cada botão abre o WhatsApp de vocês com a mensagem pronta. A pessoa pesquisa, vê que vocês são bons e chama na hora.",
    "É isso que o site resolve: ele é preparado para o Google e mostra os serviços, o endereço e as avaliações. Com um toque, o cliente cai no WhatsApp de vocês com a mensagem pronta, em vez de chamar o concorrente.",
    "Com o site, vocês passam a ter uma vitrine aberta 24 horas: preparada para o Google, com os serviços, o endereço e um botão que leva o cliente direto para o WhatsApp de vocês, com a mensagem pronta.",
  ]);
  const b2 = `${problema}\n\n${como}`;
  // 3º balão: dinheiro + prévia + responsável
  const ganho = sorteio([
    `E a conta é simples: ${a.valor}. O site é pagamento único, sem mensalidade, então basta um cliente novo para ele se pagar. Todo cliente depois disso é lucro.`,
    `Pensa no retorno: ${a.valor}. Como o site é pagamento único, sem mensalidade, um único cliente novo já paga o investimento, e o resto vira lucro para vocês.`,
  ]);
  const responsavel = sorteio([
    "Estou falando com o responsável pela empresa?",
    "Você é o responsável pela empresa?",
    "Consigo falar com o responsável pela empresa?",
  ]);
  const link = lead.demo;
  const nome = String(lead.nome || "").trim();
  if (!comLink || !link) return [b1, b2, `${ganho}\n\nPosso mostrar como ficaria o site de vocês? ${responsavel}`];
  const fraseLink = sorteio([
    `Para você ver na prática, montei uma prévia do site de vocês, já com o nome ${nome} e o WhatsApp da empresa: ${link}`,
    `Já deixei pronta uma prévia do site de vocês, para você ver como fica: ${link}`,
    `Fiz uma prévia do site de vocês, com o nome ${nome}, para você ver na prática: ${link}`,
  ]);
  return [b1, b2, `${ganho}\n\n${fraseLink}\n\n${responsavel}`];
}

// Follow-up: cada um traz UM argumento novo e bem explicado (na ordem), sempre ligado ao problema da empresa.
export function followupSite(config, lead, n = 0, mandouLink = true) {
  const a = argumentoDe(lead);
  const per = periodo(lead.fuso || config.fuso_horario);
  const abre = sorteio([`${per}!`, "Olá!", `${per}, tudo bem?`]);
  const quem = sorteio(["Você é o responsável pela empresa?", "Consigo falar com o responsável pela empresa?", "Posso falar com o responsável pela empresa?"]);
  const angulos = [
    // 1) a cena de busca e o cliente perdido
    `Fiquei pensando em vocês: ${a.momento}. Sem site, esse cliente está procurando exatamente o que vocês fazem e não encontra vocês. É esse cliente que o site traz.${mandouLink ? " A prévia que montei mostra como ficaria." : ""} ${quem}`,
    // 2) a conta do dinheiro
    `Uma conta rápida: ${a.valor}. O site é pagamento único, sem mensalidade, então basta UM cliente novo para ele se pagar. Do segundo em diante, é dinheiro a mais no caixa de vocês. ${quem}`,
    // 3) como funciona na prática (o caminho até o WhatsApp)
    `Explicando melhor como o site traz cliente: a pessoa pesquisa "${a.busca}", encontra o site de vocês, vê os serviços${a.nota ? `, a nota ${a.nota} no Google` : ""} e o endereço, e com um toque já cai no WhatsApp de vocês com a mensagem pronta. E funciona 24 horas, inclusive quando vocês estão fechados. ${quem}`,
    // 4) confiança e facilidade
    `Hoje o cliente pesquisa antes de escolher, e quem tem site passa mais confiança do que quem só tem rede social. Para vocês não dá trabalho nenhum: me mandam as fotos e as informações, e eu deixo o site pronto no mesmo dia. ${quem}`,
  ];
  // cada empresa começa num ângulo diferente (fixo pelo nome) e os próximos follow-ups seguem a ordem
  const semente = [...String(lead.nome || "")].reduce((t, c) => t + c.charCodeAt(0), 0);
  const corpo = angulos[(semente + (Number(n) || 0)) % angulos.length];
  return [`${abre} ${corpo}`];
}
