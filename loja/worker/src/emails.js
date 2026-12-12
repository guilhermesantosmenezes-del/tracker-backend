// E-mails para o cliente quando o pedido muda de etapa.
// Usa o Resend (plano grátis: 100 e-mails por dia, 3.000 por mês).
// Precisa de: segredo RESEND_API_KEY e variável EMAIL_REMETENTE, ex.: "PARANOIA <pedidos@suaparanoia.com.br>".
// Sem a chave, nada é enviado e o pedido segue normal.

const ETAPAS = {
  pago: {
    assunto: (n) => `Pagamento confirmado · pedido ${n}`,
    titulo: 'Pagamento confirmado',
    texto: 'Recebemos o seu pagamento. Agora o pedido entra na fila de produção. A gente te avisa a cada etapa.',
  },
  'em produção': {
    assunto: (n) => `Seu pedido ${n} entrou em produção`,
    titulo: 'Começamos a produção',
    texto: 'Suas peças estão sendo feitas agora. Quando estiverem prontas e embaladas, você recebe outro e-mail.',
  },
  embalado: {
    assunto: (n) => `Seu pedido ${n} está embalado`,
    titulo: 'Pedido embalado',
    texto: 'Suas peças estão prontas e embaladas. O próximo passo é a postagem, e aí você recebe o código de rastreio.',
  },
  enviado: {
    assunto: (n) => `Seu pedido ${n} foi enviado`,
    titulo: 'Pedido enviado',
    texto: 'Seu pedido já está com a transportadora. Use o código abaixo para acompanhar a entrega.',
  },
  entregue: {
    assunto: (n) => `Pedido ${n} entregue`,
    titulo: 'Pedido entregue',
    texto: 'Consta que o seu pedido foi entregue. Se algo não chegou certo, responda este e-mail ou fale com a gente no WhatsApp.',
  },
  cancelado: {
    assunto: (n) => `Pedido ${n} cancelado`,
    titulo: 'Pedido cancelado',
    texto: 'Seu pedido foi cancelado. Se você já tinha pago, o estorno é feito pela mesma forma de pagamento. Dúvidas? Responda este e-mail.',
  },
};

export const ETAPAS_COM_EMAIL = Object.keys(ETAPAS);

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dinheiro = (v, moeda = 'BRL') => Number(v || 0).toLocaleString(moeda === 'BRL' ? 'pt-BR' : moeda === 'EUR' ? 'pt-PT' : 'en-US', { style: 'currency', currency: moeda });

export function linkDeRastreio(codigo) {
  // Código no padrão dos Correios (AB123456789BR): manda para o site de rastreio deles.
  return /^[A-Z]{2}\d{9}[A-Z]{2}$/.test(codigo) ? 'https://rastreamento.correios.com.br/app/index.php' : '';
}

