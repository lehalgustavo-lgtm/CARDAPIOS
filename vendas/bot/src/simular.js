// Ensaia a negociação no terminal, sem WhatsApp: você faz o papel do cliente.
// Uso: npm run simular            (usa a primeira linha de data/leads.csv ou o exemplo)
import { criarLeitor } from "./perguntas.js";
import fs from "node:fs";
import { parse } from "csv-parse/sync";
import * as E from "./estado.js";
import { decidir, pareceOptout } from "./agente.js";

const config = E.carregarConfig();
const arq = fs.existsSync(E.caminho("data", "leads.csv"))
  ? E.caminho("data", "leads.csv")
  : E.caminho("data", "leads.example.csv");
const linhas = fs.existsSync(arq) ? parse(fs.readFileSync(arq, "utf8"), { columns: true, skip_empty_lines: true, bom: true }) : [];
// ensaio de venda de site: empresa de exemplo com uma prévia de mentira
const lead = linhas.find((l) => !l.exemplo) || {
  nome: "Barbearia Navalha de Ouro", telefone: "5519999990000", cidade: "Campinas/SP", nicho: "barbearia",
  gancho: "nota 4,9 no Google com mais de 300 avaliações", demo: `${String(config.github?.site || "https://exemplo.github.io/CARDAPIOS").replace(/\/$/, "")}/s/exemplo/`,
};
lead.demo ||= `${String(config.github?.site || "https://exemplo.github.io/CARDAPIOS").replace(/\/$/, "")}/s/exemplo/`;

const c = { telefone: lead.telefone, lead, produto: "site", etapa: "novo", historico: [], followups: 0 };
const registrar = (de, texto) => c.historico.push({ de, texto, em: new Date().toISOString() });
const io = criarLeitor();

async function vez(tarefa) {
  const d = await decidir({ config, estrategia: E.carregarEstrategia(), contato: c, tarefa });
  for (const m of d.mensagens) {
    console.log(`\n\x1b[32mBOT:\x1b[0m ${m}`);
    registrar("eu", m);
  }
  c.etapa = d.acao === "passar_para_humano" ? "humano" : d.etapa;
  console.log(`\x1b[90m   [etapa=${d.etapa} acao=${d.acao}${d.resumo_para_dono ? ` resumo="${d.resumo_para_dono}"` : ""}]\x1b[0m`);
  return d;
}

console.log(`Simulando conversa com: ${lead.nome} (${lead.nicho}, ${lead.cidade})`);
console.log("Responda como se fosse o cliente. Digite /sem-resposta para testar o follow-up, ou /fim para sair.");
await vez("abordagem");

const fim = () => ["humano", "optout", "perdido"].includes(c.etapa);
while (!fim()) {
  const linha = await io.perguntar("\n\x1b[36mCLIENTE:\x1b[0m ");
  if (linha === null) break;
  const texto = linha.trim();
  if (texto === "/fim") break;
  if (texto === "/sem-resposta") {
    c.followups += 1;
    await vez("followup");
  } else if (texto) {
    registrar("cliente", texto);
    if (pareceOptout(texto, "site")) {
      console.log("\n\x1b[32mBOT:\x1b[0m Tudo bem, desculpe o incômodo! Não vou mais te mandar mensagens. Sucesso para vocês.");
      console.log("\x1b[90m   [opt-out detectado sem IA]\x1b[0m");
      c.etapa = "optout";
    } else {
      await vez("resposta");
    }
  }
}
console.log(`\nFim da simulação. Etapa final: ${c.etapa}`);
io.fechar();
