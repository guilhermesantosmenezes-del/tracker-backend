#!/usr/bin/env python3
"""Copia o catálogo público da loja na Nuvemshop para a loja nova.

Lê as páginas públicas de suaparanoia.com.br (sem senha), pega nome, variações
(tamanho, cor, modelo), preço de cada variação, disponibilidade, descrição e fotos,
e grava em loja/site/produtos.json e loja/site/img/produtos/.

As regras da loja (frete grátis, descontos) e os preços no exterior que já estão
no produtos.json são mantidos. Rodar de novo atualiza tudo.

Uso: python3 loja/ferramentas/importar_nuvemshop.py
"""
import html
import io
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

from PIL import Image

LOJA = 'https://suaparanoia.com.br'
RAIZ = Path(__file__).resolve().parents[1] / 'site'
ARQ_PRODUTOS = RAIZ / 'produtos.json'
PASTA_IMG = RAIZ / 'img' / 'produtos'
LISTAS = ['/', '/produtos/', '/camiseta/', '/moletom/', '/acessorios/']
MAX_FOTOS = 6
AGENTE = 'Mozilla/5.0 (importador da loja Paranoia)'

# Preço no exterior por faixa de preço no Brasil. SUPOSIÇÃO: revise.
EXTERIOR = {
    45.0: {'USD': 13.0, 'EUR': 12.0}, 69.9: {'USD': 20.0, 'EUR': 19.0}, 119.9: {'USD': 34.0, 'EUR': 32.0},
    149.9: {'USD': 42.0, 'EUR': 39.0}, 169.9: {'USD': 48.0, 'EUR': 45.0}, 230.0: {'USD': 62.0, 'EUR': 58.0},
}

# SUPOSIÇÃO: câmbio usado quando o preço não está na tabela acima (Europe Collection).
CAMBIO = {'USD': 5.4, 'EUR': 5.9}


def preco_exterior(preco_brl):
    if round(preco_brl, 2) in EXTERIOR:
        return EXTERIOR[round(preco_brl, 2)]
    return {m: float(max(1, round(preco_brl / c)) - 0.1) for m, c in CAMBIO.items()}


def baixar(url, tentativas=3):
    for i in range(tentativas):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': AGENTE})
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read()
        except Exception as erro:  # noqa: BLE001 - rede instável: tenta de novo
            if i == tentativas - 1:
                raise
            print(f'  tentando de novo ({erro})', file=sys.stderr)
            time.sleep(2 * (i + 1))


def texto(url):
    return baixar(url).decode('utf-8', 'replace')


def links_de_produtos():
    vistos = []
    for lista in LISTAS:
        for pagina in range(1, 10):
            url = f'{LOJA}{lista}' + (f'?page={pagina}' if pagina > 1 else '')
            pagina_html = texto(url)
            novos = [s for s in dict.fromkeys(re.findall(r'/produtos/([a-z0-9-]+)/', pagina_html)) if s not in vistos]
            if not novos:
                break
            vistos.extend(novos)
            if lista == '/':
                break
    return vistos


def limpar_html(trecho):
    trecho = re.sub(r'<li[^>]*>\s*(<p[^>]*>)?', '• ', trecho)
    trecho = re.sub(r'<(br|/p|/li|/h\d)[^>]*>', '\n', trecho)
    trecho = html.unescape(re.sub(r'<[^>]+>', '', trecho)).replace('\xa0', ' ')
    linhas = [re.sub(r'[ \t]+', ' ', l).strip() for l in trecho.split('\n')]
    return [l for l in linhas if l]


def descricao(pagina_html):
    inicio = pagina_html.find('product-description')
    if inicio < 0:
        return '', []
    trecho = pagina_html[pagina_html.find('>', inicio) + 1:]
    fim = re.search(r'<div class="[^"]*(js-product-|section-|row)', trecho)
    linhas = limpar_html(trecho[: fim.start() if fim else 6000])
    paragrafos = [l for l in linhas if not l.startswith('•') and len(l) > 60]
    ficha = [l[2:] for l in linhas if l.startswith('•') and ':' in l]
    return ' '.join(paragrafos[:2]), ficha


