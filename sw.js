const CACHE_NAME = 'psych-pk-toolkit-v2';
const ASSETS = [
    './',
    './index.html',
    './manifest.webmanifest',
    './styles/app.css',
    './data/pk_pd_library.json',
    './data/mse_schema.json',
    './data/secondary_psychosis_ref.json',
    './engine/pk_solver.mjs',
    './engine/d2_occupancy.mjs',
    './engine/chart_canvas.mjs',
    './modules/plotter/plotter_ui.mjs',
    './modules/mse/mse_ui.mjs',
    './modules/reference/reference_ui.mjs'
];

self.addEventListener('install', e => {
    e.waitUntil(caches.open(CACHE_NAME).then(c => c.addAll(ASSETS)));
    self.skipWaiting();
});

self.addEventListener('activate', e => {
    e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))));
    self.clients.claim();
});

self.addEventListener('fetch', e => {
    e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request)));
});
