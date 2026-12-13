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
  devolvido: {
    assunto: (n) => `Dinheiro devolvido · pedido ${n}`,
    titulo: 'Dinheiro devolvido',
    texto: 'Devolvemos o valor do seu pedido pela mesma forma de pagamento. No Pix, o dinheiro volta para a sua conta em poucos minutos. No cartão, o estorno aparece na fatura (o prazo é do banco, em geral até 2 faturas).',
  },
  cancelado: {
    assunto: (n) => `Pedido ${n} cancelado`,
    titulo: 'Pedido cancelado',
    texto: 'Seu pedido foi cancelado. Se você já tinha pago, o estorno é feito pela mesma forma de pagamento. Dúvidas? Responda este e-mail.',
  },
};

// Clientes da Europe Collection recebem os e-mails em inglês.
const ETAPAS_EN = {
  pago: { assunto: (n) => `Payment confirmed · order ${n}`, titulo: 'Payment confirmed',
    texto: 'We received your payment. Your order is now in the production queue. We will email you at each step.' },
  'em produção': { assunto: (n) => `Your order ${n} is in production`, titulo: 'Production started',
    texto: 'Your items are being made now. When they are ready and packed, you will get another email.' },
  embalado: { assunto: (n) => `Your order ${n} is packed`, titulo: 'Order packed',
    texto: 'Your items are ready and packed. Next step is shipping, and then you get the tracking code.' },
  enviado: { assunto: (n) => `Your order ${n} has shipped`, titulo: 'Order shipped',
    texto: 'Your order is with the carrier. Use the code below to track the delivery.' },
  entregue: { assunto: (n) => `Order ${n} delivered`, titulo: 'Order delivered',
    texto: 'The carrier says your order was delivered. If something is wrong, reply to this email.' },
  devolvido: { assunto: (n) => `Refund sent · order ${n}`, titulo: 'Refund sent',
    texto: 'We refunded your order to the same payment method. It can take a few business days to show up, depending on your bank.' },
  cancelado: { assunto: (n) => `Order ${n} cancelled`, titulo: 'Order cancelled',
    texto: 'Your order was cancelled. If you already paid, the refund goes back to the same payment method. Questions? Reply to this email.' },
};

const PALAVRAS = {
  pt: { oi: 'Oi', codigo: 'Código de rastreio', codigoTitulo: 'CÓDIGO DE RASTREIO', acompanhe: 'Acompanhe', acompanhar: 'Acompanhar entrega',
    pedido: 'Pedido', pedidoTitulo: 'PEDIDO', total: 'Total', verConta: 'Ver o pedido na sua conta', verBotao: 'Ver meu pedido',
    duvidas: 'Dúvidas? É só responder este e-mail.', lang: 'pt-BR' },
  en: { oi: 'Hi', codigo: 'Tracking code', codigoTitulo: 'TRACKING CODE', acompanhe: 'Track it', acompanhar: 'Track delivery',
    pedido: 'Order', pedidoTitulo: 'ORDER', total: 'Total', verConta: 'See the order in your account', verBotao: 'See my order',
    duvidas: 'Questions? Just reply to this email.', lang: 'en' },
};

export const CNPJ = '52.045.305/0001-13';
export const ENDERECO = 'Rua Farmacêutico Antônio Vieira Duarte Lanna, 12, apto 401, Guarapiranga, Ponte Nova - MG, CEP 35430-205';

export function idiomaDoPedido(pedido) {
  return pedido?.moeda === 'EUR' || (pedido?.itens || []).some((i) => i.europa) ? 'en' : 'pt';
}

