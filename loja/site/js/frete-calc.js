// Regras de preço e frete da loja, usadas igualzinho no navegador e no servidor:
// - desconto por quantidade (11% levando 3 camisetas, 12% levando 4 ou mais);
// - desconto no Pix;
// - frete grátis no Brasil acima de um valor;
// - frete por tabela (exterior e modo de demonstração).
// No Brasil, com o token do Melhor Envio, o servidor troca a tabela pelo preço real.

export function limparCep(cep) {
  return String(cep || '').replace(/\D/g, '');
}

export function arredondar(valor) {
  return Math.round(valor * 100) / 100;
}

const totalItens = (itens) => itens.reduce((soma, item) => soma + Math.max(1, Number(item.qtd) || 1), 0);

// Moeda usada para quem compra de fora, pelo país de entrega.
export function moedaDoPais(tabela, pais) {
  const codigo = String(pais || 'BR').toUpperCase();
  if (codigo === 'BR') return 'BRL';
  return zonaDoPais(tabela, codigo)[1].moeda;
}

function zonaDoPais(tabela, codigo) {
  const zonas = Object.entries(tabela.internacional.zonas);
  return zonas.find(([, z]) => z.paises.includes(codigo)) || zonas.find(([, z]) => z.paises.includes('*'));
}

// Acha a variação (tamanho / cor / modelo) de um produto pelo id.
// Gramatura 170 g / 240 g na Oversized fica no fim do id: "<variante>~170g".
export function acharVariante(produto, idVariante) {
  const [base, gramatura] = String(idVariante ?? '').split('~');
  const v = produto?.variantes.find((x) => x.id === base);
  if (!v || gramatura === undefined) return v;
  if (!GRAMATURAS.includes(gramatura) || !temGramatura(produto, v.valores)) return undefined;
  return { ...v, id: `${base}~${gramatura}`, valores: [...v.valores, gramatura.replace('g', ' g')] };
}

// Foto de cada variação (Guilherme escolhe no app): produto.foto_variacao = { chave: url }.
// A chave junta as opções que não são tamanho nem modelo, como "Cor=Preta": a mesma foto vale
// para a Básica e a Oversized (escolha dele, 25/12). Chaves antigas com "|Modelo=..." ainda valem.
export function chaveFotoVariacao(opcoes = [], valores = [], comModelo = false) {
  return opcoes.map((o, i) => (/tamanho/i.test(o.nome) || (!comModelo && /^modelo$/i.test(o.nome)) || !valores[i] ? '' : `${o.nome}=${valores[i]}`)).filter(Boolean).join('|');
}
// Cada variação tem até 3 fotos (lista na ordem que ele tocou); valor antigo de 1 foto (texto) ainda vale.
export const MAX_FOTOS_VARIACAO = 3;
export function fotosDaVariacao(produto, valores = []) {
  const mapa = produto?.foto_variacao;
  if (!mapa) return [];
  const valor = mapa[chaveFotoVariacao(produto.opcoes, valores)] || mapa[chaveFotoVariacao(produto.opcoes, valores, true)];
  return (Array.isArray(valor) ? valor : [valor]).filter((url) => url && produto.imagens?.includes(url)).slice(0, MAX_FOTOS_VARIACAO);
}
export function fotoDaVariacao(produto, valores = []) {
  return fotosDaVariacao(produto, valores)[0] || '';
}

// Gramatura: Guilherme liga por produto no app (produto.gramaturas). Vale só na Oversized e só nas
// cores que o fornecedor tem nas duas malhas (off white, marrom e preta). O preço é o mesmo.
export const GRAMATURAS = ['170g', '240g'];
const semAcento = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
export function temGramatura(produto, valores = []) {
  if (!produto?.gramaturas) return false;
  const nomes = produto.opcoes.map((o) => semAcento(o.nome));
  const iMod = nomes.indexOf('modelo');
  const iCor = nomes.findIndex((n) => n.startsWith('cor'));
  const modelo = iMod >= 0 ? valores[iMod] : produto.nome_completo || produto.nome;
  if (!/oversized/.test(semAcento(modelo))) return false;
  return iCor < 0 || /^(off|pret|marrom)/.test(semAcento(valores[iCor]));
}

// Textos do produto com a gramatura ligada: "240 g" vira "170 g ou 240 g".
export function textoComGramaturas(produto, texto) {
  if (!produto?.gramaturas || !texto) return texto;
  return String(texto).replace(/(^|[^\d])240 ?g(?!\w)/g, (_, antes) => `${antes}170 g ou 240 g`);
}

