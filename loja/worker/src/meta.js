// Pixel da Meta pela API de Conversões: o evento Purchase sai daqui, só quando o pagamento é aprovado
// (Mercado Pago, inclusive Pix, ou PayPal). O navegador manda o mesmo Purchase com o mesmo event_id
// ("compra-<número>") e a Meta junta os dois, sem contar duas vezes.
// Precisa de META_PIXEL_ID (wrangler.toml) e do segredo META_CAPI_TOKEN:
//   npx wrangler secret put META_CAPI_TOKEN
// Sem o token, nada é enviado e o pedido guarda o motivo em pedido.meta.compra.

const VERSAO_GRAPH = 'v21.0';

async function sha256(texto) {
  const dados = new TextEncoder().encode(texto);
  const hash = await crypto.subtle.digest('SHA-256', dados);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const semAcento = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const UFS = { acre: 'ac', alagoas: 'al', amapa: 'ap', amazonas: 'am', bahia: 'ba', ceara: 'ce', 'distrito federal': 'df', 'espirito santo': 'es', goias: 'go', maranhao: 'ma', 'mato grosso': 'mt', 'mato grosso do sul': 'ms', 'minas gerais': 'mg', para: 'pa', paraiba: 'pb', parana: 'pr', pernambuco: 'pe', piaui: 'pi', 'rio de janeiro': 'rj', 'rio grande do norte': 'rn', 'rio grande do sul': 'rs', rondonia: 'ro', roraima: 'rr', 'santa catarina': 'sc', 'sao paulo': 'sp', sergipe: 'se', tocantins: 'to' };

// Dados do cliente no formato que a Meta pede (minúsculo, sem espaço, só números no telefone) e em SHA-256.
export async function dadosDoCliente(cliente = {}) {
  const pais = String(cliente.pais || 'BR').toLowerCase();
  const partes = semAcento(cliente.nome).toLowerCase().trim().split(/\s+/).filter(Boolean);
  let telefone = String(cliente.telefone || '').replace(/\D/g, '').replace(/^0+/, '');
  if (pais === 'br' && telefone && (telefone.length === 10 || telefone.length === 11)) telefone = `55${telefone}`;
  let uf = semAcento(cliente.estado).toLowerCase().trim();
  if (pais === 'br' && uf.length > 2) uf = UFS[uf] || '';
  const campos = {
    em: String(cliente.email || '').trim().toLowerCase(),
    ph: telefone,
    fn: partes[0] || '',
    ln: partes.length > 1 ? partes[partes.length - 1] : '',
    ct: semAcento(cliente.cidade).toLowerCase().replace(/[^a-z]/g, ''),
    st: uf,
    zp: pais === 'br' ? String(cliente.cep || '').replace(/\D/g, '') : String(cliente.cep || '').toLowerCase().replace(/\s/g, ''),
    country: pais,
  };
  const saida = {};
  for (const [chave, valor] of Object.entries(campos)) if (valor) saida[chave] = [await sha256(valor)];
  return saida;
}

// O que o navegador mandou no checkout: cookies _fbp/_fbc, IP e navegador (para a Meta achar a pessoa).
export function rastreioDoCheckout(request, corpo) {
  const m = corpo?.meta && typeof corpo.meta === 'object' ? corpo.meta : {};
  const texto = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
  return {
    fbp: texto(m.fbp, 200), fbc: texto(m.fbc, 300), url: texto(m.url, 500),
    ip: request.headers.get('CF-Connecting-IP') || '',
    ua: (request.headers.get('User-Agent') || '').slice(0, 500),
  };
}

export async function montarEventoCompra(pedido, env) {
  const r = pedido.rastreioMeta || {};
  const userData = await dadosDoCliente(pedido.cliente);
  if (r.ip) userData.client_ip_address = r.ip;
  if (r.ua) userData.client_user_agent = r.ua;
  if (r.fbp) userData.fbp = r.fbp;
  if (r.fbc) userData.fbc = r.fbc;
  const itens = pedido.itens || [];
  return {
    event_name: 'Purchase',
    event_time: Math.floor(Date.now() / 1000),
    event_id: `compra-${pedido.numero}`,
    action_source: 'website',
    event_source_url: r.url || `${env.SITE_URL || 'https://suaparanoia.com.br'}/obrigado`,
    user_data: userData,
    custom_data: {
      currency: pedido.moeda || 'BRL',
      value: Number(pedido.total) || 0,
      order_id: String(pedido.numero),
      content_type: 'product',
      content_ids: [...new Set(itens.map((i) => String(i.id)))],
      contents: itens.map((i) => ({ id: String(i.id), quantity: Number(i.qtd) || 1, item_price: Number(i.precoBrinde ?? i.preco) || 0 })),
      num_items: itens.reduce((s, i) => s + (Number(i.qtd) || 1), 0),
    },
  };
}

// Chamada quando o pedido vira "pago". Devolve o que guardar em pedido.meta.compra (ou null se já foi).
export async function enviarCompraMeta(env, pedido) {
  if (pedido.meta?.compra?.ok) return null;
  const em = new Date().toISOString();
  if (!env.META_PIXEL_ID || !env.META_CAPI_TOKEN) return { ok: false, em, motivo: 'sem META_CAPI_TOKEN (só o Pixel do navegador contou a compra)' };
  try {
    const evento = await montarEventoCompra(pedido, env);
    const corpo = { data: [evento], ...(env.META_TESTE ? { test_event_code: env.META_TESTE } : {}) };
    const r = await fetch(`https://graph.facebook.com/${VERSAO_GRAPH}/${env.META_PIXEL_ID}/events?access_token=${encodeURIComponent(env.META_CAPI_TOKEN)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo),
    });
    const resposta = await r.json().catch(() => ({}));
    if (!r.ok) return { ok: false, em, motivo: resposta.error?.message || `erro ${r.status}` };
    return { ok: true, em, recebidos: resposta.events_received ?? null };
  } catch (erro) {
    return { ok: false, em, motivo: erro.message || 'falha de rede' };
  }
}
