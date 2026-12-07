#!/bin/bash
# Zera as buscas e os envios de HOJE do bot de vendas e liga o bot de novo.
# Funciona com qualquer versão do bot. Guarda cópia dos arquivos antes de mexer.
# Uso: bash resetar.sh [pasta-do-bot] [--liberar-pausa]
set -u

LIBERAR=0
PASTA=""
for a in "$@"; do
  case "$a" in
    --liberar-pausa) LIBERAR=1 ;;
    *) PASTA="$a" ;;
  esac
done

# 1) acha a pasta do bot
if [ -z "$PASTA" ]; then
  for p in "$HOME/Downloads/mesa-digital-2" "$HOME/Downloads/mesa-digital" "$HOME/Downloads/vender-sites-whatsapp"; do
    [ -f "$p/bot/config.json" ] && { PASTA="$p"; break; }
  done
fi
if [ -z "$PASTA" ]; then
  PASTA="$(ls -td "$HOME"/Downloads/*/bot/config.json 2>/dev/null | head -1 | sed 's#/bot/config.json$##')"
fi
if [ -z "$PASTA" ] || [ ! -f "$PASTA/bot/config.json" ]; then
  echo "❌ Não achei a pasta do bot (com bot/config.json) em Downloads."
  echo "   Rode assim, com o caminho certo:  bash resetar.sh ~/Downloads/NOME-DA-PASTA"
  exit 1
fi
BOT="$PASTA/bot"
echo "Pasta do bot: $PASTA"

export PATH="$BOT/.runtime/node/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null 2>&1; then
  echo "❌ Não achei o Node (ele vem com o Instalar.command). Rode o Instalar.command primeiro."
  exit 1
fi

# 2) para o bot (se estiver ligado), para ele não regravar os números antigos por cima
if pgrep -f "node src/index.js" >/dev/null 2>&1; then
  echo "Parando o bot que está ligado..."
  pkill -f "node src/index.js" 2>/dev/null
  for i in $(seq 1 20); do
    pgrep -f "node src/index.js" >/dev/null 2>&1 || break
    sleep 0.5
  done
  if pgrep -f "node src/index.js" >/dev/null 2>&1; then
    pkill -9 -f "node src/index.js" 2>/dev/null
    sleep 1
  fi
  echo "✅ Bot parado."
else
  echo "O bot não estava ligado."
fi

# 3) zera os contadores de hoje (com cópia de segurança)
LIBERAR="$LIBERAR" BOT="$BOT" node - <<'NODE'
const fs = require("fs");
const path = require("path");
const BOT = process.env.BOT;
const liberar = process.env.LIBERAR === "1";
const carimbo = new Date().toISOString().replace(/[:.]/g, "-");

// "hoje" em todos os fusos do Brasil e no do Mac (as chaves são AAAA-MM-DD)
const fusos = ["America/Sao_Paulo", "America/Manaus", "America/Rio_Branco", "America/Noronha", "America/Cuiaba", "America/Belem", "America/Fortaleza"];
try { fusos.push(Intl.DateTimeFormat().resolvedOptions().timeZone); } catch {}
let config = {};
try { config = JSON.parse(fs.readFileSync(path.join(BOT, "config.json"), "utf8")); } catch {}
if (config.fuso_horario) fusos.push(config.fuso_horario);
const hoje = new Set();
for (const f of fusos) {
  try { hoje.add(new Intl.DateTimeFormat("en-CA", { timeZone: f }).format(new Date())); } catch {}
}

function ler(arq) {
  if (!fs.existsSync(arq)) return null;
  try { return JSON.parse(fs.readFileSync(arq, "utf8")); }
  catch (e) { console.log(`❌ O arquivo ${arq} está com defeito (${e.message}). Não mexi nele.`); process.exitCode = 1; return null; }
}
function gravar(arq, obj) {
  fs.copyFileSync(arq, `${arq}.antes-reset-${carimbo}`);
  const tmp = arq + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2));
  fs.renameSync(tmp, arq);
}

