#!/bin/bash
# Atualiza o bot (copy nova incluída), confere se a versão nova entrou e liga o bot de novo.
# Mantém config.json, conversas (data/) e a conexão do WhatsApp (auth/).
# Uso: bash atualizar-copy.sh [pasta-do-bot]
set -u
PACOTE="${PACOTE:-https://raw.githubusercontent.com/lehalgustavo-lgtm/CARDAPIOS/main/vendas/Mesa-Digital.zip}"

PASTA="${1:-}"
if [ -z "$PASTA" ]; then
  for p in "$HOME/Downloads/mesa-digital-2" "$HOME/Downloads/mesa-digital" "$HOME/Downloads/vender-sites-whatsapp"; do
    [ -f "$p/bot/config.json" ] && { PASTA="$p"; break; }
  done
fi
[ -z "$PASTA" ] && PASTA="$(ls -td "$HOME"/Downloads/*/bot/config.json 2>/dev/null | head -1 | sed 's#/bot/config.json$##')"
if [ -z "$PASTA" ] || [ ! -f "$PASTA/bot/config.json" ]; then
  echo "❌ Não achei a pasta do bot em Downloads. Rode assim:  bash atualizar-copy.sh ~/Downloads/NOME-DA-PASTA"
  exit 1
fi
BOT="$PASTA/bot"
echo "Pasta do bot: $PASTA"
echo "Versão atual: $(cat "$PASTA/VERSAO.txt" 2>/dev/null || echo antiga)"
export PATH="$BOT/.runtime/node/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"

# 1) baixa e confere o pacote ANTES de mexer em qualquer coisa
TMP="$(mktemp -d)"
echo "Baixando a versão nova..."
if ! curl -fsSL "$PACOTE?t=$(date +%s)" -o "$TMP/md.zip"; then
  echo "❌ Não consegui baixar (internet?). Nada foi mudado."; exit 1
fi
if ! unzip -q "$TMP/md.zip" -d "$TMP/x" || [ ! -f "$TMP/x/mesa-digital/bot/src/index.js" ]; then
  echo "❌ O arquivo baixado veio com defeito. Nada foi mudado. Tente de novo em 1 minuto."; exit 1
fi
NOVA="$(cat "$TMP/x/mesa-digital/VERSAO.txt" 2>/dev/null)"

# 2) para o bot, se estiver ligado
if pgrep -f "node src/index.js" >/dev/null 2>&1; then
  echo "Parando o bot..."
  pkill -f "node src/index.js" 2>/dev/null
  for i in $(seq 1 20); do pgrep -f "node src/index.js" >/dev/null 2>&1 || break; sleep 0.5; done
  pgrep -f "node src/index.js" >/dev/null 2>&1 && { pkill -9 -f "node src/index.js" 2>/dev/null; sleep 1; }
fi

# 3) instala por cima (o pacote não traz config.json, data/ nem auth/: nada disso é tocado)
cp -R "$TMP/x/mesa-digital/." "$PASTA/"
cd "$BOT" || exit 1
if command -v npm >/dev/null 2>&1; then
  npm install --silent --no-audit --no-fund >/dev/null 2>&1 || npm install --no-audit --no-fund
fi

# 3b) LIMITE=50: contatos novos por dia já a partir de hoje (sem a subida gradual do aquecimento)
if [ -n "${LIMITE:-}" ]; then
  if LIMITE="$LIMITE" BOT="$BOT" node -e '
    const fs = require("fs"), path = require("path");
    const n = parseInt(process.env.LIMITE, 10);
    if (!(n >= 1 && n <= 200)) { console.log("❌ LIMITE precisa ser um número de 1 a 200"); process.exit(1); }
    const arq = path.join(process.env.BOT, "config.json");
    const cfg = JSON.parse(fs.readFileSync(arq, "utf8"));
    cfg.limites = { ...(cfg.limites || {}), novos_contatos_por_dia: n, aquecimento: { ...(cfg.limites?.aquecimento || {}), inicio: n } };
    cfg.busca = { ...(cfg.busca || {}), leads_por_dia: Math.max(n, cfg.busca?.leads_por_dia ?? 50) };
    fs.copyFileSync(arq, arq + ".antes-limite");
    fs.writeFileSync(arq + ".tmp", JSON.stringify(cfg, null, 2));
    fs.renameSync(arq + ".tmp", arq);
    console.log(`✅ Limite: ${n} contatos novos por dia, já valendo hoje (no máximo ${cfg.limites.max_por_hora ?? 6} por hora).`);
  '; then :; else echo "⚠️  Não consegui mudar o limite."; fi
fi

# 4) confere se a copy nova entrou
if [ "$(cat "$PASTA/VERSAO.txt" 2>/dev/null)" = "$NOVA" ] && grep -q "apresentacaoInicial" "$BOT/src/modelos.js" && [ -f "$BOT/src/automatica.js" ] && grep -q "3 passos" "$PASTA/references/estrategia-negociacao.md" && grep -q "agradece" "$BOT/src/automatica.js" && grep -q "chegam mais por indicação ou pela internet" "$PASTA/references/estrategia-negociacao.md"; then
  echo "✅ Atualizado para: $NOVA (primeiro só "Oi, tudo bem?"; depois a apresentação da Presença Web e o site)"
else
  echo "⚠️  A atualização não conferiu. Copie esta tela e mande para o Claude."
fi
rm -rf "$TMP"

# 5) liga o bot de novo
echo
echo "Ligando o bot (deixe esta janela aberta)..."
sleep 1
exec bash "$PASTA/Iniciar.command"
