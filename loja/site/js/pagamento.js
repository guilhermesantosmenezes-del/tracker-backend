// Pagamento dentro da página: o cliente não sai da loja.
// Brasil: Pix (QR na tela), cartão (Card Payment Brick do Mercado Pago, até 12x) e boleto.
// Exterior: botões do PayPal na própria página.
// Os dados do cartão são digitados no formulário do Mercado Pago, que roda dentro da página
// e devolve só um token: a loja nunca vê o número do cartão.

const SDK_MP = 'https://sdk.mercadopago.com/js/v2';
const SDK_PAYPAL = 'https://www.paypal.com/sdk/js';

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const scripts = {};
function carregarScript(src) {
  if (!scripts[src]) {
    scripts[src] = new Promise((ok, falha) => {
      const s = document.createElement('script');
      s.src = src; s.async = true;
      s.onload = ok;
      s.onerror = () => { delete scripts[src]; falha(new Error('Não foi possível carregar o pagamento. Confira sua internet e tente de novo.')); };
      document.head.append(s);
    });
  }
  return scripts[src];
}

// Mensagens do Mercado Pago para cartão recusado, em português simples.
const RECUSAS = {
  cc_rejected_insufficient_amount: 'O cartão não tem limite para esta compra.',
  cc_rejected_bad_filled_security_code: 'O código de segurança (CVV) está errado.',
  cc_rejected_bad_filled_date: 'A validade do cartão está errada.',
  cc_rejected_bad_filled_card_number: 'O número do cartão está errado.',
  cc_rejected_bad_filled_other: 'Algum dado do cartão está errado. Confira e tente de novo.',
  cc_rejected_call_for_authorize: 'O banco pediu para você autorizar a compra. Ligue para o banco e tente de novo.',
  cc_rejected_card_disabled: 'O cartão está bloqueado. Ligue para o banco para liberar.',
  cc_rejected_duplicated_payment: 'Este pagamento já foi feito. Confira seu e-mail antes de tentar de novo.',
  cc_rejected_high_risk: 'O pagamento foi recusado pela análise de segurança. Tente outro cartão ou o Pix.',
  cc_rejected_max_attempts: 'Muitas tentativas com este cartão. Tente outro cartão ou o Pix.',
};
const textoRecusa = (detalhe) => RECUSAS[detalhe] || 'O pagamento não foi aprovado. Tente outro cartão ou pague com Pix.';

const dinheiro = (v, moeda) => v.toLocaleString(moeda === 'BRL' ? 'pt-BR' : moeda === 'EUR' ? 'pt-PT' : 'en-US', { style: 'currency', currency: moeda });

let configuracao = null;
async function config(api) {
  if (!configuracao) configuracao = fetch(`${api}/api/config`).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  return configuracao;
}

/**
 * Mostra o pagamento em `alvo` para um pedido já criado.
 * opcoes: { api, demo, forma: 'pix'|'mercadopago'|'boleto'|'paypal', pedido: { numero, total, moeda, paypalOrderId },
 *           cliente, chamarApi, aoPagar(numero, pendente) }
 */
export async function abrirPagamento(alvo, opcoes) {
  const { forma } = opcoes;
  alvo.hidden = false;
  alvo.innerHTML = `<h3>${forma === 'pix' ? 'Pague com Pix' : forma === 'boleto' ? 'Boleto' : forma === 'paypal' ? 'Pague com cartão ou PayPal' : 'Dados do cartão'}</h3>
    <p class="nota">Pedido ${esc(opcoes.pedido.numero)} · ${dinheiro(opcoes.pedido.total, opcoes.pedido.moeda)}</p>
    <div class="pagamento-corpo"><p class="nota">Carregando…</p></div>
    <p class="erro" id="erro-pagamento" hidden></p>`;
  const corpo = alvo.querySelector('.pagamento-corpo');
  const erro = alvo.querySelector('#erro-pagamento');
  const mostrarErro = (texto) => { erro.textContent = texto; erro.hidden = false; };
  alvo.scrollIntoView({ behavior: 'smooth', block: 'start' });
  try {
    if (forma === 'pix') await pagarPix(corpo, opcoes, mostrarErro);
    else if (forma === 'boleto') await pagarBoleto(corpo, opcoes);
    else if (forma === 'paypal') await pagarPaypal(corpo, opcoes, mostrarErro);
    else await pagarCartao(corpo, opcoes, mostrarErro);
  } catch (e) {
    corpo.innerHTML = '';
    mostrarErro(e.message);
  }
}