// Promoção: Guilherme liga por produto no app (produto.promocao = { percentual }).
// Com percentual, todas as variações saem com esse desconto e o preço antigo fica em preco_original
// (a loja mostra riscado). Sem percentual, vale a tag e o "De (riscado)" do app. Vale para a loja e para o servidor.
export function percentualPromocao(produto) {
  const n = Number(produto?.promocao?.percentual);
  return produto?.promocao && Number.isFinite(n) && n >= 1 && n <= 90 ? Math.round(n) : 0;
}
export function comPromocao(produto) {
  if (!produto?.promocao || produto.variantes?.some((v) => v.preco_original != null)) return produto;
  const pct = percentualPromocao(produto);
  // Sem percentual: o preço fica igual e o riscado vem do "De (riscado)" do app, se ele preencheu.
  if (!pct) {
    if (!produto.variantes.some((v) => v.preco_de > v.preco)) return produto;
    const variantes = produto.variantes.map((v) => (v.preco_de > v.preco ? { ...v, preco_original: v.preco_de } : v));
    return { ...produto, variantes };
  }
  // Preço final termina em ,90 (arredonda para baixo: o cliente sempre ganha pelo menos o desconto).
  const corta = (x) => (typeof x === 'number' ? Math.max(0.9, arredondar(Math.floor(x * (100 - pct) / 100 - 0.9 + 1e-9) + 0.9)) : x);
  const variantes = produto.variantes.map((v) => ({
    ...v,
    preco_original: v.preco,
    preco: corta(v.preco),
    ...(v.precos_exterior ? {
      precos_exterior_original: v.precos_exterior,
      precos_exterior: Object.fromEntries(Object.entries(v.precos_exterior).map(([m, x]) => [m, corta(x)])),
    } : {}),
  }));
  return { ...produto, preco_original: produto.preco, preco: Math.min(...variantes.map((v) => v.preco)), variantes };
}

// Ordem padrão da loja: do cadastro mais novo para o mais antigo (pedido do Guilherme, 2026-12-25).
// Produto criado no app entra no topo do catálogo (id de variação gerado no app, sem número); os importados
// da Nuvemshop seguem o id numérico da variação, que cresce com a data de cadastro. Com ordem salva à mão
// no app (catalogo.ordem_manual), vale a ordem do catálogo.
const idCadastro = (p) => {
  const nums = (p.variantes || []).map((v) => Number(String(v.id).split('~')[0])).filter((n) => Number.isFinite(n) && n > 0);
  return nums.length ? Math.min(...nums) : Infinity;
};
export function ordenarPorCadastro(produtos) {
  return produtos.map((p, i) => [p, i, idCadastro(p)]).sort((a, b) => (b[2] === a[2] ? a[1] - b[1] : b[2] - a[2])).map(([p]) => p);
}

// Em breve: o produto aparece na loja com a tag, mas ninguém compra até ele desligar a chave no app.
export const emBreve = (produto) => !!produto?.em_breve;

export function precoVariante(variante, moeda = 'BRL') {
  if (moeda === 'BRL') return variante.preco;
  const valor = variante.precos_exterior?.[moeda];
  if (valor == null) throw new Error('Este produto ainda não é vendido para fora do Brasil.');
  return valor;
}

// Recebe itens já validados: [{ produto, variante, qtd }].
// Preços de brinde ({ com1, com2 } em R$), ou null. A variação pode ter preço próprio (v.brinde). Aceita com_1/com_2.
export function precosDoBrinde(produto, variante) {
  if (!produto?.brinde || produto.colecao || variante?.brinde === false) return null;
  const b = variante?.brinde || produto.brinde;
  const com1 = Number(b.com1 ?? b.com_1);
  const com2 = Number(b.com2 ?? b.com_2);
  if (!Number.isFinite(com1) || !Number.isFinite(com2)) return null;
  return { com1: Math.max(0, com1), com2: Math.max(0, com2) };
}