def nomes_das_opcoes(pagina_html):
    inicio = pagina_html.find('id="product_form"')
    form = pagina_html[inicio:pagina_html.find('</form>', inicio)]
    return [{'Size': 'Tamanho'}.get(html.unescape(n).strip(), html.unescape(n).strip()) for n in re.findall(r'<label\s+class="form-label\s*"\s+for="variation_\d+">([^<]*)</label>', form)]


def links_da_colecao_europa():
    slugs = set()
    for lista in ['/europecollection/', '/europecollection/tshirts/', '/europecollection/bags/', '/europecollection/hoodie1/', '/europecollection/hats/']:
        try:
            slugs.update(re.findall(r'/produtos/([a-z0-9-]+)/', texto(f'{LOJA}{lista}')))
        except Exception:  # noqa: BLE001
            pass
    return slugs


def categoria(nome):
    n = nome.lower()
    for chave, cat in [('moletom', 'moletom'), ('hoodie', 'moletom'), ('manga longa', 'manga-longa'), ('camiseta', 'camiseta'), ('bolsa', 'acessorio'), ('ecobag', 'acessorio'),
                       ('garrafa', 'acessorio'), ('cinzeiro', 'acessorio'), ('copo', 'acessorio'), ('boné', 'acessorio'), ('tee', 'camiseta'), ('oversized', 'camiseta'),
                       ('bag', 'acessorio'), ('backpack', 'acessorio'), ('hat', 'acessorio')]:
        if chave in n:
            return cat
    return 'outro'


def baixar_fotos(slug, urls):
    PASTA_IMG.mkdir(parents=True, exist_ok=True)
    caminhos = []
    for i, url in enumerate(urls[:MAX_FOTOS]):
        nome = f'{slug}-{i + 1}'
        grande, pequena = PASTA_IMG / f'{nome}.webp', PASTA_IMG / f'{nome}-p.webp'
        if not grande.exists():
            img = Image.open(io.BytesIO(baixar('https:' + url if url.startswith('//') else url))).convert('RGB')
            img.thumbnail((960, 1200), Image.LANCZOS)
            img.save(grande, 'WEBP', quality=78)
            img.thumbnail((480, 600), Image.LANCZOS)
            img.save(pequena, 'WEBP', quality=74)
        caminhos.append(f'img/produtos/{nome}.webp')
    return caminhos


def importar_produto(slug_nuvem):
    url = f'{LOJA}/produtos/{slug_nuvem}/'
    pagina_html = texto(url)
    achado = re.search(r'LS\.variants = (\[.*?\]);\n', pagina_html)
    if not achado:
        return None
    variantes_nuvem = json.loads(achado.group(1))
    nome_completo = html.unescape(re.search(r'property="og:title" content="([^"]*)"', pagina_html).group(1))
    nome = re.sub(r'^.*?•\s*', '', nome_completo).strip() or nome_completo
    # A Nuvemshop põe um código de 5 letras e números no fim do endereço (ex.: -t1q1q).
    slug = re.sub(r'-(?=[a-z]*\d)[a-z0-9]{5}$', '', slug_nuvem)
    opcoes_nomes = nomes_das_opcoes(pagina_html)
    variantes = []
    for v in variantes_nuvem:
        valores = [v.get(f'option{i}') for i in range(3) if v.get(f'option{i}')]
        variantes.append({
            'id': str(v['id']),
            'valores': valores,
            'preco': v['price_number'],
            'preco_de': v.get('compare_at_price_number'),
            'precos_exterior': preco_exterior(v['price_number']),
            'disponivel': bool(v.get('available')),
        })
    opcoes = []
    for i, nome_opcao in enumerate(opcoes_nomes[: len(variantes[0]['valores']) if variantes else 0]):
        valores = []
        for v in variantes:
            if v['valores'][i] not in valores:
                valores.append(v['valores'][i])
        opcoes.append({'nome': nome_opcao, 'valores': valores})

    galeria = re.findall(r'href="(//dcdn-us\.mitiendanube\.com/[^"]+-1024-1024\.webp)" data-fancybox="product-gallery"', pagina_html)
    galeria = list(dict.fromkeys(galeria))
    texto_desc, ficha = descricao(pagina_html)
    preco = min(v['preco'] for v in variantes)
    return {
        'id': slug,
        'nome': nome,
        'nome_completo': nome_completo,
        'categoria': categoria(nome_completo),
        'preco': preco,
        'opcoes': opcoes,
        'variantes': variantes,
        'imagens': baixar_fotos(slug, galeria),
        'descricao': texto_desc,
        'ficha_tecnica': ficha,
        'peso_kg': 0.75 if categoria(nome_completo) == 'moletom' else 0.35,
        'caixa_cm': {'altura': 6, 'largura': 25, 'comprimento': 30} if categoria(nome_completo) == 'moletom' else {'altura': 4, 'largura': 25, 'comprimento': 30},
        'url_nuvemshop': url,
    }


