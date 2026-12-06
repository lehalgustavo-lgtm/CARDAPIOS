# Prospecção de restaurantes

Objetivo: lista de restaurantes que se beneficiam de um cardápio digital próprio, com o cardápio público deles em mãos para montar a demonstração.

## Quem procurar

Bons alvos (em ordem):
1. **Só têm o cardápio como foto ou PDF no Instagram/WhatsApp.** É a dor mais clara: o cliente dá zoom numa foto e pergunta preço no direct.
2. **Dependem do iFood** para pedidos. Pitch: o mesmo cardápio serve para pedir na mesa, e o pedido direto não paga comissão.
3. **Têm site antigo ou nenhum**, mas boa avaliação no Google Maps (o negócio vai bem e cuida da imagem).
4. Bares e restaurantes com mesas: QR code na mesa reduz espera pelo garçom.

Descarte: quem já tem cardápio digital próprio bom (Goomer, Anota AI, site com pedido online), redes grandes e franquias (a decisão é da matriz).

## Como buscar

Use a busca na web com consultas como:
- `pizzaria <bairro> <cidade> instagram cardápio`
- `<tipo de restaurante> <cidade> delivery whatsapp`
- `melhores <tipo> em <cidade>` (listas de blogs e guias locais)
- `<nome do restaurante> cardápio`

Para cada candidato, anote:
- Nome, cidade, endereço, WhatsApp/telefone comercial público, Instagram.
- Onde está o cardápio hoje (foto no Instagram, PDF, iFood, site) e o link.
- Um **gancho** real: nota no Google, especialidade, tempo de casa, prato famoso.
- Cor da marca (logo, fachada, posts).

## Pegar o cardápio

- Se a página tiver o cardápio em texto (site, iFood, Goomer antigo), extraia nomes, descrições e preços.
- Se só houver fotos do cardápio e você não conseguir lê-las pela web, peça ao usuário para mandar prints aqui no chat: você lê as imagens e transcreve.
- Não chute preço. Item ilegível fica de fora.
- Monte 1 JSON por restaurante em `restaurantes/<slug>.json` com `demo: true`.

## Lista para o envio

Para usar o bot de WhatsApp (skill `vender-sites-whatsapp`), gere o `leads.csv` com as colunas de lá e a coluna `mensagem` já com o link da demonstração (`<base_url>/<slug>/`). Balões separados por `||`.

Ritmo sugerido: 10 a 20 demonstrações por semana. Cada uma leva poucos minutos para você montar, e o usuário consegue acompanhar as respostas.
