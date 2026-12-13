// Números do widget da Tela de Início (Scriptable no iPhone), parecido com o da Nuvemshop:
// receita, visitas, ticket médio, taxa de conversão e vendas, com a % contra o período anterior.
// A rota GET /api/widget?t=<token> é só de leitura e usa um token próprio (KV "widget-token"),
// separado da senha do app, que o Guilherme cola uma vez no Scriptable.

const HORA_MS = 3600000;
const DIA_MS = 24 * HORA_MS;
const FUSO_MS = -3 * HORA_MS; // Brasília, sem horário de verão

// Começo do dia de hoje no Brasil, em ms UTC.
export function inicioDoDiaBR(agora = Date.now()) {
  const local = agora + FUSO_MS;
  return local - (local % DIA_MS) - FUSO_MS;
}

// Janela atual e a anterior, do mesmo tamanho. "hoje" compara com ontem até a mesma hora.
export function janelas(periodo, agora = Date.now()) {
  const dias = periodo === '30' ? 30 : periodo === '7' ? 7 : 1;
  const inicio = inicioDoDiaBR(agora) - (dias - 1) * DIA_MS;
  const duracao = agora - inicio;
  return { dias, atual: [inicio, agora], anterior: [inicio - dias * DIA_MS, inicio - dias * DIA_MS + duracao] };
}

const dentro = (ms, [de, ate]) => ms >= de && ms < ate;
const redondo = (n) => Math.round(n * 100) / 100;
const variacao = (agora, antes) => (antes > 0 ? Math.round(((agora - antes) / antes) * 100) : agora > 0 ? 100 : 0);

// vendas = pedidos pagos (já filtrados), só em reais. visitas = { atual, anterior } (pessoas).
export function calcularWidget({ vendas, visitas, periodo = 'hoje', agora = Date.now(), cor = '', loja = 'Paranoia' }) {
  const j = janelas(periodo, agora);
  const emReais = vendas.filter((p) => (p.moeda || 'BRL') === 'BRL');
  const doAtual = emReais.filter((p) => dentro(Date.parse(p.criadoEm), j.atual));
  const doAnterior = emReais.filter((p) => dentro(Date.parse(p.criadoEm), j.anterior));
  const receita = redondo(doAtual.reduce((s, p) => s + (p.total || 0), 0));
  const receitaAntes = redondo(doAnterior.reduce((s, p) => s + (p.total || 0), 0));

  // Linha da receita: por hora (hoje) ou por dia (7/30 dias), somando aos poucos.
  const passo = j.dias === 1 ? HORA_MS : DIA_MS;
  const pontos = j.dias === 1 ? Math.max(1, Math.ceil((agora - j.atual[0]) / HORA_MS)) : j.dias;
  const serie = new Array(pontos).fill(0);
  for (const p of doAtual) {
    const i = Math.min(pontos - 1, Math.floor((Date.parse(p.criadoEm) - j.atual[0]) / passo));
    if (i >= 0) serie[i] += p.total || 0;
  }
  let soma = 0;
  const acumulada = serie.map((v) => (soma = redondo(soma + v)));

  const pessoas = visitas?.atual || 0;
  const pessoasAntes = visitas?.anterior || 0;
  return {
    loja,
    periodo: j.dias === 1 ? 'hoje' : String(j.dias),
    atualizadoEm: new Date(agora).toISOString(),
    cor,
    receita,
    receitaVariacao: variacao(receita, receitaAntes),
    serie: acumulada,
    visitas: pessoas,
    visitasVariacao: variacao(pessoas, pessoasAntes),
    vendas: doAtual.length,
    vendasVariacao: variacao(doAtual.length, doAnterior.length),
    ticketMedio: doAtual.length ? redondo(receita / doAtual.length) : 0,
    conversao: pessoas ? redondo((doAtual.length / pessoas) * 100) : 0,
  };
}

export function novoTokenDoWidget() {
  const b = crypto.getRandomValues(new Uint8Array(18));
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

export function tokensIguais(a = '', b = '') {
  if (!a || !b || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
