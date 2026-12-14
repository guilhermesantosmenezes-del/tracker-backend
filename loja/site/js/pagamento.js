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
    const h = Math.floor(resta / 3600e3);
    const m = Math.floor(resta / 60e3) % 60;
    const s = String(Math.floor(resta / 1e3) % 60).padStart(2, '0');
    tempo.textContent = `O código vale por mais ${h ? `${h}h${String(m).padStart(2, '0')}` : `${m}:${s}`}.`;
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
  const sj = o.parcelasSemJuros || 2;
  const info = `<p class="nota">Até <span class="marca">${sj}x sem juros</span> ou até 12x com juros do cartão. Os dados vão direto para o Mercado Pago, dentro desta página.</p>`;
  if (o.demo) {
    corpo.innerHTML = `${info}
      ${formularioCartaoDemo(o.pedido.total, sj)}`;
    ligarCartaoDemo(corpo, o.pedido.total, () => o.aoPagar(o.pedido.numero, false));
    return;
  }
  const { mercadopagoPublicKey } = await config(o.api);
  if (!mercadopagoPublicKey) throw new Error('O pagamento com cartão não está configurado. Use o Pix ou chame no WhatsApp.');
  await carregarScript(SDK_MP);
  // Parcelas escolhidas aqui (1x e 2x sem juros na cor da loja); o Brick do Mercado Pago fica travado nesse número.
  const total = o.pedido.total;
  const reaisMp = (v) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const chip = (n) => `<button type="button" class="parcela" data-n="${n}" aria-pressed="${n === 1}">${n}x de ${reaisMp(total / n)} <b class="marca">sem juros</b></button>`;
  corpo.innerHTML = `<p class="nota">Os dados do cartão vão direto para o Mercado Pago, dentro desta página.</p>
    <div class="parcelas-escolha" role="group" aria-label="Parcelas">
      ${Array.from({ length: sj }, (_, i) => chip(i + 1)).join('')}
      <label class="parcela-mais"><span>Mais parcelas (com juros do cartão)</span>
        <select class="campo" id="parcelas-juros"><option value="">Escolher…</option>${Array.from({ length: 12 - sj }, (_, i) => `<option value="${i + sj + 1}">${i + sj + 1}x com juros</option>`).join('')}</select></label>
    </div>
    <div id="brick-cartao"></div>`;
  const mp = new window.MercadoPago(mercadopagoPublicKey, { locale: 'pt-BR' });
  let controle = null;
  const montar = async (n) => {
    if (controle) { try { controle.unmount(); } catch { /* já desmontado */ } }
    controle = await mp.bricks().create('cardPayment', 'brick-cartao', {
      initialization: { amount: total, payer: { email: o.cliente.email } },
      customization: {
        paymentMethods: { minInstallments: n, maxInstallments: n },
        visual: { style: { theme: 'dark', customVariables: { baseColor: getComputedStyle(document.documentElement).getPropertyValue('--destaque').trim() || '#e8c547', formBackgroundColor: '#2c2c2c' } } },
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
  };
  const escolher = (n) => {
    corpo.querySelectorAll('.parcela').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.n) === n)));
    if (n <= sj) corpo.querySelector('#parcelas-juros').value = '';
    montar(n);
  };
  corpo.querySelectorAll('.parcela').forEach((b) => b.addEventListener('click', () => escolher(Number(b.dataset.n))));
  corpo.querySelector('#parcelas-juros').addEventListener('change', (ev) => { if (ev.target.value) escolher(Number(ev.target.value)); });
  await montar(1);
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

// ---------- Cartão em demonstração ----------
// Sem a chave do Mercado Pago, mostra um formulário com os mesmos campos do Card Payment Brick,
// para ver como o cliente vai preencher. Nada é enviado: o botão só simula a aprovação.
const reais = (v) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

