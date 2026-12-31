// App de gestão da loja PARANOIA: pedidos, produtos, matérias e acessos, no celular.
// Funciona como app instalado (PWA) no iPhone e no Android, sem App Store nem Play Store.

import { api, modoDemo, estaLogado, sair, zerarDemo, enderecoApi, ErroDeEntrada } from './api.js?v=1798264000';
import { ordenarPorCadastro, CATEGORIAS_CUPOM, textoCupom } from '../js/frete-calc.js?v=1798264000';

const $app = document.getElementById('app');
const $abas = document.getElementById('abas');
const estado = { catalogo: null, pedidos: null, filtroPedidos: 'todos', buscaProdutos: '', filtroProdutos: 'todos', diasAcessos: 7, instalar: null };

// ---------- utilidades ----------

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dinheiro = (v, moeda = 'BRL') => Number(v || 0).toLocaleString(moeda === 'BRL' ? 'pt-BR' : moeda === 'EUR' ? 'pt-PT' : 'en-US', { style: 'currency', currency: moeda });
const dinheiroCurto = (v) => (v >= 10000 ? `R$ ${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : dinheiro(v));
const campoDinheiro = (v) => (v === null || v === undefined || v === '' ? '' : Number(v).toFixed(2).replace('.', ','));
const numeroBr = (v) => Number(v || 0).toLocaleString('pt-BR');
const slug = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
const foto = (src) => (!src ? '' : /^(https?:|data:|blob:)/.test(src) ? src : `../${src}`);
const somaMoedas = (porMoeda = {}) => Object.entries(porMoeda).map(([m, v]) => dinheiro(v, m)).join(' + ') || dinheiro(0);
// Cada troca de tela ganha um número; uma resposta que chega depois de o usuário ter saído é ignorada.
let telaAtual = 0;
const presa = () => { const id = telaAtual; return () => id === telaAtual; };
const $ = (sel, raiz = $app) => raiz.querySelector(sel);
const $$ = (sel, raiz = $app) => [...raiz.querySelectorAll(sel)];

const ICONE = {
  voltar: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  ajustes: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  mais: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  atualizar: '<svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/></svg>',
  lixo: '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg>',
  compartilhar: '<svg viewBox="0 0 24 24"><path d="M12 3v13M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>',
  olho: '<svg viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  busca: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>',
};

function avisar(texto, ruim = false) {
  const el = document.getElementById('aviso');
  el.textContent = texto;
  el.classList.toggle('ruim', ruim);
  el.classList.add('visivel');
  clearTimeout(avisar.t);
  avisar.t = setTimeout(() => el.classList.remove('visivel'), Math.max(2600, texto.length * 55));
}

// Janela de pergunta do próprio app (mais bonita que a do navegador e funciona em qualquer lugar).
// Devolve true/false, ou os valores digitados quando há campos.
function perguntar({ titulo, texto = '', campos = [], sim = 'Confirmar', nao = 'Voltar', perigo = false }) {
  return new Promise((responder) => {
    const fundo = document.createElement('div');
    fundo.className = 'dialogo-fundo';
    fundo.innerHTML = `<form class="dialogo" role="dialog" aria-modal="true" aria-labelledby="dialogo-titulo">
      <h2 id="dialogo-titulo">${esc(titulo)}</h2>
      ${texto ? `<p class="nota">${esc(texto)}</p>` : ''}
      ${campos.map((c, i) => `<label class="campo"><span>${esc(c.rotulo)}</span><input class="entrada" name="c${i}" placeholder="${esc(c.exemplo || '')}" value="${esc(c.valor || '')}" ${c.tipo ? `inputmode="${c.tipo}"` : ''} required></label>`).join('')}
      <div class="botoes"><button type="button" class="botao claro pequeno" data-nao>${esc(nao)}</button><button class="botao pequeno ${perigo ? 'perigo-cheio' : ''}">${esc(sim)}</button></div>
    </form>`;
    document.body.append(fundo);
    const fechar = (valor) => { fundo.classList.add('saindo'); setTimeout(() => fundo.parentNode?.removeChild(fundo), 160); responder(valor); };
    const form = fundo.querySelector('form');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      fechar(campos.length ? campos.map((_, i) => form.elements[`c${i}`].value.trim()) : true);
    });
    fundo.querySelector('[data-nao]').addEventListener('click', () => fechar(campos.length ? null : false));
    fundo.addEventListener('click', (e) => { if (e.target === fundo) fechar(campos.length ? null : false); });
    (form.querySelector('input') || form.querySelector('button:not([data-nao])')).focus();
  });
}

function vibrar() { navigator.vibrate?.(12); }

function cabecalho(titulo, { voltar, direita = '', grande = false } = {}) {
  return `<header class="cab">
    ${voltar ? `<a class="voltar" href="${voltar}" aria-label="Voltar">${ICONE.voltar}</a>` : ''}
    <h1 class="${grande ? 'grande' : ''}">${titulo}</h1>${direita}
  </header>
  ${modoDemo() ? '<div class="demo-faixa"><span><b>Demonstração</b> · dados de exemplo</span><a href="#/ajustes" style="color:var(--texto)">Ligar à loja →</a></div>' : ''}`;
}

const carregando = (n = 4) => `<div class="tela">${'<div class="carregando"></div>'.repeat(n)}</div>`;

async function tentar(acao, botao) {
  if (botao) botao.disabled = true;
  try { return await acao(); } catch (erro) {
    if (erro instanceof ErroDeEntrada) { telaEntrar(erro.message); return undefined; }
    avisar(erro.message, true);
    return undefined;
  } finally { if (botao) botao.disabled = false; }
}

// Reduz a foto no próprio celular antes de enviar (mais rápido e não gasta espaço).
// No iPhone, createImageBitmap com opções falha em versões antigas do Safari, e a foto da câmera
// pode vir grande demais para o canvas: por isso há um segundo caminho com <img>.
async function abrirImagem(arquivo) {
  try { return await createImageBitmap(arquivo, { imageOrientation: 'from-image' }); } catch { /* tenta do outro jeito */ }
  try { return await createImageBitmap(arquivo); } catch { /* tenta do outro jeito */ }
  const endereco = URL.createObjectURL(arquivo);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = endereco;
    await (img.decode ? img.decode() : new Promise((ok, erro) => { img.onload = ok; img.onerror = erro; }));
    return img;
  } catch { return null; } finally { setTimeout(() => URL.revokeObjectURL(endereco), 5000); }
}

async function reduzirFoto(arquivo, maior = 1600) {
  const imagem = await abrirImagem(arquivo);
  const largura = imagem?.naturalWidth || imagem?.width;
  const altura = imagem?.naturalHeight || imagem?.height;
  if (!imagem || !largura) {
    // Não deu para abrir aqui (ex.: HEIC em navegador sem suporte). Se for JPG/PNG/WebP pequeno, manda como está.
    if (['image/jpeg', 'image/png', 'image/webp'].includes(arquivo.type) && arquivo.size <= 5 * 1024 * 1024) return arquivo;
    throw new Error('Não consegui abrir essa foto. No iPhone, vá em Ajustes > Câmera > Formatos e escolha "Mais compatível", ou tente outra foto.');
  }
  const escala = Math.min(1, maior / Math.max(largura, altura));
  const tela = document.createElement('canvas');
  tela.width = Math.max(1, Math.round(largura * escala));
  tela.height = Math.max(1, Math.round(altura * escala));
  tela.getContext('2d').drawImage(imagem, 0, 0, tela.width, tela.height);
  imagem.close?.();
  const blob = await new Promise((ok) => tela.toBlob(ok, 'image/jpeg', 0.84));
  if (blob) return blob;
  const dados = tela.toDataURL('image/jpeg', 0.84);
  return (await fetch(dados)).blob();
}

// O campo de arquivo precisa estar na página: no iPhone, se não estiver, a foto tirada pela câmera
// volta e o aviso de "foto escolhida" nunca chega (o Safari descarta o campo enquanto a câmera está aberta).
function escolherFotos(multiplas = true, aceita = 'image/*') {
  return new Promise((ok) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = aceita;
    input.multiple = multiplas;
    input.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0';
    document.body.append(input);
    let entregue = false;
    const entregar = () => {
      if (entregue) return;
      entregue = true;
      ok([...(input.files || [])]);
      setTimeout(() => input.remove(), 1000);
    };
    input.addEventListener('change', entregar);
    input.addEventListener('input', () => { if (input.files?.length) entregar(); });
    input.addEventListener('cancel', entregar);
    input.click();
  });
}

function zapDoCliente(telefone, texto) {
  let n = String(telefone || '').replace(/\D/g, '');
  if (n.length >= 10 && n.length <= 11) n = `55${n}`;
  return `https://wa.me/${n}?text=${encodeURIComponent(texto)}`;
}

// ---------- entrar ----------

function telaEntrar(erro = '') {
  $abas.hidden = true;
  $app.className = 'app';
  $app.innerHTML = `
    <form class="entrar tela" id="form-entrar">
      <img src="../img/logo.png" alt="PARANOIA" width="200" height="95">
      <p class="etiqueta">Gestão da loja</p>
      ${modoDemo() ? `
        <p class="nota" style="text-align:center">O app ainda não está ligado ao servidor da loja. Dá para testar tudo com dados de exemplo, que ficam só neste aparelho.</p>
        <button class="botao largo" style="margin-top:18px">Abrir demonstração</button>
        <a class="botao claro largo" style="margin-top:10px" href="#/ajustes">Ligar à loja</a>` : `
        <label class="campo"><span>Senha da loja</span><input class="entrada" type="password" id="senha" autocomplete="current-password" required></label>
        <button class="botao largo" style="margin-top:16px">Entrar</button>`}
      ${erro ? `<p class="erro" role="alert">${esc(erro)}</p>` : ''}
    </form>`;
  $('#form-entrar').addEventListener('submit', async (e) => {
    e.preventDefault();
    const botao = e.submitter;
    botao.disabled = true;
    try {
      await api.entrar($('#senha')?.value || '');
      location.hash = '#/';
      rotear();
    } catch (erro2) {
      telaEntrar(erro2.message);
    }
  });
}

// ---------- início ----------

async function telaInicio() {
  const viva = presa();
  $app.innerHTML = cabecalho('Paranoia', { grande: true, direita: `<a class="icone-botao" href="#/ajustes" aria-label="Ajustes">${ICONE.ajustes}</a>` }) + carregando(3);
  garantirCatalogo().catch(() => {}); // traz a cor de destaque da loja para o app
  const r = await tentar(() => api.resumo());
  if (!r) return;
  if (!viva()) return;
  atualizarSelo(r.aEnviar);
  const maior = Math.max(...r.porDia.map((d) => d.total), 1);
  const diaSemana = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('pt-BR', { weekday: 'narrow', timeZone: 'UTC' }).toUpperCase();
  const hora = new Date().getHours();
  const saudacao = hora < 12 ? 'Bom dia' : hora < 18 ? 'Boa tarde' : 'Boa noite';
  const avisos = [];
  if (!modoDemo()) {
    const c = r.configuracao;
    if (!c.pedidosSalvos) avisos.push('Os pedidos ainda não estão sendo guardados (falta criar o KV no Cloudflare).');
    if (!c.acessos) avisos.push('O contador de acessos ainda não está ligado (falta criar o banco D1).');
    if (!c.mercadoPago) avisos.push('Mercado Pago sem chave: a loja está em modo de teste, sem cobrar.');
  }
  $app.innerHTML = `${cabecalho('Paranoia', { grande: true, direita: `<a class="icone-botao" href="#/ajustes" aria-label="Ajustes">${ICONE.ajustes}</a>` })}
  <div class="tela">
    <p class="etiqueta" style="margin:2px 2px 12px">${saudacao} · ${new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
    ${avisos.map((a) => `<div class="demo-faixa" style="text-transform:none;letter-spacing:0;font-family:var(--larga);font-weight:600">${esc(a)}</div>`).join('')}
    ${cartaoNotificacoesInicio()}
    <div class="kpis">
      <div class="kpi destaque">
        <span class="etiqueta">Vendas hoje</span>
        <div><div class="valor">${somaMoedas(r.hoje.porMoeda)}</div><div class="sub">${r.hoje.pedidos} ${r.hoje.pedidos === 1 ? 'pedido pago' : 'pedidos pagos'}</div></div>
      </div>
      <a class="kpi ${r.aEnviar ? 'chama' : ''}" href="#/pedidos?filtro=pago"><span class="etiqueta">A enviar</span><div><div class="valor">${r.aEnviar}</div><div class="sub">${r.aguardando} aguardando pagamento</div></div></a>
      <a class="kpi" href="#/acessos"><span class="etiqueta">Visitantes hoje</span><div><div class="valor">${r.visitas ? numeroBr(r.visitas.pessoas) : '—'}</div><div class="sub" id="kpi-agora">${r.visitas ? (r.visitas.agora ? `<i class="ponto"></i> ${r.visitas.agora} na loja agora` : `${numeroBr(r.visitas.paginas)} páginas vistas`) : 'contador desligado'}</div></div></a>
      <div class="kpi"><span class="etiqueta">7 dias</span><div><div class="valor">${dinheiroCurto(r.semana.porMoeda.BRL || 0)}</div><div class="sub">${r.semana.pedidos} ${r.semana.pedidos === 1 ? 'pedido' : 'pedidos'}</div></div></div>
      <div class="kpi"><span class="etiqueta">30 dias</span><div><div class="valor">${dinheiroCurto(r.mes.porMoeda.BRL || 0)}</div><div class="sub">${r.mes.pedidos} ${r.mes.pedidos === 1 ? 'pedido' : 'pedidos'}${r.mes.porMoeda.EUR || r.mes.porMoeda.USD ? ' + exterior' : ''}</div></div></div>
    </div>

    <section class="secao cartao">
      <div class="titulo-secao" style="margin:0"><h2>Vendas · 14 dias</h2><span class="etiqueta">em reais</span></div>
      <div class="barras" role="img" aria-label="Vendas por dia nos últimos 14 dias">
        ${r.porDia.map((d, i) => `<span tabindex="0" class="${i === r.porDia.length - 1 ? 'hoje' : ''}" style="height:${Math.max(2, (d.total / maior) * 100)}%;animation-delay:${i * 25}ms" data-rotulo="${d.dia.slice(8)}/${d.dia.slice(5, 7)} · ${dinheiro(d.total)}"></span>`).join('')}
      </div>
      <div class="eixo">${r.porDia.map((d) => `<span>${diaSemana(d.dia)}</span>`).join('')}</div>
      ${r.porDia.every((d) => !d.total) ? '<p class="nota" style="margin:10px 0 0">Nenhuma venda paga nestes 14 dias.</p>' : ''}
    </section>

    <section class="secao">
      <div class="atalhos">
        <a class="atalho" href="#/produtos/novo?categoria=camiseta"><b>+</b>Nova roupa</a>
        <a class="atalho" href="#/produtos/novo?categoria=acessorio"><b>+</b>Novo acessório</a>
      </div>
    </section>

    ${cartaoInstalar()}

    <section class="secao">
      <div class="titulo-secao"><h2>Últimos pedidos</h2><a href="#/pedidos">Ver todos</a></div>
      ${r.ultimos.length ? `<div class="lista">${r.ultimos.map(itemPedido).join('')}</div>` : '<div class="cartao vazio"><strong>Nenhum pedido ainda</strong>Quando alguém comprar, aparece aqui.</div>'}
    </section>

    <section class="secao" id="carrinhos"></section>
    <section class="secao" id="clientes-resumo"></section>
    <section class="secao" id="inscritos-resumo"></section>
  </div>`;
  ligarInstalar();
  ligarNotificacoesInicio();
  // Quem está na loja agora: pergunta a cada 3 s (consulta leve) enquanto o Início estiver aberto e na tela.
  let primeiraOlhada = true;
  vigiarAgora(viva, async (r) => {
    const caixa = $('#kpi-agora');
    if (!caixa) return;
    if (r.online) caixa.innerHTML = `<i class="ponto"></i> ${r.online} na loja agora`;
    else if (caixa.querySelector('.ponto')) caixa.textContent = 'ninguém na loja agora';
    if (primeiraOlhada) { primeiraOlhada = false; return; }
    const novo = await api.resumo().catch(() => null); // alguém entrou: atualiza o total do dia
    const valor = caixa.previousElementSibling;
    if (novo?.visitas && valor && viva()) valor.textContent = numeroBr(novo.visitas.pessoas);
  });
  desenharCarrinhos(viva);
  desenharResumoClientes(viva);
  desenharResumoInscritos(viva);
}

async function desenharResumoInscritos(viva) {
  const r = await api.inscritos().catch(() => null);
  const alvo = $('#inscritos-resumo');
  if (!viva() || !alvo || !r) return;
  const semana = r.inscritos.filter((i) => Date.now() - new Date(i.criadoEm) < 7 * 86400e3).length;
  alvo.innerHTML = `<a class="cartao linha-link" href="#/inscritos"><span><strong>Lista de e-mails</strong><small>${numeroBr(r.inscritos.length)} ${r.inscritos.length === 1 ? 'pessoa' : 'pessoas'} · ${semana} nos últimos 7 dias</small></span><span class="seta"></span></a>`;
}

async function telaInscritos() {
  const viva = presa();
  $app.innerHTML = cabecalho('Lista de e-mails', { voltar: '#/' }) + carregando(4);
  const r = await tentar(() => api.inscritos());
  if (!viva() || !r) return;
  const nomeOferta = { 'primeira-compra': 'cupom 1ª compra', 'proximo-drop': 'próximo drop' };
  $app.innerHTML = `${cabecalho('Lista de e-mails', { voltar: '#/' })}
  <div class="tela">
    <div class="kpis">
      <div class="kpi"><span class="etiqueta">Na lista</span><div class="valor">${numeroBr(r.inscritos.length)}</div></div>
      <div class="kpi"><span class="etiqueta">Usaram o cupom</span><div class="valor">${numeroBr(r.inscritos.filter((i) => i.cupomUsado).length)}</div></div>
    </div>
    ${r.inscritos.length ? `<button class="botao claro largo secao" id="copiar-emails">Copiar todos os e-mails</button>
    <div class="lista secao">${r.inscritos.map((i) => `<div class="item" style="cursor:default"><div class="meio"><div class="linha1"><span class="nome">${esc(i.email)}</span></div>
      <div class="linha2"><span>${haQuanto(new Date(i.criadoEm).getTime())} · ${esc(i.origem === 'barra' ? 'barrinha' : i.origem || 'loja')} · ${i.ofertas.map((o) => esc(nomeOferta[o] || o)).join(', ')}</span>${i.cupomUsado ? '<span class="pilula enviado">usou cupom</span>' : ''}</div></div></div>`).join('')}</div>` : '<div class="cartao vazio secao"><strong>Ninguém na lista ainda</strong>Quem deixar o e-mail no aviso da loja aparece aqui.</div>'}
    <p class="nota" style="margin-top:14px">Cada pessoa marcou que aceita receber e-mails. O texto que ela aceitou fica guardado junto com a data.</p>
  </div>`;
  $('#copiar-emails')?.addEventListener('click', async () => {
    await navigator.clipboard.writeText(r.inscritos.map((i) => i.email).join(', ')).catch(() => {});
    vibrar(); avisar('E-mails copiados.');
  });
}

// ---------- Clientes (lista de contatos) ----------
// Contas da loja (inclusive as trazidas da Nuvemshop), quem comprou sem conta e quem entrou na lista de e-mails.
async function desenharResumoClientes(viva) {
  const r = await api.clientes().catch(() => null);
  const alvo = $('#clientes-resumo');
  if (!viva() || !alvo || !r) return;
  const aceitam = r.clientes.filter((c) => c.marketing).length;
  alvo.innerHTML = `<a class="cartao linha-link" href="#/clientes"><span><strong>Clientes</strong><small>${numeroBr(r.clientes.length)} ${r.clientes.length === 1 ? 'contato' : 'contatos'} · ${numeroBr(aceitam)} aceitam e-mail</small></span><span class="seta"></span></a>`;
}

const ENTRA = { senha: 'entra com senha', google: 'entra com Google', 'ainda não entrou': 'ainda não entrou na loja nova' };

function csvDosClientes(lista) {
  const cel = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const linhas = [['Nome', 'E-mail', 'Telefone', 'Cidade', 'UF', 'Total gasto (R$)', 'Pedidos', 'Último pedido', 'Aceita e-mail', 'Tem conta', 'Veio de']];
  for (const c of lista) linhas.push([c.nome, c.email, c.telefone, c.cidade, c.estado, c.totalGasto.toFixed(2).replace('.', ','), c.pedidos, c.ultimoPedido ? new Date(c.ultimoPedido).toLocaleDateString('pt-BR') : '', c.marketing ? 'sim' : 'não', c.conta ? 'sim' : 'não', c.origem === 'nuvemshop' ? 'Nuvemshop' : 'loja nova']);
  return `﻿${linhas.map((l) => l.map(cel).join(';')).join('\r\n')}`;
}

async function telaClientes() {
  const viva = presa();
  $app.innerHTML = cabecalho('Clientes', { voltar: '#/' }) + carregando(5);
  const r = await tentar(() => api.clientes());
  if (!viva() || !r) return;
  const todos = r.clientes;
  estado.filtroClientes ||= 'todos';
  estado.buscaClientes ||= '';
  const filtros = [['todos', 'Todos', () => true], ['compraram', 'Já compraram', (c) => c.pedidos > 0], ['email', 'Aceitam e-mail', (c) => c.marketing]];
  const passa = (c, id) => filtros.find((f) => f[0] === id)[2](c);
  const visiveis = () => {
    const q = estado.buscaClientes.trim().toLowerCase();
    return todos.filter((c) => passa(c, estado.filtroClientes) && (!q || `${c.nome} ${c.email} ${c.cidade} ${c.telefone}`.toLowerCase().includes(q)));
  };
  const total = todos.reduce((s, c) => s + c.totalGasto, 0);
  $app.innerHTML = `${cabecalho('Clientes', { voltar: '#/' })}
  <div class="tela">
    <div class="kpis">
      <div class="kpi"><span class="etiqueta">Contatos</span><div class="valor">${numeroBr(todos.length)}</div><div class="sub">${numeroBr(todos.filter((c) => c.pedidos > 0).length)} já compraram</div></div>
      <div class="kpi"><span class="etiqueta">Aceitam e-mail</span><div class="valor">${numeroBr(todos.filter((c) => c.marketing).length)}</div><div class="sub">${dinheiroCurto(total)} em vendas</div></div>
    </div>
    <div class="busca secao">${ICONE.busca}<input type="search" id="busca-clientes" placeholder="Buscar nome, e-mail ou cidade" value="${esc(estado.buscaClientes)}" aria-label="Buscar cliente"></div>
    <div class="filtros">${filtros.map(([id, nome]) => `<button class="filtro" data-filtro-cliente="${id}" aria-pressed="${id === estado.filtroClientes}">${nome}<small>${todos.filter((c) => passa(c, id)).length}</small></button>`).join('')}</div>
    <div id="lista-clientes"></div>
    <div class="acoes-clientes secao">
      <button class="botao claro largo" id="copiar-aceitam">Copiar e-mails de quem aceita</button>
      <button class="botao claro largo" id="baixar-clientes">Baixar planilha (CSV)</button>
    </div>
    <p class="nota">Quem veio da Nuvemshop entra na loja nova pelo Google ou tocando em "Criar conta" com o mesmo e-mail. Os pedidos antigos aparecem na conta da pessoa. Só mande e-mail de propaganda para quem aceita.</p>
  </div>`;
  const desenhar = () => {
    const lista = visiveis();
    $('#lista-clientes').innerHTML = lista.length ? `<div class="lista">${lista.map((c) => `<details class="item-contato">
      <summary class="item"><div class="meio">
        <div class="linha1"><span class="nome">${esc(c.nome || c.email)}</span><span class="preco">${c.totalGasto ? dinheiro(c.totalGasto) : ''}</span></div>
        <div class="linha2"><span>${esc([c.cidade && `${c.cidade}${c.estado ? `-${c.estado}` : ''}`, c.pedidos ? `${c.pedidos} ${c.pedidos === 1 ? 'pedido' : 'pedidos'}` : 'sem pedidos'].filter(Boolean).join(' · '))}</span>${c.marketing ? '<span class="pilula enviado">aceita e-mail</span>' : ''}</div>
      </div></summary>
      <div class="contato-corpo">
        <p>${esc(c.email)}${c.telefone ? `<br>${esc(c.telefone)}` : ''}</p>
        <p class="nota">${c.conta ? esc(ENTRA[c.entra] || '') : 'comprou sem criar conta'}${c.origem === 'nuvemshop' ? ' · veio da Nuvemshop' : ''}${c.ultimoPedido ? ` · último pedido ${new Date(c.ultimoPedido).toLocaleDateString('pt-BR')}` : ''}</p>
        <div class="botoes-contato">
          ${c.telefone ? `<a class="botao claro" target="_blank" rel="noopener" href="${zapDoCliente(c.telefone, `Oi ${(c.nome || '').split(' ')[0]}! Aqui é da PARANOIA.`)}">WhatsApp</a>` : ''}
          <a class="botao claro" href="mailto:${esc(c.email)}">E-mail</a>
        </div>
      </div>
    </details>`).join('')}</div>` : '<div class="cartao vazio"><strong>Ninguém aqui</strong>Tente outra busca ou outro filtro.</div>';
  };
  desenhar();
  $('#busca-clientes').addEventListener('input', (e) => { estado.buscaClientes = e.target.value; desenhar(); });
  $$('[data-filtro-cliente]').forEach((b) => b.addEventListener('click', () => {
    estado.filtroClientes = b.dataset.filtroCliente;
    $$('[data-filtro-cliente]').forEach((x) => x.setAttribute('aria-pressed', x === b));
    vibrar();
    desenhar();
  }));
  $('#copiar-aceitam').addEventListener('click', async () => {
    const emails = todos.filter((c) => c.marketing).map((c) => c.email);
    await navigator.clipboard.writeText(emails.join(', ')).catch(() => {});
    vibrar(); avisar(`${emails.length} e-mails copiados.`);
  });
  $('#baixar-clientes').addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([csvDosClientes(visiveis())], { type: 'text/csv;charset=utf-8' }));
    const link = Object.assign(document.createElement('a'), { href: url, download: `clientes-paranoia-${new Date().toISOString().slice(0, 10)}.csv` });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  });
}

// ---------- Layout da loja (capa da página inicial) ----------
// Banners com foto de celular e de computador, título, texto e cores. A loja lê em /api/catalogo (catalogo.layout).
// Sem nada salvo, a loja mostra a capa padrão (foto única em preto e branco).
const MEDIDAS_BANNER = {
  celular: { rotulo: 'Celular', largura: 1080, altura: 1500, deitada: false, maior: 1600, minimo: 800 },
  computador: { rotulo: 'Computador', largura: 1920, altura: 1080, deitada: true, maior: 1920, minimo: 1400 },
};
const PESO_IDEAL_KB = 300;
const CAPA_DO_SITE = { celular: 'img/capa/capa-celular.webp', computador: 'img/capa/capa-computador.webp', link: '', alt: 'Camiseta Negative Mental Attitude' };
// Cores prontas: as de sempre e, depois, as tintas tiradas das estampas da Paranoia (clareadas para ler bem no fundo escuro).
const CORES_PRONTAS = [['#e8c547', 'Amarelo'], ['#ebe5d6', 'Osso'], ['#ffffff', 'Branco'], ['#111111', 'Preto'], ['#c0392b', 'Vermelho'], ['#c9eb3f', 'Verde-lima'], ['#f57fb9', 'Rosa'],
  ['#f0609a', 'Rosa (Negative Mental Attitude)'], ['#b27ae8', 'Roxo (Unholy Doomed)'], ['#5cc8ea', 'Ciano (V O I D)'],
  ['#f08a3c', 'Laranja (Thirsty and Miserable)'], ['#f25a6e', 'Vermelho (Bad Vibeeees)'], ['#d7a31f', 'Ouro (Blinding Faith)']];
