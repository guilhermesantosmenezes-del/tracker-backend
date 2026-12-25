import { ordenarPorCadastro } from '../js/frete-calc.js?v=1798238700';
// Conversa com o servidor da loja. Sem servidor configurado, usa uma loja de demonstração
// guardada só neste aparelho, para dar para testar o app antes de publicar.

const CHAVE_TOKEN = 'painel-token';
const CHAVE_DEMO = 'painel-demo-v1';
const DIA_MS = 86400000;

export const enderecoApi = () => (localStorage.getItem('painel-api') || window.LOJA_API || '').replace(/\/$/, '');
export const modoDemo = () => !enderecoApi();

export class ErroDeEntrada extends Error {}

// ---------- servidor de verdade ----------

async function chamar(caminho, { metodo = 'GET', corpo, tipo } = {}) {
  const token = localStorage.getItem(CHAVE_TOKEN) || '';
  const cabecalhos = { Authorization: `Bearer ${token}` };
  let envio = corpo;
  if (corpo !== undefined && !tipo) { cabecalhos['Content-Type'] = 'application/json'; envio = JSON.stringify(corpo); }
  if (tipo) cabecalhos['Content-Type'] = tipo;
  let r;
  try {
    r = await fetch(`${enderecoApi()}${caminho}`, { method: metodo, headers: cabecalhos, body: envio });
  } catch {
    throw new Error('Sem conexão com a loja. Confira a internet e tente de novo.');
  }
  const dados = await r.json().catch(() => ({}));
  if (r.status === 401) { localStorage.removeItem(CHAVE_TOKEN); throw new ErroDeEntrada(dados.erro || 'Entre de novo.'); }
  if (!r.ok) throw new Error(dados.erro || 'Algo deu errado. Tente de novo.');
  return dados;
}

const real = {
  async entrar(senha) {
    const { token } = await chamar('/api/painel/entrar', { metodo: 'POST', corpo: { senha } });
    localStorage.setItem(CHAVE_TOKEN, token);
  },
  resumo: () => chamar('/api/painel/resumo'),
  pedidos: async () => (await chamar('/api/painel/pedidos')).pedidos,
  alterarPedido: async (numero, mudancas) => (await chamar(`/api/painel/pedidos/${encodeURIComponent(numero)}`, { metodo: 'PATCH', corpo: mudancas })).pedido,
  catalogo: () => chamar('/api/painel/catalogo'),
  salvarProduto: async (id, produto) => chamar(`/api/painel/produtos/${encodeURIComponent(id)}`, { metodo: 'PUT', corpo: produto }),
  esperas: async () => (await chamar('/api/painel/esperas')).esperas,
  apagarProduto: (id) => chamar(`/api/painel/produtos/${encodeURIComponent(id)}`, { metodo: 'DELETE' }),
  agora: () => chamar('/api/painel/agora'),
  notificacoes: () => chamar('/api/painel/notificacoes'),
  ativarNotificacoes: (inscricao, aparelho) => chamar('/api/painel/notificacoes', { metodo: 'POST', corpo: { inscricao, aparelho } }),
  desativarNotificacoes: (endpoint) => chamar('/api/painel/notificacoes', { metodo: 'DELETE', corpo: { endpoint } }),
  ajustesNotificacoes: async (ajustes) => (await chamar('/api/painel/notificacoes/ajustes', { metodo: 'PUT', corpo: ajustes })).ajustes,
  testarNotificacao: () => chamar('/api/painel/notificacoes/teste', { metodo: 'POST', corpo: {} }),
  emailTeste: async (para) => chamar('/api/painel/email-teste', { metodo: 'POST', corpo: { para } }),
  salvarRegras: async (regras) => (await chamar('/api/painel/regras', { metodo: 'PUT', corpo: regras })).regras,
  salvarLayout: async (layout) => (await chamar('/api/painel/layout', { metodo: 'PUT', corpo: layout })).layout,
  salvarOrdem: async (ids, porCadastro = false) => (await chamar('/api/painel/ordem', { metodo: 'PUT', corpo: { ids, porCadastro } })).ids,
  salvarCategorias: async (categorias) => (await chamar('/api/painel/categorias', { metodo: 'PUT', corpo: { categorias } })).categorias,
  enviarImagem: async (blob) => (await chamar('/api/painel/imagens', { metodo: 'POST', corpo: blob, tipo: blob.type })).url,
  // Versão pequena (vitrine e carrinho) da foto que acabou de subir: fica em <url>-p.
  enviarMiniatura: async (url, blob) => { const id = String(url).split('/api/img/')[1]; if (id) await chamar(`/api/painel/imagens?de=${encodeURIComponent(id)}`, { metodo: 'POST', corpo: blob, tipo: blob.type }); },
  acessos: (dias) => chamar(`/api/painel/acessos?dias=${dias}`),
  caminhos: (horas = 24) => chamar(`/api/painel/caminhos?horas=${horas}`),
  visitante: (numero) => chamar(`/api/painel/visitante/${numero}`),
  visitantes: () => chamar('/api/painel/visitantes'),
  carrinhos: () => chamar('/api/painel/carrinhos'),
  inscritos: () => chamar('/api/painel/inscritos'),
  clientes: () => chamar('/api/painel/clientes'),
  widget: () => chamar('/api/painel/widget'),
  novoWidget: () => chamar('/api/painel/widget', { metodo: 'POST', corpo: {} }),
  cupons: () => chamar('/api/painel/cupons'),
  salvarCupom: (codigo, dados) => chamar(`/api/painel/cupons/${encodeURIComponent(codigo)}`, { metodo: 'PUT', corpo: dados }),
  apagarCupom: (codigo) => chamar(`/api/painel/cupons/${encodeURIComponent(codigo)}`, { metodo: 'DELETE' }),
};