// brinde: escolha do cliente no checkout. 'nenhum' = sem brinde (tudo a preço cheio);
// 'idProduto|idVariante' = esse item é o brinde; vazio = vale o que dá o maior desconto.
// Cupons (criados no app): cada um diz em quais tipos de peça vale e como desconta.
//   tipo 'percentual' = X% de desconto em cada peça aceita;
//   tipo 'preco_peca' = cada peça aceita sai a R$ X (peça que já custa menos não muda).
// Cupom antigo, sem categorias, vale em todas (pedido do Guilherme, 2026-12-26).
export const CATEGORIAS_CUPOM = [['camiseta', 'Camisetas'], ['manga-longa', 'Manga longa'], ['moletom', 'Moletons'], ['acessorio', 'Acessórios']];
export function normalizarCupom(cupom) {
  if (!cupom) return null;
  const todas = CATEGORIAS_CUPOM.map(([id]) => id);
  const categorias = Array.isArray(cupom.categorias) ? cupom.categorias.filter((c) => todas.includes(c)) : todas;
  const precoPeca = arredondar(Number(cupom.precoPeca));
  if (cupom.tipo === 'preco_peca' || cupom.tipoDesconto === 'preco_peca') {
    return precoPeca > 0 ? { tipo: 'preco_peca', precoPeca, percentual: 0, categorias } : null;
  }
  const percentual = Number(cupom.percentual) || 0;
  return percentual > 0 ? { tipo: 'percentual', percentual, precoPeca: 0, categorias } : null;
}
// Texto curto do desconto do cupom: "10%" ou "peça a R$ 79,90".
export function textoCupom(cupom) {
  const c = normalizarCupom(cupom);
  if (!c) return '';
  return c.tipo === 'preco_peca' ? `peça a R$ ${c.precoPeca.toFixed(2).replace('.', ',')}` : `${String(c.percentual).replace('.', ',')}%`;
}

export function calcularCarrinho(regras, itens, { moeda = 'BRL', pix = false, cupom = null, cupomPercentual = 0, brinde = '' } = {}) {
  const linhas = itens.map(({ produto, variante, qtd }) => ({
    id: produto.id,
    variante: variante.id,
    nome: produto.nome,
    detalhe: variante.valores.join(', '),
    qtd,
    preco: precoVariante(variante, moeda),
    categoria: produto.categoria,
    colecao: produto.colecao || null,
    brinde: precosDoBrinde(produto, variante),
  }));
  const subtotal = arredondar(linhas.reduce((s, l) => s + l.preco * l.qtd, 0));

  // Brinde: com 1 camiseta no carrinho, 1 unidade de cada produto-brinde sai pelo preço "com1";
  // com 2 ou mais, pelo "com2" (normalmente grátis). Só em real, 1 unidade de 1 produto por pedido.
  const camisetas = linhas.filter((l) => !l.colecao && l.categoria === 'camiseta').reduce((s, l) => s + l.qtd, 0);
  // Só UM brinde por pedido: vale o que dá o maior desconto. Os outros pagam o preço cheio.
  let descontoBrinde = 0;
  let escolhido = null;
  const escolhaBrinde = typeof brinde === 'string' ? brinde : '';
  const marcada = linhas.find((l) => l.brinde && `${l.id}|${l.variante}` === escolhaBrinde);
  if (moeda === 'BRL' && camisetas && escolhaBrinde !== 'nenhum') {
    for (const l of marcada ? [marcada] : linhas) {
      if (!l.brinde) continue;
      const preco = camisetas >= 2 ? l.brinde.com2 : l.brinde.com1;
      const desconto = Math.max(0, l.preco - preco);
      if (desconto > descontoBrinde) { descontoBrinde = desconto; escolhido = { l, preco }; }
    }
  }
  if (escolhido) escolhido.l.precoBrinde = escolhido.preco;
  descontoBrinde = arredondar(descontoBrinde);

  const categorias = regras.desconto_quantidade_categorias || [];
  const elegiveis = linhas.filter((l) => !l.colecao && categorias.includes(l.categoria));
  // A Europe Collection vem de outro fornecedor e fica fora do desconto por quantidade.
  const qtdElegivel = elegiveis.reduce((s, l) => s + l.qtd, 0);
  const faixa = [...(regras.desconto_quantidade || [])].sort((a, b) => b.minimo - a.minimo).find((f) => qtdElegivel >= f.minimo);
  const baseElegivel = elegiveis.reduce((s, l) => s + l.preco * l.qtd, 0);
  let descontoQuantidade = faixa ? arredondar(baseElegivel * faixa.percentual / 100) : 0;

  // Cupom: só em real, fora da Europe Collection, só nas categorias marcadas no cupom,
  // e não soma com o desconto por quantidade. Vale o que for maior para o cliente.
  // A unidade que saiu como brinde entra com o preço de brinde.
  const regraCupom = moeda === 'BRL' ? normalizarCupom(cupom || (cupomPercentual ? { percentual: cupomPercentual } : null)) : null;
  let descontoCupom = 0;
  let pecasCupom = 0;
  if (regraCupom) {
    const descontoDaPeca = (preco) => (regraCupom.tipo === 'preco_peca' ? Math.max(0, preco - regraCupom.precoPeca) : preco * regraCupom.percentual / 100);
    for (const l of linhas) {
      if (l.colecao || !regraCupom.categorias.includes(l.categoria)) continue;
      pecasCupom += l.qtd;
      const cheias = l.precoBrinde != null ? l.qtd - 1 : l.qtd;
      descontoCupom += cheias * descontoDaPeca(l.preco) + (l.precoBrinde != null ? descontoDaPeca(l.precoBrinde) : 0);
    }
  }
  descontoCupom = arredondar(descontoCupom);
  const cupomAplicado = descontoCupom > 0 && descontoCupom > descontoQuantidade;
  if (cupomAplicado) descontoQuantidade = 0; else descontoCupom = 0;

  const pctPix = pix && moeda === 'BRL' ? regras.desconto_pix_percentual || 0 : 0;
  const descontoPix = arredondar((subtotal - descontoBrinde - descontoQuantidade - descontoCupom) * pctPix / 100);

  // Próxima faixa de desconto, para o aviso "leve mais 1 e ganhe 11%" (só quando já há camiseta no carrinho).
  const proximaFaixa = qtdElegivel > 0 && [...(regras.desconto_quantidade || [])].sort((a, b) => a.minimo - b.minimo).find((f) => qtdElegivel < f.minimo);

  return {
    moeda,
    linhas,
    subtotal,
    descontoQuantidade,
    percentualQuantidade: faixa && !cupomAplicado ? faixa.percentual : 0,
    descontoCupom,
    percentualCupom: cupomAplicado ? regraCupom.percentual : 0,
    tipoCupom: cupomAplicado ? regraCupom.tipo : '',
    precoPecaCupom: cupomAplicado ? regraCupom.precoPeca : 0,
    // Cupom válido, mas nenhuma peça do carrinho é de um tipo aceito por ele.
    cupomSemPecas: !!regraCupom && pecasCupom === 0,
    // Cupom vale nas peças, mas o desconto por quantidade ficou maior.
    cupomIgnorado: !!regraCupom && pecasCupom > 0 && !cupomAplicado && descontoQuantidade > 0,
    descontoPix,
    descontoBrinde,
    camisetas,
    totalProdutos: arredondar(subtotal - descontoBrinde - descontoQuantidade - descontoCupom - descontoPix),
    proximaFaixa: proximaFaixa ? { faltam: proximaFaixa.minimo - qtdElegivel, percentual: proximaFaixa.percentual } : null,
  };
}

