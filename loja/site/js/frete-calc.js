// Cálculo de frete por tabela. Usado em dois lugares:
// 1) no servidor (worker), para envios internacionais e para o modo de demonstração;
// 2) no navegador, quando o servidor ainda não está no ar (prévia).
// No Brasil, com o token do Melhor Envio configurado, o servidor usa o preço real.

export function limparCep(cep) {
  return String(cep || '').replace(/\D/g, '');
}

function totalItens(itens) {
  return itens.reduce((soma, item) => soma + Math.max(1, Number(item.qtd) || 1), 0);
}

export function freteBrasilTabela(tabela, cep, itens) {
  const limpo = limparCep(cep);
  if (limpo.length !== 8) throw new Error('CEP inválido. Use 8 números.');
  const regras = tabela.brasil_demo;
  const regiao = Object.values(regras.regioes).find((r) => r.prefixos.includes(limpo[0]));
  const extras = Math.max(0, totalItens(itens) - 1) * regras.por_item_extra;
  return [
    { id: 'pac', nome: 'PAC (Correios)', preco: arredondar(regiao.pac[0] + extras), prazo: `${regiao.pac[1]} dias úteis`, demonstracao: true },
    { id: 'sedex', nome: 'SEDEX (Correios)', preco: arredondar(regiao.sedex[0] + extras), prazo: `${regiao.sedex[1]} dias úteis`, demonstracao: true },
  ];
}

export function freteInternacionalTabela(tabela, pais, itens) {
  const codigo = String(pais || '').toUpperCase();
  if (!/^[A-Z]{2}$/.test(codigo) || codigo === 'BR') throw new Error('País inválido.');
  const regras = tabela.internacional;
  const zonas = Object.entries(regras.zonas);
  const [idZona, zona] = zonas.find(([, z]) => z.paises.includes(codigo)) || zonas.find(([, z]) => z.paises.includes('*'));
  const extras = Math.max(0, totalItens(itens) - 1) * regras.por_item_extra;
  return [
    { id: `int-${idZona}`, nome: 'Envio internacional (Correios)', preco: arredondar(zona.preco + extras), moeda: 'USD', prazo: zona.prazo },
  ];
}

export function arredondar(valor) {
  return Math.round(valor * 100) / 100;
}
