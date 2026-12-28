// App de gestão da loja (o "painel", em site/painel/): rotas do servidor.
//
// Públicas (a loja usa):
//   GET  /api/catalogo          catálogo atual, sem os produtos escondidos
//   GET  /api/img/:id           foto enviada pelo app
//   POST /api/visita            conta uma visita (sem guardar IP nem dado pessoal)
//
// Do app (precisam do token que /api/painel/entrar devolve):
//   POST   /api/painel/entrar               senha (ADMIN_SENHA) -> token válido por 30 dias
//   GET    /api/painel/resumo               vendas, pedidos a enviar e acessos
//   GET    /api/painel/pedidos              todos os pedidos
//   PATCH  /api/painel/pedidos/:numero      muda status, código de rastreio e anotação
//   GET    /api/painel/catalogo             catálogo completo, com escondidos
//   PUT    /api/painel/produtos/:id         cria ou altera um produto
//   DELETE /api/painel/produtos/:id         apaga um produto
//   PUT    /api/painel/regras               frete grátis, descontos, parcelas
//   POST   /api/painel/imagens              envia uma foto (o app já manda reduzida)
//   POST   /api/painel/imagens?de=<id>      envia a versão pequena dessa foto (vitrine e carrinho), servida em /api/img/<id>-p
//   GET    /api/painel/acessos?dias=7       visitas, páginas, origem, países, funil
//   GET    /api/painel/caminhos?horas=24    últimas visitas, cada uma com o caminho que fez na loja
//   GET    /api/painel/visitante/:numero    todas as visitas de um visitante (ex.: 0001)
//   GET    /api/painel/visitantes           todos os visitantes com número, com nome de quem tem conta
//
// Onde fica cada coisa (tudo no plano grátis do Cloudflare):
//   KV "PEDIDOS": pedidos, catálogo editado, matérias e fotos (1.000 gravações por dia de graça: sobra).
//   D1 "ACESSOS": uma linha por visita (100 mil gravações por dia de graça).

import { avisarCliente, montarEmail, enviarEmail } from './emails.js';
import { devolverPagamento } from './devolucao.js';
import { listaDeCarrinhos, esquecerCarrinho } from './carrinhos.js';
import { listaDeInscritos, marcarCupomUsado } from './inscricoes.js';
import { listaDeClientes } from './clientes.js';
import { lerCupons, salvarCupom, apagarCupom } from './cupons.js';
import { avisarQuemEspera, esperas } from './estoque.js';
import { ordenarPorCadastro } from '../../site/js/frete-calc.js';
import catalogoPadrao from '../../site/produtos.json' with { type: 'json' };
import { ErroCliente, json } from './comum.js';
import { enviarParaPrintful } from './printful.js';
import { chaveFotoVariacao, MAX_FOTOS_VARIACAO } from '../../site/js/frete-calc.js';
import { calcularWidget, janelas, novoTokenDoWidget, tokensIguais } from './widget.js';
import { rotaNotificacoes, avisarVisitaNova, lerAjustes } from './notificacoes.js';

class ErroAcesso extends Error {}

const CATEGORIAS = ['camiseta', 'manga-longa', 'moletom', 'acessorio'];
const STATUS_PEDIDO = ['aguardando pagamento', 'pago', 'em produção', 'embalado', 'enviado', 'entregue', 'cancelado', 'devolvido'];
const VOLTA_MIN_MS = 30000; // menos que isso (recarregar a página, puxar a central de avisos) não conta como volta
const STATUS_VENDA = ['pago', 'em produção', 'embalado', 'enviado', 'entregue'];
const STATUS_A_ENVIAR = ['pago', 'em produção', 'embalado'];
const TIPOS_VISITA = ['pagina', 'carrinho', 'checkout', 'compra', 'ping', 'esquecer', 'saiu'];
const DIA_MS = 86400000;
const FUSO_BRASIL_MS = -3 * 3600000;

export async function rotaPainel(request, url, env, cors) {
  const caminho = url.pathname;
  if (!caminho.startsWith('/api/painel/') && !['/api/catalogo', '/api/visita', '/api/widget'].includes(caminho) && !caminho.startsWith('/api/img/')) return null;
  try {
    const m = request.method;
    if (m === 'GET' && caminho === '/api/catalogo') return json(catalogoPublico(await catalogoAtual(env)), 200, { ...cors, 'Cache-Control': 'public, max-age=60' });
    if (m === 'GET' && caminho.startsWith('/api/img/')) return await servirImagem(caminho.slice(9), env, cors, request);
    if (m === 'POST' && caminho === '/api/visita') return await registrarVisita(request, env, cors);
    if (m === 'GET' && caminho === '/api/widget') return json(await numerosDoWidget(env, url), 200, { ...cors, 'Cache-Control': 'no-store' });
    if (m === 'POST' && caminho === '/api/painel/entrar') return json(await entrar(await lerJson(request), env), 200, cors);

    await conferirToken(request, env);
    const [, , , recurso, chave] = caminho.split('/').map(decodeURIComponent);
    const rota = `${m} ${recurso}${chave ? '/:chave' : ''}`;
    let r;
    if (rota === 'GET resumo') r = await resumo(env);
    else if (rota === 'GET pedidos') r = { pedidos: await lerPedidos(env) };
    else if (rota === 'PATCH pedidos/:chave') r = await alterarPedido(env, chave, await lerJson(request));
    else if (rota === 'GET catalogo') r = await catalogoDoPainel(env);
    else if (rota === 'PUT produtos/:chave') r = await salvarProduto(env, chave, await lerJson(request));
    else if (rota === 'DELETE produtos/:chave') r = await apagarProduto(env, chave);
    else if (rota === 'PUT categorias') r = await salvarCategorias(env, await lerJson(request));
    else if (rota === 'PUT ordem') r = await salvarOrdem(env, await lerJson(request));
    else if (rota === 'PUT regras') r = await salvarRegras(env, await lerJson(request));
    else if (rota === 'PUT layout') r = await salvarLayout(env, await lerJson(request));
    else if (rota === 'GET widget') r = await tokenDoWidget(env, false);
    else if (rota === 'POST widget') r = await tokenDoWidget(env, true);
    else if (rota === 'GET cupons') r = { cupons: await lerCupons(env) };
    else if (rota === 'PUT cupons/:chave') r = await salvarCupom(env, chave, await lerJson(request));
    else if (rota === 'DELETE cupons/:chave') r = await apagarCupom(env, chave);
    else if (rota === 'POST imagens') r = await receberImagem(request, url, env);
    else if (rota === 'GET acessos') r = await acessos(env, Number(url.searchParams.get('dias')) || 7);
    else if (rota === 'GET caminhos') r = await caminhos(env, Number(url.searchParams.get('horas')) || 24);
    else if (rota === 'GET visitante/:chave') r = await historicoDoVisitante(env, Number(chave));
    else if (rota === 'GET visitantes') r = await listaDeVisitantes(env);
    else if (rota === 'GET carrinhos') r = await listaDeCarrinhos(env);
    else if (rota === 'GET inscritos') r = await listaDeInscritos(env);
    else if (rota === 'GET clientes') r = await listaDeClientes(env, await lerPedidos(env));
    else if (rota === 'GET esperas') r = await esperas(env);
    else if (rota === 'GET agora') r = await quemEstaAgora(env);
    else if (rota === 'POST email-teste') r = await emailDeTeste(env, await lerJson(request));
    else if (recurso === 'notificacoes' && (r = await rotaNotificacoes(env, m, chave, m === 'GET' ? null : await lerJson(request).catch(() => ({}))))) { /* resposta em r */ }
    else return json({ erro: 'Rota não encontrada.' }, 404, cors);
    return json(r, 200, cors);
  } catch (erro) {
    if (erro instanceof ErroAcesso) return json({ erro: erro.message }, 401, cors);
    if (erro instanceof ErroCliente) return json({ erro: erro.message }, 400, cors);
    console.error(erro);
    return json({ erro: 'Erro no servidor. Tente de novo em instantes.' }, 500, cors);
  }
}

// ---------- Entrada (senha -> token assinado) ----------