// Frete grátis no Brasil acima do valor das regras, na opção mais barata.
// Retirada grátis na loja em Ponte Nova (pedido do Guilherme). Aparece só para CEP de Minas Gerais (começa com 3).
// O id 'retirada' é o que o app de gestão reconhece.
export const RETIRADA = { id: 'retirada', nome: 'Retirar em Ponte Nova', preco: 0, prazo: '', retirada: true };
export function comRetirada(opcoes, cep) {
  return limparCep(cep).startsWith('3') ? [...opcoes, { ...RETIRADA, gratis: true }] : opcoes;
}

export function aplicarFreteGratis(regras, opcoes, valorProdutos, pais) {
  if (pais !== 'BR' || !regras.frete_gratis_acima || valorProdutos < regras.frete_gratis_acima) return opcoes;
  const maisBarata = [...opcoes].filter((o) => !o.retirada).sort((a, b) => a.preco - b.preco)[0];
  return opcoes.map((o) => (o === maisBarata ? { ...o, preco: 0, gratis: true } : o));
}

export function freteBrasilTabela(tabela, cep, itens) {
  const limpo = limparCep(cep);
  if (limpo.length !== 8) throw new Error('CEP inválido. Use 8 números.');
  const regras = tabela.brasil_demo;
  const regiao = Object.values(regras.regioes).find((r) => r.prefixos.includes(limpo[0]));
  const extras = Math.max(0, totalItens(itens) - 1) * regras.por_item_extra;
  const correios = { pac: ['Correios PAC', regiao.pac], sedex: ['Correios SEDEX', regiao.sedex] };
  const opcoes = Object.entries(correios).map(([id, [nome, [preco, dias]]]) => ({ id, nome, preco: arredondar(preco + extras), dias, demonstracao: true }));
  // Outras transportadoras de exemplo, calculadas a partir do PAC ou do SEDEX da região.
  for (const t of regras.transportadoras || []) {
    const [preco, dias] = regiao[t.base];
    opcoes.push({ id: t.id, nome: t.nome, preco: arredondar(preco * t.fator + extras), dias: Math.max(1, dias + t.dias_a_mais), demonstracao: true });
  }
  return opcoes.sort((a, b) => a.preco - b.preco || a.dias - b.dias);
}

