---
name: cardapio-digital
description: Negócio de cardápio digital por QR code para restaurantes. O cliente do restaurante escaneia o QR da mesa e vê o cardápio, pede, chama o garçom e pede a conta pelo WhatsApp do restaurante. Acha restaurantes sem cardápio digital, monta e publica (GitHub Pages, grátis) uma demonstração com o cardápio real deles, escreve a mensagem de venda e, quando o restaurante compra, ativa a versão final e cuida das atualizações de preço. Use quando o usuário falar em cardápio digital, app de cardápio, QR code de mesa, prospectar restaurantes/lanchonetes/pizzarias/bares, criar ou atualizar o cardápio de um cliente, mudar preço de prato, ativar um cliente, ou publicar os cardápios.
---

# Cardápio digital: do lead ao cliente pagando

O produto é um cardápio digital acessado **pelo QR code da mesa, dentro do restaurante**. Cada mesa tem seu QR, que já leva o número dela (`.../<slug>/?mesa=7`). O cliente vê o cardápio, monta a comanda e o pedido chega pronto no WhatsApp do restaurante com o número da mesa. Também tem botões **Chamar garçom** e **Pedir a conta**. Entrega e retirada são opcionais.

Cada restaurante é um arquivo JSON em `restaurantes/`. `node gerar.js` monta o app em `dist/<slug>/`, os QR codes em `dist/<slug>/qr/` (SVG e PNG de 1200 px por mesa, mais um `geral` sem mesa para balcão ou vitrine) e os cartazes para imprimir em `dist/<slug>/mesas.html`. Tudo fica hospedado de graça no **GitHub Pages**, publicado automaticamente a cada mudança.

Caminhos relativos à pasta desta skill.

## Fluxo do negócio

1. **Prospectar** restaurantes sem cardápio digital (ver `references/prospeccao-restaurantes.md`).
2. **Montar a demonstração** com o cardápio real deles (`demo: true`).
3. **Publicar** e escrever a mensagem com o link. O envio pode ser feito pelo bot de WhatsApp da skill `vender-sites-whatsapp` ou à mão pelo usuário. Para o bot, ponha o link da demonstração na coluna `demo` do `leads.csv` e deixe `mensagem` vazia: ele escreve uma abordagem diferente para cada negócio, seguindo `vendas/roteiro-mesa-digital.md` (persuasão honesta, ângulo por tipo de negócio, fechamento com o link de pagamento). `vendas/atualizar-bot.sh` instala o roteiro e o código novo no bot do usuário.
4. **Fechou?** Confirme com o dono: WhatsApp que recebe os pedidos (de preferência um celular que fica no caixa ou com o garçom), número de mesas, horários e preços. Troque para `demo: false`, ajuste `mesas`, publique e entregue os QR codes: `mesas.html` para imprimir em casa (4 por folha A4) ou os PNG da pasta `qr/` para a gráfica (adesivo de mesa, display de acrílico).
   Com o bot (`vendas/mesa-digital.sh` instalado), isso é automático: depois de mandar o link de pagamento, o bot consulta os pedidos pagos na API da Cakto (`/public_api/orders/?status=paid`, chaves client_id/client_secret do usuário) a cada 3 minutos, e na hora quando o cliente diz "paguei", e ativa quem tiver o mesmo telefone. Se a pessoa pagou com outro telefone, o bot mostra os pedidos ao usuário, que confirma mandando `pago <número do restaurante>` do WhatsApp pessoal para o número do bot. O bot confirma WhatsApp dos pedidos e mesas com o restaurante, troca `demo` para `false`, grava `restaurantes/<slug>.json` pelo GitHub (token do usuário), espera o Actions publicar e manda o link de `mesas.html`. Depois, ele mesmo aplica pedidos de preço, prato, descrição, horário, endereço e Instagram, sempre mostrando a lista e pedindo "posso publicar?" antes. Foto, cor, logo, cobrança e cancelamento vão para o usuário.
5. **Manutenção mensal**: o dono manda as mudanças (preço novo, prato novo, foto) pelo WhatsApp do usuário, o usuário cola aqui, você edita o JSON e publica.
6. **Não fechou em 15 dias?** Apague `restaurantes/<slug>.json`, gere e publique de novo, para a demonstração sair do ar.

## Montar um restaurante

Copie `restaurantes/exemplo-cantina.json` como modelo. Campos:

| Campo | Obrigatório | Observação |
|---|---|---|
| `slug` | sim | vira o endereço: `.../<slug>/`. Minúsculas e hífen. Ex.: `pizzaria-bella-campinas` |
| `nome`, `descricao`, `cidade`, `endereco`, `maps_url`, `instagram` | `nome` sim | descrição curta e verdadeira (o que eles dizem de si mesmos) |
| `whatsapp` | para receber pedidos | 55 + DDD + número, só dígitos |
| `cor` | sim | cor da marca deles (do logo ou da fachada), em hex. Cores claras funcionam (o app ajusta o contraste) |
| `estilo` | não | `classico` (cantina, bistrô, padaria), `moderno` (hamburgueria, açaí, café), `boteco` (bar, espetinho, lanchonete) |
| `horarios` | não | `{"seg": "11:00-15:00, 18:00-23:00", ...}`. Dia sem chave = fechado. Turno pode passar da meia-noite (`18:00-02:00`) |
| `mesas` | não | quantidade de mesas: gera um QR por mesa (`mesa-01` ... `mesa-N`) |
| `pedido.modos` | não | padrão `["mesa"]`. Pode somar `retirada` e `entrega`. Vazio = só cardápio, sem pedido e sem botões de garçom |
| `pedido.taxa_entrega`, `pedido.pedido_minimo`, `pedido.pagamentos` | não | números em reais; lista de formas de pagamento |
| `categorias[].itens[]` | sim | `nome`, `descricao`, `preco` (número, ex. `39.9`) **ou** `variacoes: [{nome, preco}]` (tamanhos). `tags` opcionais (ex. `"mais pedido"`, `"vegetariano"`). `foto` opcional (URL) |
| `capa`, `logo` | não | URL de imagem. Sem foto o app continua bonito: não invente nem pegue imagem de banco de fotos para parecer prato deles |
| `demo` | sim | `true` mostra a faixa de demonstração, não envia pedidos e não aparece no Google |

