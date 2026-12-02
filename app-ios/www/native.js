/* MatSafe — petites finitions natives partagées (vibration + transition).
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

let cssDone = false;
function injectCss(){
  if(cssDone) return; cssDone = true;
  const s = document.createElement('style');
  s.textContent =
  '.ms-leave{position:fixed;inset:0;z-index:9999;display:flex;flex-direction:column;align-items:center;'
  +'justify-content:center;gap:22px;background:var(--page,#F2F0EC);opacity:0;transition:opacity .22s ease}'
  +'.ms-leave.on{opacity:1}'
  +'.ms-leave .ms-logo{width:min(56vw,240px);height:auto;display:block;animation:ms-pop .45s cubic-bezier(.2,.9,.3,1.2) both}'
  +'.ms-leave .ms-bar{width:132px;height:4px;border-radius:4px;background:rgba(0,0,0,.08);overflow:hidden}'
  +'.ms-leave .ms-bar i{display:block;height:100%;width:40%;border-radius:4px;background:var(--brand,#C83F32);animation:ms-slide 1s ease-in-out infinite}'
  +'@keyframes ms-pop{from{opacity:0;transform:scale(.92)}to{opacity:1;transform:scale(1)}}'
  +'@keyframes ms-slide{0%{transform:translateX(-120%)}100%{transform:translateX(330%)}}'
  +'@media (prefers-color-scheme:dark){.ms-leave .ms-bar{background:rgba(255,255,255,.1)}}';
  document.head.appendChild(s);
}

/* Navigation « premium » : petite vibration + écran de transition de marque,
 * puis chargement de la page (utile car Fighter/Club sont volumineux). */
export function leaveTo(url, opts){
  opts = opts || {};
  haptic(opts.haptic || 'medium');
  injectCss();
  const ov = document.createElement('div'); ov.className = 'ms-leave';
  ov.innerHTML = '<picture><source srcset="logo-matsafe-white.png" media="(prefers-color-scheme:dark)">'
    + '<img src="logo-matsafe.png" alt="" class="ms-logo"></picture><div class="ms-bar"><i></i></div>';
  document.body.appendChild(ov);
  requestAnimationFrame(()=>ov.classList.add('on'));
  setTimeout(function(){ location.href = url; }, opts.delay || 460);
}
