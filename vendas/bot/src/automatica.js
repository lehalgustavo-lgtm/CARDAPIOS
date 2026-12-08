// Reconhece a resposta automática do WhatsApp Business (boas-vindas, "em breve retornaremos",
// horário de atendimento, menu "digite 1..."). Ela não é a pessoa respondendo: o bot não responde
// a ela, não comenta sobre ela e espera a pessoa de verdade (o follow-up continua no prazo normal).
const FORTES = [
  /mensagem autom[aá]tica|resposta autom[aá]tica|atendimento autom[aá]tico|assistente virtual|atendente virtual|\bchatbot\b/i,
  /(em breve|logo|assim que poss[ií]vel|o mais (breve|r[aá]pido) poss[ií]vel)[^.!?\n]{0,50}(retornar|responder|entrar(emos)? em contato|daremos retorno|um de nossos|uma de nossas|nossa equipe|atendente|ser[aá] atendid)/i,
  /\b(retornaremos|responderemos|daremos (um )?retorno|entraremos em contato)\b/i,
  /(recebemos|agradecemos) (a )?(sua |seu )?(mensagem|contato)/i,
  /(obrigad[oa]|agradecemos) (por|pelo|pela) (entrar em contato|(o |a )?(seu |sua )?(contato|mensagem))/i,
  /hor[aá]rio de (atendimento|funcionamento)\s*(é|e|:|de)|fora do (nosso )?hor[aá]rio|no momento (n[ãa]o (estamos|podemos|conseguimos)|estamos (fora|ausentes|indispon|em atendimento))|estamos (fechados|ausentes) no momento/i,
  /(digite|responda com|envie|escolha|selecione|clique)[^\n]{0,40}(o n[úu]mero|a op[çc][ãa]o|uma (das )?op[çc]|\b1\b)/i,
];
const OPCOES = /(^|\n)\s*(\d|[1-9]️⃣)\s*[-–).:]/g;
const SAUDACAO = /seja bem[- ]?vind|bem[- ]?vind[oa]s? (a|à|ao|na|no)\b|como podemos (te |lhe )?(ajudar|auxiliar)|em que podemos (te |lhe )?(ajudar|auxiliar)|como podemos te atender|nosso card[aá]pio|nossos servi[çc]os|link (do|para) agendamento|agende (seu|o seu|sua)/i;

// msDesdeNossa: quanto tempo depois da nossa última mensagem esta chegou.
// jaConversou: a pessoa de verdade já respondeu antes nesta conversa.
// a pessoa de verdade respondendo (mesmo que educada como resposta automática): nunca é ignorada
const PESSOA = /n[ãa]o (tenho|temos|quero|queremos|preciso|precisamos|me interessa|nos interessa)|sem interesse|interessad|tenho interesse|pode mandar|pode enviar|manda (o|a|ai|aí)|me (manda|envia)|quanto (custa|fica|é|e)\b|qual (o |é o )?(valor|pre[çc]o)|j[áa] (temos|tenho) site|quem (é|e) voc[êe]|do que se trata/i;

export function pareceAutomatica(texto, msDesdeNossa = Infinity, jaConversou = false) {
  const t = String(texto || "");
  if (PESSOA.test(t)) return false;
  if (FORTES.some((r) => r.test(t))) return true;
  if ((t.match(OPCOES) || []).length >= 2) return true;
  // saudação de boas-vindas que chega segundos depois da nossa mensagem, antes de a pessoa conversar
  if (!jaConversou && msDesdeNossa < 2 * 60_000 && SAUDACAO.test(t)) return true;
  if (!jaConversou && msDesdeNossa < 12_000 && t.length > 60) return true; // ninguém lê e escreve isso em 12 segundos
  return false;
}
