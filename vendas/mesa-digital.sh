#!/bin/bash
# Mesa Digital: instala tudo no bot de WhatsApp de uma vez.
#  - roteiro de vendas com persuasão e ângulo por tipo de negócio, e o link de pagamento
#  - bot que conversa sozinho, manda mensagens diferentes para cada negócio
#  - identifica sozinho quem pagou (consulta os pedidos na Cakto pelo telefone)
#  - depois do pagamento: atende o restaurante e muda o cardápio no site como ele pedir
# Uso (no Terminal do Mac):
#   curl -fsSL https://raw.githubusercontent.com/lehalgustavo-lgtm/CARDAPIOS/main/vendas/mesa-digital.sh | bash
# Guarda cópias do que havia antes (.antes-cardapio). Não mexe em conversas nem em leads.
set -e
PASTA="${1:-$HOME/Downloads/vender-sites-whatsapp}"
BASE="${BASE:-https://raw.githubusercontent.com/lehalgustavo-lgtm/CARDAPIOS/main/vendas}"
REPO="${REPO:-lehalgustavo-lgtm/CARDAPIOS}"
SITE="${SITE:-https://lehalgustavo-lgtm.github.io/CARDAPIOS}"
TTY=/dev/tty
{ : < /dev/tty; } 2>/dev/null || TTY=/dev/stdin

if [ ! -f "$PASTA/bot/config.json" ]; then
  echo "Não achei $PASTA/bot/config.json."
  echo "Termine o Instalar.command primeiro (ou passe o caminho da pasta depois de 'bash -s --')."
  exit 1
fi
export PATH="$PASTA/bot/.runtime/node/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
CFG="$PASTA/bot/config.json"

echo "1/5 Baixando o roteiro e o bot novo..."
cp -n "$PASTA/references/estrategia-negociacao.md" "$PASTA/references/estrategia-negociacao.md.antes-cardapio" 2>/dev/null || true
cp -n "$CFG" "$CFG.antes-cardapio" 2>/dev/null || true
for f in agente.js index.js; do
  cp -n "$PASTA/bot/src/$f" "$PASTA/bot/src/$f.antes-cardapio" 2>/dev/null || true
done
TMP="$(mktemp -d)"
curl -fsSL "$BASE/roteiro-mesa-digital.md" -o "$TMP/roteiro.md"
curl -fsSL "$BASE/oferta.json" -o "$TMP/oferta.json"
ARQS="agente.js index.js atendimento.js cardapio.js github.js cakto.js"
for f in $ARQS; do
  curl -fsSL "$BASE/bot/src/$f" -o "$TMP/$f"
  node --check "$TMP/$f"
done
mv "$TMP/roteiro.md" "$PASTA/references/estrategia-negociacao.md"
mv "$TMP/oferta.json" "$PASTA/bot/data/oferta-cardapio.json"
for f in $ARQS; do mv "$TMP/$f" "$PASTA/bot/src/$f"; done

echo "2/5 Colocando preço e link de pagamento..."
node -e '
  const fs = require("fs");
  const [cfgArq, ofArq, repo, site] = process.argv.slice(1);
  const c = JSON.parse(fs.readFileSync(cfgArq, "utf8"));
  const o = JSON.parse(fs.readFileSync(ofArq, "utf8"));
  c.oferta = o.oferta;
  c.mensagens = { ...(c.mensagens || {}), ...o.mensagens };
  if (!c.vendedor.portfolio_url) c.vendedor.portfolio_url = o.portfolio_url;
  c.github = { repo, site, token: c.github?.token || "" };
  fs.writeFileSync(cfgArq, JSON.stringify(c, null, 2));
' "$CFG" "$PASTA/bot/data/oferta-cardapio.json" "$REPO" "$SITE"

