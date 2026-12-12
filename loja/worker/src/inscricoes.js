// Lista de e-mails (popup e barrinha da loja).
//   POST /api/inscricao  { email, oferta: 'primeira-compra' | 'proximo-drop', consentimento: true, origem, pagina }
//   GET  /api/painel/inscritos  (rota do painel)
// Guarda o e-mail com data e o texto do que a pessoa aceitou (LGPD). Não duplica.
// Oferta "primeira-compra" devolve o cupom de boas-vindas (um por e-mail).

import { ErroCliente, json } from './comum.js';

export const CUPOM_BOAS_VINDAS = { codigo: 'BEMVINDO10', percentual: 10 };

const OFERTAS = {
  'primeira-compra': `Aceito receber e-mails da PARANOIA com novidades e ofertas, e ganhar ${CUPOM_BOAS_VINDAS.percentual}% de desconto na primeira compra. Posso sair da lista quando quiser.`,
  'proximo-drop': 'Aceito receber e-mails da PARANOIA avisando do próximo drop e de novidades. Posso sair da lista quando quiser.',
};

const emailLimpo = (v) => String(v ?? '').trim().toLowerCase().slice(0, 120);
const emailValido = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const curto = (v, max) => String(v ?? '').trim().slice(0, max);

export async function rotaInscricao(request, url, env, cors) {
  if (url.pathname !== '/api/inscricao') return null;
  try {
    if (request.method !== 'POST') return json({ erro: 'Rota não encontrada.' }, 404, cors);
    if (!env.PEDIDOS) throw new ErroCliente('A lista de e-mails ainda não está ligada.');
    const corpo = await request.json().catch(() => ({}));
    return json(await inscrever(env, corpo), 200, cors);
  } catch (erro) {
    if (erro instanceof ErroCliente) return json({ erro: erro.message }, 400, cors);
    console.error(erro);
    return json({ erro: 'Erro no servidor. Tente de novo em instantes.' }, 500, cors);
  }
}

async function inscrever(env, corpo) {
  const email = emailLimpo(corpo.email);
  if (!emailValido(email)) throw new ErroCliente('Confira o e-mail.');
  const oferta = OFERTAS[corpo.oferta] ? corpo.oferta : null;
  if (!oferta) throw new ErroCliente('Oferta inválida.');
  if (corpo.consentimento !== true) throw new ErroCliente('Marque que aceita receber e-mails para entrar na lista.');
  const chave = `inscrito:${email}`;
  const agora = new Date().toISOString();
  const antes = await env.PEDIDOS.get(chave, 'json');
  const registro = antes || { email, criadoEm: agora, consentimentos: [], ofertas: [] };
  const novaOferta = !registro.ofertas.includes(oferta);
  if (novaOferta) {
    registro.ofertas.push(oferta);
    registro.consentimentos.push({ oferta, texto: OFERTAS[oferta], em: agora, origem: curto(corpo.origem, 20), pagina: curto(corpo.pagina, 120) });
  }
  if (oferta === 'primeira-compra' && !registro.cupom) registro.cupom = CUPOM_BOAS_VINDAS.codigo;
  registro.atualizadoEm = agora;
  if (novaOferta || !antes) await env.PEDIDOS.put(chave, JSON.stringify(registro)); // não grava de novo à toa (limite de gravações do KV)
  const resposta = { ok: true, jaInscrito: Boolean(antes) };
  if (oferta === 'primeira-compra') {
    if (registro.cupomUsadoEm) resposta.aviso = 'Este e-mail já usou o cupom de boas-vindas.';
    else Object.assign(resposta, { cupom: registro.cupom, percentual: CUPOM_BOAS_VINDAS.percentual });
  }
  return resposta;
}

// Para o checkout: o cupom de boas-vindas vale uma vez, para um e-mail inscrito.
// Devolve o percentual, ou lança ErroCliente com o motivo.
export async function conferirCupom(env, codigo, email) {
  const limpo = curto(codigo, 30).toUpperCase();
  if (limpo !== CUPOM_BOAS_VINDAS.codigo) throw new ErroCliente('Cupom inválido.');
  const registro = env.PEDIDOS ? await env.PEDIDOS.get(`inscrito:${emailLimpo(email)}`, 'json') : null;
  if (!registro?.cupom) throw new ErroCliente('Este cupom é para quem se inscreveu na lista com este e-mail.');
  if (registro.cupomUsadoEm) throw new ErroCliente('Este e-mail já usou o cupom de boas-vindas.');
  return CUPOM_BOAS_VINDAS.percentual;
}

// Chamar quando o pedido com cupom for pago.
export async function marcarCupomUsado(env, email, numeroPedido) {
  const chave = `inscrito:${emailLimpo(email)}`;
  const registro = env.PEDIDOS ? await env.PEDIDOS.get(chave, 'json') : null;
  if (!registro || registro.cupomUsadoEm) return;
  registro.cupomUsadoEm = new Date().toISOString();
  registro.cupomPedido = numeroPedido;
  await env.PEDIDOS.put(chave, JSON.stringify(registro));
}

export async function listaDeInscritos(env) {
  if (!env.PEDIDOS) return { inscritos: [] };
  const lista = await env.PEDIDOS.list({ prefix: 'inscrito:', limit: 1000 });
  const todos = (await Promise.all(lista.keys.map((k) => env.PEDIDOS.get(k.name, 'json')))).filter(Boolean);
  return {
    inscritos: todos
      .sort((a, b) => b.criadoEm.localeCompare(a.criadoEm))
      .map((r) => ({ email: r.email, criadoEm: r.criadoEm, ofertas: r.ofertas, origem: r.consentimentos[0]?.origem || '', cupomUsado: Boolean(r.cupomUsadoEm) })),
  };
}
