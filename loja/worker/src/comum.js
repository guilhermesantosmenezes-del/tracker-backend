// Peças usadas pelo servidor da loja e pelo app de gestão.

// Erro causado por quem chamou (dado errado, senha errada): vira resposta 400 com a mensagem.
export class ErroCliente extends Error {}

export function json(dados, status, cabecalhos) {
  return new Response(JSON.stringify(dados), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...cabecalhos } });
}