async function assinar(texto, segredo) {
  const chave = await crypto.subtle.importKey('raw', new TextEncoder().encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const assinatura = await crypto.subtle.sign('HMAC', chave, new TextEncoder().encode(texto));
  return [...new Uint8Array(assinatura)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function iguais(a, b) {
  if (a.length !== b.length) return false;
  let diferenca = 0;
  for (let i = 0; i < a.length; i++) diferenca |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diferenca === 0;
}

async function entrar(corpo, env) {
  if (!env.ADMIN_SENHA) throw new ErroCliente('Cadastre a senha ADMIN_SENHA no servidor primeiro.');
  if (!iguais(String(corpo.senha || ''), env.ADMIN_SENHA)) {
    await new Promise((ok) => setTimeout(ok, 800)); // atrasa quem tenta adivinhar
    throw new ErroAcesso('Senha errada.');
  }
  const expira = Date.now() + 30 * DIA_MS;
  return { token: `${expira}.${await assinar(`painel:${expira}`, env.ADMIN_SENHA)}`, expira };
}

async function conferirToken(request, env) {
  const token = (request.headers.get('Authorization') || '').replace(/^Bearer /, '');
  const [expira, assinatura = ''] = token.split('.');
  if (!env.ADMIN_SENHA || !(Number(expira) > Date.now())) throw new ErroAcesso('Entre de novo.');
  if (!iguais(assinatura, await assinar(`painel:${expira}`, env.ADMIN_SENHA))) throw new ErroAcesso('Entre de novo.');
}

// ---------- Catálogo ----------

// Guarda o catálogo na memória por 30 s para não ler o KV a cada visita.
const memoria = new WeakMap();

export async function catalogoAtual(env) {
  if (!env.PEDIDOS) return catalogoPadrao;
  const guardado = memoria.get(env.PEDIDOS);
  if (guardado && guardado.ate > Date.now()) return guardado.catalogo;
  const catalogo = (await env.PEDIDOS.get('catalogo', 'json')) || catalogoPadrao;
  memoria.set(env.PEDIDOS, { catalogo, ate: Date.now() + 30000 });
  return catalogo;
}

async function gravarCatalogo(env, catalogo) {
  exigirKv(env);
  catalogo.atualizadoEm = new Date().toISOString();
  await env.PEDIDOS.put('catalogo', JSON.stringify(catalogo));
  memoria.set(env.PEDIDOS, { catalogo, ate: Date.now() + 30000 });
  return catalogo;
}

function catalogoPublico(catalogo) {
  return { ...catalogo, produtos: catalogo.produtos.filter((p) => !p.oculto) };
}

const texto = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const numero = (v, min = 0, max = 1e6) => {
  const n = Math.round(Number(v) * 100) / 100;
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
};
const slug = (t) => texto(t, 80).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const urlFoto = (v) => {
  const s = texto(v, 500);
  return /^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)[:/]|img\/)/.test(s) ? s : null;
};

function normalizarProduto(id, p) {
  if (!p || typeof p !== 'object') throw new ErroCliente('Produto inválido.');
  const nome = texto(p.nome, 120);
  if (nome.length < 2) throw new ErroCliente('Dê um nome ao produto.');
  if (!CATEGORIAS.includes(p.categoria)) throw new ErroCliente('Escolha a categoria.');
  const opcoes = (Array.isArray(p.opcoes) ? p.opcoes : []).slice(0, 3).map((o) => ({
    nome: texto(o.nome, 30),
    valores: [...new Set((o.valores || []).map((v) => texto(v, 60)).filter(Boolean))].slice(0, 20),
  })).filter((o) => o.nome && o.valores.length);
  const variantes = (Array.isArray(p.variantes) ? p.variantes : []).slice(0, 200).map((v) => {
    const valores = (v.valores || []).map((x) => texto(x, 60));
    const ok = valores.length === opcoes.length && valores.every((x, i) => opcoes[i].valores.includes(x));
    if (!ok) throw new ErroCliente('Uma variação não bate com as opções. Recarregue e tente de novo.');
    const preco = numero(v.preco, 0.01);
    if (preco === null) throw new ErroCliente('Preço inválido.');
    const exterior = {};
    for (const moeda of p.colecao === 'europa' ? ['USD', 'EUR'] : []) { // loja Brasil vende só no Brasil
      const valor = numero(v.precos_exterior?.[moeda], 0.01);
      if (valor !== null) exterior[moeda] = valor;
    }
    return {
      id: /^[0-9a-z-]{1,40}$/i.test(String(v.id)) ? String(v.id) : crypto.randomUUID().slice(0, 12),
      valores,
      preco,
      preco_de: numero(v.preco_de, 0.01) || null,
      precos_exterior: exterior,
      disponivel: v.disponivel !== false,
      // Quantidade em estoque: sem número = sem controle (ilimitado).
      ...(estoqueDe(v.estoque) !== null ? { estoque: estoqueDe(v.estoque) } : {}),
      // Brinde por modelo: false = este modelo não aparece no checkout; {com1, com2} = preço próprio.
      ...(v.brinde === false ? { brinde: false } : brindeDe(v.brinde) ? { brinde: brindeDe(v.brinde) } : {}),
    };
  });
  if (!variantes.length) throw new ErroCliente('O produto precisa de pelo menos uma variação.');
  const imagens = (p.imagens || []).map(urlFoto).filter(Boolean).slice(0, 12);
  const caixa = p.caixa_cm || {};
  return {
    id,
    nome,
    nome_completo: texto(p.nome_completo, 160) || nome,
    categoria: p.categoria,
    ...(p.colecao === 'europa' ? { colecao: 'europa' } : {}),
    preco: Math.min(...variantes.map((v) => v.preco)),
    opcoes,
    variantes,
    imagens,
    miniatura: urlFoto(p.miniatura) || imagens[0] || '',
    descricao: texto(p.descricao, 5000),
    ficha_tecnica: (p.ficha_tecnica || []).map((l) => texto(l, 200)).filter(Boolean).slice(0, 20),
    peso_kg: numero(p.peso_kg, 0.01, 30) || 0.35,
    caixa_cm: {
      altura: numero(caixa.altura, 1, 100) || 4,
      largura: numero(caixa.largura, 1, 100) || 25,
      comprimento: numero(caixa.comprimento, 1, 100) || 30,
    },
    ...(p.url_nuvemshop ? { url_nuvemshop: texto(p.url_nuvemshop, 300) } : {}),
    ...(p.oculto ? { oculto: true } : {}),
    ...(p.esgotado ? { esgotado: true } : {}),
    // Em breve: aparece na loja com a tag, sem venda. Promoção: tag e, com percentual, preço riscado.
    ...(p.em_breve ? { em_breve: true } : {}),
    ...(p.novidade ? { novidade: true } : {}),
    ...(p.promocao ? { promocao: { percentual: Math.round(numero(p.promocao.percentual, 1, 90) || 0) } } : {}),
    // Oversized em 170 g e 240 g (o cliente escolhe; mesmo preço).
    ...(p.gramaturas && p.categoria === 'camiseta' ? { gramaturas: true } : {}),
    ...(p.categoria === 'acessorio' && slug(p.subcategoria) ? { subcategoria: slug(p.subcategoria) } : {}),
    ...(destaquesDe(p.destaques).length ? { destaques: destaquesDe(p.destaques) } : {}),
    ...(destaquesPorModeloDe(p, opcoes) ? { destaques_por_modelo: destaquesPorModeloDe(p, opcoes) } : {}),
    ...(fotoVariacaoDe(p, opcoes, variantes, imagens) ? { foto_variacao: fotoVariacaoDe(p, opcoes, variantes, imagens) } : {}),
    ...(p.categoria === 'acessorio' && brindeDe(p.brinde) ? { brinde: brindeDe(p.brinde) } : {}),
  };
}

const estoqueDe = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) && n >= 0 && n <= 100000 ? n : null;
};

// Destaques (as caixinhas da página do produto): até 4 pares [título, texto].
function destaquesDe(lista) {
  return (Array.isArray(lista) ? lista : [])
    .map((d) => (Array.isArray(d) ? [texto(d[0], 40), texto(d[1], 140)] : [texto(d?.titulo, 40), texto(d?.texto, 140)]))
    .filter(([t, x]) => t || x)
    .slice(0, 4);
}

// Destaques por modelo (Básica, Oversized): até 4 por modelo, só para modelos que existem no produto.
function destaquesPorModeloDe(p, opcoes) {
  const modelos = opcoes.find((o) => o.nome.toLowerCase() === 'modelo')?.valores || [];
  const fonte = p.destaques_por_modelo;
  if (!modelos.length || !fonte || typeof fonte !== 'object') return null;
  const saida = {};
  for (const m of modelos) if (Array.isArray(fonte[m])) saida[m] = destaquesDe(fonte[m]);
  return Object.keys(saida).length ? saida : null;
}

// Foto de cada variação: { "Cor=Preta|Modelo=Oversized": url }, só com fotos do próprio produto
// e combinações que existem nas variações.
function fotoVariacaoDe(p, opcoes, variantes, imagens) {
  const fonte = p.foto_variacao;
  if (!fonte || typeof fonte !== 'object') return null;
  const validas = new Set(variantes.flatMap((v) => [chaveFotoVariacao(opcoes, v.valores), chaveFotoVariacao(opcoes, v.valores, true)]).filter(Boolean));
  const saida = {};
  for (const [chave, valor] of Object.entries(fonte)) {
    if (!validas.has(chave)) continue;
    const urls = [...new Set((Array.isArray(valor) ? valor : [valor]).map(urlFoto).filter((u) => u && imagens.includes(u)))].slice(0, MAX_FOTOS_VARIACAO);
    if (urls.length) saida[chave] = urls;
  }
  return Object.keys(saida).length ? saida : null;
}

