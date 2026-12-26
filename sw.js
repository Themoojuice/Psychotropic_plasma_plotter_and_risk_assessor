const CACHE_NAME = 'psych-pk-toolkit-v6';
const ASSETS = [
    './',
    './index.html',
    './manifest.webmanifest',
    './styles/app.css',
    './data/pk_pd_library.json',
    './data/mse_schema.json',
    './data/secondary_psychosis_ref.json',
    './engine/pk_solver.mjs',
    './engine/dose_units.mjs',
    './engine/d2_occupancy.mjs',
    './engine/taper_builder.mjs',
    './engine/chart_canvas.mjs',
    './engine/incident_log.mjs',
    './modules/plotter/plotter_ui.mjs',
    './modules/mse/mse_ui.mjs',
    './modules/reference/reference_ui.mjs',
    './modules/diagnostics/diagnostics_ui.mjs'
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
    if (e.request.method !== 'GET') return;
    if (new URL(e.request.url).origin !== self.location.origin) return;

    e.respondWith(
        fetch(e.request)
            .then(res => {
                if (res && res.ok) {
                    const copy = res.clone();
                    caches.open(CACHE_NAME).then(c => c.put(e.request, copy));
                }
                return res;
            })
            .catch(() => caches.match(e.request).then(hit => hit || (e.request.mode === 'navigate' ? caches.match('./index.html') : undefined)))
    );
});
