#!/bin/bash
# Atualiza o bot de WhatsApp (pasta vender-sites-whatsapp) para vender o cardápio digital.
# O que faz: troca o roteiro de vendas e a oferta (preço, link de pagamento) no config.json.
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
curl -fsSL "$BASE/estrategia-cardapio.md" -o "$PASTA/references/estrategia-negociacao.md"
curl -fsSL "$BASE/oferta.json" -o "$PASTA/bot/data/oferta-cardapio.json"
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
# o código antigo dizia "venda de sites": deixa genérico (o produto vem da oferta)
perl -pi -e 's/Você conduz conversas de venda de sites pelo WhatsApp/Você conduz conversas de venda pelo WhatsApp/' "$PASTA/bot/src/agente.js"
echo "✅ Bot atualizado para vender o cardápio digital (R\$ 49,90/mês)."
echo "   Teste com: bash \"$PASTA/Ensaiar.command\""
