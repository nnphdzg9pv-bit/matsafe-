/* MatSafe — finitions natives partagées (vibration + navigation sûre).
 * Tout est protégé : si le natif n'est pas là (navigateur), on dégrade proprement. */

const Cap = window.Capacitor || null;
export const isNative = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());

let Haptics = null;
try{ if(isNative && Cap.registerPlugin) Haptics = Cap.registerPlugin('Haptics'); }catch(_){}

/* Retour haptique. kind : 'light' | 'medium' | 'heavy' | 'success' | 'warning' | 'error' */
export function haptic(kind){
  kind = kind || 'light';
  try{
    if(Haptics){
      if(kind==='success' || kind==='warning' || kind==='error'){ Haptics.notification({ type: kind.toUpperCase() }); return; }
      const style = ({ light:'LIGHT', medium:'MEDIUM', heavy:'HEAVY' })[kind] || 'LIGHT';
      Haptics.impact({ style }); return;
    }
  }catch(_){}
  // Repli navigateur (Android / PWA) : API Vibration si disponible.
  try{ if(navigator.vibrate) navigator.vibrate(kind==='heavy'?28:10); }catch(_){}
}

/* Supprime tout écran de transition résiduel (ancien overlay « .ms-leave »).
 * Sécurité anti-blocage : une page restaurée depuis le cache de retour arrière
 * pouvait rester coincée sur l'écran crème (logo + barre). On l'enlève toujours. */
export function clearLeave(){
  try{ var n=document.querySelectorAll('.ms-leave'); for(var i=0;i<n.length;i++) n[i].remove(); }catch(_){}
}
try{
  clearLeave();
  addEventListener('pageshow', clearLeave);
  addEventListener('load', clearLeave);
  document.addEventListener('visibilitychange', function(){ if(document.visibilityState==='visible') clearLeave(); });
}catch(_){}

/* Accueil de l'espace courant, selon le rôle mémorisé. */
export function spaceHome(){
  try{
    var r = localStorage.getItem('matsafe_app_role');
    if(r==='adherent') return 'fighter.html';
    if(r==='staff') return 'app.html';
  }catch(_){}
  return 'index.html';
}

/* Retour EXPLICITE vers une page parente : remplace l'entrée d'historique
 * (pas d'empilement, pas de history.back() hasardeux). */
export function goBack(fallback){
  haptic('light');
  try{ location.replace(fallback || spaceHome()); }
  catch(_){ location.href = fallback || spaceHome(); }
}

/* Navigation AVANT directe : vibration seulement, plus aucun écran de marque. */
export function leaveTo(url, opts){
  opts = opts || {};
  haptic(opts.haptic || 'medium');
  location.href = url;
}

/* Geste : balayage depuis le bord gauche de l'écran = même action que le Retour. */
export function edgeSwipeBack(fn){
  if(typeof fn !== 'function') return;
  var x0=null, y0=0, t0=0;
  addEventListener('touchstart', function(e){
    var t = e.touches && e.touches[0];
    if(t && t.clientX <= 26){ x0=t.clientX; y0=t.clientY; t0=Date.now(); } else { x0=null; }
  }, {passive:true});
  addEventListener('touchend', function(e){
    if(x0==null) return;
    var t = e.changedTouches && e.changedTouches[0];
    var ok = t && (t.clientX - x0) > 60 && Math.abs(t.clientY - y0) < 55 && (Date.now() - t0) < 700;
    x0=null;
    if(ok){ try{ fn(); }catch(_){} }
  }, {passive:true});
}
