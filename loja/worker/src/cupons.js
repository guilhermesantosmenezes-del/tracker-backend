// Cupons de desconto, criados no app (aba Cupons). Ficam no KV PEDIDOS, chave "cupons" (lista).
//   GET  /api/painel/cupons          lista com quantas vezes cada um foi usado
//   PUT  /api/painel/cupons/:codigo  cria ou altera { tipoDesconto, percentual, precoPeca, categorias, ativo, umaVezPorEmail, validoAte, descricao }
//     tipoDesconto 'percentual' (X% em cada peça) ou 'preco_peca' (cada peça sai a R$ X);
//     categorias = tipos de peça aceitos (camiseta, manga-longa, moletom, acessorio). Sem a lista, vale em todos.
//   DELETE /api/painel/cupons/:codigo
// O checkout confere com conferirCupom(); o uso conta quando o pedido é pago (marcarCupomUsado).
// BEMVINDO10 é o cupom da lista de e-mails: só vale para quem se inscreveu, uma vez por e-mail.
// Cupons valem só em reais (Brasil) e não somam com o desconto por quantidade (regra do calcularCarrinho).

import { ErroCliente } from './comum.js';
import { CATEGORIAS_CUPOM, normalizarCupom } from '../../site/js/frete-calc.js';

export const CODIGO_BOAS_VINDAS = 'BEMVINDO10';
const PADRAO = [{ codigo: CODIGO_BOAS_VINDAS, percentual: 10, ativo: true, tipo: 'inscritos', umaVezPorEmail: true, validoAte: '', descricao: 'Cupom da lista de e-mails (popup da loja)', usos: 0, criadoEm: '2026-12-11T00:00:00.000Z' }];

const emailLimpo = (v) => String(v ?? '').trim().toLowerCase().slice(0, 120);
export const codigoLimpo = (v) => String(v ?? '').trim().toUpperCase().replace(/\s+/g, '').slice(0, 30);
const hojeNoBrasil = () => new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);

export async function lerCupons(env) {
  if (!env.PEDIDOS) return structuredClone(PADRAO);
  return (await env.PEDIDOS.get('cupons', 'json')) || structuredClone(PADRAO);
}

async function gravar(env, lista) {
  await env.PEDIDOS.put('cupons', JSON.stringify(lista));
  return lista;
}

export async function salvarCupom(env, codigo, corpo = {}) {
  if (!env.PEDIDOS) throw new ErroCliente('O armazenamento da loja (KV) ainda não foi criado no Cloudflare.');
  const novoCodigo = codigoLimpo(corpo.codigo || codigo);
  if (!/^[A-Z0-9_-]{3,30}$/.test(novoCodigo)) throw new ErroCliente('O código precisa ter de 3 a 30 letras ou números, sem espaço.');
  const tipoDesconto = corpo.tipoDesconto === 'preco_peca' ? 'preco_peca' : 'percentual';
  const percentual = Math.round(Number(corpo.percentual) * 10) / 10;
  const precoPeca = Math.round(Number(corpo.precoPeca) * 100) / 100;
  if (tipoDesconto === 'percentual' && !(percentual >= 1 && percentual <= 90)) throw new ErroCliente('O desconto precisa ser de 1% a 90%.');
  if (tipoDesconto === 'preco_peca' && !(precoPeca >= 1 && precoPeca <= 9999)) throw new ErroCliente('Digite quanto cada peça vai sair com o cupom (em R$).');
  const ids = CATEGORIAS_CUPOM.map(([id]) => id);
  const categorias = Array.isArray(corpo.categorias) ? ids.filter((id) => corpo.categorias.includes(id)) : ids;
  if (!categorias.length) throw new ErroCliente('Ligue pelo menos um tipo de peça em que o cupom vale.');
  const validoAte = /^\d{4}-\d{2}-\d{2}$/.test(String(corpo.validoAte || '')) ? corpo.validoAte : '';
  const lista = await lerCupons(env);
  const antigo = codigoLimpo(codigo);
  const i = lista.findIndex((c) => c.codigo === antigo);
  if (novoCodigo !== antigo && lista.some((c) => c.codigo === novoCodigo)) throw new ErroCliente('Já existe um cupom com esse código.');
  if (i >= 0 && lista[i].tipo === 'inscritos' && novoCodigo !== antigo) throw new ErroCliente('O código do cupom da lista de e-mails não pode mudar.');
  const base = i >= 0 ? lista[i] : { usos: 0, criadoEm: new Date().toISOString(), tipo: 'livre' };
  // O cupom da lista de e-mails continua em % (o popup da loja anuncia a porcentagem).
  if (base.tipo === 'inscritos' && tipoDesconto !== 'percentual') throw new ErroCliente('O cupom da lista de e-mails só pode ser em porcentagem.');
  const cupom = {
    ...base,
    codigo: novoCodigo,
    tipoDesconto,
    percentual: tipoDesconto === 'percentual' ? percentual : (base.percentual || 0),
    precoPeca: tipoDesconto === 'preco_peca' ? precoPeca : (base.precoPeca || 0),
    categorias,
    ativo: corpo.ativo !== false,
    umaVezPorEmail: base.tipo === 'inscritos' ? true : corpo.umaVezPorEmail === true,
    validoAte,
    descricao: String(corpo.descricao ?? base.descricao ?? '').trim().slice(0, 120),
  };
  if (i >= 0) lista[i] = cupom; else lista.unshift(cupom);
  await gravar(env, lista);
  return { cupom, cupons: lista };
}

