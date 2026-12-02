/* MatSafe — petit bouton « Accueil » flottant, injecté dans Fighter et Club.
 * Permet de revenir à l'écran de choix du rôle (adhérent / coach-gérant)
 * sans relancer l'appli. Autonome (aucune dépendance), discret, et volontairement
 * en z-index 50 : il passe SOUS les modales/surcouches des apps (z-index >= 60),
 * donc il ne masque jamais leurs propres boutons.
 */
(function(){
  'use strict';
  if(document.getElementById('ms-rolebar')) return;

  var Cap = window.Capacitor || null;
  function haptic(){
    try{
      if(Cap && Cap.isNativePlatform && Cap.isNativePlatform() && Cap.registerPlugin){
        Cap.registerPlugin('Haptics').impact({ style:'LIGHT' });
      } else if(navigator.vibrate){ navigator.vibrate(8); }
    }catch(_){}
  }

  var btn = document.createElement('button');
  btn.id = 'ms-rolebar';
  btn.type = 'button';
  btn.setAttribute('aria-label', 'Accueil MatSafe — changer de rôle');
  btn.title = 'Accueil MatSafe';
  btn.style.cssText = [
    'position:fixed',
    'top:calc(env(safe-area-inset-top) + 8px)',
    'right:10px',
    'z-index:50',
    'width:40px','height:40px',
    'border:0','border-radius:13px','padding:0','cursor:pointer',
    'display:grid','place-items:center',
    'background:#C83F32','color:#fff',
    'box-shadow:0 8px 20px -8px rgba(0,0,0,.45)',
    'opacity:.94',
    '-webkit-tap-highlight-color:transparent',
    'transition:transform .12s ease, opacity .12s ease'
  ].join(';');
  // Marque « M » MatSafe (blanche) : ramène à l'accueil MatSafe (choix du rôle).
  btn.innerHTML = '<img src="m-mark.png" alt="MatSafe" '
    + 'style="height:22px;width:auto;display:block;pointer-events:none">';

  btn.addEventListener('click', function(){
    haptic();
    btn.style.transform = 'scale(.9)';
    var dark = false;
    try{ dark = !!(window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches); }catch(_){}
    var reduce = false;
    try{ reduce = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); }catch(_){}
    if(reduce){ location.href = 'index.html'; return; }
    var ov = document.createElement('div');
    ov.style.cssText = 'position:fixed;inset:0;z-index:2147483000;opacity:0;transition:opacity .2s ease;background:'
      + (dark ? '#141317' : '#F2F0EC');
    document.body.appendChild(ov);
    requestAnimationFrame(function(){ ov.style.opacity = '1'; });
    setTimeout(function(){ location.href = 'index.html'; }, 210);
  });

  document.body.appendChild(btn);
})();
