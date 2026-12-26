// Guarda o jogo no celular para funcionar sem internet.
// Quando mudar o jogo, aumente o número da versão.
const VERSAO = 'parkour-na-escola-8';
const ARQUIVOS = ['./', './index.html', './manifest.webmanifest', './icone.png'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(VERSAO).then(c => c.addAll(ARQUIVOS))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(ks => Promise.all(ks.filter(k => k.startsWith('parkour-na-escola-') && k !== VERSAO).map(k => caches.delete(k))))
  .then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request)));
});