export function montarEmail(pedido, status, siteUrl = '') {
  const etapa = ETAPAS[status];
  if (!etapa) return null;
  const nome = (pedido.cliente?.nome || '').split(' ')[0];
  const rastreio = status === 'enviado' ? pedido.rastreio : '';
  const link = rastreio ? (pedido.linkRastreio || linkDeRastreio(rastreio)) : '';
  const conta = siteUrl ? `${siteUrl}/#/conta` : '';
  const itens = (pedido.itens || []).map((i) => `${i.qtd}× ${i.nome}`);
  const texto = [
    `Oi${nome ? `, ${nome}` : ''}!`,
    '',
    etapa.texto,
    ...(rastreio ? ['', `Código de rastreio: ${rastreio}`, ...(link ? [`Acompanhe: ${link}`] : [])] : []),
    '',
    `Pedido ${pedido.numero}`,
    ...itens,
    `Total: ${dinheiro(pedido.total, pedido.moeda)}`,
    ...(conta ? ['', `Ver o pedido na sua conta: ${conta}`] : []),
    '',
    'PARANOIA',
  ].join('\n');
  const html = `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#222222;color:#ebe5d6;font-family:Arial,Helvetica,sans-serif">
<div style="max-width:560px;margin:0 auto;padding:32px 24px">
  <p style="font:700 13px 'Courier New',monospace;letter-spacing:.1em;color:#e8c547;margin:0 0 24px">PARANOIA</p>
  <h1 style="font-size:26px;margin:0 0 16px;color:#ffffff">${esc(etapa.titulo)}</h1>
  <p style="font-size:16px;line-height:1.5;margin:0 0 16px">Oi${nome ? `, ${esc(nome)}` : ''}! ${esc(etapa.texto)}</p>
  ${rastreio ? `<div style="background:#2c2c2c;border:1px solid #3d3d3d;padding:16px;margin:0 0 16px">
    <p style="margin:0 0 6px;font:700 12px 'Courier New',monospace;color:#9b9890;letter-spacing:.08em">CÓDIGO DE RASTREIO</p>
    <p style="margin:0;font:700 22px 'Courier New',monospace;color:#ffffff;letter-spacing:.05em">${esc(rastreio)}</p>
    ${link ? `<p style="margin:12px 0 0"><a href="${esc(link)}" style="color:#e8c547">Acompanhar nos Correios</a></p>` : ''}
  </div>` : ''}
  <div style="border-top:1px solid #3d3d3d;padding-top:16px;margin-top:8px">
    <p style="margin:0 0 8px;font:700 13px 'Courier New',monospace;color:#9b9890">PEDIDO ${esc(pedido.numero)}</p>
    <p style="margin:0 0 8px;font-size:15px;line-height:1.5">${itens.map(esc).join('<br>')}</p>
    <p style="margin:0;font-size:15px"><b>Total: ${esc(dinheiro(pedido.total, pedido.moeda))}</b></p>
  </div>
  ${conta ? `<p style="margin:24px 0 0"><a href="${esc(conta)}" style="display:inline-block;background:#e8c547;color:#1b1b1b;text-decoration:none;font-weight:700;padding:12px 20px">Ver meu pedido</a></p>` : ''}
  <p style="margin:24px 0 0;font-size:13px;color:#9b9890">Dúvidas? É só responder este e-mail.</p>
</div></body></html>`;
  return { assunto: etapa.assunto(pedido.numero), texto, html };
}

// Manda o e-mail e devolve o registro que fica no pedido (para o app mostrar se foi).
export async function avisarCliente(env, pedido, status) {
  const email = pedido.cliente?.email;
  const registro = { status, em: new Date().toISOString(), para: email || '' };
  if (!ETAPAS[status]) return null;
  if (!email) return { ...registro, ok: false, motivo: 'pedido sem e-mail' };
  if (!env.RESEND_API_KEY || !env.EMAIL_REMETENTE) return { ...registro, ok: false, motivo: 'e-mail ainda não configurado' };
  const conteudo = montarEmail(pedido, status, env.SITE_URL);
  return { ...registro, ...(await enviarEmail(env, { para: email, ...conteudo })) };
}

// Envio genérico pelo Resend. Devolve { ok } ou { ok: false, motivo }.
export async function enviarEmail(env, { para, assunto, texto, html }) {
  if (!env.RESEND_API_KEY || !env.EMAIL_REMETENTE) return { ok: false, motivo: 'e-mail ainda não configurado' };
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: env.EMAIL_REMETENTE,
        to: [para],
        subject: assunto,
        html,
        text: texto,
        ...(env.EMAIL_RESPOSTA ? { reply_to: env.EMAIL_RESPOSTA } : {}),
      }),
    });
    if (r.ok) return { ok: true };
    const erro = await r.json().catch(() => ({}));
    return { ok: false, motivo: r.status === 429 ? 'limite diário de e-mails atingido' : erro.message || `erro ${r.status}` };
  } catch {
    return { ok: false, motivo: 'serviço de e-mail fora do ar' };
  }
}
