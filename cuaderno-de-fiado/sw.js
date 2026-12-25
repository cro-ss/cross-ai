/* Guarda la aplicación para abrirla sin conexión. Intenta la red primero (3 s) y, si no hay, usa la copia. No toca los datos anotados. */
var CACHE = 'fiado055-v1';
var ARCHIVOS = ['./', 'index.html', 'app.js', 'comun/estilo.css', 'comun/config.js', 'comun/base.js', 'comun/tabla.js', 'manifest.webmanifest', 'icono-192.png', 'icono-512.png'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(ARCHIVOS); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k.indexOf('fiado055-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(function (c) {
    function copia() { return c.match(e.request, { ignoreSearch: true }); }
    var red = fetch(e.request).then(function (r) {
      if (r.ok) { var nueva = r.clone(); copia().then(function (h) { if (h) return c.put(h.url, nueva); }); }
      return r;
    });
    return new Promise(function (listo, fallo) {
      var t = setTimeout(function () { copia().then(function (h) { if (h) listo(h); }); }, 3000);
      red.then(function (r) { clearTimeout(t); listo(r); }, function (err) { clearTimeout(t); copia().then(function (h) { if (h) listo(h); else fallo(err); }); });
    });
  }));
});