export function freteInternacionalTabela(tabela, pais, itens) {
  const codigo = String(pais || '').toUpperCase();
  if (!/^[A-Z]{2}$/.test(codigo) || codigo === 'BR') throw new Error('País inválido.');
  const [idZona, zona] = zonaDoPais(tabela, codigo);
  const extras = Math.max(0, totalItens(itens) - 1) * tabela.internacional.por_item_extra[zona.moeda];
  return [{ id: `int-${idZona}`, nome: 'Envio internacional (Correios)', preco: arredondar(zona.preco + extras), moeda: zona.moeda, prazo: zona.prazo }];
}

// Europe Collection: quem produz e envia é a Printful, de dentro da Europa.
// Sem o token da Printful (modo demonstração ou falha na API), usa esta tabela aproximada.
export const ehDaEuropa = (item) => item?.produto?.colecao === 'europa';

export function freteEuropaTabela(tabela, pais, itens) {
  const regras = tabela.printful_demo;
  const qtd = totalItens(itens.filter(ehDaEuropa));
  const preco = regras.primeiro_item + Math.max(0, qtd - 1) * regras.por_item_extra;
  return [{ id: 'pf-STANDARD', nome: 'Printful Standard', preco: arredondar(preco), moeda: 'EUR', prazo: regras.prazo, demonstracao: true }];
}

// Peça do Brasil no mesmo carrinho de uma peça da Europa sai num pacote separado, pelos Correios.
export function somarEnvioDoBrasil(tabela, pais, itens, opcoesEuropa) {
  const doBrasil = itens.filter((i) => !ehDaEuropa(i));
  if (!doBrasil.length) return opcoesEuropa;
  const [correios] = freteInternacionalTabela(tabela, pais, doBrasil);
  return opcoesEuropa.map((o) => ({ ...o, nome: `${o.nome} + ${correios.nome}`, preco: arredondar(o.preco + correios.preco), prazo: correios.prazo }));
}

// "chega entre 15/12 e 18/12", contando só dias úteis: produção da peça (até `producao` dias) + prazo do frete.
// Feriados nacionais (fixos e os que dependem da Páscoa): não contam como dia útil.
function pascoa(ano) {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(ano, mes - 1, dia);
}
const chave = (d) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
const feriadosDoAno = new Map();
function ehFeriado(d) {
  const ano = d.getFullYear();
  if (!feriadosDoAno.has(ano)) {
    const fixos = ['1-1', '4-21', '5-1', '9-7', '10-12', '11-2', '11-15', '11-20', '12-25'].map((md) => { const [m, dd] = md.split('-'); return `${ano}-${m}-${dd}`; });
    const p = pascoa(ano);
    const relativo = (n) => { const x = new Date(p); x.setDate(x.getDate() + n); return chave(x); };
    feriadosDoAno.set(ano, new Set([...fixos, relativo(-48), relativo(-47), relativo(-2), relativo(60)])); // Carnaval, Sexta-feira Santa, Corpus Christi
  }
  return feriadosDoAno.get(ano).has(chave(d));
}
export function somarDiasUteis(data, n) {
  const d = new Date(data);
  while (n > 0) { d.setDate(d.getDate() + 1); if (d.getDay() !== 0 && d.getDay() !== 6 && !ehFeriado(d)) n -= 1; }
  return d;
}
const fmtData = (d) => d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });

// Data de entrega mostrada ao cliente: o prazo da transportadora + os dias úteis de produção.
// Ex.: a Jadlog entregaria em 17/12 → o site mostra 17/12 + 5 dias úteis.
export function janelaDeEntrega(diasUteis, producao = 5, hoje = new Date(), diasMax = diasUteis) {
  const ate = somarDiasUteis(hoje, diasMax + producao);
  if (diasMax === diasUteis) return `chega até ${fmtData(ate)}`;
  return `chega entre ${fmtData(somarDiasUteis(hoje, diasUteis + producao))} e ${fmtData(ate)}`;
}

