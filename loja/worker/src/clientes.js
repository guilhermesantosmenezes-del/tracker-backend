// Conta do cliente na loja: criar conta, entrar e ver os próprios pedidos.
//   POST /api/conta/criar   { nome, email, senha, telefone?, v?, s? } -> token
//   POST /api/conta/entrar  { email, senha, v?, s? } -> token
//   POST /api/conta/google  { credencial, v?, s? } -> token (Entrar com Google; cria a conta se não existir)
//   GET  /api/conta         dados e pedidos de quem entrou (token no cabeçalho Authorization)
//   POST /api/conta/solicitacao  troca ou devolução de um pedido (ver src/solicitacoes.js)
//
// Senhas: nunca guardadas. Guardamos só um "resumo" (PBKDF2 com sal próprio e um segredo do servidor).
// Contas ficam no KV "PEDIDOS" (chave cliente:<email>). Ao entrar, o visitante anônimo da loja
// (o 0001 do app) passa a mostrar o nome da pessoa, inclusive os passos de antes do cadastro.

import { ErroCliente, json } from './comum.js';
import { prepararBanco, numeroDoVisitante } from './painel.js';
import { criarSolicitacao, podeSolicitar } from './solicitacoes.js';

const DIA_MS = 86400000;
const ITERACOES = 20000; // cabe no limite de processamento do plano grátis do Cloudflare
const codificador = new TextEncoder();
const hex = (buffer) => [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');
const segredo = (env) => env.CLIENTE_SEGREDO || `${env.ADMIN_SENHA || ''}:clientes`;
const texto = (v, max) => String(v ?? '').trim().slice(0, max);
const soLetrasENumeros = (v) => texto(v, 40).replace(/[^a-z0-9]/gi, '');

export async function rotaConta(request, url, env, cors) {
  if (!url.pathname.startsWith('/api/conta')) return null;
  try {
    if (!env.PEDIDOS) throw new ErroCliente('As contas ainda não estão ligadas na loja.');
    const rota = `${request.method} ${url.pathname}`;
    let r;
    if (rota === 'POST /api/conta/criar') r = await criarConta(await lerJson(request), env);
    else if (rota === 'POST /api/conta/entrar') r = await entrar(await lerJson(request), env);
    else if (rota === 'POST /api/conta/google') r = await entrarComGoogle(await lerJson(request), env);
    else if (rota === 'GET /api/conta') r = await minhaConta(request, env);
    else if (rota === 'POST /api/conta/solicitacao') r = await criarSolicitacao(env, await emailDoToken(request, env), await lerJson(request));
    else return json({ erro: 'Rota não encontrada.' }, 404, cors);
    return json(r, 200, cors);
  } catch (erro) {
    if (erro instanceof ErroCliente) return json({ erro: erro.message }, erro.status || 400, cors);
    console.error(erro);
    return json({ erro: 'Erro no servidor. Tente de novo em instantes.' }, 500, cors);
  }
}

async function resumoDaSenha(senha, sal, env) {
  const chave = await crypto.subtle.importKey('raw', codificador.encode(`${senha}\u0000${segredo(env)}`), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: codificador.encode(sal), iterations: ITERACOES }, chave, 256);
  return hex(bits);
}

