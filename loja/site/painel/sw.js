// Deixa o app abrir rápido e funcionar com internet ruim.
// Telas do app: guarda uma cópia. Dados da loja (/api): sempre busca na hora.
const VERSAO = 'painel-v1-21';
const ARQUIVOS = ['./', 'index.html', 'painel.css', 'painel.js', 'api.js', 'manifest.webmanifest', 'icones/icone-192.png', '../fonts/archivo-variable-latin.woff2', '../fonts/courier-prime-latin-700-normal.woff2'];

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

// Notificações (venda nova, visitas): chegam mesmo com o app fechado.
self.addEventListener('push', (e) => {
  let m = {};
  try { m = e.data ? e.data.json() : {}; } catch { m = { texto: e.data?.text() }; }
  e.waitUntil(self.registration.showNotification(m.titulo || 'PARANOIA', {
    body: m.texto || '',
    icon: 'icones/icone-192.png',
    badge: 'icones/icone-192.png',
    tag: m.tag || undefined,
    image: m.imagem || undefined,
    renotify: Boolean(m.tag),
    data: { url: new URL(m.url || './', self.registration.scope).href },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const destino = e.notification.data?.url || self.registration.scope;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((abertos) => {
    const app = abertos.find((c) => c.url.startsWith(self.registration.scope));
    if (app) return app.navigate(destino).then((c) => (c || app).focus()).catch(() => app.focus());
    return self.clients.openWindow(destino);
  }));
});