// ---------- demonstração (tudo neste aparelho) ----------

const hojeBr = (ms = Date.now()) => new Date(ms - 3 * 3600000).toISOString().slice(0, 10);
const slug = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
const espera = (ms = 180) => new Promise((ok) => setTimeout(ok, ms));
const fotosNaMemoria = new Map();

let demo = null;
async function estadoDemo() {
  if (demo) return demo;
  try { demo = JSON.parse(localStorage.getItem(CHAVE_DEMO)); } catch { demo = null; }
  if (demo) return demo;
  const catalogo = await fetch('../produtos.json').then((r) => r.json());
  demo = { catalogo, pedidos: pedidosDeExemplo(catalogo) };
  guardarDemo();
  return demo;
}
function guardarDemo() {
  try { localStorage.setItem(CHAVE_DEMO, JSON.stringify(demo)); } catch { /* sem espaço: fica só na memória */ }
}

function pedidosDeExemplo(catalogo) {
  const nomes = [['Ana Clara Souza', 'Belo Horizonte', 'MG', '30140-071'], ['Rafael Lima', 'São Paulo', 'SP', '01310-100'], ['Júlia Martins', 'Curitiba', 'PR', '80010-000'],
    ['Pedro Henrique Alves', 'Rio de Janeiro', 'RJ', '20040-020'], ['Marina Costa', 'Porto Alegre', 'RS', '90010-150'], ['Lucas Ferreira', 'Recife', 'PE', '50030-230'],
    ['Beatriz Rocha', 'Ponte Nova', 'MG', '35430-000'], ['Gabriel Nunes', 'Salvador', 'BA', '40020-000'], ['Larissa Dias', 'Goiânia', 'GO', '74003-010'],
    ['João Victor Melo', 'Florianópolis', 'SC', '88010-400'], ['Camila Ribeiro', 'Fortaleza', 'CE', '60060-170'], ['Thiago Barros', 'Brasília', 'DF', '70040-010']];
  const prods = catalogo.produtos.filter((p) => !p.colecao && p.variantes.length);
  const status = ['pago', 'em produção', 'aguardando pagamento', 'embalado', 'enviado', 'entregue', 'pago', 'enviado', 'entregue', 'entregue', 'cancelado', 'entregue'];
  return nomes.map(([nome, cidade, uf, cep], i) => {
    const qtd = 1 + (i % 3);
    const itens = Array.from({ length: qtd }, (_, k) => {
      const p = prods[(i * 5 + k * 3) % prods.length];
      const v = p.variantes[(i + k) % p.variantes.length];
      return { id: p.id, variante: v.id, nome: `${p.nome} (${v.valores.join(', ')})`, qtd: 1, preco: v.preco };
    });
    const subtotal = itens.reduce((s, l) => s + l.preco, 0);
    const descontos = qtd >= 3 ? Math.round(subtotal * 0.11 * 100) / 100 : 0;
    const frete = subtotal - descontos >= 290 ? 0 : 22.9;
    const criado = Date.now() - (i * 1.15 + 0.1) * DIA_MS;
    return {
      numero: `PN${hojeBr(criado).slice(2).replace(/-/g, '')}-${(91000 + i * 137).toString(36).toUpperCase()}`,
      criadoEm: new Date(criado).toISOString(),
      status: status[i],
      moeda: 'BRL',
      itens,
      subtotal: Math.round(subtotal * 100) / 100,
      descontos,
      frete: { nome: frete ? 'PAC (Correios)' : 'PAC (Correios) · grátis', preco: frete, dias: 7 },
      total: Math.round((subtotal - descontos + frete) * 100) / 100,
      cliente: { nome, email: `${slug(nome).split('-')[0]}@exemplo.com`, telefone: '(31) 99999-0000', pais: 'BR', cep, endereco: 'Rua de Exemplo, 123, apto 4', cidade, estado: uf, documento: '000.000.000-00' },
      pagamento: i % 2 ? 'pix' : 'mercadopago',
      ...(['enviado', 'entregue'].includes(status[i]) ? { rastreio: `QB${String(482019331 + i * 7).padStart(9, '0')}BR` } : {}),
      demonstracao: true,
    };
  });
}

