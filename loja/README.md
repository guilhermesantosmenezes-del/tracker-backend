# Loja PARANOIA (fora da Nuvemshop)

Primeira versão da nova loja do suaparanoia.com.br. Custo fixo: **R$ 0 por mês**.
Você só paga a taxa de cada venda ao Mercado Pago ou ao PayPal, como já acontece hoje.

## Como funciona, em linguagem simples

| Parte | Onde fica | Custo |
|---|---|---|
| Vitrine, páginas de produto, carrinho e checkout (`site/`) | Cloudflare Pages | grátis |
| Servidor pequeno que calcula frete e cria o pagamento (`worker/`) | Cloudflare Workers | grátis até 100 mil acessos por dia |
| Lista de pedidos | Cloudflare KV | grátis |
| Frete no Brasil (Correios e transportadoras, preço real) | Melhor Envio | grátis para usar; você paga só a etiqueta |
| Frete da Europe Collection (feita e enviada pela Printful) | Printful | grátis para usar; o frete é cobrado pela Printful em cada pedido |
| Pix, cartão em até 6x e boleto | Mercado Pago Checkout Pro | sem mensalidade, taxa por venda |
| Cartão internacional e PayPal (clientes de fora) | PayPal | sem mensalidade, taxa por venda |

O cliente nunca digita o cartão no seu site: ele paga na tela segura do Mercado Pago ou do PayPal.
O servidor recalcula preço e frete antes de cobrar, então ninguém consegue mudar o valor pelo navegador.

## Modo demonstração

Enquanto as chaves do Mercado Pago, PayPal e Melhor Envio não forem cadastradas, a loja funciona
inteira, mas o frete vem de uma tabela de exemplo (`site/frete-tabela.json`) e nenhum pagamento é cobrado.

## Regras da loja (iguais às da Nuvemshop hoje, ficam em `site/produtos.json` → `regras`)

- Frete grátis acima de R$ 290 (na opção mais barata).
- 11% de desconto levando 3 camisetas, 12% levando 4 ou mais.
- 4x sem juros, até 12x no cartão. O "sem juros" é ligado no painel do Mercado Pago (Seu negócio > Custos > Parcelamento sem acréscimo, até 4x): a loja paga a taxa de parcelamento, por volta de 6,7% da venda em 4x (tabela do Mercado Pago, conferir na conta).
- Pix com 5% de desconto. **Ainda não decidido**: hoje a loja dá 0%; 5% é a sugestão da pesquisa de público.

## Catálogo

`ferramentas/importar_nuvemshop.py` copia do site atual os produtos à venda (34 hoje): nome, tamanhos, cores,
modelos (Básica R$ 119,90 / Oversized R$ 149,90), disponibilidade, descrição, ficha técnica e fotos.
Rode de novo sempre que mudar algo na Nuvemshop, enquanto ela estiver no ar:

```bash
python3 loja/ferramentas/importar_nuvemshop.py
```

Ficam de fora só os produtos esgotados. A Europe Collection entra com preço em euro e só pode ser entregue em Portugal, Espanha, França, Alemanha, Dinamarca e Reino Unido (o preço em euro usa um câmbio aproximado: confira).

## O que ainda é suposição (troque antes de publicar)

- **Preços em dólar e euro** (por faixa de preço, em `ferramentas/importar_nuvemshop.py` → `EXTERIOR`).
- **Peso e caixa de envio** (350 g camiseta, 750 g moletom).
- **CEP de onde as peças saem** (`CEP_ORIGEM` em `worker/wrangler.toml`): 35430-205 (Ponte Nova, MG).
- **Tabela de frete internacional** em `site/frete-tabela.json`.
- Estoque: a Nuvemshop não mostra a quantidade, só se está disponível. A loja nova não controla estoque ainda.
- Tabela de medidas: falta receber as medidas reais.

## Fonte da marca: Manufacturing Consent (gratuita, uso comercial liberado)