// Brinde: preço de 1 unidade com 1 camiseta (com1) e com 2 ou mais (com2), em reais.
function brindeDe(b) {
  if (!b || typeof b !== 'object') return null;
  const com1 = numero(b.com1 ?? b.com_1, 0, 100000);
  const com2 = numero(b.com2 ?? b.com_2, 0, 100000);
  if (com1 === null || com2 === null) return null;
  return { com1, com2 };
}

// Categorias de acessório (cinzeiros, bolsas...): ficam em regras.categorias_acessorio.
export function categoriasDeAcessorio(catalogo) {
  return catalogo.regras?.categorias_acessorio || catalogo.categorias_acessorios || [];
}

// Ordem dos produtos na loja (tela Ordem do app): a lista de ids vira a ordem do catálogo.
// Ids que faltarem ficam no fim, na ordem de antes. Na loja, os com a tag Novidade vêm primeiro.
export async function salvarOrdem(env, corpo) {
  const ids = (Array.isArray(corpo?.ids) ? corpo.ids : []).map(String).slice(0, 2000);
  const atual = structuredClone(await catalogoAtual(env));
  // "Voltar para a ordem por cadastro": tira a ordem manual (a loja ordena do mais novo para o mais antigo).
  if (corpo?.porCadastro) {
    delete atual.ordem_manual;
    await gravarCatalogo(env, atual);
    return { ids: ordenarPorCadastro(atual.produtos).map((p) => p.id), ordem_manual: false };
  }
  atual.ordem_manual = true;
  const pos = new Map(ids.map((id, i) => [id, i]));
  const antes = new Map(atual.produtos.map((p, i) => [p.id, i]));
  atual.produtos.sort((a, b) => (pos.get(a.id) ?? 1e6 + antes.get(a.id)) - (pos.get(b.id) ?? 1e6 + antes.get(b.id)));
  await gravarCatalogo(env, atual);
  return { ids: atual.produtos.map((p) => p.id), ordem_manual: true };
}

async function salvarCategorias(env, corpo) {
  const vistos = new Set();
  const lista = (Array.isArray(corpo?.categorias) ? corpo.categorias : []).map((c) => {
    const nome = texto(c?.nome, 40);
    const id = slug(c?.id) || slug(nome);
    return { id, nome };
  }).filter((c) => c.id && c.nome && !vistos.has(c.id) && vistos.add(c.id)).slice(0, 30);
  const atual = structuredClone(await catalogoAtual(env));
  atual.regras = { ...(atual.regras || {}), categorias_acessorio: lista };
  delete atual.categorias_acessorios;
  // Acessório de categoria apagada fica sem categoria.
  const ids = new Set(lista.map((c) => c.id));
  for (const p of atual.produtos) if (p.subcategoria && !ids.has(p.subcategoria)) delete p.subcategoria;
  await gravarCatalogo(env, atual);
  return { categorias: lista };
}

// Pedido pago: baixa a quantidade das variações que têm estoque controlado.
export async function baixarEstoque(env, itens) {
  if (!env.PEDIDOS || !Array.isArray(itens) || !itens.length) return [];
  const atual = structuredClone(await catalogoAtual(env));
  const zerados = [];
  let mudou = false;
  for (const item of itens) {
    const produto = atual.produtos.find((p) => p.id === item.id);
    const variante = produto?.variantes.find((v) => v.id === String(item.variante).split('~')[0]);
    if (!variante || typeof variante.estoque !== 'number') continue;
    variante.estoque = Math.max(0, variante.estoque - (Number(item.qtd) || 1));
    mudou = true;
    if (variante.estoque === 0) zerados.push(`${produto.nome}${variante.valores.length ? ` (${variante.valores.join(', ')})` : ''}`);
  }
  if (mudou) await gravarCatalogo(env, atual);
  return zerados;
}

async function salvarProduto(env, id, corpo) {
  const idLimpo = slug(id);
  if (!idLimpo) throw new ErroCliente('Endereço do produto inválido.');
  const produto = normalizarProduto(idLimpo, corpo);
  const atual = structuredClone(await catalogoAtual(env));
  const i = atual.produtos.findIndex((p) => p.id === idLimpo);
  if (corpo.novo && i >= 0) throw new ErroCliente('Já existe um produto com esse nome. Mude o nome.');
  const antes = i >= 0 ? atual.produtos[i] : null;
  if (i >= 0) atual.produtos[i] = produto;
  else atual.produtos.unshift(produto);
  await gravarCatalogo(env, atual);
  // Variação que voltou ao estoque: avisa por e-mail quem estava esperando.
  const { avisados, pendentes } = await avisarQuemEspera(env, antes, produto);
  return { produto, avisados, pendentes };
}

async function apagarProduto(env, id) {
  const atual = structuredClone(await catalogoAtual(env));
  const produto = atual.produtos.find((p) => p.id === id);
  if (!produto) throw new ErroCliente('Produto não encontrado.');
  atual.produtos = atual.produtos.filter((p) => p.id !== id);
  await gravarCatalogo(env, atual);
  // Guarda nome e foto (só para o app): pedidos antigos continuam mostrando a miniatura.
  const apagados = (await env.PEDIDOS.get('produtos-apagados', 'json')) || {};
  apagados[id] = { nome: produto.nome, miniatura: produto.miniatura || produto.imagens?.[0] || '', apagadoEm: new Date().toISOString() };
  await env.PEDIDOS.put('produtos-apagados', JSON.stringify(apagados));
  return { ok: true };
}

async function catalogoDoPainel(env) {
  const catalogo = await catalogoAtual(env);
  const apagados = env.PEDIDOS ? (await env.PEDIDOS.get('produtos-apagados', 'json')) || {} : {};
  return { ...catalogo, apagados };
}

async function salvarRegras(env, corpo) {
  const atual = structuredClone(await catalogoAtual(env));
  const r = atual.regras;
  const freteGratis = numero(corpo.frete_gratis_acima, 0, 100000);
  if (freteGratis !== null) r.frete_gratis_acima = freteGratis;
  const pix = numero(corpo.desconto_pix_percentual, 0, 50);
  if (pix !== null) { r.desconto_pix_percentual = pix; delete r._desconto_pix; }
  const parcelas = numero(corpo.parcelas_sem_juros, 1, 12);
  if (parcelas !== null) r.parcelas_sem_juros = Math.trunc(parcelas);
  if (Array.isArray(corpo.desconto_quantidade)) {
    r.desconto_quantidade = corpo.desconto_quantidade
      .map((d) => ({ minimo: Math.trunc(numero(d.minimo, 2, 50) || 0), percentual: numero(d.percentual, 0, 50) }))
      .filter((d) => d.minimo >= 2 && d.percentual !== null && d.percentual > 0)
      .sort((a, b) => b.minimo - a.minimo);
  }
  const producao = numero(corpo.dias_producao, 0, 60);
  if (producao !== null) r.dias_producao = Math.trunc(producao);
  const zap = texto(corpo.whatsapp, 20).replace(/\D/g, '');
  if (zap.length >= 12) r.whatsapp = zap;
  await gravarCatalogo(env, atual);
  return { regras: r };
}

// ---------- Layout da capa (editado no app, lido pela loja em catalogo.layout) ----------
// Sem layout salvo, a loja mostra a capa padrão (foto única em preto e branco). Cada banner tem foto
// para celular e para computador; se faltar uma, a loja usa a outra.
const COR = /^#[0-9a-f]{6}$/i;
export const LIMITE_BANNERS = 6;

// Seções da página inicial (mesmos ids do site, js/loja.js SECOES_PADRAO). A ordem é a da lista.
export const SECOES_HOME = ['capa', 'embreve', 'letreiro', 'ofertas', 'roupas', 'acessorios', 'modelos', 'drop', 'instagram'];
function normalizarSecoes(lista) {
  const vistas = new Set();
  const secoes = [];
  for (const s of Array.isArray(lista) ? lista : []) {
    if (!SECOES_HOME.includes(s?.id) || vistas.has(s.id)) continue;
    vistas.add(s.id);
    const secao = { id: s.id, ativo: s.ativo !== false };
    const titulo = texto(s.titulo, 60);
    const descricao = texto(s.texto, 300);
    const botao = texto(s.botao, 40);
    if (titulo) secao.titulo = titulo;
    if (descricao) secao.texto = descricao;
    if (botao) secao.botao = botao;
    // "Em breve": data e hora da contagem regressiva, no horário de Brasília (AAAA-MM-DDTHH:MM).
    if (s.id === 'embreve' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(s.data || '')) secao.data = s.data.slice(0, 16);
    // Letreiro: estampas que o Guilherme desligou (as novas entram ligadas).
    if (s.id === 'letreiro' && Array.isArray(s.desligadas)) {
      const fora = [...new Set(s.desligadas.map((n) => texto(n, 80)).filter(Boolean))].slice(0, 200);
      if (fora.length) secao.desligadas = fora;
    }
    if (s.id === 'letreiro') {
      if (s.semNomes === true) secao.semNomes = true;
      if (s.extrasAtivas === true) secao.extrasAtivas = true;
      const vel = numero(s.velocidade, 1, 10);
      if (vel !== null) secao.velocidade = Math.round(vel);
      const extras = (Array.isArray(s.extras) ? s.extras : []).map((n) => texto(n, 300)).filter(Boolean).slice(0, 20);
      if (extras.length) secao.extras = extras;
    }
    if (s.id === 'embreve' && texto(s.depois, 40)) secao.depois = texto(s.depois, 40);
    secoes.push(secao);
  }
  for (const id of SECOES_HOME) {
    if (vistas.has(id)) continue;
    // Seção nova que o layout salvo ainda não conhece: entra escondida, logo depois da capa.
    if (id === 'embreve') secoes.splice(Math.max(0, secoes.findIndex((x) => x.id === 'capa') + 1), 0, { id, ativo: false });
    else secoes.push({ id, ativo: true });
  }
  return secoes;
}

