---
name: cardapio-digital
description: Negócio de cardápio digital para restaurantes. Acha restaurantes sem cardápio digital, monta e publica uma demonstração com o cardápio real deles (app com pedido pelo WhatsApp, QR code de mesa), escreve a mensagem de venda e, quando o restaurante compra, ativa a versão final e cuida das atualizações de preço. Use quando o usuário falar em cardápio digital, app de cardápio, QR code de mesa, prospectar restaurantes/lanchonetes/pizzarias/bares, criar ou atualizar o cardápio de um cliente, mudar preço de prato, ativar um cliente, ou publicar os cardápios.
---

# Cardápio digital: do lead ao cliente pagando

O produto é um app web (abre no navegador, dá para "instalar" na tela do celular) com o cardápio do restaurante, busca, comanda e pedido que chega pronto no WhatsApp do restaurante, **sem comissão de iFood**. Cada restaurante é um arquivo JSON em `restaurantes/`, e `node gerar.js` monta o app em `dist/<slug>/`.

Caminhos relativos à pasta desta skill.

## Fluxo do negócio

1. **Prospectar** restaurantes sem cardápio digital (ver `references/prospeccao-restaurantes.md`).
2. **Montar a demonstração** com o cardápio real deles (`demo: true`).
3. **Publicar** e escrever a mensagem com o link. O envio pode ser feito pelo bot de WhatsApp da skill `vender-sites-whatsapp` (coluna `mensagem` do `leads.csv`) ou à mão pelo usuário.
4. **Fechou?** Troque para `demo: false`, confirme o WhatsApp, horários e preços com o dono, publique e entregue o cartaz de QR code (`dist/<slug>/mesa.html`).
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
| `pedido.modos` | não | `entrega`, `retirada`, `mesa`. Vazio = só cardápio, sem pedido |
| `pedido.taxa_entrega`, `pedido.pedido_minimo`, `pedido.pagamentos` | não | números em reais; lista de formas de pagamento |
| `categorias[].itens[]` | sim | `nome`, `descricao`, `preco` (número, ex. `39.9`) **ou** `variacoes: [{nome, preco}]` (tamanhos). `tags` opcionais (ex. `"mais pedido"`, `"vegetariano"`). `foto` opcional (URL) |
| `capa`, `logo` | não | URL de imagem. Sem foto o app continua bonito: não invente nem pegue imagem de banco de fotos para parecer prato deles |
| `demo` | sim | `true` mostra a faixa de demonstração, não envia pedidos e não aparece no Google |

Regras para a demonstração:
- Use **só** o que o restaurante publicou (cardápio no Instagram, Google Maps, site, iFood). Não invente prato, preço ou descrição. Se um preço estiver ilegível, deixe o item de fora.
- Se o usuário mandar fotos do cardápio impresso, transcreva com cuidado e confira os totais de itens por categoria.
- Fotos de prato só com permissão do restaurante (na versão final, peça as fotos para o dono).

Depois de editar: `node gerar.js <slug>` valida o arquivo e mostra erros em português. Para ver no computador, abra `dist/<slug>/index.html` no navegador.

## Publicar

Hospedagem recomendada: **Cloudflare Pages**, de graça e liberada para uso comercial. Um projeto só serve todos os clientes em `https://<projeto>.pages.dev/<slug>/` (depois dá para usar domínio próprio).

Configuração única (o usuário faz uma vez, com você guiando):
1. Criar um repositório no GitHub (pode ser privado) e subir esta pasta.
2. No Cloudflare: Workers & Pages > Create > Pages > Connect to Git > escolher o repositório.
   - Build command: `npm install && node gerar.js`
   - Build output directory: `dist`
3. Copiar o endereço gerado (`https://xxxx.pages.dev`) para `base_url` em `config.json` e fazer commit.

Depois disso, publicar = fazer commit e push dos arquivos de `restaurantes/`: o Cloudflare gera e publica sozinho em cerca de 1 minuto. Se esta sessão tiver o repositório do usuário, faça o commit e o push você mesmo.

Sem GitHub, a alternativa é publicar direto do computador do usuário: `npx wrangler login` uma vez, depois `npm run publicar`.

Não publique cardápios de restaurantes reais como artifact do claude.ai: use só o site do usuário, com a faixa de demonstração.

## Mensagem de venda (primeira abordagem)

Curta, com o link e um motivo concreto para eles. Exemplo (adapte ao gancho):
> Oi! Aqui é o [nome], faço cardápios digitais para restaurantes de [cidade]. Montei uma demonstração do cardápio da [restaurante] com os pratos de vocês: [link]
> O cliente escolhe, monta o pedido e ele chega pronto no WhatsApp de vocês, sem pagar comissão. Também gera um QR code para as mesas.
> Posso te explicar como funciona? Se não fizer sentido, é só falar que eu não insisto.

Gancho forte para quem está no iFood: o iFood cobra uma comissão alta por pedido, e o pedido direto pelo WhatsApp não paga nada. Não cite o percentual exato sem conferir o valor atual.

## Preço sugerido (o usuário decide)

- Criação: R$ 197 a R$ 497 (inclui o cartaz de QR code para imprimir).
- Mensalidade: R$ 39 a R$ 89 (hospedagem e atualizações de preço e pratos sem limite).
- Custo para o usuário: zero com Cloudflare Pages e GitHub gratuitos.
