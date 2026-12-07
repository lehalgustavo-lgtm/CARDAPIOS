// Argumentos de venda por tipo de negócio: o problema que a empresa tem sem site, por que isso faz
// perder clientes, como o site traz esses clientes e por que isso vira dinheiro.
// Tudo é raciocínio sobre como as pessoas compram (sem números inventados, sem promessa de resultado).
//   busca:   o que o cliente digita no Google ({cidade} é trocado pela cidade do lead)
//   momento: a cena em que o cliente procura e escolhe
//   valor:   por que UM cliente novo já vale o site
const A = (busca, momento, valor) => ({ busca, momento, valor });
export const ARGUMENTOS = {
  "barbearia": A("barbearia em {cidade}", "quem acabou de chegar no bairro, ou cansou do barbeiro de sempre, pesquisa no Google e marca na barbearia que mostra os serviços e deixa agendar pelo WhatsApp na hora", "um cliente que gosta do corte volta todo mês, o ano inteiro, e ainda traz os amigos"),
  "salão de beleza": A("salão de beleza em {cidade}", "antes de marcar com alguém novo, a cliente pesquisa, quer ver os serviços e o trabalho, e marca onde consegue ver tudo e chamar no WhatsApp", "uma cliente fiel volta todo mês e indica as amigas"),
  "clínica de estética": A("clínica de estética em {cidade}", "quem procura um tratamento pesquisa bastante antes de escolher e fecha com quem passa mais confiança", "um tratamento costuma ter várias sessões, então um único cliente novo já vale muito"),
  "dentista": A("dentista em {cidade}", "o paciente novo pesquisa no Google, compara as opções e marca com quem mostra os tratamentos e deixa chamar no WhatsApp na hora", "um paciente bem atendido fica anos com o mesmo dentista e traz a família"),
  "clínica médica": A("clínica médica em {cidade}", "quem precisa de consulta pesquisa no Google e marca onde vê as especialidades e consegue agendar rápido", "um paciente que confia volta para retornos e indica a família"),
  "fisioterapia": A("fisioterapia em {cidade}", "quem sai do médico com o pedido de fisioterapia pesquisa na hora uma clínica perto e chama a primeira que passa confiança", "um tratamento tem várias sessões, então cada paciente novo vale muito"),
  "psicólogo": A("psicólogo em {cidade}", "a pessoa pesquisa com calma e só entra em contato com quem transmite confiança, e um site com a forma de atendimento e o contato faz toda a diferença nisso", "um paciente costuma fazer acompanhamento por meses"),
  "nutricionista": A("nutricionista em {cidade}", "quem decide cuidar da alimentação pesquisa no Google e marca com quem explica bem como funciona o acompanhamento", "o acompanhamento tem retornos, então cada paciente novo vale várias consultas"),
  "academia": A("academia em {cidade}", "quem decide começar a treinar pesquisa as academias perto de casa e vai conhecer a que mostra a estrutura e responde no WhatsApp", "cada aluno novo paga mensalidade todo mês"),
  "personal trainer": A("personal trainer em {cidade}", "quem quer treinar com acompanhamento pesquisa no Google e chama quem explica bem o trabalho e responde rápido", "um aluno treina com você toda semana, por meses"),
  "pet shop": A("banho e tosa em {cidade}", "quem tem pet procura banho e tosa perto de casa e agenda onde consegue chamar no WhatsApp mais rápido", "o pet toma banho toda semana ou a cada 15 dias, e cada cliente novo volta sempre"),
  "clínica veterinária": A("veterinário em {cidade}", "quando o pet passa mal, o dono pesquisa na hora e liga para o primeiro que mostra endereço e telefone", "o cliente volta para vacinas e consultas durante a vida inteira do pet"),
  "oficina mecânica": A("oficina mecânica em {cidade}", "quando o carro dá problema, a pessoa pesquisa na hora e chama a primeira oficina que mostra os serviços, o endereço e o WhatsApp", "quem confia na oficina volta para todas as revisões e indica para a família"),
  "auto elétrica": A("auto elétrica em {cidade}", "quando a bateria arria ou o carro não pega, a pessoa pesquisa na hora e chama a primeira auto elétrica que aparece com telefone e endereço", "um cliente bem atendido volta sempre que o carro precisa"),
  "lava-rápido": A("lava-rápido em {cidade}", "quem quer lavar o carro pesquisa um lava-rápido perto e vai no que mostra os serviços e deixa agendar pelo WhatsApp", "um cliente que gosta do serviço lava o carro todo mês"),
  "advocacia": A("advogado em {cidade}", "quem tem um problema jurídico pesquisa no Google e só entra em contato com o escritório que passa seriedade e mostra as áreas em que atua", "um único caso novo pode valer muito mais do que o site"),
  "contabilidade": A("contador em {cidade}", "quem vai abrir empresa ou trocar de contador pesquisa no Google e compara os escritórios antes de chamar", "um cliente de contabilidade paga honorário todo mês, por anos"),
  "imobiliária": A("imóveis em {cidade}", "quem procura imóvel pesquisa no Google e fala com quem mostra as opções e responde rápido no WhatsApp", "uma única venda ou locação paga o site muitas vezes"),
  "loja de roupas": A("loja de roupas em {cidade}", "muita gente pesquisa antes de sair de casa, para ver se a loja tem o estilo que procura", "uma cliente que gosta das peças volta a cada coleção"),
  "ótica": A("ótica em {cidade}", "quem sai do oftalmologista com a receita na mão pesquisa uma ótica perto e vai na que passa confiança", "cada óculos é uma venda de valor alto"),
  "floricultura": A("floricultura em {cidade}", "em data especial, a pessoa pesquisa flores na hora e compra de quem mostra as opções e atende rápido no WhatsApp", "datas como Dia das Mães e Dia dos Namorados enchem de pedidos quem é encontrado"),
  "estúdio de tatuagem": A("estúdio de tatuagem em {cidade}", "quem quer tatuar pesquisa e olha o trabalho de vários estúdios antes de escolher", "cada tatuagem é um trabalho de valor, e o cliente que gosta volta para a próxima"),
  "fotógrafo": A("fotógrafo em {cidade}", "noivas, famílias e empresas pesquisam e comparam fotógrafos antes de fechar", "um único ensaio ou evento já paga o site"),
  "buffet e eventos": A("buffet em {cidade}", "quem organiza uma festa pesquisa no Google, pede orçamento para vários e fecha com quem passa mais confiança", "um único evento paga o site muitas vezes"),
  "marcenaria": A("móveis planejados em {cidade}", "quem vai mobiliar a casa pesquisa no Google e pede orçamento para quem mostra o trabalho", "um único projeto paga o site muitas vezes"),
  "material de construção": A("material de construção em {cidade}", "quem está em obra pesquisa uma loja perto e chama no WhatsApp quem responde mais rápido com o orçamento", "quem está construindo compra toda semana até a obra acabar"),
  "eletricista": A("eletricista em {cidade}", "quando falta luz ou o disjuntor cai, a pessoa pesquisa na hora e liga para o primeiro eletricista que aparece com telefone", "um cliente bem atendido chama de novo e indica para os vizinhos"),
  "encanador": A("encanador em {cidade}", "com vazamento em casa, ninguém espera: a pessoa pesquisa na hora e chama o primeiro encanador que aparece com WhatsApp", "um cliente bem atendido chama de novo e indica para os vizinhos"),
  "assistência técnica": A("conserto de celular em {cidade}", "quem quebrou a tela quer resolver no mesmo dia, pesquisa no Google e vai na primeira assistência que mostra o serviço e responde rápido", "o cliente volta e indica, e cada conserto já paga uma boa parte do site"),
  "escola de idiomas": A("curso de inglês em {cidade}", "quem decide aprender um idioma pesquisa as escolas da cidade e marca a aula experimental onde entende como funciona", "cada aluno novo paga mensalidade por meses ou anos"),
  "padaria": A("padaria em {cidade}", "quem quer fazer uma encomenda pesquisa no Google e pede para quem mostra os produtos e atende no WhatsApp", "um cliente fiel compra todos os dias"),
  "confeitaria": A("bolo de aniversário em {cidade}", "quem vai fazer uma festa pesquisa no Google e encomenda de quem mostra as opções e responde rápido", "cada encomenda de festa já paga uma boa parte do site"),
  "restaurante": A("restaurante em {cidade}", "quem procura onde comer pesquisa no Google e vai no que mostra o cardápio, o endereço e o WhatsApp", "um cliente que gosta volta toda semana"),
};
const GERAL = A("{nicho} em {cidade}", "hoje muita gente pesquisa no Google antes de contratar e chama quem mostra os serviços e responde no WhatsApp", "um cliente que gosta do serviço volta e indica para outros");

