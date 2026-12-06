# Prospecção de restaurantes

Objetivo: lista de restaurantes que se beneficiam de um cardápio digital próprio, com o cardápio público deles em mãos para montar a demonstração.

## Quem procurar

Bons alvos (em ordem). O produto é usado dentro do restaurante, então **precisa ter mesas**:
1. **Bares, pizzarias, hamburguerias e restaurantes com salão movimentado.** O QR na mesa reduz a espera pelo garçom nos horários cheios e facilita pedir mais uma rodada.
2. **Cardápio físico gasto ou desatualizado**, com preço riscado ou etiqueta colada (aparece em fotos no Google Maps), ou cardápio só como foto/PDF no Instagram.
3. **Boa avaliação no Google Maps** com muitas fotos do salão: o negócio vai bem e cuida da imagem.
4. Lanchonetes e cafés com mesas, e praças de alimentação independentes.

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

Para usar o bot de WhatsApp (skill `vender-sites-whatsapp`), gere o `leads.csv` com as colunas de lá mais a coluna `demo` com o link da demonstração (`<base_url>/<slug>/`). Preencha bem `nicho` (pizzaria, bar, hamburgueria...) e `gancho` (detalhe real): o bot usa os dois para escrever uma mensagem diferente para cada negócio. Deixe `mensagem` vazia, a não ser que queira um texto fixo (balões separados por `||`).

Exemplo:
```
nome,telefone,cidade,nicho,tem_site,site,instagram,gancho,fonte,mensagem,followup,demo
Pizzaria Bella,5519999999999,Campinas,pizzaria,nao,,@bella,"4,8 no Google e massa de fermentação natural",maps,,,https://lehalgustavo-lgtm.github.io/CARDAPIOS/pizzaria-bella/
```
(Se o gancho tiver vírgula, coloque-o entre aspas.)

Ritmo sugerido: 10 a 20 demonstrações por semana. Cada uma leva poucos minutos para você montar, e o usuário consegue acompanhar as respostas.
