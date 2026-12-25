/* MatSafe — « Le bilan du mois » (espace adhérent).
 * Ce que le club a fait pour l'hygiène sur un mois : cours suivis d'un nettoyage validé,
 * entretiens de zones, points signalés réglés. Chiffres publics (get_public_month), rien de nominatif.
 * Une notification le 1er du mois ouvre cet écran (data.go = 'bilan'). Ensuite, il reste dans la cloche
 * (onglet Club) jusqu'au 7 du mois, puis disparaît : pas de bannière sur l'accueil.
 */
(function(){
  if(!document.querySelector('.home-hero')) return;   // espace adhérent uniquement
  var URL_='https://enhyrejspgjywnqgmoth.supabase.co';
  var ANON='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVuaHlyZWpzcGdqeXducWdtb3RoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTAwNTgzNzgsImV4cCI6MjEwNTYzNDM3OH0.W0TDwJVB4hF7Xs0MmZGa0SRDq130lQUv4aCNGe_lAfo';
  var MOIS=['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
  function ls(k){ try{ return localStorage.getItem(k); }catch(_){ return null; } }
  function esc(x){ return String(x==null?'':x).replace(/[&<>"]/g,function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]; }); }
  function slug(){ return ls('matsafe_club_slug')||'demo-matsafe'; }
  function clubName(){ return ls('matsafe_club_name')||'votre club'; }
  function de(m){ return (/^[aeiouéè]/.test(m)?'d\u2019':'de ')+m; }
  function firstOf(off){ var d=new Date(); d.setDate(1); d.setMonth(d.getMonth()+off); return d; }
  function iso(d){ return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-01'; }

  // Salle de démo : pas de planning en base, on montre un mois type.
  var DEMO={ planned:96, done:91, prevPlanned:92, prevDone:83, zones:58, fixed:3 };
  function fetchMonth(d){
    if(slug()==='demo-matsafe') return Promise.resolve(DEMO);
    return fetch(URL_+'/rest/v1/rpc/get_public_month',{ method:'POST', headers:{ apikey:ANON, Authorization:'Bearer '+ANON, 'Content-Type':'application/json' }, body:JSON.stringify({ p_slug:slug(), p_month:iso(d) }) })
      .then(function(r){ if(!r.ok) throw new Error('HTTP '+r.status); return r.json(); });
  }

  var css=document.createElement('style'); css.textContent=
   '#blPanel{background:#F2F0EC;overflow:auto}'
  +'#blPanel .bl-top{padding:calc(env(safe-area-inset-top) + 14px) 20px 0}'
  +'#blPanel .bl-x{width:40px;height:40px;border-radius:50%;border:0;background:#fff;display:grid;place-items:center}'
  +'#blPanel .bl-x svg{width:18px;height:18px;fill:none;stroke:#0A0A0A;stroke-width:2.2;stroke-linecap:round}'
  +'#blPanel .bl-b{padding:14px 20px 44px}'
  +'#blPanel h1{font-family:Archivo,sans-serif;font-weight:900;font-size:34px;line-height:1.02;letter-spacing:-.02em;margin:0}'
  +'#blPanel .bl-lead{margin:10px 0 16px;color:#6B6B6B;font-size:15px;line-height:1.4}'
  +'#blPanel .bl-sw{display:flex;gap:6px;background:#E8E6E1;border-radius:999px;padding:4px;margin:0 0 16px}'
  +'#blPanel .bl-sw button{flex:1;border:0;border-radius:999px;padding:9px 10px;font:600 14px "IBM Plex Sans",sans-serif;background:transparent;color:#0A0A0A}'
  +'#blPanel .bl-sw button.on{background:#0A0A0A;color:#fff;font-weight:700}'
  +'#blPanel .bl-hero{background:#0A0A0A;color:#fff;border-radius:24px;padding:22px 20px 20px}'
  +'#blPanel .bl-hero b{display:block;font:900 64px/1 Archivo,sans-serif;letter-spacing:-.03em}'
  +'#blPanel .bl-hero span{display:block;margin-top:8px;font-size:15px;color:rgba(255,255,255,.75);line-height:1.35}'
  +'#blPanel .bl-delta{display:inline-flex;align-items:center;gap:6px;margin-top:14px;padding:6px 12px;border-radius:999px;font:700 13px "IBM Plex Sans",sans-serif;background:rgba(255,255,255,.12);color:#fff}'
  +'#blPanel .bl-delta.up{background:#2F7D4F}'
  +'#blPanel .bl-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:12px}'
  +'#blPanel .bl-c{background:#fff;border-radius:20px;padding:16px 16px 18px}'
  +'#blPanel .bl-c b{display:block;font:900 36px/1 Archivo,sans-serif;letter-spacing:-.02em}'
  +'#blPanel .bl-c span{display:block;margin-top:8px;font-size:13.5px;color:#3A3A3A;line-height:1.35}'
  +'#blPanel .bl-fix{display:flex;gap:12px;align-items:center;background:#fff;border-radius:20px;padding:16px;margin-top:12px}'
  +'#blPanel .bl-fix i{width:38px;height:38px;border-radius:50%;background:#2F7D4F;display:grid;place-items:center;flex:none}'
  +'#blPanel .bl-fix i svg{width:20px;height:20px;fill:none;stroke:#fff;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}'
  +'#blPanel .bl-fix p{margin:0;font-size:14.5px;line-height:1.4}#blPanel .bl-fix p b{font-family:Archivo,sans-serif}'
  +'#blPanel .bl-empty{background:#fff;border-radius:22px;padding:22px 20px;font-size:15px;line-height:1.45;color:#3A3A3A}'
  +'#blPanel .bl-note{text-align:center;margin:18px 8px 0;font-size:11.5px;color:#8A8781;line-height:1.45}'
  +'#blRow .ar-ic{width:34px;height:34px;border-radius:50%;background:#0A0A0A;display:grid;place-items:center;flex:none}'
  +'#blRow .ar-ic svg{width:17px;height:17px;fill:none;stroke:#fff;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}'
  +'#blRow{display:flex;align-items:center}#blRow .ar-t{flex:1;margin-left:12px;min-width:0;text-align:left}'
  +'#blRow .ar-t b{display:block;font-family:Archivo,sans-serif;font-size:16.5px;color:#0A0A0A}#blRow .ar-t span{font-size:13.5px;color:#6B6B6B}'
  +'#blRow .ar-ch{width:18px;height:18px;fill:none;stroke:#0A0A0A;stroke-width:2.2;stroke-linecap:round;flex:none}';
  document.head.appendChild(css);

  var P=document.createElement('div'); P.className='ffull'; P.id='blPanel'; P.setAttribute('aria-hidden','true'); document.body.appendChild(P);
  function close(){ P.classList.remove('on'); P.setAttribute('aria-hidden','true'); }
  window.msBilanClose=function(){ if(P.classList.contains('on')){ close(); return true; } return false; };

  var OFF=-1;   // -1 = mois dernier, 0 = mois en cours
  function open(off){
    if(off!=null) OFF=off;
    var d=firstOf(OFF), m=MOIS[d.getMonth()];
    P.innerHTML='<div class="bl-top"><button class="bl-x" type="button" aria-label="Retour"><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg></button></div>'
      +'<div class="bl-b"><h1>Bilan '+de(m)+'</h1><p class="bl-lead">Ce que votre club a fait pour votre hygiène en '+m+'.</p>'

      +'<div id="blBox"><div class="bl-empty">Chargement…</div></div>'
      +'<p class="bl-note">Chiffres issus des nettoyages validés par le club dans MatSafe. Les retours restent anonymes.</p></div>';
    P.classList.add('on'); P.setAttribute('aria-hidden','false');
    P.querySelector('.bl-x').onclick=close;
    var mine=OFF;
    fetchMonth(d).then(function(x){ if(mine!==OFF||!P.classList.contains('on')) return; render(x, d); })
      .catch(function(){ var b=document.getElementById('blBox'); if(b) b.innerHTML='<div class="bl-empty">Impossible de charger le bilan. Vérifiez votre connexion puis réessayez.</div>'; });
  }
  function render(x, d){
    var box=document.getElementById('blBox'); if(!box) return;
    if(!x || (!x.planned && !x.zones && !x.fixed)){ box.innerHTML='<div class="bl-empty">Pas encore de nettoyage enregistré pour ce mois. Le bilan se remplit au fil des validations du club.</div>'; return; }
    var pct=x.planned?Math.round(100*x.done/x.planned):null, prev=x.prevPlanned?Math.round(100*x.prevDone/x.prevPlanned):null;
    var pm=MOIS[(d.getMonth()+11)%12], delta='';
    if(pct!=null && prev!=null){ var dl=pct-prev;
      delta=dl>0?'<span class="bl-delta up">+'+dl+' points par rapport à '+pm+'</span>'
           :dl===0?'<span class="bl-delta">Aussi bien qu\u2019en '+pm+'</span>':''; }
    box.innerHTML=(pct!=null?'<div class="bl-hero"><b>'+pct+' %</b><span>des cours ont été suivis d\u2019un nettoyage validé</span>'+delta+'</div>':'')
      +'<div class="bl-grid"><div class="bl-c"><b>'+x.done+'</b><span>nettoyages de tatami validés après les cours</span></div>'
      +'<div class="bl-c"><b>'+x.zones+'</b><span>entretiens de vestiaires, sanitaires et matériel</span></div></div>'
      +(x.fixed?'<div class="bl-fix"><i><svg viewBox="0 0 24 24"><path d="M5 12.5l4.2 4.2L19 7"/></svg></i><p><b>'+x.fixed+' point'+(x.fixed>1?'s':'')+'</b> signalé'+(x.fixed>1?'s':'')+' par les adhérents '+(x.fixed>1?'ont été réglés':'a été réglé')+' par le club.</p></div>':'');
  }

  /* ---------- Point d'entrée : la cloche (onglet Club), du 1er au 7 du mois seulement ---------- */
  var DAYS=7, today=new Date();
  if(today.getDate()<=DAYS){
    var lm=MOIS[firstOf(-1).getMonth()], until=today.getDate()===DAYS?'Disponible jusqu\u2019à ce soir':'Disponible jusqu\u2019au '+DAYS+' '+MOIS[today.getMonth()];
    css.textContent+='#blCard{display:flex;align-items:center;gap:12px;width:100%;border:0;text-align:left;background:#0A0A0A;color:#fff;border-radius:22px;padding:16px 16px;margin:0 0 14px;font:inherit}'
      +'#blCard i{width:38px;height:38px;border-radius:50%;background:rgba(255,255,255,.14);display:grid;place-items:center;flex:none}'
      +'#blCard i svg{width:19px;height:19px;fill:none;stroke:#fff;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}'
      +'#blCard span{flex:1;min-width:0}#blCard b{display:block;font:800 17px Archivo,sans-serif}#blCard small{display:block;margin-top:2px;font-size:13px;color:rgba(255,255,255,.7)}'
      +'#blCard > svg{width:18px;height:18px;fill:none;stroke:#fff;stroke-width:2.2;stroke-linecap:round;flex:none}';
    var view=document.querySelector('.view[data-view="club"]');
    if(view){
      var card=document.createElement('button'); card.type='button'; card.id='blCard';
      card.innerHTML='<i><svg viewBox="0 0 24 24"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg></i><span><b>Bilan '+de(lm)+'</b><small>'+until+'</small></span><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>';
      view.insertBefore(card, view.firstChild);
      card.addEventListener('click', function(){ openPdf(-1); });
    }
    if(window.msNewsKeys) msNewsKeys('bl',[iso(firstOf(-1))]);   // pastille rouge sur la cloche tant que non vu
  }

  // Le compte rendu du mois s'ouvre en PDF (fonction monthly-report), à la place de l'écran ci-dessus.
  function openPdf(off){
    var d=firstOf(off==null?-1:off);
    var url=URL_+'/functions/v1/monthly-report?club='+encodeURIComponent(slug())+'&month='+iso(d).slice(0,7);
    var C=window.Capacitor, B=null;
    try{ if(C&&C.isNativePlatform&&C.isNativePlatform()) B=(C.Plugins&&C.Plugins.Browser)||(C.registerPlugin&&C.registerPlugin('Browser')); }catch(_){}
    if(B&&B.open){ B.open({ url:url, presentationStyle:'popover' }).catch(function(){ open(off); }); return; }
    var w=null; try{ w=window.open(url,'_blank'); }catch(_){}
    if(!w) open(off);
  }
  window.MatSafeBilan={ open:openPdf };
})();