function visitasDeExemplo(dias) {
  // Números inventados, só para mostrar como a tela fica.
  const porDia = [];
  for (let i = dias - 1; i >= 0; i--) {
    const dia = hojeBr(Date.now() - i * DIA_MS);
    const semana = new Date(`${dia}T12:00:00Z`).getUTCDay();
    const pessoas = Math.round(140 + 60 * Math.sin(i / 2.3) + (semana === 0 || semana === 6 ? 70 : 0) + ((i * 37) % 41));
    porDia.push({ dia, pessoas, paginas: Math.round(pessoas * 3.4) });
  }
  const total = porDia.reduce((s, d) => s + d.pessoas, 0);
  const pessoas = Math.round(total * 0.82);
  return { porDia, pessoas, paginas: porDia.reduce((s, d) => s + d.paginas, 0) };
}

function resumoDe(pedidos) {
  const vendas = pedidos.filter((p) => ['pago', 'em produção', 'embalado', 'enviado', 'entregue'].includes(p.status));
  const desde = (dias) => hojeBr(Date.now() - (dias - 1) * DIA_MS);
  const somar = (inicio) => {
    const lista = vendas.filter((p) => hojeBr(Date.parse(p.criadoEm)) >= inicio);
    const porMoeda = {};
    for (const p of lista) porMoeda[p.moeda] = Math.round(((porMoeda[p.moeda] || 0) + p.total) * 100) / 100;
    return { pedidos: lista.length, porMoeda };
  };
  const porDia = [];
  for (let i = 13; i >= 0; i--) {
    const dia = hojeBr(Date.now() - i * DIA_MS);
    const doDia = vendas.filter((p) => hojeBr(Date.parse(p.criadoEm)) === dia);
    porDia.push({ dia, total: Math.round(doDia.reduce((s, p) => s + p.total, 0) * 100) / 100, pedidos: doDia.length });
  }
  const hoje = visitasDeExemplo(1).porDia[0];
  return {
    hoje: somar(hojeBr()), semana: somar(desde(7)), mes: somar(desde(30)),
    aEnviar: pedidos.filter((p) => ['pago', 'em produção', 'embalado'].includes(p.status)).length,
    aguardando: pedidos.filter((p) => p.status === 'aguardando pagamento').length,
    ultimos: pedidos.slice(0, 5), porDia,
    visitas: { pessoas: hoje.pessoas, paginas: hoje.paginas },
    configuracao: { pedidosSalvos: false, acessos: false, mercadoPago: false, paypal: false, freteReal: false },
  };
}

