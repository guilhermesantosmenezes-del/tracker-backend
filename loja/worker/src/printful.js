// Europe Collection: quem produz e envia é a Printful.
// - Quando um pedido com peça da Europe Collection é pago, ele é criado na Printful sozinho.
//   Fica como RASCUNHO, para o Guilherme conferir e confirmar no painel da Printful
//   (a Printful cobra a produção quando o pedido é confirmado). Com PRINTFUL_CONFIRMAR = "sim",
//   o pedido já vai confirmado, direto para produção.
// - Quando a Printful despacha o pacote, ela avisa em /api/webhook/printful e o pedido
//   vira "enviado", com o código de rastreio, e o cliente recebe e-mail.
import { ErroCliente } from './comum.js';

const API = 'https://api.printful.com';

function cabecalhos(env) {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${env.PRINTFUL_TOKEN}`,
    ...(env.PRINTFUL_LOJA_ID ? { 'X-PF-Store-Id': env.PRINTFUL_LOJA_ID } : {}),
  };
}

// Segredo que vai no endereço do aviso da Printful, para ninguém mais marcar pedido como enviado.
async function segredoDoAviso(env) {
  const dados = new TextEncoder().encode(`printful-aviso:${env.PRINTFUL_TOKEN}`);
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', dados));
  return [...bytes.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Cria o pedido na Printful. Devolve o que gravar em pedido.printful, ou null se não for o caso.
export async function enviarParaPrintful(env, pedido) {
  const itens = (pedido.itens || []).filter((i) => i.europa);
  if (!env.PRINTFUL_TOKEN || !itens.length || pedido.printful?.id) return null;
  const c = pedido.cliente || {};
  const confirmar = env.PRINTFUL_CONFIRMAR === 'sim';
  const corpo = {
    external_id: pedido.numero,
    shipping: String(pedido.frete?.id || '').startsWith('pf-') ? pedido.frete.id.slice(3) : 'STANDARD',
    recipient: {
      name: c.nome,
      address1: c.endereco,
      city: c.cidade,
      country_code: c.pais,
      zip: c.cep,
      email: c.email,
      ...(c.telefone ? { phone: c.telefone } : {}),
    },
    items: itens.map((i) => ({
      ...(i.printful_sync_id ? { sync_variant_id: Number(i.printful_sync_id) } : { external_variant_id: String(i.variante) }),
      quantity: i.qtd,
      retail_price: String(i.preco),
      name: i.nome,
    })),
    retail_costs: { currency: 'EUR', shipping: String(pedido.frete?.preco ?? '') },
  };
  try {
    const resposta = await fetch(`${API}/orders${confirmar ? '?confirm=true' : ''}`, { method: 'POST', headers: cabecalhos(env), body: JSON.stringify(corpo) });
    const dados = await resposta.json().catch(() => ({}));
    if (!resposta.ok || !dados.result?.id) {
      return { ok: false, erro: String(dados.error?.message || dados.result || `Printful respondeu ${resposta.status}`).slice(0, 300), em: new Date().toISOString() };
    }
    await ligarAvisoDeEnvio(env);
    return { ok: true, id: dados.result.id, status: dados.result.status, confirmado: confirmar, painel: dados.result.dashboard_url || 'https://www.printful.com/dashboard/default/orders', em: new Date().toISOString() };
  } catch (erro) {
    return { ok: false, erro: String(erro.message).slice(0, 300), em: new Date().toISOString() };
  }
}

// Cadastra (uma vez) o aviso "pacote enviado" da Printful apontando para este servidor.
async function ligarAvisoDeEnvio(env) {
  if (!env.API_URL || !env.PEDIDOS) return;
  const url = `${env.API_URL}/api/webhook/printful?s=${await segredoDoAviso(env)}`;
  if ((await env.PEDIDOS.get('printful:aviso')) === url) return;
  const resposta = await fetch(`${API}/webhooks`, { method: 'POST', headers: cabecalhos(env), body: JSON.stringify({ url, types: ['package_shipped'] }) });
  if (resposta.ok) await env.PEDIDOS.put('printful:aviso', url);
  else console.error('Printful: não deu para cadastrar o aviso de envio', resposta.status, await resposta.text());
}

// Aviso da Printful. Devolve { numero, rastreio, transportadora } quando um pacote saiu.
export async function lerAvisoPrintful(request, url, env) {
  if (!env.PRINTFUL_TOKEN || url.searchParams.get('s') !== (await segredoDoAviso(env))) throw new ErroCliente('Aviso recusado.');
  const aviso = await request.json().catch(() => ({}));
  if (aviso.type !== 'package_shipped') return null;
  const numero = String(aviso.data?.order?.external_id || '');
  const envio = aviso.data?.shipment || {};
  if (!numero || !envio.tracking_number) return null;
  return { numero, rastreio: String(envio.tracking_number).slice(0, 60), transportadora: String(envio.carrier || ''), linkRastreio: String(envio.tracking_url || '') };
}

// Diagnóstico (só com a senha do app): lista os produtos da loja na Printful com os ids das variações.
export async function listarProdutosPrintful(env) {
  if (!env.PRINTFUL_TOKEN) throw new ErroCliente('Falta o PRINTFUL_TOKEN.');
  const r = await fetch(`${API}/sync/products?limit=100`, { headers: cabecalhos(env) });
  const lista = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErroCliente(`Printful ${r.status}: ${String(lista.error?.message || lista.result || '').slice(0, 200)}`);
  const produtos = [];
  for (const p of lista.result || []) {
    const det = await (await fetch(`${API}/sync/products/${p.id}`, { headers: cabecalhos(env) })).json();
    produtos.push({ id: p.id, nome: p.name, external_id: p.external_id, ignorado: p.is_ignored, miniatura: p.thumbnail_url,
      variantes: (det.result?.sync_variants || []).map((v) => ({ id: v.id, nome: v.name, external_id: v.external_id, variant_id: v.variant_id, sincronizada: v.synced, ignorada: v.is_ignored, preco: v.retail_price, moeda: v.currency, cor: v.color, tamanho: v.size, produto: v.product?.name, arquivos: (v.files || []).map((f) => ({ tipo: f.type, url: f.url, previa: f.preview_url, miniatura: f.thumbnail_url, w: f.width, h: f.height })) })) });
  }
  const todos = await (await fetch(`${API}/sync/products?limit=100&status=all`, { headers: cabecalhos(env) })).json().catch(() => ({}));
  const lojas = await (await fetch(`${API}/stores`, { headers: cabecalhos(env) })).json().catch(() => ({}));
  const extras = { todos: (todos.result || []).map((p) => ({ id: p.id, nome: p.name, external_id: p.external_id, variantes: p.variants, sincronizadas: p.synced })), lojas: lojas.result || lojas.error?.message };
  const modelos = await (await fetch(`${API}/product-templates?limit=100`, { headers: cabecalhos(env) })).json().catch(() => ({}));
  return { produtos, ...extras, modelos: (modelos.result?.items || []).map((m) => ({ id: m.id, titulo: m.title, produto: m.product_id, miniatura: m.mockup_file_url, variantes: m.available_variant_ids?.length })), erroModelos: modelos.error?.message };
}