const kb = (bytes) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
// Banners também aceitam GIF e vídeo: esses vão como estão (o canvas perderia a animação). O servidor guarda até 25 MB.
const ACEITA_BANNER = 'image/*,video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm';
const MAX_MIDIA_MB = 25;
const ehVideo = (src) => /^data:video\//.test(src || '') || /\.(mp4|webm)([?#]|$)/i.test(src || '');
const tipoDoArquivo = (a) => a.type || ({ gif: 'image/gif', mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm' })[(a.name.split('.').pop() || '').toLowerCase()] || '';
function medirVideo(src) {
  return new Promise((ok) => {
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'metadata';
    const fim = (r) => { v.removeAttribute('src'); v.load(); ok(r); };
    v.onloadedmetadata = () => fim({ largura: v.videoWidth, altura: v.videoHeight, duracao: v.duration });
    v.onerror = () => fim(null);
    setTimeout(() => fim(null), 15000);
    v.src = src;
  });
}
// GIF e vídeo: confere tamanho e formato, sem mexer no arquivo.
async function prepararMidia(arquivo, tipo) {
  const m = MEDIDAS_BANNER[tipo];
  const formato = tipoDoArquivo(arquivo);
  if (arquivo.size > MAX_MIDIA_MB * 1024 * 1024) throw new Error(`Esse arquivo tem ${kb(arquivo.size)}. O máximo é ${MAX_MIDIA_MB} MB: encurte o vídeo ou exporte em 1080p.`);
  let dim = null;
  const endereco = URL.createObjectURL(arquivo);
  try {
    if (formato.startsWith('video/')) {
      dim = await medirVideo(endereco);
      if (!dim || !dim.largura) throw new Error('Não consegui abrir esse vídeo. Use MP4 (H.264). No iPhone: Ajustes > Câmera > Formatos > "Mais compatível".');
    } else {
      const img = await abrirImagem(arquivo);
      dim = { largura: img?.naturalWidth || img?.width || 0, altura: img?.naturalHeight || img?.height || 0 };
      img?.close?.();
    }
  } finally { URL.revokeObjectURL(endereco); }
  const avisos = [];
  if (dim.largura && dim.largura < m.minimo * 0.6) avisos.push(`Tem só ${dim.largura} px de largura: pode ficar borrado. O ideal é ${m.largura} px.`);
  if (dim.largura && (dim.largura > dim.altura) !== m.deitada) avisos.push(m.deitada ? 'Está em pé: no computador a capa é deitada, então vai cortar em cima e embaixo.' : 'Está deitado: no celular a capa é em pé, então vai cortar dos lados.');
  if (arquivo.size > 6 * 1024 * 1024) avisos.push('Arquivo pesado: no 4G demora a aparecer. Um vídeo curto (até 10 s) fica mais leve.');
  if (dim.duracao > 30) avisos.push('Vídeo longo: a loja toca em repetição, até 15 s costuma bastar.');
  const blob = arquivo.type === formato ? arquivo : new Blob([arquivo], { type: formato });
  return { blob, largura: dim.largura, altura: dim.altura, peso: arquivo.size, avisos };
}

// Deixa a foto no tamanho certo e leve: WebP quando o aparelho sabe gerar (Android, computador), senão JPG.
async function prepararBanner(arquivo, tipo) {
  const m = MEDIDAS_BANNER[tipo];
  const imagem = await abrirImagem(arquivo);
  const largura = imagem?.naturalWidth || imagem?.width;
  const altura = imagem?.naturalHeight || imagem?.height;
  if (!imagem || !largura) throw new Error('Não consegui abrir essa foto. No iPhone, vá em Ajustes > Câmera > Formatos e escolha "Mais compatível", ou tente outra foto.');
  const escala = Math.min(1, m.maior / Math.max(largura, altura));
  const tela = document.createElement('canvas');
  tela.width = Math.round(largura * escala);
  tela.height = Math.round(altura * escala);
  tela.getContext('2d').drawImage(imagem, 0, 0, tela.width, tela.height);
  imagem.close?.();
  const gerar = (formato, q) => new Promise((ok) => tela.toBlob(ok, formato, q));
  let formato = 'image/webp';
  let blob = await gerar(formato, 0.82);
  if (!blob || blob.type !== 'image/webp') { formato = 'image/jpeg'; blob = await gerar(formato, 0.84); }
  for (const q of [0.74, 0.66, 0.58]) {
    if (blob.size <= PESO_IDEAL_KB * 1024) break;
    blob = await gerar(formato, q);
  }
  const avisos = [];
  if (largura < m.minimo) avisos.push(`A foto tem só ${largura} px de largura: pode ficar borrada. O ideal é ${m.largura} px.`);
  if ((tela.width > tela.height) !== m.deitada) avisos.push(m.deitada ? 'Essa foto está em pé: no computador a capa é deitada, então vai cortar bastante em cima e embaixo.' : 'Essa foto está deitada: no celular a capa é em pé, então vai cortar bastante dos lados.');
  return { blob, largura: tela.width, altura: tela.height, peso: blob.size, avisos };
}

function layoutParaEditar(catalogo) {
  const l = catalogo.layout || {};
  return {
    banners: (l.banners?.length ? l.banners : [CAPA_DO_SITE]).map((b) => ({ ...b })),
    titulo: l.titulo || 'Bad Vibes',
    texto: l.texto || `${catalogo.regras?.slogan || 'Bad days, todos os dias'}. Estampas autorais, feitas em Minas.`,
    corTitulo: l.corTitulo && l.corTitulo !== '#e8c547' ? l.corTitulo : '',
    corTexto: l.corTexto || '#ebe5d6',
    pretoEBranco: l.pretoEBranco !== false,
    segundos: l.segundos || 6,
    padrao: !catalogo.layout,
  };
}

// Editor de layout no jeito da Nuvemshop: tela cheia, prévia da loja de verdade e um menu
// (Cores da sua marca, Cabeçalho, Página inicial > Ordem das seções > configurações de cada seção).
// No celular o menu fica numa gaveta embaixo da prévia; no computador, na lateral esquerda.
// Os ids das seções são os mesmos do site (js/loja.js SECOES_PADRAO) e do servidor (SECOES_HOME).
const SECOES_HOME = [
  { id: 'capa', nome: 'Carrossel de banners', resumo: 'Fotos grandes do topo, com título e frase' },
  { id: 'embreve', nome: 'Em breve (contagem regressiva)', resumo: 'Aviso de lançamento com contador', campos: { titulo: 'Novo drop', texto: 'Estampa nova chegando. Fique de olho.', data: '2026-12-26T00:00', depois: 'Chegou' } },
  { id: 'letreiro', nome: 'Letreiro', resumo: 'Faixa que corre com os nomes das estampas' },
  { id: 'ofertas', nome: 'Informações de frete e descontos', resumo: 'Frete grátis e desconto por quantidade' },
  { id: 'roupas', nome: 'Produtos: roupas', resumo: 'Vitrine das roupas, por estilo', campos: { titulo: 'Roupas' } },
  { id: 'acessorios', nome: 'Produtos: acessórios', resumo: 'Vitrine dos acessórios', campos: { titulo: 'Acessórios' } },
  { id: 'modelos', nome: 'Básica ou oversized', resumo: 'Diferença entre os modelos e a qualidade', campos: { titulo: 'Básica ou oversized' } },
  { id: 'drop', nome: 'Próximo drop', resumo: 'Chamada para a lista no WhatsApp', campos: { titulo: 'Próximo drop', texto: 'Estampa nova sai em tiragem curta e esgota rápido. Entre na lista e receba o aviso no WhatsApp antes de abrir para todo mundo.', botao: 'Me avise no WhatsApp' } },
  { id: 'instagram', nome: 'Instagram', resumo: 'Últimos posts do @sua.paranoia', campos: { titulo: 'No Instagram' } },
];
const LIMITES_SECAO = { titulo: 60, texto: 300, botao: 40, depois: 40 };
const ROTULOS_SECAO = { titulo: 'Título', texto: 'Texto', botao: 'Texto do botão', data: 'Data e hora do lançamento (Brasília)', depois: 'O que aparece quando a contagem acaba' };
const CORES_FUNDO = [['#222222', 'Cinza-escuro (atual)'], ['#111111', 'Preto'], ['#1b1d1a', 'Grafite'], ['#2a2522', 'Marrom-escuro'],
  ['#231c2b', 'Roxo-escuro (Unholy Doomed)'], ['#1b2119', 'Verde-escuro (Bad to my World)'], ['#2a1a20', 'Vinho (Negative Mental Attitude)'], ['#172129', 'Azul-noite (V O I D)']];
const ICONE_OLHO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const ICONE_OLHO_FECHADO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6C3.7 8.4 2 12 2 12s3.6 7 10 7a9.8 9.8 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
const ICONE_ARRASTAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="6" r="1.4"/><circle cx="15" cy="6" r="1.4"/><circle cx="9" cy="12" r="1.4"/><circle cx="15" cy="12" r="1.4"/><circle cx="9" cy="18" r="1.4"/><circle cx="15" cy="18" r="1.4"/></svg>';
const ICONE_CELULAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18.5h2"/></svg>';
const ICONE_COMPUTADOR = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="4" width="19" height="12" rx="1.5"/><path d="M8 20h8M12 16v4"/></svg>';

// Fontes que dá para escolher (os arquivos estão em ../fonts e ../css/fontes.css; a mesma lista no site e no servidor).
const FONTES_APP = {
  titulo: [
    { id: 'manufacturing', nome: 'Manufacturing Consent (atual)', familia: "'Manufacturing Consent', serif" },
    { id: 'unifraktur', nome: 'UnifrakturCook', familia: "'UnifrakturCook', serif" },
    { id: 'metalmania', nome: 'Metal Mania', familia: "'Metal Mania', serif" },
  ],
  texto: [
    { id: 'atual', nome: 'Archivo e Courier (atual)', familia: "'Archivo', system-ui, sans-serif" },
    { id: 'montserrat', nome: 'Montserrat', familia: "'Montserrat', sans-serif" },
    { id: 'poppins', nome: 'Poppins', familia: "'Poppins', sans-serif" },
    { id: 'lufga', nome: 'Lufga', familia: "'Lufga', 'Poppins', sans-serif" },
  ],
};

// Estampas das roupas BR (sem Europe e sem acessórios), uma vez cada, para ligar/desligar no letreiro.
function estampasBR() {
  const nomes = (estado.catalogo?.produtos || [])
    .filter((p) => !p.oculto && p.colecao !== 'europa' && p.categoria !== 'acessorio')
    .map((p) => { const [a, b] = (p.nome_completo || p.nome).split(/\s+[•-]\s+/); return (b || a).trim(); });
  return [...new Set(nomes)].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}
const FRASE_EXEMPLO = '✶ Drop novo dia 26 ✶';
function estampasDoLetreiro(s) {
  const fora = new Set(s.desligadas || []);
  const lista = estampasBR();
  if (!s.extras?.length) s.extras = [FRASE_EXEMPLO]; // frase pronta para editar; só vai ao ar com a chave ligada
  return `<label class="chave"><span class="rotulo">Mostrar frases extras<small>Ligue quando a frase estiver pronta.</small></span><input type="checkbox" id="letreiro-extras-ativas" ${s.extrasAtivas ? 'checked' : ''}></label>
    <label class="campo"><span>Frases extras</span><textarea class="entrada" id="letreiro-extras" rows="3" maxlength="6000" placeholder="Uma por linha. Ex.: Drop novo dia 26">${esc(s.extras.join('\n'))}</textarea></label>
    <p class="nota">Cada linha vira um item do letreiro. O botão ✶ põe a estrela onde está o cursor.</p>
    <label class="campo"><span>Velocidade: <b id="letreiro-vel-valor">${s.velocidade || 4}</b> de 10</span><input type="range" id="letreiro-velocidade" min="1" max="10" step="1" value="${s.velocidade || 4}"></label>
    <p class="nota">1 é bem devagar, 10 é rápido.</p>
    <label class="chave"><span class="rotulo">Mostrar nomes das estampas<small>Desligado, o letreiro mostra só as frases extras.</small></span><input type="checkbox" id="letreiro-nomes" ${s.semNomes ? '' : 'checked'}></label>
    <div ${s.semNomes ? 'hidden' : ''} id="letreiro-estampas"><h3 class="ed-subtitulo">Estampas no letreiro</h3>
    <p class="nota">Só as estampas da loja Brasil. Desligue a que sair de linha ou acabar.</p>
    ${lista.map((n) => `<label class="chave"><span class="rotulo">${esc(n)}</span><input type="checkbox" data-estampa="${esc(n)}" ${fora.has(n) ? '' : 'checked'}></label>`).join('')}</div>`;
}

function secoesParaEditar(layout) {
  const salvas = Array.isArray(layout?.secoes) ? layout.secoes.filter((s) => SECOES_HOME.some((x) => x.id === s?.id)) : [];
  const ids = salvas.map((s) => s.id);
  const lista = [...salvas];
  for (const x of SECOES_HOME) {
    if (ids.includes(x.id)) continue;
    if (x.id === 'embreve') lista.splice(Math.max(0, lista.findIndex((s) => s.id === 'capa') + 1), 0, { id: x.id, ativo: false, data: x.campos.data });
    else lista.push({ id: x.id, ativo: true });
  }
  return lista.map((s) => ({ ...s, ativo: s.ativo !== false }));
}

async function telaLayout() {
  const viva = presa();
  $abas.hidden = true; // o editor ocupa a tela toda, como na Nuvemshop
  $app.className = 'app app-editor';
  $app.innerHTML = carregando(4);
  const catalogo = await tentar(() => garantirCatalogo());
  if (!viva() || !catalogo) return;
  const l = layoutParaEditar(catalogo);
  l.secoes = secoesParaEditar(catalogo.layout);
  l.cores = { destaque: catalogo.layout?.cores?.destaque || '', fundo: catalogo.layout?.cores?.fundo || '' };
  l.anuncio = { ativo: catalogo.layout?.anuncio?.ativo !== false, texto: catalogo.layout?.anuncio?.texto || '', link: catalogo.layout?.anuncio?.link || '' };
  let celularDiferente = l.banners.some((b) => b.celular && b.computador && b.celular !== b.computador);
  const info = {}; // tamanho e peso de cada foto: "0:celular" -> { largura, altura, peso, avisos }
  let ver = 'celular';
  let tela = 'menu'; // menu | cores | tipografia | cabecalho | secao:<id>
  let aba = 'secoes'; // abas do menu, como na Nuvemshop: Seções da página | Identidade da marca
  l.fontes = { titulo: catalogo.layout?.fontes?.titulo || 'manufacturing', texto: catalogo.layout?.fontes?.texto || 'atual' };
  let gavetaAberta = true;
  let mudou = false;
  perguntaAoSair = () => mudou;
  const opcoesDeLink = [['', 'Sem link'], ['#/avise-drop', 'Me avise no WhatsApp (próximo drop)'], ['#/c/camiseta', 'Camisetas'], ['#/c/moletom', 'Moletons'], ['#/c/acessorio', 'Acessórios'],
    ...catalogo.produtos.filter((p) => !p.oculto).map((p) => [`#/p/${p.id}`, `Peça: ${p.nome}`])];
  const seletorLink = (valor, atributo) => `<select class="entrada" ${atributo}>${opcoesDeLink.map(([v, n]) => `<option value="${esc(v)}" ${v === (valor || '') ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
  const capaPadrao = (b) => b.celular === CAPA_DO_SITE.celular && b.computador === CAPA_DO_SITE.computador;
  // O que vai para o servidor (e para a prévia). Só a capa padrão = banners vazios: a loja usa a foto P&B de sempre.
  const dados = () => {
    const banners = l.banners
      .filter((b) => (b.celular || b.computador) && b.celular !== 'enviando' && b.computador !== 'enviando')
      .map((b) => (celularDiferente ? b : { ...b, celular: b.computador || b.celular }));
    const { padrao, ...resto } = l; // "padrao" só diz se a loja usava a capa padrão; no servidor ele apagaria o layout
    return { ...resto, banners: banners.length === 1 && capaPadrao(banners[0]) && !banners[0].titulo && !banners[0].texto ? [] : banners };
  };

  // ---------- prévia ao vivo: a própria loja dentro de um quadro ----------
  const LARGURA = { celular: 390, computador: 1280 };
  const enderecoPrevia = new URL('../?previa=1#/', location.href).href;
  let previaPronta = false;
  let relogio = null;
  const secaoDaTela = () => (tela.startsWith('secao:') ? tela.slice(6) : tela === 'cabecalho' ? 'capa' : '');
  const mandarPrevia = (imediato) => {
    clearTimeout(relogio);
    const enviar = () => {
      const quadro = $('#previa-quadro');
      if (!quadro || !previaPronta) return;
      quadro.contentWindow.postMessage({ tipo: 'layout-previa', layout: dados(), secao: secaoDaTela() }, location.origin);
    };
    if (imediato) enviar(); else relogio = setTimeout(enviar, 250);
  };
  const ouvirPrevia = (ev) => {
    if (!viva()) { window.removeEventListener('message', ouvirPrevia); return; }
    if (ev.origin !== location.origin || ev.data?.tipo !== 'previa-pronta') return;
    previaPronta = true;
    $('.ed-previa')?.classList.add('pronta');
    mandarPrevia(true);
  };
  window.addEventListener('message', ouvirPrevia);
  const ajustarEscala = () => {
    if (!viva()) { window.removeEventListener('resize', ajustarEscala); return; }
    const caixa = $('.ed-moldura');
    const quadro = $('#previa-quadro');
    if (!caixa || !quadro) return;
    const largura = LARGURA[ver];
    const escala = Math.min(1, caixa.clientWidth / largura);
    quadro.style.width = `${largura}px`;
    quadro.style.height = `${Math.ceil(caixa.clientHeight / escala)}px`;
    quadro.style.transform = `scale(${escala})`;
  };
  window.addEventListener('resize', ajustarEscala);

  // ---------- fotos dos banners ----------
  const medir = async (i, tipo) => {
    const src = l.banners[i]?.[tipo];
    const chave = `${i}:${tipo}`;
    if (!src || info[chave]) return;
    info[chave] = { carregando: true };
    try {
      const r = await fetch(foto(src));
      const blob = await r.blob();
      if (ehVideo(src)) {
        const d = await medirVideo(foto(src));
        info[chave] = { largura: d?.largura || 0, altura: d?.altura || 0, peso: blob.size, avisos: [] };
        if (viva() && tela === 'secao:capa') desenharBanners();
        return;
      }
      const img = await abrirImagem(blob);
      info[chave] = { largura: img?.naturalWidth || img?.width || 0, altura: img?.naturalHeight || img?.height || 0, peso: blob.size, avisos: [] };
      img?.close?.();
    } catch { info[chave] = { erro: true }; }
    if (viva() && tela === 'secao:capa') desenharBanners();
  };
  const etiquetaFoto = (i, tipo) => {
    const d = info[`${i}:${tipo}`];
    if (!d || d.carregando) return '<small class="medida">medindo…</small>';
    if (d.erro) return '';
    const pesada = d.peso > PESO_IDEAL_KB * 1024;
    return `<small class="medida${pesada ? ' alerta' : ''}">${d.largura} × ${d.altura} px · ${kb(d.peso)}</small>${(d.avisos || []).map((a) => `<small class="medida alerta">${esc(a)}</small>`).join('')}`;
  };
  // Título e frase da capa podem seguir a cor de destaque (valor vazio): é o padrão, para tudo mudar junto.
  const seletorCor = (campo, valor, cores = CORES_PRONTAS) => `<div class="cores-prontas" role="group">
    ${campo === 'corTitulo' || campo === 'corTexto' ? `<button type="button" class="cor-pronta cor-destaque" data-cor-campo="${campo}" data-cor="" style="--c:${l.cores.destaque || '#e8c547'}" aria-label="Igual à cor de destaque" title="Igual à cor de destaque" aria-pressed="${!valor}"><span>D</span></button>` : ''}
    ${cores.map(([c, nome]) => `<button type="button" class="cor-pronta" data-cor-campo="${campo}" data-cor="${c}" style="--c:${c}" aria-label="${nome}" title="${nome}" aria-pressed="${valor === c}"></button>`).join('')}
    <label class="cor-livre" aria-label="Outra cor"><input type="color" data-cor-livre="${campo}" value="${valor || l.cores.destaque || cores[0][0]}"><span>Outra</span></label>
  </div>`;
  const fotoBanner = (b, i, tipo) => `<div class="banner-foto ${tipo}">
    <span class="rotulo-foto">${tipo === 'computador' && !celularDiferente ? 'Imagem' : `Imagem para ${MEDIDAS_BANNER[tipo].rotulo.toLowerCase()}`}</span>
    <button type="button" class="moldura" data-foto="${i}:${tipo}" aria-label="Trocar imagem para ${MEDIDAS_BANNER[tipo].rotulo.toLowerCase()}">
      ${b[tipo] === 'enviando' ? '<span class="enviando">Enviando…</span>' : b[tipo] ? (ehVideo(b[tipo]) ? `<video src="${esc(foto(b[tipo]))}" muted autoplay loop playsinline></video>` : `<img src="${esc(foto(b[tipo]))}" alt="">`) : '<span>+ Imagem, GIF ou vídeo</span>'}
    </button>
    ${b[tipo] && b[tipo] !== 'enviando' ? etiquetaFoto(i, tipo) : `<small class="medida">Ideal: ${MEDIDAS_BANNER[tipo].largura} × ${MEDIDAS_BANNER[tipo].altura} px</small>`}
  </div>`;

  function desenharBanners() {
    const alvo = $('#banners');
    if (!alvo) return;
    alvo.innerHTML = l.banners.map((b, i) => `<div class="cartao banner" data-banner="${i}">
      <div class="banner-topo"><strong>Banner ${i + 1}</strong>
        <div class="banner-ordem">
          <button type="button" class="icone-botao" data-subir="${i}" aria-label="Subir banner ${i + 1}" ${i ? '' : 'disabled'}>↑</button>
          <button type="button" class="icone-botao" data-descer="${i}" aria-label="Descer banner ${i + 1}" ${i < l.banners.length - 1 ? '' : 'disabled'}>↓</button>
          <button type="button" class="icone-botao perigo" data-tirar-banner="${i}" aria-label="Apagar banner ${i + 1}">${ICONE.lixo}</button>
        </div>
      </div>
      <div class="banner-fotos${celularDiferente ? '' : ' uma'}">
        ${fotoBanner(b, i, 'computador')}
        ${celularDiferente ? fotoBanner(b, i, 'celular') : ''}
      </div>
      <label class="campo"><span>Imagem no computador</span><select class="entrada" data-ajuste="${i}">
        <option value="preencher" ${b.ajuste !== 'inteira' ? 'selected' : ''}>Preencher toda a largura (amplia e corta)</option>
        <option value="inteira" ${b.ajuste === 'inteira' ? 'selected' : ''}>Mostrar inteira, sem aumentar</option>
      </select></label>
      <p class="nota" style="margin-top:4px">Se a imagem já tem 2560 px de largura, Preencher fica nítido. Mostrar inteira põe a mesma foto desfocada nas laterais dos monitores largos.</p>
      <label class="campo"><span>Título sobre este banner</span><input class="entrada" data-btitulo="${i}" maxlength="40" placeholder="${esc(l.titulo || 'Bad Vibes')}" value="${esc(b.titulo || '')}"></label>
      <label class="campo"><span>Frase sobre este banner</span><textarea class="entrada" data-btexto="${i}" maxlength="180" rows="2" placeholder="${esc(l.texto || 'Frase geral')}">${esc(b.texto || '')}</textarea></label>
      <p class="nota" style="margin-top:4px">Em branco, vale o texto geral (o que aparece em cinza).</p>
      <label class="chave"><span class="rotulo">Preto e branco<small>Desligado, a imagem aparece colorida.</small></span><input type="checkbox" data-pb="${i}" ${(b.pb ?? l.pretoEBranco) ? 'checked' : ''}></label>
      <label class="campo"><span>Link</span>${seletorLink(b.link, `data-link="${i}"`)}</label>
    </div>`).join('') + (l.banners.length < 6 ? '<button type="button" class="botao claro largo" id="add-banner">+ Agregar imagem</button>' : '<p class="nota">Máximo de 6 banners.</p>');
    l.banners.forEach((b, i) => ['celular', 'computador'].forEach((t) => { if (b[t] && b[t] !== 'enviando') medir(i, t); }));
  }

  // ---------- telas do menu ----------
  const linhaMenu = (alvo, nome, resumo) => `<button type="button" class="ed-item" data-ir="${alvo}"><span><strong>${nome}</strong><small>${resumo}</small></span><span class="seta"></span></button>`;
  const telas = {
    menu: () => ({
      titulo: 'Editar layout',
      corpo: `<div class="ed-abas" role="tablist">
          <button type="button" role="tab" data-aba-ed="secoes" aria-selected="${aba === 'secoes'}">Seções</button>
          <button type="button" role="tab" data-aba-ed="marca" aria-selected="${aba === 'marca'}">Identidade da marca</button>
        </div>
        ${aba === 'secoes' ? `<p class="ed-pagina">Página: <b>Início</b></p>
          ${linhaMenu('cabecalho', 'Cabeçalho', 'Faixa de aviso no topo')}
          <ol class="lista-secoes" id="lista-secoes">${l.secoes.map((s, i) => {
            const def = SECOES_HOME.find((x) => x.id === s.id);
            return `<li class="secao-item${s.ativo ? '' : ' desligada'}" data-i="${i}">
              <span class="arrastar" data-arrastar="${i}" aria-hidden="true">${ICONE_ARRASTAR}</span>
              <button type="button" class="secao-abrir" data-ir="secao:${s.id}"><strong>${esc(def.nome)}</strong><small>${s.ativo ? esc(def.resumo) : 'Escondida'}</small></button>
              <button type="button" class="icone-botao olho" data-olho="${s.id}" aria-pressed="${s.ativo}" aria-label="${s.ativo ? 'Esconder' : 'Mostrar'} ${esc(def.nome)}">${s.ativo ? ICONE_OLHO : ICONE_OLHO_FECHADO}</button>
            </li>`;
          }).join('')}</ol>
          <p class="ed-dica">Arraste pelo <span class="ed-ic">${ICONE_ARRASTAR}</span> para mudar a ordem. O olho mostra ou esconde a seção.</p>`
        : `<div class="ed-lista">
          ${linhaMenu('cores', 'Cores', 'Cor de destaque e fundo da loja')}
          ${linhaMenu('tipografia', 'Tipografia', `Títulos: ${esc(FONTES_APP.titulo.find((f) => f.id === l.fontes.titulo)?.nome || '')} · Texto: ${esc(FONTES_APP.texto.find((f) => f.id === l.fontes.texto)?.nome || '')}`)}
        </div>`}
        ${l.padrao ? '' : '<button type="button" class="ed-link-perigo" id="layout-padrao">Voltar ao layout padrão</button>'}`,
    }),
    tipografia: () => ({
      titulo: 'Tipografia',
      volta: 'menu',
      corpo: ['titulo', 'texto'].map((tipo) => `<h3 class="ed-subtitulo">${tipo === 'titulo' ? 'Fonte dos títulos' : 'Fonte do texto'}</h3>
        <div class="fontes-opcoes" role="radiogroup">${FONTES_APP[tipo].map((f) => `<button type="button" role="radio" class="fonte-opcao" data-fonte="${tipo}:${f.id}" aria-checked="${l.fontes[tipo] === f.id}" ${f.bloqueada ? 'disabled' : ''}>
          <span class="fonte-amostra" style="font-family:${f.familia}${tipo === 'texto' ? ';font-size:15px' : ''}">${tipo === 'titulo' ? 'Bad Vibes' : 'Camiseta oversized, malha 240 g. Ação, ç e acentos.'}</span>
          <small>${esc(f.nome)}${f.nota ? ` · ${esc(f.nota)}` : ''}</small>
        </button>`).join('')}</div>`).join(''),
    }),
    cores: () => ({
      titulo: 'Cores da sua marca',
      volta: 'menu',
      corpo: `<div class="campo"><span>Cor de destaque</span><small class="nota">Botões, preços e detalhes da loja.</small>${seletorCor('destaque', l.cores.destaque || '#e8c547')}</div>
        <div class="campo"><span>Cor de fundo</span>${seletorCor('fundo', l.cores.fundo || '#222222', CORES_FUNDO)}</div>`,
    }),
    cabecalho: () => ({
      titulo: 'Cabeçalho',
      volta: 'menu',
      corpo: `<label class="chave"><span class="rotulo">Mostrar faixa de aviso<small>Faixa fina acima do logo, em todas as páginas.</small></span><input type="checkbox" id="anuncio-ativo" ${l.anuncio.ativo ? 'checked' : ''}></label>
        <label class="campo"><span>Mensagem</span><input class="entrada" id="anuncio-texto" maxlength="120" placeholder="Frete grátis acima de R$ 290 · 11% off levando 3 camisetas" value="${esc(l.anuncio.texto)}"></label>
        <p class="nota">Em branco, fica a mensagem de hoje (a que aparece em cinza).</p>
        <label class="campo"><span>Link</span>${seletorLink(l.anuncio.link, 'id="anuncio-link"')}</label>`,
    }),
    capa: () => ({
      titulo: 'Carrossel de banners',
      volta: 'menu',
      corpo: `<div class="cartao medidas">
          <strong>Tamanho das imagens</strong>
          <p><b>Computador:</b> ${MEDIDAS_BANNER.computador.largura} × ${MEDIDAS_BANNER.computador.altura} px, deitada</p>
          <p><b>Celular:</b> ${MEDIDAS_BANNER.celular.largura} × ${MEDIDAS_BANNER.celular.altura} px, em pé</p>
          <p><b>Peso:</b> até ${PESO_IDEAL_KB} KB cada. O app já diminui e deixa leve sozinho.</p>
          <p><b>GIF e vídeo MP4:</b> também valem, até ${MAX_MIDIA_MB} MB (vão sem cortes, tocando sem som e em repetição). Ideal: até 10 s e até 5 MB.</p>
        </div>
        <label class="chave"><span class="rotulo">Usar outras imagens para celulares<small>Uma imagem em pé só para o celular. Recomendado.</small></span><input type="checkbox" id="celular-diferente" ${celularDiferente ? 'checked' : ''}></label>
        <div id="banners"></div>
        <label class="campo"><span>Trocar de banner a cada</span><select class="entrada" id="segundos">${[4, 6, 8, 10, 15].map((n) => `<option value="${n}" ${n === l.segundos ? 'selected' : ''}>${n} segundos</option>`).join('')}</select></label>
        <label class="chave"><span class="rotulo">Imagens em preto e branco<small>Os produtos continuam coloridos.</small></span><input type="checkbox" id="pb" ${l.pretoEBranco ? 'checked' : ''}></label>
        <h3 class="ed-subtitulo">Texto geral sobre os banners</h3>
        <p class="nota">Vale para os banners sem texto próprio.</p>
        <label class="campo"><span>Título</span><input class="entrada" id="titulo" maxlength="40" value="${esc(l.titulo)}"></label>
        <label class="campo"><span>Frase</span><textarea class="entrada" id="texto" maxlength="180" rows="3">${esc(l.texto)}</textarea></label>
        <div class="campo"><span>Cor do título</span>${seletorCor('corTitulo', l.corTitulo)}</div>
        <div class="campo"><span>Cor da frase</span>${seletorCor('corTexto', l.corTexto)}</div>`,
    }),
    secao: (id) => {
      const s = l.secoes.find((x) => x.id === id);
      const def = SECOES_HOME.find((x) => x.id === id);
      const campos = Object.keys(def.campos || {});
      return {
        titulo: def.nome,
        volta: 'menu',
        corpo: `<label class="chave"><span class="rotulo">Mostrar na página inicial<small>${esc(def.resumo)}</small></span><input type="checkbox" data-ativo="${id}" ${s.ativo ? 'checked' : ''}></label>
          ${campos.length ? campos.map((c) => `<label class="campo"><span>${ROTULOS_SECAO[c]}</span>${c === 'data'
            ? `<input class="entrada" type="datetime-local" data-campo="data" value="${esc(s.data || def.campos.data)}">`
            : c === 'texto'
            ? `<textarea class="entrada" data-campo="${c}" maxlength="${LIMITES_SECAO[c]}" rows="4" placeholder="${esc(def.campos[c])}">${esc(s[c] || '')}</textarea>`
            : `<input class="entrada" data-campo="${c}" maxlength="${LIMITES_SECAO[c]}" placeholder="${esc(def.campos[c])}" value="${esc(s[c] || '')}">`}</label>`).join('')
            + '<p class="nota">Em branco, fica o texto padrão (o que aparece em cinza).</p>'
            + (id === 'embreve' ? '<p class="nota">1 dia depois que a contagem acaba, a seção some sozinha do site. Para uma contagem nova, é só mudar a data.</p>' : '')
            : id === 'letreiro' ? estampasDoLetreiro(s)
            : '<p class="nota">Esta seção não tem texto para editar: o conteúdo vem dos produtos e das regras da loja.</p>'}`,
      };
    },
  };

  function desenharPainel() {
    const id = tela.startsWith('secao:') ? tela.slice(6) : '';
    const t = id === 'capa' ? telas.capa() : id ? telas.secao(id) : telas[tela]();
    $('#ed-painel-corpo').innerHTML = `<div class="ed-cab-painel">
        ${t.volta ? `<button type="button" class="ed-voltar" data-ir="${t.volta}" aria-label="Voltar">‹</button>` : ''}
        <h2>${esc(t.titulo)}</h2>
      </div>
      <div class="ed-conteudo">${t.corpo}</div>`;
    $('#ed-painel-corpo').scrollTop = 0;
    if (id === 'capa') { desenharBanners(); ligarCapa(); }
    if (tela === 'cabecalho') ligarCabecalho();
    if (tela === 'menu' && aba === 'secoes') ligarArrastar();
    if (tela === 'tipografia') ligarFontes();
    ligarCores();
    botoesSimbolo();
  }

  // Botão ✶ ao lado dos campos de texto: põe a estrela do letreiro onde está o cursor.
  function botoesSimbolo() {
    $$('#ed-painel-corpo input.entrada:not([type]), #ed-painel-corpo input.entrada[type="text"], #ed-painel-corpo textarea.entrada').forEach((campo) => {
      if (campo.dataset.corLivre !== undefined || campo.nextElementSibling?.classList.contains('simbolo')) return;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'simbolo';
      b.textContent = '✶';
      b.setAttribute('aria-label', 'Inserir ✶');
      b.addEventListener('mousedown', (e) => e.preventDefault()); // não tira o foco do campo
      b.addEventListener('click', (e) => {
        e.preventDefault(); // o botão fica dentro de um label
        const ini = campo.selectionStart ?? campo.value.length;
        const fim = campo.selectionEnd ?? ini;
        campo.setRangeText('✶', ini, fim, 'end');
        campo.focus();
        campo.dispatchEvent(new Event('input', { bubbles: true }));
        vibrar();
      });
      campo.after(b);
    });
  }

  function ligarCores() {
    const escolherCor = (campo, cor) => {
      if (campo === 'destaque' || campo === 'fundo') l.cores[campo] = cor; else l[campo] = cor;
      $$(`[data-cor-campo="${campo}"]`).forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.cor === cor)));
      const livre = $(`[data-cor-livre="${campo}"]`);
      if (livre) livre.value = cor;
      vibrar();
      marcar();
    };
    $$('[data-cor-campo]').forEach((b) => b.addEventListener('click', () => escolherCor(b.dataset.corCampo, b.dataset.cor)));
    $$('[data-cor-livre]').forEach((inp) => inp.addEventListener('input', () => escolherCor(inp.dataset.corLivre, inp.value)));
  }

  function ligarFontes() {
    $$('[data-fonte]').forEach((b) => b.addEventListener('click', () => {
      const [tipo, id] = b.dataset.fonte.split(':');
      l.fontes[tipo] = id;
      $$(`[data-fonte^="${tipo}:"]`).forEach((x) => x.setAttribute('aria-checked', String(x === b)));
      vibrar();
      marcar();
    }));
  }

  function ligarCabecalho() {
    $('#anuncio-ativo').addEventListener('change', (e) => { l.anuncio.ativo = e.target.checked; marcar(); });
    $('#anuncio-texto').addEventListener('input', (e) => { l.anuncio.texto = e.target.value; if (e.target.value && !l.anuncio.ativo) { l.anuncio.ativo = true; $('#anuncio-ativo').checked = true; } marcar(); });
    $('#anuncio-link').addEventListener('change', (e) => { l.anuncio.link = e.target.value; marcar(); });
  }

  function ligarCapa() {
    $('#titulo').addEventListener('input', (e) => { l.titulo = e.target.value; marcar(); });
    $('#texto').addEventListener('input', (e) => { l.texto = e.target.value; marcar(); });
    $('#segundos').addEventListener('change', (e) => { l.segundos = Number(e.target.value); marcar(); });
    $('#pb').addEventListener('change', (e) => { l.pretoEBranco = e.target.checked; l.banners.forEach((b) => { b.pb = e.target.checked; }); desenharBanners(); marcar(); }); // a chave geral vale para todos
    $('#celular-diferente').addEventListener('change', (e) => { celularDiferente = e.target.checked; desenharBanners(); marcar(); });
    $('#banners').addEventListener('input', (e) => {
      const t = e.target.closest('[data-btitulo]');
      if (t) { l.banners[Number(t.dataset.btitulo)].titulo = t.value; marcar(); }
      const x = e.target.closest('[data-btexto]');
      if (x) { l.banners[Number(x.dataset.btexto)].texto = x.value; marcar(); }
    });
    $('#banners').addEventListener('change', (e) => {
      const sel = e.target.closest('[data-link]');
      if (sel) { l.banners[Number(sel.dataset.link)].link = sel.value; marcar(); }
      const aj = e.target.closest('[data-ajuste]');
      if (aj) { l.banners[Number(aj.dataset.ajuste)].ajuste = aj.value; marcar(); }
      const pb = e.target.closest('[data-pb]');
      if (pb) { l.banners[Number(pb.dataset.pb)].pb = pb.checked; if (l.banners.length === 1) { l.pretoEBranco = pb.checked; $('#pb').checked = pb.checked; } vibrar(); marcar(); }
    });
    $('#banners').addEventListener('click', clicarBanners);
  }

  async function clicarBanners(e) {
    const alvo = e.target.closest('button');
    if (!alvo) return;
    const reindexar = () => { for (const k of Object.keys(info)) delete info[k]; };
    if (alvo.id === 'add-banner') {
      l.banners.push({ celular: '', computador: '', link: '', alt: '' });
      desenharBanners(); marcar();
      return;
    }
    if (alvo.dataset.subir || alvo.dataset.descer) {
      const i = Number(alvo.dataset.subir ?? alvo.dataset.descer);
      const j = alvo.dataset.subir ? i - 1 : i + 1;
      [l.banners[i], l.banners[j]] = [l.banners[j], l.banners[i]];
      reindexar(); vibrar(); desenharBanners(); marcar();
      return;
    }
    if (alvo.dataset.tirarBanner) {
      const i = Number(alvo.dataset.tirarBanner);
      if (!(await perguntar({ titulo: `Apagar o banner ${i + 1}?`, texto: 'Ele sai da loja quando você publicar.', sim: 'Apagar', perigo: true }))) return;
      l.banners.splice(i, 1);
      reindexar(); desenharBanners(); marcar();
      return;
    }
    if (alvo.dataset.foto) {
      const [i, tipo] = alvo.dataset.foto.split(':');
      const [arquivo] = await escolherFotos(false, ACEITA_BANNER);
      if (!arquivo || !viva()) return;
      const formato = tipoDoArquivo(arquivo);
      if (!/^(image|video)\//.test(formato)) { avisar('Escolha uma foto, um GIF ou um vídeo MP4.', true); return; }
      const antes = l.banners[i][tipo];
      l.banners[i][tipo] = 'enviando';
      desenharBanners();
      try {
        const pronta = formato === 'image/gif' || formato.startsWith('video/') ? await prepararMidia(arquivo, tipo) : await prepararBanner(arquivo, tipo);
        const url = await api.enviarImagem(pronta.blob);
        l.banners[i][tipo] = url;
        info[`${i}:${tipo}`] = pronta;
        if (!celularDiferente) l.banners[i].celular = url; // sem imagem própria para celular, vale a mesma
        else if (!l.banners[i][tipo === 'celular' ? 'computador' : 'celular']) {
          avisar(`Falta a imagem para ${tipo === 'celular' ? 'computador' : 'celular'}. Sem ela, a loja usa esta mesma.`);
        }
      } catch (erro) {
        l.banners[i][tipo] = antes;
        avisar(erro.message, true);
      }
      if (viva()) { desenharBanners(); marcar(); }
    }
  }

  // Arrastar pela alça (funciona com dedo e mouse): a seção troca de lugar ao passar da metade da vizinha.
  function ligarArrastar() {
    const lista = $('#lista-secoes');
    lista.addEventListener('pointerdown', (e) => {
      const alca = e.target.closest('[data-arrastar]');
      if (!alca) return;
      e.preventDefault();
      const item = alca.closest('li');
      let inicio = e.clientY;
      let trocou = false;
      item.classList.add('arrastando');
      alca.setPointerCapture(e.pointerId);
      const mover = (ev) => {
        let dy = ev.clientY - inicio;
        const prox = item.nextElementSibling;
        const ant = item.previousElementSibling;
        if (prox && dy > prox.offsetHeight / 2) { prox.after(item); inicio += prox.offsetHeight + 8; dy = ev.clientY - inicio; trocou = true; vibrar(); }
        else if (ant && dy < -ant.offsetHeight / 2) { ant.before(item); inicio -= ant.offsetHeight + 8; dy = ev.clientY - inicio; trocou = true; vibrar(); }
        item.style.transform = `translateY(${dy}px)`;
      };
      const soltar = () => {
        alca.removeEventListener('pointermove', mover);
        alca.removeEventListener('pointerup', soltar);
        alca.removeEventListener('pointercancel', soltar);
        item.classList.remove('arrastando');
        item.style.transform = '';
        if (!trocou) return;
        const ordem = $$('li', lista).map((li) => l.secoes[Number(li.dataset.i)]);
        l.secoes = ordem;
        desenharPainel();
        marcar();
      };
      alca.addEventListener('pointermove', mover);
      alca.addEventListener('pointerup', soltar);
      alca.addEventListener('pointercancel', soltar);
    });
  }

  function marcar() {
    mudou = true;
    $('#publicar')?.classList.add('mudou');
    mandarPrevia();
  }

  $app.innerHTML = `<div class="editor-layout${gavetaAberta ? ' gaveta-aberta' : ''}">
    <header class="ed-topo">
      <a class="ed-sair" href="#/" aria-label="Sair do editor">✕</a>
      <div class="ed-aparelhos" role="group" aria-label="Ver como">
        <button type="button" class="icone-botao" data-ver="celular" aria-pressed="true" aria-label="Ver no celular">${ICONE_CELULAR}</button>
        <button type="button" class="icone-botao" data-ver="computador" aria-pressed="false" aria-label="Ver no computador">${ICONE_COMPUTADOR}</button>
      </div>
      <button type="button" class="botao pequeno" id="publicar">Publicar</button>
    </header>
    <div class="ed-corpo">
      <aside class="ed-painel" aria-label="Opções do layout">
        <button type="button" class="ed-puxador" id="ed-puxador" aria-label="Abrir ou fechar o menu"><i></i></button>
        <div class="ed-painel-corpo" id="ed-painel-corpo"></div>
      </aside>
      <main class="ed-previa">
        <div class="ed-moldura ${ver}"><iframe id="previa-quadro" title="Prévia da loja" src="${esc(enderecoPrevia)}"></iframe></div>
        <span class="previa-carregando">Abrindo a prévia da loja…</span>
      </main>
    </div>
  </div>`;
  desenharPainel();
  requestAnimationFrame(ajustarEscala);

  $$('[data-ver]').forEach((b) => b.addEventListener('click', () => {
    ver = b.dataset.ver;
    $$('[data-ver]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    $('.ed-moldura').className = `ed-moldura ${ver}`;
    ajustarEscala();
  }));
  $('#ed-puxador').addEventListener('click', () => {
    gavetaAberta = !gavetaAberta;
    $('.editor-layout').classList.toggle('gaveta-aberta', gavetaAberta);
    setTimeout(ajustarEscala, 260);
  });

  const painel = $('#ed-painel-corpo');
  painel.addEventListener('click', async (e) => {
    const abaEd = e.target.closest('[data-aba-ed]');
    if (abaEd) { aba = abaEd.dataset.abaEd; desenharPainel(); return; }
    const ir = e.target.closest('[data-ir]');
    const olho = e.target.closest('[data-olho]');
    if (ir) {
      tela = ir.dataset.ir;
      desenharPainel();
      mandarPrevia(true);
      if (!gavetaAberta) $('#ed-puxador').click();
      return;
    }
    if (olho) {
      const s = l.secoes.find((x) => x.id === olho.dataset.olho);
      s.ativo = !s.ativo;
      vibrar();
      desenharPainel();
      marcar();
      return;
    }
    if (e.target.closest('#layout-padrao')) {
      if (!(await perguntar({ titulo: 'Voltar ao layout padrão?', texto: 'A loja volta à capa em preto e branco, com as cores, as seções e os textos de sempre.', sim: 'Voltar ao padrão' }))) return;
      if (!(await tentar(() => api.salvarLayout({ padrao: true }), e.target)) && !modoDemo()) return;
      delete estado.catalogo.layout;
      mudou = false;
      avisar('A loja voltou ao layout padrão.');
      telaLayout();
    }
  });
  painel.addEventListener('change', (e) => {
    if (e.target.id === 'letreiro-extras-ativas') {
      l.secoes.find((x) => x.id === 'letreiro').extrasAtivas = e.target.checked;
      vibrar();
      marcar();
      return;
    }
    if (e.target.id === 'letreiro-nomes') {
      const sec = l.secoes.find((x) => x.id === 'letreiro');
      sec.semNomes = !e.target.checked;
      $('#letreiro-estampas').hidden = sec.semNomes;
      vibrar();
      marcar();
      return;
    }
    const estampa = e.target.closest('[data-estampa]');
    if (estampa) {
      const sec = l.secoes.find((x) => x.id === 'letreiro');
      const fora = new Set(sec.desligadas || []);
      if (estampa.checked) fora.delete(estampa.dataset.estampa); else fora.add(estampa.dataset.estampa);
      sec.desligadas = [...fora];
      vibrar();
      marcar();
      return;
    }
    const chave = e.target.closest('[data-ativo]');
    if (!chave) return;
    l.secoes.find((x) => x.id === chave.dataset.ativo).ativo = chave.checked;
    vibrar();
    marcar();
  });
  painel.addEventListener('input', (e) => {
    if (e.target.id === 'letreiro-velocidade') {
      l.secoes.find((x) => x.id === 'letreiro').velocidade = Number(e.target.value);
      $('#letreiro-vel-valor').textContent = e.target.value;
      marcar();
      return;
    }
    if (e.target.id === 'letreiro-extras') {
      l.secoes.find((x) => x.id === 'letreiro').extras = e.target.value.split('\n').map((x) => x.trim()).filter(Boolean);
      marcar();
      return;
    }
    const campo = e.target.closest('[data-campo]');
    if (!campo || !tela.startsWith('secao:')) return;
    l.secoes.find((x) => x.id === tela.slice(6))[campo.dataset.campo] = campo.value;
    marcar();
  });

  $('#publicar').addEventListener('click', async (e) => {
    if (l.banners.some((b) => b.celular === 'enviando' || b.computador === 'enviando')) { avisar('Espere a imagem terminar de enviar.', true); return; }
    if (!l.titulo.trim() && !l.banners.every((b) => (b.titulo || '').trim())) { avisar('Escreva o título do banner.', true); return; }
    if (!l.secoes.some((s) => s.ativo)) { avisar('Deixe pelo menos uma seção aparecendo.', true); return; }
    const salvo = await tentar(() => api.salvarLayout(dados()), e.currentTarget);
    if (!salvo) return;
    estado.catalogo.layout = salvo;
    aplicarCorDoApp(salvo?.cores?.destaque);
    l.padrao = false;
    mudou = false;
    $('#publicar').classList.remove('mudou');
    vibrar();
    avisar('Publicado! A loja já mudou (pode levar até 1 minuto).');
  });
}

// ---------- Compartilhar peça (Instagram, WhatsApp) ----------
// Link curto /p/<id>: no WhatsApp e no direct aparece com foto, nome e preço, e abre a peça na loja.
const SITE_DA_LOJA = 'https://suaparanoia.com.br';
const linkDaPeca = (p) => `${SITE_DA_LOJA}/p/${encodeURIComponent(p.id)}`;

function menorPreco(p) {
  const precos = (p.variantes || []).map((v) => Number(v.preco)).filter((n) => n > 0);
  return precos.length ? Math.min(...precos) : Number(p.preco) || 0;
}

// Imagem 1080 × 1920 para os Stories: foto da peça, nome, preço e o endereço da loja.
async function imagemParaStories(p) {
  await document.fonts?.ready;
  const tela = document.createElement('canvas');
  tela.width = 1080; tela.height = 1920;
  const g = tela.getContext('2d');
  g.fillStyle = '#222222'; g.fillRect(0, 0, 1080, 1920);
  const src = p.imagens?.[0] || p.miniatura;
  if (src) {
    const blob = await (await fetch(foto(src))).blob();
    const img = await abrirImagem(blob);
    if (img) {
      const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
      const caixa = { x: 60, y: 200, w: 960, h: 1200 };
      const esc2 = Math.max(caixa.w / w, caixa.h / h);
      const dw = w * esc2, dh = h * esc2;
      g.save(); g.beginPath(); g.rect(caixa.x, caixa.y, caixa.w, caixa.h); g.clip();
      g.drawImage(img, caixa.x + (caixa.w - dw) / 2, caixa.y + (caixa.h - dh) / 2, dw, dh);
      g.restore();
      img.close?.();
    }
  }
  const logo = await abrirImagem(await (await fetch(foto('img/logo.png'))).blob()).catch(() => null);
  if (logo) { const lw = 360, lh = lw * ((logo.naturalHeight || logo.height) / (logo.naturalWidth || logo.width)); g.drawImage(logo, (1080 - lw) / 2, 50, lw, Math.min(lh, 130)); }
  g.fillStyle = '#ebe5d6';
  g.textAlign = 'center';
  let tamanho = 76;
  g.font = `800 ${tamanho}px Archivo, "Helvetica Neue", Arial, sans-serif`;
  while (g.measureText(p.nome.toUpperCase()).width > 960 && tamanho > 40) { tamanho -= 4; g.font = `800 ${tamanho}px Archivo, "Helvetica Neue", Arial, sans-serif`; }
  g.fillText(p.nome.toUpperCase(), 540, 1530);
  const preco = menorPreco(p);
  if (preco) { g.fillStyle = corDoApp(); g.font = '700 64px "Courier Prime", "Courier New", monospace'; g.fillText(dinheiro(preco), 540, 1640); }
  g.fillStyle = '#ebe5d6'; g.font = '700 40px "Courier Prime", "Courier New", monospace';
  g.fillText('suaparanoia.com.br', 540, 1820);
  return new Promise((ok) => tela.toBlob(ok, 'image/png'));
}

async function compartilharPeca(p) {
  const link = linkDaPeca(p);
  const fundo = document.createElement('div');
  fundo.className = 'dialogo-fundo';
  fundo.innerHTML = `<div class="dialogo compartilhar" role="dialog" aria-modal="true" aria-labelledby="comp-titulo">
    <h2 id="comp-titulo">Compartilhar ${esc(p.nome)}</h2>
    <div class="link-peca"><input class="entrada" readonly value="${esc(link)}" aria-label="Link da peça"><button type="button" class="botao pequeno" data-copiar>Copiar</button></div>
    <div class="botoes-compartilhar">
      ${navigator.share ? '<button type="button" class="botao claro largo" data-enviar>Enviar link (WhatsApp, direct…)</button>' : ''}
      <button type="button" class="botao claro largo" data-stories disabled>Preparando imagem…</button>
    </div>
    <div class="previa-stories" hidden><img alt="Imagem para os Stories"><small>No iPhone, também dá para tocar e segurar a imagem e escolher "Salvar na Fotos".</small></div>
    <p class="nota">No Instagram: poste a imagem nos Stories, toque no adesivo <b>Link</b> e cole o link copiado. Na bio ou no direct, é só colar o link.</p>
    <div class="botoes"><button type="button" class="botao claro pequeno" data-fechar>Fechar</button></div>
  </div>`;
  document.body.append(fundo);
  let urlImagem = '';
  const fechar = () => { fundo.classList.add('saindo'); setTimeout(() => { fundo.parentNode?.removeChild(fundo); if (urlImagem) URL.revokeObjectURL(urlImagem); }, 160); };
  fundo.addEventListener('click', (e) => { if (e.target === fundo || e.target.closest('[data-fechar]')) fechar(); });
  // Copiar tem que acontecer no próprio toque (o iPhone recusa depois de esperar alguma coisa).
  const copiarLink = () => {
    let ok = false;
    try {
      const campo = fundo.querySelector('.link-peca input');
      campo.focus(); campo.select(); campo.setSelectionRange(0, link.length);
      ok = document.execCommand?.('copy');
    } catch { /* segue para a outra forma */ }
    navigator.clipboard?.writeText(link).then(() => {}, () => {});
    return ok;
  };
  fundo.querySelector('[data-copiar]').addEventListener('click', () => { copiarLink(); vibrar(); avisar('Link copiado. É só colar no Instagram.'); });
  fundo.querySelector('[data-enviar]')?.addEventListener('click', () => {
    navigator.share({ title: `${p.nome} | PARANOIA`, url: link }).catch((erro) => { if (erro?.name !== 'AbortError') avisar('Não consegui abrir o compartilhar. Use o botão Copiar.', true); });
  });
  // A imagem é montada assim que a janela abre: no toque, ela já está pronta e o iPhone deixa compartilhar.
  const botaoStories = fundo.querySelector('[data-stories]');
  let arquivo = null;
  try {
    const blob = await imagemParaStories(p);
    if (!blob) throw new Error('sem imagem');
    arquivo = new File([blob], `${p.id}-stories.png`, { type: 'image/png' });
    urlImagem = URL.createObjectURL(blob);
    const previa = fundo.querySelector('.previa-stories');
    previa.querySelector('img').src = urlImagem;
    previa.hidden = false;
    botaoStories.disabled = false;
    botaoStories.textContent = navigator.canShare?.({ files: [arquivo] }) ? 'Mandar imagem para os Stories' : 'Baixar imagem para os Stories';
  } catch {
    botaoStories.textContent = 'Não consegui montar a imagem';
    return;
  }
  botaoStories.addEventListener('click', () => {
    copiarLink(); // o link vai junto na área de transferência, para colar no adesivo Link
    if (navigator.canShare?.({ files: [arquivo] })) {
      navigator.share({ files: [arquivo] })
        .then(() => avisar('Link copiado: no Stories, use o adesivo Link e cole.'))
        .catch((erro) => { if (erro?.name !== 'AbortError') avisar('O celular não deixou compartilhar. Toque e segure a imagem e escolha "Salvar na Fotos".', true); });
    } else {
      const baixar = Object.assign(document.createElement('a'), { href: urlImagem, download: arquivo.name });
      document.body.append(baixar); baixar.click(); baixar.parentNode.removeChild(baixar);
      avisar('Imagem baixada e link copiado.');
    }
  });
}

// ---------- Cupons de desconto ----------
// Criados aqui, conferidos pelo servidor no checkout. Valem só em reais e não somam com o desconto por quantidade.
function formularioCupom(cupom) {
  const novo = !cupom;
  const todas = CATEGORIAS_CUPOM.map(([id]) => id);
  const c = { tipoDesconto: 'percentual', precoPeca: '', categorias: todas, ...(cupom || { codigo: '', percentual: 10, ativo: true, umaVezPorEmail: true, validoAte: '', descricao: '' }) };
  if (!Array.isArray(c.categorias)) c.categorias = todas; // cupom antigo: vale em todas
  const especial = c.tipo === 'inscritos';
  const porPeca = !especial && c.tipoDesconto === 'preco_peca';
  const reais = (v) => (Number(v) > 0 ? Number(v).toFixed(2).replace('.', ',') : '');
  return new Promise((responder) => {
    const fundo = document.createElement('div');
    fundo.className = 'dialogo-fundo';
    fundo.innerHTML = `<form class="dialogo" role="dialog" aria-modal="true" aria-labelledby="cupom-titulo">
      <h2 id="cupom-titulo">${novo ? 'Novo cupom' : `Cupom ${esc(c.codigo)}`}</h2>
      ${especial ? '<p class="nota">Este é o cupom da lista de e-mails: só vale para quem se inscreveu no popup da loja, uma vez por e-mail.</p>' : ''}
      <label class="campo"><span>Código</span><input class="entrada" name="codigo" value="${esc(c.codigo)}" placeholder="EX: BLACK15" autocapitalize="characters" autocomplete="off" maxlength="30" ${especial ? 'readonly' : 'required'}></label>
      ${especial ? '' : `<div class="campo"><span>Tipo de desconto</span><div class="tipo-cupom" role="group">
        <button type="button" class="filtro" data-tipo="percentual" aria-pressed="${!porPeca}">Porcentagem</button>
        <button type="button" class="filtro" data-tipo="preco_peca" aria-pressed="${porPeca}">Cada peça sai a</button>
      </div></div>`}
      <label class="campo" data-so="percentual" ${porPeca ? 'hidden' : ''}><span>Desconto</span><div class="prefixo sufixo"><input class="entrada" name="percentual" inputmode="decimal" value="${String(c.percentual || 10).replace('.', ',')}"><i>%</i></div></label>
      <label class="campo" data-so="preco_peca" ${porPeca ? '' : 'hidden'}><span>Cada peça sai a</span><div class="prefixo"><i>R$</i><input class="entrada" name="precoPeca" inputmode="decimal" value="${reais(c.precoPeca)}" placeholder="79,90"></div><small class="nota">Peça que já custa menos que isso não muda.</small></label>
      <div class="campo"><span>Vale em</span><small class="nota">Ligue os tipos de peça aceitos neste cupom. A Europe Collection nunca entra.</small></div>
      ${CATEGORIAS_CUPOM.map(([id, nome]) => `<label class="chave"><span class="rotulo">${esc(nome)}</span><input type="checkbox" name="cat-${id}" ${c.categorias.includes(id) ? 'checked' : ''}></label>`).join('')}
      <label class="campo"><span>Vale até (opcional)</span><input class="entrada" type="date" name="validoAte" value="${esc(c.validoAte || '')}"></label>
      <label class="campo"><span>Anotação (só você vê)</span><input class="entrada" name="descricao" value="${esc(c.descricao || '')}" placeholder="Ex: parceria com fulano" maxlength="120"></label>
      ${especial ? '' : `<label class="chave" style="margin-top:12px"><span class="rotulo">Uma vez por e-mail<small>Cada cliente usa este cupom uma vez só.</small></span><input type="checkbox" name="umaVezPorEmail" ${c.umaVezPorEmail ? 'checked' : ''}></label>`}
      <label class="chave"><span class="rotulo">Ligado<small>Desligado, o checkout recusa o cupom.</small></span><input type="checkbox" name="ativo" ${c.ativo !== false ? 'checked' : ''}></label>
      <div class="botoes"><button type="button" class="botao claro pequeno" data-nao>Voltar</button><button class="botao pequeno">${novo ? 'Criar cupom' : 'Salvar'}</button></div>
      ${!novo && !especial ? '<button type="button" class="botao perigo largo" data-apagar style="margin-top:12px">Apagar cupom</button>' : ''}
    </form>`;
    document.body.append(fundo);
    const form = fundo.querySelector('form');
    const fechar = (valor) => { fundo.classList.add('saindo'); setTimeout(() => fundo.parentNode?.removeChild(fundo), 160); responder(valor); };
    form.elements.codigo.addEventListener('input', (e) => { const p = e.target.selectionStart; e.target.value = e.target.value.toUpperCase().replace(/\s+/g, ''); e.target.setSelectionRange(p, p); });
    let tipo = porPeca ? 'preco_peca' : 'percentual';
    fundo.querySelectorAll('[data-tipo]').forEach((b) => b.addEventListener('click', () => {
      tipo = b.dataset.tipo;
      vibrar();
      fundo.querySelectorAll('[data-tipo]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      fundo.querySelectorAll('[data-so]').forEach((x) => { x.hidden = x.dataset.so !== tipo; });
      form.elements[tipo === 'preco_peca' ? 'precoPeca' : 'percentual'].focus();
    }));
    const numero = (v) => Number(String(v).trim().replace(/\./g, (m, i, t) => (t.includes(',') ? '' : m)).replace(',', '.'));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      fechar({
        codigo: form.elements.codigo.value.trim().toUpperCase(),
        tipoDesconto: tipo,
        percentual: numero(form.elements.percentual.value),
        precoPeca: numero(form.elements.precoPeca.value),
        categorias: CATEGORIAS_CUPOM.map(([id]) => id).filter((id) => form.elements[`cat-${id}`].checked),
        validoAte: form.elements.validoAte.value,
        descricao: form.elements.descricao.value.trim(),
        umaVezPorEmail: especial ? true : form.elements.umaVezPorEmail.checked,
        ativo: form.elements.ativo.checked,
      });
    });
    fundo.querySelector('[data-nao]').addEventListener('click', () => fechar(null));
    fundo.querySelector('[data-apagar]')?.addEventListener('click', () => fechar('apagar'));
    fundo.addEventListener('click', (e) => { if (e.target === fundo) fechar(null); });
    if (novo) form.elements.codigo.focus();
  });
}

async function telaCupons() {
  const viva = presa();
  $app.innerHTML = cabecalho('Cupons', { voltar: '#/' }) + carregando(4);
  const r = await tentar(() => api.cupons());
  if (!viva() || !r) return;
  let cupons = r.cupons;
  const hoje = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
  const valeEm = (c) => (!Array.isArray(c.categorias) || c.categorias.length === CATEGORIAS_CUPOM.length ? 'todas as peças' : CATEGORIAS_CUPOM.filter(([id]) => c.categorias.includes(id)).map(([, n]) => n.toLowerCase()).join(', '));
  const situacao = (c) => (!c.ativo ? ['desligado', ''] : c.validoAte && c.validoAte < hoje ? ['vencido', ''] : ['ligado', 'enviado']);
  const desenhar = () => {
    $('#lista-cupons').innerHTML = cupons.length ? `<div class="lista">${cupons.map((c) => {
      const [nome, classe] = situacao(c);
      return `<button type="button" class="item item-cupom" data-cupom="${esc(c.codigo)}">
        <span class="cupom-pct${c.tipoDesconto === 'preco_peca' ? ' por-peca' : ''}">${c.tipoDesconto === 'preco_peca' ? `<small>R$</small>${Number(c.precoPeca).toFixed(2).replace('.', ',')}` : `${String(c.percentual).replace('.', ',')}%`}</span>
        <div class="meio">
          <div class="linha1"><span class="nome cupom-codigo">${esc(c.codigo)}</span><span class="pilula ${classe}">${nome}</span></div>
          <div class="linha2"><span>${[valeEm(c), c.tipo === 'inscritos' ? 'lista de e-mails' : c.umaVezPorEmail ? '1 vez por e-mail' : 'uso livre', c.validoAte ? `até ${c.validoAte.split('-').reverse().join('/')}` : '', `${c.usos || 0} ${c.usos === 1 ? 'uso' : 'usos'}`].filter(Boolean).join(' · ')}</span></div>
        </div>
      </button>`;
    }).join('')}</div>` : '<div class="cartao vazio"><strong>Nenhum cupom</strong>Crie o primeiro no botão acima.</div>';
  };
  $app.innerHTML = `${cabecalho('Cupons', { voltar: '#/' })}
  <div class="tela">
    <button class="botao largo" id="novo-cupom">+ Novo cupom</button>
    <div id="lista-cupons" class="secao"></div>
    <p class="nota" style="margin-top:14px">O cliente digita o código no checkout. Cada cupom pode ser em porcentagem ou “cada peça sai a R$ X”, e vale só nos tipos de peça que você ligar nele. Vale só em compras no Brasil (R$) e não soma com o desconto por quantidade: vale o maior dos dois. O uso conta quando o pedido é pago.</p>
  </div>`;
  desenhar();
  const editar = async (cupom) => {
    const dados = await formularioCupom(cupom);
    if (!dados || !viva()) return;
    if (dados === 'apagar') {
      if (!(await perguntar({ titulo: `Apagar ${cupom.codigo}?`, texto: 'O checkout passa a recusar este código.', sim: 'Apagar', perigo: true }))) return;
      const feito = await tentar(() => api.apagarCupom(cupom.codigo));
      if (feito) { cupons = feito.cupons; avisar('Cupom apagado.'); }
    } else {
      const volta = () => editar({ ...(cupom || { usos: 0, tipo: 'livre', ativo: true }), ...dados });
      if (dados.tipoDesconto === 'percentual' && !(dados.percentual >= 1 && dados.percentual <= 90)) { avisar('O desconto precisa ser de 1% a 90%.', true); return volta(); }
      if (dados.tipoDesconto === 'preco_peca' && !(dados.precoPeca >= 1)) { avisar('Digite quanto cada peça vai sair (em R$).', true); return volta(); }
      if (!dados.categorias.length) { avisar('Ligue pelo menos um tipo de peça.', true); return volta(); }
      const feito = await tentar(() => api.salvarCupom(cupom?.codigo || dados.codigo, dados));
      if (!feito) return;
      cupons = feito.cupons;
      vibrar();
      avisar(cupom ? 'Cupom salvo.' : `Cupom ${feito.cupom.codigo} criado. Já vale no checkout.`);
    }
    if (viva()) desenhar();
  };
  $('#novo-cupom').addEventListener('click', () => editar(null));
  $('#lista-cupons').addEventListener('click', (e) => {
    const b = e.target.closest('[data-cupom]');
    if (b) editar(cupons.find((c) => c.codigo === b.dataset.cupom));
  });
}

// Carrinhos parados: quem marcou "pode me lembrar" no checkout e não comprou.
async function desenharCarrinhos(viva) {
  const r = await api.carrinhos().catch(() => null);
  const alvo = $('#carrinhos');
  if (!viva() || !alvo || !r) return;
  const agora = Date.now();
  alvo.innerHTML = `<div class="titulo-secao"><h2>Carrinhos parados</h2><span class="etiqueta">${r.carrinhos.length}</span></div>
    ${r.carrinhos.length ? `<div class="lista">${r.carrinhos.slice(0, 15).map((c) => `<a class="item" href="mailto:${esc(c.email)}?subject=${encodeURIComponent('Suas peças na PARANOIA')}">
      <div class="meio"><div class="linha1"><span class="nome">${esc(c.nome || c.email)}</span><span class="preco">${dinheiro(c.total, c.moeda)}</span></div>
      <div class="linha2"><span>${c.itens.map((i) => `${i.qtd}× ${esc(i.nome.split(' (')[0])}`).join(', ')} · ${haQuanto(c.atualizadoEm, agora)}</span>
      <span class="pilula ${c.lembradoEm ? (c.lembrete === 'enviado' ? 'enviado' : 'aguardando') : ''}">${c.lembradoEm ? (c.lembrete === 'enviado' ? 'lembrete enviado' : 'lembrete não foi') : 'lembrete em breve'}</span></div></div></a>`).join('')}</div>
      <p class="nota" style="margin-top:10px">O lembrete sai sozinho 3 horas depois que a pessoa para no checkout, uma vez só. Quem compra sai da lista.</p>`
    : '<div class="cartao vazio"><strong>Nenhum carrinho parado</strong>Aparece aqui quem deixou o e-mail no checkout, pediu lembrete e não terminou a compra.</div>'}`;
}

function atualizarSelo(n) {
  const selo = document.getElementById('selo-pedidos');
  selo.hidden = !n;
  selo.textContent = n;
  navigator.setAppBadge?.(n || 0).catch?.(() => {});
}

// ---------- instalar no celular ----------

const instalado = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const ehIphone = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

function cartaoInstalar() {
  if (instalado() || localStorage.getItem('painel-sem-instalar')) return '';
  const passos = ehIphone()
    ? 'No Safari, toque em <b>Compartilhar</b> (quadrado com seta) e depois em <b>Adicionar à Tela de Início</b>.'
    : estado.instalar ? 'Toque no botão abaixo. O app aparece junto dos outros, com o ícone da PARANOIA.' : 'No Chrome, abra o menu ⋮ e toque em <b>Instalar app</b> ou <b>Adicionar à tela inicial</b>.';
  return `<section class="secao cartao" id="cartao-instalar">
    <div class="titulo-secao" style="margin:0 0 6px"><h2>Instale no celular</h2><button class="filtro" style="padding:10px 12px" id="dispensar">Agora não</button></div>
    <p class="nota" style="margin:0">${passos}</p>
    ${!ehIphone() && estado.instalar ? '<button class="botao largo" style="margin-top:12px" id="instalar">Instalar app</button>' : ''}
  </section>`;
}

function ligarInstalar() {
  $('#dispensar')?.addEventListener('click', () => { localStorage.setItem('painel-sem-instalar', '1'); $('#cartao-instalar').remove(); });
  $('#instalar')?.addEventListener('click', async () => {
    estado.instalar.prompt();
    await estado.instalar.userChoice;
    estado.instalar = null;
    $('#cartao-instalar')?.remove();
  });
}

// ---------- notificações no celular ----------

const pushSuportado = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const nomeDoAparelho = () => (/iphone/i.test(navigator.userAgent) ? 'iPhone' : /ipad/i.test(navigator.userAgent) ? 'iPad' : /android/i.test(navigator.userAgent) ? 'Android' : 'Computador');
const chaveEmBytes = (t) => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (t.length % 4)) % 4)), (c) => c.charCodeAt(0));