function visitaDeExemplo({ id, fim, origem, pais, aparelho, passos, numero = null, nome = null, voltas = null, agora }) {
  const lista = passos.map((passo, k) => {
    const [tipo, pagina] = passo.includes(':') ? passo.split(':') : ['pagina', passo];
    return { quando: fim - (passos.length - 1 - k) * 47000 - (k % 3) * 9000, tipo, pagina, tempo: null };
  });
  const paginas = lista.filter((x) => x.tipo === 'pagina');
  paginas.forEach((x, k) => { x.tempo = Math.max(0, (paginas[k + 1]?.quando ?? fim) - x.quando); });
  const online = agora - fim < 60000;
  return {
    id, numero, nome, voltas, inicio: lista[0].quando, fim, online,
    paginaAtual: online ? paginas[paginas.length - 1]?.pagina || null : null,
    origem, pais, aparelho, comprou: lista.some((x) => x.tipo === 'compra'), passos: lista,
    local: pais === 'BR' ? { cidade: ['Belo Horizonte', 'São Paulo', 'Ponte Nova', 'Curitiba'][parseInt(id, 36) % 4], regiao: ['MG', 'SP', 'MG', 'PR'][parseInt(id, 36) % 4], pais: 'BR', de: 'visita' } : pais === 'PT' ? { cidade: 'Lisboa', regiao: '', pais: 'PT', de: 'visita' } : null,
  };
}

function caminhosDeExemplo(catalogo) {
  // Visitas inventadas, só para mostrar a tela. Muda um pouco a cada minuto.
  const prods = catalogo.produtos.filter((p) => !p.colecao);
  const p = (i) => `/p/${prods[i % prods.length].id}`;
  // [origem, país, aparelho, passos, número fixo, nome (só se tem conta), quantas visitas]
  const roteiros = [
    ['instagram', 'BR', 'celular', ['/', p(0), p(3), 'carrinho:' + p(3), '/carrinho', 'checkout:/checkout', 'compra:/obrigado'], 1, 'Marina Lopes', 4],
    ['instagram', 'BR', 'celular', [p(5), '/', p(1)], 7, null, 2],
    ['google', 'BR', 'computador', ['/', p(2), p(7), p(2), 'carrinho:' + p(2), '/carrinho'], 3, 'Rafael Dias', 3],
    ['direto', 'PT', 'celular', ['/eu-collection', '/', '/sobre', '/trocas'], 12, null, 1],
    ['whatsapp', 'BR', 'celular', [p(4), 'carrinho:' + p(4), '/carrinho', 'checkout:/checkout'], 9, null, 1],
    ['tiktok', 'BR', 'celular', ['/', p(6)], null, null, null],
    ['instagram', 'US', 'celular', ['/', p(8), p(9), '/trocas'], 15, null, 1],
  ];
  const agora = Date.now();
  const deslocamento = new Date().getMinutes() % 3;
  return {
    ativo: true, demonstracao: true, agora,
    visitas: roteiros.map(([origem, pais, aparelho, passos, numero, nome, voltas], i) => {
      const fim = agora - (i * i * 4 + deslocamento) * 60000 - i * 17000 - 9000;
      return visitaDeExemplo({ id: (91234 + i * 7919).toString(36), fim, origem, pais, aparelho, passos, numero, nome, voltas, agora });
    }),
  };
}

// Filas de "avise quando voltar" inventadas para as variações esgotadas do exemplo.
function esperasDemo(d) {
  if (!d.esperas) {
    d.esperas = {};
    // O catálogo de exemplo quase não tem esgotados: esgota um tamanho de alguns produtos para mostrar a fila.
    if (!d.catalogo.produtos.some((p) => p.variantes.some((v) => !v.disponivel))) {
      d.catalogo.produtos.filter((p) => !p.colecao && p.variantes.length > 1).filter((_, i) => i % 4 === 1).slice(0, 5).forEach((p) => { p.variantes[0].disponivel = false; });
    }
    let k = 0;
    for (const p of d.catalogo.produtos) for (const v of p.variantes) if (!v.disponivel && k < 14) { d.esperas[`${p.id}|${v.id}`] = 1 + ((k * 7) % 6); k += 1; }
  }
  return d.esperas;
}