ler() { node -e 'const c=require(process.argv[1]); console.log(process.argv[2].split(".").reduce((o,k)=>o?.[k], c) ?? "")' "$CFG" "$1"; }
gravar() { node -e '
  const fs=require("fs"); const [a,k,v]=process.argv.slice(1); const c=JSON.parse(fs.readFileSync(a,"utf8"));
  const ks=k.split("."); let o=c; for (const x of ks.slice(0,-1)) o=o[x]??={}; o[ks.at(-1)]=v;
  fs.writeFileSync(a, JSON.stringify(c,null,2));' "$CFG" "$1" "$2"; }

echo "3/5 Seu WhatsApp pessoal (para receber avisos e mandar comandos)..."
DONO="$(ler vendedor.whatsapp_dono)"
while ! [[ "$DONO" =~ ^[0-9]{12,13}$ ]] || [ "$DONO" = "5519999990000" ]; do
  printf "   Seu WhatsApp com DDD (ex.: 19999998888): "
  read -r DONO < "$TTY" || exit 1
  DONO="$(echo "$DONO" | tr -cd '0-9')"
  [ ${#DONO} -eq 10 ] || [ ${#DONO} -eq 11 ] && DONO="55$DONO"
done
gravar vendedor.whatsapp_dono "$DONO"
echo "   ✓ $DONO"

echo "4/5 Conectar o GitHub (para o bot editar os cardápios sozinho)..."
TOKEN="$(ler github.token)"
# a chave precisa abrir o repositório E poder gravar nele ("push": true)
testar() { curl -fsS -H "Authorization: Bearer $1" -H "User-Agent: mesa-digital-bot" "https://api.github.com/repos/$REPO" 2>/dev/null | grep -q '"push": *true'; }
if [ -n "$TOKEN" ] && testar "$TOKEN" 2>/dev/null; then
  echo "   ✓ GitHub já conectado"
else
  echo ""
  echo "   Crie uma chave de acesso (leva 1 minuto):"
  echo "   1. Abra: https://github.com/settings/personal-access-tokens/new"
  echo "   2. Token name: mesa-digital-bot   Expiration: 1 year (ou No expiration)"
  echo "   3. Repository access: Only select repositories → CARDAPIOS"
  echo "   4. Permissions → Repository permissions:"
  echo "        Contents: Read and write      Actions: Read-only"
  echo "   5. Generate token e copie (começa com github_pat_)"
  echo ""
  while true; do
    printf "   Cole a chave aqui (não aparece na tela) e aperte Enter, ou só Enter para pular: "
    read -rs TOKEN < "$TTY" || TOKEN=""
    echo ""
    [ -z "$TOKEN" ] && { echo "   Pulado: o bot vende, mas não edita cardápios até você rodar isto de novo."; break; }
    if testar "$TOKEN"; then gravar github.token "$TOKEN"; echo "   ✓ GitHub conectado"; break; fi
    echo "   ✗ Essa chave não consegue gravar no repositório $REPO. Confira os passos 3 e 4 (Contents: Read and write) e tente de novo."
  done
fi

echo "5/5 Conectar a Cakto (para o bot saber sozinho quem pagou)..."
CID="$(ler cakto.client_id)"; CSEC="$(ler cakto.client_secret)"
token_cakto() { curl -fsS -o /dev/null -X POST "https://api.cakto.com.br/public_api/token/" --data-urlencode "client_id=$1" --data-urlencode "client_secret=$2" 2>/dev/null; }
if [ -n "$CID" ] && token_cakto "$CID" "$CSEC"; then
  echo "   ✓ Cakto já conectada"
else
  echo ""
  echo "   No painel da Cakto, abra a área de API (chaves de API / integrações) e crie uma chave"
  echo "   com permissão de ler pedidos. Ela tem duas partes: client_id e client_secret."
  echo "   (O client_secret só aparece na hora em que a chave é criada: copie logo.)"
  echo ""
  while true; do
    printf "   client_id (ou só Enter para pular): "
    read -r CID < "$TTY" || CID=""
    [ -z "$CID" ] && { echo "   Pulado: quando alguém pagar, mande 'pago 19999999999' para o bot."; break; }
    printf "   client_secret (não aparece na tela): "
    read -rs CSEC < "$TTY" || CSEC=""
    echo ""
    if token_cakto "$CID" "$CSEC"; then
      gravar cakto.client_id "$CID"; gravar cakto.client_secret "$CSEC"
      echo "   ✓ Cakto conectada"; break
    fi
    echo "   ✗ A Cakto recusou essa chave. Confira se copiou sem espaços e tente de novo."
  done
fi

cat <<EOF

✅ Pronto! Tudo instalado.

Como funciona:
 • O bot entra no WhatsApp como um "WhatsApp Web" (Aparelhos conectados). O WhatsApp Web
   que você já usa continua funcionando ao mesmo tempo.
 • Ele só fala com os restaurantes da sua lista (leads.csv). Suas outras conversas ficam intocadas.
 • Se você responder um cliente pelo celular ou WhatsApp Web, o bot para com aquele contato.
 • Depois que manda o link de pagamento, o bot confere os pedidos pagos na Cakto a cada
   3 minutos (e na hora, se o cliente disser "paguei"). Achou o telefone dele: ativa sozinho.
   Ele confirma o WhatsApp dos pedidos e as mesas, ativa o cardápio, manda os QR codes e
   depois muda preços, pratos e horários sempre que o restaurante pedir.
 • Se a pessoa pagou com outro telefone, o bot te mostra os pedidos e você confirma
   mandando do seu WhatsApp ($DONO) para o número do bot:  pago 19999999999
   Outros comandos: parar 19999999999 | voltar 19999999999 | ajuda

EOF
printf "Ligar o bot agora? [S/n] "
read -r R < "$TTY" || R=n
case "$R" in [nN]*) echo "Quando quiser: bash \"$PASTA/Iniciar.command\"";; *) exec bash "$PASTA/Iniciar.command";; esac