async function assinar(textoAssinado, env) {
  const chave = await crypto.subtle.importKey('raw', codificador.encode(segredo(env)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', chave, codificador.encode(textoAssinado)));
}

function iguais(a, b) {
  if (a.length !== b.length) return false;
  let diferenca = 0;
  for (let i = 0; i < a.length; i++) diferenca |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diferenca === 0;
}

const emailLimpo = (v) => texto(v, 120).toLowerCase();
const chaveCliente = (email) => `cliente:${email}`;

async function gerarToken(email, env) {
  const expira = Date.now() + 60 * DIA_MS;
  const corpo = `${expira}.${btoa(email).replace(/=+$/, '')}`;
  return `${corpo}.${await assinar(`conta:${corpo}`, env)}`;
}

async function emailDoToken(request, env) {
  const token = (request.headers.get('Authorization') || '').replace(/^Bearer /, '');
  const [expira, email64 = '', assinatura = ''] = token.split('.');
  const erro = Object.assign(new ErroCliente('Entre de novo na sua conta.'), { status: 401 });
  if (!(Number(expira) > Date.now())) throw erro;
  if (!iguais(assinatura, await assinar(`conta:${expira}.${email64}`, env))) throw erro;
  try { return atob(email64); } catch { throw erro; }
}

// Liga a conta ao visitante anônimo: os passos desta visita (e das anteriores, se o navegador
// já tinha número fixo) passam a aparecer com o nome no app de gestão.
async function ligarVisitante(env, cliente, corpo) {
  if (!env.ACESSOS) return cliente.visitante || null;
  const fixo = soLetrasENumeros(corpo.v);
  const visita = soLetrasENumeros(corpo.s);
  const id = cliente.visitante || (fixo.length >= 8 ? fixo : null);
  if (!id) return null;
  const agora = Date.now();
  await prepararBanco(env);
  await numeroDoVisitante(env, id, agora);
  const passos = [env.ACESSOS.prepare('UPDATE visitantes SET nome = ?, email = ? WHERE id = ?').bind(cliente.nome, cliente.email, id)];
  // Um navegador novo (ou outro aparelho) da mesma pessoa: junta tudo no mesmo visitante.
  if (fixo.length >= 8 && fixo !== id) passos.push(env.ACESSOS.prepare('UPDATE visitas SET visitante = ? WHERE visitante = ?').bind(id, fixo));
  if (visita.length >= 8) passos.push(env.ACESSOS.prepare('UPDATE visitas SET visitante = ? WHERE visita = ?').bind(id, visita));
  await env.ACESSOS.batch(passos);
  return id;
}

async function criarConta(corpo, env) {
  const nome = texto(corpo.nome, 120);
  const email = emailLimpo(corpo.email);
  const senha = String(corpo.senha || '');
  if (nome.length < 3) throw new ErroCliente('Informe seu nome.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ErroCliente('E-mail inválido.');
  if (senha.length < 8) throw new ErroCliente('A senha precisa ter pelo menos 8 caracteres.');
  const antes = await env.PEDIDOS.get(chaveCliente(email), 'json');
  // Cadastro trazido da Nuvemshop (sem senha e sem Google): a pessoa cria a senha agora e fica com os dados e pedidos antigos.
  const importada = antes && !antes.senha && !antes.google && antes.importado;
  if (antes && !importada) throw new ErroCliente(antes.senha ? 'Já existe uma conta com esse e-mail. Entre com a sua senha.' : 'Essa conta entra pelo Google. Toque em "Entrar com Google".');
  const sal = crypto.randomUUID();
  const cliente = {
    ...(importada ? antes : {}),
    nome: importada ? antes.nome || nome : nome,
    email,
    telefone: texto(corpo.telefone, 30) || (importada ? antes.telefone || '' : ''),
    sal,
    senha: await resumoDaSenha(senha, sal, env),
    criadoEm: importada ? antes.criadoEm : new Date().toISOString(),
    ...(importada ? { senhaCriadaEm: new Date().toISOString() } : {}),
  };
  cliente.visitante = await ligarVisitante(env, cliente, corpo);
  await env.PEDIDOS.put(chaveCliente(email), JSON.stringify(cliente));
  return { token: await gerarToken(email, env), nome, email, visitante: cliente.visitante };
}

async function entrar(corpo, env) {
  const email = emailLimpo(corpo.email);
  const cliente = await env.PEDIDOS.get(chaveCliente(email), 'json');
  if (cliente && !cliente.senha && cliente.google) throw Object.assign(new ErroCliente('Essa conta entra pelo Google. Toque em "Entrar com Google".'), { status: 401 });
  if (cliente && !cliente.senha) throw Object.assign(new ErroCliente('Seu cadastro veio da loja antiga e ainda não tem senha. Toque em "Criar conta" e use este mesmo e-mail para criar a sua senha (ou entre com o Google).'), { status: 401 });
  const confere = cliente && iguais(await resumoDaSenha(String(corpo.senha || ''), cliente.sal, env), cliente.senha);
  if (!confere) {
    await new Promise((ok) => setTimeout(ok, 700)); // atrasa quem tenta adivinhar
    throw Object.assign(new ErroCliente('E-mail ou senha errados.'), { status: 401 });
  }
  const visitante = await ligarVisitante(env, cliente, corpo);
  if (visitante && visitante !== cliente.visitante) {
    cliente.visitante = visitante;
    await env.PEDIDOS.put(chaveCliente(email), JSON.stringify(cliente));
  }
  return { token: await gerarToken(email, env), nome: cliente.nome, email, visitante };
}

// ---------- Entrar com Google ----------
// O botão do Google (no navegador) devolve um "ID token" assinado pelo Google. Aqui conferimos a
// assinatura com as chaves públicas do Google, se é para a nossa loja (GOOGLE_CLIENT_ID) e se o
// e-mail foi verificado. Conta com o mesmo e-mail é a mesma conta: os pedidos antigos aparecem.
const b64url = (t) => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(t.length / 4) * 4, '=')), (c) => c.charCodeAt(0));
let chavesGoogle = { ate: 0, chaves: [] };

