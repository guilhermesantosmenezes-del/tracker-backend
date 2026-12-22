// Avisos para o WhatsApp do Guilherme pela API oficial da Meta (WhatsApp Cloud API), sem empresa intermediária.
//
// Basta o segredo WHATSAPP_TOKEN (token permanente de um usuário do sistema, com as permissões
// whatsapp_business_messaging e whatsapp_business_management). O resto o servidor descobre sozinho:
// a conta do WhatsApp (WABA) vem do próprio token e o número que envia vem da conta.
// WHATSAPP_AVISOS = número que recebe (só dígitos, com 55). Pode ser sobrescrito por WHATSAPP_NUMERO_ID / WHATSAPP_CONTA_ID.
//
// Mensagem que a empresa começa precisa de um MODELO aprovado pela Meta. O servidor cria o modelo
// "aviso_troca_devolucao" sozinho na primeira vez (GET /api/status/whatsapp também cria e mostra o status).

const VERSAO = (env) => env.WHATSAPP_API_VERSAO || 'v23.0';
const GRAFO = (env) => `https://graph.facebook.com/${VERSAO(env)}`;
const chaveIds = (env) => `whatsapp-ids:${String(env.WHATSAPP_TOKEN).slice(-8)}`; // token novo = procurar de novo
export const MODELO = 'aviso_troca_devolucao';
const TEXTO_MODELO = 'Novo pedido de {{1}} no site da Paranoia. Pedido: {{2}}. Cliente: {{3}}. Motivo: {{4}}. Veja os detalhes no app da loja.';
const EXEMPLO = [['troca', 'PN261220-ABC', 'Ana Souza', 'Ficou pequena, quero o tamanho G']];

// A Meta recusa parâmetro com quebra de linha, tab ou mais de 4 espaços seguidos.
export const limparParametro = (v, max = 300) => String(v ?? '').replace(/[\r\n\t]+/g, ' ').replace(/ {2,}/g, ' ').trim().slice(0, max) || '-';

async function grafo(env, caminho, { metodo = 'GET', corpo } = {}) {
  const r = await fetch(`${GRAFO(env)}/${caminho}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${env.WHATSAPP_TOKEN}`, ...(corpo ? { 'Content-Type': 'application/json' } : {}) },
    ...(corpo ? { body: JSON.stringify(corpo) } : {}),
  });
  const dados = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, dados };
}

// Conta (WABA) e número que envia. Guardados no KV para não perguntar à Meta toda vez.
export async function idsDoWhatsApp(env) {
  if (env.WHATSAPP_CONTA_ID && env.WHATSAPP_NUMERO_ID) return { conta: env.WHATSAPP_CONTA_ID, numero: env.WHATSAPP_NUMERO_ID };
  const guardado = await env.PEDIDOS?.get(chaveIds(env), 'json');
  if (guardado?.conta && guardado?.numero) return guardado;
  let conta = env.WHATSAPP_CONTA_ID;
  if (!conta) {
    const t = await grafo(env, `debug_token?input_token=${encodeURIComponent(env.WHATSAPP_TOKEN)}`);
    const escopos = t.dados?.data?.granular_scopes || [];
    conta = (escopos.find((e) => e.scope === 'whatsapp_business_management') || escopos.find((e) => e.scope === 'whatsapp_business_messaging'))?.target_ids?.[0];
    if (!conta) throw new Error('O token não tem acesso a nenhuma conta do WhatsApp. Gere de novo marcando whatsapp_business_management e whatsapp_business_messaging e escolhendo a conta.');
  }
  let numero = env.WHATSAPP_NUMERO_ID;
  if (!numero) {
    const n = await grafo(env, `${conta}/phone_numbers?fields=id,display_phone_number,verified_name`);
    numero = n.dados?.data?.[0]?.id;
    if (!numero) throw new Error('A conta do WhatsApp ainda não tem número. Adicione um número no painel da Meta.');
  }
  const ids = { conta: String(conta), numero: String(numero) };
  await env.PEDIDOS?.put(chaveIds(env), JSON.stringify(ids));
  return ids;
}

// Status do modelo; cria se ainda não existir.
export async function garantirModelo(env, conta) {
  const busca = await grafo(env, `${conta}/message_templates?name=${MODELO}&fields=name,status,language,rejected_reason`);
  const achado = (busca.dados?.data || []).find((m) => m.name === MODELO);
  if (achado) return { status: achado.status, motivo: achado.rejected_reason || '' };
  const criado = await grafo(env, `${conta}/message_templates`, {
    metodo: 'POST',
    corpo: {
      name: MODELO, language: 'pt_BR', category: 'UTILITY',
      components: [{ type: 'BODY', text: TEXTO_MODELO, example: { body_text: EXEMPLO } }],
    },
  });
  if (!criado.ok) throw new Error(`A Meta não aceitou criar o modelo: ${criado.dados?.error?.error_user_msg || criado.dados?.error?.message || criado.status}`);
  return { status: criado.dados.status || 'PENDING', motivo: '' };
}

// Manda o aviso. Devolve true/false (nunca quebra o pedido do cliente).
export async function avisarNoWhatsApp(env, { tipo, numero, cliente, motivo }) {
  const para = String(env.WHATSAPP_AVISOS || '').replace(/\D/g, '');
  if (!env.WHATSAPP_TOKEN || !para) return false;
  try {
    const ids = await idsDoWhatsApp(env);
    const envio = () => grafo(env, `${ids.numero}/messages`, {
      metodo: 'POST',
      corpo: {
        messaging_product: 'whatsapp', to: para, type: 'template',
        template: {
          name: MODELO, language: { code: 'pt_BR' },
          components: [{ type: 'body', parameters: [tipo, numero, cliente, motivo].map((v, i) => ({ type: 'text', text: limparParametro(v, i === 3 ? 700 : 120) })) }],
        },
      },
    });
    let r = await envio();
    // Modelo ainda não existe (132001): cria e avisa no log; a Meta leva alguns minutos para aprovar.
    if (!r.ok && r.dados?.error?.code === 132001) await garantirModelo(env, ids.conta);
    if (!r.ok) {
      const erro = r.dados?.error?.error_data?.details || r.dados?.error?.message || `erro ${r.status}`;
      await env.PEDIDOS?.put('whatsapp:ultimo-erro', JSON.stringify({ em: new Date().toISOString(), erro }));
      console.log('WhatsApp recusou', r.status, erro);
      return false;
    }
    return true;
  } catch (erro) {
    await env.PEDIDOS?.put('whatsapp:ultimo-erro', JSON.stringify({ em: new Date().toISOString(), erro: erro.message })).catch(() => {});
    console.log('WhatsApp falhou', erro.message);
    return false;
  }
}

// GET /api/status/whatsapp: mostra se está ligado e cria o modelo se faltar. Não expõe token.
export async function statusDoWhatsApp(env) {
  if (!env.WHATSAPP_TOKEN) return { ligado: false, falta: 'segredo WHATSAPP_TOKEN no Cloudflare' };
  const ultimoErro = await env.PEDIDOS?.get('whatsapp:ultimo-erro', 'json');
  try {
    const ids = await idsDoWhatsApp(env);
    const n = await grafo(env, `${ids.numero}?fields=display_phone_number,verified_name,quality_rating`);
    const modelo = await garantirModelo(env, ids.conta);
    return { ligado: true, numeroQueEnvia: n.dados?.display_phone_number || '', nome: n.dados?.verified_name || '', recebe: String(env.WHATSAPP_AVISOS || ''), modelo, ultimoErro };
  } catch (erro) {
    return { ligado: false, erro: erro.message, ultimoErro };
  }
}