// envios de hoje
const arqEstado = path.join(BOT, "data", "estado.json");
const est = ler(arqEstado);
if (est) {
  let antes = 0;
  est.envios_por_dia = est.envios_por_dia || {};
  for (const d of hoje) { antes += est.envios_por_dia[d] || 0; delete est.envios_por_dia[d]; }
  est.envios_recentes = [];
  if (est.extra_por_dia) for (const d of hoje) delete est.extra_por_dia[d];
  const s = est.saude || {};
  const agora = Date.now();
  const pausa = s.pausado_ate && agora < new Date(s.pausado_ate).getTime();
  const reduzido = s.reduzido_ate && agora < new Date(s.reduzido_ate).getTime();
  if (liberar) { delete s.pausado_ate; delete s.reduzido_ate; }
  gravar(arqEstado, est);
  console.log(`✅ Envios de hoje zerados (estavam em ${antes}). O limite por hora também recomeçou.`);
  if ((pausa || reduzido) && !liberar) {
    if (pausa) console.log(`⚠️  Os contatos novos estão PAUSADOS até ${new Date(s.pausado_ate).toLocaleString("pt-BR")} porque alguém reclamou${s.ultima_reclamacao ? ` (${s.ultima_reclamacao.quem}: "${String(s.ultima_reclamacao.texto).slice(0, 80)}")` : ""}.`);
    if (reduzido) console.log(`⚠️  O ritmo está pela METADE até ${new Date(s.reduzido_ate).toLocaleString("pt-BR")} porque pouca gente respondeu.`);
    console.log("   Essa proteção evita que o WhatsApp bloqueie o número. Para tirar mesmo assim, rode o comando de novo com  --liberar-pausa  no final.");
  } else if (liberar && (pausa || reduzido)) {
    console.log("✅ Pausa/redução de ritmo retirada.");
  }
} else if (!fs.existsSync(arqEstado)) {
  console.log("ℹ️  Ainda não há envios registrados (data/estado.json não existe): nada para zerar.");
}

// buscas de hoje
const arqBusca = path.join(BOT, "data", "busca.json");
const b = ler(arqBusca);
if (b) {
  let buscas = 0, leads = 0;
  b.por_dia = b.por_dia || {};
  for (const d of hoje) { buscas += b.por_dia[d]?.buscas || 0; leads += b.por_dia[d]?.leads || 0; delete b.por_dia[d]; }
  // com cidades escolhidas, as combinações acabam: libera para pesquisar de novo
  let liberadas = 0;
  if ((config.busca?.cidades || []).length && b.feitos) { liberadas = Object.keys(b.feitos).length; b.feitos = {}; }
  gravar(arqBusca, b);
  console.log(`✅ Buscas de hoje zeradas (estavam em ${buscas} buscas e ${leads} empresas).${liberadas ? ` ${liberadas} pesquisa(s) das suas cidades liberadas para fazer de novo.` : ""}`);
} else if (!fs.existsSync(arqBusca)) {
  console.log("ℹ️  A busca ainda não tinha feito nenhuma pesquisa (data/busca.json não existe): nada para zerar.");
}

// avisos úteis
if (config.busca?.ativa === false) console.log('⚠️  A busca está DESLIGADA no config.json ("ativa": false). Troque para true, senão ela não procura empresas.');
if (config.ia?.provedor && config.ia.provedor !== "assinatura") console.log(`⚠️  A IA está como "${config.ia.provedor}": a busca só funciona com "assinatura". Rode o Instalar.command.`);
NODE
[ $? -eq 0 ] || { echo "❌ Algo deu errado ao zerar (veja acima). O bot não foi ligado."; exit 1; }

# 4) liga o bot de novo, nesta janela
echo
echo "Ligando o bot de novo (deixe esta janela aberta)..."
sleep 1
exec bash "$PASTA/Iniciar.command"
