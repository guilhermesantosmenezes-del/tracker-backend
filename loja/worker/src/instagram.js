// Feed do Instagram (@sua.paranoia) para a vitrine, sem serviço pago.
// Usa a API oficial do Instagram com um token gratuito de longa duração (INSTAGRAM_TOKEN),
// guarda os posts por 1 hora no KV e renova o token sozinho a cada ~30 dias (ele vale 60).

const API = 'https://graph.instagram.com';
const CAMPOS = 'id,media_type,media_url,thumbnail_url,permalink,caption,timestamp';
const CACHE_SEGUNDOS = 3600;
const RENOVAR_DIAS = 30;

async function tokenAtual(env, agora) {
  const salvo = env.PEDIDOS ? await env.PEDIDOS.get('instagram:token', 'json') : null;
  const token = salvo?.token || env.INSTAGRAM_TOKEN;
  if (!token) return null;
  const idade = salvo ? (agora - salvo.renovadoEm) / 864e5 : Infinity;
  if (env.PEDIDOS && idade > RENOVAR_DIAS) {
    try {
      const r = await fetch(`${API}/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(token)}`);
      const dados = await r.json();
      if (r.ok && dados.access_token) {
        await env.PEDIDOS.put('instagram:token', JSON.stringify({ token: dados.access_token, renovadoEm: agora }));
        return dados.access_token;
      }
    } catch { /* segue com o token que já tem */ }
  }
  return token;
}

export function resumirPosts(dados, limite = 6) {
  return (dados?.data || [])
    .filter((m) => m.permalink && (m.media_type === 'VIDEO' ? m.thumbnail_url : m.media_url))
    .slice(0, limite)
    .map((m) => ({
      id: m.id,
      imagem: m.media_type === 'VIDEO' ? m.thumbnail_url : m.media_url,
      link: m.permalink,
      video: m.media_type === 'VIDEO',
      legenda: (m.caption || '').split('\n')[0].slice(0, 120),
      data: m.timestamp || null,
    }));
}

export async function rotaInstagram(env, agora = Date.now()) {
  const vazio = { usuario: 'sua.paranoia', posts: [] };
  const guardado = env.PEDIDOS ? await env.PEDIDOS.get('instagram:feed', 'json') : null;
  if (guardado && agora - guardado.em < CACHE_SEGUNDOS * 1000) return guardado.feed;
  const token = await tokenAtual(env, agora);
  if (!token) return { ...vazio, aviso: 'Instagram ainda não ligado (falta INSTAGRAM_TOKEN).' };
  try {
    const r = await fetch(`${API}/me/media?fields=${CAMPOS}&limit=12&access_token=${encodeURIComponent(token)}`);
    if (!r.ok) throw new Error(`Instagram respondeu ${r.status}`);
    const feed = { ...vazio, posts: resumirPosts(await r.json()) };
    if (env.PEDIDOS) await env.PEDIDOS.put('instagram:feed', JSON.stringify({ em: agora, feed }));
    return feed;
  } catch (erro) {
    console.error(erro);
    return guardado ? guardado.feed : vazio; // se o Instagram cair, mostra o último feed salvo
  }
}