function porQueNaoDa() {
  if (modoDemo()) return 'Na demonstração não há notificações. Ligue o app à loja em Ajustes > Servidor da loja.';
  if (ehIphone() && !instalado()) return 'No iPhone, as notificações só funcionam com o app na Tela de Início. No Safari, toque em Compartilhar e depois em “Adicionar à Tela de Início”. Abra o app pelo ícone novo e volte aqui.';
  if (!pushSuportado()) return ehIphone() ? 'Este iPhone precisa do iOS 16.4 ou mais novo para receber notificações. Atualize em Ajustes > Geral > Atualização de Software.' : 'Este navegador não recebe notificações. No Android, use o Chrome.';
  if (Notification.permission === 'denied') return ehIphone() ? 'As notificações foram bloqueadas. Para liberar: Ajustes do iPhone > Notificações > PARANOIA > Permitir Notificações.' : 'As notificações foram bloqueadas. Para liberar: toque no cadeado ao lado do endereço > Permissões > Notificações.';
  return '';
}

async function inscricaoAtual() {
  if (!pushSuportado()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}

// Pede permissão logo no toque (o iPhone exige) e registra este aparelho no servidor da loja.
async function ativarNotificacoes() {
  const motivo = porQueNaoDa();
  if (motivo) throw new Error(motivo);
  const permissao = await Notification.requestPermission();
  if (permissao !== 'granted') throw new Error(porQueNaoDa() || 'Você não permitiu as notificações. Toque de novo e escolha “Permitir”.');
  const info = await api.notificacoes();
  const reg = await navigator.serviceWorker.ready;
  let inscricao = await reg.pushManager.getSubscription();
  const chave = chaveEmBytes(info.chavePublica);
  const outraChave = inscricao?.options?.applicationServerKey && new Uint8Array(inscricao.options.applicationServerKey).join() !== chave.join();
  if (inscricao && outraChave) { await inscricao.unsubscribe(); inscricao = null; }
  if (!inscricao) inscricao = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chave });
  await api.ativarNotificacoes(inscricao.toJSON(), nomeDoAparelho());
  localStorage.setItem('painel-notificacoes', '1');
  return inscricao;
}