// "4 a 7 dias úteis" (Printful e exterior) vira a mesma janela de datas, somando a produção.
export function janelaDoPrazo(prazo, producao = 5, hoje = new Date()) {
  const m = String(prazo || '').match(/(\d+)\s*a\s*(\d+)\s*dias úteis/);
  return m ? janelaDeEntrega(Number(m[1]), producao, hoje, Number(m[2])) : '';
}

// Marca a opção mais barata e a mais rápida (só quando são opções diferentes).
export function destaquesFrete(todas) {
  const opcoes = todas.filter((o) => !o.retirada);
  if (opcoes.length < 2) return {};
  const barata = [...opcoes].sort((a, b) => a.preco - b.preco || (a.dias ?? 99) - (b.dias ?? 99))[0];
  const comDias = opcoes.filter((o) => Number.isFinite(o.dias));
  const rapida = comDias.length ? [...comDias].sort((a, b) => a.dias - b.dias || a.preco - b.preco)[0] : null;
  const marcas = { [barata.id]: 'Mais barato' };
  if (rapida && rapida.id !== barata.id) marcas[rapida.id] = 'Mais rápido';
  return marcas;
}

// Nome para o Google e para as fotos: "Camiseta • Reign in Hell" vira "Camiseta Reign in Hell"
// (sem repetir: "Camiseta • Camiseta Oversized Remains" vira "Camiseta Oversized Remains").
export function nomeParaBusca(produto) {
  const [a, b] = String(produto?.nome_completo || produto?.nome || '').split(/\s+[•-]\s+/);
  if (!b) return (a || '').trim();
  return semAcento(b).startsWith(semAcento(a)) ? b.trim() : `${a.trim()} ${b.trim()}`;
}

// Descrição de cada foto (texto alternativo, lido pelo Google Imagens e por leitores de tela).
// Vale o texto escrito para a foto (produto.fotos_alt = { url: texto }); sem ele, monta sozinho com
// o nome da peça, a variação da foto (se ela foi escolhida no app para uma cor/estampa) e o número.
export function textoDaFoto(produto, src, i = 0) {
  const escrito = produto?.fotos_alt?.[src];
  if (escrito) return `${nomeParaBusca(produto)}: ${escrito}`;
  const chave = Object.entries(produto?.foto_variacao || {}).find(([, url]) => (Array.isArray(url) ? url.includes(src) : url === src))?.[0] || '';
  const variacao = chave.split('|').map((par) => par.split('=')[1]).filter(Boolean).join(', ');
  return `${nomeParaBusca(produto)} PARANOIA${variacao ? `, ${variacao}` : ''}, foto ${i + 1}`;
}

// Descrição para o Google quando a peça não tem texto no app: nome, modelos, cores/estampas e ficha.
export function descricaoAutomatica(produto) {
  if (!produto) return '';
  const partes = [`${nomeParaBusca(produto)}, da PARANOIA.`];
  for (const o of produto.opcoes || []) {
    if (/tamanho/i.test(o.nome) || !o.valores?.length) continue;
    partes.push(`${o.nome}: ${o.valores.join(', ')}.`);
  }
  const tamanhos = (produto.opcoes || []).find((o) => /tamanho/i.test(o.nome))?.valores;
  if (tamanhos?.length) partes.push(`Tamanhos ${tamanhos.join(', ')}.`);
  const ficha = (produto.ficha_tecnica || []).filter((l) => !/gramatura/i.test(l) || produto.categoria !== 'acessorio');
  if (ficha.length) partes.push(`${ficha.join('. ')}.`);
  partes.push('Feita em Minas, com envio para todo o Brasil.');
  return textoComGramaturas(produto, partes.join(' '));
}

// Camiseta que tem o modelo Oversized (opção Modelo ou o próprio nome). Usado na página /c/oversized e nos títulos.
export function temOversized(produto) {
  if (produto?.categoria !== 'camiseta') return false;
  const modelo = (produto.opcoes || []).find((o) => semAcento(o.nome) === 'modelo');
  return (modelo?.valores || []).some((v) => /oversized/.test(semAcento(v))) || /oversized/.test(semAcento(`${produto.nome_completo} ${produto.id}`));
}

// Título para o Google: "Camiseta Oversized Reign in Hell" quando a peça tem Oversized (busca mais procurada).
export function tituloParaBusca(produto) {
  const nome = nomeParaBusca(produto);
  if (!temOversized(produto) || /oversized/i.test(nome)) return nome;
  return /^camiseta\s/i.test(nome) ? nome.replace(/^camiseta\s/i, 'Camiseta Oversized ') : `Camiseta Oversized ${nome}`;
}
