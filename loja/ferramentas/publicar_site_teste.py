"""Envia os arquivos de loja/site para o KV SITE do Worker loja-paranoia (versão de teste no workers.dev).

Uso: python3 loja/ferramentas/publicar_site_teste.py <pasta-do-site> <id-da-conta> <id-do-kv>
A pasta deve ser uma cópia de loja/site com window.LOJA_API apontando para o servidor
(em index.html e painel/index.html). Precisa do token da API do Cloudflare no cabeçalho
Authorization (nesta nuvem, o proxy põe sozinho).
"""
import base64, json, os, subprocess, sys

raiz, conta, kv = sys.argv[1:4]
url = f'https://api.cloudflare.com/client/v4/accounts/{conta}/storage/kv/namespaces/{kv}/bulk'
itens = []
for pasta, _, arquivos in os.walk(raiz):
    for nome in arquivos:
        caminho = os.path.join(pasta, nome)
        chave = os.path.relpath(caminho, raiz)
        if chave.startswith('_'):
            continue  # _headers e _redirects: o Worker já faz isso
        itens.append({'key': chave, 'value': base64.b64encode(open(caminho, 'rb').read()).decode(), 'base64': True})

for i in range(0, len(itens), 300):
    with open('/tmp/lote-site.json', 'w') as f:
        json.dump(itens[i:i + 300], f)
    r = subprocess.run(['curl', '-s', '-X', 'PUT', url, '-H', 'Content-Type: application/json', '--data-binary', '@/tmp/lote-site.json'], capture_output=True, text=True)
    print(i, r.stdout[:160])
print('arquivos enviados:', len(itens))
