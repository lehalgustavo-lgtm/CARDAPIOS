#!/bin/bash
# Mesa Digital no servidor: o bot roda 24 horas numa máquina na nuvem (Ubuntu), com o seu Mac desligado.
# Uso, dentro do servidor (Google Cloud e2-micro, Oracle Cloud etc.; Ubuntu ou Debian):
#   curl -fsSL https://raw.githubusercontent.com/lehalgustavo-lgtm/CARDAPIOS/main/vendas/servidor.sh -o servidor.sh && bash servidor.sh
# Pode rodar de novo quando quiser: atualiza o bot e mantém conversas, leads, chaves e a conexão do WhatsApp.
set -e
BASE="${BASE:-https://raw.githubusercontent.com/lehalgustavo-lgtm/CARDAPIOS/main/vendas}"
ZIP="${ZIP:-$BASE/Mesa-Digital.zip}"
PASTA="$HOME/mesa-digital"
BOT="$PASTA/bot"
ENVF="$BOT/.servidor.env"
TTY=/dev/tty
export PATH="$HOME/.local/bin:$PATH"
perg() { local r; read -r -p "$1" r < "$TTY"; echo "$r"; }
# entrou como root (comum em VPS) e sem sudo instalado: roda direto
if [ "$(id -u)" = 0 ] && ! command -v sudo >/dev/null; then sudo() { [ "$1" = "-E" ] && shift; "$@"; }; export -f sudo; fi

echo "=== Mesa Digital: instalando no servidor ==="

echo "1/7 Memória extra (swap) para máquinas pequenas..."
if [ "$(free -m | awk '/Mem:/{print $2}')" -lt 3000 ] && ! swapon --show | grep -q /swapfile; then
  sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile >/dev/null && sudo swapon /swapfile
  grep -q /swapfile /etc/fstab || echo "/swapfile none swap sw 0 0" | sudo tee -a /etc/fstab >/dev/null
fi
sudo timedatectl set-timezone America/Sao_Paulo 2>/dev/null || true

echo "2/7 Programas (Node.js, unzip)..."
sudo apt-get update -qq
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq curl unzip ca-certificates >/dev/null
if ! node -v 2>/dev/null | grep -qE '^v(2[0-9]|[3-9][0-9])'; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - >/dev/null
  sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq nodejs >/dev/null
fi
echo "   Node $(node -v)"

echo "3/7 Baixando o bot..."
TMP="$(mktemp -d)"
curl -fsSL "$ZIP" -o "$TMP/m.zip"
unzip -q "$TMP/m.zip" -d "$TMP/x"
NOVO="$(find "$TMP/x" -maxdepth 2 -type d -name bot -exec dirname {} \; | head -1)"
mkdir -p "$BOT"
# troca só o programa; config.json, data/, auth/ e .servidor.env ficam
cp -r "$NOVO/." "$PASTA/"
rm -rf "$TMP"
(cd "$BOT" && npm install --omit=dev --no-audit --no-fund --loglevel=error)

echo "4/7 Claude (o cérebro do bot, pela sua assinatura do claude.ai)..."
command -v claude >/dev/null || curl -fsSL https://claude.ai/install.sh | bash >/dev/null
touch "$ENVF" && chmod 600 "$ENVF"
claude_ok() { (set -a; . "$ENVF"; set +a; unset ANTHROPIC_API_KEY; cd /tmp && timeout 120 claude -p "Responda só: ok" --tools "" --model haiku --no-session-persistence 2>/dev/null) | grep -qi ok; }
until claude_ok; do
  echo "   No Terminal do MAC, rode:  claude setup-token"
  echo "   Ele abre o navegador para você autorizar e mostra um código que começa com sk-ant-oat."
  T="$(perg "   Cole o código aqui: ")"
  T="$(echo "$T" | tr -d '[:space:]')"
  [ -n "$T" ] || continue
  grep -v '^CLAUDE_CODE_OAUTH_TOKEN=' "$ENVF" > "$ENVF.t" || true
  echo "CLAUDE_CODE_OAUTH_TOKEN=$T" >> "$ENVF.t" && mv "$ENVF.t" "$ENVF" && chmod 600 "$ENVF"
  claude_ok || echo "   ✗ Não funcionou. Confira se copiou o código inteiro."
done
echo "   ✓ Claude funcionando"

echo "5/7 Seus dados (configuração, leads e conversas)..."
if [ ! -f "$BOT/config.json" ]; then
  echo "   No Mac, abra a pasta mesa-digital-2 e dê dois cliques em Levar-para-servidor.command"
  echo "   (ele copia tudo). Volte aqui, cole com Command+V e aperte Enter."
  echo "   Se preferir configurar do zero, digite só: novo"
  : > "$TMP.b64"
  while IFS= read -r l < "$TTY"; do
    l="$(echo "$l" | tr -d '[:space:]')"
    [ "$l" = novo ] && break
    [ "$l" = FIM ] && break
    echo "$l" >> "$TMP.b64"
  done
  if [ -s "$TMP.b64" ] && base64 -d "$TMP.b64" | tar xzf - -C "$BOT"; then
    echo "   ✓ Dados do Mac importados"
  else
    (cd "$BOT" && node src/configurar.js < "$TTY")
  fi
  rm -f "$TMP.b64"