def main():
    atual = json.loads(ARQ_PRODUTOS.read_text(encoding='utf-8'))
    europa = links_da_colecao_europa()
    slugs = list(dict.fromkeys(links_de_produtos() + sorted(europa)))
    print(f'{len(slugs)} produtos encontrados ({len(europa)} da Europe Collection)')
    produtos = []
    for s in slugs:
        print(' ', s)
        p = importar_produto(s)
        if not p or not p['imagens']:
            print('    pulado (sem variações ou sem fotos)')
            continue
        if not any(v['disponivel'] for v in p['variantes']):
            # Esgotado entra também, marcado, para o Guilherme religar pelo app.
            print('    esgotado')
            p['esgotado'] = True
        if s in europa:
            # Feitos sob encomenda por um fornecedor na Europa.
            p['colecao'] = 'europa'
            p['sob_encomenda'] = True
        else:
            # Loja do Brasil: só real e só entrega no Brasil.
            for v in p['variantes']:
                v.pop('precos_exterior', None)
        p['miniatura'] = p['imagens'][0].replace('.webp', '-p.webp')
        produtos.append(p)
    # A loja atual diz 240 g em quase tudo, mas só a Oversized é 240 g; a Básica é 180 g (Guilherme).
    malha = atual.get('malha_por_modelo', {})
    for p in produtos:
        modelos = next((o['valores'] for o in p['opcoes'] if o['nome'] == 'Modelo'), None)
        if p['categoria'] == 'camiseta' and modelos and malha:
            g = ', '.join(f'{m} {malha[m]}/m²' for m in ['Oversized', 'Básica'] if m in modelos and m in malha)
            p['ficha_tecnica'] = [f'Gramatura: {g}' if l.startswith('Gramatura') else l for l in p['ficha_tecnica']]
    atual['produtos'] = produtos
    atual['_aviso'] = ('Catálogo copiado do site atual por loja/ferramentas/importar_nuvemshop.py. '
                       'SUPOSIÇÃO: preços em dólar e euro, peso e caixa de envio.')
    # Apaga fotos de produtos que saíram do catálogo (esgotados, por exemplo).
    em_uso = {Path(c).name for p in produtos for c in p['imagens']}
    em_uso |= {n.replace('.webp', '-p.webp') for n in em_uso}
    for arquivo in PASTA_IMG.glob('*.webp'):
        if arquivo.name not in em_uso:
            arquivo.unlink()
    ARQ_PRODUTOS.write_text(json.dumps(atual, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f'{len(produtos)} produtos gravados em {ARQ_PRODUTOS}')


if __name__ == '__main__':
    main()
