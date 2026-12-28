/* MatSafe — bandeau « hors ligne » discret, commun à toutes les pages.
 * Apparaît quand l'appareil perd la connexion, disparaît quand elle revient.
 * Autonome, sans dépendance, police système (ne dépend pas des polices de l'app).
 */
(function(){
  'use strict';
  if(document.getElementById('ms-offline')) return;

  var bar = document.createElement('div');
  bar.id = 'ms-offline';
  bar.setAttribute('role', 'status');
  bar.setAttribute('aria-live', 'polite');
  bar.style.cssText = [
    'position:fixed','top:0','left:0','right:0','z-index:55',
    'padding:calc(env(safe-area-inset-top) + 7px) 14px 7px',
    'background:#1C1C1E','color:#fff',
    'font-family:system-ui,-apple-system,"Segoe UI",sans-serif',
    'font-size:13px','font-weight:600','text-align:center','letter-spacing:.01em',
    'display:flex','align-items:center','justify-content:center','gap:8px',
    'box-shadow:0 6px 18px -8px rgba(0,0,0,.5)',
    'transform:translateY(-100%)','transition:transform .25s ease',
    'pointer-events:none'
  ].join(';');
  bar.innerHTML = '<span style="width:8px;height:8px;border-radius:50%;background:#E2A23C;display:inline-block"></span>'
    + '<span>Hors ligne — vérifiez votre connexion</span>';
  (document.body || document.documentElement).appendChild(bar);

  function sync(){
    var off = (navigator.onLine === false);
    bar.style.transform = off ? 'translateY(0)' : 'translateY(-100%)';
  }
  window.addEventListener('online', sync);
  window.addEventListener('offline', sync);
  setTimeout(sync, 300);
})();