const cidadeCurta = (c) => String(c || "").split(/[\/(]/)[0].trim();

export function argumentoDe(lead) {
  const n = String(lead.nicho || "").toLowerCase();
  const base = ARGUMENTOS[n] || Object.entries(ARGUMENTOS).find(([k]) => n.includes(k))?.[1] || GERAL;
  const cidade = cidadeCurta(lead.cidade) || "sua cidade";
  const busca = base.busca.replace("{cidade}", cidade).replace("{nicho}", n || "empresa");
  const nota = String(lead.nota_google || "").replace(".", ",") || (String(lead.gancho || "").match(/nota\s*(\d[.,]\d)/i)?.[1] || "").replace(".", ",");
  return { busca, momento: base.momento, valor: base.valor, nota, instagram: !!lead.instagram, cidade };
}

// O problema concreto desta empresa, a partir do que a busca encontrou.
export function problemaDe(lead, notaJaCitada = false) {
  const a = argumentoDe(lead);
  if (a.nota && notaJaCitada)
    return "Só que quem encontra vocês no Google ainda não tem um site para ver os serviços e chamar no WhatsApp. Aí a pessoa volta para a pesquisa e pode acabar chamando um concorrente que tem.";
  if (a.nota)
    return `Vocês já têm nota ${a.nota} no Google, mas quem encontra vocês por lá não tem um site para ver os serviços e chamar no WhatsApp. Aí a pessoa volta para a pesquisa e pode acabar chamando um concorrente que tem.`;
  if (a.instagram)
    return `Hoje vocês divulgam pelo Instagram, que funciona bem para quem já segue vocês. Mas quem pesquisa "${a.busca}" no Google ainda não encontra um site de vocês, e esse cliente novo vai para quem aparece.`;
  return `Notei que vocês ainda não têm um site. Quem pesquisa "${a.busca}" no Google não encontra vocês, e esse cliente vai para quem aparece.`;
}

// Bloco para o Claude (respostas, retomadas): o raciocínio pronto para usar com as palavras dele.
export function blocoArgumento(lead) {
  const a = argumentoDe(lead);
  return `<problema_e_ganho>
O problema desta empresa (use como base, com as suas palavras): ${problemaDe(lead)}
O que o cliente dela pesquisa: "${a.busca}".
Como o cliente escolhe: ${a.momento}.
Como o site resolve: fica preparado para o Google, mostra os serviços, o endereço e as avaliações, e cada botão abre o WhatsApp da empresa com a mensagem pronta (inclusive um formulário de orçamento). A pessoa pesquisa, vê que a empresa é boa e chama na hora, em vez de ir para o concorrente. E trabalha 24 horas, inclusive quando a empresa está fechada.
Por que vira dinheiro: ${a.valor}. O site é pagamento único, sem mensalidade: basta UM cliente novo para ele se pagar, e todo cliente depois disso é lucro.
</problema_e_ganho>`;
}
