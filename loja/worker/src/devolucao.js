// Devolução do dinheiro pelo app (cliente desistiu): estorno total no Mercado Pago (Pix, cartão, boleto)
// ou no PayPal. O dinheiro volta pela mesma forma de pagamento: Pix cai de volta na conta do cliente em
// instantes; cartão aparece como estorno na fatura (o prazo é do banco). Boleto o Mercado Pago devolve
// por transferência para a conta do Mercado Pago do cliente.

export async function devolverPagamento(env, pedido) {
  if (pedido.paypalCaptura) return devolverPaypal(env, pedido);
  if (pedido.paymentId) return devolverMercadoPago(env, pedido);
  return { ok: false, motivo: 'Este pedido não tem pagamento registrado no Mercado Pago nem no PayPal. Se você recebeu por fora, devolva por fora e mude o status para "devolvido".' };
}

async function devolverMercadoPago(env, pedido) {
  if (!env.MERCADOPAGO_ACCESS_TOKEN) return { ok: false, motivo: 'Falta a chave do Mercado Pago (MERCADOPAGO_ACCESS_TOKEN) no Cloudflare.' };
  const r = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(pedido.paymentId)}/refunds`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.MERCADOPAGO_ACCESS_TOKEN}`,
      'Content-Type': 'application/json',
      // Dois toques no botão não devolvem duas vezes.
      'X-Idempotency-Key': `devolucao-${pedido.numero}`,
    },
    body: '{}',
  });
  const corpo = await r.json().catch(() => ({}));
  if (!r.ok) {
    console.error('Mercado Pago recusou a devolução', r.status, JSON.stringify(corpo).slice(0, 300));
    return { ok: false, motivo: traduzirErroMp(corpo) };
  }
  return { ok: true, via: 'Mercado Pago', id: String(corpo.id || ''), valor: corpo.amount ?? pedido.total };
}

function traduzirErroMp(corpo) {
  const msg = `${corpo.message || ''} ${corpo.cause?.[0]?.description || ''}`.toLowerCase();
  if (msg.includes('insufficient') || msg.includes('saldo')) return 'Saldo insuficiente na conta do Mercado Pago para devolver agora.';
  if (msg.includes('refunded') || msg.includes('already')) return 'Este pagamento já foi devolvido.';
  if (msg.includes('days') || msg.includes('expired')) return 'Passou do prazo para devolver por aqui (180 dias). Devolva pelo site do Mercado Pago.';
  return `O Mercado Pago recusou a devolução${corpo.message ? `: ${corpo.message}` : '.'}`;
}

async function devolverPaypal(env, pedido) {
  if (!(env.PAYPAL_CLIENT_ID && env.PAYPAL_SECRET)) return { ok: false, motivo: 'Faltam as chaves do PayPal no Cloudflare.' };
  const base = env.PAYPAL_SANDBOX === 'sim' ? 'https://api-m.sandbox.paypal.com' : 'https://api-m.paypal.com';
  const t = await fetch(`${base}/v1/oauth2/token`, {
    method: 'POST',
    headers: { Authorization: `Basic ${btoa(`${env.PAYPAL_CLIENT_ID}:${env.PAYPAL_SECRET}`)}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials',
  });
  const token = (await t.json().catch(() => ({}))).access_token;
  if (!token) return { ok: false, motivo: 'Não consegui entrar no PayPal. Confira as chaves.' };
  const r = await fetch(`${base}/v2/payments/captures/${encodeURIComponent(pedido.paypalCaptura)}/refund`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'PayPal-Request-Id': `devolucao-${pedido.numero}` },
    body: '{}',
  });
  const corpo = await r.json().catch(() => ({}));
  if (!r.ok) return { ok: false, motivo: `O PayPal recusou a devolução${corpo.message ? `: ${corpo.message}` : '.'}` };
  return { ok: true, via: 'PayPal', id: String(corpo.id || ''), valor: pedido.total };
}