const pagadorMp = (cliente) => {
  const [primeiro, ...resto] = String(cliente.nome || '').trim().split(/\s+/);
  const cpf = String(cliente.documento || '').replace(/\D/g, '');
  return {
    email: cliente.email,
    first_name: primeiro,
    last_name: resto.join(' ') || primeiro,
    ...(cpf ? { identification: { type: cpf.length > 11 ? 'CNPJ' : 'CPF', number: cpf } } : {}),
  };
};

async function pagarPix(corpo, o, mostrarErro) {
  let pix;
  if (o.demo) pix = { codigo: '00020126580014BR.GOV.BCB.PIX-DEMONSTRACAO-PARANOIA', imagem: '', expiraEm: new Date(Date.now() + 30 * 60e3).toISOString() };
  else {
    const r = await o.chamarApi('/api/pagamento/mercadopago', { numero: o.pedido.numero, formData: { payment_method_id: 'pix', payer: pagadorMp(o.cliente) } });
    if (!r.pix) throw new Error('Não foi possível gerar o Pix. Tente de novo.');
    pix = r.pix;
  }
  corpo.innerHTML = `
    <div class="pix">
      ${pix.imagem ? `<img class="pix-qr" src="data:image/png;base64,${esc(pix.imagem)}" alt="QR Code do Pix" width="220" height="220">` : '<div class="pix-qr pix-qr-demo" aria-label="QR Code de demonstração">QR Code do Pix<br><small>aparece aqui</small></div>'}
      <ol class="pix-passos">
        <li>Abra o app do seu banco e escolha pagar com Pix.</li>
        <li>Leia o QR Code ou use o Pix copia e cola.</li>
        <li>Confirme. A tela muda sozinha quando o pagamento cair.</li>
      </ol>
      <button type="button" class="botao" id="copiar-pix">Copiar código Pix</button>
      <p class="nota pix-espera" aria-live="polite">Aguardando pagamento… <span id="pix-tempo"></span></p>
      ${o.demo ? '<button type="button" class="botao-sec" id="simular">Simular pagamento aprovado (demonstração)</button>' : ''}
    </div>`;
  const copiar = corpo.querySelector('#copiar-pix');
  copiar.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(pix.codigo); copiar.textContent = 'Código copiado'; } catch { prompt('Copie o código Pix:', pix.codigo); }
  });
  const fim = new Date(pix.expiraEm || Date.now() + 30 * 60e3).getTime();
  const tempo = corpo.querySelector('#pix-tempo');
  const relogio = setInterval(() => {
    const resta = Math.max(0, fim - Date.now());
    if (!document.body.contains(tempo)) return clearInterval(relogio);
    tempo.textContent = `O código vale por mais ${Math.floor(resta / 60e3)}:${String(Math.floor(resta / 1e3) % 60).padStart(2, '0')}.`;
    if (!resta) { clearInterval(relogio); mostrarErro('O código Pix expirou. Volte e gere outro.'); }
  }, 1000);
  if (o.demo) { corpo.querySelector('#simular').addEventListener('click', () => { clearInterval(relogio); o.aoPagar(o.pedido.numero, false); }); return; }
  const consultar = setInterval(async () => {
    if (!document.body.contains(tempo)) return clearInterval(consultar);
    try {
      const r = await fetch(`${o.api}/api/pedido/${encodeURIComponent(o.pedido.numero)}/status`).then((x) => x.json());
      if (r.status === 'pago') { clearInterval(consultar); clearInterval(relogio); o.aoPagar(o.pedido.numero, false); }
    } catch { /* tenta de novo em 5 s */ }
  }, 5000);
}

async function pagarBoleto(corpo, o) {
  let boleto;
  if (o.demo) boleto = { url: '', codigo: '00190.00009 01234.567890 12345.678901 1 00000000000000' };
  else {
    const c = o.cliente;
    const r = await o.chamarApi('/api/pagamento/mercadopago', {
      numero: o.pedido.numero,
      formData: { payment_method_id: 'bolbradesco', payer: { ...pagadorMp(c), address: { zip_code: String(c.cep || '').replace(/\D/g, ''), street_name: c.endereco, city: c.cidade, federal_unit: c.estado } } },
    });
    if (!r.boleto) throw new Error('Não foi possível gerar o boleto. Confira o CPF e o endereço.');
    boleto = r.boleto;
  }
  corpo.innerHTML = `
    <div class="boleto">
      <p>O boleto vence em 3 dias. A produção começa quando o pagamento for compensado (até 3 dias úteis).</p>
      <label><span>Código de barras</span><input class="campo" readonly value="${esc(boleto.codigo)}" id="codigo-boleto"></label>
      <button type="button" class="botao" id="copiar-boleto">Copiar código</button>
      ${boleto.url ? `<a class="botao-sec" href="${esc(boleto.url)}" target="_blank" rel="noopener">Abrir boleto para imprimir</a>` : '<p class="nota">Na loja no ar, aqui também aparece o link do boleto em PDF.</p>'}
      <button type="button" class="botao-sec" id="concluir">Já anotei, concluir pedido</button>
    </div>`;
  corpo.querySelector('#copiar-boleto').addEventListener('click', async (ev) => {
    try { await navigator.clipboard.writeText(boleto.codigo); ev.target.textContent = 'Código copiado'; } catch { corpo.querySelector('#codigo-boleto').select(); }
  });
  corpo.querySelector('#concluir').addEventListener('click', () => o.aoPagar(o.pedido.numero, true));
}