function cartaoNotificacoesInicio() {
  // No iPhone fora da Tela de Início não dá: o cartão "Instale no celular" aparece no lugar.
  if (porQueNaoDa() || Notification.permission !== 'default' || localStorage.getItem('painel-sem-notificacoes')) return '';
  return `<section class="secao cartao" id="cartao-notificacoes">
    <div class="titulo-secao" style="margin:0 0 6px"><h2>Aviso de venda no celular</h2><button class="filtro" style="padding:10px 12px" id="dispensar-notif">Agora não</button></div>
    <p class="nota" style="margin:0">Receba uma notificação na hora em que alguém comprar. Dá para receber também quando alguém entrar no site.</p>
    <button class="botao largo" style="margin-top:12px" id="ativar-notif-inicio">Ativar notificações</button>
  </section>`;
}

function ligarNotificacoesInicio() {
  $('#dispensar-notif')?.addEventListener('click', () => { localStorage.setItem('painel-sem-notificacoes', '1'); $('#cartao-notificacoes').remove(); });
  $('#ativar-notif-inicio')?.addEventListener('click', async (e) => {
    const ok = await tentar(() => ativarNotificacoes(), e.currentTarget);
    if (ok) { vibrar(); avisar('Notificações ligadas neste aparelho.'); $('#cartao-notificacoes')?.remove(); }
  });
}

const OPCOES_VISITA = [['desligado', 'Não avisar'], ['cada', 'A cada visitante'], ['hora', 'Resumo de hora em hora']];

async function secaoNotificacoes() {
  const caixa = $('#secao-notificacoes');
  if (!caixa) return;
  const [info, inscricao] = await Promise.all([api.notificacoes().catch(() => null), inscricaoAtual().catch(() => null)]);
  if (!caixa.isConnected) return;
  const motivo = porQueNaoDa();
  const ligado = Boolean(inscricao) && Notification.permission === 'granted' && !modoDemo();
  const a = info?.ajustes || { vendas: true, carrinhos: true, visitas: 'desligado' };
  const outros = (info?.aparelhos || []).length - (ligado ? 1 : 0);
  caixa.innerHTML = `<div class="titulo-secao" style="margin:0"><h2>Notificações</h2>${ligado ? '<span class="pilula pago">ligadas</span>' : ''}</div>
    <p class="nota">${ligado ? 'Este aparelho recebe os avisos, mesmo com o app fechado.' : motivo ? esc(motivo) : 'Receba no celular um aviso de venda nova e, se quiser, de quem entra no site.'}${outros > 0 ? ` Outros aparelhos ligados: ${outros}.` : ''}</p>
    ${ligado ? '' : `<button class="botao largo" id="ativar-notif" ${motivo && !ehIphone() && !modoDemo() && Notification.permission !== 'denied' ? 'disabled' : ''}>Ativar notificações neste aparelho</button>`}
    ${info && !info.demonstracao ? `
    <label class="chave" style="margin-top:6px"><span class="rotulo">🛒💣 Venda nova<small>Na hora em que o pagamento é aprovado, com a peça e o valor.</small></span><input type="checkbox" id="notif-vendas" ${a.vendas ? 'checked' : ''}></label>
    <label class="chave"><span class="rotulo">💭🛒 Carrinho abandonado<small>Quando alguém deixa peças no carrinho por 3 horas sem comprar.</small></span><input type="checkbox" id="notif-carrinhos" ${a.carrinhos !== false ? 'checked' : ''}></label>
    <label class="campo"><span>💥 Quando alguém entrar no site</span><select class="entrada" id="notif-visitas">${OPCOES_VISITA.map(([v, n]) => `<option value="${v}" ${a.visitas === v ? 'selected' : ''}>${n}</option>`).join('')}</select><small class="nota" style="display:block;margin-top:6px">Chega um aviso para cada pessoa que entrar, com a cidade dela.</small></label>
    ${info.ultimoEnvio ? `<p class="nota" style="margin-top:12px">Último aviso: ${esc(info.ultimoEnvio.titulo || '')} · ${new Date(info.ultimoEnvio.em).toLocaleString('pt-BR', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })} · ${(info.ultimoEnvio.respostas || []).map((r) => `${esc(r.aparelho || 'aparelho')}: ${r.status >= 200 && r.status < 300 ? 'entregue' : `erro ${r.status}`}`).join(', ') || 'nenhum aparelho ativado'}</p>` : ''}
    ${ligado ? '<div class="botoes" style="margin-top:14px"><button class="botao claro pequeno" id="testar-notif">Mandar um teste</button><button class="botao claro pequeno" id="desligar-notif">Desligar neste aparelho</button></div>' : ''}` : ''}`;
  $('#ativar-notif')?.addEventListener('click', async (e) => {
    const ok = await tentar(() => ativarNotificacoes(), e.currentTarget);
    if (ok) { vibrar(); avisar('Notificações ligadas neste aparelho.'); secaoNotificacoes(); }
  });
  const salvarAjustes = async () => {
    const salvos = await tentar(() => api.ajustesNotificacoes({ vendas: $('#notif-vendas').checked, carrinhos: $('#notif-carrinhos').checked, visitas: $('#notif-visitas').value }));
    if (salvos) avisar('Preferência salva.');
  };
  $('#notif-vendas')?.addEventListener('change', salvarAjustes);
  $('#notif-carrinhos')?.addEventListener('change', salvarAjustes);
  $('#notif-visitas')?.addEventListener('change', salvarAjustes);
  $('#testar-notif')?.addEventListener('click', async (e) => {
    const r = await tentar(() => api.testarNotificacao(), e.currentTarget);
    if (r) avisar(r.enviados ? 'Teste enviado. Deve chegar em alguns segundos.' : 'O teste não saiu. Toque em “Desligar” e ative de novo.', !r.enviados);
  });
  $('#desligar-notif')?.addEventListener('click', async (e) => {
    const atual = await inscricaoAtual();
    if (atual) { await tentar(() => api.desativarNotificacoes(atual.endpoint), e.currentTarget); await atual.unsubscribe().catch(() => {}); }
    localStorage.removeItem('painel-notificacoes');
    avisar('Este aparelho não recebe mais notificações.');
    secaoNotificacoes();
  });
}

// ---------- pedidos ----------

const A_ENVIAR = ['pago', 'em produção', 'embalado'];
const STATUS_MANUAIS = ['aguardando pagamento', 'pago', 'em produção', 'embalado', 'enviado', 'entregue', 'cancelado', 'devolvido'];
const NOME_ETAPA = { devolvido: 'Devolvido', pago: 'Pago', 'em produção': 'Em produção', embalado: 'Embalado', enviado: 'Enviado', entregue: 'Entregue', cancelado: 'Cancelado' };
const NOME_ETAPA_RETIRADA = { enviado: 'Pronto p/ retirar', entregue: 'Retirado' };
const ICONE_EMAIL = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true" style="vertical-align:-2px"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>';
const CLASSE_STATUS = { 'aguardando pagamento': 'aguardando', 'em análise': 'aguardando', pago: 'pago', 'em produção': 'pago', embalado: 'pago', enviado: 'enviado', entregue: 'entregue', cancelado: 'cancelado', recusado: 'recusado', devolvido: 'devolvido' };
const TEXTO_STATUS = { pago: 'pago · produzir', 'demonstração (sem cobrança)': 'teste · sem cobrança' };
const pilula = (status) => `<span class="pilula ${CLASSE_STATUS[status] || ''}">${esc(TEXTO_STATUS[status] || status)}</span>`;

function quando(iso) {
  const d = new Date(iso);
  const dias = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 86400000);
  const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  if (dias === 0) return `hoje, ${hora}`;
  if (dias === 1) return `ontem, ${hora}`;
  if (dias < 7) return `${d.toLocaleDateString('pt-BR', { weekday: 'long' })}, ${hora}`;
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
}

function itemPedido(p) {
  const pecas = p.itens.reduce((s, i) => s + i.qtd, 0);
  return `<a class="item" href="#/pedidos/${encodeURIComponent(p.numero)}">
    <div class="meio">
      <div class="linha1"><span class="nome">${esc(p.cliente?.nome || 'Cliente')}</span><span class="preco">${dinheiro(p.total, p.moeda)}</span></div>
      <div class="linha2"><span>${quando(p.criadoEm)} · ${pecas} ${pecas === 1 ? 'peça' : 'peças'}${p.cliente?.pais && p.cliente.pais !== 'BR' ? ` · ${esc(p.cliente.pais)}` : ''}</span>${pilula(p.status)}</div>
    </div><span class="seta"></span></a>`;
}

const FILTROS_PEDIDO = [
  ['todos', 'Todos', () => true],
  ['pago', 'A enviar', (p) => A_ENVIAR.includes(p.status)],
  ['aguardando pagamento', 'Aguardando', (p) => ['aguardando pagamento', 'em análise'].includes(p.status)],
  ['enviado', 'Enviados', (p) => p.status === 'enviado'],
  ['entregue', 'Entregues', (p) => p.status === 'entregue'],
  ['cancelado', 'Cancelados', (p) => ['cancelado', 'recusado', 'devolvido'].includes(p.status)],
];

async function telaPedidos(parametros) {
  const viva = presa();
  if (parametros.get('filtro')) estado.filtroPedidos = parametros.get('filtro');
  const direita = `<button class="icone-botao" id="recarregar" aria-label="Atualizar">${ICONE.atualizar}</button>`;
  $app.innerHTML = cabecalho('Pedidos', { direita }) + carregando(5);
  const pedidos = await tentar(() => api.pedidos());
  if (!pedidos) return;
  if (!viva()) return;
  estado.pedidos = pedidos;
  atualizarSelo(pedidos.filter((p) => A_ENVIAR.includes(p.status)).length);
  const desenhar = () => {
    const [, , filtrar] = FILTROS_PEDIDO.find(([id]) => id === estado.filtroPedidos) || FILTROS_PEDIDO[0];
    const lista = pedidos.filter(filtrar);
    $app.innerHTML = `${cabecalho('Pedidos', { direita })}
    <div class="tela">
      <div class="filtros" role="group" aria-label="Filtrar pedidos">
        ${FILTROS_PEDIDO.map(([id, nome, f]) => `<button class="filtro" data-filtro="${esc(id)}" aria-pressed="${id === estado.filtroPedidos}">${nome}<small>${pedidos.filter(f).length}</small></button>`).join('')}
      </div>
      ${lista.length ? `<div class="lista">${lista.map(itemPedido).join('')}</div>` : '<div class="vazio"><strong>Nada por aqui</strong>Nenhum pedido com esse status.</div>'}
    </div>`;
    $$('[data-filtro]').forEach((b) => b.addEventListener('click', () => { estado.filtroPedidos = b.dataset.filtro; vibrar(); desenhar(); }));
    $('#recarregar').addEventListener('click', () => telaPedidos(new URLSearchParams()));
  };
  desenhar();
}