Regras para a demonstração:
- Use **só** o que o restaurante publicou (cardápio no Instagram, Google Maps, site, iFood). Não invente prato, preço ou descrição. Se um preço estiver ilegível, deixe o item de fora.
- Se o usuário mandar fotos do cardápio impresso, transcreva com cuidado e confira os totais de itens por categoria.
- Fotos de prato só com permissão do restaurante (na versão final, peça as fotos para o dono).

Depois de editar: `node gerar.js <slug>` valida o arquivo e mostra erros em português. Para ver no computador, abra `dist/<slug>/index.html` no navegador.

## Publicar (GitHub Pages, grátis)

A publicação é automática: o workflow `.github/workflows/publicar.yml` roda a cada push na branch `main`, executa `node gerar.js` com o endereço do site e publica `dist/` no GitHub Pages. O endereço fica `https://<usuario>.github.io/cardapios/<slug>/`.

O endereço dentro dos QR codes **não pode mudar**: eles ficam impressos nas mesas. Então:
- Nunca renomeie o repositório nem o `slug` de um cliente ativo.
- Antes do primeiro cliente pagante, recomende um domínio próprio (ex.: `cardapio.seunome.com.br`, cerca de R$ 40/ano). Configurado em Settings > Pages > Custom domain, os QR codes passam a usá-lo sozinhos, e depois dá para trocar de hospedagem sem reimprimir.
- `base_url` em `config.json` fica vazio (o workflow informa o endereço). Preencha só para forçar outro.

Configuração única (o usuário faz, porque são ações na conta dele):
1. Criar o repositório público `cardapios` em github.com/new (sem README) e adicioná-lo a esta sessão. Você faz o primeiro push desta pasta.
2. Em Settings > Pages > Build and deployment > Source, escolher **GitHub Actions**. Depois, rodar de novo o workflow que falhou (aba Actions > Re-run).

Depois disso, **publicar = commit + push** em `main`. O site atualiza em 1 a 2 minutos. Acompanhe pela aba Actions do repositório (ou `gh run list`, se o `gh` estiver autenticado).

Limite do GitHub Pages: ele não é feito para hospedar negócios comerciais. Serve bem para as demonstrações e para começar. Quando os clientes pagantes crescerem, sugira migrar para Cloudflare Pages (também grátis, com uso comercial liberado), mantendo o mesmo domínio próprio para os QR codes continuarem valendo. O `vercel.json` também está pronto, para quem preferir a Vercel (plano Pro para uso comercial).

Não publique cardápios de restaurantes reais como artifact do claude.ai: use só o site do usuário, com a faixa de demonstração.

## Mensagem de venda (primeira abordagem)

Curta, com o link e um motivo concreto para eles. Exemplo (adapte ao gancho):
> Oi! Aqui é o [nome], faço cardápios digitais por QR code para restaurantes de [cidade]. Montei uma demonstração com os pratos da [restaurante]: [link]
> O cliente escaneia o QR da mesa, vê o cardápio no celular e o pedido chega no WhatsApp de vocês já com o número da mesa. Também dá para chamar o garçom e pedir a conta. E, quando o preço muda, é só me avisar: não precisa reimprimir cardápio.
> Posso te mostrar como funciona? Se não fizer sentido, é só falar que eu não insisto.

Argumentos que funcionam: menos espera pelo garçom nos horários cheios, cardápio sempre atualizado (sem plastificar de novo), fotos dos pratos ajudam a vender, e o cliente pode pedir mais uma rodada sem chamar ninguém.

## Preço e pagamento

Definidos pelo usuário (em `config.json` → `oferta`):
- **R$ 49,90 por mês**, sem taxa de criação. Inclui hospedagem, QR codes de todas as mesas e atualizações de pratos e preços.
- Pagamento pela assinatura na Cakto: https://pay.cakto.com.br/6ardr4c_1420246
- Mande o link só quando o restaurante disser que quer. A confirmação do pagamento é feita pelo usuário no painel da Cakto, não por você: só troque um restaurante para `demo: false` depois que o usuário confirmar que o pagamento entrou.
- Não prometa fidelidade, cancelamento ou reembolso: são regras da assinatura que o usuário define. Se o restaurante perguntar, passe para o usuário.
- Custo para o usuário: zero com o GitHub Pages. Recomendado depois: domínio próprio (cerca de R$ 40/ano no registro.br).