async function pagarCartao(corpo, o, mostrarErro) {
  const info = `<p class="nota">Até 4x sem juros ou até 12x com juros do cartão. Os dados vão direto para o Mercado Pago, dentro desta página.</p>`;
  if (o.demo) {
    corpo.innerHTML = `${info}
      <div class="cartao-demo"><p>Aqui aparece o formulário de cartão do Mercado Pago: número, validade, código de segurança, nome, CPF e parcelas.</p></div>
      <button type="button" class="botao" id="simular">Simular pagamento aprovado (demonstração)</button>`;
    corpo.querySelector('#simular').addEventListener('click', () => o.aoPagar(o.pedido.numero, false));
    return;
  }
  const { mercadopagoPublicKey } = await config(o.api);
  if (!mercadopagoPublicKey) throw new Error('O pagamento com cartão não está configurado. Use o Pix ou chame no WhatsApp.');
  await carregarScript(SDK_MP);
  corpo.innerHTML = `${info}<div id="brick-cartao"></div>`;
  const mp = new window.MercadoPago(mercadopagoPublicKey, { locale: 'pt-BR' });
  await mp.bricks().create('cardPayment', 'brick-cartao', {
    initialization: { amount: o.pedido.total, payer: { email: o.cliente.email } },
    customization: {
      paymentMethods: { maxInstallments: 12 },
      visual: { style: { theme: 'dark', customVariables: { baseColor: '#e8c547', formBackgroundColor: '#2c2c2c' } } },
    },
    callbacks: {
      onReady: () => {},
      onError: (e) => { console.error(e); },
      onSubmit: async (formData) => {
        try {
          const r = await o.chamarApi('/api/pagamento/mercadopago', { numero: o.pedido.numero, formData });
          if (r.status === 'approved') return o.aoPagar(o.pedido.numero, false);
          if (r.status === 'in_process' || r.status === 'pending') return o.aoPagar(o.pedido.numero, true);
          mostrarErro(textoRecusa(r.detalhe));
          throw new Error('recusado');
        } catch (e) {
          if (e.message !== 'recusado') mostrarErro(e.message);
          throw e; // o Brick libera o botão para tentar de novo
        }
      },
    },
  });
}

async function pagarPaypal(corpo, o, mostrarErro) {
  if (o.demo) {
    corpo.innerHTML = `<div class="cartao-demo"><p>Aqui aparecem os botões do PayPal: pagar com conta PayPal ou com cartão de crédito/débito, sem sair da loja. Valor em ${o.pedido.moeda === 'EUR' ? 'euro' : 'dólar'}.</p></div>
      <button type="button" class="botao" id="simular">Simular pagamento aprovado (demonstração)</button>`;
    corpo.querySelector('#simular').addEventListener('click', () => o.aoPagar(o.pedido.numero, false));
    return;
  }
  const { paypalClientId } = await config(o.api);
  if (!paypalClientId || !o.pedido.paypalOrderId) throw new Error('O PayPal não está configurado. Chame no WhatsApp.');
  await carregarScript(`${SDK_PAYPAL}?client-id=${encodeURIComponent(paypalClientId)}&currency=${o.pedido.moeda}&intent=capture&components=buttons`);
  corpo.innerHTML = '<div id="botoes-paypal"></div>';
  await window.paypal.Buttons({
    style: { color: 'black', shape: 'rect', label: 'pay', height: 48 },
    createOrder: () => o.pedido.paypalOrderId,
    onApprove: async (data) => {
      const r = await o.chamarApi('/api/paypal/capturar', { ordem: data.orderID });
      o.aoPagar(o.pedido.numero, r.status !== 'pago');
    },
    onError: () => mostrarErro('O PayPal não aprovou o pagamento. Tente de novo ou use outro cartão.'),
  }).render('#botoes-paypal');
}