async function telaPedido(numero) {
  const viva = presa();
  $app.innerHTML = cabecalho('Pedido', { voltar: '#/pedidos' }) + carregando(4);
  const [pedidos] = await Promise.all([estado.pedidos || tentar(() => api.pedidos()), garantirCatalogo().catch(() => null)]);
  if (!pedidos) return;
  if (!viva()) return;
  estado.pedidos = pedidos;
  const p = pedidos.find((x) => x.numero === numero);
  if (!p) { $app.innerHTML = cabecalho('Pedido', { voltar: '#/pedidos' }) + '<div class="vazio"><strong>Pedido não encontrado</strong></div>'; return; }
  const c = p.cliente || {};
  const enderecoCompleto = [c.endereco, `${c.cidade || ''}${c.estado ? ` - ${c.estado}` : ''}`, c.cep, c.pais !== 'BR' ? c.pais : ''].filter(Boolean).join(', ');
  const primeiroNome = (c.nome || '').split(' ')[0];
  const textoEnvio = `Oi, ${primeiroNome}! Seu pedido ${p.numero} da PARANOIA foi enviado.${p.rastreio ? ` Código de rastreio: ${p.rastreio}. Acompanhe em ${p.linkRastreio || 'https://rastreamento.correios.com.br'}` : ''}`;
  const passos = [['Pedido feito', p.criadoEm], ...(p.historico || []).map((h) => [h.status, h.em])];

  const avisoEmail = c.email ? `<p class="nota" style="margin:10px 0 0">${ICONE_EMAIL} ${esc(c.email)} recebe um e-mail.</p>` : '<p class="nota" style="margin:10px 0 0">Este pedido não tem e-mail, então ninguém é avisado.</p>';
  const retirada = p.frete?.id === 'retirada';
  const nomeEtapa = (s) => (retirada && NOME_ETAPA_RETIRADA[s]) || NOME_ETAPA[s];
  const etapas = `<ol class="etapas" aria-label="Etapas">${['pago', 'em produção', 'embalado', 'enviado', 'entregue'].map((s, i, todas) => {
    const atual = todas.indexOf(p.status);
    return `<li class="${i < atual ? 'feita' : i === atual ? 'atual' : ''}">${esc(nomeEtapa(s))}</li>`;
  }).join('')}</ol>`;
  let acoes = '';
  if (p.status === 'pago') {
    acoes = `<div class="cartao secao">
      ${etapas}
      <button class="botao largo" style="margin-top:14px" data-status="em produção">Começar produção</button>
      ${avisoEmail}
    </div>`;
  } else if (p.status === 'em produção') {
    acoes = `<div class="cartao secao">
      ${etapas}
      <button class="botao largo" style="margin-top:14px" data-status="embalado">Marcar como embalado</button>
      ${avisoEmail}
    </div>`;
  } else if (p.status === 'embalado' && retirada) {
    acoes = `<div class="cartao secao">
      ${etapas}
      <p class="nota" style="margin:12px 0 0"><strong>Retirada em Ponte Nova.</strong> Não precisa de etiqueta nem rastreio.</p>
      <button class="botao largo" style="margin-top:12px" data-status="enviado">Avisar que está pronto para retirar</button>
      <a class="botao claro largo pequeno" style="margin-top:10px" href="${zapDoCliente(c.telefone, `Oi, ${primeiroNome}! Seu pedido ${p.numero} da PARANOIA está pronto para retirar. Qual dia e horário fica bom para você?`)}" target="_blank" rel="noopener">Combinar no WhatsApp</a>
      ${avisoEmail}
    </div>`;
  } else if (p.status === 'enviado' && retirada) {
    acoes = `<div class="cartao secao">
      ${etapas}
      <a class="botao claro largo pequeno" style="margin-top:12px" href="${zapDoCliente(c.telefone, `Oi, ${primeiroNome}! Seu pedido ${p.numero} da PARANOIA está pronto para retirar. Qual dia e horário fica bom para você?`)}" target="_blank" rel="noopener">Combinar no WhatsApp</a>
      <button class="botao largo" style="margin-top:8px" data-status="entregue">Marcar como retirado</button>
      ${avisoEmail}
    </div>`;
  } else if (p.status === 'embalado') {
    acoes = `<div class="cartao secao">
      ${etapas}
      <label class="campo"><span>Código de rastreio</span><input class="entrada" id="rastreio" placeholder="AB123456789BR" autocapitalize="characters" autocomplete="off" value="${esc(p.rastreio || '')}"></label>
      <button class="botao largo" style="margin-top:12px" data-status="enviado" id="botao-enviar" ${p.rastreio ? '' : 'disabled'}>Marcar como enviado</button>
      <p class="nota" style="margin:10px 0 0">O código vai no e-mail para ${esc(c.email || 'o cliente')}.</p>
      <a class="botao claro largo pequeno" style="margin-top:10px" href="https://melhorenvio.com.br/painel" target="_blank" rel="noopener">Gerar etiqueta no Melhor Envio</a>
    </div>`;
  } else if (p.status === 'enviado') {
    acoes = `<div class="cartao secao">
      ${etapas}
      <label class="campo"><span>Código de rastreio</span><input class="entrada" id="rastreio" autocapitalize="characters" value="${esc(p.rastreio || '')}"></label>
      <div class="botoes"><button class="botao claro pequeno" id="salvar-rastreio">Corrigir código</button><a class="botao claro pequeno" href="${zapDoCliente(c.telefone, textoEnvio)}" target="_blank" rel="noopener">Avisar no WhatsApp</a></div>
      <button class="botao largo" style="margin-top:8px" data-status="entregue">Marcar como entregue</button>
      ${avisoEmail}
    </div>`;
  } else if (['aguardando pagamento', 'em análise', 'demonstração (sem cobrança)'].includes(p.status)) {
    acoes = `<div class="cartao secao">
      <p class="nota" style="margin:0">${p.status.startsWith('demonstração') ? 'Pedido de teste, feito sem as chaves de pagamento: nada foi cobrado. Marque como pago para testar as etapas e os e-mails.' : 'O Mercado Pago e o PayPal avisam a loja sozinhos quando o pagamento cai. Só marque como pago se você recebeu por fora.'}</p>
      <div class="botoes"><button class="botao claro pequeno" data-status="pago">Marcar como pago</button><button class="botao perigo pequeno" data-status="cancelado">Cancelar</button></div>
    </div>`;
  }

  // Europe Collection: a Printful produz e envia.
  let printful = '';
  if (p.itens.some((i) => i.europa) && ['pago', 'em produção', 'embalado', 'enviado', 'entregue'].includes(p.status)) {
    const pf = p.printful;
    const situacao = pf?.ok
      ? `Pedido <b style="color:var(--texto)">#${esc(pf.id)}</b> criado na Printful${pf.confirmado ? ' e já confirmado para produção.' : ' como rascunho. Confira e confirme lá para a Printful produzir e enviar.'}${pf.rastreio ? `<br>Rastreio: <b style="color:var(--texto)">${esc(pf.rastreio)}</b>${pf.transportadora ? ` (${esc(pf.transportadora)})` : ''}` : ''}`
      : pf ? `Não foi para a Printful: ${esc(pf.erro || 'erro desconhecido')}` : 'Ainda não foi para a Printful.';
    printful = `<div class="cartao secao">
      <div class="titulo-secao"><h2>Printful</h2><span class="etiqueta">Europe Collection</span></div>
      <p class="nota" style="margin:0">${situacao}</p>
      <div class="botoes">${pf?.ok ? `<a class="botao claro pequeno" href="${esc(pf.painel)}" target="_blank" rel="noopener">Abrir na Printful</a>` : '<button class="botao claro pequeno" id="mandar-printful">Mandar para a Printful</button>'}</div>
    </div>`;
  }

  $app.innerHTML = `${cabecalho(esc(p.numero), { voltar: '#/pedidos' })}
  <div class="tela">
    <div class="cartao">
      <div class="pedido-topo">
        <div><div class="total-grande">${dinheiro(p.total, p.moeda)}</div><p class="nota" style="margin:6px 0 0">${new Date(p.criadoEm).toLocaleString('pt-BR', { dateStyle: 'medium', timeStyle: 'short' })} · ${p.pagamento === 'pix' ? 'Pix' : p.pagamento === 'paypal' ? 'PayPal' : 'Mercado Pago'}${p.formaPagamento ? ` (${esc(p.formaPagamento)})` : ''}</p></div>
        ${pilula(p.status)}
      </div>
    </div>
    ${acoes}
    ${printful}
    ${['pago', 'em produção', 'embalado', 'enviado', 'entregue', 'cancelado'].includes(p.status) && !p.devolucao?.ok ? `<div class="cartao secao">
      <div class="titulo-secao"><h2>Desistência</h2></div>
      <p class="nota" style="margin:0">O cliente desistiu? Devolve o valor todo (${dinheiro(p.total, p.moeda)}) pela mesma forma de pagamento: no Pix, volta para a conta dele em minutos; no cartão, vira estorno na fatura. O cliente recebe e-mail.</p>
      <button class="botao perigo largo" id="devolver" style="margin-top:10px">Devolver o dinheiro</button>
    </div>` : ''}
    ${(p.solicitacoes || []).map((s) => `<div class="cartao secao">
      <div class="titulo-secao"><h2>${s.tipo === 'troca' ? '🔁 Troca pedida' : '↩️ Devolução pedida'}</h2></div>
      <p class="nota" style="margin:0">${new Date(s.em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })} pelo cliente, na conta do site.</p>
      <p style="margin:8px 0 0;white-space:pre-wrap">${esc(s.motivo)}</p>
    </div>`).join('')}
    ${p.devolucao?.ok ? `<div class="cartao secao"><p class="nota" style="margin:0">Dinheiro devolvido pelo ${esc(p.devolucao.via)} em ${new Date(p.devolucao.em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}${p.devolucao.id ? ` (devolução ${esc(p.devolucao.id)})` : ''}.</p></div>` : ''}

    <section class="secao">
      <div class="titulo-secao"><h2>Peças</h2></div>
      <div class="lista">${p.itens.map((i) => {
        const prod = estado.catalogo?.produtos.find((x) => x.id === i.id) || estado.catalogo?.apagados?.[i.id];
        return `<div class="item item-pedido" style="cursor:default">${prod?.miniatura ? `<img class="miniatura" src="${esc(foto(prod.miniatura))}" alt="">` : ''}<div class="meio"><div class="linha1"><span class="nome">${i.qtd}× ${esc(String(i.nome).replace(/ \(\)$/, '').replace(/\s*\/\s*/g, ' / '))}</span></div><div class="linha2"><span>${dinheiro(i.preco, p.moeda)} cada</span></div></div></div>`;
      }).join('')}</div>
      <div class="cartao" style="margin-top:10px">
        <div class="linha-info"><span>Produtos</span><strong>${dinheiro(p.subtotal, p.moeda)}</strong></div>
        ${p.descontos ? `<div class="linha-info"><span>Descontos</span><strong>− ${dinheiro(p.descontos, p.moeda)}</strong></div>` : ''}
        ${p.cupom ? `<div class="linha-info"><span>Cupom ${esc(p.cupom.codigo)} (${esc(textoCupom(p.cupom.tipo === 'preco_peca' ? p.cupom : { percentual: p.cupom.percentual }))})</span><strong>− ${dinheiro(p.cupom.desconto, p.moeda)}</strong></div>` : ''}
        <div class="linha-info"><span>${esc(p.frete?.nome || 'Frete')}</span><strong>${p.frete?.preco ? dinheiro(p.frete.preco, p.moeda) : 'grátis'}</strong></div>
        <div class="linha-info"><span>Total</span><strong>${dinheiro(p.total, p.moeda)}</strong></div>
      </div>
    </section>

    <section class="secao">
      <div class="titulo-secao"><h2>Cliente</h2></div>
      <div class="cartao">
        <div class="linha-info"><span>Nome</span><strong>${esc(c.nome)}</strong></div>
        ${c.documento ? `<div class="linha-info"><span>CPF</span><strong>${esc(c.documento)}</strong></div>` : ''}
        <div class="linha-info" style="display:block"><button class="copiavel" data-copiar="${esc(`${c.nome}\n${enderecoCompleto}`)}"><span class="nota">Endereço</span><br>${esc(enderecoCompleto)}<br><small>Toque para copiar</small></button></div>
        <div class="botoes">
          ${c.telefone ? `<a class="botao claro pequeno" href="${zapDoCliente(c.telefone, `Oi, ${primeiroNome}! Aqui é da PARANOIA, sobre o seu pedido ${p.numero}.`)}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
          ${c.email ? `<a class="botao claro pequeno" href="mailto:${esc(c.email)}?subject=${encodeURIComponent(`Seu pedido ${p.numero} · PARANOIA`)}">E-mail</a>` : ''}
        </div>
      </div>
    </section>

    <section class="secao">
      <div class="titulo-secao"><h2>Histórico</h2></div>
      <div class="cartao"><ol class="linha-tempo">${passos.map(([s, em]) => `<li class="feito">${esc(s[0].toUpperCase() + s.slice(1))}<small>${new Date(em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</small></li>`).join('')}</ol>
      ${(p.avisos || []).length ? `<p class="nota" style="margin:6px 0 6px">E-mails para o cliente</p><ul class="avisos-email">${p.avisos.slice().reverse().map((a) => `<li class="${a.ok ? 'ok' : 'falhou'}">${esc(nomeEtapa(a.status) || a.status)} · ${new Date(a.em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}<small>${a.ok ? 'enviado' : `não foi: ${esc(a.motivo)}`}</small></li>`).join('')}</ul>` : ''}
      ${p.rastreio ? `<p class="nota" style="margin:4px 0 0">Rastreio: <b style="color:var(--texto)">${esc(p.rastreio)}</b></p>` : ''}</div>
    </section>

    <section class="secao">
      <div class="titulo-secao"><h2>Anotação</h2><span class="etiqueta">só você vê</span></div>
      <textarea class="entrada" id="nota" placeholder="Ex.: cliente pediu para embrulhar para presente" style="min-height:80px">${esc(p.nota || '')}</textarea>
    </section>

    <section class="secao">
      <label class="campo"><span>Mudar status manualmente</span>
        <select class="entrada" id="status-manual">${[...(STATUS_MANUAIS.includes(p.status) ? [] : [p.status]), ...STATUS_MANUAIS].map((s) => `<option ${s === p.status ? 'selected' : ''}>${s}</option>`).join('')}</select>
      </label>
    </section>
  </div>`;

  const salvar = async (mudancas, botao, mensagem) => {
    const antes = (p.avisos || []).length;
    const novo = await tentar(() => api.alterarPedido(p.numero, mudancas), botao);
    if (!novo) return;
    estado.pedidos = estado.pedidos.map((x) => (x.numero === novo.numero ? novo : x));
    vibrar();
    const aviso = (novo.avisos || []).length > antes ? novo.avisos[novo.avisos.length - 1] : null;
    avisar(aviso ? (aviso.ok ? `${mensagem} Cliente avisado por e-mail.` : `${mensagem} O e-mail não foi: ${aviso.motivo}.`) : mensagem);
    telaPedido(numero);
  };
  $('#rastreio')?.addEventListener('input', (e) => { if ($('#botao-enviar')) $('#botao-enviar').disabled = e.target.value.trim().length < 5; });
  $$('[data-status]').forEach((b) => b.addEventListener('click', async () => {
    const mudancas = { status: b.dataset.status };
    if ($('#rastreio')) mudancas.rastreio = $('#rastreio').value;
    if (b.dataset.status === 'cancelado' && !(await perguntar({ titulo: 'Cancelar este pedido?', texto: 'Cancelar não devolve o dinheiro. Para devolver, use “Devolver o dinheiro” no pedido.', sim: 'Cancelar pedido', nao: 'Manter', perigo: true }))) return;
    salvar(mudancas, b, `${NOME_ETAPA[b.dataset.status] || b.dataset.status}.`);
  }));
  $('#devolver')?.addEventListener('click', async (e) => {
    const botao = e.currentTarget;
    const ok = await perguntar({ titulo: `Devolver ${dinheiro(p.total, p.moeda)}?`, texto: 'O dinheiro sai da sua conta do Mercado Pago (ou PayPal) e volta para o cliente. Não dá para desfazer.', sim: 'Devolver', nao: 'Voltar', perigo: true });
    if (!ok) return;
    salvar({ devolver: true }, botao, 'Dinheiro devolvido.');
  });
  $('#mandar-printful')?.addEventListener('click', async (e) => {
    const novo = await tentar(() => api.alterarPedido(p.numero, { printful: 'enviar' }), e.currentTarget);
    if (!novo) return;
    estado.pedidos = estado.pedidos.map((x) => (x.numero === novo.numero ? novo : x));
    avisar(novo.printful?.ok ? 'Pedido criado na Printful.' : novo.printful ? `A Printful recusou: ${novo.printful.erro}` : 'Falta o token da Printful no Cloudflare (PRINTFUL_TOKEN).', !novo.printful?.ok);
    telaPedido(numero);
  });
  $('#salvar-rastreio')?.addEventListener('click', (e) => salvar({ rastreio: $('#rastreio').value }, e.currentTarget, 'Código corrigido.'));
  $('#status-manual').addEventListener('change', (e) => salvar({ status: e.target.value }, e.target, 'Status mudado.'));
  $('#nota').addEventListener('change', async (e) => {
    const novo = await tentar(() => api.alterarPedido(p.numero, { nota: e.target.value }));
    if (novo) { estado.pedidos = estado.pedidos.map((x) => (x.numero === novo.numero ? novo : x)); avisar('Anotação salva.'); }
  });
  $$('[data-copiar]').forEach((b) => b.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(b.dataset.copiar); vibrar(); avisar('Endereço copiado.'); } catch { avisar('Não deu para copiar.', true); }
  }));
}

// ---------- produtos ----------

const NOMES_CATEGORIA = { camiseta: 'Camiseta', 'manga-longa': 'Manga longa', moletom: 'Moletom', acessorio: 'Acessório' };

// Categorias de acessório (cinzeiros, bolsas...). A loja usa a mesma lista para as abas.
const CATEGORIAS_PADRAO = ['Cinzeiros', 'Bolsas', 'Garrafas', 'Copos e canecas', 'Chaveiros', 'Isqueiros'];
function categoriasAcessorio(catalogo = estado.catalogo) {
  return catalogo?.regras?.categorias_acessorio || catalogo?.categorias_acessorios || [];
}
async function gravarCategorias(lista, botao) {
  const salvas = await tentar(() => api.salvarCategorias(lista), botao);
  if (!salvas) return null;
  estado.catalogo.regras = { ...(estado.catalogo.regras || {}), categorias_acessorio: salvas };
  const ids = new Set(salvas.map((c) => c.id));
  for (const p of estado.catalogo.produtos) if (p.subcategoria && !ids.has(p.subcategoria)) delete p.subcategoria;
  return salvas;
}
async function novaCategoria() {
  const resposta = await perguntar({ titulo: 'Nova categoria', texto: 'Ex.: Cinzeiros, Bolsas, Garrafas.', campos: [{ rotulo: 'Nome', exemplo: 'Cinzeiros' }], sim: 'Criar' });
  if (!resposta?.[0]) return null;
  const nome = resposta[0];
  const atual = categoriasAcessorio();
  if (atual.some((c) => c.nome.toLowerCase() === nome.toLowerCase())) { avisar('Já existe essa categoria.', true); return null; }
  const salvas = await gravarCategorias([...atual, { nome }]);
  return salvas ? salvas[salvas.length - 1] : null;
}
// Fora de venda: produto marcado como esgotado, opção desligada ou quantidade zerada.
const varianteEsgotada = (p, v) => p.esgotado || !v.disponivel || v.estoque === 0;

// Ordem dos produtos na loja: arrastar pela alça. Com um filtro (ex.: Camisetas), mexe só na ordem
// entre eles; os outros produtos não saem do lugar. Na loja, os com a tag Novidade vêm primeiro.
async function telaOrdem() {
  const viva = presa();
  $app.innerHTML = cabecalho('Ordem na loja', { voltar: '#/produtos' }) + carregando(6);
  const catalogo = await tentar(() => garantirCatalogo(true));
  if (!catalogo || !viva()) return;
  let manual = !!catalogo.ordem_manual;
  let ids = (manual ? catalogo.produtos : ordenarPorCadastro(catalogo.produtos)).map((p) => p.id);
  const porId = new Map(catalogo.produtos.map((p) => [p.id, p]));
  let filtro = estado.filtroOrdem || 'camiseta';
  let mudou = false;
  const filtros = [['todos', 'Todos'], ['camiseta', 'Camisetas'], ['manga-longa', 'Manga longa'], ['moletom', 'Moletons'], ['acessorio', 'Acessórios'], ['europa', 'Europe']];
  const passa = (p) => (filtro === 'todos' ? true : filtro === 'europa' ? p.colecao === 'europa' : p.categoria === filtro && p.colecao !== 'europa');
  const visiveis = () => ids.filter((id) => passa(porId.get(id)));
  perguntaAoSair = () => mudou;
  // A nova ordem dos visíveis ocupa os mesmos lugares que eles tinham na lista inteira.
  const aplicar = (novaVisivel) => {
    const fila = [...novaVisivel];
    ids = ids.map((id) => (passa(porId.get(id)) ? fila.shift() : id));
    mudou = true;
  };
  const desenhar = () => {
    const lista = visiveis();
    $app.innerHTML = `${cabecalho('Ordem na loja', { voltar: '#/produtos' })}
    <div class="tela">
      <p class="nota" style="margin:0 2px 12px">Arraste pelo <span class="ed-ic">${ICONE_ARRASTAR}</span> para mudar a ordem em que os produtos aparecem na loja. Os que têm a tag <b>Novidade</b> sempre vêm primeiro.</p>
      <p class="nota" style="margin:0 2px 12px">${manual ? 'Ordem escolhida por você.' : 'Agora: do cadastro mais novo para o mais antigo.'}</p>
      <div class="filtros">${filtros.map(([id, nome]) => `<button class="filtro" data-filtro="${id}" aria-pressed="${id === filtro}">${nome}</button>`).join('')}</div>
      <ol class="lista-secoes" id="lista-ordem">${lista.map((id, i) => {
        const p = porId.get(id);
        const tags = [p.novidade && 'novidade', p.em_breve && 'em breve', p.promocao && 'promoção', p.oculto && 'escondido'].filter(Boolean).join(' · ');
        return `<li class="secao-item ${p.oculto ? 'desligada' : ''}" data-id="${esc(id)}">
        <span class="arrastar" data-arrastar aria-hidden="true">${ICONE_ARRASTAR}</span>
        <img src="${esc(foto(p.miniatura || p.imagens?.[0] || ''))}" alt="" width="40" height="50" style="width:40px;height:50px;object-fit:cover;border-radius:6px;flex:none">
        <span style="flex:1;min-width:0;padding-left:8px"><strong style="display:block;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${i + 1}. ${esc(p.nome)}</strong><small style="color:var(--suave);font-size:12px">${tags}</small></span>
        <button type="button" class="filtro" data-topo="${esc(id)}" ${i === 0 ? 'disabled' : ''} aria-label="Pôr ${esc(p.nome)} em primeiro" style="padding:6px 10px">↑ topo</button>
      </li>`;
      }).join('')}</ol>
      <button type="button" class="botao largo" id="salvar-ordem" style="margin-top:16px" ${mudou ? '' : 'disabled'}>Salvar ordem</button>
      ${manual || mudou ? '<button type="button" class="botao claro largo" id="ordem-cadastro" style="margin-top:10px">Voltar para a ordem por cadastro</button>' : ''}
    </div>`;
    $$('[data-filtro]').forEach((b) => b.addEventListener('click', () => { filtro = b.dataset.filtro; estado.filtroOrdem = filtro; vibrar(); desenhar(); }));
    $$('[data-topo]').forEach((b) => b.addEventListener('click', () => {
      aplicar([b.dataset.topo, ...visiveis().filter((x) => x !== b.dataset.topo)]);
      vibrar(); desenhar();
    }));
    $('#salvar-ordem').addEventListener('click', async (e) => {
      const botao = e.currentTarget;
      botao.disabled = true; botao.textContent = 'Salvando…';
      try {
        ids = await api.salvarOrdem(ids);
        estado.catalogo = null;
        mudou = false;
        manual = true;
        avisar('Ordem salva. A loja atualiza em até 1 minuto.');
        desenhar();
      } catch (erro) { avisar(erro.message); botao.disabled = false; botao.textContent = 'Salvar ordem'; }
    });
    $('#ordem-cadastro')?.addEventListener('click', async (e) => {
      e.currentTarget.disabled = true;
      try {
        ids = await api.salvarOrdem([], true);
        estado.catalogo = null;
        mudou = false;
        manual = false;
        avisar('Pronto: do cadastro mais novo para o mais antigo.');
        desenhar();
      } catch (erro) { avisar(erro.message); e.currentTarget.disabled = false; }
    });
    ligarArrastar();
  };
  const ligarArrastar = () => {
    const lista = $('#lista-ordem');
    lista.addEventListener('pointerdown', (e) => {
      const alca = e.target.closest('[data-arrastar]');
      if (!alca) return;
      e.preventDefault();
      const item = alca.closest('li');
      let inicio = e.clientY;
      let trocou = false;
      item.classList.add('arrastando');
      alca.setPointerCapture(e.pointerId);
      const mover = (ev) => {
        let dy = ev.clientY - inicio;
        const prox = item.nextElementSibling;
        const ant = item.previousElementSibling;
        if (prox && dy > prox.offsetHeight / 2) { prox.after(item); inicio += prox.offsetHeight + 8; dy = ev.clientY - inicio; trocou = true; vibrar(); }
        else if (ant && dy < -ant.offsetHeight / 2) { ant.before(item); inicio -= ant.offsetHeight + 8; dy = ev.clientY - inicio; trocou = true; vibrar(); }
        item.style.transform = `translateY(${dy}px)`;
      };
      const soltar = () => {
        alca.removeEventListener('pointermove', mover);
        alca.removeEventListener('pointerup', soltar);
        alca.removeEventListener('pointercancel', soltar);
        item.classList.remove('arrastando');
        item.style.transform = '';
        if (!trocou) return;
        aplicar($$('li', lista).map((li) => li.dataset.id));
        desenhar();
      };
      alca.addEventListener('pointermove', mover);
      alca.addEventListener('pointerup', soltar);
      alca.addEventListener('pointercancel', soltar);
    });
  };
  desenhar();
}

async function telaCategorias() {
  const viva = presa();
  $app.innerHTML = cabecalho('Categorias', { voltar: '#/produtos' }) + carregando(4);
  const catalogo = await tentar(() => garantirCatalogo());
  if (!catalogo || !viva()) return;
  const desenhar = () => {
    const lista = categoriasAcessorio();
    const contar = (id) => estado.catalogo.produtos.filter((p) => p.categoria === 'acessorio' && p.subcategoria === id).length;
    const semCategoria = estado.catalogo.produtos.filter((p) => p.categoria === 'acessorio' && !p.subcategoria).length;
    $app.innerHTML = `${cabecalho('Categorias', { voltar: '#/produtos' })}
    <div class="tela">
      <p class="nota" style="margin:0 2px 14px">Viram abas na página de acessórios da loja. Toque no nome para renomear.</p>
      ${lista.length ? `<div class="cartao categorias">${lista.map((c, i) => `<div class="categoria">
        <button type="button" class="cat-nome" data-renomear="${i}"><b>${esc(c.nome)}</b><small>${contar(c.id)} ${contar(c.id) === 1 ? 'acessório' : 'acessórios'}</small></button>
        <button type="button" class="filtro" data-subir="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Subir ${esc(c.nome)}">↑</button>
        <button type="button" class="icone-botao perigo" data-apagar-cat="${i}" aria-label="Apagar ${esc(c.nome)}">${ICONE.lixo}</button>
      </div>`).join('')}</div>` : `<div class="vazio"><strong>Nenhuma categoria ainda</strong>Crie as suas ou comece com as sugeridas.</div>
      <button type="button" class="botao claro largo" id="sugeridas" style="margin-bottom:10px">Usar ${CATEGORIAS_PADRAO.join(', ')}</button>`}
      <button type="button" class="botao largo" id="nova-cat" style="margin-top:14px">+ Nova categoria</button>
      ${semCategoria ? `<p class="nota" style="margin-top:14px">${semCategoria} ${semCategoria === 1 ? 'acessório está' : 'acessórios estão'} sem categoria. Abra o produto e escolha em “Tipo de acessório”.</p>` : ''}
    </div>`;
    $('#nova-cat').addEventListener('click', async () => { if (await novaCategoria()) { vibrar(); desenhar(); } });
    $('#sugeridas')?.addEventListener('click', async (e) => { if (await gravarCategorias(CATEGORIAS_PADRAO.map((nome) => ({ nome })), e.currentTarget)) desenhar(); });
    $$('[data-renomear]').forEach((b) => b.addEventListener('click', async () => {
      const i = Number(b.dataset.renomear);
      const resposta = await perguntar({ titulo: 'Renomear categoria', campos: [{ rotulo: 'Nome', valor: lista[i].nome }], sim: 'Salvar' });
      if (!resposta?.[0] || resposta[0] === lista[i].nome) return;
      const nova = lista.map((c, j) => (j === i ? { ...c, nome: resposta[0] } : c));
      if (await gravarCategorias(nova)) desenhar();
    }));
    $$('[data-subir]').forEach((b) => b.addEventListener('click', async () => {
      const i = Number(b.dataset.subir);
      const nova = [...lista];
      [nova[i - 1], nova[i]] = [nova[i], nova[i - 1]];
      if (await gravarCategorias(nova)) { vibrar(); desenhar(); }
    }));
    $$('[data-apagar-cat]').forEach((b) => b.addEventListener('click', async () => {
      const c = lista[Number(b.dataset.apagarCat)];
      const n = contar(c.id);
      const ok = await perguntar({ titulo: `Apagar “${c.nome}”?`, texto: n ? `${n} ${n === 1 ? 'acessório fica' : 'acessórios ficam'} sem categoria. Os produtos não são apagados.` : 'Os produtos não são apagados.', sim: 'Apagar', perigo: true });
      if (ok && (await gravarCategorias(lista.filter((x) => x.id !== c.id)))) desenhar();
    }));
  };
  desenhar();
}

async function garantirCatalogo(forcar = false) {
  if (!estado.catalogo || forcar) estado.catalogo = await api.catalogo();
  aplicarCorDoApp(estado.catalogo?.layout?.cores?.destaque);
  return estado.catalogo;
}

// O amarelo do app segue a cor de destaque da loja (Layout > Identidade da marca > Cores).
// Fica guardada no aparelho para o app já abrir com a cor certa.
function corDoApp() { return getComputedStyle(document.documentElement).getPropertyValue('--acento').trim() || '#e8c547'; }
function aplicarCorDoApp(cor) {
  const valida = /^#[0-9a-f]{6}$/i.test(cor || '') ? cor : '';
  if (valida) document.documentElement.style.setProperty('--acento', valida); else document.documentElement.style.removeProperty('--acento');
  try { if (valida) localStorage.setItem('paranoia-app-cor', valida); else localStorage.removeItem('paranoia-app-cor'); } catch { /* sem localStorage */ }
}
try { const guardada = localStorage.getItem('paranoia-app-cor'); if (guardada) document.documentElement.style.setProperty('--acento', guardada); } catch { /* sem localStorage */ }

// Excluir: pergunta antes, tira do catálogo e avisa. Pedidos antigos guardam nome e preço da peça,
// e o servidor guarda nome e foto do produto excluído para o pedido continuar mostrando a miniatura.
async function excluirProduto(p, botao) {
  const ok = await perguntar({
    titulo: `Excluir “${p.nome || 'produto'}”?`,
    texto: 'Ele sai da loja e do app. Os pedidos que já têm essa peça não mudam. Para tirar da loja só por um tempo, desligue “Mostrar na loja”.',
    sim: 'Excluir', perigo: true,
  });
  if (!ok) return false;
  const feito = await tentar(() => api.apagarProduto(p.id), botao);
  if (feito === undefined && !modoDemo()) return false;
  if (estado.catalogo) {
    estado.catalogo.produtos = estado.catalogo.produtos.filter((x) => x.id !== p.id);
    estado.catalogo.apagados = { ...(estado.catalogo.apagados || {}), [p.id]: { nome: p.nome, miniatura: p.miniatura || p.imagens?.[0] || '' } };
  }
  vibrar();
  avisar('Produto excluído.');
  return true;
}

// Arrastar um item da lista para a esquerda mostra o botão Excluir (como no app de e-mail do celular).
function ativarDeslizar(lista, aoExcluir) {
  const ABERTO = -104;
  let toque = null;
  const fecharOutros = (exceto) => lista.querySelectorAll('.deslizar.aberto').forEach((d) => {
    if (d === exceto) return;
    d.classList.remove('aberto');
    d.querySelector('.item').style.transform = '';
  });
  lista.addEventListener('pointerdown', (e) => {
    const item = e.target.closest('.deslizar > .item');
    if (!item || e.button > 0) return;
    const linha = item.parentElement;
    toque = { linha, item, x: e.clientX, y: e.clientY, base: linha.classList.contains('aberto') ? ABERTO : 0, modo: '', dx: 0 };
  });
  lista.addEventListener('pointermove', (e) => {
    if (!toque) return;
    const dx = e.clientX - toque.x;
    const dy = e.clientY - toque.y;
    if (!toque.modo) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      toque.modo = Math.abs(dx) > Math.abs(dy) ? 'lado' : 'rolar';
      if (toque.modo === 'lado') { fecharOutros(toque.linha); toque.item.style.transition = 'none'; toque.item.setPointerCapture?.(e.pointerId); }
    }
    if (toque.modo !== 'lado') return;
    toque.dx = dx;
    toque.item.style.transform = `translateX(${Math.max(ABERTO - 40, Math.min(0, toque.base + dx))}px)`;
  });
  const soltar = () => {
    if (!toque) return;
    const { linha, item, modo, base, dx } = toque;
    if (modo === 'lado') {
      item.style.transition = '';
      const abrir = base + dx < ABERTO / 2;
      linha.classList.toggle('aberto', abrir);
      item.style.transform = abrir ? `translateX(${ABERTO}px)` : '';
      if (abrir) vibrar();
      linha.dataset.arrastou = '1';
      setTimeout(() => { delete linha.dataset.arrastou; }, 350);
    }
    toque = null;
  };
  lista.addEventListener('pointerup', soltar);
  lista.addEventListener('pointercancel', soltar);
  lista.addEventListener('click', async (e) => {
    const botao = e.target.closest('[data-excluir]');
    if (botao) { e.preventDefault(); await aoExcluir(botao.dataset.excluir); return; }
    const linha = e.target.closest('.deslizar');
    if (!linha) return;
    if (linha.dataset.arrastou || linha.classList.contains('aberto')) {
      e.preventDefault();
      if (!linha.dataset.arrastou) fecharOutros(null);
    } else fecharOutros(null);
  });
}

async function telaProdutos() {
  const viva = presa();
  const direita = `<a class="icone-botao" href="#/produtos/novo" aria-label="Novo produto">${ICONE.mais}</a>`;
  $app.innerHTML = cabecalho('Produtos', { direita }) + carregando(6);
  const [catalogo, esperas] = await Promise.all([tentar(() => garantirCatalogo(true)), api.esperas().catch(() => ({}))]);
  if (!catalogo) return;
  if (!viva()) return;
  const esperando = (p) => p.variantes.reduce((n, v) => n + (esperas[`${p.id}|${v.id}`] || 0), 0);
  const filtros = [['todos', 'Todos'], ['camiseta', 'Camisetas'], ['manga-longa', 'Manga longa'], ['moletom', 'Moletons'], ['acessorio', 'Acessórios'], ['europa', 'Europe'], ['esgotado', 'Com esgotado'], ['embreve', 'Em breve'], ['promocao', 'Promoção'], ['novidade', 'Novidade'], ['oculto', 'Escondidos']];
  const passa = (p, f) => (f === 'todos' ? true : f === 'europa' ? p.colecao === 'europa' : f === 'esgotado' ? p.variantes.some((v) => varianteEsgotada(p, v)) : f === 'oculto' ? p.oculto : f === 'embreve' ? p.em_breve : f === 'promocao' ? p.promocao : f === 'novidade' ? p.novidade : p.categoria === f && p.colecao !== 'europa');
  // Dentro de Acessórios: uma linha com as categorias (cinzeiros, bolsas...) e o atalho para editá-las.
  function desenharSubfiltros() {
    const caixa = $('#subfiltros');
    if (!caixa) return;
    caixa.hidden = estado.filtroProdutos !== 'acessorio';
    if (caixa.hidden) return;
    const acessorios = catalogo.produtos.filter((p) => passa(p, 'acessorio'));
    const cats = categoriasAcessorio(catalogo);
    const sem = acessorios.filter((p) => !p.subcategoria).length;
    const atual = estado.subcategoria || '';
    caixa.innerHTML = [['', 'Todos', acessorios.length], ...cats.map((c) => [c.id, c.nome, acessorios.filter((p) => p.subcategoria === c.id).length]), ...(sem && cats.length ? [['-', 'Sem categoria', sem]] : [])]
      .map(([id, nome, n]) => `<button class="filtro" data-sub="${esc(id)}" aria-pressed="${id === atual}">${esc(nome)}<small>${n}</small></button>`).join('')
      + '<a class="filtro editar-cats" href="#/categorias">✎ Categorias</a>';
    $$('[data-sub]', caixa).forEach((b) => b.addEventListener('click', () => { estado.subcategoria = b.dataset.sub; vibrar(); desenharLista(); }));
  }
  const desenharLista = () => {
    const termo = slug(estado.buscaProdutos);
    const sub = estado.filtroProdutos === 'acessorio' ? estado.subcategoria || '' : '';
    const lista = catalogo.produtos.filter((p) => passa(p, estado.filtroProdutos) && (!sub || (sub === '-' ? !p.subcategoria : p.subcategoria === sub)) && (!termo || slug(p.nome_completo || p.nome).includes(termo)));
    desenharSubfiltros();
    $('#lista-produtos').innerHTML = lista.length ? `<div class="lista">${lista.map((p) => {
      const esgotadas = p.variantes.filter((v) => varianteEsgotada(p, v)).length;
      const tudoEsgotado = esgotadas === p.variantes.length;
      const nomeSub = p.categoria === 'acessorio' && categoriasAcessorio(catalogo).find((c) => c.id === p.subcategoria)?.nome;
      const fila = esperando(p);
      return `<div class="deslizar" data-id="${esc(p.id)}"><button type="button" class="excluir-atras" data-excluir="${esc(p.id)}" tabindex="-1">${ICONE.lixo}Excluir</button><a class="item" href="#/produtos/${encodeURIComponent(p.id)}" draggable="false">
        ${p.miniatura ? `<img class="miniatura" src="${esc(foto(p.miniatura))}" alt="" loading="lazy">` : '<span class="miniatura vazia">sem foto</span>'}
        <div class="meio">
          <div class="linha1"><span class="nome">${esc(p.nome)}</span><span class="preco">${p.colecao === 'europa' ? dinheiro(p.variantes[0]?.precos_exterior?.EUR || 0, 'EUR') : dinheiro(p.preco)}</span></div>
          <div class="linha2"><span>${nomeSub ? esc(nomeSub) : NOMES_CATEGORIA[p.categoria] || ''}${p.brinde ? ' · brinde' : ''}${p.colecao === 'europa' ? ' · Europe' : ''}${esgotadas && !tudoEsgotado ? ` · ${esgotadas} esgotada${esgotadas > 1 ? 's' : ''}` : ''}</span>
          ${fila ? `<span class="pilula pago">${fila} esperando</span>` : p.oculto ? '<span class="pilula oculto">escondido</span>' : p.em_breve ? '<span class="pilula aguardando">em breve</span>' : p.promocao ? `<span class="pilula enviado">${p.promocao.percentual ? `-${p.promocao.percentual}%` : 'promoção'}</span>` : p.novidade ? '<span class="pilula pago">novidade</span>' : tudoEsgotado ? '<span class="pilula cancelado">esgotado</span>' : ''}</div>
        </div><span class="seta"></span></a></div>`;
    }).join('')}</div>` : '<div class="vazio"><strong>Nenhum produto</strong>Mude o filtro ou a busca.</div>';
  };
  $app.innerHTML = `${cabecalho('Produtos', { direita })}
  <div class="tela">
    <div class="busca">${ICONE.busca}<input type="search" id="busca" placeholder="Buscar entre ${catalogo.produtos.length} produtos" value="${esc(estado.buscaProdutos)}" aria-label="Buscar produto"></div>
    <div class="filtros">${filtros.map(([id, nome]) => `<button class="filtro" data-filtro="${id}" aria-pressed="${id === estado.filtroProdutos}">${nome}<small>${catalogo.produtos.filter((p) => passa(p, id)).length}</small></button>`).join('')}</div>
    <div class="filtros subfiltros" id="subfiltros" hidden></div>
    <a class="filtro editar-cats" href="#/ordem" style="display:inline-flex;margin:0 0 12px">↕ Ordem na loja</a>
    <div id="lista-produtos"></div>
  </div>`;
  desenharLista();
  ativarDeslizar($('#lista-produtos'), async (id) => {
    const p = catalogo.produtos.find((x) => x.id === id);
    if (p && (await excluirProduto(p))) {
      $app.querySelectorAll('[data-filtro] small').forEach((s) => { s.textContent = catalogo.produtos.filter((x) => passa(x, s.parentElement.dataset.filtro)).length; });
      desenharLista();
    }
  });
  $('#busca').addEventListener('input', (e) => { estado.buscaProdutos = e.target.value; desenharLista(); });
  $$('[data-filtro]').forEach((b) => b.addEventListener('click', () => {
    estado.filtroProdutos = b.dataset.filtro;
    $$('[data-filtro]').forEach((x) => x.setAttribute('aria-pressed', x === b));
    vibrar();
    desenharLista();
  }));
}

function produtoNovo(categoria = 'camiseta') {
  if (categoria === 'acessorio') {
    // Acessório: sem tamanho nem modelo, um preço só. Dá para adicionar opções (cor, tamanho) no editor.
    return {
      novo: true, nome: '', categoria, imagens: [], miniatura: '', descricao: '', ficha_tecnica: [],
      opcoes: [], variantes: [], peso_kg: 0.1, caixa_cm: { altura: 3, largura: 15, comprimento: 20 },
      precosPorModelo: { '': { preco: 49.9, USD: 15, EUR: 14 } },
    };
  }
  return {
    novo: true, nome: '', categoria: NOMES_CATEGORIA[categoria] ? categoria : 'camiseta', imagens: [], miniatura: '', descricao: '',
    ficha_tecnica: ['Composição: 100% algodão fio penteado', 'Gramatura: Oversized 240 g/m², Básica 180 g/m²'],
    opcoes: [{ nome: 'Tamanho', valores: ['P', 'M', 'G', 'GG'] }, { nome: 'Modelo', valores: ['Básica', 'Oversized'] }],
    variantes: [], peso_kg: 0.35, caixa_cm: { altura: 4, largura: 25, comprimento: 30 },
    precosPorModelo: { Básica: { preco: 119.9, USD: 34, EUR: 32 }, Oversized: { preco: 149.9, USD: 42, EUR: 39 } },
  };
}

// Quais opções definem o preço. Com "Modelo", só ele (Básica e Oversized; tamanho e cor não mudam o preço,
// pedido do Guilherme). Sem "Modelo": a única opção (copo 190 mL e 450 mL) ou a que já separa os preços.
function calcularOpcoesDePreco(p) {
  const n = p.opcoes.length;
  if (!n) return [];
  const modelo = p.opcoes.findIndex((o) => o.nome.toLowerCase() === 'modelo');
  if (modelo >= 0) return [p.opcoes[modelo].nome];
  if (n === 1) return [p.opcoes[0].nome];
  const uniforme = (i) => {
    const grupos = new Map();
    for (const v of p.variantes) {
      if (!grupos.has(v.valores[i])) grupos.set(v.valores[i], new Set());
      grupos.get(v.valores[i]).add(v.preco);
    }
    return [...grupos.values()].every((c) => c.size === 1) && new Set([...grupos.values()].map((c) => [...c][0])).size > 1;
  };
  const achado = p.opcoes.findIndex((o, i) => uniforme(i));
  return achado >= 0 ? [p.opcoes[achado].nome] : [];
}
const indicesDePreco = (p) => {
  if (!p._precoPor) p._precoPor = calcularOpcoesDePreco(p);
  let nomes = p._precoPor.filter((nome) => p.opcoes.some((o) => o.nome === nome));
  if (!nomes.length && p.opcoes.length === 1) nomes = [p.opcoes[0].nome];
  return p.opcoes.map((o, i) => (nomes.includes(o.nome) ? i : -1)).filter((i) => i >= 0);
};
const grupoDe = (p, v) => indicesDePreco(p).map((i) => v.valores[i]).join(' · ');
const gruposDePreco = (p) => {
  const idx = indicesDePreco(p);
  if (!idx.length) return [''];
  return idx.reduce((acc, i) => acc.flatMap((c) => p.opcoes[i].valores.map((v) => [...c, v])), [[]]).map((c) => c.join(' · '));
};
const completarPrecos = (p, precos) => { for (const g of gruposDePreco(p)) precos[g] = precos[g] || { ...Object.values(precos)[0] }; };

function precosAtuais(p) {
  const tabela = {};
  for (const g of gruposDePreco(p)) {
    const doGrupo = p.variantes.filter((x) => grupoDe(p, x) === g);
    const contagem = new Map();
    for (const x of doGrupo) contagem.set(x.preco, (contagem.get(x.preco) || 0) + 1);
    // Preços misturados no mesmo grupo (veio assim da Nuvemshop): começa pelo maior, o preço cheio do modelo.
    const maisComum = Math.max(...contagem.keys());
    const v = doGrupo.find((x) => x.preco === maisComum) || doGrupo[0];
    const guardado = p.precosPorModelo?.[g];
    tabela[g] = guardado || { preco: v?.preco ?? p.variantes[0]?.preco ?? 119.9, preco_de: v?.preco_de || null, USD: v?.precos_exterior?.USD ?? null, EUR: v?.precos_exterior?.EUR ?? null };
  }
  return tabela;
}

function refazerVariantes(p) {
  // Todas as combinações das opções; mantém id e disponibilidade das que já existiam.
  const combinacoes = p.opcoes.reduce((acc, o) => acc.flatMap((c) => o.valores.map((v) => [...c, v])), [[]]);
  const antigas = new Map(p.variantes.map((v) => [v.valores.join('|'), v]));
  // Valores que já existiam em alguma variação (por posição). Combinação nova só entra se tiver um valor novo:
  // assim uma cor desmarcada num modelo (ex.: Branco só na Básica) não volta sozinha.
  const conhecidos = p.opcoes.map((_, i) => new Set(p.variantes.map((v) => v.valores[i])));
  const temValorNovo = (valores) => !p.variantes.length || valores.some((x, i) => !conhecidos[i].has(x));
  p.variantes = combinacoes
    .filter((valores) => antigas.has(valores.join('|')) || temValorNovo(valores))
    .map((valores) => antigas.get(valores.join('|')) || { id: `n${Math.random().toString(36).slice(2, 10)}`, valores, preco: 0, disponivel: true });
}

// Liga ou desliga uma cor num modelo: cria ou tira as variações dessa cor nesse modelo (todos os tamanhos).
function alternarCorNoModelo(p, iModelo, modelo, iCor, cor, ligar) {
  if (!ligar) { p.variantes = p.variantes.filter((v) => !(v.valores[iModelo] === modelo && v.valores[iCor] === cor)); return; }
  const combinacoes = p.opcoes.reduce((acc, o, i) => acc.flatMap((c) => (i === iModelo ? [modelo] : i === iCor ? [cor] : o.valores).map((x) => [...c, x])), [[]]);
  const existentes = new Set(p.variantes.map((v) => v.valores.join('|')));
  for (const valores of combinacoes) if (!existentes.has(valores.join('|'))) p.variantes.push({ id: `n${Math.random().toString(36).slice(2, 10)}`, valores, preco: 0, disponivel: true });
}

// Destaques que o site mostra hoje para cada modelo (malha, gola, algodão, estampa): ponto de partida para editar.
function destaquesPadraoDoModelo(p, modelo) {
  const c = estado.catalogo || {};
  const malha = c.malha_por_modelo?.[modelo];
  const lista = [
    ...(malha ? [[`Malha ${malha}`, /oversized/i.test(modelo) ? 'encorpada, corte largo' : 'mais leve, corte tradicional']] : []),
    ...(c.qualidade_por_modelo?.[modelo] || []),
    ...(p.destaques?.length ? p.destaques : c.qualidade || []),
  ];
  const vistos = new Set();
  return lista.filter(([t]) => !vistos.has(t) && vistos.add(t)).slice(0, 4).map(([t, x]) => [t, x]);
}

function aplicarPrecos(p, tabela) {
  for (const v of p.variantes) {
    const t = tabela[grupoDe(p, v)] || Object.values(tabela)[0];
    v.preco = Number(t.preco) || 0;
    v.preco_de = Number(t.preco_de) || null;
    v.precos_exterior = {};
    if (Number(t.USD) && p.colecao === 'europa') v.precos_exterior.USD = Number(t.USD);
    if (Number(t.EUR) && p.colecao === 'europa') v.precos_exterior.EUR = Number(t.EUR);
  }
}

// Ao adicionar, primeiro escolhe o tipo: cada um abre o formulário com as opções certas.
function telaEscolherTipo() {
  const icone = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  $app.innerHTML = `${cabecalho('Novo produto', { voltar: '#/produtos' })}
  <div class="tela">
    <p class="nota" style="margin:0 2px 14px">O que você vai adicionar?</p>
    <div class="tipos">
      <a class="tipo" href="#/produtos/novo?categoria=camiseta">
        ${icone('M8 3 3 6l2 5 2-1v11h10V10l2 1 2-5-5-3a4 4 0 0 1-8 0z')}
        <span><b>Camisa</b><small>Camiseta, manga longa ou moletom. Já vem com tamanhos P a GG e os modelos Básica e Oversized.</small></span>
      </a>
      <a class="tipo" href="#/produtos/novo?categoria=acessorio">
        ${icone('M6 8h12l-1 12H7L6 8zM9 8V6a3 3 0 0 1 6 0v2')}
        <span><b>Acessório</b><small>Boné, bolsa, chaveiro e outros. Vem com um preço só e sem tamanhos. Dá para adicionar opções depois.</small></span>
      </a>
    </div>
  </div>`;
}

async function telaProduto(id, parametros = new URLSearchParams()) {
  if (id === 'novo' && !parametros.get('categoria')) return telaEscolherTipo();
  const viva = presa();
  const ehNovo = id === 'novo';
  const voltarPara = ehNovo ? '#/produtos/novo' : '#/produtos';
  $app.innerHTML = cabecalho(ehNovo ? 'Novo produto' : 'Produto', { voltar: voltarPara }) + carregando(4);
  const [catalogo, esperas] = await Promise.all([tentar(() => garantirCatalogo()), api.esperas().catch(() => ({}))]);
  estado.esperas = esperas;
  if (!catalogo) return;
  if (!viva()) return;
  const original = catalogo.produtos.find((x) => x.id === id);
  if (!ehNovo && !original) { $app.innerHTML = cabecalho('Produto', { voltar: '#/produtos' }) + '<div class="vazio"><strong>Produto não encontrado</strong></div>'; return; }
  const p = ehNovo ? produtoNovo(parametros.get('categoria') || 'camiseta') : structuredClone(original);
  if (ehNovo) refazerVariantes(p);
  let precos = precosAtuais(p);
  const misturados = !ehNovo && gruposDePreco(p).some((g) => new Set(p.variantes.filter((v) => grupoDe(p, v) === g).map((v) => v.preco)).size > 1);
  let mudou = false;
  $app.classList.add('sem-abas');
  $abas.hidden = true;

  const idxModelo = p.opcoes.findIndex((o) => o.nome.toLowerCase() === 'modelo');
  const ordemModelo = (v) => p.opcoes[idxModelo].valores.indexOf(v.valores[idxModelo]);
  const cabecaModelo = (modelo) => {
    const cores = p.opcoes.findIndex((o) => o.nome.toLowerCase() === 'cor');
    const doModelo = p.variantes.filter((v) => v.valores[idxModelo] === modelo);
    const marcadas = new Set(doModelo.map((v) => v.valores[cores]));
    const preco = precos?.[modelo]?.preco;
    const chips = cores >= 0 ? `<div class="cores-modelo" role="group" aria-label="Cores da ${esc(modelo)}">${p.opcoes[cores].valores.map((cor) => `<button type="button" class="filtro" data-cor="${esc(modelo)}|${esc(cor)}" aria-pressed="${marcadas.has(cor)}">${esc(cor)}</button>`).join('')}</div>` : '';
    return `<div class="grupo-modelo"><b>${esc(modelo)}</b>${preco ? `<span>${dinheiro(preco)}</span>` : ''}${cores >= 0 ? `<small>Cores da ${esc(modelo)} (toque para marcar ou desmarcar)</small>` : ''}${chips}${doModelo.length ? '' : `<small class="sem-cor">Nenhuma cor marcada: a ${esc(modelo)} não aparece na loja.</small>`}</div>`;
  };
  const destaquesDoModelo = (modelo) => {
    p.destaques_por_modelo = p.destaques_por_modelo || {};
    if (!p.destaques_por_modelo[modelo]) p.destaques_por_modelo[modelo] = destaquesPadraoDoModelo(p, modelo);
    return p.destaques_por_modelo[modelo];
  };
  // Foto de cada variação: o cliente escolhe cor/modelo e a loja mostra esta foto primeiro.
  // A mesma foto vale para a Básica e a Oversized (escolha do Guilherme): a chave ignora tamanho e modelo.
  const ignorarNaFoto = (o) => /tamanho/i.test(o.nome) || /^modelo$/i.test(o.nome);
  const chaveFoto = (valores) => p.opcoes.map((o, i) => (ignorarNaFoto(o) || !valores[i] ? '' : `${o.nome}=${valores[i]}`)).filter(Boolean).join('|');
  // Escolhas antigas (uma por modelo) viram uma por cor, sem perder nada.
  if (p.foto_variacao) {
    const novo = {};
    for (const [k, valor] of Object.entries(p.foto_variacao)) {
      const chave = k.split('|').filter((par) => !/^modelo=/i.test(par)).join('|');
      if (chave && !novo[chave]) novo[chave] = (Array.isArray(valor) ? valor : [valor]).filter(Boolean).slice(0, 3);
    }
    p.foto_variacao = novo;
  }
  const combinacoesFoto = () => {
    const vistas = new Map();
    for (const v of p.variantes) {
      const chave = chaveFoto(v.valores);
      if (chave && !vistas.has(chave)) vistas.set(chave, p.opcoes.map((o, i) => (ignorarNaFoto(o) ? '' : v.valores[i])).filter(Boolean).join(' · ').replace(/\s*\/\s*/g, ' / '));
    }
    return [...vistas];
  };
  const secaoFotoVariacao = () => {
    const fotos = p.imagens.filter((src) => !src.startsWith('enviando:'));
    const combos = combinacoesFoto();
    if (!combos.length || fotos.length < 2) return '';
    const mapa = p.foto_variacao || {};
    return `<section class="secao">
      <div class="titulo-secao"><h2>Foto de cada variação</h2></div>
      <div class="cartao">
        <p class="nota" style="margin:0 0 4px">Escolha até 3 fotos para cada opção, na ordem em que devem aparecer. Quando o cliente escolhe a opção, a loja mostra só essas fotos (mais a tabela de medidas). Vale para a Básica e a Oversized. Toque de novo para tirar. Sem escolha, aparecem todas as fotos.</p>
        ${combos.map(([chave, rotulo]) => `<div class="foto-variacao">
          <b>${esc(rotulo)}</b>
          <div class="fotos-mini" role="group" aria-label="Foto de ${esc(rotulo)}">${fotos.map((src, i) => `<button type="button" data-foto-var="${esc(chave)}" data-src="${esc(src)}" aria-pressed="${(mapa[chave] || []).includes(src)}" aria-label="Foto ${i + 1}"><img src="${esc(foto(src))}" alt="" loading="lazy"><i class="ordem-foto">${(mapa[chave] || []).indexOf(src) + 1 || ''}</i></button>`).join('')}</div>
        </div>`).join('')}
      </div>
    </section>`;
  };
  const etiquetaEstoque = () => (p.esgotado ? 'produto esgotado' : `${p.variantes.filter((v) => !varianteEsgotada(p, v)).length} de ${p.variantes.length} à venda`);
  const desenhar = () => {
    if (!viva()) return;
    const rolagem = window.scrollY;
    $app.innerHTML = `${cabecalho(ehNovo ? (p.categoria === 'acessorio' ? 'Novo acessório' : 'Nova camisa') : esc(p.nome), { voltar: voltarPara, direita: ehNovo ? '' : `<div class="cab-acoes"><button type="button" class="icone-botao" id="compartilhar-topo" aria-label="Compartilhar peça">${ICONE.compartilhar}</button><a class="icone-botao" href="../#/p/${encodeURIComponent(p.id)}" target="_blank" rel="noopener" aria-label="Ver na loja">${ICONE.olho}</a><button type="button" class="icone-botao perigo" id="apagar-topo" aria-label="Excluir produto">${ICONE.lixo}</button></div>` })}
    <form id="form-produto" class="tela" novalidate>
      <div class="fotos" id="fotos">
        ${p.imagens.map((src, i) => `<div class="foto ${src.startsWith('enviando:') ? 'enviando' : ''}">
          ${src.startsWith('enviando:') ? '' : `<img src="${esc(foto(src))}" alt="Foto ${i + 1}">`}
          ${i === 0 ? '<span class="capa">capa</span>' : `<button type="button" class="principal" data-principal="${i}" aria-label="Usar como capa">★</button>`}
          <button type="button" class="tirar" data-tirar="${i}" aria-label="Tirar foto">×</button></div>`).join('')}
        <button type="button" class="foto-nova" id="add-foto"><b>+</b>Adicionar foto</button>
      </div>
      <p class="nota" style="margin:2px 2px 0">A primeira foto é a capa. Toque na ★ para trocar.</p>
      ${secaoFotoVariacao()}

      <div class="cartao secao">
        <label class="campo" style="margin-top:0"><span>Nome</span><input class="entrada" data-campo="nome" value="${esc(p.nome)}" placeholder="Ex.: Reign in Hell" required></label>
        <div class="duas">
          <label class="campo"><span>Categoria</span><select class="entrada" data-campo="categoria">${Object.entries(NOMES_CATEGORIA).map(([v, n]) => `<option value="${v}" ${p.categoria === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
          <label class="campo"><span>Coleção</span><select class="entrada" data-campo="colecao"><option value="">Loja Brasil</option><option value="europa" ${p.colecao === 'europa' ? 'selected' : ''}>Europe</option></select></label>
        </div>
        ${p.categoria === 'acessorio' ? `<label class="campo"><span>Tipo de acessório</span><select class="entrada" id="subcategoria"><option value="">Sem categoria</option>${categoriasAcessorio().map((c) => `<option value="${esc(c.id)}" ${p.subcategoria === c.id ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}<option value="+">+ Nova categoria…</option></select></label>` : ''}
        <label class="chave" style="margin-top:6px"><span class="rotulo">Mostrar na loja<small>Desligado, o produto fica escondido e ninguém compra.</small></span><input type="checkbox" data-campo="visivel" ${p.oculto ? '' : 'checked'}></label>
        <label class="chave" style="margin-top:6px"><span class="rotulo"><b>Em breve</b><small>Aparece na loja com a tag “Em breve”, mas ninguém compra. Quem deixar o e-mail recebe aviso quando você desligar.</small></span><input type="checkbox" id="em-breve" ${p.em_breve ? 'checked' : ''}></label>
        <label class="chave" style="margin-top:6px"><span class="rotulo"><b>Novidade</b><small>Mostra a tag “Novidade” na loja. Não muda preço nem venda.</small></span><input type="checkbox" id="novidade" ${p.novidade ? 'checked' : ''}></label>
        <label class="chave" style="margin-top:6px"><span class="rotulo"><b>Promoção</b><small>Mostra a tag na loja. Se o preço tiver o “De (riscado)” preenchido, ele aparece riscado ao lado do preço.</small></span><input type="checkbox" id="promocao" ${p.promocao ? 'checked' : ''}></label>
      </div>

      <section class="secao">
        <div class="titulo-secao"><h2>Preço</h2></div>
        <div class="cartao">
          ${misturados ? '<p class="nota" style="margin:0 0 10px">Este produto tinha preços diferentes no mesmo modelo (por cor ou tamanho). Ao salvar, todos ficam com o preço abaixo.</p>' : ''}
          ${Object.entries(precos).map(([g, t]) => `<div class="preco-modelo">
            ${g ? `<h3>${esc(g)}</h3>` : ''}
            <div class="duas">
              <label class="campo" style="margin-top:8px"><span>Preço</span><div class="prefixo"><i>R$</i><input class="entrada" inputmode="decimal" data-preco="${esc(g)}" data-chave="preco" value="${campoDinheiro(t.preco)}"></div></label>
              <label class="campo" style="margin-top:8px"><span>De (riscado)</span><div class="prefixo"><i>R$</i><input class="entrada" inputmode="decimal" data-preco="${esc(g)}" data-chave="preco_de" value="${campoDinheiro(t.preco_de)}" placeholder="—"></div></label>
            </div>
            ${p.colecao !== 'europa' ? '' : `<div class="duas">
              <label class="campo" style="margin-top:8px"><span>Exterior US$</span><div class="prefixo"><i>$</i><input class="entrada" inputmode="decimal" data-preco="${esc(g)}" data-chave="USD" value="${campoDinheiro(t.USD)}"></div></label>
              <label class="campo" style="margin-top:8px"><span>Europa €</span><div class="prefixo"><i>€</i><input class="entrada" inputmode="decimal" data-preco="${esc(g)}" data-chave="EUR" value="${campoDinheiro(t.EUR)}"></div></label>
            </div>`}</div>`).join('')}
        </div>
      </section>

      <section class="secao">
        <div class="titulo-secao"><h2>Opções</h2><button type="button" class="filtro" style="padding:5px 12px" id="add-opcao" ${p.opcoes.length >= 3 ? 'hidden' : ''}>+ opção</button></div>
        <div class="cartao">
          ${p.opcoes.length ? p.opcoes.map((o, i) => `<div class="opcao">
            <div class="opcao-topo"><input class="entrada" data-opcao-nome="${i}" value="${esc(o.nome)}" aria-label="Nome da opção"><button type="button" class="filtro" data-tirar-opcao="${i}">Tirar</button></div>
            <div class="chips">${o.valores.map((v, j) => `<span class="chip">${esc(v)}<button type="button" data-tirar-valor="${i}:${j}" aria-label="Tirar ${esc(v)}">×</button></span>`).join('')}
              <input class="chip-novo" data-novo-valor="${i}" placeholder="+ adicionar" enterkeyhint="done"></div>
          </div>`).join('') : '<p class="nota" style="margin:0">Sem opções (produto único, como uma ecobag).</p>'}
        </div>
      </section>

      ${p.categoria === 'camiseta' && (idxModelo >= 0 ? p.opcoes[idxModelo].valores.some((m) => /oversized/i.test(m)) : /oversized/i.test(p.nome_completo || p.nome || '')) ? `<section class="secao">
        <div class="titulo-secao"><h2>Gramatura</h2></div>
        <div class="cartao">
          <label class="chave" style="padding:2px 0"><span class="rotulo"><b>Oversized em 170 g e 240 g</b><small>O cliente escolhe a gramatura na Oversized off white, marrom e preta, com o mesmo preço. A escolha aparece no pedido.</small></span><input type="checkbox" id="gramaturas" ${p.gramaturas ? 'checked' : ''}></label>
        </div>
      </section>` : ''}

      <section class="secao">
        <div class="titulo-secao"><h2>Estoque</h2><span class="etiqueta" id="etiqueta-estoque">${etiquetaEstoque()}</span></div>
        <div class="cartao">
          <label class="chave esgotado-geral" style="padding:2px 0"><span class="rotulo"><b>Esgotado</b><small>Tira o produto todo de venda, sem mexer nas opções abaixo.</small></span><input type="checkbox" id="esgotado" ${p.esgotado ? 'checked' : ''}></label>
        </div>
        <div class="cartao estoque ${p.esgotado ? 'apagado' : ''}" id="lista-estoque" style="margin-top:10px">
          <div class="estoque-cab"><span>Opção</span><span>Qtd.</span><span>À venda</span></div>
          ${(idxModelo >= 0 ? p.opcoes[idxModelo].valores : ['']).map((modelo) => `${idxModelo >= 0 ? cabecaModelo(modelo) : ''}${p.variantes.map((v, i) => ({ v, i })).filter(({ v }) => idxModelo < 0 || v.valores[idxModelo] === modelo).sort((x, y) => { for (let k = 0; k < p.opcoes.length; k++) { const d = p.opcoes[k].valores.indexOf(x.v.valores[k]) - p.opcoes[k].valores.indexOf(y.v.valores[k]); if (d) return d; } return 0; }).map(({ v, i }) => { const fila = estado.esperas?.[`${p.id}|${v.id}`] || 0; return `<div class="linha-estoque">
            <label class="rotulo" for="disp-${i}">${esc((idxModelo >= 0 ? v.valores.filter((_, j) => j !== idxModelo) : v.valores).join(' · ') || 'Disponível')}${fila ? `<small class="esperando">${fila} ${fila === 1 ? 'pessoa espera · recebe' : 'pessoas esperam · recebem'} e-mail ao ligar</small>` : ''}<small class="zerou" data-zerou="${i}" ${v.estoque === 0 ? '' : 'hidden'}>acabou · esgotada</small></label>
            <input class="entrada qtd" inputmode="numeric" data-qtd="${i}" value="${v.estoque ?? ''}" placeholder="—" aria-label="Quantidade de ${esc(v.valores.join(' ') || 'peças')}">
            <span class="chave"><input type="checkbox" id="disp-${i}" data-estoque="${i}" ${v.disponivel ? 'checked' : ''}></span>
          </div>`; }).join('')}`).join('')}
        </div>
        <p class="nota" style="margin:8px 2px 0">Quantidade em branco: sem controle. Com número, cada venda paga desconta 1 e, no zero, a opção esgota sozinha.</p>
      </section>

      ${p.categoria === 'acessorio' ? `<section class="secao">
        <div class="titulo-secao"><h2>Brinde no checkout</h2></div>
        <div class="cartao">
          <label class="chave" style="padding:2px 0"><span class="rotulo"><b>Mostrar no checkout</b><small>Entra na lista de brindes do checkout para quem compra camiseta, com o preço cheio riscado e o preço com desconto.</small></span><input type="checkbox" id="brinde" ${p.brinde ? 'checked' : ''}></label>
          <div id="brinde-precos" ${p.brinde ? '' : 'hidden'}>
            <div class="duas">
              <label class="campo"><span>Com 1 camiseta</span><div class="prefixo"><i>R$</i><input class="entrada" inputmode="decimal" data-brinde="com1" value="${campoDinheiro(p.brinde?.com1 ?? 5)}"></div></label>
              <label class="campo"><span>Com 2 ou mais</span><div class="prefixo"><i>R$</i><input class="entrada" inputmode="decimal" data-brinde="com2" value="${campoDinheiro(p.brinde?.com2 ?? 0)}"></div></label>
            </div>
            <p class="nota" style="margin:8px 0 0">0 = grátis. Vale para 1 unidade por pedido; a partir de 2 camisetas o preço não muda. Sem camiseta, cobra o preço normal.</p>
            ${p.variantes.length > 1 ? `<div class="brinde-modelos">
              <div class="estoque-cab brinde-cab"><span>Modelo</span><span>1 cam.</span><span>2+</span><span>Mostrar</span></div>
              ${p.variantes.map((v, i) => `<div class="linha-brinde ${v.brinde === false ? 'fora' : ''}" data-linha-brinde="${i}">
                <span class="rotulo">${esc(v.valores.join(' · ') || 'Único')}<small>cheio ${dinheiro(v.preco || 0)}</small></span>
                <div class="prefixo"><i>R$</i><input class="entrada" inputmode="decimal" data-brinde-v="${i}:com1" value="${v.brinde ? campoDinheiro(v.brinde.com1) : ''}" placeholder="${campoDinheiro(p.brinde?.com1 ?? 5)}" aria-label="Preço com 1 camiseta"></div>
                <div class="prefixo"><i>R$</i><input class="entrada" inputmode="decimal" data-brinde-v="${i}:com2" value="${v.brinde ? campoDinheiro(v.brinde.com2) : ''}" placeholder="${campoDinheiro(p.brinde?.com2 ?? 0)}" aria-label="Preço com 2 ou mais"></div>
                <span class="chave"><input type="checkbox" data-brinde-mostrar="${i}" ${v.brinde === false ? '' : 'checked'} aria-label="Mostrar este modelo no checkout"></span>
              </div>`).join('')}
              <p class="nota" style="margin:8px 0 0">No checkout, cada modelo ligado aparece como uma opção, com o preço cheio riscado. Em branco, usa os preços de cima.</p>
            </div>` : ''}
          </div>
        </div>
      </section>` : ''}

      <section class="secao">
        ${idxModelo >= 0 ? p.opcoes[idxModelo].valores.map((modelo) => { const lista = destaquesDoModelo(modelo); return `<div class="titulo-secao" style="margin-top:14px"><h2>Destaques da ${esc(modelo)}</h2><span class="etiqueta">até 4 caixinhas</span></div>
        <div class="cartao destaques">
          ${[0, 1, 2, 3].map((i) => { const d = lista[i] || ['', '']; return `<div class="destaque">
            <span class="num">${i + 1}</span>
            <input class="entrada" data-destaque-m="${esc(modelo)}|${i}|0" value="${esc(d[0])}" maxlength="40" placeholder="Título" aria-label="Título do destaque ${i + 1} da ${esc(modelo)}">
            <input class="entrada" data-destaque-m="${esc(modelo)}|${i}|1" value="${esc(d[1])}" maxlength="140" placeholder="Texto curto" aria-label="Texto do destaque ${i + 1} da ${esc(modelo)}">
          </div>`; }).join('')}
        </div>`; }).join('') : `<div class="titulo-secao"><h2>Destaques</h2><span class="etiqueta">até 4 caixinhas</span></div>
        <div class="cartao destaques">
          ${[0, 1, 2, 3].map((i) => { const d = p.destaques?.[i] || ['', '']; return `<div class="destaque">
            <span class="num">${i + 1}</span>
            <input class="entrada" data-destaque="${i}:0" value="${esc(d[0])}" maxlength="40" placeholder="${['Ex.: Gola canelada', 'Ex.: 750 mL', 'Título', 'Título'][i]}" aria-label="Título do destaque ${i + 1}">
            <input class="entrada" data-destaque="${i}:1" value="${esc(d[1])}" maxlength="140" placeholder="${['Ex.: ribana 2×1 de 2,7 cm', 'Ex.: aço inox, mantém gelado', 'Texto curto', 'Texto curto'][i]}" aria-label="Texto do destaque ${i + 1}">
          </div>`; }).join('')}
        </div>`}
        <p class="nota" style="margin:8px 2px 0">Aparecem em caixinhas na página do produto${idxModelo >= 0 ? ', conforme o modelo que o cliente escolher' : ''}. Deixe em branco o que não usar.</p>
      </section>

      <section class="secao">
        <div class="titulo-secao"><h2>Descrição</h2></div>
        <textarea class="entrada" data-campo="descricao" placeholder="Conte sobre a estampa, o tecido, o caimento.">${esc(p.descricao)}</textarea>
        <label class="campo"><span>Ficha técnica (uma por linha)</span><textarea class="entrada" data-campo="ficha" style="min-height:96px">${esc((p.ficha_tecnica || []).join('\n'))}</textarea></label>
      </section>

      <section class="secao">
        <div class="titulo-secao"><h2>Envio</h2><span class="etiqueta">para o cálculo do frete</span></div>
        <div class="cartao">
          <label class="campo" style="margin-top:0"><span>Peso com embalagem (kg)</span><input class="entrada" inputmode="decimal" data-campo="peso_kg" value="${p.peso_kg}"></label>
          <div class="tres">
            <label class="campo"><span>Altura cm</span><input class="entrada" inputmode="numeric" data-caixa="altura" value="${p.caixa_cm.altura}"></label>
            <label class="campo"><span>Largura cm</span><input class="entrada" inputmode="numeric" data-caixa="largura" value="${p.caixa_cm.largura}"></label>
            <label class="campo"><span>Compr. cm</span><input class="entrada" inputmode="numeric" data-caixa="comprimento" value="${p.caixa_cm.comprimento}"></label>
          </div>
        </div>
      </section>

      ${ehNovo ? '' : '<section class="secao"><button type="button" class="botao perigo largo" id="apagar">${ICONE.lixo} Excluir produto</button><p class="nota">Para tirar da loja por um tempo, prefira desligar “Mostrar na loja”.</p></section>'}
      <div class="rodape-fixo"><button class="botao" id="salvar">${ehNovo ? 'Criar produto' : 'Salvar'}</button></div>
    </form>`;
    window.scrollTo(0, rolagem);
    ligar();
  };

  const numeroDe = (t) => (String(t).trim() === '' ? null : Number(String(t).replace(/\./g, (m, i, s) => (s.includes(',') ? '' : m)).replace(',', '.')));

  const ligar = () => {
    const form = $('#form-produto');
    form.addEventListener('input', () => { mudou = true; });
    $$('[data-campo]').forEach((el) => el.addEventListener('input', () => {
      const campo = el.dataset.campo;
      if (campo === 'visivel') p.oculto = !el.checked;
      else if (campo === 'colecao') { if (el.value) p.colecao = el.value; else delete p.colecao; }
      else if (campo === 'ficha') p.ficha_tecnica = el.value.split('\n').map((l) => l.trim()).filter(Boolean);
      else if (campo === 'peso_kg') p.peso_kg = numeroDe(el.value);
      else p[campo] = el.value;
      if (campo === 'categoria' || campo === 'colecao') desenhar(); // acessório mostra tipo e brinde; só Europe tem euro
    }));
    $$('[data-caixa]').forEach((el) => el.addEventListener('input', () => { p.caixa_cm[el.dataset.caixa] = numeroDe(el.value); }));
    $$('[data-preco]').forEach((el) => el.addEventListener('input', () => { precos[el.dataset.preco][el.dataset.chave] = numeroDe(el.value); }));
    const recontar = () => { $('#etiqueta-estoque').textContent = etiquetaEstoque(); };
    $$('[data-estoque]').forEach((el) => el.addEventListener('change', () => { p.variantes[el.dataset.estoque].disponivel = el.checked; vibrar(); recontar(); }));
    $$('[data-qtd]').forEach((el) => el.addEventListener('input', () => {
      const limpo = el.value.replace(/\D/g, '').slice(0, 6);
      if (limpo !== el.value) el.value = limpo;
      const v = p.variantes[el.dataset.qtd];
      if (limpo === '') delete v.estoque; else v.estoque = Number(limpo);
      $(`[data-zerou="${el.dataset.qtd}"]`).hidden = v.estoque !== 0;
      recontar();
    }));
    $('#em-breve').addEventListener('change', (e) => {
      if (e.target.checked) p.em_breve = true; else delete p.em_breve;
      vibrar();
    });
    $('#novidade').addEventListener('change', (e) => {
      if (e.target.checked) p.novidade = true; else delete p.novidade;
      vibrar();
    });
    $('#promocao').addEventListener('change', (e) => {
      if (e.target.checked) p.promocao = { percentual: 0 }; else delete p.promocao;
      vibrar();
    });
    $('#gramaturas')?.addEventListener('change', (e) => {
      if (e.target.checked) p.gramaturas = true; else delete p.gramaturas;
      vibrar();
    });
    $('#esgotado').addEventListener('change', (e) => {
      if (e.target.checked) p.esgotado = true; else delete p.esgotado;
      $('#lista-estoque').classList.toggle('apagado', !!p.esgotado);
      vibrar(); recontar();
    });
    $('#subcategoria')?.addEventListener('change', async (e) => {
      if (e.target.value !== '+') { if (e.target.value) p.subcategoria = e.target.value; else delete p.subcategoria; return; }
      const criada = await novaCategoria();
      if (criada) { p.subcategoria = criada.id; mudou = true; }
      desenhar();
    });
    $('#brinde')?.addEventListener('change', (e) => {
      if (e.target.checked) p.brinde = { com1: numeroDe($('[data-brinde="com1"]').value) ?? 5, com2: numeroDe($('[data-brinde="com2"]').value) ?? 0 };
      else delete p.brinde;
      $('#brinde-precos').hidden = !p.brinde;
      vibrar();
    });
    $$('[data-brinde]').forEach((el) => el.addEventListener('input', () => {
      if (p.brinde) p.brinde[el.dataset.brinde] = numeroDe(el.value);
      $$(`[data-brinde-v$="${el.dataset.brinde}"]`).forEach((x) => { x.placeholder = el.value || '0,00'; });
    }));
    $$('[data-brinde-mostrar]').forEach((el) => el.addEventListener('change', () => {
      const i = Number(el.dataset.brindeMostrar);
      const v = p.variantes[i];
      if (el.checked) { if (v.brinde === false) lerBrindeDoModelo(i); } else v.brinde = false;
      $(`[data-linha-brinde="${i}"]`).classList.toggle('fora', !el.checked);
      vibrar();
    }));
    const lerBrindeDoModelo = (i) => {
      const v = p.variantes[i];
      const linha = $(`[data-linha-brinde="${i}"]`);
      const c1 = numeroDe(linha.querySelector('[data-brinde-v$=com1]').value);
      const c2 = numeroDe(linha.querySelector('[data-brinde-v$=com2]').value);
      v.brinde = c1 === null && c2 === null ? undefined : { com1: c1 ?? p.brinde?.com1 ?? 0, com2: c2 ?? p.brinde?.com2 ?? 0 };
    };
    $$('[data-brinde-v]').forEach((el) => el.addEventListener('input', () => {
      const i = Number(el.dataset.brindeV.split(':')[0]);
      if (p.variantes[i].brinde !== false) lerBrindeDoModelo(i);
    }));
    $$('[data-destaque-m]').forEach((el) => el.addEventListener('input', () => {
      const [modelo, i, j] = el.dataset.destaqueM.split('|');
      const lista = destaquesDoModelo(modelo);
      while (lista.length <= Number(i)) lista.push(['', '']);
      lista[Number(i)][Number(j)] = el.value;
    }));
    $$('[data-cor]').forEach((b) => b.addEventListener('click', () => {
      const [modelo, cor] = b.dataset.cor.split('|');
      const iCor = p.opcoes.findIndex((o) => o.nome.toLowerCase() === 'cor');
      alternarCorNoModelo(p, idxModelo, modelo, iCor, cor, b.getAttribute('aria-pressed') !== 'true');
      mudou = true;
      vibrar();
      desenhar();
    }));
    $$('[data-destaque]').forEach((el) => el.addEventListener('input', () => {
      const [i, j] = el.dataset.destaque.split(':').map(Number);
      p.destaques = [0, 1, 2, 3].map((k) => p.destaques?.[k] ? [...p.destaques[k]] : ['', '']);
      p.destaques[i][j] = el.value;
    }));
    $$('[data-opcao-nome]').forEach((el) => el.addEventListener('change', () => {
      p.opcoes[el.dataset.opcaoNome].nome = el.value.trim() || 'Opção';
      precos = { ...precosAtuais(p), ...precos };
      desenhar();
    }));
    $$('[data-novo-valor]').forEach((el) => {
      const adicionar = () => {
        const valor = el.value.trim();
        const o = p.opcoes[el.dataset.novoValor];
        if (!valor || o.valores.includes(valor)) { el.value = ''; return; }
        o.valores.push(valor);
        refazerVariantes(p);
        completarPrecos(p, precos);
        mudou = true;
        desenhar();
        $(`[data-novo-valor="${el.dataset.novoValor}"]`).focus();
      };
      el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); adicionar(); } });
      el.addEventListener('blur', () => { if (el.value.trim()) adicionar(); });
    });
    $$('[data-tirar-valor]').forEach((b) => b.addEventListener('click', () => {
      const [i, j] = b.dataset.tirarValor.split(':').map(Number);
      if (p.opcoes[i].valores.length === 1) { avisar('Para tirar o último valor, tire a opção inteira.', true); return; }
      p.opcoes[i].valores.splice(j, 1);
      refazerVariantes(p);
      mudou = true;
      desenhar();
    }));
    $$('[data-tirar-opcao]').forEach((b) => b.addEventListener('click', () => {
      p.opcoes.splice(Number(b.dataset.tirarOpcao), 1);
      p.variantes = [];
      refazerVariantes(p);
      const primeiro = Object.values(precos)[0];
      precos = {};
      for (const g of gruposDePreco(p)) precos[g] = { ...primeiro };
      mudou = true;
      desenhar();
    }));
    $('#add-opcao')?.addEventListener('click', async () => {
      const resposta = await perguntar({ titulo: 'Nova opção', campos: [{ rotulo: 'Nome da opção', exemplo: 'Cor, Tamanho ou Modelo' }, { rotulo: 'Primeiro valor', exemplo: 'Preta' }], sim: 'Adicionar' });
      if (!resposta) return;
      const [nome, valor] = resposta;
      if (p.opcoes.some((o) => o.nome.toLowerCase() === nome.toLowerCase())) { avisar('Já existe uma opção com esse nome.', true); return; }
      p.opcoes.push({ nome, valores: [valor] });
      refazerVariantes(p);
      precos = { ...precosAtuais(p), ...precos };
      completarPrecos(p, precos);
      mudou = true;
      desenhar();
    });
    $('#add-foto').addEventListener('click', async () => {
      const arquivos = await escolherFotos(true);
      for (const arquivo of arquivos) {
        const marca = `enviando:${Math.random()}`;
        p.imagens.push(marca);
        desenhar();
        try {
          const reduzida = await reduzirFoto(arquivo);
          const url = await api.enviarImagem(reduzida);
          // Versão pequena para a vitrine e o carrinho (abre bem mais rápido no 4G). Se falhar, a loja usa a grande.
          try { await api.enviarMiniatura(url, await reduzirFoto(reduzida, 640)); } catch { /* segue com a grande */ }
          p.imagens[p.imagens.indexOf(marca)] = url;
          if (p.imagens[0] === url) p.miniatura = url;
          mudou = true;
        } catch (erro) {
          p.imagens.splice(p.imagens.indexOf(marca), 1);
          avisar(erro.message, true);
        }
        desenhar();
      }
    });
    $$('[data-foto-var]').forEach((b) => b.addEventListener('click', () => {
      const { fotoVar: chave, src } = b.dataset;
      p.foto_variacao = { ...(p.foto_variacao || {}) };
      const lista = [...(p.foto_variacao[chave] || [])];
      if (lista.includes(src)) lista.splice(lista.indexOf(src), 1);
      else if (lista.length >= 3) { avisar('Até 3 fotos por opção. Toque numa marcada para tirar.', true); return; }
      else lista.push(src);
      if (lista.length) p.foto_variacao[chave] = lista; else delete p.foto_variacao[chave];
      $$('[data-foto-var]').forEach((x) => {
        if (x.dataset.fotoVar !== chave) return;
        const n = lista.indexOf(x.dataset.src) + 1;
        x.setAttribute('aria-pressed', String(n > 0));
        x.querySelector('.ordem-foto').textContent = n || '';
      });
      mudou = true;
      vibrar();
    }));
    $$('[data-tirar]').forEach((b) => b.addEventListener('click', () => {
      p.imagens.splice(Number(b.dataset.tirar), 1);
      p.miniatura = p.imagens[0] || '';
      mudou = true;
      desenhar();
    }));
    $$('[data-principal]').forEach((b) => b.addEventListener('click', () => {
      const [escolhida] = p.imagens.splice(Number(b.dataset.principal), 1);
      p.imagens.unshift(escolhida);
      p.miniatura = escolhida;
      mudou = true;
      vibrar();
      desenhar();
    }));
    const excluirEste = async (e) => {
      if (!(await excluirProduto(p, e.currentTarget))) return;
      mudou = false;
      location.hash = '#/produtos';
    };
    $('#apagar')?.addEventListener('click', excluirEste);
    $('#apagar-topo')?.addEventListener('click', excluirEste);
    $('#compartilhar-topo')?.addEventListener('click', () => compartilharPeca(p));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (p.imagens.some((s) => s.startsWith('enviando:'))) { avisar('Espere as fotos terminarem de enviar.', true); return; }
      if (!p.nome.trim()) { avisar('Dê um nome ao produto.', true); $('[data-campo="nome"]').focus(); return; }
      if (Object.values(precos).some((t) => !(t.preco > 0))) { avisar('Preencha o preço.', true); return; }
      if (p.brinde && [p.brinde.com1, p.brinde.com2].some((n) => n !== null && !(n >= 0))) { avisar('Confira os preços do brinde.', true); return; }
      if (p.brinde) p.brinde = { com1: p.brinde.com1 ?? 0, com2: p.brinde.com2 ?? 0 };
      aplicarPrecos(p, precos);
      const envio = structuredClone(p);
      delete envio._precoPor;
      envio.destaques = (p.destaques || []).map(([t, x]) => [t.trim(), x.trim()]).filter(([t, x]) => t || x);
      if (idxModelo >= 0) {
        envio.destaques_por_modelo = Object.fromEntries(p.opcoes[idxModelo].valores.map((m) => [m, destaquesDoModelo(m).map(([t, x]) => [t.trim(), x.trim()]).filter(([t, x]) => t || x)]));
      } else delete envio.destaques_por_modelo;
      if (envio.categoria !== 'acessorio') { delete envio.brinde; delete envio.subcategoria; }
      if (!envio.brinde || envio.variantes.length < 2) envio.variantes.forEach((v) => { v.brinde = undefined; });
      delete envio.precosPorModelo;
      if (!envio.miniatura || !envio.imagens.includes(envio.miniatura)) envio.miniatura = envio.imagens[0] || '';
      if (envio.foto_variacao) {
        const validas = new Set(envio.variantes.map((v) => chaveFoto(v.valores)));
        envio.foto_variacao = Object.fromEntries(Object.entries(envio.foto_variacao)
          .map(([k, lista]) => [k, (Array.isArray(lista) ? lista : [lista]).filter((src) => envio.imagens.includes(src))])
          .filter(([k, lista]) => validas.has(k) && lista.length));
      }
      if (ehNovo && !envio.nome_completo) envio.nome_completo = `${NOMES_CATEGORIA[envio.categoria]} • ${envio.nome.trim()}`;
      const base = slug(envio.nome);
      const idFinal = ehNovo ? (base.startsWith(envio.categoria) ? base : `${envio.categoria}-${base}`) : p.id;
      const resposta = await tentar(() => api.salvarProduto(idFinal, envio), $('#salvar'));
      if (!resposta) return;
      const salvo = resposta.produto;
      if (resposta.avisados) estado.esperas = await api.esperas().catch(() => estado.esperas);
      const i = estado.catalogo.produtos.findIndex((x) => x.id === salvo.id);
      if (i >= 0) estado.catalogo.produtos[i] = salvo; else estado.catalogo.produtos.unshift(salvo);
      mudou = false;
      vibrar();
      avisar(ehNovo ? (salvo.oculto ? 'Produto criado. Está escondido: ligue “Mostrar na loja” quando quiser vender.' : 'Produto criado. Já está na loja.') : resposta.pendentes ? `Salvo. ${resposta.pendentes} ${resposta.pendentes === 1 ? 'pessoa espera' : 'pessoas esperam'} o aviso, mas o e-mail não saiu (o envio de e-mails ainda não está ligado). Ela${resposta.pendentes === 1 ? '' : 's'} continua${resposta.pendentes === 1 ? '' : 'm'} na lista.` : resposta.avisados ? `Salvo. ${resposta.avisados} ${resposta.avisados === 1 ? 'pessoa recebeu' : 'pessoas receberam'} o aviso de que voltou ao estoque.` : 'Salvo. A loja atualiza em até 1 minuto.');
      if (ehNovo) location.hash = `#/produtos/${encodeURIComponent(salvo.id)}`;
      else { Object.assign(p, structuredClone(salvo)); precos = precosAtuais(p); desenhar(); }
    });
  };

  avisoAoSair(() => mudou);
  desenhar();
}

// Pergunta antes de sair de uma tela com alterações não salvas.
let perguntaAoSair = null;
function avisoAoSair(temMudanca) { perguntaAoSair = temMudanca; }
window.addEventListener('beforeunload', (e) => { if (perguntaAoSair?.()) e.preventDefault(); });

// ---------- acessos ----------

// "Ponte Nova-MG", "Lisboa, Portugal"; local do cadastro ganha "(cadastro)"; sem local: "local não registrado".
function textoDoLocal(local, pais) {
  if (!local?.cidade) {
    const p = pais && pais !== '??' ? NOMES_PAIS[pais] || pais : '';
    return p ? `${p} · cidade não registrada` : 'local não registrado';
  }
  const lugar = local.pais && local.pais !== 'BR'
    ? `${local.cidade}, ${NOMES_PAIS[local.pais] || local.pais}`
    : `${local.cidade}${local.regiao ? `-${local.regiao}` : ''}`;
  return local.de === 'visita' ? lugar : `${lugar} (do cadastro)`;
}

const NOMES_PAIS = { BR: 'Brasil', PT: 'Portugal', US: 'Estados Unidos', DE: 'Alemanha', ES: 'Espanha', FR: 'França', GB: 'Reino Unido', DK: 'Dinamarca', AR: 'Argentina', IT: 'Itália', '??': 'Desconhecido' };
const NOMES_ORIGEM = { direto: 'Direto (link ou digitou)', instagram: 'Instagram', google: 'Google', whatsapp: 'WhatsApp', tiktok: 'TikTok', facebook: 'Facebook', youtube: 'YouTube', 'x/twitter': 'X / Twitter', bing: 'Bing', pinterest: 'Pinterest' };

function nomeDaPagina(caminho) {
  if (caminho === '/' || caminho === '') return 'Página inicial';
  if (caminho.startsWith('/p/')) {
    const p = estado.catalogo?.produtos.find((x) => x.id === caminho.slice(3));
    return p ? p.nome : caminho.slice(3);
  }
  if (caminho.startsWith('/c/')) return nomeDaLista(caminho);
  const fixas = { '/carrinho': 'Carrinho', '/checkout': 'Finalizar compra', '/obrigado': 'Compra concluída', '/eu-collection': 'Europe Collection', '/sobre': 'Sobre', '/trocas': 'Trocas e envio', '/privacidade': 'Privacidade', '/conta': 'Minha conta' };
  return fixas[caminho] || caminho;
}

// Listas da loja: "/c/acessorio?sub=copos&pagina=2" vira "Lista de acessórios · Copos · página 2".
// Visitas antigas não guardavam a aba nem a página, então aparecem só como "Lista de acessórios".
const LISTAS = { camiseta: 'camisetas', moletom: 'moletons', 'manga-longa': 'manga longa', acessorio: 'acessórios' };
function nomeDaLista(caminho) {
  const [base, query = ''] = caminho.split('?');
  const cat = base.slice(3);
  const params = new URLSearchParams(query);
  const partes = [`Lista de ${LISTAS[cat] || cat}`];
  const sub = params.get('sub');
  if (sub) partes.push(categoriasAcessorio().find((c) => c.id === sub)?.nome || sub);
  if (Number(params.get('pagina')) > 1) partes.push(`página ${Number(params.get('pagina'))}`);
  return partes.join(' · ');
}

function ranking(lista, nome, valor = (x) => x.pessoas) {
  const maior = Math.max(...lista.map(valor), 1);
  return `<ul class="ranking">${lista.map((x) => `<li style="--p:${(valor(x) / maior) * 100}%"><span>${esc(nome(x))}</span><b>${numeroBr(valor(x))}</b></li>`).join('')}</ul>`;
}

// Caminho de cada visita: "Início → Reign in Hell → Carrinho → Comprou".
const haQuanto = (ms, agora = Date.now()) => {
  const min = Math.round((agora - ms) / 60000);
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h} h`;
  return new Date(ms).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
};
const horaCurta = (ms) => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

function rotuloDoPasso(passo) {
  if (passo.tipo === 'carrinho') return `Pôs no carrinho: ${nomeDaPagina(passo.pagina)}`;
  if (passo.tipo === 'checkout') return 'Foi pagar';
  if (passo.tipo === 'compra') return 'Comprou';
  return nomeDaPagina(passo.pagina);
}

const numeroVisitante = (n) => String(n).padStart(4, '0');
const estaOnline = (v, agora) => v.online ?? agora - v.fim < 35000;
function duracao(ms) {
  const seg = Math.round(ms / 1000);
  if (seg < 60) return `${seg} s`;
  const min = Math.round(seg / 60);
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${min % 60 ? `${min % 60} min` : ''}`.trim();
}
function quemE(v) {
  if (!v.numero) return 'Visitante sem número';
  return `Visitante ${numeroVisitante(v.numero)}${v.nome ? ` · ${esc(v.nome)}` : ''}`;
}