// Retirada em Ponte Nova (frete.id 'retirada'): "enviado" vira "pronto para retirar", sem rastreio.
const ETAPAS_RETIRADA = {
  embalado: {
    assunto: (n) => `Seu pedido ${n} está embalado`,
    titulo: 'Pedido embalado',
    texto: 'Suas peças estão prontas e embaladas. Logo você recebe o aviso de que já pode retirar.',
  },
  enviado: {
    assunto: (n) => `Seu pedido ${n} está pronto para retirar`,
    titulo: 'Pronto para retirar',
    texto: 'Seu pedido já pode ser retirado em Ponte Nova (MG). Chame a gente no WhatsApp (31) 99871-7209 para combinar o dia e o horário.',
  },
  entregue: {
    assunto: (n) => `Pedido ${n} retirado`,
    titulo: 'Pedido retirado',
    texto: 'Seu pedido foi retirado. Obrigado! Se algo não estiver certo, responda este e-mail ou fale com a gente no WhatsApp.',
  },
};
export const ehRetirada = (pedido) => pedido?.frete?.id === 'retirada';

export const ETAPAS_COM_EMAIL = Object.keys(ETAPAS);

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dinheiro = (v, moeda = 'BRL') => Number(v || 0).toLocaleString(moeda === 'BRL' ? 'pt-BR' : moeda === 'EUR' ? 'pt-PT' : 'en-US', { style: 'currency', currency: moeda });

export function linkDeRastreio(codigo) {
  // Código no padrão dos Correios (AB123456789BR): manda para o site de rastreio deles.
  return /^[A-Z]{2}\d{9}[A-Z]{2}$/.test(codigo) ? 'https://rastreamento.correios.com.br/app/index.php' : '';
}