function formularioCartaoDemo(total, semJuros = 2) {
  const opcoes = Array.from({ length: 12 }, (_, i) => i + 1).map((n) => `<option value="${n}">${n}x de ${reais(total / n)}${n <= semJuros ? ' sem juros' : ' + juros do cartão'}</option>`).join('');
  return `<div class="cartao-form" id="cartao-demo">
    <label class="cartao-campo"><span>Número do cartão</span>
      <span class="cartao-numero"><input class="campo" id="cd-numero" inputmode="numeric" autocomplete="cc-number" placeholder="1234 1234 1234 1234" maxlength="19"><b id="cd-bandeira" aria-live="polite"></b></span></label>
    <label class="cartao-campo"><span>Nome do titular (como está no cartão)</span><input class="campo" id="cd-nome" autocomplete="cc-name" placeholder="Ex.: MARIA S SOUZA"></label>
    <div class="cartao-linha">
      <label class="cartao-campo"><span>Validade</span><input class="campo" id="cd-validade" inputmode="numeric" autocomplete="cc-exp" placeholder="MM/AA" maxlength="5"></label>
      <label class="cartao-campo"><span>Código de segurança</span><input class="campo" id="cd-cvv" inputmode="numeric" autocomplete="cc-csc" placeholder="123" maxlength="4"></label>
    </div>
    <label class="cartao-campo"><span>CPF do titular</span><input class="campo" id="cd-cpf" inputmode="numeric" placeholder="000.000.000-00" maxlength="14"></label>
    <label class="cartao-campo"><span>Parcelas</span><select class="campo" id="cd-parcelas">${opcoes}</select></label>
    <p class="nota cartao-seguro">Pagamento processado pelo Mercado Pago. A loja não vê nem guarda os dados do cartão.</p>
    <button type="button" class="botao" id="simular">Pagar ${reais(total)}</button>
    <p class="nota">Demonstração: nenhum valor é cobrado.</p>
  </div>`;
}

function bandeiraDoCartao(n) {
  if (/^4/.test(n)) return 'Visa';
  if (/^(5[1-5]|2[2-7])/.test(n)) return 'Mastercard';
  if (/^3[47]/.test(n)) return 'Amex';
  if (/^(606282|3841)/.test(n)) return 'Hipercard';
  if (/^(4011|4312|4389|4514|4576|5041|5066|5067|509|6277|6362|6363|650|6516|6550)/.test(n)) return 'Elo';
  return '';
}

function ligarCartaoDemo(corpo, total, aoPagar) {
  const $ = (id) => corpo.querySelector(id);
  const mascara = (el, fn) => el.addEventListener('input', () => { el.value = fn(el.value.replace(/\D/g, '')); });
  mascara($('#cd-numero'), (d) => { const b = bandeiraDoCartao(d); $('#cd-bandeira').textContent = b; return d.slice(0, 16).replace(/(\d{4})(?=\d)/g, '$1 '); });
  mascara($('#cd-validade'), (d) => d.slice(0, 4).replace(/^(\d{2})(\d)/, '$1/$2'));
  mascara($('#cd-cvv'), (d) => d.slice(0, 4));
  mascara($('#cd-cpf'), (d) => d.slice(0, 11).replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d)/, '.$1-$2'));
  $('#cd-parcelas').addEventListener('change', (e) => { $('#simular').textContent = e.target.value === '1' ? `Pagar ${reais(total)}` : `Pagar em ${e.target.value}x`; });
  // Fica dentro do formulário do checkout, então é um botão comum, não um <form> próprio.
  $('#simular').addEventListener('click', () => {
    const faltando = [['#cd-numero', 19], ['#cd-validade', 5], ['#cd-cvv', 3], ['#cd-cpf', 14]].filter(([id, min]) => $(id).value.length < min);
    corpo.querySelectorAll('.campo').forEach((c) => c.classList.remove('campo-erro'));
    if (faltando.length || $('#cd-nome').value.trim().length < 3) {
      faltando.forEach(([id]) => $(id).classList.add('campo-erro'));
      if ($('#cd-nome').value.trim().length < 3) $('#cd-nome').classList.add('campo-erro');
      return;
    }
    aoPagar();
  });
}