// Mesma página duas vezes seguidas (recarregou, trocou de idioma, ou visita antiga sem a aba
// guardada) vira um passo só, somando o tempo.
function juntarRepetidos(passos) {
  return passos.reduce((lista, p) => {
    const ultimo = lista[lista.length - 1];
    if (ultimo && p.tipo === 'pagina' && ultimo.tipo === 'pagina' && ultimo.pagina === p.pagina) {
      lista[lista.length - 1] = { ...ultimo, tempo: ultimo.tempo != null || p.tempo != null ? (ultimo.tempo || 0) + (p.tempo || 0) : null };
    } else lista.push(p);
    return lista;
  }, []);
}

function linhaDoTempo(v) {
  return `<ol class="linha-tempo">${juntarRepetidos(v.passos).map((p) => `<li class="${p.tipo !== 'pagina' ? 'feito' : ''}">${esc(rotuloDoPasso(p))}<small>${horaCurta(p.quando)}${p.tempo != null ? ` · ficou ${duracao(p.tempo)}` : ''}</small></li>`).join('')}</ol>`;
}

function etapaDaVisita(v) {
  return v.comprou ? '<span class="pilula enviado">comprou</span>'
    : v.passos.some((p) => p.tipo === 'checkout') ? '<span class="pilula aguardando">foi pagar</span>'
      : v.passos.some((p) => p.tipo === 'carrinho') ? '<span class="pilula pago">carrinho</span>' : '';
}