// Fontes que o app deixa escolher (os arquivos ficam em site/fonts, a lista igual em site/js/loja.js FONTES).
const FONTES_TITULO = ['manufacturing', 'unifraktur', 'metalmania'];
const FONTES_TEXTO = ['atual', 'montserrat', 'poppins', 'lufga'];

export function normalizarLayout(corpo = {}) {
  const banners = (Array.isArray(corpo.banners) ? corpo.banners : []).slice(0, LIMITE_BANNERS).map((b) => {
    const celular = urlFoto(b?.celular) || '';
    const computador = urlFoto(b?.computador) || '';
    const link = texto(b?.link, 300);
    return {
      celular: celular || computador,
      computador: computador || celular,
      link: /^(#\/|https:\/\/)/.test(link) ? link : '',
      alt: texto(b?.alt, 140),
      ajuste: b?.ajuste === 'inteira' ? 'inteira' : 'preencher',
      ...(texto(b?.titulo, 40) ? { titulo: texto(b.titulo, 40) } : {}), // texto sobre este banner (vazio = o texto geral)
      ...(texto(b?.texto, 180) ? { texto: texto(b.texto, 180) } : {}),
      ...(typeof b?.pb === 'boolean' ? { pb: b.pb } : {}), // preto e branco só neste banner (sem isso, vale a chave geral) // no computador largo: amplia e corta, ou mostra inteira
    };
  }).filter((b) => b.celular);
  const segundos = numero(corpo.segundos, 3, 20);
  return {
    banners,
    titulo: texto(corpo.titulo, 40),
    texto: texto(corpo.texto, 180),
    corTitulo: COR.test(corpo.corTitulo || '') ? corpo.corTitulo.toLowerCase() : '',
    corTexto: COR.test(corpo.corTexto || '') ? corpo.corTexto.toLowerCase() : '',
    pretoEBranco: corpo.pretoEBranco !== false,
    segundos: segundos === null ? 6 : Math.round(segundos),
    secoes: normalizarSecoes(corpo.secoes),
    cores: {
      destaque: COR.test(corpo.cores?.destaque || '') ? corpo.cores.destaque.toLowerCase() : '',
      fundo: COR.test(corpo.cores?.fundo || '') ? corpo.cores.fundo.toLowerCase() : '',
    },
    fontes: {
      titulo: FONTES_TITULO.includes(corpo.fontes?.titulo) ? corpo.fontes.titulo : 'manufacturing',
      texto: FONTES_TEXTO.includes(corpo.fontes?.texto) ? corpo.fontes.texto : 'atual',
    },
    anuncio: (() => {
      const link = texto(corpo.anuncio?.link, 300);
      return { ativo: corpo.anuncio?.ativo !== false, texto: texto(corpo.anuncio?.texto, 120), link: /^(#\/|https:\/\/)/.test(link) ? link : '' };
    })(),
  };
}

async function salvarLayout(env, corpo) {
  const atual = structuredClone(await catalogoAtual(env));
  if (corpo?.padrao === true && !Array.isArray(corpo.banners)) delete atual.layout; // "voltar ao padrão"
  else atual.layout = normalizarLayout(corpo);
  await gravarCatalogo(env, atual);
  return { layout: atual.layout || null };
}

// ---------- Fotos (KV, servidas com cache longo) ----------

// Banners também aceitam GIF e vídeo (MP4/MOV/WebM). O D1 guarda no máximo ~2 MB por linha, então arquivos
// maiores vão em pedaços: img:<id> (1º pedaço, com metadata {tipo, partes, tamanho}) e img:<id>#1, #2...
// O endereço leva a extensão (.gif/.mp4) para o app e o site saberem que é vídeo sem perguntar ao servidor.
const TIPOS_MIDIA = {
  'image/jpeg': '', 'image/webp': '', 'image/png': '',
  'image/gif': '.gif', 'video/mp4': '.mp4', 'video/quicktime': '.mp4', 'video/webm': '.webm',
};
const PEDACO = 1900 * 1024;
const MAX_FOTO = 5 * 1024 * 1024;
const MAX_MIDIA = 25 * 1024 * 1024;

async function receberImagem(request, url, env) {
  exigirKv(env);
  let tipo = (request.headers.get('Content-Type') || '').split(';')[0];
  if (!(tipo in TIPOS_MIDIA)) throw new ErroCliente('Envie uma foto JPG, PNG, WebP, um GIF ou um vídeo MP4.');
  const midia = TIPOS_MIDIA[tipo] !== '';
  const dados = await request.arrayBuffer();
  if (!dados.byteLength) throw new ErroCliente('Arquivo vazio.');
  if (dados.byteLength > (midia ? MAX_MIDIA : MAX_FOTO)) throw new ErroCliente(midia ? 'Arquivo grande demais (máximo 25 MB). Encurte o vídeo ou exporte em 1080p.' : 'Foto grande demais (máximo 5 MB).');
  // Versão pequena de uma foto já enviada: fica ao lado dela, com "-p" no fim.
  const de = url.searchParams.get('de');
  if (de) {
    if (midia) throw new ErroCliente('Versão pequena só para fotos.');
    if (!/^[a-z0-9]{8,40}$/.test(de) || !(await env.PEDIDOS.get(`img:${de}`, 'arrayBuffer'))) throw new ErroCliente('Foto original não encontrada.');
    if (dados.byteLength > 1024 * 1024) throw new ErroCliente('A versão pequena passou de 1 MB.');
    await env.PEDIDOS.put(`img:${de}-p`, dados, { metadata: { tipo } });
    return { url: `${url.origin}/api/img/${de}-p` };
  }
  if (tipo === 'video/quicktime') tipo = 'video/mp4'; // MOV do iPhone em H.264 toca como MP4 nos navegadores
  const id = `${Date.now().toString(36)}${crypto.randomUUID().slice(0, 8)}`;
  const partes = Math.ceil(dados.byteLength / PEDACO);
  for (let i = partes - 1; i >= 0; i--) { // o 1º pedaço por último: só aparece quando o arquivo está inteiro
    const pedaco = dados.slice(i * PEDACO, (i + 1) * PEDACO);
    await env.PEDIDOS.put(i ? `img:${id}#${i}` : `img:${id}`, pedaco, { metadata: i ? { tipo } : { tipo, partes, tamanho: dados.byteLength } });
  }
  return { url: `${url.origin}/api/img/${id}${TIPOS_MIDIA[tipo]}` };
}

async function servirImagem(caminho, env, cors, request) {
  const id = caminho.replace(/\.(gif|mp4|webm)$/, '');
  if (!/^[a-z0-9]{8,40}(-p)?$/.test(id) || !env.PEDIDOS) return json({ erro: 'Foto não encontrada.' }, 404, cors);
  let { value, metadata } = await env.PEDIDOS.getWithMetadata(`img:${id}`, 'arrayBuffer');
  // Foto antiga, sem versão pequena: serve a grande.
  if (!value && id.endsWith('-p')) ({ value, metadata } = await env.PEDIDOS.getWithMetadata(`img:${id.slice(0, -2)}`, 'arrayBuffer'));
  if (!value) return json({ erro: 'Foto não encontrada.' }, 404, cors);
  if (metadata?.partes > 1) {
    const resto = await Promise.all(Array.from({ length: metadata.partes - 1 }, (_, i) => env.PEDIDOS.get(`img:${id}#${i + 1}`, 'arrayBuffer')));
    if (resto.some((r) => !r)) return json({ erro: 'Arquivo incompleto.' }, 404, cors);
    const junto = new Uint8Array(metadata.tamanho);
    let pos = 0;
    for (const p of [value, ...resto]) { junto.set(new Uint8Array(p), pos); pos += p.byteLength; }
    value = junto.buffer;
  }
  const cabecalhos = { ...cors, 'Content-Type': metadata?.tipo || 'image/jpeg', 'Cache-Control': 'public, max-age=31536000, immutable', 'Accept-Ranges': 'bytes' };
  // O Safari (iPhone) só toca vídeo se o servidor responder a pedidos por pedaço (Range).
  const faixa = /^bytes=(\d*)-(\d*)$/.exec(request?.headers.get('Range') || '');
  const total = value.byteLength;
  if (faixa && (faixa[1] || faixa[2])) {
    let inicio = faixa[1] ? Number(faixa[1]) : Math.max(0, total - Number(faixa[2]));
    let fim = faixa[1] && faixa[2] ? Math.min(Number(faixa[2]), total - 1) : total - 1;
    if (inicio >= total || inicio > fim) return new Response(null, { status: 416, headers: { ...cabecalhos, 'Content-Range': `bytes */${total}` } });
    return new Response(value.slice(inicio, fim + 1), { status: 206, headers: { ...cabecalhos, 'Content-Range': `bytes ${inicio}-${fim}/${total}`, 'Content-Length': String(fim - inicio + 1) } });
  }
  return new Response(value, { headers: { ...cabecalhos, 'Content-Length': String(total) } });
}

// ---------- Pedidos ----------

async function lerPedidos(env) {
  if (!env.PEDIDOS) return [];
  const lista = await env.PEDIDOS.list({ prefix: 'pedido:', limit: 1000 });
  const pedidos = await Promise.all(lista.keys.map((k) => env.PEDIDOS.get(k.name, 'json')));
  return pedidos.filter(Boolean).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
}

async function alterarPedido(env, numeroPedido, corpo) {
  exigirKv(env);
  const chave = `pedido:${numeroPedido}`;
  const pedido = await env.PEDIDOS.get(chave, 'json');
  if (!pedido) throw new ErroCliente('Pedido não encontrado.');
  const agora = new Date().toISOString();
  const rastreioAntes = pedido.rastreio || '';
  // Devolver o dinheiro (cliente desistiu): estorno total no Mercado Pago ou PayPal, e o pedido vira "devolvido".
  if (corpo.devolver === true) {
    if (pedido.devolucao?.ok) throw new ErroCliente('Este pedido já foi devolvido.');
    const devolucao = await devolverPagamento(env, pedido);
    if (!devolucao.ok) throw new ErroCliente(devolucao.motivo);
    pedido.devolucao = { ...devolucao, em: agora };
    corpo.status = 'devolvido';
  }
  if (corpo.rastreio !== undefined) pedido.rastreio = texto(corpo.rastreio, 40).replace(/\s+/g, '').toUpperCase();
  let mudouStatus = false;
  if (corpo.status !== undefined) {
    if (!STATUS_PEDIDO.includes(corpo.status)) throw new ErroCliente('Status inválido.');
    if (corpo.status === 'enviado' && !pedido.rastreio && pedido.frete?.id !== 'retirada') throw new ErroCliente('Digite o código de rastreio para marcar como enviado. O cliente recebe esse código por e-mail.');
    if (corpo.status !== pedido.status) {
      pedido.historico = [...(pedido.historico || []), { status: corpo.status, em: agora }];
      pedido.status = corpo.status;
      mudouStatus = true;
    }
  }
  if (corpo.nota !== undefined) pedido.nota = texto(corpo.nota, 1000);
  // Avisa o cliente por e-mail quando a etapa muda, ou quando o código de rastreio é corrigido depois do envio.
  const corrigiuRastreio = !mudouStatus && pedido.status === 'enviado' && pedido.frete?.id !== 'retirada' && pedido.rastreio && pedido.rastreio !== rastreioAntes;
  let aviso = null;
  if (mudouStatus && pedido.status === 'pago') {
    await esquecerCarrinho(env, pedido.cliente?.email);
    if (pedido.cupom) await marcarCupomUsado(env, pedido.cliente?.email, pedido.numero, pedido.cupom.codigo);
    if (!pedido.estoqueBaixado) { await baixarEstoque(env, pedido.itens); pedido.estoqueBaixado = true; }
  }
  // Peça da Europe Collection: cria o pedido na Printful ao marcar como pago, ou de novo pelo botão do app se tiver falhado.
  if ((mudouStatus && pedido.status === 'pago') || (corpo.printful === 'enviar' && STATUS_VENDA.includes(pedido.status))) {
    if (pedido.printful && !pedido.printful.ok) delete pedido.printful;
    const printful = await enviarParaPrintful(env, pedido);
    if (printful) pedido.printful = printful;
  }
  if (mudouStatus || corrigiuRastreio) {
    aviso = await avisarCliente(env, pedido, pedido.status);
    if (aviso) pedido.avisos = [...(pedido.avisos || []), aviso].slice(-30);
  }
  pedido.atualizadoEm = agora;
  await env.PEDIDOS.put(chave, JSON.stringify(pedido));
  return { pedido, aviso };
}

// ---------- Resumo da tela inicial ----------

function hojeNoBrasil(ms = Date.now()) {
  return new Date(ms + FUSO_BRASIL_MS).toISOString().slice(0, 10);
}

async function resumo(env) {
  const pedidos = await lerPedidos(env);
  const hoje = hojeNoBrasil();
  const desde = (dias) => hojeNoBrasil(Date.now() - (dias - 1) * DIA_MS);
  const vendas = pedidos.filter((p) => STATUS_VENDA.includes(p.status));
  const somar = (lista) => {
    const porMoeda = {};
    for (const p of lista) porMoeda[p.moeda] = Math.round(((porMoeda[p.moeda] || 0) + p.total) * 100) / 100;
    return { pedidos: lista.length, porMoeda };
  };
  const doPeriodo = (inicio) => vendas.filter((p) => hojeNoBrasil(Date.parse(p.criadoEm)) >= inicio);
  const porDia = [];
  for (let i = 13; i >= 0; i--) {
    const dia = hojeNoBrasil(Date.now() - i * DIA_MS);
    const doDia = vendas.filter((p) => hojeNoBrasil(Date.parse(p.criadoEm)) === dia && p.moeda === 'BRL');
    porDia.push({ dia, total: Math.round(doDia.reduce((s, p) => s + p.total, 0) * 100) / 100, pedidos: doDia.length });
  }
  let visitas = null;
  if (env.ACESSOS) {
    await prepararBanco(env);
    const linha = await env.ACESSOS.prepare(
      "SELECT COUNT(DISTINCT visitante) AS pessoas, SUM(tipo = 'pagina') AS paginas, 0 AS agora FROM visitas WHERE dia = ?",
    ).bind(hoje).first();
    const online = await env.ACESSOS.prepare(`SELECT COUNT(*) AS n FROM (${SQL_ONLINE})`).bind(Date.now() - 35 * 60000, Date.now() - ONLINE_MS).first();
    visitas = { pessoas: linha?.pessoas || 0, paginas: linha?.paginas || 0, agora: online?.n || 0 };
  }
  return {
    hoje: somar(doPeriodo(hoje)),
    semana: somar(doPeriodo(desde(7))),
    mes: somar(doPeriodo(desde(30))),
    aEnviar: pedidos.filter((p) => STATUS_A_ENVIAR.includes(p.status)).length,
    aguardando: pedidos.filter((p) => p.status === 'aguardando pagamento').length,
    ultimos: pedidos.slice(0, 5),
    porDia,
    visitas,
    configuracao: {
      pedidosSalvos: Boolean(env.PEDIDOS),
      acessos: Boolean(env.ACESSOS),
      mercadoPago: Boolean(env.MERCADOPAGO_ACCESS_TOKEN),
      paypal: Boolean(env.PAYPAL_CLIENT_ID && env.PAYPAL_SECRET),
      freteReal: Boolean(env.MELHOR_ENVIO_TOKEN),
    },
  };
}

// ---------- Widget da Tela de Início ----------

async function tokenDoWidget(env, trocar) {
  let token = trocar ? '' : await env.PEDIDOS.get('widget-token');
  if (!token) {
    token = novoTokenDoWidget();
    await env.PEDIDOS.put('widget-token', token);
  }
  return { token };
}

async function numerosDoWidget(env, url) {
  const guardado = await env.PEDIDOS.get('widget-token');
  if (!tokensIguais(url.searchParams.get('t') || '', guardado || '')) throw new ErroAcesso('Código do widget inválido. Copie o script de novo no app.');
  const periodo = ['7', '30'].includes(url.searchParams.get('periodo')) ? url.searchParams.get('periodo') : 'hoje';
  const agora = Date.now();
  const pedidos = await lerPedidos(env);
  const vendas = pedidos.filter((p) => STATUS_VENDA.includes(p.status));
  let visitas = { atual: 0, anterior: 0 };
  if (env.ACESSOS) {
    await prepararBanco(env);
    const j = janelas(periodo, agora);
    const contar = async ([de, ate]) => (await env.ACESSOS.prepare(
      'SELECT COUNT(DISTINCT visitante) AS n FROM visitas WHERE quando >= ? AND quando < ?',
    ).bind(de, ate).first())?.n || 0;
    visitas = { atual: await contar(j.atual), anterior: await contar(j.anterior) };
  }
  const catalogo = await catalogoAtual(env);
  return calcularWidget({ vendas, visitas, periodo, agora, cor: catalogo?.layout?.cores?.destaque || '#e8c547' });
}

// ---------- Acessos (D1) ----------

const bancosProntos = new WeakSet();
export async function prepararBanco(env) {
  if (bancosProntos.has(env.ACESSOS)) return;
  await env.ACESSOS.batch([
    // Uma linha por página vista. "ate" é a última vez que a pessoa estava nessa página (o site avisa a cada 20 s).
    env.ACESSOS.prepare(`CREATE TABLE IF NOT EXISTS visitas (
      quando INTEGER NOT NULL, dia TEXT NOT NULL, tipo TEXT NOT NULL, pagina TEXT,
      origem TEXT, pais TEXT, aparelho TEXT, visitante TEXT, visita TEXT, ate INTEGER)`),
    env.ACESSOS.prepare('CREATE INDEX IF NOT EXISTS visitas_dia ON visitas (dia)'),
    env.ACESSOS.prepare('CREATE INDEX IF NOT EXISTS visitas_visita ON visitas (visita, quando)'),
    env.ACESSOS.prepare('CREATE INDEX IF NOT EXISTS visitas_quando ON visitas (quando)'),
    // Histórico e lista de visitantes procuram por visitante: sem este índice cada abertura lia ~1 milhão de linhas.
    env.ACESSOS.prepare('CREATE INDEX IF NOT EXISTS visitas_visitante ON visitas (visitante, quando)'),
    // Número fixo de cada navegador que aceitou o aviso de privacidade (0001, 0002...).
    env.ACESSOS.prepare(`CREATE TABLE IF NOT EXISTS visitantes (
      id TEXT PRIMARY KEY, numero INTEGER UNIQUE NOT NULL, primeira INTEGER NOT NULL, ultima INTEGER NOT NULL,
      nome TEXT, email TEXT)`),
  ]);
  // Cidade e estado (vindos do Cloudflare, sem IP) nas visitas; local do cadastro/pedido no visitante.
  for (const sql of [
    'ALTER TABLE visitas ADD COLUMN cidade TEXT', 'ALTER TABLE visitas ADD COLUMN regiao TEXT',
    'ALTER TABLE visitantes ADD COLUMN cidade TEXT', 'ALTER TABLE visitantes ADD COLUMN regiao TEXT',
    'ALTER TABLE visitantes ADD COLUMN pais TEXT', 'ALTER TABLE visitantes ADD COLUMN local_de TEXT',
  ]) {
    try { await env.ACESSOS.prepare(sql).run(); } catch { /* coluna já existe */ }
  }
  bancosProntos.add(env.ACESSOS);
}

function origemDaVisita(referencia, utm) {
  if (utm) return texto(utm, 40).toLowerCase();
  let host = '';
  try { host = new URL(referencia).hostname.replace(/^www\.|^m\.|^l\./, ''); } catch { return 'direto'; }
  const conhecidos = [['instagram', 'instagram'], ['facebook', 'facebook'], ['fb.', 'facebook'], ['google', 'google'], ['tiktok', 'tiktok'], ['youtube', 'youtube'], ['bing', 'bing'], ['whatsapp', 'whatsapp'], ['wa.me', 'whatsapp'], ['t.co', 'x/twitter'], ['twitter', 'x/twitter'], ['pinterest', 'pinterest']];
  const achado = conhecidos.find(([trecho]) => host.includes(trecho));
  return achado ? achado[1] : texto(host, 60) || 'direto';
}

const soLetrasENumeros = (v) => texto(v, 40).replace(/[^a-z0-9]/gi, '');

export async function numeroDoVisitante(env, id, agora) {
  for (let tentativa = 0; tentativa < 3; tentativa++) {
    try {
      await env.ACESSOS.prepare(
        'INSERT INTO visitantes (id, numero, primeira, ultima) VALUES (?, (SELECT COALESCE(MAX(numero), 0) + 1 FROM visitantes), ?, ?) ON CONFLICT(id) DO UPDATE SET ultima = excluded.ultima',
      ).bind(id, agora, agora).run();
      return;
    } catch (erro) {
      if (!/UNIQUE/i.test(String(erro))) throw erro; // dois visitantes novos no mesmo instante: tenta de novo
    }
  }
}

async function registrarVisita(request, env, cors) {
  const vazio = new Response(null, { status: 204, headers: cors });
  if (!env.ACESSOS) return vazio;
  const agente = request.headers.get('User-Agent') || '';
  if (/bot|crawl|spider|preview|headless|lighthouse/i.test(agente)) return vazio;
  let corpo = {};
  try { corpo = JSON.parse(await request.text()); } catch { return vazio; }
  const tipo = TIPOS_VISITA.includes(corpo.t) ? corpo.t : 'pagina';
  const pagina = texto(corpo.p, 120);
  const visita = soLetrasENumeros(corpo.s);
  const fixo = soLetrasENumeros(corpo.v); // só vem de quem tocou em "Ok" no aviso
  if (!pagina.startsWith('/') || visita.length < 8) return vazio;
  const agora = Date.now();
  await prepararBanco(env);
  if (tipo === 'esquecer') {
    // A pessoa tocou em "Não contar": apaga o que esta visita (anônima) já tinha enviado.
    await env.ACESSOS.prepare('DELETE FROM visitas WHERE visita = ? AND visitante = visita').bind(visita).run();
    return vazio;
  }
  if (tipo === 'saiu') {
    // Fechou a aba, bloqueou a tela ou trocou de app: sai do "na loja agora" na hora.
    // Fica uma linha "saiu"; se a pessoa voltar, o próximo aviso do site a põe online de novo.
    await env.ACESSOS.prepare('INSERT INTO visitas (quando, dia, tipo, pagina, visitante, visita) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(agora, hojeNoBrasil(agora), 'saiu', pagina, fixo.length >= 8 ? fixo : visita, visita).run();
    return vazio;
  }
  // Voltou ao site depois de sair (outra aba, outro app, tela bloqueada) ou de 30 min parado:
  // conta como entrada nova e avisa de novo (pedido do Guilherme, 13/12).
  const ultima = await env.ACESSOS.prepare('SELECT tipo, quando, ate FROM visitas WHERE visita = ? ORDER BY quando DESC LIMIT 1').bind(visita).first();
  const voltou = Boolean(ultima) && ((ultima.tipo === 'saiu' && agora - ultima.quando >= VOLTA_MIN_MS)
    || agora - Math.max(ultima.quando || 0, ultima.ate || 0) > 30 * 60000);
  if (tipo === 'ping' && !voltou) {
    // A pessoa continua na página: atualiza o "até quando" da última página dessa visita.
    await env.ACESSOS.prepare(
      "UPDATE visitas SET ate = ? WHERE rowid = (SELECT rowid FROM visitas WHERE visita = ? AND tipo = 'pagina' ORDER BY quando DESC LIMIT 1) AND quando > ?",
    ).bind(agora, visita, agora - 2 * 3600000).run();
    return vazio;
  }
  // Guarda só 90 dias de visitas. A limpeza roda de vez em quando, sem custo extra.
  if (Math.random() < 0.01) await env.ACESSOS.prepare('DELETE FROM visitas WHERE quando < ?').bind(agora - 90 * DIA_MS).run();
  if (fixo.length >= 8) await numeroDoVisitante(env, fixo, agora);
  // Visita nova (primeira página dela): pode virar notificação no celular, se o lojista ligou.
  // Um ping de quem voltou vira uma página nova, para aparecer de novo no histórico.
  const tipoGuardado = tipo === 'ping' ? 'pagina' : tipo;
  const avisarVisita = tipoGuardado === 'pagina' && (!ultima || voltou) && env.PEDIDOS && (await lerAjustes(env)).visitas === 'cada';
  // Já esteve aqui antes (nesta visita ou noutra, se tem número fixo)?
  const jaVeio = voltou || (fixo.length >= 8 && Boolean(await env.ACESSOS.prepare('SELECT 1 FROM visitas WHERE visitante = ? AND visita != ? LIMIT 1').bind(fixo, visita).first()));
  await env.ACESSOS.prepare('INSERT INTO visitas (quando, dia, tipo, pagina, origem, pais, aparelho, visitante, visita, ate, cidade, regiao) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(agora, hojeNoBrasil(agora), tipoGuardado, pagina, origemDaVisita(corpo.r, corpo.u), texto(request.cf?.country, 2) || '??',
      /mobile|iphone|android/i.test(agente) ? 'celular' : /ipad|tablet/i.test(agente) ? 'tablet' : 'computador',
      fixo.length >= 8 ? fixo : visita, visita, agora, texto(request.cf?.city, 80) || null, texto(request.cf?.regionCode, 10) || null)
    .run();
  if (avisarVisita) {
    await avisarVisitaNova(env, {
      pagina, voltou: jaVeio, origem: origemDaVisita(corpo.r, corpo.u), pais: texto(request.cf?.country, 2), cidade: texto(request.cf?.city, 80),
      aparelho: /mobile|iphone|android/i.test(agente) ? 'Celular' : /ipad|tablet/i.test(agente) ? 'Tablet' : 'Computador',
    });
  }
  return vazio;
}

async function acessos(env, dias) {
  dias = Math.min(Math.max(Math.trunc(dias), 1), 90);
  if (!env.ACESSOS) return { ativo: false };
  await prepararBanco(env);
  const inicio = hojeNoBrasil(Date.now() - (dias - 1) * DIA_MS);
  const consulta = (sql) => env.ACESSOS.prepare(sql).bind(inicio);
  const contarPor = (coluna) => consulta(
    `SELECT ${coluna} AS nome, COUNT(DISTINCT visitante) AS pessoas FROM visitas WHERE dia >= ? AND tipo = 'pagina' GROUP BY ${coluna} ORDER BY pessoas DESC LIMIT 10`,
  );
  const [porDia, paginas, origens, paises, aparelhos, funil, agora, cidades] = await env.ACESSOS.batch([
    consulta("SELECT dia, COUNT(DISTINCT visitante) AS pessoas, COUNT(*) AS paginas FROM visitas WHERE dia >= ? AND tipo = 'pagina' GROUP BY dia ORDER BY dia"),
    consulta("SELECT pagina AS nome, COUNT(*) AS vezes, COUNT(DISTINCT visitante) AS pessoas FROM visitas WHERE dia >= ? AND tipo = 'pagina' GROUP BY pagina ORDER BY vezes DESC LIMIT 15"),
    contarPor('origem'),
    contarPor('pais'),
    contarPor('aparelho'),
    consulta(`SELECT
        COUNT(DISTINCT CASE WHEN tipo = 'pagina' THEN visitante END) AS visitaram,
        COUNT(DISTINCT CASE WHEN tipo = 'pagina' AND pagina LIKE '/p/%' THEN visitante END) AS viram_produto,
        COUNT(DISTINCT CASE WHEN tipo = 'carrinho' THEN visitante END) AS carrinho,
        COUNT(DISTINCT CASE WHEN tipo = 'checkout' THEN visitante END) AS checkout,
        COUNT(DISTINCT CASE WHEN tipo = 'compra' THEN visitante END) AS compraram
      FROM visitas WHERE dia >= ?`),
    env.ACESSOS.prepare(`SELECT COUNT(*) AS pessoas FROM (${SQL_ONLINE})`).bind(Date.now() - 35 * 60000, Date.now() - ONLINE_MS),
    consulta(`SELECT cidade || CASE WHEN regiao IS NOT NULL AND pais = 'BR' THEN '-' || regiao ELSE '' END
        || CASE WHEN pais != 'BR' THEN ' (' || pais || ')' ELSE '' END AS nome, COUNT(DISTINCT visitante) AS pessoas
      FROM visitas WHERE dia >= ? AND tipo = 'pagina' AND cidade IS NOT NULL GROUP BY nome ORDER BY pessoas DESC LIMIT 15`),
  ]);
  const semCidade = await consulta("SELECT COUNT(DISTINCT visitante) AS n FROM visitas WHERE dia >= ? AND tipo = 'pagina' AND cidade IS NULL").first();
  const totais = {
    pessoas: funil.results[0]?.visitaram || 0, // pessoas diferentes no período todo
    paginas: porDia.results.reduce((soma, d) => soma + d.paginas, 0),
  };
  return {
    ativo: true,
    dias,
    totais,
    agora: agora.results[0]?.pessoas || 0,
    porDia: porDia.results,
    paginas: paginas.results,
    origens: origens.results,
    paises: paises.results,
    cidades: cidades.results,
    semCidade: semCidade?.n || 0,
    aparelhos: aparelhos.results,
    funil: funil.results[0] || {},
  };
}

// Últimas visitas com o caminho de cada uma. "visitante" é um número sorteado pelo navegador
// a cada visita (some quando a aba fecha): dá para ver o caminho, não quem é a pessoa.
// Visitas na loja agora: aviso recente e sem um "saiu" depois dele.
const SQL_ONLINE = `SELECT visita, MAX(CASE WHEN tipo != 'saiu' THEN COALESCE(ate, quando) END) AS vivo,
    MAX(CASE WHEN tipo = 'saiu' THEN quando END) AS saiu, MAX(quando) AS ultima
  FROM visitas WHERE quando >= ? GROUP BY visita HAVING vivo >= ? AND (saiu IS NULL OR saiu < vivo)`;
const ONLINE_MS = 35000; // sem aviso há mais de 35 s = saiu (o site avisa a cada 10 s e na hora em que a pessoa sai)

// Onde a pessoa estava: cidade que o Cloudflare viu na visita (desde 13/12/2026). Antes disso só há o país;
// se a pessoa tem conta ou comprou, usamos a cidade do cadastro/pedido (marcada "do cadastro").
function localDaVisita(linhas, quem) {
  const comCidade = linhas.find((l) => l.cidade);
  if (comCidade) return { cidade: comCidade.cidade, regiao: comCidade.regiao || '', pais: comCidade.pais || '', de: 'visita' };
  if (quem?.cidade) return { cidade: quem.cidade, regiao: quem.regiao || '', pais: quem.pais || 'BR', de: 'cadastro' };
  return null;
}

// Junta as linhas de uma visita em passos, com o tempo em cada página.
function montarVisita(todas, numeros, voltas, agora) {
  const saiuEm = Math.max(0, ...todas.filter((l) => l.tipo === 'saiu').map((l) => l.quando));
  const linhas = todas.filter((l) => l.tipo !== 'saiu');
  if (!linhas.length) linhas.push({ ...todas[0], tipo: 'pagina' });
  const primeiro = linhas[0];
  const fim = Math.max(...linhas.map((l) => l.ate || l.quando));
  const paginas = linhas.filter((l) => l.tipo === 'pagina');
  const passos = linhas.map((l) => {
    let tempo = null;
    if (l.tipo === 'pagina') {
      const proxima = paginas[paginas.indexOf(l) + 1];
      tempo = Math.max(0, (proxima ? proxima.quando : (l.ate || l.quando)) - l.quando);
    }
    return { quando: l.quando, tipo: l.tipo, pagina: l.pagina, tempo };
  });
  const online = agora - fim < ONLINE_MS && saiuEm < fim;
  const quem = numeros.get(primeiro.visitante);
  const numero = quem?.numero || null;
  return {
    id: primeiro.visita.slice(-8),
    numero,
    nome: quem?.nome || null,
    voltas: numero ? voltas.get(primeiro.visitante) || 1 : null,
    inicio: primeiro.quando,
    fim,
    online,
    paginaAtual: online && paginas.length ? paginas[paginas.length - 1].pagina : null,
    origem: primeiro.origem,
    pais: primeiro.pais,
    local: localDaVisita(linhas, quem),
    aparelho: primeiro.aparelho,
    comprou: linhas.some((l) => l.tipo === 'compra'),
    passos: passos.slice(-80),
  };
}

async function numerosEVoltas(env, ids) {
  const numeros = new Map();
  const voltas = new Map();
  if (!ids.length) return { numeros, voltas };
  const marcas = ids.map(() => '?').join(',');
  const [n, v] = await env.ACESSOS.batch([
    env.ACESSOS.prepare(`SELECT id, numero, nome, cidade, regiao, pais, local_de FROM visitantes WHERE id IN (${marcas})`).bind(...ids),
    env.ACESSOS.prepare(`SELECT visitante, COUNT(DISTINCT visita) AS voltas FROM visitas WHERE visitante IN (${marcas}) GROUP BY visitante`).bind(...ids),
  ]);
  for (const r of n.results) numeros.set(r.id, r);
  for (const r of v.results) voltas.set(r.visitante, r.voltas);
  return { numeros, voltas };
}

// Últimas visitas com o caminho de cada uma.
// Consulta leve para o app perguntar a cada 3 s: só as visitas que estão na loja agora.
// Lê só as linhas dos últimos 35 min (índice por quando), para caber folgado no plano grátis do D1.
async function quemEstaAgora(env) {
  if (!env.ACESSOS) return { ativo: false, pessoas: [] };
  await prepararBanco(env);
  const agora = Date.now();
  const r = await env.ACESSOS.prepare(`${SQL_ONLINE} ORDER BY ultima DESC LIMIT 50`).bind(agora - 35 * 60000, agora - ONLINE_MS).all();
  const pessoas = r.results.map((l) => ({ visita: l.visita, ultima: l.ultima }));
  const ultima = await env.ACESSOS.prepare('SELECT MAX(quando) AS q FROM visitas').first(); // 1 linha, pelo índice
  // "marca" muda sempre que alguém entra, sai ou troca de página: o app só recarrega a lista quando ela muda.
  const marca = `${pessoas.map((p) => `${p.visita}:${p.ultima}`).join(',')}|${ultima?.q || 0}`;
  return { ativo: true, agora, online: pessoas.length, marca };
}

async function caminhos(env, horas) {
  if (!env.ACESSOS) return { ativo: false, visitas: [] };
  await prepararBanco(env);
  const agora = Date.now();
  const desde = agora - Math.min(Math.max(horas, 1), 72) * 3600000;
  const recentes = await env.ACESSOS.prepare(
    // Só visitas com alguma página no período: um "saiu" sozinho não tem aparelho nem origem.
    "SELECT visita, MAX(COALESCE(ate, quando)) AS fim FROM visitas WHERE quando >= ? GROUP BY visita HAVING SUM(tipo != 'saiu') > 0 ORDER BY fim DESC LIMIT 40",
  ).bind(desde).all();
  const ids = recentes.results.map((r) => r.visita);
  if (!ids.length) return { ativo: true, agora, visitas: [] };
  const linhas = await env.ACESSOS.prepare(
    `SELECT * FROM visitas WHERE quando >= ? AND visita IN (${ids.map(() => '?').join(',')}) ORDER BY quando`,
  ).bind(desde, ...ids).all();
  const porVisita = new Map(ids.map((id) => [id, []]));
  for (const l of linhas.results) porVisita.get(l.visita)?.push(l);
  const { numeros, voltas } = await numerosEVoltas(env, [...new Set(linhas.results.map((l) => l.visitante))]);
  const visitas = ids.filter((id) => porVisita.get(id).length).map((id) => montarVisita(porVisita.get(id), numeros, voltas, agora));
  return { ativo: true, agora, visitas };
}

// Todas as visitas (últimos 90 dias) do visitante 0001, 0002...
async function historicoDoVisitante(env, numero) {
  if (!env.ACESSOS || !(numero > 0)) throw new ErroCliente('Visitante não encontrado.');
  await prepararBanco(env);
  await preencherLocalDoCadastro(env);
  const quem = await env.ACESSOS.prepare('SELECT id, numero, primeira, ultima, nome, email, cidade, regiao, pais, local_de FROM visitantes WHERE numero = ?').bind(numero).first();
  if (!quem) throw new ErroCliente('Visitante não encontrado.');
  const linhas = await env.ACESSOS.prepare('SELECT * FROM visitas WHERE visitante = ? ORDER BY quando DESC LIMIT 2000').bind(quem.id).all();
  const porVisita = new Map();
  for (const l of linhas.results.reverse()) {
    if (!porVisita.has(l.visita)) porVisita.set(l.visita, []);
    porVisita.get(l.visita).push(l);
  }
  const agora = Date.now();
  const numeros = new Map([[quem.id, quem]]);
  const voltas = new Map([[quem.id, porVisita.size]]);
  const visitas = [...porVisita.values()].map((l) => montarVisita(l, numeros, voltas, agora)).reverse();
  const tempoTotal = visitas.reduce((soma, v) => soma + (v.fim - v.inicio), 0);
  const local = visitas.find((v) => v.local?.de === 'visita')?.local || (quem.cidade ? { cidade: quem.cidade, regiao: quem.regiao || '', pais: quem.pais || 'BR', de: 'cadastro' } : null);
  return { numero: quem.numero, nome: quem.nome, email: quem.email, primeira: quem.primeira, ultima: quem.ultima, tempoTotal, visitas, agora, local };
}

// Todos os visitantes com número fixo (os 300 mais recentes).
async function listaDeVisitantes(env) {
  if (!env.ACESSOS) return { ativo: false, visitantes: [] };
  await prepararBanco(env);
  await preencherLocalDoCadastro(env);
  const r = await env.ACESSOS.prepare(`SELECT v.numero, v.nome, v.primeira, v.ultima, v.cidade AS cidade_cadastro, v.regiao AS regiao_cadastro, v.pais AS pais_cadastro,
      (SELECT cidade FROM visitas WHERE visitante = v.id AND cidade IS NOT NULL ORDER BY quando DESC LIMIT 1) AS cidade,
      (SELECT regiao FROM visitas WHERE visitante = v.id AND cidade IS NOT NULL ORDER BY quando DESC LIMIT 1) AS regiao,
      (SELECT pais FROM visitas WHERE visitante = v.id AND pais IS NOT NULL AND pais != '??' ORDER BY quando DESC LIMIT 1) AS pais,
      (SELECT COUNT(DISTINCT visita) FROM visitas WHERE visitante = v.id) AS visitas,
      (SELECT COUNT(*) FROM visitas WHERE visitante = v.id AND tipo = 'compra') AS compras
    FROM visitantes v ORDER BY v.ultima DESC LIMIT 300`).all();
  const visitantes = r.results.map(({ cidade_cadastro: cc, regiao_cadastro: rc, pais_cadastro: pc, ...v }) => ({
    ...v,
    local: v.cidade ? { cidade: v.cidade, regiao: v.regiao || '', pais: v.pais || '', de: 'visita' } : cc ? { cidade: cc, regiao: rc || '', pais: pc || 'BR', de: 'cadastro' } : null,
  }));
  return { ativo: true, agora: Date.now(), visitantes };
}

// Visitas antigas não guardaram a cidade. Recupera o que dá, sem IP:
// 1) visitante ligado a uma conta (e-mail): cidade do cadastro ou do último pedido;
// 2) visitante que chegou à página "obrigado" (comprou): o pedido pago mais perto desse horário.
let localPreenchidoAte = 0;
async function preencherLocalDoCadastro(env) {
  if (!env.PEDIDOS || Date.now() < localPreenchidoAte) return;
  localPreenchidoAte = Date.now() + 10 * 60000;
  const faltam = await env.ACESSOS.prepare("SELECT id, email FROM visitantes WHERE cidade IS NULL AND (local_de IS NULL OR local_de != 'nada')").all();
  if (!faltam.results.length) return;
  const pedidos = await lerPedidos(env);
  const doPedido = (p) => (p?.cliente?.cidade ? { cidade: p.cliente.cidade, regiao: p.cliente.estado || '', pais: p.cliente.pais || 'BR' } : null);
  const compras = await env.ACESSOS.prepare("SELECT visitante, MIN(quando) AS quando FROM visitas WHERE tipo = 'compra' GROUP BY visitante").all();
  const compraDe = new Map(compras.results.map((c) => [c.visitante, c.quando]));
  const passos = [];
  for (const v of faltam.results) {
    let local = null;
    let de = '';
    const email = String(v.email || '').toLowerCase();
    if (email) {
      const cliente = await env.PEDIDOS.get(`cliente:${email}`, 'json');
      if (cliente?.cidade) { local = { cidade: cliente.cidade, regiao: cliente.estado || '', pais: 'BR' }; de = 'cadastro'; }
      if (!local) { local = doPedido(pedidos.find((p) => String(p.cliente?.email || '').toLowerCase() === email)); de = 'pedido'; }
    }
    if (!local && compraDe.has(v.id)) {
      const quando = compraDe.get(v.id);
      const perto = pedidos
        .map((p) => ({ p, dif: Math.abs(Date.parse(p.criadoEm) - quando) }))
        .filter((x) => x.dif < 2 * 3600000 && x.p.origem !== 'nuvemshop')
        .sort((a, b) => a.dif - b.dif)[0];
      local = doPedido(perto?.p);
      de = 'pedido';
    }
    if (local) passos.push(env.ACESSOS.prepare('UPDATE visitantes SET cidade = ?, regiao = ?, pais = ?, local_de = ? WHERE id = ?').bind(local.cidade, local.regiao, local.pais, de, v.id));
  }
  if (passos.length) await env.ACESSOS.batch(passos);
}

// ---------- Utilidades ----------

function exigirKv(env) {
  if (!env.PEDIDOS) throw new ErroCliente('O armazenamento da loja (KV) ainda não foi criado no Cloudflare.');
}

async function lerJson(request) {
  try { return await request.json(); } catch { throw new ErroCliente('Pedido mal formatado.'); }
}

// Manda um e-mail de exemplo (pedido pago) para o lojista conferir se o Resend está ligado.
async function emailDeTeste(env, corpo) {
  const para = String(corpo?.para || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(para)) throw new ErroCliente('Digite um e-mail válido.');
  const catalogo = await catalogoAtual(env);
  const prod = (catalogo.produtos || []).find((p) => p.categoria === 'camiseta' && !p.esgotado) || catalogo.produtos?.[0];
  const v = prod?.variantes?.find((x) => x.disponivel !== false) || prod?.variantes?.[0];
  const preco = v?.preco || 119.9;
  const pedido = {
    numero: 'TESTE', moeda: 'BRL', cliente: { nome: 'Teste', email: para },
    itens: [{ id: prod?.id, variante: v?.id, nome: `${prod?.nome || 'Camiseta'} (${(v?.valores || []).join(', ')})`, qtd: 1, preco }],
    subtotal: preco, descontos: 0, frete: { nome: 'PAC (Correios)', preco: 0 }, total: preco,
  };
  const fotos = prod?.miniatura ? { [prod.id]: String(prod.miniatura).startsWith('http') ? prod.miniatura : `${env.SITE_URL}/${String(prod.miniatura).replace(/^\//, '')}` } : {};
  const email = montarEmail(pedido, 'pago', env.SITE_URL, fotos);
  const r = await enviarEmail(env, { para, assunto: `[Teste] ${email.assunto}`, texto: email.texto, html: email.html });
  if (!r.ok) throw new ErroCliente(`O e-mail não saiu: ${r.motivo}.`);
  return { ok: true };
}
