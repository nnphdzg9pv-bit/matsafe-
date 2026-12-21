/* MatSafe — compte adhérent (inscription / connexion / déconnexion / suppression).
 * Supabase Auth e-mail + mot de passe. Le prénom part dans les métadonnées : le
 * déclencheur on_auth_user_created le recopie dans public.profiles.first_name.
 * Aucun secret ici : seule la clé publique (anon) est utilisée, comme partout dans l'app.
 */
(function(){
  var URL_='https://enhyrejspgjywnqgmoth.supabase.co';
  var ANON='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVuaHlyZWpzcGdqeXducWdtb3RoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTAwNTgzNzgsImV4cCI6MjEwNTYzNDM3OH0.W0TDwJVB4hF7Xs0MmZGa0SRDq130lQUv4aCNGe_lAfo';
  var K_SES='matsafe_adh_session_v1', K_FN='matsafe_user_first_name';
  if(!document.querySelector('.home-hero')) return;   // espace adhérent uniquement

  function ses(){ try{ return JSON.parse(localStorage.getItem(K_SES)||'null'); }catch(_){ return null; } }
  function setSes(s){ try{ if(s) localStorage.setItem(K_SES, JSON.stringify(s)); else localStorage.removeItem(K_SES); }catch(_){ } }
  function connected(){ return !!ses(); }
  function esc(x){ return String(x).replace(/[&<>"]/g,function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]; }); }
  function api(path, body, token){
    return fetch(URL_+path,{ method:'POST', headers:{ 'apikey':ANON, 'Authorization':'Bearer '+(token||ANON), 'Content-Type':'application/json' }, body:JSON.stringify(body||{}) })
      .then(function(r){ return r.text().then(function(t){ var j={}; try{ j=t?JSON.parse(t):{}; }catch(_){ } if(!r.ok){ var e=new Error(j.msg||j.error_description||j.message||j.error||('HTTP '+r.status)); e.code=j.error_code||j.code||r.status; throw e; } return j; }); });
  }
  function keep(j){ if(!j||!j.access_token) return null; var s={ at:j.access_token, rt:j.refresh_token, exp:Date.now()+((j.expires_in||3600)-60)*1000, uid:j.user&&j.user.id, email:j.user&&j.user.email }; setSes(s); return s; }
  function fresh(){ var s=ses(); if(!s) return Promise.reject(new Error('no_session')); if(Date.now()<s.exp) return Promise.resolve(s);
    return api('/auth/v1/token?grant_type=refresh_token',{ refresh_token:s.rt }).then(keep); }
  function loadName(s){
    return fetch(URL_+'/rest/v1/profiles?select=first_name&id=eq.'+encodeURIComponent(s.uid),{ headers:{ 'apikey':ANON, 'Authorization':'Bearer '+s.at } })
      .then(function(r){ return r.ok?r.json():[]; }).then(function(rows){ var fn=rows&&rows[0]&&rows[0].first_name; if(fn){ try{ localStorage.setItem(K_FN, fn); }catch(_){ } } });
  }
  function frErr(e){ var m=String(e&&e.message||'').toLowerCase(), c=String(e&&e.code||'');
    if(/already|registered|exists/.test(m)||c==='user_already_exists') return 'Un compte existe déjà avec cet e-mail. Connectez-vous.';
    if(/invalid login|invalid_credentials/.test(m)||c==='invalid_credentials') return 'E-mail ou mot de passe incorrect.';
    if(/not confirmed/.test(m)||c==='email_not_confirmed') return 'Confirmez d\u2019abord votre e-mail avec le lien reçu, puis connectez-vous.';
    if(/password/.test(m)) return 'Mot de passe trop faible : 8 caractères minimum.';
    if(/email/.test(m)) return 'Cet e-mail ne semble pas valide.';
    if(/fetch|network|load failed/.test(m)) return 'Pas de connexion internet. Réessayez dans un instant.';
    return 'Une erreur est survenue. Réessayez dans un instant.'; }
  function repaint(){ if(typeof window.msPaintHero==='function') window.msPaintHero(); paintRows(); }

  /* ---------- Styles ---------- */
  var css=document.createElement('style'); css.textContent=
   '#adhRow{display:flex;align-items:center}'
  +'#adhRow .ar-ic{width:34px;height:34px;border-radius:50%;background:#0A0A0A;display:grid;place-items:center;flex:none}'
  +'#adhRow .ar-ic svg{width:17px;height:17px;fill:none;stroke:#fff;stroke-width:2;stroke-linecap:round}'
  +'#adhRow .ar-t{flex:1;margin-left:12px;min-width:0;text-align:left}#adhRow .ar-t b{display:block;font-family:Archivo,sans-serif;font-size:16.5px;color:#0A0A0A}'
  +'#adhRow .ar-t span{font-size:13.5px;color:#6B6B6B}#adhRow .ar-ch{width:18px;height:18px;fill:none;stroke:#0A0A0A;stroke-width:2.2;stroke-linecap:round;flex:none}'
  +'#adhPanel{background:#F2F0EC;overflow:auto}#adhPanel .ap-top{padding:calc(env(safe-area-inset-top) + 14px) 20px 0}'
  +'#adhPanel .ap-x{width:40px;height:40px;border-radius:50%;border:0;background:#fff;display:grid;place-items:center}#adhPanel .ap-x svg{width:18px;height:18px;fill:none;stroke:#0A0A0A;stroke-width:2.2;stroke-linecap:round}'
  +'#adhPanel .ap-b{padding:14px 20px 40px}#adhPanel h1{font-family:Archivo,sans-serif;font-weight:900;font-size:34px;line-height:1.02;letter-spacing:-.02em;margin:0}'
  +'#adhPanel .ap-lead{margin:10px 0 22px;color:#6B6B6B;font-size:15px;line-height:1.4}'
  +'#adhPanel .ap-card{background:#fff;border-radius:22px;padding:4px 18px}'
  +'#adhPanel label{display:block;padding:11px 0}#adhPanel label+label{border-top:1px solid #E8E6E1}'
  +'#adhPanel label span{display:block;font-size:12px;color:#6B6B6B;margin-bottom:3px}'
  +'#adhPanel input{width:100%;border:0;outline:0;background:transparent;font:16px "IBM Plex Sans",system-ui,sans-serif;color:#0A0A0A;padding:2px 0}'
  +'#adhPanel .ap-go{margin-top:18px;width:100%;height:54px;border-radius:999px;border:0;background:#0A0A0A;color:#fff;font:800 16px Archivo,sans-serif}'
  +'#adhPanel .ap-go[disabled]{opacity:.35}#adhPanel .ap-alt{text-align:center;margin:16px 0 0;font-size:14px;color:#6B6B6B}'
  +'#adhPanel .ap-alt button{border:0;background:none;font:inherit;color:#0A0A0A;font-weight:700;text-decoration:underline;padding:0}'
  +'#adhPanel .ap-err{margin:12px 2px 0;font-size:13.5px;color:#C83E31;min-height:18px}'
  +'#adhPanel .ap-note{text-align:center;margin:22px 0 0;font-size:11.5px;color:#8A8781;line-height:1.45}'
  +'#adhPanel .ap-ok{background:#fff;border-radius:22px;padding:22px 18px;font-size:15px;line-height:1.45}';
  document.head.appendChild(css);

  /* ---------- Ligne « Crée ton compte » sur l'accueil ---------- */
  var fine=document.querySelector('.home-fine');
  var row=document.createElement('a'); row.href='#'; row.id='adhRow'; row.className=fine?fine.className:'home-fine';
  row.innerHTML='<span class="ar-ic"><svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg></span>'
    +'<span class="ar-t"><b>Créez votre compte</b><span>Gardez votre photo, recevez les réponses du club</span></span>'
    +'<svg class="ar-ch" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>';
  if(fine) fine.parentNode.insertBefore(row, fine);
  row.addEventListener('click', function(e){ e.preventDefault(); open('signup'); });

  /* ---------- Lignes du compte dans les Réglages ---------- */
  var list=document.querySelector('#setSheet .card.list');
  function mkRow(id, label, icon){ var b=document.createElement('button'); b.className='lrow'; b.type='button'; b.id=id;
    b.innerHTML='<span class="lic"><svg viewBox="0 0 24 24">'+icon+'</svg></span><span class="lt">'+label+'</span>'; return b; }
  var rAcc=mkRow('setAcc','Créer mon compte ou me connecter','<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>');
  var rOut=mkRow('setOut','Se déconnecter','<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H4"/>');
  var rDel=mkRow('setDel','Supprimer mon compte','<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>');
  if(list){ list.insertBefore(rAcc, list.firstChild); list.appendChild(rOut); list.appendChild(rDel); }
  function closeSettings(){ var s=document.getElementById('setX'); if(s) s.click(); }
  rAcc.addEventListener('click', function(){ closeSettings(); open('signup'); });
  rOut.addEventListener('click', function(){
    var s=ses(); if(s) api('/auth/v1/logout',{},s.at).catch(function(){});
    setSes(null); try{ localStorage.removeItem(K_FN); }catch(_){ } repaint(); closeSettings();
  });
  var delArm=0;
  rDel.addEventListener('click', function(){
    var lt=rDel.querySelector('.lt');
    if(Date.now()-delArm>4000){ delArm=Date.now(); lt.textContent='Appuyez encore pour supprimer définitivement'; setTimeout(function(){ if(Date.now()-delArm>=4000) lt.textContent='Supprimer mon compte'; },4100); return; }
    delArm=0; lt.textContent='Suppression…';
    fresh().then(function(s){ return api('/rest/v1/rpc/account_self_delete',{},s.at); })
      .then(function(){ setSes(null); try{ localStorage.removeItem(K_FN); }catch(_){ } lt.textContent='Supprimer mon compte'; repaint(); closeSettings(); })
      .catch(function(e){ lt.textContent=frErr(e); setTimeout(function(){ lt.textContent='Supprimer mon compte'; },3500); });
  });
  function paintRows(){ var c=connected(); row.hidden=c; row.style.display=c?'none':'flex'; rAcc.hidden=c; rOut.hidden=!c; rDel.hidden=!c; }

  /* ---------- Panneau plein écran ---------- */
  var P=document.createElement('div'); P.className='ffull'; P.id='adhPanel'; P.setAttribute('aria-hidden','true'); document.body.appendChild(P);
  function close(){ P.classList.remove('on'); P.setAttribute('aria-hidden','true'); }
  window.msAdhPanelClose=function(){ if(P.classList.contains('on')){ close(); return true; } return false; };
  function field(id,label,type,ac,ph){ return '<label><span>'+label+'</span><input id="'+id+'" type="'+type+'" autocomplete="'+ac+'"'+(ph?' placeholder="'+ph+'"':'')+(type==='email'?' autocapitalize="off" autocorrect="off" spellcheck="false" inputmode="email"':'')+'></label>'; }
  function open(mode, preEmail){
    var up=mode==='signup';
    P.innerHTML='<div class="ap-top"><button class="ap-x" type="button" aria-label="Fermer"><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg></button></div>'
      +'<div class="ap-b"><h1>'+(up?'Créez votre compte':'Content de vous revoir')+'</h1>'
      +'<p class="ap-lead">'+(up?'Pour que l\u2019app vous dise bonjour et vous prévienne quand votre club répond à vos retours.':'Connectez-vous pour retrouver votre compte sur ce téléphone.')+'</p>'
      +'<div class="ap-card">'+(up?field('apFn','Prénom','text','given-name'):'')+field('apEm','E-mail','email','email')+field('apPw',up?'Mot de passe (8 caractères min.)':'Mot de passe','password',up?'new-password':'current-password')+'</div>'
      +'<div class="ap-err" id="apErr"></div>'
      +'<button class="ap-go" id="apGo" type="button" disabled>'+(up?'Créer mon compte':'Se connecter')+'</button>'
      +'<p class="ap-alt">'+(up?'Déjà un compte ? <button type="button" data-m="login">Se connecter</button>':'Pas encore de compte ? <button type="button" data-m="signup">Créer mon compte</button>')+'</p>'
      +'<p class="ap-note">Votre club ne voit ni votre e-mail ni votre mot de passe. Vos retours restent anonymes.</p></div>';
    P.classList.add('on'); P.setAttribute('aria-hidden','false');
    P.querySelector('.ap-x').onclick=close;
    P.querySelector('.ap-alt button').onclick=function(){ open(this.getAttribute('data-m')); };
    var go=P.querySelector('#apGo'), err=P.querySelector('#apErr');
    function vals(){ return { fn:up?(P.querySelector('#apFn').value||'').trim():'', em:(P.querySelector('#apEm').value||'').trim(), pw:P.querySelector('#apPw').value||'' }; }
    function check(){ var v=vals(); go.disabled=!( (!up||v.fn.length>=1) && /.+@.+\..+/.test(v.em) && v.pw.length>=(up?8:1) ); }
    P.querySelectorAll('input').forEach(function(i){ i.addEventListener('input', function(){ err.textContent=''; check(); }); });
    go.onclick=function(){
      var v=vals(); go.disabled=true; go.textContent=up?'Création…':'Connexion…'; err.textContent='';
      var p= up ? api('/auth/v1/signup',{ email:v.em, password:v.pw, data:{ first_name:v.fn.slice(0,40) } })
                : api('/auth/v1/token?grant_type=password',{ email:v.em, password:v.pw });
      p.then(function(j){
        // E-mail déjà utilisé : Supabase répond 200 avec un compte sans identité (pas d'erreur).
        if(up && j && !j.access_token && j.user && Array.isArray(j.user.identities) && !j.user.identities.length){
          open('login', v.em); var e2=P.querySelector('#apErr'); if(e2) e2.textContent='Un compte existe déjà avec cet e-mail. Connectez-vous avec son mot de passe.'; return;
        }
        var s=keep(j);
        if(!s){   // confirmation par e-mail demandée par le projet
          P.querySelector('.ap-b').innerHTML='<h1>Vérifiez vos e-mails</h1><p class="ap-lead">Un lien de confirmation vient d\u2019être envoyé à <b>'+esc(v.em)+'</b>. Cliquez dessus, puis revenez vous connecter.</p><button class="ap-go" type="button" id="apLog">Me connecter</button>';
          P.querySelector('#apLog').onclick=function(){ open('login'); }; return;
        }
        if(up){ try{ localStorage.setItem(K_FN, v.fn.slice(0,40)); }catch(_){ } return close(), repaint(); }
        return loadName(s).then(function(){ close(); repaint(); });
      }).catch(function(e){ err.textContent=frErr(e); go.textContent=up?'Créer mon compte':'Se connecter'; check(); });
    };
    if(preEmail){ P.querySelector('#apEm').value=preEmail; check(); }
    setTimeout(function(){ var f=preEmail?P.querySelector('#apPw'):P.querySelector('input'); try{ f&&f.focus(); }catch(_){ } },60);
  }
  window.msOpenAccount=open;
  paintRows();
  // Prénom à jour si le compte existe déjà sur ce téléphone
  if(connected()) fresh().then(loadName).then(repaint).catch(function(){});
})();