async function chavesDoGoogle() {
  if (chavesGoogle.ate > Date.now()) return chavesGoogle.chaves;
  const r = await fetch('https://www.googleapis.com/oauth2/v3/certs');
  if (!r.ok) throw new ErroCliente('Não deu para falar com o Google agora. Tente de novo.');
  const idade = Number((r.headers.get('cache-control') || '').match(/max-age=(\d+)/)?.[1] || 3600);
  chavesGoogle = { ate: Date.now() + idade * 1000, chaves: (await r.json()).keys || [] };
  return chavesGoogle.chaves;
}

export async function conferirTokenDoGoogle(credencial, clientId, agora = Date.now(), chaves = null) {
  const partes = String(credencial || '').split('.');
  if (partes.length !== 3) throw new ErroCliente('Login do Google inválido.');
  let cabecalho, dados;
  try {
    cabecalho = JSON.parse(new TextDecoder().decode(b64url(partes[0])));
    dados = JSON.parse(new TextDecoder().decode(b64url(partes[1])));
  } catch { throw new ErroCliente('Login do Google inválido.'); }
  const jwk = (chaves || (await chavesDoGoogle())).find((k) => k.kid === cabecalho.kid);
  if (!jwk || cabecalho.alg !== 'RS256') throw new ErroCliente('Login do Google inválido.');
  const chave = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', chave, b64url(partes[2]), codificador.encode(`${partes[0]}.${partes[1]}`));
  if (!ok) throw new ErroCliente('Login do Google inválido.');
  if (!['accounts.google.com', 'https://accounts.google.com'].includes(dados.iss)) throw new ErroCliente('Login do Google inválido.');
  if (dados.aud !== clientId) throw new ErroCliente('Login do Google inválido.');
  if (!(Number(dados.exp) * 1000 > agora)) throw new ErroCliente('O login do Google expirou. Tente de novo.');
  if (!dados.email || dados.email_verified === false || dados.email_verified === 'false') throw new ErroCliente('Seu e-mail do Google não está confirmado.');
  return { email: emailLimpo(dados.email), nome: texto(dados.name || dados.given_name || '', 120) };
}

