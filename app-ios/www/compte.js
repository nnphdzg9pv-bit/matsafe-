/* MATSAFE — compte adhérent (inscription / connexion / déconnexion / suppression).
 * Supabase Auth e-mail + mot de passe, confirmé par un code reçu par e-mail (6 à 8 chiffres selon le réglage du projet). Le prénom part dans les métadonnées : le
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
  function api(path, body, token, method){
    return fetch(URL_+path,{ method:method||'POST', headers:{ 'apikey':ANON, 'Authorization':'Bearer '+(token||ANON), 'Content-Type':'application/json' }, body:JSON.stringify(body||{}) })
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
    if(c==='otp_expired'||/token has expired|otp|invalid token/.test(m)) return 'Code incorrect ou expiré. Vérifiez-le ou demandez-en un nouveau.';
    if(c==='429'||/rate limit|too many|security purposes/.test(m)) return 'Trop de demandes d\u2019affilée. Patientez une minute puis réessayez.';
    if(/already|registered|exists/.test(m)||c==='user_already_exists') return 'Un compte existe déjà avec cet e-mail. Connectez-vous.';
    if(/invalid login|invalid_credentials/.test(m)||c==='invalid_credentials') return 'E-mail ou mot de passe incorrect.';
    if(c==='same_password'||/different from the old/.test(m)) return 'Choisissez un mot de passe différent de l\u2019ancien.';
    if(/password/.test(m)) return 'Mot de passe trop faible : 8 caractères minimum.';
    if(/sending|smtp/.test(m)) return 'L\u2019e-mail n\u2019a pas pu partir. Réessayez dans un instant.';
    if(/email/.test(m)) return 'Cet e-mail ne semble pas valide.';
    if(/fetch|network|load failed/.test(m)) return 'Pas de connexion internet. Réessayez dans un instant.';
    return 'Une erreur est survenue. Réessayez dans un instant.'; }
  function repaint(){ if(typeof window.msPaintHero==='function') window.msPaintHero(); paintRows(); try{ document.dispatchEvent(new Event('matsafe:account')); }catch(_){ } }

  /* ---------- Styles ---------- */
  var css=document.createElement('style'); css.textContent=
   '#adhRow,#pcRow{display:flex;align-items:center}'
  +'#adhRow .ar-ic{width:34px;height:34px;border-radius:50%;background:#0A0A0A;display:grid;place-items:center;flex:none}'
  +'#adhRow .ar-ic svg{width:17px;height:17px;fill:none;stroke:#fff;stroke-width:2;stroke-linecap:round}'
  +'#adhRow .ar-t{flex:1;margin-left:12px;min-width:0;text-align:left}#adhRow .ar-t b{display:block;font-family:Archivo,sans-serif;font-size:16.5px;color:#0A0A0A}'
  +'#adhRow .ar-t span{font-size:13.5px;color:#6B6B6B}#adhRow .ar-ch{width:18px;height:18px;fill:none;stroke:#0A0A0A;stroke-width:2.2;stroke-linecap:round;flex:none}'
  +'#adhPanel{background:#F2F0EC;overflow:auto}#adhPanel .ap-top{padding:calc(env(safe-area-inset-top) + 14px) 20px 0}'
  +'#adhPanel .ap-x{width:40px;height:40px;border-radius:50%;border:0;background:#fff;display:grid;place-items:center}#adhPanel .ap-x svg{width:18px;height:18px;fill:none;stroke:#0A0A0A;stroke-width:2.2;stroke-linecap:round}'
  +'#adhPanel .ap-b{padding:14px 20px 40px}#adhPanel h1{font-family:"IBM Plex Sans",sans-serif;font-weight:800;font-size:30px;line-height:1.1;letter-spacing:-.02em;margin:0}'
  +'#adhPanel .ap-lead{margin:10px 0 22px;color:#6B6B6B;font-size:15px;line-height:1.4}'
  +'#adhPanel .ap-card{background:#fff;border-radius:22px;padding:4px 18px}'
  +'#adhPanel label{display:block;padding:11px 0}#adhPanel label+label{border-top:1px solid #E8E6E1}'
  +'#adhPanel label span{display:block;font-size:12px;color:#6B6B6B;margin-bottom:3px}'
  +'#adhPanel input{width:100%;border:0;outline:0;background:transparent;font:16px "IBM Plex Sans",system-ui,sans-serif;color:#0A0A0A;padding:2px 0}'
  +'#adhPanel .ap-go{margin-top:18px;width:100%;height:54px;border-radius:999px;border:0;background:#0A0A0A;color:#fff;font:700 16px "IBM Plex Sans",sans-serif}'
  +'#adhPanel .ap-go.ap-soft{margin-top:10px;background:rgba(22,23,24,.06);color:#0A0A0A}'
  +'#adhPanel .ap-go[disabled]{opacity:.35}#adhPanel .ap-alt{text-align:center;margin:16px 0 0;font-size:14px;color:#6B6B6B}'
  +'#adhPanel .ap-alt button{border:0;background:none;font:inherit;color:#0A0A0A;font-weight:700;text-decoration:underline;padding:0}'
  +'#adhPanel .ap-err{margin:12px 2px 0;font-size:13.5px;color:#C83E31;min-height:18px}'
  +'#adhPanel .ap-note{text-align:center;margin:22px 0 0;font-size:11.5px;color:#8A8781;line-height:1.45}'
  +'#adhPanel .ap-pw{position:relative}#adhPanel .ap-pw input{padding-right:78px}#adhPanel .ap-eye{position:absolute;right:0;bottom:10px;border:0;background:#F2F0EC;border-radius:999px;padding:5px 11px;font:600 12.5px "IBM Plex Sans",sans-serif;color:#0A0A0A}'
  +'#adhPanel .ap-code{font:700 30px Archivo,sans-serif!important;letter-spacing:.28em;text-align:center;padding:8px 0!important}'
  +'#adhPanel .ap-forgot{text-align:right;margin:10px 4px 0}#adhPanel .ap-forgot button{border:0;background:none;font:600 14px "IBM Plex Sans",sans-serif;color:#0A0A0A;text-decoration:underline;padding:0}'
  +'#adhPanel .ap-ok{background:#fff;border-radius:22px;padding:22px 18px;font-size:15px;line-height:1.45}';
  document.head.appendChild(css);

  /* ---------- Ligne « Crée ton compte » sur l'accueil ---------- */
  var fine=document.querySelector('.home-fine');
  var row=document.createElement('a'); row.href='#'; row.id='adhRow'; row.className=fine?fine.className:'home-fine';
  row.innerHTML='<span class="ar-ic"><svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg></span>'
    +'<span class="ar-t"><b>Créer un compte ou se connecter</b><span>Gardez votre photo, recevez les réponses du club</span></span>'
    +'<svg class="ar-ch" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>';
  if(fine) fine.parentNode.insertBefore(row, fine);
  row.addEventListener('click', function(e){ e.preventDefault(); open('choose'); });

  /* ---------- Lignes du compte dans les Réglages ---------- */
  var list=document.querySelector('#setSheet .card.list');
  function mkRow(id, label, icon){ var b=document.createElement('button'); b.className='lrow'; b.type='button'; b.id=id;
    b.innerHTML='<span class="lic"><svg viewBox="0 0 24 24">'+icon+'</svg></span><span class="lt">'+label+'</span>'; return b; }
  var rAcc=mkRow('setAcc','Créer mon compte ou me connecter','<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>');
  var rOut=mkRow('setOut','Se déconnecter','<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H4"/>');
  var rDel=mkRow('setDel','Supprimer mon compte','<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>');
  if(list){ list.insertBefore(rAcc, list.firstChild); list.appendChild(rOut); list.appendChild(rDel); }
  function closeSettings(){ var s=document.getElementById('setX'); if(s) s.click(); }
  rAcc.addEventListener('click', function(){ closeSettings(); open('choose'); });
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
  function field(id,label,type,ac,extra){ return '<label><span>'+label+'</span><input id="'+id+'" type="'+type+'" autocomplete="'+ac+'"'+(type==='email'?' autocapitalize="off" autocorrect="off" spellcheck="false" inputmode="email"':'')+(extra||'')+'></label>'; }
  var EYE='<button type="button" class="ap-eye" aria-label="Afficher le mot de passe">Afficher</button>';
  function pwField(id,label,ac){ return '<label class="ap-pw"><span>'+label+'</span><input id="'+id+'" type="password" autocomplete="'+ac+'">'+EYE+'</label>'; }
  var NOTE='<p class="ap-note">Votre club ne voit ni votre e-mail ni votre mot de passe. Vos retours restent anonymes.</p>';
  var backTo=null;   // écran de choix à rouvrir avec la flèche retour
  // Écran générique : titre, texte, contenu de la carte, bouton, liens du bas.
  function screen(o){
    P.innerHTML='<div class="ap-top"><button class="ap-x" type="button" aria-label="'+(o.back?'Retour':'Fermer')+'"><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg></button></div>'
      +'<div class="ap-b"><h1>'+o.title+'</h1><p class="ap-lead">'+o.lead+'</p>'
      +(o.card?'<div class="ap-card">'+o.card+'</div>':'')+(o.under||'')
      +'<div class="ap-err" id="apErr" role="alert"></div>'
      +'<button class="ap-go" id="apGo" type="button" disabled>'+o.go+'</button>'
      +(o.alt?'<p class="ap-alt">'+o.alt+'</p>':'')+(o.note===false?'':NOTE)+'</div>';
    P.classList.add('on'); P.setAttribute('aria-hidden','false');
    P.querySelector('.ap-x').onclick=o.back||backTo||close;
    P.querySelectorAll('.ap-eye').forEach(function(b){ b.onclick=function(){ var i=b.parentNode.querySelector('input'); var sh=i.type==='password'; i.type=sh?'text':'password'; b.textContent=sh?'Masquer':'Afficher'; b.setAttribute('aria-label',sh?'Masquer le mot de passe':'Afficher le mot de passe'); }; });
    var go=P.querySelector('#apGo'), err=P.querySelector('#apErr');
    function check(){ go.disabled=!o.valid(); }
    P.querySelectorAll('input').forEach(function(i){ i.addEventListener('input', function(){ err.textContent=''; check(); }); });
    P.querySelectorAll('[data-go]').forEach(function(b){ b.onclick=function(){ o.links[b.getAttribute('data-go')](); }; });
    go.onclick=function(){ var t=go.textContent; go.disabled=true; go.textContent=o.busy; err.textContent='';
      Promise.resolve().then(o.submit).catch(function(e){ if(P.contains(go)){ err.textContent=frErr(e); go.textContent=t; check(); } }); };
    if(o.init) o.init(check);
    check();
    setTimeout(function(){ var f=P.querySelector(o.focus||'input'); try{ f&&f.focus(); }catch(_){ } },60);
    return { err:err };
  }
  function $(id){ var e=P.querySelector('#'+id); return e?e.value:''; }
  var okMail=function(e){ return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e); };
  function done(s, fn){ if(fn){ try{ localStorage.setItem(K_FN, fn); }catch(_){ } close(); repaint(); return; }
    return loadName(s).then(function(){ close(); repaint(); }, function(){ close(); repaint(); }); }

  // 1. Inscription
  function signup(pre){
    screen({ title:'Créez votre compte', lead:'Pour que l\u2019app vous dise bonjour et vous prévienne quand votre club répond à vos retours.',
      card: field('apFn','Prénom','text','given-name')+field('apEm','E-mail','email','email')+pwField('apPw','Mot de passe (8 caractères min.)','new-password'),
      go:'Créer mon compte', busy:'Création…',
      alt:'Déjà un compte ? <button type="button" data-go="login">Se connecter</button>', links:{ login:function(){ login($('apEm').trim()); } },
      init:function(){ if(pre&&pre.em){ P.querySelector('#apEm').value=pre.em; } if(pre&&pre.fn){ P.querySelector('#apFn').value=pre.fn; } },
      valid:function(){ return $('apFn').trim().length>=1 && okMail($('apEm').trim()) && $('apPw').length>=8; },
      submit:function(){ var fn=$('apFn').trim().slice(0,40), em=$('apEm').trim().toLowerCase(), pw=$('apPw');
        return api('/auth/v1/signup',{ email:em, password:pw, data:{ first_name:fn } }).then(function(j){
          var u=j&&(j.user||j); if(j && !j.access_token && u && Array.isArray(u.identities) && !u.identities.length){
            login(em); P.querySelector('#apErr').textContent='Un compte existe déjà avec cet e-mail. Connectez-vous avec son mot de passe.'; return; }
          var s=keep(j); if(s) return done(s, fn);
          code({ kind:'signup', em:em, fn:fn });
        }); } });
  }
  // 2. Code reçu par e-mail (confirmation d'inscription ou mot de passe oublié)
  function code(c){
    var rec=c.kind==='recovery', wait=0, tm=null;
    var v=screen({ title:'Entrez le code', lead:'Nous venons d\u2019envoyer un code à <b>'+esc(c.em)+'</b>. Pensez à regarder dans les courriers indésirables.',
      card:'<label><span>Code reçu par e-mail</span><input id="apCode" class="ap-code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="8" pattern="[0-9]*" placeholder="••••••••"></label>',
      go:'Valider', busy:'Vérification…', note:false, back:function(){ clearInterval(tm); rec?login(c.em):signup({ em:c.em, fn:c.fn }); },
      alt:'<button type="button" data-go="again" id="apAgain">Renvoyer le code</button> · <button type="button" data-go="change">Changer d\u2019e-mail</button>',
      links:{ again:function(){ if(wait>0) return; v.err.textContent='';
                (rec?api('/auth/v1/recover',{ email:c.em }):api('/auth/v1/resend',{ type:'signup', email:c.em }))
                  .then(function(){ v.err.style.color='#2F7D4F'; v.err.textContent='Nouveau code envoyé.'; cool(); })
                  .catch(function(e){ v.err.style.color=''; v.err.textContent=frErr(e); }); },
              change:function(){ clearInterval(tm); rec?forgot(c.em):signup({ em:c.em, fn:c.fn }); } },
      init:function(check){ var i=P.querySelector('#apCode'); i.addEventListener('input',function(){ var d=i.value.replace(/\D/g,'').slice(0,8); if(d!==i.value) i.value=d; check(); if(d.length===8) P.querySelector('#apGo').click(); }); },
      valid:function(){ return /^\d{6,8}$/.test($('apCode')); },
      submit:function(){ v.err.style.color='';
        return api('/auth/v1/verify',{ type:rec?'recovery':'signup', email:c.em, token:$('apCode') }).then(function(j){
          var s=keep(j); if(!s) throw new Error('otp');
          clearInterval(tm);
          if(rec) return newPw(s);
          return done(s, c.fn);
        }); } });
    function cool(){ wait=60; var b=P.querySelector('#apAgain'); clearInterval(tm);
      tm=setInterval(function(){ wait--; if(!P.contains(b)){ clearInterval(tm); return; } b.textContent=wait>0?'Renvoyer le code ('+wait+' s)':'Renvoyer le code'; if(wait<=0) clearInterval(tm); },1000); }
    cool();
  }
  // 3. Connexion
  function login(pre){
    screen({ title:'Content de vous revoir', lead:'Connectez-vous pour retrouver votre compte sur ce téléphone.',
      card: field('apEm','E-mail','email','email')+pwField('apPw','Mot de passe','current-password'),
      under:'<p class="ap-forgot"><button type="button" data-go="forgot">Mot de passe oublié ?</button></p>',
      go:'Se connecter', busy:'Connexion…', focus:pre?'#apPw':'input',
      alt:'Pas encore de compte ? <button type="button" data-go="signup">Créer mon compte</button>',
      links:{ signup:function(){ signup({ em:$('apEm').trim() }); }, forgot:function(){ forgot($('apEm').trim()); } },
      init:function(){ if(pre) P.querySelector('#apEm').value=pre; },
      valid:function(){ return okMail($('apEm').trim()) && $('apPw').length>=1; },
      submit:function(){ var em=$('apEm').trim().toLowerCase();
        return api('/auth/v1/token?grant_type=password',{ email:em, password:$('apPw') }).then(function(j){ var s=keep(j); if(!s) throw new Error('invalid login'); return done(s); })
          .catch(function(e){ // compte créé mais jamais confirmé : on renvoie un code
            if(e && (e.code==='email_not_confirmed' || /not confirmed/i.test(e.message||''))) return api('/auth/v1/resend',{ type:'signup', email:em }).then(function(){ code({ kind:'signup', em:em }); });
            throw e; }); } });
  }
  // 4. Mot de passe oublié
  function forgot(pre){
    screen({ title:'Mot de passe oublié', lead:'Indiquez l\u2019e-mail de votre compte. Nous vous envoyons un code pour choisir un nouveau mot de passe.',
      card: field('apEm','E-mail','email','email'), go:'Recevoir un code', busy:'Envoi…', back:function(){ login($('apEm').trim()); },
      init:function(){ if(pre) P.querySelector('#apEm').value=pre; },
      valid:function(){ return okMail($('apEm').trim()); },
      submit:function(){ var em=$('apEm').trim().toLowerCase();
        return api('/auth/v1/recover',{ email:em }).then(function(){ code({ kind:'recovery', em:em }); }); } });
  }
  // 5. Nouveau mot de passe (après le code de récupération)
  function newPw(s){
    screen({ title:'Nouveau mot de passe', lead:'Choisissez un mot de passe d\u2019au moins 8 caractères.',
      card: pwField('apPw','Nouveau mot de passe','new-password'), go:'Enregistrer', busy:'Enregistrement…', note:false,
      valid:function(){ return $('apPw').length>=8; },
      submit:function(){ return api('/auth/v1/user',{ password:$('apPw') }, s.at, 'PUT').then(function(){ return done(s); }); } });
  }
  // 0. Choix : créer un compte ou se connecter, les deux au même niveau
  function choose(){
    P.innerHTML='<div class="ap-top"><button class="ap-x" type="button" aria-label="Fermer"><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg></button></div>'
      +'<div class="ap-b"><h1>Votre compte</h1><p class="ap-lead">Gardez votre photo et recevez les réponses de votre club.</p>'
      +'<button class="ap-go" id="apNew" type="button">Créer un compte</button>'
      +'<button class="ap-go ap-soft" id="apLog" type="button">Se connecter</button>'+NOTE+'</div>';
    P.classList.add('on'); P.setAttribute('aria-hidden','false');
    P.querySelector('.ap-x').onclick=close;
    P.querySelector('#apNew').onclick=function(){ backTo=choose; signup({}); };
    P.querySelector('#apLog').onclick=function(){ backTo=choose; login(); };
  }
  function open(mode, pre){ backTo=null; if(mode==='choose') return choose(); (mode==='login'?login:signup)(mode==='login'?pre:{ em:pre }); }
  window.msOpenAccount=open;
  window.MatSafeAccount={ connected:connected, fresh:fresh, firstName:function(){ try{ return localStorage.getItem(K_FN)||''; }catch(_){ return ''; } } };
  paintRows();
  // Prénom à jour si le compte existe déjà sur ce téléphone
  if(connected()) fresh().then(loadName).then(repaint).catch(function(){});
})();