else
  echo "   ✓ Já configurado (para mudar: cd ~/mesa-digital/bot && node src/configurar.js)"
fi

echo "6/7 Ligando o bot sozinho, sempre (volta sozinho se o servidor reiniciar)..."
sudo tee /etc/systemd/system/mesa-digital.service >/dev/null <<EOF
[Unit]
Description=Mesa Digital (bot de vendas no WhatsApp)
After=network-online.target
Wants=network-online.target

[Service]
User=$USER
WorkingDirectory=$BOT
EnvironmentFile=$ENVF
Environment=PATH=$HOME/.local/bin:/usr/local/bin:/usr/bin:/bin
UnsetEnvironment=ANTHROPIC_API_KEY
ExecStart=$(command -v node) src/index.js
Restart=always
RestartSec=30
# código 3 = número desconectado ou bloqueado no WhatsApp: não fica tentando de novo
RestartPreventExitStatus=3

[Install]
WantedBy=multi-user.target
EOF
sudo tee /usr/local/bin/mesa >/dev/null <<'EOF'
#!/bin/bash
if [ "$(id -u)" = 0 ] && ! command -v sudo >/dev/null; then sudo() { "$@"; }; fi
# Atalhos: mesa log | mesa status | mesa relatorio | mesa parar | mesa ligar | mesa atualizar | mesa parear
BOT="$HOME/mesa-digital/bot"
case "$1" in
  log) journalctl -u mesa-digital -f -n 60 -o cat ;;
  status) systemctl status mesa-digital --no-pager -n 15; [ -f "$BOT/data/ALERTA.txt" ] && cat "$BOT/data/ALERTA.txt" ;;
  relatorio) cd "$BOT" && node src/relatorio.js ;;
  parar) sudo systemctl stop mesa-digital && echo "Bot parado." ;;
  ligar) rm -f "$BOT/data/ALERTA.txt"; sudo systemctl restart mesa-digital && echo "Bot ligado. Veja com: mesa log" ;;
  atualizar) curl -fsSL "${BASE:-https://raw.githubusercontent.com/lehalgustavo-lgtm/CARDAPIOS/main/vendas}/servidor.sh" -o /tmp/s.sh && bash /tmp/s.sh ;;
  parear) sudo systemctl stop mesa-digital; rm -rf "$BOT/auth" "$BOT/data/identidade.txt"; bash "$HOME/mesa-digital/parear.sh" ;;
  *) echo "Use: mesa log | status | relatorio | parar | ligar | atualizar | parear" ;;
esac
EOF
sudo chmod +x /usr/local/bin/mesa

# Conectar o WhatsApp com código (no servidor não dá para escanear QR)
cat > "$PASTA/parear.sh" <<'EOF'
#!/bin/bash
if [ "$(id -u)" = 0 ] && ! command -v sudo >/dev/null; then sudo() { "$@"; }; fi
BOT="$HOME/mesa-digital/bot"
cd "$BOT"
N=""
while [ "${#N}" -lt 12 ]; do
  read -r -p "Número de VENDAS do bot, com DDD (ex.: 11999998888): " N < /dev/tty
  N="$(echo "$N" | tr -cd '0-9')"; { [ "${#N}" = 10 ] || [ "${#N}" = 11 ]; } && N="55$N"
done
LOG="$(mktemp)"
set -a; . "$BOT/.servidor.env"; set +a
PAREAR="$N" node src/index.js > "$LOG" 2>&1 &
PID=$!
tail -f "$LOG" & TP=$!
# o bot sai sozinho assim que conecta (ou desiste em 10 minutos)
( sleep 600; kill $PID 2>/dev/null ) & TO=$!
wait $PID 2>/dev/null; kill $TP $TO 2>/dev/null
grep -q "Pareamento concluído" "$LOG" && echo "✓ WhatsApp conectado." || { echo "✗ Não conectou. Rode: mesa parear"; exit 1; }
rm -f "$BOT/data/ALERTA.txt"
sudo systemctl restart mesa-digital
EOF
chmod +x "$PASTA/parear.sh"

echo "7/7 WhatsApp..."
sudo systemctl daemon-reload
sudo systemctl enable mesa-digital >/dev/null 2>&1
if [ -f "$BOT/auth/creds.json" ]; then
  sudo systemctl restart mesa-digital
else
  echo "   ANTES: desligue o bot do Mac (feche a janela dele). Nunca deixe os dois ligados."
  echo "   No celular de vendas: WhatsApp > Aparelhos conectados > toque no aparelho antigo do bot > Desconectar."
  bash "$PASTA/parear.sh"
fi
echo
echo "✅ Pronto! O bot está rodando no servidor 24h. Pode desligar o Mac."
echo "   Ver o que ele está fazendo:  mesa log     (para sair: Ctrl+C, o bot continua)"
echo "   Relatório:                   mesa relatorio"
echo "   Outros:                      mesa status | parar | ligar | atualizar | parear"