// Botão próprio da loja (popup do Google, google.accounts.oauth2): chega um access token.
// Conferimos no Google se ele foi emitido para a nossa loja e se o e-mail é verificado.
export async function conferirAcessoDoGoogle(acesso, clientId) {
  if (typeof acesso !== 'string' || acesso.length > 4096) throw new ErroCliente('Login do Google inválido.');
  const info = await fetch(`https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(acesso)}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!info || (info.aud !== clientId && info.azp !== clientId)) throw new ErroCliente('Login do Google inválido.');
  if (!info.email || String(info.email_verified) !== 'true') throw new ErroCliente('Seu e-mail do Google não está verificado.');
  const perfil = await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: `Bearer ${acesso}` } }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  return { email: String(info.email).toLowerCase(), nome: perfil.name || '' };
}

async function entrarComGoogle(corpo, env) {
  if (!env.GOOGLE_CLIENT_ID) throw new ErroCliente('O login com Google ainda não está ligado.');
  const { email, nome } = corpo.acesso ? await conferirAcessoDoGoogle(corpo.acesso, env.GOOGLE_CLIENT_ID) : await conferirTokenDoGoogle(corpo.credencial, env.GOOGLE_CLIENT_ID);
  let cliente = await env.PEDIDOS.get(chaveCliente(email), 'json');
  if (!cliente) cliente = { nome: nome || email.split('@')[0], email, telefone: '', criadoEm: new Date().toISOString() };
  cliente.google = true;
  const visitante = await ligarVisitante(env, cliente, corpo);
  if (visitante) cliente.visitante = visitante;
  await env.PEDIDOS.put(chaveCliente(email), JSON.stringify(cliente));
  return { token: await gerarToken(email, env), nome: cliente.nome, email, visitante: cliente.visitante || null };
}

// Só o que o cliente precisa ver do próprio pedido.
const pedidoParaCliente = (p) => ({
  numero: p.numero, criadoEm: p.criadoEm, status: p.status, moeda: p.moeda, itens: p.itens,
  subtotal: p.subtotal, descontos: p.descontos, frete: p.frete, total: p.total, rastreio: p.rastreio || '',
  entrega: { endereco: p.cliente?.endereco, cidade: p.cliente?.cidade, estado: p.cliente?.estado, cep: p.cliente?.cep, pais: p.cliente?.pais },
  solicitacoes: (p.solicitacoes || []).map((s) => ({ tipo: s.tipo, motivo: s.motivo, em: s.em })),
  podeTroca: podeSolicitar(p, 'troca'),
  podeDevolucao: podeSolicitar(p, 'devolucao'),
});

export async function indexarPedidoDoEmail(env, pedido) {
  const email = emailLimpo(pedido.cliente?.email);
  if (!env.PEDIDOS || !email) return;
  const chave = `pedidos-email:${email}`;
  const lista = (await env.PEDIDOS.get(chave, 'json')) || [];
  if (!lista.includes(pedido.numero)) await env.PEDIDOS.put(chave, JSON.stringify([pedido.numero, ...lista].slice(0, 200)));
}

async function minhaConta(request, env) {
  const email = await emailDoToken(request, env);
  const cliente = await env.PEDIDOS.get(chaveCliente(email), 'json');
  if (!cliente) throw Object.assign(new ErroCliente('Conta não encontrada.'), { status: 401 });
  const numeros = (await env.PEDIDOS.get(`pedidos-email:${email}`, 'json')) || [];
  const pedidos = (await Promise.all(numeros.map((n) => env.PEDIDOS.get(`pedido:${n}`, 'json')))).filter(Boolean);
  return {
    nome: cliente.nome,
    email,
    visitante: cliente.visitante || null,
    pedidos: pedidos.sort((a, b) => b.criadoEm.localeCompare(a.criadoEm)).map(pedidoParaCliente),
  };
}

async function lerJson(request) {
  try { return await request.json(); } catch { throw new ErroCliente('Pedido mal formatado.'); }
}

// ---------- Lista de contatos (app) ----------
// Junta as contas (inclusive as trazidas da Nuvemshop), quem comprou sem conta e quem está na lista de e-mails.
// "Aceita e-mail" = marcou que aceita marketing (Nuvemshop) ou entrou na lista de e-mails da loja.
const STATUS_QUE_CONTA = ['pago', 'em produção', 'embalado', 'enviado', 'entregue'];

export async function listaDeClientes(env, pedidos) {
  if (!env.PEDIDOS) return { clientes: [] };
  const lerTudo = async (prefixo) => {
    const nomes = [];
    let cursor;
    do {
      const r = await env.PEDIDOS.list({ prefix: prefixo, cursor, limit: 1000 });
      nomes.push(...r.keys.map((k) => k.name));
      cursor = r.list_complete ? null : r.cursor;
    } while (cursor);
    return (await Promise.all(nomes.map((n) => env.PEDIDOS.get(n, 'json')))).filter(Boolean);
  };
  const [contas, inscritos] = await Promise.all([lerTudo('cliente:'), lerTudo('inscrito:')]);
  const naLista = new Set(inscritos.map((i) => emailLimpo(i.email)));
  const porEmail = new Map();
  const pegar = (email) => {
    if (!porEmail.has(email)) porEmail.set(email, { email, nome: '', telefone: '', cidade: '', estado: '', totalGasto: 0, pedidos: 0, ultimoPedido: null, conta: false, entra: '', origem: '', marketing: false, desde: null });
    return porEmail.get(email);
  };
  for (const c of contas) {
    const email = emailLimpo(c.email);
    if (!email) continue;
    const x = pegar(email);
    Object.assign(x, {
      nome: c.nome || '', telefone: c.telefone || '', cidade: c.cidade || '', estado: c.estado || '',
      conta: true, origem: c.origem || 'loja', marketing: c.marketing === true, desde: c.criadoEm || null,
      entra: c.senha ? 'senha' : c.google ? 'google' : 'ainda não entrou',
    });
  }
  for (const p of pedidos) {
    const email = emailLimpo(p.cliente?.email);
    if (!email || !STATUS_QUE_CONTA.includes(p.status)) continue;
    const x = pegar(email);
    if (p.moeda === 'BRL') x.totalGasto = Math.round((x.totalGasto + Number(p.total || 0)) * 100) / 100;
    x.pedidos += 1;
    if (!x.ultimoPedido || p.criadoEm > x.ultimoPedido) x.ultimoPedido = p.criadoEm;
    x.nome ||= p.cliente.nome || '';
    x.telefone ||= p.cliente.telefone || '';
    x.cidade ||= p.cliente.cidade || '';
    x.estado ||= p.cliente.estado || '';
    x.origem ||= p.origem === 'nuvemshop' ? 'nuvemshop' : 'loja';
  }
  for (const e of naLista) if (porEmail.has(e)) porEmail.get(e).marketing = true;
  const clientes = [...porEmail.values()].sort((a, b) => b.totalGasto - a.totalGasto || a.nome.localeCompare(b.nome));
  return { clientes };
}
