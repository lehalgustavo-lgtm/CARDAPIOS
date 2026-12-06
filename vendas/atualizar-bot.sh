#!/bin/bash
# Nome antigo: agora tudo está no mesa-digital.sh (roteiro, bot novo, atendimento pós-pagamento).
BASE="${BASE:-https://raw.githubusercontent.com/lehalgustavo-lgtm/CARDAPIOS/main/vendas}"
curl -fsSL "$BASE/mesa-digital.sh" | BASE="$BASE" bash -s -- "$@"
