// Guarda o jogo no celular para funcionar sem internet.
// Com internet, busca sempre a versão mais nova. Sem internet, usa a guardada.
const VERSAO = 'parkour-na-escola-12';
const ARQUIVOS = ['./', './index.html', './manifest.webmanifest', './icone.png'];
self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(VERSAO).then(c => c.addAll(ARQUIVOS.map(a => new Request(a, { cache: 'reload' })))));
});
self.addEventListener('activate', e => e.waitUntil((async () => {
  const velhas = (await caches.keys()).filter(k => /^(parkour-|leticia-parkour-)/.test(k) && k !== VERSAO);
  await Promise.all(velhas.map(k => caches.delete(k)));
  await self.clients.claim();
  // Quem ainda está vendo o jogo antigo é levado para o novo na hora.
  if (velhas.length) for (const c of await self.clients.matchAll({ type: 'window' })) c.navigate(c.url).catch(() => {});
})()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith((async () => {
    const cofre = await caches.open(VERSAO), guardado = await cofre.match(e.request, { ignoreSearch: true });
    const rede = fetch(u.href, { cache: 'no-cache' }).then(r => { if (r.ok) e.waitUntil(cofre.put(u.origin + u.pathname, r.clone())); return r; });
    if (!guardado) return rede;
    const demora = new Promise(ok => setTimeout(ok, 5000, guardado)); // internet lenta: não deixa esperando
    return Promise.race([rede.then(r => r.ok ? r : guardado).catch(() => guardado), demora]);
  })());
});
