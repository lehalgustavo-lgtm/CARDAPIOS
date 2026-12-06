// Mudanças no cardápio de um cliente (o arquivo restaurantes/<slug>.json do site).
// A IA só descreve as alterações; quem altera o arquivo é este código, com conferência.

export const DIAS = ["seg", "ter", "qua", "qui", "sex", "sab", "dom"];
const HORARIO = /^(\d{1,2}:\d{2}-\d{1,2}:\d{2})(,\s*\d{1,2}:\d{2}-\d{1,2}:\d{2})*$/;
export const CAMPOS = ["whatsapp", "mesas", "endereco", "descricao", "instagram", "nome"];

export const norm = (s) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

export const reais = (n) => "R$ " + Number(n).toFixed(2).replace(".", ",");

// Mesmas regras do gerar.js: um arquivo inválido impede a publicação de todos os cardápios.
export function validar(r) {
  const erros = [];
  if (!/^[a-z0-9-]+$/.test(r.slug || "")) erros.push("slug inválido");
  if (!r.nome) erros.push("falta o nome do restaurante");
  if (!/^#[0-9a-fA-F]{6}$/.test(r.cor || "")) erros.push("cor inválida");
  if (r.mesas !== undefined && !(Number.isInteger(r.mesas) && r.mesas >= 0 && r.mesas <= 300)) erros.push("número de mesas inválido (0 a 300)");
  if (!Array.isArray(r.categorias) || !r.categorias.length) erros.push("o cardápio precisa de pelo menos uma categoria");
  for (const [d, h] of Object.entries(r.horarios || {})) {
    if (!DIAS.includes(d)) erros.push(`dia "${d}" inválido`);
    else if (h && !HORARIO.test(h)) erros.push(`horário de ${d} inválido`);
  }
  for (const c of r.categorias || []) {
    for (const it of c.itens || []) {
      if (!it.nome) erros.push(`item sem nome em ${c.nome}`);
      if (it.variacoes?.length) {
        if (it.variacoes.some((v) => !v.nome || typeof v.preco !== "number")) erros.push(`${it.nome}: tamanho sem nome ou preço`);
      } else if (typeof it.preco !== "number") erros.push(`${it.nome}: sem preço`);
    }
  }
  if (r.pedido?.ativo !== false && r.pedido?.modos?.length && !r.demo && !/^\d{12,13}$/.test(r.whatsapp || "")) {
    erros.push("falta o WhatsApp que recebe os pedidos");
  }
  return erros;
}

function itens(r) {
  const lista = [];
  for (const cat of r.categorias || []) for (const it of cat.itens || []) lista.push({ cat, it });
  return lista;
}

function acharItem(r, nome, categoria) {
  const alvo = norm(nome);
  if (!alvo) return { erro: "faltou dizer qual item" };
  let todos = itens(r);
  if (categoria) {
    const daCat = todos.filter((x) => norm(x.cat.nome) === norm(categoria));
    if (daCat.length) todos = daCat;
  }
  let achados = todos.filter((x) => norm(x.it.nome) === alvo);
  if (!achados.length) achados = todos.filter((x) => norm(x.it.nome).includes(alvo) || alvo.includes(norm(x.it.nome)));
  if (achados.length === 1) return achados[0];
  if (!achados.length) return { erro: `não achei "${nome}" no cardápio` };
  return { erro: `"${nome}" pode ser ${achados.slice(0, 4).map((x) => x.it.nome).join(", ")}: qual deles?` };
}

const preco = (v) => {
  const n = typeof v === "number" ? v : Number(String(v ?? "").replace(/[^\d,.]/g, "").replace(",", "."));
  return Number.isFinite(n) && n > 0 && n < 10000 ? Math.round(n * 100) / 100 : null;
};

// Aplica as alterações numa cópia. Devolve o cardápio novo, o que mudou (para mostrar ao cliente) e os problemas.
export function aplicar(original, alteracoes) {
  const r = structuredClone(original);
  const resumo = [];
  const erros = [];
  for (const a of alteracoes || []) {
    switch (a.tipo) {
      case "mudar_preco": {
        const x = acharItem(r, a.item, a.categoria);
        const p = preco(a.preco);
        if (x.erro) { erros.push(x.erro); break; }
        if (p === null) { erros.push(`preço inválido para ${x.it.nome}`); break; }
        if (x.it.variacoes?.length) {
          const v = x.it.variacoes.find((v) => norm(v.nome) === norm(a.variacao)) ||
            (x.it.variacoes.length === 1 ? x.it.variacoes[0] : null);
          if (!v) { erros.push(`${x.it.nome} tem tamanhos (${x.it.variacoes.map((v) => v.nome).join(", ")}): qual deles muda?`); break; }
          resumo.push(`Preço de ${x.it.nome} (${v.nome}): ${reais(v.preco)} → ${reais(p)}`);
          v.preco = p;
        } else {
          resumo.push(`Preço de ${x.it.nome}: ${reais(x.it.preco)} → ${reais(p)}`);
          x.it.preco = p;
        }
        break;
      }
      case "adicionar_item": {
        const p = preco(a.preco);
        if (!a.nome?.trim()) { erros.push("faltou o nome do item novo"); break; }
        if (p === null) { erros.push(`faltou o preço de ${a.nome}`); break; }
        if (!a.categoria?.trim()) { erros.push(`em qual categoria entra ${a.nome}?`); break; }
        let cat = r.categorias.find((c) => norm(c.nome) === norm(a.categoria));
        if (!cat) {
          cat = { nome: a.categoria.trim(), itens: [] };
          r.categorias.push(cat);
          resumo.push(`Categoria nova: ${cat.nome}`);
        }
        const it = { nome: a.nome.trim(), preco: p };
        if (a.descricao?.trim()) it.descricao = a.descricao.trim();
        cat.itens.push(it);
        resumo.push(`Item novo em ${cat.nome}: ${it.nome}, ${reais(p)}${it.descricao ? ` (${it.descricao})` : ""}`);
        break;
      }
      case "remover_item": {
        const x = acharItem(r, a.item, a.categoria);
        if (x.erro) { erros.push(x.erro); break; }
        x.cat.itens = x.cat.itens.filter((i) => i !== x.it);
        resumo.push(`Sai do cardápio: ${x.it.nome}`);
        if (!x.cat.itens.length) {
          r.categorias = r.categorias.filter((c) => c !== x.cat);
          resumo.push(`A categoria ${x.cat.nome} ficou vazia e sai também`);
        }
        break;
      }
      case "editar_item": {
        const x = acharItem(r, a.item, a.categoria);
        if (x.erro) { erros.push(x.erro); break; }
        if (a.nome?.trim() && a.nome.trim() !== x.it.nome) {
          resumo.push(`Nome: ${x.it.nome} → ${a.nome.trim()}`);
          x.it.nome = a.nome.trim();
        }
        if (typeof a.descricao === "string" && a.descricao.trim() !== (x.it.descricao || "")) {
          resumo.push(`Descrição de ${x.it.nome}: ${a.descricao.trim() || "(sem descrição)"}`);
          if (a.descricao.trim()) x.it.descricao = a.descricao.trim();
          else delete x.it.descricao;
        }
        break;
      }
      case "mudar_info": {
        const campo = a.campo;
        const valor = String(a.valor ?? "").trim();
        if (!CAMPOS.includes(campo)) { erros.push(`não sei mudar "${campo}" por aqui`); break; }
        if (campo === "whatsapp") {
          let d = valor.replace(/\D/g, "");
          if (d.length === 10 || d.length === 11) d = "55" + d;
          if (!/^\d{12,13}$/.test(d)) { erros.push("o WhatsApp precisa ter DDD e número"); break; }
          resumo.push(`WhatsApp que recebe os pedidos: ${d}`);
          r.whatsapp = d;
        } else if (campo === "mesas") {
          const n = parseInt(valor, 10);
          if (!(n >= 1 && n <= 300)) { erros.push("número de mesas inválido"); break; }
          resumo.push(`Mesas: ${n} (um QR code para cada)`);
          r.mesas = n;
        } else {
          if (!valor) { erros.push(`faltou o novo ${campo}`); break; }
          resumo.push(`${campo[0].toUpperCase() + campo.slice(1)}: ${valor}`);
          r[campo] = campo === "instagram" ? valor.replace(/^@/, "") : valor;
        }
        break;
      }
      case "mudar_horario": {
        const dias = a.dia === "todos" ? DIAS : [a.dia];
        const valor = String(a.valor ?? "")
          .replace(/(\d{1,2})\s*h\s*(\d{2})?/gi, (_, h, m) => `${h}:${m || "00"}`)
          .replace(/\s*(às|as|ate|até|a)\s*(?=\d)/gi, "-")
          .replace(/\s*-\s*/g, "-")
          .trim();
        if (!dias.every((d) => DIAS.includes(d))) { erros.push(`dia "${a.dia}" inválido`); break; }
        const fechado = !valor || /fechad/i.test(valor);
        if (!fechado && !HORARIO.test(valor)) { erros.push(`não entendi o horário "${a.valor}" (exemplo: 11:00-15:00)`); break; }
        r.horarios = r.horarios || {};
        for (const d of dias) {
          if (fechado) delete r.horarios[d];
          else r.horarios[d] = valor;
        }
        resumo.push(`Horário (${a.dia}): ${fechado ? "fechado" : valor}`);
        break;
      }
      default:
        erros.push(`não sei fazer "${a.tipo}" sozinho`);
    }
  }
  return { novo: r, resumo, erros };
}

// Versão curta do cardápio para a IA ler.
export function paraTexto(r) {
  const linhas = [
    `Restaurante: ${r.nome}`,
    `WhatsApp dos pedidos: ${r.whatsapp || "(não informado)"}`,
    `Mesas: ${r.mesas ?? "(não informado)"}`,
    `Endereço: ${r.endereco || "-"}`,
    `Instagram: ${r.instagram || "-"}`,
    `Descrição: ${r.descricao || "-"}`,
    `Horários: ${DIAS.map((d) => `${d} ${r.horarios?.[d] || "fechado"}`).join("; ")}`,
    `Situação: ${r.demo ? "demonstração (ainda não ativado)" : "ativo"}`,
    "",
  ];
  for (const c of r.categorias || []) {
    linhas.push(`# ${c.nome}`);
    for (const it of c.itens || []) {
      const p = it.variacoes?.length ? it.variacoes.map((v) => `${v.nome} ${reais(v.preco)}`).join(" / ") : reais(it.preco);
      linhas.push(`- ${it.nome}: ${p}${it.descricao ? ` | ${it.descricao}` : ""}`);
    }
  }
  return linhas.join("\n");
}
