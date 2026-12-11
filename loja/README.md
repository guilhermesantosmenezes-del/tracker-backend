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

## Fonte da marca (CS Modula Stamp): precisa de licença antes de publicar

Os títulos usam a CS Modula Stamp, a fonte que o Guilherme escolheu. O arquivo em `site/fonts/cs-modula-stamp-demo.woff2` é a **versão demo**: só tem letras A–Z sem acento e a licença é para uso pessoal. Números, acentos e pontuação aparecem na Archivo.

Antes de colocar a loja no ar: compre a licença comercial (com uso em site/webfont) com o autor da fonte, gere o `.woff2` da versão completa e troque o arquivo. Sem isso, não publique.

## Passo a passo para colocar no ar (quando você aprovar)

1. Criar conta grátis no Cloudflare.
2. Mercado Pago: em *Suas integrações*, criar uma aplicação "Checkout Pro" e copiar o **Access Token** (primeiro o de teste).
3. Melhor Envio: criar conta, gerar um **token** em *Integrações → Permissões de acesso* (escopo de cotação).
4. PayPal: conta Business, criar um app em developer.paypal.com e copiar **Client ID** e **Secret**.
5. Na pasta `worker/`: `npm install`, `npx wrangler kv namespace create PEDIDOS` (colar o id no `wrangler.toml`),
   cadastrar cada chave com `npx wrangler secret put NOME` e rodar `npm run publicar`.
6. Colocar o endereço do servidor em `window.LOJA_API`, no `site/index.html`, e publicar a pasta `site/` no Cloudflare Pages.
7. Fazer uma compra de teste em cada forma de pagamento. Só depois trocar `MELHOR_ENVIO_SANDBOX` e `PAYPAL_SANDBOX` para `nao` e usar as chaves de produção.
8. Por último, apontar o domínio suaparanoia.com.br para a loja nova e cancelar a Nuvemshop.

## Ver os pedidos

Abra `/#/admin` na loja e digite a senha cadastrada em `ADMIN_SENHA`. Aparecem nome, e-mail, telefone,
endereço, CPF, tamanhos e status do pagamento (o Mercado Pago avisa a loja quando o Pix ou o boleto é pago).
As vendas também aparecem nos painéis do Mercado Pago e do PayPal.

## Testar no computador

```bash
cd loja/site && python3 -m http.server 8080      # abre a loja em http://localhost:8080
cd loja/worker && npm install && npm run teste    # testes do frete e dos pagamentos (sem internet)
```

## Instagram na vitrine

A home mostra os 6 posts mais recentes do @sua.paranoia, buscados pelo Worker em `GET /api/instagram` (guardados 1 hora no KV, token renovado sozinho).
Para ligar: crie um app no Meta for Developers com "API do Instagram com login do Instagram", gere o token de longa duração da conta @sua.paranoia (conta profissional) e cadastre com `npx wrangler secret put INSTAGRAM_TOKEN`. Não tem custo.
