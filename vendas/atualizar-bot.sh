#!/bin/bash
# Atualiza o bot de WhatsApp (pasta vender-sites-whatsapp) para vender o cardápio digital.
# O que faz: instala o roteiro de vendas Mesa Digital (persuasão e ângulo por tipo de negócio),
# o código novo do bot (mensagens diferentes para cada negócio, link de pagamento garantido no fechamento)
# e a oferta (preço, link de pagamento) no config.json.
# Guarda cópias do que havia antes (.antes-cardapio). Não mexe em conversas nem em leads.
set -e
PASTA="${1:-$HOME/Downloads/vender-sites-whatsapp}"
BASE="${BASE:-https://raw.githubusercontent.com/lehalgustavo-lgtm/CARDAPIOS/main/vendas}"
if [ ! -f "$PASTA/bot/config.json" ]; then
  echo "Não achei $PASTA/bot/config.json. Termine o Instalar.command primeiro (ou passe o caminho da pasta)."
  exit 1
fi
export PATH="$PASTA/bot/.runtime/node/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
cp -n "$PASTA/references/estrategia-negociacao.md" "$PASTA/references/estrategia-negociacao.md.antes-cardapio" 2>/dev/null || true
cp -n "$PASTA/bot/config.json" "$PASTA/bot/config.json.antes-cardapio" 2>/dev/null || true
for f in agente.js index.js; do
  cp -n "$PASTA/bot/src/$f" "$PASTA/bot/src/$f.antes-cardapio" 2>/dev/null || true
done
TMP="$(mktemp -d)"
curl -fsSL "$BASE/roteiro-mesa-digital.md" -o "$TMP/roteiro.md"
curl -fsSL "$BASE/oferta.json" -o "$TMP/oferta.json"
curl -fsSL "$BASE/bot/src/agente.js" -o "$TMP/agente.js"
curl -fsSL "$BASE/bot/src/index.js" -o "$TMP/index.js"
node --check "$TMP/agente.js" && node --check "$TMP/index.js"
mv "$TMP/roteiro.md" "$PASTA/references/estrategia-negociacao.md"
mv "$TMP/oferta.json" "$PASTA/bot/data/oferta-cardapio.json"
mv "$TMP/agente.js" "$TMP/index.js" "$PASTA/bot/src/"

node -e '
  const fs = require("fs");
  const [cfgArq, ofArq] = process.argv.slice(1);
  const c = JSON.parse(fs.readFileSync(cfgArq, "utf8"));
  const o = JSON.parse(fs.readFileSync(ofArq, "utf8"));
  c.oferta = { ...o.oferta, prazo_entrega: c.oferta?.prazo_entrega };
  if (!c.oferta.prazo_entrega || /dias úteis após receber fotos/.test(c.oferta.prazo_entrega)) delete c.oferta.prazo_entrega;
  c.mensagens = { ...(c.mensagens || {}), ...o.mensagens };
  if (!c.vendedor.portfolio_url) c.vendedor.portfolio_url = o.portfolio_url;
  fs.writeFileSync(cfgArq, JSON.stringify(c, null, 2));
' "$PASTA/bot/config.json" "$PASTA/bot/data/oferta-cardapio.json"
echo "✅ Bot atualizado: roteiro Mesa Digital, mensagens diferentes para cada negócio e link de pagamento (R\$ 49,90/mês)."
echo "   Dica: na lista de leads, a coluna demo leva o link da demonstração de cada restaurante."
echo "   Teste com: bash \"$PASTA/Ensaiar.command\""