export function montarEmail(pedido, status, siteUrl = '', fotos = {}) {
  const idioma = idiomaDoPedido(pedido);
  const etapa = (ehRetirada(pedido) && ETAPAS_RETIRADA[status]) || (idioma === 'en' ? ETAPAS_EN : ETAPAS)[status];
  if (!etapa) return null;
  const w = PALAVRAS[idioma];
  const nome = (pedido.cliente?.nome || '').split(' ')[0];
  const rastreio = status === 'enviado' && !ehRetirada(pedido) ? pedido.rastreio : '';
  const link = rastreio ? (pedido.linkRastreio || linkDeRastreio(rastreio)) : '';
  const conta = siteUrl ? `${siteUrl}/#/conta` : '';
  const itens = (pedido.itens || []).map((i) => `${i.qtd}× ${i.nome}`);
  const texto = [
    `${w.oi}${nome ? `, ${nome}` : ''}!`,
    '',
    etapa.texto,
    ...(rastreio ? ['', `${w.codigo}: ${rastreio}`, ...(link ? [`${w.acompanhe}: ${link}`] : [])] : []),
    '',
    `${w.pedido} ${pedido.numero}`,
    ...itens,
    `${w.total}: ${dinheiro(pedido.total, pedido.moeda)}`,
    ...(conta ? ['', `${w.verConta}: ${conta}`] : []),
    '',
    `PARANOIA · CNPJ ${CNPJ} · ${ENDERECO}`,
  ].join('\n');
  const html = `<!doctype html><html lang="${w.lang}"><body style="margin:0;background:#222222;color:#ebe5d6;font-family:Arial,Helvetica,sans-serif">
<div style="max-width:560px;margin:0 auto;padding:32px 24px">
  ${LOGO_EMAIL}
  <h1 style="font-size:26px;margin:0 0 16px;color:#ffffff">${esc(etapa.titulo)}</h1>
  <p style="font-size:16px;line-height:1.5;margin:0 0 16px">${w.oi}${nome ? `, ${esc(nome)}` : ''}! ${esc(etapa.texto)}</p>
  ${rastreio ? `<div style="background:#2c2c2c;border:1px solid #3d3d3d;padding:16px;margin:0 0 16px">
    <p style="margin:0 0 6px;font:700 12px 'Courier New',monospace;color:#9b9890;letter-spacing:.08em">${w.codigoTitulo}</p>
    <p style="margin:0;font:700 22px 'Courier New',monospace;color:#ffffff;letter-spacing:.05em">${esc(rastreio)}</p>
    ${link ? `<p style="margin:12px 0 0"><a href="${esc(link)}" style="color:#e8c547">${w.acompanhar}</a></p>` : ''}
  </div>` : ''}
  <div style="border-top:1px solid #3d3d3d;padding-top:16px;margin-top:8px">
    <p style="margin:0 0 8px;font:700 13px 'Courier New',monospace;color:#9b9890">${w.pedidoTitulo} ${esc(pedido.numero)}</p>
    ${(pedido.itens || []).map((i) => `<table role="presentation" style="width:100%;border-collapse:collapse;margin:0 0 10px"><tr>
      ${fotos[i.id] ? `<td style="width:64px;padding:0 12px 0 0;vertical-align:top"><img src="${esc(fotos[i.id])}" width="64" height="80" alt="" style="display:block;object-fit:cover;background:#2c2c2c"></td>` : ''}
      <td style="vertical-align:top;font-size:15px;line-height:1.4">${i.qtd}× ${esc(i.nome)}<br><span style="color:#9b9890">${esc(dinheiro(i.preco * i.qtd, pedido.moeda))}</span></td></tr></table>`).join('')}
    <p style="margin:0;font-size:15px"><b>${w.total}: ${esc(dinheiro(pedido.total, pedido.moeda))}</b></p>
  </div>
  ${conta ? `<p style="margin:24px 0 0"><a href="${esc(conta)}" style="display:inline-block;background:#e8c547;color:#1b1b1b;text-decoration:none;font-weight:700;padding:12px 20px">${w.verBotao}</a></p>` : ''}
  <p style="margin:24px 0 0;font-size:13px;color:#9b9890">${w.duvidas}</p>
  <p style="margin:24px 0 0;font-size:11px;color:#6f6c66">PARANOIA · CNPJ ${CNPJ}<br>${ENDERECO}</p>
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
  const conteudo = montarEmail(pedido, status, env.SITE_URL, await fotosDosItens(env, pedido));
  return { ...registro, ...(await enviarEmail(env, { para: email, ...conteudo })) };
}

// Miniatura de cada peça do pedido, com endereço completo (o e-mail abre fora do site).
async function fotosDosItens(env, pedido) {
  try {
    const { catalogoAtual } = await import('./painel.js');
    const catalogo = await catalogoAtual(env);
    const fotos = {};
    for (const i of pedido.itens || []) {
      const p = catalogo.produtos.find((x) => x.id === i.id);
      const src = p?.miniatura || p?.imagens?.[0];
      if (!src) continue;
      fotos[i.id] = /^https?:/.test(src) ? src : src.startsWith('/') ? `${env.API_URL || ''}${src}` : `${env.SITE_URL || ''}/${src}`;
    }
    return fotos;
  } catch { return {}; }
}

// Envio genérico pelo Resend. Devolve { ok } ou { ok: false, motivo }.
// Logo da loja (branco, fundo transparente) no topo de todos os e-mails.
export const LOGO_EMAIL = '<img src="https://suaparanoia.com.br/img/logo.png" width="160" alt="PARANOIA" style="display:block;width:160px;height:auto;margin:0 0 28px;border:0">';

// O amarelo dos e-mails segue a cor de destaque escolhida no app (Layout > Identidade da marca > Cores).
export async function comCorDaMarca(env, html) {
  if (!html) return html;
  try {
    const { catalogoAtual } = await import('./painel.js');
    const cor = (await catalogoAtual(env))?.layout?.cores?.destaque;
    return /^#[0-9a-f]{6}$/i.test(cor || '') ? html.replaceAll('#e8c547', cor) : html;
  } catch { return html; }
}

export async function enviarEmail(env, { para, assunto, texto, html, copiaOculta }) {
  if (!env.RESEND_API_KEY || !env.EMAIL_REMETENTE) return { ok: false, motivo: 'e-mail ainda não configurado' };
  html = await comCorDaMarca(env, html);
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
        ...(copiaOculta ? { bcc: [copiaOculta] } : {}),
      }),
    });
    if (r.ok) return { ok: true };
    const erro = await r.json().catch(() => ({}));
    return { ok: false, motivo: r.status === 429 ? 'limite diário de e-mails atingido' : erro.message || `erro ${r.status}` };
  } catch {
    return { ok: false, motivo: 'serviço de e-mail fora do ar' };
  }
}
