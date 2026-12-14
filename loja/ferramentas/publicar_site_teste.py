"""Envia os arquivos de loja/site para o KV SITE do Worker loja-paranoia (versão de teste no workers.dev).

Uso: python3 loja/ferramentas/publicar_site_teste.py <pasta-do-site> <id-da-conta> <id-do-kv>
A pasta deve ser uma cópia de loja/site com window.LOJA_API apontando para o servidor
(em index.html e painel/index.html). Precisa do token da API do Cloudflare no cabeçalho
Authorization (nesta nuvem, o proxy põe sozinho).
"""
import base64, hashlib, json, os, subprocess, sys

raiz, conta, kv = sys.argv[1:4]
base = f'https://api.cloudflare.com/client/v4/accounts/{conta}/storage/kv/namespaces/{kv}'
url = f'{base}/bulk'
# O KV grátis só aceita 1.000 gravações por dia na conta inteira (pedidos dependem disso):
# grava só os arquivos que mudaram desde a última publicação (lista de hashes na chave __hashes).
r = subprocess.run(['curl', '-s', f'{base}/values/__hashes'], capture_output=True, text=True)
try:
    hashes = json.loads(r.stdout)
    if not isinstance(hashes, dict) or 'errors' in hashes: hashes = {}
except ValueError:
    hashes = {}
novos = dict(hashes)
itens = []
iguais = 0
for pasta, _, arquivos in os.walk(raiz):
    for nome in arquivos:
        caminho = os.path.join(pasta, nome)
        chave = os.path.relpath(caminho, raiz)
        if chave.startswith('_'):
            continue  # _headers e _redirects: o Worker já faz isso
        dados = open(caminho, 'rb').read()
        h = hashlib.sha256(dados).hexdigest()
        if hashes.get(chave) == h:
            iguais += 1
            continue
        novos[chave] = h
        itens.append({'key': chave, 'value': base64.b64encode(dados).decode(), 'base64': True})
if itens:
    itens.append({'key': '__hashes', 'value': base64.b64encode(json.dumps(novos).encode()).decode(), 'base64': True})

for i in range(0, len(itens), 300):
    with open('/tmp/lote-site.json', 'w') as f:
        json.dump(itens[i:i + 300], f)
    r = subprocess.run(['curl', '-s', '-X', 'PUT', url, '-H', 'Content-Type: application/json', '--data-binary', '@/tmp/lote-site.json'], capture_output=True, text=True)
    print(i, r.stdout[:160])
print('arquivos enviados:', max(len(itens) - 1, 0), '| iguais, sem gravar:', iguais)
