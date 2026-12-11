// Deixa o app abrir rápido e funcionar com internet ruim.
// Telas do app: guarda uma cópia. Dados da loja (/api): sempre busca na hora.
const VERSAO = 'painel-v1';
const ARQUIVOS = ['./', 'index.html', 'painel.css', 'painel.js', 'api.js', '../js/texto.js', 'manifest.webmanifest', 'icones/icone-192.png', '../fonts/archivo-variable-latin.woff2', '../fonts/courier-prime-latin-700-normal.woff2'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((nomes) => Promise.all(nomes.filter((n) => n !== VERSAO).map((n) => caches.delete(n)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.pathname.includes('/api/') || url.origin !== location.origin) return;
  // Rede primeiro (para receber atualizações), cópia guardada se estiver sem internet.
  e.respondWith(
    fetch(e.request)
      .then((r) => { const copia = r.clone(); caches.open(VERSAO).then((c) => c.put(e.request, copia)); return r; })
      .catch(() => caches.match(e.request)),
  );
});
