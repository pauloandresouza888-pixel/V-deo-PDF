/* Garimpo — service worker
 * Objetivo: abrir sem barra de navegador e funcionar offline depois do 1º acesso.
 * Estratégia:
 *  - navegação (index.html): rede primeiro, cache como reserva;
 *  - assets (js/css/png): cache primeiro, atualizando em segundo plano.
 */

const CACHE = 'garimpo-v1'
const SHELL = ['./', './index.html', './manifest.webmanifest', './icons/icon-180.png']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(SHELL))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== location.origin) return

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone()
          caches.open(CACHE).then((c) => c.put(req, copy))
          return res
        })
        .catch(() =>
          caches.match(req).then((hit) => hit || caches.match('./index.html').then((h) => h || respawn())),
        ),
    )
    return
  }

  event.respondWith(
    caches.match(req).then((hit) => {
      if (hit) {
        // revalida em segundo plano (deploy novo entra na próxima abertura)
        fetch(req)
          .then((res) => {
            if (res.ok) caches.open(CACHE).then((c) => c.put(req, res.clone()))
          })
          .catch(() => undefined)
        return hit
      }
      return fetch(req).then((res) => {
        if (res.ok) {
          const copy = res.clone()
          caches.open(CACHE).then((c) => c.put(req, copy))
        }
        return res
      })
    }),
  )
})

function respawn() {
  return new Response(
    '<!doctype html><meta charset="utf-8"><body style="margin:0;background:#10130f;color:#e8a33d;font:16px system-ui;display:grid;place-items:center;height:100vh">Sem conexão. Abra uma vez com internet para guardar o jogo.</body>',
    { headers: { 'Content-Type': 'text/html; charset=utf-8' } },
  )
}