function cartaoVisita(v, agora) {
  const online = estaOnline(v, agora);
  return `<details class="visita ${online ? 'online' : ''}">
    <summary>
      <div class="visita-topo">
        <span class="visita-quem">${online ? '<i class="ponto" aria-label="Na loja agora"></i>' : ''}${quemE(v)}</span>
        <span class="visita-quando">${online ? 'na loja agora' : haQuanto(v.fim, agora)}</span>
      </div>
      ${online && v.paginaAtual ? `<div class="visita-agora">Vendo agora: <b>${esc(nomeDaPagina(v.paginaAtual))}</b></div>` : ''}
      <div class="visita-meta">${esc(v.aparelho ? v.aparelho[0].toUpperCase() + v.aparelho.slice(1) : 'Aparelho')} · <span class="local${v.local ? '' : ' sem'}">📍 ${esc(textoDoLocal(v.local, v.pais))}</span> · veio ${v.origem === 'direto' ? 'direto' : `do ${esc(NOMES_ORIGEM[v.origem] || v.origem)}`}${v.voltas > 1 ? ` · ${v.voltas}ª visita` : ''} · ${duracao(Math.max(1000, v.fim - v.inicio))} ${etapaDaVisita(v)}</div>
      <div class="trilha">${juntarRepetidos(v.passos).slice(-6).map((p) => `<span class="${p.tipo !== 'pagina' ? `marco ${p.tipo}` : ''}">${esc(rotuloDoPasso(p))}</span>`).join('<b aria-hidden="true">→</b>')}</div>
    </summary>
    ${linhaDoTempo(v)}
    ${v.numero ? `<a class="botao claro largo" href="#/acessos/visitante/${v.numero}">Ver todo o histórico${v.nome ? ` de ${esc(v.nome.split(' ')[0])}` : ''}</a>` : '<p class="nota">Esta pessoa não aceitou o contador fixo, então cada visita dela aparece separada.</p>'}
  </details>`;
}

