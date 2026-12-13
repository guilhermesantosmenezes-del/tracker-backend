// PARANOIA · widget da loja para o app Scriptable (iPhone)
// Mostra receita, visitas, ticket médio, taxa de conversão e vendas.
// No widget, em "Parameter", escreva 7 ou 30 para ver os últimos 7 ou 30 dias (vazio = hoje).

const API = '__API__';
const CODIGO = '__CODIGO__';
const PAINEL = '__PAINEL__';

const periodo = String((typeof args !== 'undefined' && args.widgetParameter) || 'hoje').trim();
const arquivo = FileManager.local();
const guardado = arquivo.joinPath(arquivo.documentsDirectory(), 'paranoia-widget.json');

async function carregar() {
  try {
    const r = new Request(`${API}/api/widget?t=${CODIGO}&periodo=${encodeURIComponent(periodo)}`);
    r.timeoutInterval = 15;
    const d = await r.loadJSON();
    if (d && d.erro) return { erro: d.erro };
    arquivo.writeString(guardado, JSON.stringify(d));
    return d;
  } catch (e) {
    // Sem internet: mostra os últimos números guardados.
    if (arquivo.fileExists(guardado)) return { ...JSON.parse(arquivo.readString(guardado)), antigo: true };
    return { erro: 'Sem conexão com a loja.' };
  }
}

const reais = (n) => {
  const [int, dec] = Math.abs(n || 0).toFixed(2).split('.');
  return `R$ ${int.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${dec}`;
};
const pct = (n) => `${(n || 0).toFixed(2).replace('.', ',').replace(/,00$/, '')}%`;
const hora = (iso) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

const FUNDO = new Color('#1b1b1b');
const BRANCO = new Color('#f2efe8');
const CINZA = new Color('#8e8a82');
const QUEDA = new Color('#e5675c');

function linhaPontilhada(serie, cor, largura, altura) {
  const c = new DrawContext();
  c.size = new Size(largura, altura);
  c.opaque = false;
  c.respectScreenScale = true;
  const pts = serie.length > 1 ? serie : [0, ...(serie.length ? serie : [0])];
  const max = Math.max(...pts, 1);
  const raio = 1.6;
  const passo = 6;
  c.setFillColor(cor);
  for (let x = 0; x <= largura; x += passo) {
    const pos = (x / largura) * (pts.length - 1);
    const i = Math.floor(pos);
    const v = pts[i] + ((pts[Math.min(i + 1, pts.length - 1)] - pts[i]) * (pos - i));
    const y = altura - raio - (v / max) * (altura - raio * 2);
    c.fillEllipse(new Rect(x - raio, y - raio, raio * 2, raio * 2));
  }
  return c.getImage();
}

function variacao(pilha, n, cor) {
  const sobe = (n || 0) >= 0;
  const t = pilha.addText(`${sobe ? '↑' : '↓'}${Math.abs(n || 0)}%`);
  t.font = Font.mediumSystemFont(10);
  t.textColor = sobe ? cor : QUEDA;
}

function numero(pilha, rotulo, valor, cor, mudanca) {
  const linha = pilha.addStack();
  linha.layoutVertically();
  const r = linha.addText(rotulo);
  r.font = Font.systemFont(10);
  r.textColor = CINZA;
  const v = linha.addStack();
  v.centerAlignContent();
  const t = v.addText(valor);
  t.font = Font.semiboldSystemFont(14);
  t.textColor = BRANCO;
  t.minimumScaleFactor = 0.6;
  t.lineLimit = 1;
  if (mudanca !== undefined) { v.addSpacer(4); variacao(v, mudanca, cor); }
}

async function montar() {
  const d = await carregar();
  const familia = config.widgetFamily || 'medium';
  const w = new ListWidget();
  w.backgroundColor = FUNDO;
  w.url = PAINEL;
  w.setPadding(14, 14, 14, 14);
  w.refreshAfterDate = new Date(Date.now() + 10 * 60000);

  if (d.erro) {
    const t = w.addText(d.erro);
    t.font = Font.systemFont(12);
    t.textColor = BRANCO;
    return w;
  }
  const cor = new Color(d.cor || '#e8c547');

  const topo = w.addStack();
  topo.centerAlignContent();
  const nome = topo.addText(d.loja || 'Paranoia');
  nome.font = Font.boldSystemFont(13);
  nome.textColor = BRANCO;
  topo.addSpacer();
  const quando = topo.addText(`${familia === 'small' ? '' : d.periodo === 'hoje' ? 'hoje, ' : `${d.periodo} dias, `}às ${hora(d.atualizadoEm)}${d.antigo ? ' ·' : ''}`);
  quando.font = Font.systemFont(10);
  quando.textColor = CINZA;
  w.addSpacer(familia === 'small' ? 6 : 10);

  const corpo = w.addStack();
  const esquerda = corpo.addStack();
  esquerda.layoutVertically();
  const cab = esquerda.addStack();
  cab.centerAlignContent();
  const rotulo = cab.addText('Receita');
  rotulo.font = Font.systemFont(11);
  rotulo.textColor = CINZA;
  cab.addSpacer(4);
  variacao(cab, d.receitaVariacao, cor);
  const valor = esquerda.addText(reais(d.receita));
  valor.font = Font.boldSystemFont(familia === 'small' ? 18 : 22);
  valor.textColor = BRANCO;
  valor.minimumScaleFactor = 0.5;
  valor.lineLimit = 1;
  esquerda.addSpacer(4);
  const largura = familia === 'small' ? 130 : 136;
  const altura = familia === 'large' ? 120 : familia === 'small' ? 26 : 44;
  const img = esquerda.addImage(linhaPontilhada(d.serie || [], cor, largura, altura));
  img.imageSize = new Size(largura, altura);

  if (familia === 'small') {
    w.addSpacer(6);
    const baixo = w.addStack();
    numero(baixo, 'Visitas', String(d.visitas), cor);
    baixo.addSpacer();
    numero(baixo, 'Vendas', String(d.vendas), cor);
    return w;
  }

  corpo.addSpacer();
  const grade = corpo.addStack();
  const col1 = grade.addStack();
  col1.layoutVertically();
  numero(col1, 'Visitas', String(d.visitas), cor, d.visitasVariacao);
  col1.addSpacer(8);
  numero(col1, 'Vendas', String(d.vendas), cor, d.vendasVariacao);
  grade.addSpacer(12);
  const col2 = grade.addStack();
  col2.layoutVertically();
  numero(col2, 'Ticket médio', reais(d.ticketMedio), cor);
  col2.addSpacer(8);
  numero(col2, 'Conversão', pct(d.conversao), cor);
  w.addSpacer();
  return w;
}

const widget = await montar();
if (config.runsInWidget) Script.setWidget(widget);
else await widget.presentMedium();
Script.complete();