export async function apagarCupom(env, codigo) {
  const lista = await lerCupons(env);
  const alvo = lista.find((c) => c.codigo === codigoLimpo(codigo));
  if (!alvo) throw new ErroCliente('Cupom não encontrado.');
  if (alvo.tipo === 'inscritos') throw new ErroCliente('O cupom da lista de e-mails não pode ser apagado. Desligue-o se não quiser usar.');
  return { cupons: await gravar(env, lista.filter((c) => c !== alvo)) };
}

// Devolve a regra do cupom { tipo, percentual, precoPeca, categorias }, ou lança ErroCliente com o motivo.
export async function conferirCupom(env, codigo, email) {
  const limpo = codigoLimpo(codigo);
  const cupom = (await lerCupons(env)).find((c) => c.codigo === limpo);
  if (!cupom || !cupom.ativo) throw new ErroCliente('Cupom inválido.');
  if (cupom.validoAte && hojeNoBrasil() > cupom.validoAte) throw new ErroCliente('Este cupom já venceu.');
  const quem = emailLimpo(email);
  if (cupom.tipo === 'inscritos') {
    const registro = env.PEDIDOS ? await env.PEDIDOS.get(`inscrito:${quem}`, 'json') : null;
    if (!registro?.cupom) throw new ErroCliente('Este cupom é para quem se inscreveu na lista com este e-mail.');
    if (registro.cupomUsadoEm) throw new ErroCliente('Este e-mail já usou o cupom de boas-vindas.');
  } else if (cupom.umaVezPorEmail && env.PEDIDOS && (await env.PEDIDOS.get(`cupom-uso:${limpo}:${quem}`))) {
    throw new ErroCliente('Este e-mail já usou este cupom.');
  }
  return normalizarCupom(cupom);
}

// Pedido com cupom foi pago: conta o uso (e marca o e-mail, quando o cupom vale uma vez por e-mail).
export async function marcarCupomUsado(env, email, numeroPedido, codigo = CODIGO_BOAS_VINDAS) {
  if (!env.PEDIDOS) return;
  const limpo = codigoLimpo(codigo);
  const quem = emailLimpo(email);
  const lista = await lerCupons(env);
  const cupom = lista.find((c) => c.codigo === limpo);
  if (cupom?.tipo === 'inscritos' || (!cupom && limpo === CODIGO_BOAS_VINDAS)) {
    const chave = `inscrito:${quem}`;
    const registro = await env.PEDIDOS.get(chave, 'json');
    if (registro && !registro.cupomUsadoEm) {
      registro.cupomUsadoEm = new Date().toISOString();
      registro.cupomPedido = numeroPedido;
      await env.PEDIDOS.put(chave, JSON.stringify(registro));
    }
  } else if (cupom?.umaVezPorEmail) {
    await env.PEDIDOS.put(`cupom-uso:${limpo}:${quem}`, numeroPedido);
  }
  if (cupom) {
    cupom.usos = (cupom.usos || 0) + 1;
    await gravar(env, lista);
  }
}
