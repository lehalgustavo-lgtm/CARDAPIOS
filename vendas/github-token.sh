#!/bin/bash
# Troca a chave do GitHub do bot (a que publica as prévias e os sites), confere se ela GRAVA no
# repositório antes de salvar e liga o bot de novo. Uso: bash github-token.sh [pasta-do-bot]
set -u
PASTA="${1:-}"
if [ -z "$PASTA" ]; then
  for p in "$HOME/Downloads/mesa-digital-2" "$HOME/Downloads/mesa-digital" "$HOME/Downloads/vender-sites-whatsapp"; do
    [ -f "$p/bot/config.json" ] && { PASTA="$p"; break; }
  done
fi
[ -z "$PASTA" ] && PASTA="$(ls -td "$HOME"/Downloads/*/bot/config.json 2>/dev/null | head -1 | sed 's#/bot/config.json$##')"
if [ -z "$PASTA" ] || [ ! -f "$PASTA/bot/config.json" ]; then
  echo "❌ Não achei a pasta do bot em Downloads. Rode assim:  bash github-token.sh ~/Downloads/NOME-DA-PASTA"
  exit 1
fi
BOT="$PASTA/bot"
export PATH="$BOT/.runtime/node/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
command -v node >/dev/null 2>&1 || { echo "❌ Não achei o Node. Rode o Instalar.command primeiro."; exit 1; }
REPO="$(node -e 'try{console.log(require(process.argv[1]).github?.repo||"")}catch{}' "$BOT/config.json")"
[ -z "$REPO" ] && REPO="lehalgustavo-lgtm/CARDAPIOS"

cat <<EOF

=== Chave do GitHub do bot ===
Vou abrir a página do GitHub. Preencha assim:
 1. Token name: mesa-digital-bot      Expiration: 1 ano (ou "No expiration")
 2. Repository access: Only select repositories  >  ${REPO#*/}
 3. Permissions > Repository permissions:
       Contents: Read and write      Actions: Read-only
 4. Clique em "Generate token" e copie a chave (começa com github_pat_)

EOF
sleep 2
open "https://github.com/settings/personal-access-tokens/new" 2>/dev/null || true

testar() {
  local t="$1" c
  c=$(curl -s -o /dev/null -w "%{http_code}" -H "Authorization: Bearer $t" -H "User-Agent: mesa-digital-bot" "https://api.github.com/repos/$REPO")
  case "$c" in
    200) ;;
    401) echo "✗ O GitHub não reconheceu essa chave (copiada pela metade ou vencida)."; return 1 ;;
    403|404) echo "✗ Essa chave não tem acesso ao ${REPO#*/}. No passo 2, escolha Only select repositories > ${REPO#*/}."; return 1 ;;
    *) echo "✗ O GitHub respondeu $c. Confira a internet e tente de novo."; return 1 ;;
  esac
  c=$(curl -s -o /dev/null -w "%{http_code}" -X POST -H "Authorization: Bearer $t" -H "User-Agent: mesa-digital-bot" \
      -H "Content-Type: application/json" -d '{"content":"teste de permissao do bot","encoding":"utf-8"}' "https://api.github.com/repos/$REPO/git/blobs")
  case "$c" in
    201) return 0 ;;
    403|404) echo "✗ A chave só consegue LER. No passo 3, coloque Contents: Read and write."; return 1 ;;
    *) echo "✗ O GitHub respondeu $c ao testar a gravação."; return 1 ;;
  esac
}

while true; do
  printf "Cole a chave aqui e aperte Enter (ou só Enter para sair): "
  read -r TOKEN
  TOKEN="$(printf '%s' "$TOKEN" | tr -d '[:space:]')"
  [ -z "$TOKEN" ] && { echo "Saí sem mudar nada."; exit 0; }
  if testar "$TOKEN"; then break; fi
  echo "Crie outra chave seguindo os passos acima e cole de novo."
done
echo "✅ Chave conferida: ela consegue gravar no ${REPO#*/}."

# para o bot (se estiver ligado) para ele ler a chave nova ao ligar
if pgrep -f "node src/index.js" >/dev/null 2>&1; then
  echo "Parando o bot para trocar a chave..."
  pkill -f "node src/index.js" 2>/dev/null
  for i in $(seq 1 20); do pgrep -f "node src/index.js" >/dev/null 2>&1 || break; sleep 0.5; done
  pgrep -f "node src/index.js" >/dev/null 2>&1 && { pkill -9 -f "node src/index.js" 2>/dev/null; sleep 1; }
fi

TOKEN="$TOKEN" REPO="$REPO" BOT="$BOT" node - <<'NODE' || { echo "❌ Não consegui salvar no config.json."; exit 1; }
const fs = require("fs"), path = require("path");
const BOT = process.env.BOT;
const arq = path.join(BOT, "config.json");
const cfg = JSON.parse(fs.readFileSync(arq, "utf8"));
cfg.github = { ...(cfg.github || {}), repo: process.env.REPO, token: process.env.TOKEN };
fs.copyFileSync(arq, arq + ".antes-token");
fs.writeFileSync(arq + ".tmp", JSON.stringify(cfg, null, 2));
fs.renameSync(arq + ".tmp", arq);
// empresas da fila marcadas "sem prévia" por causa da chave antiga voltam a ganhar prévia
const arqE = path.join(BOT, "data", "estado.json");
if (fs.existsSync(arqE)) {
  const est = JSON.parse(fs.readFileSync(arqE, "utf8"));
  let n = 0;
  for (const [tel, d] of Object.entries(est.demos || {})) {
    if (d && d.achou === false && /token|permiss/i.test(d.erro || "") && !(est.contatos || {})[tel]) { delete est.demos[tel]; n++; }
  }
  fs.copyFileSync(arqE, arqE + ".antes-token");
  fs.writeFileSync(arqE + ".tmp", JSON.stringify(est, null, 2));
  fs.renameSync(arqE + ".tmp", arqE);
  if (n) console.log(`✅ ${n} empresa(s) da fila vão ganhar a prévia do site.`);
}
console.log("✅ Chave salva no config.json.");
NODE

echo
echo "Ligando o bot de novo (deixe esta janela aberta)..."
sleep 1
exec bash "$PASTA/Iniciar.command"
