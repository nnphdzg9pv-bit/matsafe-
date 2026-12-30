/* MATSAFE · Audit hors ligne
   Ce service worker ne s'occupe QUE de la page d'audit (portée « audit ») : il garde dans le téléphone
   la page, sa feuille de style, ses polices et le logo, pour que le lien d'audit s'ouvre même sans réseau.
   Les envois vers le serveur (réponses, photos, rapport) ne passent pas par lui. */
var CACHE = 'ms-audit-v1';
var BASE = self.location.pathname.replace(/[^/]*$/, '');
var FILES = [
    'audit.html',
    'ms-ui.css?v=20261230e',
    'logo-matsafe.png',
    'fonts/archivo-latin-700-normal.woff2',
    'fonts/archivo-latin-800-normal.woff2',
    'fonts/archivo-latin-900-normal.woff2',
    'fonts/archivo-latin-ext-700-normal.woff2',
    'fonts/archivo-latin-ext-800-normal.woff2',
    'fonts/ibm-plex-sans-latin-400-normal.woff2',
    'fonts/ibm-plex-sans-latin-500-normal.woff2',
    'fonts/ibm-plex-sans-latin-600-normal.woff2',
    'fonts/ibm-plex-sans-latin-700-normal.woff2',
    'fonts/ibm-plex-sans-latin-ext-400-normal.woff2',
    'fonts/ibm-plex-sans-latin-ext-500-normal.woff2',
    'fonts/ibm-plex-sans-latin-ext-600-normal.woff2',
    'fonts/ibm-plex-sans-latin-ext-700-normal.woff2',
];
self.addEventListener('install', function(e){
  e.waitUntil(caches.open(CACHE).then(function(c){ return c.addAll(FILES.map(function(f){ return BASE + f; })); }).then(function(){ return self.skipWaiting(); }));
});
self.addEventListener('activate', function(e){
  e.waitUntil(caches.keys().then(function(ks){
    return Promise.all(ks.filter(function(k){ return k.indexOf('ms-audit-') === 0 && k !== CACHE; }).map(function(k){ return caches.delete(k); }));
  }).then(function(){ return self.clients.claim(); }));
});
// La page : d'abord le réseau (pour avoir la dernière version), sinon la copie du téléphone.
// Réseau trop lent (plus de 5 s) : la copie s'affiche tout de suite, la page fraîche est gardée pour la prochaine fois.
function page(req){
  var key = BASE + 'audit.html';
  return caches.open(CACHE).then(function(c){
    var net = fetch(req).then(function(r){ if(r && r.ok) c.put(key, r.clone()); return r; });
    var slow = new Promise(function(ok){ setTimeout(ok, 5000); }).then(function(){ return c.match(key); });
    return Promise.race([net.catch(function(){ return c.match(key); }), slow.then(function(hit){ return hit || net; })])
      .then(function(r){ return r || net; });
  });
}
self.addEventListener('fetch', function(e){
  var req = e.request;
  if(req.method !== 'GET') return;
  var url = new URL(req.url);
  if(url.origin !== self.location.origin || url.pathname.indexOf(BASE) !== 0) return;
  if(req.mode === 'navigate' || url.pathname === BASE + 'audit.html'){ e.respondWith(page(req)); return; }
  e.respondWith(caches.open(CACHE).then(function(c){
    return c.match(req).then(function(hit){
      return hit || fetch(req).then(function(r){ if(r && r.ok) c.put(req, r.clone()); return r; });
    });
  }));
});
