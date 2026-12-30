/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite'
import { svelte } from '@sveltejs/vite-plugin-svelte'

// The app is served from https://jorddam.github.io/kondate/ (KONDATE_BASE=./ builds a copy that runs from any folder, for previews)
const BASE = process.env.KONDATE_BASE || '/kondate/'
const BUILD = new Date().toISOString()

// Writes sw.js at build time with the list of built files, so the app opens offline.
// Cache names start with "kondate-": other apps on the same site (Gyokan, Kikitori, Dandori) keep their own caches.
function serviceWorker(): Plugin {
  return {
    name: 'kondate-service-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      const built = Object.keys(bundle).filter(f => !f.endsWith('.map') && f !== 'index.html')
      const shell = ['./', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', ...built]
      const source = `// Generated at build time. Do not edit.
const CACHE = 'kondate-${BUILD}';
const SHELL = ${JSON.stringify(shell)};
// cache: 'reload' and 'no-cache' below: GitHub Pages lets a browser keep the page for ten minutes, which once left a
// just-published fix unseen through two reloads. The page is always asked for afresh; only an offline start uses the saved copy.
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' }))))); self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('kondate-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;   // GitHub API calls are never cached here
  if (e.request.mode === 'navigate') {                                        // the page itself: newest when online, saved copy when not
    e.respondWith(fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }).then(r => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put('./', copy)); } return r; })
      .catch(() => caches.match('./', { ignoreVary: true })));
    return;
  }
  // ignoreVary: the page asks for its script with different headers than the install step did, and must still get the saved copy
  e.respondWith(caches.match(e.request, { ignoreVary: true }).then(r => r || fetch(e.request)));   // built files have their content in their names
});
`
      this.emitFile({ type: 'asset', fileName: 'sw.js', source })
    },
  }
}

export default defineConfig({
  base: BASE,
  plugins: [svelte(), serviceWorker()],
  define: { __BUILD__: JSON.stringify(BUILD) },
  test: { environment: 'node', include: ['src/**/*.test.ts', 'helper/**/*.test.js'] },
})
