// Troca e devolução pedidas pelo cliente na página "Minha conta".
//   POST /api/conta/solicitacao  { numero, tipo: 'troca' | 'devolucao', motivo } (token da conta no Authorization)
//
// Regras (pedido do Guilherme, 2026-12-22):
// - só pedidos pagos da própria conta; o motivo é obrigatório nos dois botões;
// - devolução fica desativada depois que o pedido é enviado (enviado/entregue);
// - um pedido de cada tipo por compra (evita mensagens repetidas);
// - a loja recebe e-mail (EMAIL_AVISOS ou EMAIL_RESPOSTA), WhatsApp (CallMeBot, se houver chave) e notificação no app.

import { ErroCliente } from './comum.js';
import { enviarEmail } from './emails.js';
import { notificar } from './notificacoes.js';

export const STATUS_COM_TROCA = ['pago', 'em produção', 'embalado', 'enviado', 'entregue'];
export const STATUS_COM_DEVOLUCAO = ['pago', 'em produção', 'embalado'];
const NOMES = { troca: 'Troca', devolucao: 'Devolução' };
const MOTIVO_MIN = 10;
const MOTIVO_MAX = 1000;

// O que cada botão pode fazer agora, para o site mostrar ativo ou desativado.
export function podeSolicitar(pedido, tipo) {
  if (pedido.devolucao?.ok) return false;
  if ((pedido.solicitacoes || []).some((s) => s.tipo === tipo)) return false;
  return (tipo === 'troca' ? STATUS_COM_TROCA : STATUS_COM_DEVOLUCAO).includes(pedido.status);
}

export function validarSolicitacao(pedido, corpo) {
  const tipo = corpo?.tipo === 'troca' || corpo?.tipo === 'devolucao' ? corpo.tipo : '';
  if (!tipo) throw new ErroCliente('Escolha troca ou devolução.');
  const motivo = String(corpo.motivo ?? '').trim().slice(0, MOTIVO_MAX);
  if (motivo.length < MOTIVO_MIN) throw new ErroCliente(`Conte o motivo da ${tipo === 'troca' ? 'troca' : 'devolução'} (pelo menos ${MOTIVO_MIN} letras).`);
  if ((pedido.solicitacoes || []).some((s) => s.tipo === tipo)) throw new ErroCliente(`Você já pediu ${tipo === 'troca' ? 'a troca' : 'a devolução'} deste pedido. A gente responde pelo seu e-mail ou WhatsApp.`);
  if (tipo === 'devolucao' && !STATUS_COM_DEVOLUCAO.includes(pedido.status)) {
    throw new ErroCliente(['enviado', 'entregue'].includes(pedido.status)
      ? 'Este pedido já foi enviado, então a devolução por aqui está desativada. Você ainda pode pedir troca ou falar com a gente no WhatsApp.'
      : 'Este pedido não aceita devolução por aqui.');
  }
  if (!podeSolicitar(pedido, tipo)) throw new ErroCliente('Este pedido não aceita troca por aqui. Fale com a gente no WhatsApp.');
  return { tipo, motivo };
}

export async function criarSolicitacao(env, email, corpo, agora = new Date()) {
  const numero = String(corpo?.numero ?? '').trim().slice(0, 40);
  const meus = (await env.PEDIDOS.get(`pedidos-email:${email}`, 'json')) || [];
  const pedido = meus.includes(numero) ? await env.PEDIDOS.get(`pedido:${numero}`, 'json') : null;
  if (!pedido) throw new ErroCliente('Pedido não encontrado na sua conta.');
  const { tipo, motivo } = validarSolicitacao(pedido, corpo);
  const solicitacao = { tipo, motivo, em: agora.toISOString() };
  solicitacao.avisos = await avisarLoja(env, pedido, solicitacao);
  pedido.solicitacoes = [...(pedido.solicitacoes || []), solicitacao];
  await env.PEDIDOS.put(`pedido:${numero}`, JSON.stringify(pedido));
  return { ok: true, solicitacao: { tipo, motivo, em: solicitacao.em } };
}

export function textoDoAviso(pedido, { tipo, motivo }, linkApp = '') {
  const c = pedido.cliente || {};
  return [
    `${tipo === 'troca' ? '🔁' : '↩️'} ${NOMES[tipo]} pedida no site`,
    `Pedido: ${pedido.numero}`,
    `Cliente: ${c.nome || ''}${c.email ? ` (${c.email})` : ''}`,
    c.telefone ? `Telefone: ${c.telefone}` : '',
    `Peças: ${(pedido.itens || []).map((i) => `${i.qtd}× ${i.nome}`).join('; ')}`,
    `Status: ${pedido.status}`,
    `Motivo: ${motivo}`,
    linkApp ? `App: ${linkApp}` : '',
  ].filter(Boolean).join('\n');
}

async function avisarLoja(env, pedido, solicitacao) {
  const linkApp = env.SITE_URL ? `${env.SITE_URL.replace(/\/$/, '')}/painel/#/pedidos/${encodeURIComponent(pedido.numero)}` : '';
  const texto = textoDoAviso(pedido, solicitacao, linkApp);
  const avisos = {};
  const para = env.EMAIL_AVISOS || env.EMAIL_RESPOSTA;
  try {
    avisos.email = para
      ? (await enviarEmail(env, { para, assunto: `${NOMES[solicitacao.tipo]} pedida · pedido ${pedido.numero}`, texto })).ok
      : false;
  } catch { avisos.email = false; }
  avisos.whatsapp = await mandarWhatsApp(env, texto);
  try {
    await notificar(env, {
      titulo: `${solicitacao.tipo === 'troca' ? '🔁' : '↩️'} ${NOMES[solicitacao.tipo]} pedida: ${pedido.numero}`,
      texto: solicitacao.motivo.slice(0, 120),
      url: `./#/pedidos/${encodeURIComponent(pedido.numero)}`,
      tag: `solicitacao-${pedido.numero}-${solicitacao.tipo}`,
    });
  } catch { /* notificação é extra */ }
  return avisos;
}

// WhatsApp para o celular do Guilherme pelo CallMeBot (grátis para uso pessoal).
// Precisa do segredo CALLMEBOT_APIKEY; o número vem de WHATSAPP_AVISOS (só dígitos, com 55).
export async function mandarWhatsApp(env, texto) {
  const numero = String(env.WHATSAPP_AVISOS || '').replace(/\D/g, '');
  if (!env.CALLMEBOT_APIKEY || !numero) return false;
  try {
    const url = `https://api.callmebot.com/whatsapp.php?phone=${numero}&apikey=${encodeURIComponent(env.CALLMEBOT_APIKEY)}&text=${encodeURIComponent(texto)}`;
    const r = await fetch(url);
    if (!r.ok) console.log('CallMeBot recusou', r.status);
    return r.ok;
  } catch (erro) {
    console.log('CallMeBot fora do ar', erro.message);
    return false;
  }
}
