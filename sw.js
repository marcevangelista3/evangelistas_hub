// Service worker: guarda la app para que abra sin conexión.
// Sube VERSION cada vez que cambies archivos.
const VERSION = 'hub-v31';
const ARCHIVOS = [
  './', './index.html', './manifest.json',
  './css/tema.css', './css/estructura.css', './css/paneles.css', './css/movimiento.css', './css/graficos.css', './css/bienvenida.css', './css/notas.css',
  './js/app.js', './js/bienvenida.js', './js/celebrar.js', './js/correo.js', './js/avisos.js', './js/instituto.js', './js/bancos.js', './js/notas.js', './js/secciones.js', './js/iconos.js', './js/ui.js', './js/ajustes.js', './js/datos.js', './js/color.js', './js/fondo.js', './js/imagenes.js', './js/perfil.js', './js/paneles.js', './js/graficos.js', './js/tipos.js', './js/agenda.js', './js/cal-arrastre.js', './js/registro.js', './js/elena.js', './js/google.js', './js/widgets.js', './js/nutricion.js', './js/composicion.js', './js/finanzas-datos.js', './js/nube.js', './js/importar.js', './js/entrenos.js', './js/entrenos-vista.js', './js/vendor/supabase.min.js',
  './js/secciones/inicio.js', './js/secciones/calendario.js', './js/secciones/fitness.js', './js/secciones/finanzas.js', './js/secciones/notas.js',
  './icons/icon-192.png', './icons/apple-touch-icon.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ARCHIVOS)));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))));
  self.clients.claim();
});

// Red primero; si no hay conexión, lo guardado.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((r) => { const c = r.clone(); caches.open(VERSION).then((ca) => ca.put(e.request, c)); return r; })
      .catch(() => caches.match(e.request).then((r) => r || caches.match('./index.html')))
  );
});

/* ---------- Notificaciones ---------- */
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { cuerpo: e.data?.text() }; }
  e.waitUntil(self.registration.showNotification(d.titulo || "EVANGELISTA'S HUB", {
    body: d.cuerpo || '', icon: './icons/icon-192.png?v=3', badge: './icons/icon-192.png?v=3',
    tag: d.tag, renotify: !!d.tag, data: { url: d.url || './' },
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = e.notification.data?.url || './';
  e.waitUntil((async () => {
    const ventanas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const abierta = ventanas.find((c) => c.url.startsWith(self.registration.scope));
    if (abierta) { await abierta.focus(); return abierta.navigate(url).catch(() => {}); }
    return self.clients.openWindow(url);
  })());
});
