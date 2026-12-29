#!/bin/sh
# Publica a prévia de teste. O wrangler trataria .js como código; os .txt levam o arquivo como texto.
set -e
cd "$(dirname "$0")"
cp loja/js/loja.js loja/js/loja.js.txt
cp loja/js/teste.js loja/js/teste.js.txt
CLOUDFLARE_API_TOKEN=${CLOUDFLARE_API_TOKEN:-dummy} CLOUDFLARE_ACCOUNT_ID=6906ce2c3f185de255ebe0093964b962 npx -y wrangler@4 deploy "$@"
