---
name: cardapio-digital
description: Negócio de cardápio digital por QR code para restaurantes. O cliente do restaurante escaneia o QR da mesa e vê o cardápio, pede, chama o garçom e pede a conta pelo WhatsApp do restaurante. Acha restaurantes sem cardápio digital, monta e publica (Vercel) uma demonstração com o cardápio real deles, escreve a mensagem de venda e, quando o restaurante compra, ativa a versão final e cuida das atualizações de preço. Use quando o usuário falar em cardápio digital, app de cardápio, QR code de mesa, prospectar restaurantes/lanchonetes/pizzarias/bares, criar ou atualizar o cardápio de um cliente, mudar preço de prato, ativar um cliente, ou publicar os cardápios.
---

# Cardápio digital: do lead ao cliente pagando

O produto é um cardápio digital acessado **pelo QR code da mesa, dentro do restaurante**. Cada mesa tem seu QR, que já leva o número dela (`.../<slug>/?mesa=7`). O cliente vê o cardápio, monta a comanda e o pedido chega pronto no WhatsApp do restaurante com o número da mesa. Também tem botões **Chamar garçom** e **Pedir a conta**. Entrega e retirada são opcionais.

Cada restaurante é um arquivo JSON em `restaurantes/`. `node gerar.js` monta o app em `dist/<slug>/`, os QR codes em `dist/<slug>/qr/` (SVG e PNG de 1200 px por mesa, mais um `geral` sem mesa para balcão ou vitrine) e os cartazes para imprimir em `dist/<slug>/mesas.html`. Tudo fica hospedado na **Vercel**.

Caminhos relativos à pasta desta skill.

## Fluxo do negócio

1. **Prospectar** restaurantes sem cardápio digital (ver `references/prospeccao-restaurantes.md`).
2. **Montar a demonstração** com o cardápio real deles (`demo: true`).
3. **Publicar** e escrever a mensagem com o link. O envio pode ser feito pelo bot de WhatsApp da skill `vender-sites-whatsapp` (coluna `mensagem` do `leads.csv`) ou à mão pelo usuário.
4. **Fechou?** Confirme com o dono: WhatsApp que recebe os pedidos (de preferência um celular que fica no caixa ou com o garçom), número de mesas, horários e preços. Troque para `demo: false`, ajuste `mesas`, publique e entregue os QR codes: `mesas.html` para imprimir em casa (4 por folha A4) ou os PNG da pasta `qr/` para a gráfica (adesivo de mesa, display de acrílico).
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

## Publicar (Vercel)

O endereço dentro dos QR codes **não pode mudar**: eles ficam impressos nas mesas. Por isso:
- Use sempre o mesmo projeto da Vercel e o mesmo `slug` para cada restaurante. Nunca renomeie um slug de cliente ativo.
- Recomende ao usuário um domínio próprio (ex.: `cardapio.seudominio.com.br`) antes do primeiro cliente pagante. Com ele, dá para trocar de plano ou de hospedagem sem reimprimir nada.
- `base_url` em `config.json`: deixe vazio para usar o domínio de produção da Vercel automaticamente (variável `VERCEL_PROJECT_PRODUCTION_URL` no build) ou preencha com o domínio próprio.

Configuração única (o usuário faz, com você guiando):
1. Criar um repositório no GitHub (pode ser privado), por exemplo `cardapios`, e adicioná-lo a esta sessão. Você envia esta pasta para lá.
2. Na Vercel: Add New > Project > importar o repositório. O `vercel.json` já define instalação, build (`node gerar.js`) e saída (`dist`). Clicar em Deploy.
3. Opcional: Settings > Domains para o domínio próprio, e então preencher `base_url`.

Depois disso, **publicar = commit + push** dos arquivos de `restaurantes/` na branch `main`: a Vercel gera e publica sozinha em cerca de 1 minuto. Peça confirmação ao usuário antes do primeiro push de cada sessão.

Plano da Vercel: o plano gratuito (Hobby) é só para uso pessoal, sem fins comerciais. Para cobrar dos restaurantes, o usuário precisa do plano Pro. Lembre o usuário disso quando ele fechar o primeiro cliente.

Não publique cardápios de restaurantes reais como artifact do claude.ai: use só o site do usuário, com a faixa de demonstração.

## Mensagem de venda (primeira abordagem)

Curta, com o link e um motivo concreto para eles. Exemplo (adapte ao gancho):
> Oi! Aqui é o [nome], faço cardápios digitais por QR code para restaurantes de [cidade]. Montei uma demonstração com os pratos da [restaurante]: [link]
> O cliente escaneia o QR da mesa, vê o cardápio no celular e o pedido chega no WhatsApp de vocês já com o número da mesa. Também dá para chamar o garçom e pedir a conta. E, quando o preço muda, é só me avisar: não precisa reimprimir cardápio.
> Posso te mostrar como funciona? Se não fizer sentido, é só falar que eu não insisto.

Argumentos que funcionam: menos espera pelo garçom nos horários cheios, cardápio sempre atualizado (sem plastificar de novo), fotos dos pratos ajudam a vender, e o cliente pode pedir mais uma rodada sem chamar ninguém.

## Preço sugerido (o usuário decide)

- Criação: R$ 197 a R$ 497 (inclui os QR codes de todas as mesas, prontos para imprimir ou mandar para a gráfica).
- Mensalidade: R$ 39 a R$ 89 (hospedagem e atualizações de preço e pratos sem limite).
- Custo para o usuário: plano Pro da Vercel (cerca de US$ 20/mês, serve todos os clientes) e domínio próprio (cerca de R$ 40/ano no registro.br). Com 2 ou 3 clientes, a mensalidade já paga os custos.
