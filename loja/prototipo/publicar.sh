#!/bin/sh
# Publica o protótipo em https://paranoia-prototipo.suaparanoia.workers.dev
cd "$(dirname "$0")" && cp app.js app.js.txt && cp hero.js hero.js.txt && \
CLOUDFLARE_API_TOKEN=dummy CLOUDFLARE_ACCOUNT_ID=6906ce2c3f185de255ebe0093964b962 npx -y wrangler@4 deploy