Os títulos usam a Manufacturing Consent, uma fonte gótica que o Guilherme escolheu no lugar da CS Modula Stamp (essa era paga, e a versão demo não tinha acentos). A licença é a SIL Open Font License 1.1, que permite uso comercial e em site; o texto da licença está em `site/fonts/manufacturing-consent-OFL.txt` e deve ficar junto com a fonte. O efeito de carimbo nos títulos é uma textura (`site/img/carimbo.png`) aplicada por CSS: a fonte não foi alterada.

## Passo a passo para colocar no ar (quando você aprovar)

1. Criar conta grátis no Cloudflare.
2. Mercado Pago: em *Suas integrações*, criar uma aplicação "Checkout Pro" e copiar o **Access Token** (primeiro o de teste).
3. Melhor Envio: criar conta, gerar um **token** em *Integrações → Permissões de acesso* (escopo de cotação).
   No painel do Melhor Envio, em *Configurações → Transportadoras*, deixe ligadas as que atendem Ponte Nova. Em 12/12/2026 eram Correios, Jadlog e J&T (as outras não têm ponto de postagem na cidade). O servidor só mostra os serviços listados em `FRETE_SERVICOS` (o .Package Centralizado da Jadlog fica de fora: os pontos daqui não aceitam) no `wrangler.toml`; a lista de pontos por transportadora sai em `GET /api/admin/agencias` (com a senha do app). O site mostra todas as que voltarem na cotação, da mais barata para a mais cara, com os selos "Mais barato" e "Mais rápido". Algumas exigem levar o pacote a um ponto de postagem: confira no painel quais têm coleta ou ponto perto de você.
   Printful (Europe Collection): em developers.printful.com, criar um **token privado** só para a loja ligada à Nuvemshop, com permissão de leitura de pedidos e produtos, e cadastrar como `PRINTFUL_TOKEN`. O frete de cada peça é achado pelo id da variação, que é o mesmo da Nuvemshop. Se alguma peça não for encontrada, coloque `printful_id` (id da variante no catálogo da Printful) nessa variação. Sem o token, vale a tabela `printful_demo` de `frete-tabela.json`. Com o token, todo pedido pago da Europe Collection é criado sozinho na Printful como rascunho (você confirma lá), ou já confirmado se `PRINTFUL_CONFIRMAR` for `sim`. Quando a Printful despacha, o pedido vira "enviado" com o rastreio e o cliente recebe e-mail.
4. PayPal: conta Business, criar um app em developer.paypal.com e copiar **Client ID** e **Secret**.
5. Na pasta `worker/`: `npm install`, `npx wrangler kv namespace create PEDIDOS` (colar o id no `wrangler.toml`),
   cadastrar cada chave com `npx wrangler secret put NOME` e rodar `npm run publicar`.
6. Colocar o endereço do servidor em `window.LOJA_API`, no `site/index.html`, e publicar a pasta `site/` no Cloudflare Pages.
7. Fazer uma compra de teste em cada forma de pagamento. Só depois trocar `MELHOR_ENVIO_SANDBOX` e `PAYPAL_SANDBOX` para `nao` e usar as chaves de produção.
8. Por último, apontar o domínio suaparanoia.com.br para a loja nova e cancelar a Nuvemshop.

## App de gestão (iPhone e Android)

Fica em `site/painel/` e abre em `suaparanoia.com.br/painel/`. É um app web instalável (PWA): sem App Store,
sem Play Store e sem mensalidade. Entra com a senha `ADMIN_SENHA`, que vale por 30 dias em cada aparelho.

| Tela | O que faz |
|---|---|
| Início | vendas de hoje, 7 e 30 dias, pedidos a enviar, visitantes de hoje, gráfico de 14 dias |
| Pedidos | lista com filtros, dados do cliente, copiar endereço, WhatsApp do cliente, marcar como enviado com código de rastreio, anotação interna |
| Produtos | criar, editar, esconder ou apagar; fotos tiradas no celular (o app reduz antes de enviar); preço por modelo em real, dólar e euro; estoque por tamanho/cor |
| Acessos | quem está na loja agora e em que página, visitantes com número fixo (0001, 0002…), tempo em cada página, histórico completo de cada um (com o nome, se tiver conta), origem, países, aparelho e o caminho até a compra |
| Ajustes | frete grátis, desconto no Pix, parcelas, desconto por quantidade, WhatsApp |

