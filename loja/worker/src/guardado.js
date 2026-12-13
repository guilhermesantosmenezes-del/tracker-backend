// Pedidos, clientes, carrinhos, catálogo e fotos guardados no D1 em vez do KV.
// Motivo (13/12/2026): o KV grátis só aceita 1.000 gravações por dia na conta inteira, e um pedido
// que não grava é venda perdida. O D1 grátis aceita 100 mil gravações por dia.
// Tem a mesma "cara" do KV (get, getWithMetadata, put, delete, list), então o resto do código não muda.
// O que ainda não foi copiado para o D1 é lido do KV antigo (só leitura, que tem limite folgado).

const PRONTOS = new WeakSet();
const EMBRULHOS = new WeakMap();

async function preparar(d1) {
  if (PRONTOS.has(d1)) return;
  await d1.prepare(`CREATE TABLE IF NOT EXISTS guardado (
    chave TEXT PRIMARY KEY, texto TEXT, bin BLOB, meta TEXT, expira INTEGER, apagado INTEGER NOT NULL DEFAULT 0)`).run();
  PRONTOS.add(d1);
}

const agoraS = () => Math.floor(Date.now() / 1000);
const tipoDe = (opcao) => (typeof opcao === 'string' ? opcao : opcao?.type) || 'text';

function paraBytes(bin) {
  if (bin == null) return null;
  if (bin instanceof Uint8Array) return bin;
  if (bin instanceof ArrayBuffer) return new Uint8Array(bin);
  if (Array.isArray(bin)) return Uint8Array.from(bin);
  return new Uint8Array(bin.buffer || bin);
}

function converter(linha, tipo) {
  const bytes = paraBytes(linha.bin);
  if (tipo === 'arrayBuffer') {
    const b = bytes || new TextEncoder().encode(linha.texto ?? '');
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  }
  const texto = linha.texto ?? (bytes ? new TextDecoder().decode(bytes) : null);
  if (tipo === 'json') return texto == null ? null : JSON.parse(texto);
  return texto;
}

export function kvEmD1(kv, d1) {
  if (EMBRULHOS.has(kv)) return EMBRULHOS.get(kv);
  async function linha(chave) {
    await preparar(d1);
    return d1.prepare('SELECT texto, bin, meta, expira, apagado FROM guardado WHERE chave = ?').bind(chave).first();
  }
  const vivo = (l) => l && !l.apagado && !(l.expira && l.expira <= agoraS());
  const loja = {
    async getWithMetadata(chave, opcao) {
      const l = await linha(chave);
      if (l) return vivo(l) ? { value: converter(l, tipoDe(opcao)), metadata: l.meta ? JSON.parse(l.meta) : null } : { value: null, metadata: null };
      return kv ? kv.getWithMetadata(chave, opcao) : { value: null, metadata: null };
    },
    async get(chave, opcao) {
      const l = await linha(chave);
      if (l) return vivo(l) ? converter(l, tipoDe(opcao)) : null;
      return kv ? kv.get(chave, opcao) : null;
    },
    async put(chave, valor, opcoes = {}) {
      await preparar(d1);
      const binario = typeof valor !== 'string';
      const expira = opcoes.expirationTtl ? agoraS() + Number(opcoes.expirationTtl) : opcoes.expiration || null;
      await d1.prepare('INSERT OR REPLACE INTO guardado (chave, texto, bin, meta, expira, apagado) VALUES (?, ?, ?, ?, ?, 0)')
        .bind(chave, binario ? null : valor, binario ? paraBytes(valor) : null, opcoes.metadata ? JSON.stringify(opcoes.metadata) : null, expira)
        .run();
    },
    async delete(chave) {
      // Marca como apagado (não toca no KV, que também conta apagar como gravação).
      await preparar(d1);
      await d1.prepare('INSERT OR REPLACE INTO guardado (chave, texto, bin, meta, expira, apagado) VALUES (?, NULL, NULL, NULL, NULL, 1)').bind(chave).run();
    },
    async list({ prefix = '', cursor, limit = 1000 } = {}) {
      await preparar(d1);
      const max = Math.min(Math.max(Number(limit) || 1000, 1), 1000);
      const { results } = await d1.prepare(
        'SELECT chave, meta, expira FROM guardado WHERE substr(chave, 1, ?) = ? AND apagado = 0 AND (expira IS NULL OR expira > ?) AND chave > ? ORDER BY chave LIMIT ?',
      ).bind(prefix.length, prefix, agoraS(), cursor || '', max + 1).all();
      const pagina = results.slice(0, max);
      const keys = pagina.map((r) => ({ name: r.chave, ...(r.expira ? { expiration: r.expira } : {}), ...(r.meta ? { metadata: JSON.parse(r.meta) } : {}) }));
      const fim = results.length <= max;
      return { keys, list_complete: fim, ...(fim ? {} : { cursor: pagina.at(-1).chave }) };
    },
  };
  EMBRULHOS.set(kv, loja);
  return loja;
}

// Troca env.PEDIDOS pelo guardado no D1 quando GUARDAR_EM_D1 = "sim" (wrangler.toml).
export function comGuardado(env) {
  if (env.GUARDAR_EM_D1 !== 'sim' || !env.ACESSOS || !env.PEDIDOS) return env;
  return { ...env, PEDIDOS: kvEmD1(env.PEDIDOS, env.ACESSOS), PEDIDOS_KV: env.PEDIDOS };
}