const SO_LIGADO = 'Na demonstração não há notificações. Ligue o app à loja em Ajustes > Servidor da loja.';
const demonstracao = {
  async agora() { return { ativo: true, online: 0, hoje: 0, marca: 'demo' }; },
  async notificacoes() { return { demonstracao: true, ajustes: { vendas: true, carrinhos: true, visitas: 'desligado' }, aparelhos: [] }; },
  async ativarNotificacoes() { throw new Error(SO_LIGADO); },
  async desativarNotificacoes() { return { ok: true }; },
  async ajustesNotificacoes(a) { return { vendas: true, carrinhos: true, visitas: 'desligado', ...a }; },
  async testarNotificacao() { throw new Error(SO_LIGADO); },
  async entrar() { await espera(); localStorage.setItem(CHAVE_TOKEN, 'demo'); },
  async resumo() { const d = await estadoDemo(); await espera(); return resumoDe(d.pedidos); },
  async pedidos() { const d = await estadoDemo(); await espera(); return structuredClone(d.pedidos); },
  async alterarPedido(numero, mudancas) {
    if (mudancas.devolver) { mudancas = { status: 'devolvido' }; }
    const d = await estadoDemo();
    const p = d.pedidos.find((x) => x.numero === numero);
    const rastreioAntes = p.rastreio || '';
    if (mudancas.rastreio !== undefined) p.rastreio = mudancas.rastreio.replace(/\s+/g, '').toUpperCase();
    if (mudancas.status === 'enviado' && !p.rastreio) throw new Error('Digite o código de rastreio para marcar como enviado. O cliente recebe esse código por e-mail.');
    const em = new Date().toISOString();
    const avisar = (status) => { if (['pago', 'em produção', 'embalado', 'enviado', 'entregue', 'cancelado'].includes(status)) p.avisos = [...(p.avisos || []), { status, em, para: p.cliente.email, ok: false, motivo: 'é só demonstração, nenhum e-mail sai de verdade' }]; };
    if (mudancas.status && mudancas.status !== p.status) {
      p.historico = [...(p.historico || []), { status: mudancas.status, em }];
      p.status = mudancas.status;
      avisar(p.status);
    } else if (p.status === 'enviado' && p.rastreio && p.rastreio !== rastreioAntes) avisar('enviado');
    if (mudancas.nota !== undefined) p.nota = mudancas.nota;
    guardarDemo(); await espera();
    return structuredClone(p);
  },
  async catalogo() { const d = await estadoDemo(); await espera(); return structuredClone(d.catalogo); },
  async salvarProduto(id, produto) {
    const d = await estadoDemo();
    if (!produto.nome || produto.nome.trim().length < 2) throw new Error('Dê um nome ao produto.');
    const i = d.catalogo.produtos.findIndex((p) => p.id === id);
    if (produto.novo && i >= 0) throw new Error('Já existe um produto com esse nome. Mude o nome.');
    const limpo = { ...structuredClone(produto), id, preco: Math.min(...produto.variantes.map((v) => v.preco)), miniatura: produto.miniatura || produto.imagens[0] || '' };
    delete limpo.novo;
    const antes = i >= 0 ? d.catalogo.produtos[i] : null;
    if (i >= 0) d.catalogo.produtos[i] = limpo; else d.catalogo.produtos.unshift(limpo);
    const filas = esperasDemo(d);
    let avisados = 0;
    for (const v of limpo.variantes) {
      const chave = `${id}|${v.id}`;
      if (v.disponivel && filas[chave] && !antes?.variantes.find((x) => x.id === v.id)?.disponivel) { avisados += filas[chave]; filas[chave] = 0; }
    }
    guardarDemo(); await espera(300);
    return { produto: structuredClone(limpo), avisados };
  },
  async esperas() { const d = await estadoDemo(); await espera(80); return Object.fromEntries(Object.entries(esperasDemo(d)).filter(([, n]) => n > 0)); },
  async apagarProduto(id) {
    const d = await estadoDemo();
    const p = d.catalogo.produtos.find((x) => x.id === id);
    if (p) d.catalogo.apagados = { ...(d.catalogo.apagados || {}), [id]: { nome: p.nome, miniatura: p.miniatura || '' } };
    d.catalogo.produtos = d.catalogo.produtos.filter((x) => x.id !== id);
    guardarDemo(); await espera();
  },
  async salvarOrdem(ids, porCadastro = false) {
    const d = await estadoDemo();
    if (porCadastro) { delete d.catalogo.ordem_manual; guardarDemo(); await espera(); return ordenarPorCadastro(d.catalogo.produtos).map((p) => p.id); }
    d.catalogo.ordem_manual = true;
    const pos = new Map(ids.map((id, i) => [id, i]));
    const antes = new Map(d.catalogo.produtos.map((p, i) => [p.id, i]));
    d.catalogo.produtos.sort((a, b) => (pos.get(a.id) ?? 1e6 + antes.get(a.id)) - (pos.get(b.id) ?? 1e6 + antes.get(b.id)));
    guardarDemo(); await espera();
    return d.catalogo.produtos.map((p) => p.id);
  },
  async salvarCategorias(categorias) {
    const d = await estadoDemo();
    const vistos = new Set();
    const id = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const lista = categorias.map((c) => ({ id: id(c.id) || id(c.nome), nome: String(c.nome || '').trim().slice(0, 40) })).filter((c) => c.id && c.nome && !vistos.has(c.id) && vistos.add(c.id));
    d.catalogo.regras.categorias_acessorio = lista;
    const ids = new Set(lista.map((c) => c.id));
    for (const p of d.catalogo.produtos) if (p.subcategoria && !ids.has(p.subcategoria)) delete p.subcategoria;
    guardarDemo(); await espera();
    return lista;
  },
  async emailTeste() { await espera(); return { ok: true }; },
  async widget() { await espera(); return { token: 'demonstracao' }; },
  async novoWidget() { await espera(); return { token: 'demonstracao' }; },
  async salvarLayout(layout) { const d = await estadoDemo(); if (layout.padrao === true) delete d.catalogo.layout; else d.catalogo.layout = { ...layout, padrao: undefined }; guardarDemo(); await espera(); return d.catalogo.layout || null; },
  async salvarRegras(regras) { const d = await estadoDemo(); Object.assign(d.catalogo.regras, regras); guardarDemo(); await espera(); return d.catalogo.regras; },
  async enviarMiniatura() { /* na demonstração a foto fica na memória, sem versão pequena */ },
  async enviarImagem(blob) {
    const url = await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(blob); });
    fotosNaMemoria.set(url.slice(-32), url);
    await espera(400);
    return url;
  },
  async caminhos() { const d = await estadoDemo(); await espera(120); return caminhosDeExemplo(d.catalogo); },
  async cupons() {
    const d = await estadoDemo(); await espera();
    d.cupons ||= [{ codigo: 'BEMVINDO10', percentual: 10, ativo: true, tipo: 'inscritos', umaVezPorEmail: true, validoAte: '', descricao: '', usos: 3 }, { codigo: 'BLACK15', percentual: 15, ativo: true, tipo: 'livre', umaVezPorEmail: true, validoAte: '2026-12-31', descricao: '', usos: 7 }];
    return { demonstracao: true, cupons: d.cupons };
  },
  async salvarCupom(codigo, dados) {
    const { cupons } = await this.cupons();
    const d = await estadoDemo();
    if (!/^[A-Z0-9_-]{3,30}$/.test(dados.codigo)) throw new Error('O código precisa ter de 3 a 30 letras ou números, sem espaço.');
    const i = cupons.findIndex((c) => c.codigo === codigo);
    const cupom = { ...(i >= 0 ? cupons[i] : { usos: 0, tipo: 'livre' }), ...dados };
    if (i >= 0) cupons[i] = cupom; else cupons.unshift(cupom);
    d.cupons = cupons; guardarDemo();
    return { cupom, cupons };
  },
  async apagarCupom(codigo) {
    const d = await estadoDemo(); d.cupons = (d.cupons || []).filter((c) => c.codigo !== codigo); guardarDemo(); await espera();
    return { cupons: d.cupons };
  },
  async clientes() {
    await espera();
    const gente = [['Joana Prado', 'Belo Horizonte', 'MG', 419.7, 3, true], ['Rafael Lima', 'São Paulo', 'SP', 149.9, 1, false], ['Bruna Souza', 'Curitiba', 'PR', 269.8, 2, true], ['Otávio Reis', 'Ponte Nova', 'MG', 0, 0, true]];
    return { demonstracao: true, clientes: gente.map(([nome, cidade, estado, totalGasto, pedidos, marketing], i) => ({ nome, email: `${nome.split(' ')[0].toLowerCase()}@exemplo.com`, telefone: `3199999000${i}`, cidade, estado, totalGasto, pedidos, ultimoPedido: pedidos ? new Date(Date.now() - (i + 1) * 9 * 86400e3).toISOString() : null, marketing, conta: i !== 1, entra: i ? 'ainda não entrou' : 'senha', origem: i % 2 ? 'loja' : 'nuvemshop' })) };
  },
  async inscritos() {
    await espera();
    const agora = Date.now();
    const nomes = ['joao.p', 'mari.alves', 'th.costa', 'bruna.s', 'rafa.lima', 'gui.n', 'lele', 'otavio.r', 'nina.f', 'pedro.h', 'carol.m', 'diego'];
    return { demonstracao: true, inscritos: nomes.map((n, i) => ({ email: `${n}@exemplo.com`, criadoEm: new Date(agora - (i * i + 1) * 5 * 3600e3).toISOString(), ofertas: [i % 3 ? 'primeira-compra' : 'proximo-drop'], origem: i % 2 ? 'barra' : 'popup', cupomUsado: i % 4 === 1 })) };
  },
  async carrinhos() {
    const d = await estadoDemo(); await espera();
    const prods = d.catalogo.produtos.filter((p) => !p.colecao && p.variantes.length);
    const agora = Date.now();
    const exemplo = [['lu.ramos@exemplo.com', 'Luana Ramos', 0.6, null, [0, 3]], ['caio@exemplo.com', '', 5, 'enviado', [5]], ['tati.m@exemplo.com', 'Tatiane Mello', 26, 'enviado', [2, 2, 7]]];
    return {
      demonstracao: true,
      carrinhos: exemplo.map(([email, nome, horas, lembrete, idx]) => {
        const itens = idx.map((i) => ({ nome: `${prods[i % prods.length].nome} (${prods[i % prods.length].variantes[0].valores.join(', ')})`, qtd: 1, preco: prods[i % prods.length].variantes[0].preco }));
        return { email, nome, atualizadoEm: agora - horas * 3600e3, lembradoEm: lembrete ? agora - (horas - 3) * 3600e3 : null, lembrete, itens, total: itens.reduce((s, i) => s + i.preco, 0) };
      }),
    };
  },
  async visitantes() {
    const d = await estadoDemo(); await espera();
    const agora = Date.now();
    const recentes = caminhosDeExemplo(d.catalogo).visitas.filter((v) => v.numero);
    const extras = [[2, 'Júlia Andrade', 5, 1], [4, null, 2, 0], [5, null, 1, 0], [6, 'Caio Martins', 2, 1], [8, null, 1, 0], [10, null, 3, 0], [11, null, 1, 0], [13, null, 1, 0], [14, null, 2, 0]]
      .map(([numero, nome, visitas, compras], i) => ({ numero, nome, visitas, compras, primeira: agora - (20 - i) * 86400000, ultima: agora - (i + 2) * 7200000 }));
    const lista = [...recentes.map((v) => ({ numero: v.numero, nome: v.nome, visitas: v.voltas, compras: v.comprou ? 1 : 0, primeira: v.inicio - 12 * 86400000, ultima: v.fim })), ...extras];
    return { ativo: true, demonstracao: true, agora, visitantes: lista.sort((a, b) => b.ultima - a.ultima) };
  },
  async visitante(numero) {
    const d = await estadoDemo(); await espera();
    const agora = Date.now();
    const lista = (await demonstracao.visitantes()).visitantes;
    const quem = lista.find((v) => v.numero === numero);
    if (!quem) throw new Error('Visitante não encontrado.');
    const atual = caminhosDeExemplo(d.catalogo).visitas.find((v) => v.numero === numero);
    const prods = d.catalogo.produtos.filter((p) => !p.colecao);
    const antigas = Array.from({ length: Math.max(0, quem.visitas - (atual ? 1 : 0)) }, (_, k) => visitaDeExemplo({
      id: `a${numero}${k}`, fim: (atual?.inicio || quem.ultima) - (k + 1) * 2.3 * 86400000, origem: ['instagram', 'direto', 'google'][k % 3], pais: 'BR', aparelho: 'celular',
      passos: ['/', `/p/${prods[(numero + k) % prods.length].id}`, `/p/${prods[(numero + k + 4) % prods.length].id}`, ...(k === 0 ? ['/sobre'] : [])], numero, nome: quem.nome, voltas: quem.visitas, agora,
    }));
    const visitas = [...(atual ? [atual] : []), ...antigas];
    return {
      numero, nome: quem.nome, email: quem.nome ? `${quem.nome.split(' ')[0].toLowerCase()}@exemplo.com` : null,
      primeira: visitas[visitas.length - 1]?.inicio || quem.primeira, ultima: visitas[0]?.fim || quem.ultima,
      tempoTotal: visitas.reduce((s, v) => s + v.fim - v.inicio, 0), visitas, agora, demonstracao: true,
    };
  },
  async acessos(dias) {
    const d = await estadoDemo();
    await espera();
    const v = visitasDeExemplo(dias);
    const top = d.catalogo.produtos.slice(0, 6);
    const parte = (f) => Math.round(v.pessoas * f);
    return {
      ativo: true, demonstracao: true, dias,
      totais: { pessoas: v.pessoas, paginas: v.paginas },
      agora: 3 + (new Date().getMinutes() % 5),
      porDia: v.porDia,
      paginas: [{ nome: '/', vezes: parte(0.9), pessoas: parte(0.7) }, ...top.map((p, i) => ({ nome: `/p/${p.id}`, vezes: parte(0.3 / (i + 1)), pessoas: parte(0.22 / (i + 1)) })), { nome: '/carrinho', vezes: parte(0.08), pessoas: parte(0.06) }],
      origens: [['instagram', 0.52], ['direto', 0.21], ['google', 0.14], ['whatsapp', 0.07], ['tiktok', 0.04], ['facebook', 0.02]].map(([nome, f]) => ({ nome, pessoas: parte(f) })),
      paises: [['BR', 0.93], ['PT', 0.03], ['US', 0.02], ['DE', 0.01]].map(([nome, f]) => ({ nome, pessoas: parte(f) })),
      cidades: [['Belo Horizonte-MG', 0.31], ['São Paulo-SP', 0.18], ['Ponte Nova-MG', 0.09], ['Rio de Janeiro-RJ', 0.07], ['Curitiba-PR', 0.04], ['Lisboa (PT)', 0.02]].map(([nome, f]) => ({ nome, pessoas: parte(f) })),
      semCidade: parte(0.12),
      aparelhos: [['celular', 0.86], ['computador', 0.13], ['tablet', 0.01]].map(([nome, f]) => ({ nome, pessoas: parte(f) })),
      funil: { visitaram: v.pessoas, viram_produto: parte(0.46), carrinho: parte(0.071), checkout: parte(0.034), compraram: parte(0.014) },
    };
  },
};

export const api = new Proxy({}, { get: (_, nome) => (modoDemo() ? demonstracao : real)[nome] });
export const estaLogado = () => Boolean(localStorage.getItem(CHAVE_TOKEN));
export const sair = () => localStorage.removeItem(CHAVE_TOKEN);
export const zerarDemo = () => { localStorage.removeItem(CHAVE_DEMO); demo = null; };