Sem servidor configurado, o app abre em **demonstração**, com dados de exemplo guardados só no aparelho.

**Instalar:** no iPhone, abra o endereço no Safari → Compartilhar → *Adicionar à Tela de Início*.
No Android, abra no Chrome → *Instalar app*.

**O que precisa no Cloudflare (grátis):**

1. O mesmo KV dos pedidos (`PEDIDOS`) guarda também o catálogo editado e as fotos.
2. Para os acessos: `npx wrangler d1 create paranoia-acessos` e cole o id no `wrangler.toml` (bloco `ACESSOS`).
   As tabelas são criadas sozinhas. O contador não guarda IP. Quem toca em "Ok" no aviso da loja ganha um número
   fixo sorteado no navegador; quem toca em "Não contar" fica de fora. O histórico é apagado depois de 90 dias.
3. Contas de cliente (página `#/conta` da loja): ficam no mesmo KV. Crie um segredo próprio para as senhas:
   `npx wrangler secret put CLIENTE_SEGREDO` (qualquer texto longo; sem ele, o servidor usa a ADMIN_SENHA).
   A senha é guardada só como resumo protegido (PBKDF2). Quando a pessoa entra, o nome dela passa a aparecer
   no histórico de visitas daquele navegador. "Esqueci a senha" vai para o WhatsApp da loja.
4. E-mail para o cliente a cada etapa do pedido (pago, em produção, embalado, enviado com o código de rastreio,
   entregue, cancelado). Usa o **Resend**, grátis até 100 e-mails por dia e 3.000 por mês:
   - crie a conta em resend.com e adicione o domínio `suaparanoia.com.br` (eles mostram 3 ou 4 registros de DNS
     para colar onde o domínio está; sem isso o e-mail cai no spam ou nem sai);
   - crie uma chave de API e guarde no servidor: `npx wrangler secret put RESEND_API_KEY`;
   - confira `EMAIL_REMETENTE` e `EMAIL_RESPOSTA` no `wrangler.toml`.
   Sem a chave, o pedido muda de etapa normal e o app mostra "e-mail ainda não configurado".
   **Carrinho abandonado:** no checkout o e-mail vem primeiro, com a caixinha "pode me mandar um lembrete".
   Só quem marca entra. De hora em hora (cron grátis `[triggers]` no `wrangler.toml`) o servidor manda um único
   lembrete para quem parou há mais de 3 horas e não pagou, com um link que refaz o carrinho. O app mostra a
   lista em "Carrinhos parados", na tela Início. O carrinho some sozinho em 14 dias.
   **Voltou ao estoque:** na página do produto, quem quer um tamanho ou cor esgotado deixa o e-mail
   (`POST /api/aviso-estoque`). No app, cada variação mostra quantas pessoas esperam. Ao religar o estoque e
   salvar, cada uma recebe um e-mail e a fila some.
5. Coloque o endereço do servidor também em `window.LOJA_API` no `site/painel/index.html`.

Limites grátis que importam: KV aceita 1.000 gravações por dia (cada produto salvo ou foto é uma) e
o D1 aceita 100 mil linhas por dia (uma visita = 2 linhas, por causa do índice): dá ~50 mil páginas vistas por dia.

O endereço antigo `/#/admin` leva para o app.

## Testar no computador

```bash
cd loja/site && python3 -m http.server 8080      # abre a loja em http://localhost:8080
cd loja/worker && npm install && npm run teste    # testes do frete e dos pagamentos (sem internet)
```

## Instagram na vitrine

A home mostra os 6 posts mais recentes do @sua.paranoia, buscados pelo Worker em `GET /api/instagram` (guardados 1 hora no KV, token renovado sozinho).
Para ligar: crie um app no Meta for Developers com "API do Instagram com login do Instagram", gere o token de longa duração da conta @sua.paranoia (conta profissional) e cadastre com `npx wrangler secret put INSTAGRAM_TOKEN`. Não tem custo.