async function telaVisitante(numero) {
  const viva = presa();
  $app.innerHTML = cabecalho('Visitante', { voltar: '#/acessos/visitantes' }) + carregando(3);
  const h = await tentar(() => api.visitante(numero));
  if (!viva()) return;
  if (!h) { $app.innerHTML = `${cabecalho('Visitante', { voltar: '#/acessos/visitantes' })}<div class="vazio tela"><strong>Não encontrado</strong>Esse visitante não existe ou o histórico já foi apagado (guardamos 90 dias).</div>`; return; }
  const agora = h.agora || Date.now();
  const online = h.visitas.find((v) => estaOnline(v, agora));
  const paginas = h.visitas.reduce((n, v) => n + v.passos.filter((p) => p.tipo === 'pagina').length, 0);
  const compras = h.visitas.filter((v) => v.comprou).length;
  const titulo = h.nome ? esc(h.nome) : `Visitante ${numeroVisitante(h.numero)}`;
  $app.innerHTML = `${cabecalho(titulo, { voltar: '#/acessos/visitantes', direita: online ? '<span class="ao-vivo">na loja agora</span>' : '' })}
  <div class="tela">
    <p class="nota" style="margin:-4px 2px 14px">${h.nome ? `Visitante ${numeroVisitante(h.numero)} · ${esc(h.email || '')} · cliente cadastrado` : `Visitante ${numeroVisitante(h.numero)} · sem cadastro (o nome aparece se a pessoa criar conta na loja)`}</p>
    ${online?.paginaAtual ? `<div class="cartao visita-agora grande">Vendo agora: <b>${esc(nomeDaPagina(online.paginaAtual))}</b></div>` : ''}
    <div class="kpis">
      <div class="kpi"><span class="etiqueta">Visitas</span><div class="valor">${numeroBr(h.visitas.length)}</div></div>
      <div class="kpi"><span class="etiqueta">Tempo na loja</span><div class="valor">${duracao(h.tempoTotal)}</div></div>
      <div class="kpi"><span class="etiqueta">Páginas</span><div class="valor">${numeroBr(paginas)}</div></div>
      <div class="kpi"><span class="etiqueta">Compras</span><div class="valor">${numeroBr(compras)}</div></div>
    </div>
    <p class="local-visitante">📍 ${esc(textoDoLocal(h.local, h.visitas.find((x) => x.pais && x.pais !== '??')?.pais))}</p>
    <p class="nota" style="margin:2px 2px 18px">Primeira visita ${new Date(h.primeira).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' })} · última ${haQuanto(h.ultima, agora)}</p>
    <section class="secao"><div class="titulo-secao"><h2>Passo a passo</h2></div>
    ${h.visitas.map((v, i) => `<details class="visita ${estaOnline(v, agora) ? 'online' : ''}" ${i === 0 ? 'open' : ''}>
      <summary>
        <div class="visita-topo"><span class="visita-quem">${estaOnline(v, agora) ? '<i class="ponto"></i>' : ''}${new Date(v.inicio).toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' })}, ${horaCurta(v.inicio)}</span><span class="visita-quando">${duracao(Math.max(1000, v.fim - v.inicio))}</span></div>
        <div class="visita-meta">${esc(v.aparelho ? v.aparelho[0].toUpperCase() + v.aparelho.slice(1) : 'Aparelho')} · ${esc(textoDoLocal(v.local, v.pais))} · veio ${v.origem === 'direto' ? 'direto' : `do ${esc(NOMES_ORIGEM[v.origem] || v.origem)}`} · ${v.passos.length} ${v.passos.length === 1 ? 'passo' : 'passos'} ${etapaDaVisita(v)}</div>
      </summary>
      ${linhaDoTempo(v)}
    </details>`).join('')}
    </section>
  </div>`;
}

async function telaVisitantes() {
  const viva = presa();
  $app.innerHTML = cabecalho('Visitantes', { voltar: '#/acessos' }) + carregando(5);
  const r = await tentar(() => api.visitantes());
  if (!viva() || !r) return;
  const agora = r.agora || Date.now();
  const cadastrados = r.visitantes.filter((v) => v.nome).length;
  $app.innerHTML = `${cabecalho('Visitantes', { voltar: '#/acessos' })}
  <div class="tela">
    <div class="periodo" role="group" aria-label="Filtro"><button data-filtro="todos" aria-pressed="true">Todos (${r.visitantes.length})</button><button data-filtro="cadastro" aria-pressed="false">Cadastrados (${cadastrados})</button></div>
    ${r.visitantes.length ? `<ul class="lista-visitantes">${r.visitantes.map((v) => `<li data-cadastro="${v.nome ? 'sim' : 'nao'}"><a href="#/acessos/visitante/${v.numero}">
      <span class="numero-visitante">${numeroVisitante(v.numero)}</span>
      <span class="quem"><strong>${v.nome ? esc(v.nome) : 'Sem cadastro'}</strong><small>📍 ${esc(textoDoLocal(v.local, v.pais))}</small><small>${v.visitas} ${v.visitas === 1 ? 'visita' : 'visitas'} · última ${haQuanto(v.ultima, agora)}</small></span>
      ${agora - v.ultima < 60000 ? '<span class="ao-vivo">agora</span>' : v.compras ? `<span class="pilula enviado">${v.compras} ${v.compras === 1 ? 'compra' : 'compras'}</span>` : ''}
    </a></li>`).join('')}</ul>` : '<div class="cartao vazio"><strong>Ninguém com número ainda</strong>O número fixo aparece para quem toca em “Ok” no aviso de privacidade da loja.</div>'}
    <p class="nota" style="margin-top:16px">Cada navegador ganha um número fixo. O nome só aparece quando a pessoa cria conta ou entra na loja. A cidade vem da visita (desde 13/12/2026) ou, nas visitas antigas, do cadastro ou do pedido.</p>
  </div>`;
  $$('[data-filtro]').forEach((b) => b.addEventListener('click', () => {
    $$('[data-filtro]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    $$('.lista-visitantes li').forEach((li) => { li.hidden = b.dataset.filtro === 'cadastro' && li.dataset.cadastro !== 'sim'; });
  }));
}

async function desenharAoVivo(viva) {
  const alvo = $('#ao-vivo');
  if (!alvo) return;
  const r = await api.caminhos(24).catch(() => null);
  if (!viva() || !r || !$('#ao-vivo')) return;
  if (!r.ativo) { alvo.innerHTML = '<p class="nota">O contador de acessos ainda não está ligado.</p>'; return; }
  const agora = r.agora || Date.now();
  const naLoja = r.visitas.filter((v) => estaOnline(v, agora)).length;
  const abertos = new Set($$('#ao-vivo details[open]').map((d) => d.dataset.id));
  alvo.innerHTML = `
    <div class="titulo-secao"><h2>Agora na loja</h2><span class="ao-vivo">${naLoja} ${naLoja === 1 ? 'pessoa' : 'pessoas'}</span></div>
    <a class="botao claro largo" href="#/acessos/visitantes" style="margin-bottom:12px">Todos os visitantes e históricos</a>
    ${r.visitas.length ? r.visitas.map((v) => cartaoVisita(v, agora)).join('') : '<div class="cartao vazio"><strong>Ninguém nas últimas 24 horas</strong>Quando alguém entrar, aparece aqui na hora.</div>'}
    <p class="nota">Últimas 24 horas. Toque numa visita para ver cada passo. Atualiza sozinho, na hora em que alguém entra, sai ou troca de página.</p>`;
  $$('#ao-vivo details').forEach((d, i) => { d.dataset.id = r.visitas[i].id; if (abertos.has(d.dataset.id)) d.open = true; });
  $$('a[data-aba="acessos"]', $abas).forEach((a) => a.toggleAttribute('data-ao-vivo', naLoja > 0));
}

// Tempo real sem custo: a cada 3 s o app faz uma pergunta leve ("mudou alguma coisa?").
// Só quando muda (alguém entrou, saiu ou trocou de página) ele recarrega a lista completa.
let relogioAgora = null;
function vigiarAgora(viva, aoMudar) {
  clearInterval(relogioAgora);
  let ultimaMarca = null;
  let ocupado = false;
  const olhar = async () => {
    if (!viva()) { clearInterval(relogioAgora); return; }
    if (document.visibilityState !== 'visible' || ocupado) return;
    ocupado = true;
    try {
      const r = await api.agora().catch(() => null);
      if (r && viva() && r.marca !== ultimaMarca) { ultimaMarca = r.marca; await aoMudar(r); }
    } finally { ocupado = false; }
  };
  relogioAgora = setInterval(olhar, 3000);
  document.addEventListener('visibilitychange', olhar);
  olhar();
}

function acompanharAoVivo(viva) {
  let primeira = true;
  vigiarAgora(viva, async () => {
    if (primeira) { primeira = false; return; } // a tela já desenhou a lista ao abrir
    await desenharAoVivo(viva);
  });
  desenharAoVivo(viva);
  // Também redesenha a cada 30 s para o "há X min" andar.
  const relogio = setInterval(() => { if (!viva()) clearInterval(relogio); else if (document.visibilityState === 'visible') desenharAoVivo(viva); }, 30000);
}

async function telaAcessos() {
  const viva = presa();
  $app.innerHTML = cabecalho('Acessos') + carregando(4);
  garantirCatalogo().catch(() => {});
  const a = await tentar(() => api.acessos(estado.diasAcessos));
  if (!a) return;
  if (!viva()) return;
  if (!a.ativo) {
    $app.innerHTML = `${cabecalho('Acessos')}<div class="vazio tela"><strong>Contador desligado</strong>Para ver visitas, crie o banco grátis de acessos (D1) no Cloudflare. O passo a passo está no README da loja.</div>`;
    return;
  }
  const maior = Math.max(...a.porDia.map((d) => d.pessoas), 1);
  const f = a.funil;
  const pct = (n) => (f.visitaram ? `${((n / f.visitaram) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%` : '0%');
  const etapas = [['Visitaram a loja', f.visitaram], ['Viram um produto', f.viram_produto], ['Puseram no carrinho', f.carrinho], ['Foram pagar', f.checkout], ['Compraram', f.compraram]];
  const passo = Math.max(1, Math.ceil(a.porDia.length / 7));
  $app.innerHTML = `${cabecalho('Acessos', { direita: `<span class="ao-vivo">${a.agora} agora</span>` })}
  <div class="tela">
    <div class="periodo" role="group" aria-label="Período">${[[1, 'Hoje'], [7, '7 dias'], [30, '30 dias']].map(([d, n]) => `<button data-dias="${d}" aria-pressed="${d === estado.diasAcessos}">${n}</button>`).join('')}</div>
    ${a.demonstracao ? '<p class="nota" style="margin:-4px 2px 12px">Números de exemplo. Os de verdade aparecem quando a loja estiver no ar.</p>' : ''}
    <section id="ao-vivo" class="secao" style="margin:0 0 22px"><div class="carregando"></div></section>
    <div class="kpis">
      <div class="kpi"><span class="etiqueta">Visitantes</span><div class="valor">${numeroBr(a.totais.pessoas)}</div></div>
      <div class="kpi"><span class="etiqueta">Páginas vistas</span><div class="valor">${numeroBr(a.totais.paginas)}</div></div>
      <div class="kpi destaque"><span class="etiqueta">Conversão</span><div><div class="valor">${pct(f.compraram)}</div><div class="sub">de cada 100 visitantes, ${f.visitaram ? ((f.compraram / f.visitaram) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : 0} compraram</div></div></div>
    </div>
    ${a.porDia.length > 1 ? `<section class="secao cartao">
      <div class="titulo-secao" style="margin:0"><h2>Visitantes por dia</h2></div>
      <div class="barras" role="img" aria-label="Visitantes por dia">${a.porDia.map((d, i) => `<span tabindex="0" class="${i === a.porDia.length - 1 ? 'hoje' : ''}" style="height:${(d.pessoas / maior) * 100}%;animation-delay:${i * 15}ms" data-rotulo="${d.dia.slice(8)}/${d.dia.slice(5, 7)} · ${d.pessoas}"></span>`).join('')}</div>
      <div class="eixo">${a.porDia.filter((_, i) => i % passo === 0).map((d) => `<span>${d.dia.slice(8)}/${d.dia.slice(5, 7)}</span>`).join('')}</div>
    </section>` : ''}
    <section class="secao"><div class="titulo-secao"><h2>Caminho até a compra</h2></div>
      <div class="cartao"><ul class="ranking funil">${etapas.map(([n, v]) => `<li style="--p:${f.visitaram ? (v / f.visitaram) * 100 : 0}%"><span>${n}</span><b>${numeroBr(v)}<small>${pct(v)}</small></b></li>`).join('')}</ul></div>
    </section>
    <section class="secao"><div class="titulo-secao"><h2>De onde vieram</h2></div><div class="cartao">${a.origens.length ? ranking(a.origens, (x) => NOMES_ORIGEM[x.nome] || x.nome) : '<p class="nota">Sem dados ainda.</p>'}</div></section>
    <section class="secao"><div class="titulo-secao"><h2>Mais vistos</h2><span class="etiqueta">vezes</span></div><div class="cartao">${a.paginas.length ? ranking(a.paginas, (x) => nomeDaPagina(x.nome), (x) => x.vezes) : '<p class="nota">Sem dados ainda.</p>'}</div></section>
    <section class="secao"><div class="titulo-secao"><h2>Cidades</h2><span class="etiqueta">pessoas</span></div><div class="cartao">${(a.cidades || []).length ? ranking(a.cidades, (x) => x.nome) : '<p class="nota">Ainda sem cidades no período.</p>'}${a.semCidade ? `<p class="nota" style="margin:10px 4px 2px">${numeroBr(a.semCidade)} ${a.semCidade === 1 ? 'pessoa' : 'pessoas'} sem cidade: as visitas de antes de 13/12/2026 só guardaram o país. Quem tem conta ou comprou aparece com a cidade do cadastro na lista de visitantes.</p>` : ''}</div></section>
    <div class="duas secao" style="align-items:start">
      <section><div class="titulo-secao"><h2>Países</h2></div><div class="cartao" style="padding:10px">${ranking(a.paises, (x) => NOMES_PAIS[x.nome] || x.nome)}</div></section>
      <section><div class="titulo-secao"><h2>Aparelho</h2></div><div class="cartao" style="padding:10px">${ranking(a.aparelhos, (x) => x.nome[0].toUpperCase() + x.nome.slice(1))}</div></section>
    </div>
    <p class="nota" style="margin-top:18px">Não guardamos IP. Todo visitante ganha um número fixo sorteado no navegador (0001, 0002…), com cidade e país da visita (desde 13/12/2026). O nome só aparece se a pessoa criar conta. Só fica de fora quem pedir na página de Privacidade. O histórico é apagado depois de 90 dias.</p>
  </div>`;
  acompanharAoVivo(viva);
  $$('[data-dias]').forEach((b) => b.addEventListener('click', () => { estado.diasAcessos = Number(b.dataset.dias); vibrar(); telaAcessos(); }));
}

// ---------- ajustes ----------

// ---------- Widget da Tela de Início (Scriptable) ----------

async function scriptDoWidget(token) {
  const modelo = await (await fetch('widget-scriptable.js', { cache: 'no-store' })).text();
  const painel = new URL('./', location.href).href;
  return modelo.replace('__API__', enderecoApi() || location.origin).replace('__CODIGO__', token).replace('__PAINEL__', painel);
}

async function telaWidget() {
  const viva = presa();
  $app.innerHTML = cabecalho('Widget do iPhone', { voltar: '#/ajustes' }) + carregando(2);
  const r = await tentar(() => api.widget());
  if (!viva() || !r) return;
  let token = r.token;
  $app.innerHTML = `${cabecalho('Widget do iPhone', { voltar: '#/ajustes' })}
  <div class="tela">
    <section class="cartao">
      <p class="nota" style="margin-top:0">Mostra na Tela de Início a receita, as visitas, o ticket médio, a taxa de conversão e as vendas, igual ao da Nuvemshop, na cor da sua marca. Usa o app grátis <b>Scriptable</b>.</p>
      <ol class="passos-widget">
        <li>Instale o <a href="https://apps.apple.com/app/scriptable/id1405459188" target="_blank" rel="noopener">Scriptable</a> na App Store (grátis).</li>
        <li>Toque em <b>Copiar código do widget</b> aqui embaixo.</li>
        <li>No Scriptable, toque no <b>+</b>, cole o código, toque no nome lá em cima e chame de <b>Paranoia</b>. Toque em <b>OK</b>.</li>
        <li>Na Tela de Início, segure num espaço vazio, toque em <b>Editar</b> &gt; <b>Adicionar widget</b> &gt; <b>Scriptable</b> e escolha o tamanho médio.</li>
        <li>Segure o widget, toque em <b>Editar widget</b> e em <b>Script</b> escolha <b>Paranoia</b>. Em <b>Parameter</b>, deixe vazio para ver o dia de hoje, ou escreva <b>7</b> ou <b>30</b> para os últimos dias.</li>
      </ol>
      <button class="botao largo" id="copiar-widget">Copiar código do widget</button>
    </section>
    <section class="secao cartao">
      <div class="titulo-secao" style="margin:0"><h2>Segurança</h2></div>
      <p class="nota">O código só deixa ver esses números, não mexe em nada da loja. Se você perder o celular, gere um código novo: o antigo para de funcionar e é só copiar e colar de novo no Scriptable.</p>
      <button class="botao claro largo" id="novo-widget">Gerar código novo</button>
    </section>
  </div>`;
  // O iPhone só deixa copiar no próprio toque: o código fica pronto antes.
  let texto = await scriptDoWidget(token).catch(() => '');
  $('#copiar-widget').addEventListener('click', async (e) => {
    const botao = e.currentTarget;
    try {
      if (!texto) texto = await scriptDoWidget(token);
      await navigator.clipboard.writeText(texto);
      vibrar();
      botao.textContent = 'Copiado! Agora cole no Scriptable';
      avisar('Código copiado. Abra o Scriptable e cole num script novo.');
    } catch {
      avisar('Não consegui copiar. Tente de novo.', true);
    }
  });
  $('#novo-widget').addEventListener('click', async (e) => {
    const sim = await perguntar({ titulo: 'Gerar código novo?', texto: 'O widget que já está no celular para de funcionar até você colar o código novo no Scriptable.', sim: 'Gerar código novo', nao: 'Cancelar', perigo: true });
    if (!sim) return;
    const n = await tentar(() => api.novoWidget(), e.currentTarget);
    if (n) { token = n.token; texto = await scriptDoWidget(token).catch(() => ''); $('#copiar-widget').textContent = 'Copiar código do widget'; avisar('Código novo pronto. Copie e cole no Scriptable.'); }
  });
}

async function telaAjustes() {
  const viva = presa();
  $app.innerHTML = cabecalho('Ajustes', { voltar: '#/' }) + carregando(3);
  const catalogo = estaLogado() ? await tentar(() => garantirCatalogo()) : null;
  if (!viva()) return;
  const r = catalogo?.regras || {};
  const dq = (n) => (r.desconto_quantidade || []).find((d) => d.minimo === n)?.percentual ?? '';
  $app.innerHTML = `${cabecalho('Ajustes', { voltar: '#/' })}
  <div class="tela">
    ${catalogo ? '<a class="cartao linha-link" href="#/layout" style="margin-bottom:14px"><span><strong>Layout da loja</strong><small>Banners da capa, texto principal e cores</small></span><span class="seta"></span></a><a class="cartao linha-link" href="#/cupons" style="margin-bottom:14px"><span><strong>Cupons</strong><small>Códigos de desconto e quantos % cada um dá</small></span><span class="seta"></span></a><a class="cartao linha-link" href="#/widget" style="margin-bottom:14px"><span><strong>Widget do iPhone</strong><small>Receita, visitas e vendas na Tela de Início</small></span><span class="seta"></span></a>' : ''}
    ${catalogo ? `<form id="form-regras" class="cartao">
      <div class="titulo-secao" style="margin:0"><h2>Regras da loja</h2></div>
      <label class="campo"><span>Frete grátis acima de</span><div class="prefixo"><i>R$</i><input class="entrada" inputmode="decimal" name="frete_gratis_acima" value="${r.frete_gratis_acima ?? ''}"></div></label>
      <div class="duas">
        <label class="campo"><span>Desconto no Pix</span><div class="prefixo"><i>%</i><input class="entrada" inputmode="decimal" name="desconto_pix_percentual" value="${r.desconto_pix_percentual ?? 0}"></div></label>
        <label class="campo"><span>Parcelas sem juros</span><input class="entrada" inputmode="numeric" name="parcelas_sem_juros" value="${r.parcelas_sem_juros ?? 1}"></label>
      </div>
      <div class="duas">
        <label class="campo"><span>Levando 3 camisetas</span><div class="prefixo"><i>%</i><input class="entrada" inputmode="decimal" name="dq3" value="${dq(3)}"></div></label>
        <label class="campo"><span>Levando 4 ou mais</span><div class="prefixo"><i>%</i><input class="entrada" inputmode="decimal" name="dq4" value="${dq(4)}"></div></label>
      </div>
      <label class="campo"><span>Dias para produzir cada peça</span><input class="entrada" inputmode="numeric" name="dias_producao" value="${r.dias_producao ?? 5}"></label>
      <label class="campo"><span>WhatsApp da loja</span><input class="entrada" inputmode="tel" name="whatsapp" value="${esc(r.whatsapp || '')}"></label>
      <button class="botao largo" style="margin-top:16px">Salvar regras</button>
    </form>` : ''}

    ${catalogo ? `<form id="form-email-teste" class="secao cartao">
      <div class="titulo-secao" style="margin:0"><h2>E-mails da loja</h2></div>
      <p class="nota">Manda um e-mail de exemplo (pedido pago) para conferir se os e-mails estão saindo.</p>
      <label class="campo"><span>Mandar para</span><input class="entrada" type="email" name="para" inputmode="email" autocomplete="email" required value="${esc(localStorage.getItem('painel-email-teste') || '')}"></label>
      <button class="botao claro largo" style="margin-top:10px">Enviar e-mail de teste</button>
    </form>` : ''}

    <section class="secao cartao" id="secao-notificacoes"><div class="titulo-secao" style="margin:0"><h2>Notificações</h2></div><p class="nota">Carregando…</p></section>

    <section class="secao cartao">
      <div class="titulo-secao" style="margin:0"><h2>Servidor da loja</h2></div>
      <p class="nota">${modoDemo() ? 'Agora o app está em <b>demonstração</b>: nada do que você muda vai para a loja.' : `Ligado a <b>${esc(enderecoApi())}</b>.`}</p>
      <label class="campo"><span>Endereço do servidor</span><input class="entrada" id="api" inputmode="url" placeholder="https://loja-paranoia-api.workers.dev" value="${esc(localStorage.getItem('painel-api') || '')}"></label>
      <div class="botoes"><button class="botao claro pequeno" id="salvar-api">Ligar</button>${modoDemo() ? '<button class="botao claro pequeno" id="zerar-demo">Zerar demonstração</button>' : ''}</div>
    </section>

    ${cartaoInstalar()}

    <section class="secao"><button class="botao perigo largo" id="sair">Sair deste aparelho</button></section>
    <p class="nota" style="text-align:center;margin-top:20px">PARANOIA · gestão da loja · v1</p>
  </div>`;
  ligarInstalar();
  secaoNotificacoes();
  $('#form-regras')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    const n = (v) => Number(String(v).replace(',', '.'));
    const regras = {
      frete_gratis_acima: n(d.frete_gratis_acima),
      desconto_pix_percentual: n(d.desconto_pix_percentual),
      parcelas_sem_juros: n(d.parcelas_sem_juros),
      desconto_quantidade: [{ minimo: 4, percentual: n(d.dq4) }, { minimo: 3, percentual: n(d.dq3) }].filter((x) => x.percentual > 0),
      whatsapp: d.whatsapp,
      dias_producao: n(d.dias_producao),
    };
    const salvas = await tentar(() => api.salvarRegras(regras), e.submitter);
    if (salvas) { estado.catalogo.regras = salvas; vibrar(); avisar('Regras salvas. A loja atualiza em até 1 minuto.'); }
  });
  $('#form-email-teste')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const para = new FormData(e.target).get('para').trim();
    localStorage.setItem('painel-email-teste', para);
    const ok = await tentar(() => api.emailTeste(para), e.submitter);
    if (ok) { vibrar(); avisar(`E-mail enviado para ${para}. Olhe também o spam.`); }
  });
  $('#salvar-api').addEventListener('click', () => {
    const v = $('#api').value.trim();
    if (v && !/^https:\/\/|^http:\/\/localhost/.test(v)) { avisar('O endereço precisa começar com https://', true); return; }
    if (v) localStorage.setItem('painel-api', v); else localStorage.removeItem('painel-api');
    sair();
    estado.catalogo = estado.pedidos = null;
    avisar(v ? 'Servidor salvo. Entre com a senha da loja.' : 'Voltou para a demonstração.');
    location.hash = '#/';
    rotear();
  });
  $('#zerar-demo')?.addEventListener('click', () => { zerarDemo(); estado.catalogo = estado.pedidos = null; avisar('Demonstração zerada.'); location.hash = '#/'; });
  $('#sair').addEventListener('click', () => { sair(); estado.catalogo = estado.pedidos = null; location.hash = '#/'; rotear(); });
}

// ---------- rotas ----------

let hashAnterior = location.hash;
function rotear() {
  if (perguntaAoSair?.()) {
    const destino = location.hash;
    history.replaceState(null, '', hashAnterior);
    perguntar({ titulo: 'Sair sem salvar?', texto: 'As alterações desta tela vão se perder.', sim: 'Sair sem salvar', nao: 'Continuar editando', perigo: true })
      .then((sim) => { if (sim) { perguntaAoSair = null; location.hash = destino; } });
    return;
  }
  perguntaAoSair = null;
  hashAnterior = location.hash;
  telaAtual++;
  const [caminho, busca = ''] = location.hash.replace(/^#/, '').split('?');
  const partes = caminho.split('/').filter(Boolean).map(decodeURIComponent);
  const parametros = new URLSearchParams(busca);
  if (partes[0] === 'ajustes') { $abas.hidden = !estaLogado(); $app.className = 'app'; window.scrollTo(0, 0); return telaAjustes(); }
  if (!estaLogado()) return telaEntrar();
  $abas.hidden = false;
  $app.className = 'app';
  window.scrollTo(0, 0);
  const aba = partes[0] || 'inicio';
  $$('a[data-aba]', $abas).forEach((a) => (a.dataset.aba === aba ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  if (!partes.length) return telaInicio();
  if (partes[0] === 'pedidos') return partes[1] ? telaPedido(partes[1]) : telaPedidos(parametros);
  if (partes[0] === 'produtos') return partes[1] ? telaProduto(partes[1], parametros) : telaProdutos();
  if (partes[0] === 'ordem') { $$('a[data-aba]', $abas).forEach((a) => (a.dataset.aba === 'produtos' ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'))); return telaOrdem(); }
  if (partes[0] === 'categorias') { $$('a[data-aba]', $abas).forEach((a) => (a.dataset.aba === 'produtos' ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'))); return telaCategorias(); }
  if (partes[0] === 'inscritos') return telaInscritos();
  if (partes[0] === 'clientes') return telaClientes();
  if (partes[0] === 'layout') return telaLayout();
  if (partes[0] === 'cupons') return telaCupons();
  if (partes[0] === 'widget') { $abas.hidden = false; return telaWidget(); }
  if (partes[0] === 'acessos' && partes[1] === 'visitantes') return telaVisitantes();
  if (partes[0] === 'acessos' && partes[1] === 'visitante') return telaVisitante(Number(partes[2]));
  if (partes[0] === 'acessos') return telaAcessos();
  location.hash = '#/';
  return undefined;
}

window.addEventListener('hashchange', rotear);
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); estado.instalar = e; });
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
rotear();
