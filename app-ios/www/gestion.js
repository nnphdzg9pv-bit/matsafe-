/* MATSAFE — Espace gérant : gestion du club (app iOS).
 *
 * 1. Accès gérant   : appareil relié au club par le code d'activation (obligatoire pour agir).
 * 2. Annulations    : annuler / rétablir un cours précis.
 * 3. Fermeture      : fermer le club sur une période (vacances), puis rouvrir.
 * 4. Zones & QR     : liste des zones, QR code à réimprimer, ajout d'une zone.
 * 5. Équipe         : membres du club (prénom + rôle) et « qui a validé » dans Hygiène.
 * 6. Notifications  : rappel local après chaque cours si le nettoyage n'est pas validé.
 *
 * Dépend de : config.js, gauth.js (MatSafeAuth), emploi.js (esc, JOURS), app.html (CLUB_SLUG, srvRpc…).
 * Aucun secret ici. Les écritures passent par les fonctions *_auth (appareil activé uniquement).
 */
(function(){
  'use strict';
  var A = window.MatSafeAuth || null;
  var SLUG = (typeof CLUB_SLUG !== 'undefined') ? CLUB_SLUG : 'demo-matsafe';
  var QR_BASE = 'https://nnphdzg9pv-bit.github.io/matsafe-/docs/valider.html?z=';   // même format que les QR déjà imprimés
  var Cap = window.Capacitor || null;
  var isNative = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
  var LN = null; try{ if(isNative && Cap.registerPlugin) LN = Cap.registerPlugin('LocalNotifications'); }catch(_){ LN = null; }

  function $(id){ return document.getElementById(id); }
  function e(s){ return (typeof esc === 'function') ? esc(s==null?'':s) : String(s==null?'':s).replace(/[&<>"]/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]; }); }
  function pad(n){ return (n<10?'0':'')+n; }
  function iso(d){ return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate()); }
  function addDays(d, n){ var x=new Date(d); x.setDate(x.getDate()+n); return x; }
  var MOIS=['janv.','févr.','mars','avr.','mai','juin','juil.','août','sept.','oct.','nov.','déc.'];
  var JN=['Dimanche','Lundi','Mardi','Mercredi','Jeudi','Vendredi','Samedi'];
  function dLabel(isoStr){ var p=String(isoStr).split('-'); var d=new Date(+p[0], +p[1]-1, +p[2]); var t=new Date(); t.setHours(0,0,0,0);
    var diff=Math.round((d-t)/864e5); var base=JN[d.getDay()]+' '+d.getDate()+' '+MOIS[d.getMonth()];
    return diff===0 ? "Aujourd'hui · "+base : (diff===1 ? 'Demain · '+base : base); }
  function shortD(isoStr){ var p=String(isoStr).split('-'); return (+p[2])+' '+MOIS[+p[1]-1]; }

  /* ---------- Styles propres à ces écrans (mêmes jetons que skin-ms : encre, gris doux, rouge MATSAFE) ---------- */
  var css = ''
    + '.g-row-sub{font-size:13px;color:var(--muted);font-weight:500;margin-left:auto;padding-left:8px;white-space:nowrap}'
    + '.g-pbtn{display:inline-flex;align-items:center;gap:6px;border:0;background:rgba(22,23,24,.06);color:var(--ink);font-family:inherit;font-weight:700;font-size:13px;padding:9px 14px;border-radius:999px;cursor:pointer}'
    + '.g-pbtn.warn{background:rgba(200,63,50,.10);color:var(--accent)}'
    + '.g-pbtn[disabled]{opacity:.45;pointer-events:none}'
    + '.g-link{display:block;border:0;background:none;font-family:inherit;font-size:15px;color:#6e675d;text-decoration:underline;text-underline-offset:3px;padding:6px 0;cursor:pointer}.g-link[disabled]{opacity:.45;pointer-events:none}'
    + '.g-day{font-size:12px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--muted);margin:18px 2px 10px}'
    + '.g-course{display:flex;align-items:center;gap:12px}'
    + '.g-course .g-c-main{flex:1;min-width:0}'
    + '.g-course.off .rt-date,.g-course.off .rt-type{opacity:.45;text-decoration:line-through}'
    + '.g-inp{width:100%;box-sizing:border-box;border:1px solid var(--line);border-radius:14px;padding:13px;font-size:16px;font-family:inherit;background:var(--bg);color:var(--ink);-webkit-appearance:none;appearance:none}'
    + '.g-two{display:flex;gap:10px}.g-two>div{flex:1;min-width:0}'
    + '.g-lab{display:block;font-size:13px;font-weight:600;color:var(--ink2);margin:0 0 6px}'
    + '.g-note{font-size:13.5px;color:var(--ink2);line-height:1.5;margin:0 0 14px}'
    + '.g-err{font-size:13px;color:var(--accent);min-height:18px;margin:8px 0 0}'
    + '.g-qr{background:#fff;border-radius:20px;padding:18px;display:grid;place-items:center;margin:0 0 14px;box-shadow:0 10px 26px -20px rgba(20,25,20,.35)}'
    + '.g-qr img{width:100%;max-width:300px;height:auto;display:block;-webkit-touch-callout:default}'
    + '.g-qr-n{font-size:22px;font-weight:800;letter-spacing:-.02em;text-align:center;margin:12px 0 2px}'
    + '.g-url{font-size:11.5px;color:var(--muted);word-break:break-all;text-align:center;margin:6px 0 0}'
    + '.g-toast{position:fixed;left:50%;bottom:calc(var(--safe-b,0px) + 110px);transform:translate(-50%,20px);background:var(--ink);color:#fff;font-weight:600;font-size:14px;padding:12px 18px;border-radius:999px;opacity:0;transition:all .25s;z-index:300;max-width:86vw;text-align:center;pointer-events:none}'
    + '.g-toast.on{opacity:1;transform:translate(-50%,0)}'
    + '.g-empty{text-align:center;color:var(--muted);font-size:14px;padding:22px 10px}'
    /* Pas de rouge : boutons et sélections à l'encre, comme le reste de l'app */
    + '#gPanel{background:var(--bg,#F2F0EC)}'
    + '#gPanel .fbar{position:static;flex:none;background:var(--card);border:0;border-radius:22px;margin:0 20px calc(var(--safe-b,0px) + 18px);padding:14px;box-shadow:0 10px 26px -22px rgba(20,25,20,.35)}'
    + '#gPanel .fsend{display:flex;align-items:center;gap:12px;text-align:left;background:var(--soft2);color:var(--ink);border-radius:12px;padding:15px 16px;font-size:16px;font-weight:600;box-shadow:none}'
    + '#gPanel .fsend::after{content:"";margin-left:auto;width:8px;height:8px;border-right:2px solid currentColor;border-top:2px solid currentColor;transform:rotate(45deg);flex:none}'
    + '#gPanel .fsend.warn{background:var(--ink);color:#fff}'
    + '#gPanel .chip-b.on{border-color:var(--ink);background:var(--ink);color:#fff}'
    + '#gPanel .switch.on{background:var(--ink)}'
    + '#gPanel .rt-pill.read{background:rgba(22,23,24,.07);color:var(--ink2)}'
    + '.g-pbtn.warn{background:var(--ink);color:#fff}'
    + '.g-err{color:var(--ink)}';
  var st=document.createElement('style'); st.textContent=css; document.head.appendChild(st);

  var toastEl=null, toastT=null;
  function toast(msg){ if(!toastEl){ toastEl=document.createElement('div'); toastEl.className='g-toast'; document.body.appendChild(toastEl); }
    toastEl.textContent=msg; toastEl.classList.add('on'); clearTimeout(toastT); toastT=setTimeout(function(){ toastEl.classList.remove('on'); }, 2600); }

  /* ---------- Panneau plein écran (même composant que « Faire un retour » côté adhérent) ---------- */
  var panel=null, pTitle=null, pBody=null, pBar=null, onClose=null;
  var IX='<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  function ensurePanel(){
    if(panel) return;
    panel=document.createElement('div'); panel.className='ffull'; panel.id='gPanel'; panel.setAttribute('aria-hidden','true');
    panel.innerHTML='<div class="ffull-top"><button class="ffull-x" type="button" aria-label="Fermer">'+IX+'</button><h2></h2></div><div class="ffull-body"></div><div class="fbar" hidden></div>';
    document.body.appendChild(panel);
    pTitle=panel.querySelector('h2'); pBody=panel.querySelector('.ffull-body'); pBar=panel.querySelector('.fbar');
    panel.querySelector('.ffull-x').addEventListener('click', closePanel);
  }
  function openPanel(title, html, barHtml){
    ensurePanel(); pTitle.textContent=title; pBody.innerHTML=html;
    if(barHtml){ pBar.innerHTML=barHtml; pBar.hidden=false; } else { pBar.innerHTML=''; pBar.hidden=true; }
    pBody.scrollTop=0; panel.classList.add('on'); panel.setAttribute('aria-hidden','false'); onClose=null;
    return pBody;
  }
  function closePanel(){ if(!panel) return; panel.classList.remove('on'); panel.setAttribute('aria-hidden','true'); var f=onClose; onClose=null; if(f) try{ f(); }catch(_){ } }
  window.gClosePanel=closePanel;
  function isPanelOpen(){ return !!(panel && panel.classList.contains('on')); }
  window.gIsPanelOpen=isPanelOpen;

  /* Bouton à double appui : 1er appui → « Confirmer ? » pendant 3 s, 2e appui → action. Pas de fenêtre système. */
  function twoTap(btn, label, fn){
    if(btn.getAttribute('data-armed')==='1'){ btn.removeAttribute('data-armed'); btn.disabled=true; fn(); return; }
    var old=btn.textContent; btn.setAttribute('data-armed','1'); btn.textContent=label; btn.classList.add('warn');
    setTimeout(function(){ if(btn.getAttribute('data-armed')==='1'){ btn.removeAttribute('data-armed'); btn.textContent=old; btn.classList.remove('warn'); } }, 3000);
  }

  /* ---------- Serveur ---------- */
  function rpc(fn, params){
    if(!A) return Promise.reject(new Error('no_auth'));
    return A.callRpc(fn, params).then(function(r){
      if(r && r.ok) return r.body;
      var m=(r && r.body && (r.body.message || r.body.error)) || ('http_'+(r?r.status:0));
      var err=new Error(m); err.code=m; throw err;
    });
  }
  function errText(err){
    var m=String((err && (err.code||err.message)) || '');
    if(m.indexOf('activation_required')>=0 || m.indexOf('forbidden')>=0) return "Cet appareil n'est pas activé pour ce club.";
    if(m.indexOf('member_revoked')>=0) return 'Votre accès a été retiré par le club.';
    if(m.indexOf('bad_period')>=0) return 'Période invalide (62 jours maximum).';
    if(m.indexOf('too_many_zones')>=0) return 'Nombre maximum de zones atteint.';
    if(m.indexOf('name_required')>=0) return 'Indiquez un nom.';
    return 'Connexion impossible. Réessayez dans un instant.';
  }
  function enrolled(){ try{ return !!(A && A.isEnrolled && A.isEnrolled()); }catch(_){ return false; } }
  function member(){ try{ return A && A.enrolledMember ? A.enrolledMember() : null; }catch(_){ return null; } }

  /* ====================================================================
     1. ACCÈS GÉRANT — code d'activation du club
     ==================================================================== */
  function authErr(code, rem){
    switch(code){
      case 'invalid_code': return 'Code refusé.'+(typeof rem==='number'?(' Essais restants : '+rem+'.'):'');
      case 'no_active_code': return 'Aucun code actif pour ce club. Demandez-le à MATSAFE.';
      case 'code_expired': return 'Ce code a expiré. Demandez un nouveau code à MATSAFE.';
      case 'too_many_attempts': return 'Trop de tentatives : le code est bloqué.';
      case 'invalid_member': return 'Choisissez votre prénom dans la liste.';
      case 'missing_fields': return 'Entrez le code et choisissez votre prénom.';
      default: return 'Connexion impossible. Réessayez dans un instant.';
    }
  }
  var pendingAfterAuth=null;
  function accOpt(id, ic, t, sub){ return '<div class="card list" style="margin-top:12px"><button class="lrow" type="button" id="'+id+'" style="width:100%;border:0;background:none;font:inherit;color:inherit;text-align:left;cursor:pointer;padding-top:18px;padding-bottom:18px"><span class="lic">'+ic+'</span><span class="lt"><b style="display:block;font-size:17px">'+t+'</b><span style="display:block;color:#6e675d;font-weight:400;font-size:14px;margin-top:3px">'+sub+'</span></span><span class="lch">'+ICH+'</span></button></div>'; }
  function openAccess(reason){
    var m=member(), on=enrolled();
    if(on){
      openPanel('Accès gérant', '<div class="fcard"><p class="flabel">Cet appareil</p><p class="g-note" style="margin:0"><b>Activé pour '+e(m&&m.name||'un membre du club')+'</b><br>Vous pouvez annuler des cours, fermer le club, gérer les zones et l\'équipe.</p></div>'
        + '<button class="g-pbtn" type="button" id="gDeact">Désactiver cet appareil</button>'
        + '<div class="card list" style="margin-top:14px"><button class="lrow" type="button" id="gNewSalle" style="width:100%;border:0;background:none;font:inherit;color:inherit;text-align:left;cursor:pointer"><span class="lic">'+ICONS.building+'</span><span class="lt">Nouvelle salle ? Créer le compte de votre salle</span><span class="lch">'+ICH+'</span></button></div>', '');
      var ns0=$('gNewSalle'); if(ns0) ns0.addEventListener('click', function(){ openSalle1(); });
      $('gDeact').addEventListener('click', function(){ twoTap(this, 'Confirmer la désactivation', function(){ try{ A.reset(); }catch(_){ } toast('Appareil désactivé'); refreshHub(); openAccess(); }); });
      return;
    }
    openPanel('Accès gérant', (reason?'<p class="g-note"><b>'+e(reason)+'</b></p>':'')
      + '<p class="g-note" style="margin:4px 2px 6px;font-size:16px">Comment souhaitez-vous accéder à l\'espace gérant ?</p>'
      + accOpt('gOptLogin', ICONS.user, 'Se connecter', 'Avec votre adresse e-mail')
      + accOpt('gOptSalle', ICONS.building, 'Créer le compte de ma salle', 'Pour une salle qui rejoint MATSAFE')
      + '<button class="g-link" type="button" id="gOptCode" style="margin:22px auto 0">J\'ai un code d\'activation</button>', '');
    $('gOptLogin').addEventListener('click', function(){ openLogin(reason); });
    $('gOptCode').addEventListener('click', function(){ openCode(reason); });
    $('gOptSalle').addEventListener('click', function(){ openSalle1(); });
  }
  function openCode(reason){
    openPanel('Code d\'activation', (reason?'<p class="g-note"><b>'+e(reason)+'</b></p>':'')
        + '<div class="fcard"><p class="flabel">Code d\'activation du club</p>'
        + '<p class="g-note">Le code à 6 chiffres est fourni par MATSAFE au responsable du club. Il relie ce téléphone au club, une seule fois.</p>'
        + '<input class="g-inp" id="gCode" inputmode="numeric" autocomplete="one-time-code" maxlength="8" placeholder="6 chiffres"></div>'
        + '<div class="fcard"><p class="flabel">Votre prénom</p><div class="chips" id="gMembers"><span class="g-note" style="margin:0">Chargement…</span></div></div>'
        + '<div class="g-err" id="gAuthErr"></div>', '<button class="fsend" id="gEnroll" type="button">Activer cet appareil</button>');
    var chosen=null;
    if(!A){ $('gAuthErr').textContent='Module indisponible.'; return; }
    A.context().then(function(r){
      var host=$('gMembers'); if(!host) return;
      if(!r || !r.ok){ host.innerHTML='<span class="g-note" style="margin:0">Liste indisponible. Le code seul peut suffire.</span>'; return; }
      if(r.activated && r.member){ toast('Déjà activé pour '+r.member.name); refreshHub(); openAccess(); return; }
      var ms=r.members||[];
      host.innerHTML = ms.length ? ms.map(function(x){ return '<button class="chip-b" type="button" data-id="'+e(x.id)+'">'+e(x.name)+'</button>'; }).join('') : '<span class="g-note" style="margin:0">Aucun membre enregistré.</span>';
      host.querySelectorAll('.chip-b').forEach(function(b){ b.addEventListener('click', function(){ host.querySelectorAll('.chip-b').forEach(function(x){ x.classList.remove('on'); }); b.classList.add('on'); chosen=b.getAttribute('data-id'); }); });
    }).catch(function(){ var host=$('gMembers'); if(host) host.innerHTML='<span class="g-note" style="margin:0">Liste indisponible.</span>'; });
    $('gEnroll').addEventListener('click', function(){
      var btn=this, code=(($('gCode')||{}).value||'').replace(/\s+/g,''), er=$('gAuthErr');
      if(!code){ er.textContent='Entrez le code à 6 chiffres.'; return; }
      btn.disabled=true; er.textContent='Activation…';
      A.redeem(code, chosen||null).then(function(r){
        btn.disabled=false;
        if(r && r.ok){ toast('Appareil activé'+((r.member&&r.member.name)?(' — '+r.member.name):'')); refreshHub(); var f=pendingAfterAuth; pendingAfterAuth=null; if(f) f(); else closePanel(); }
        else er.textContent=authErr(r&&r.error, r&&r.remainingAttempts);
      }).catch(function(){ btn.disabled=false; er.textContent=authErr(); });
    });
  }
  /* Toute action passe par ici : sans appareil activé → écran « Accès gérant » d'abord. */
  function gate(fn){ if(enrolled()) return fn(); pendingAfterAuth=fn; openAccess("Pour agir sur le club, active d'abord cet appareil avec le code du club."); }

  /* ====================================================================
     2. ANNULER / RÉTABLIR UN COURS (14 prochains jours)
     ==================================================================== */
  function openCourses(){
    openPanel('Annuler un cours', '<p class="g-note">Un cours annulé apparaît « Annulé » chez les adhérents et ne compte pas dans la série de nettoyage.</p><div id="gCourses"><div class="g-empty">Chargement…</div></div>');
    loadCourses();
  }
  function loadCourses(){
    Promise.all([rpc('get_club_slots_auth',{ p_slug:SLUG }), rpc('get_club_cancellations_auth',{ p_slug:SLUG })]).then(function(res){
      var slots=res[0]||[], canc=res[1]||[], off={};
      canc.forEach(function(c){ off[c.slot+'|'+c.date]=c.reason||'Annulé'; });
      var host=$('gCourses'); if(!host) return;
      if(!slots.length){ host.innerHTML='<div class="g-empty">Aucun cours dans le planning du club.</div>'; return; }
      var today=new Date(); today.setHours(0,0,0,0); var html='';
      for(var i=0;i<14;i++){
        var d=addDays(today,i), dow=(d.getDay()+6)%7, di=iso(d);
        var list=slots.filter(function(s){ return s.dow===dow; }); if(!list.length) continue;
        html+='<div class="g-day">'+e(dLabel(di))+'</div>';
        list.forEach(function(s){
          var k=s.id+'|'+di, isOff=(k in off);
          html+='<div class="rt-card g-course'+(isOff?' off':'')+'"><div class="g-c-main"><div class="rt-date">'+e(s.t+(s.end?' – '+s.end:''))+'</div><div class="rt-type" style="margin-top:3px">'+e((s.d||'Cours')+(s.m?' · '+s.m:''))+'</div></div>'
            +(isOff
              ? '<button class="g-pbtn" type="button" data-act="restore" data-slot="'+e(s.id)+'" data-date="'+di+'">Rétablir</button>'
              : '<button class="g-pbtn" type="button" data-act="cancel" data-slot="'+e(s.id)+'" data-date="'+di+'">Annuler</button>')
            +'</div>';
        });
      }
      host.innerHTML=html||'<div class="g-empty">Aucun cours dans les 14 prochains jours.</div>';
      host.querySelectorAll('[data-act]').forEach(function(b){ b.addEventListener('click', function(){
        var act=b.getAttribute('data-act'), slot=b.getAttribute('data-slot'), di=b.getAttribute('data-date');
        if(act==='cancel') twoTap(b, 'Confirmer', function(){ rpc('cancel_slots_auth',{ p_slug:SLUG, p_from:di, p_to:di, p_slot:slot, p_reason:'Cours annulé' }).then(function(){ toast('Cours annulé'); loadCourses(); afterPlanningChange(); }).catch(function(er){ toast(errText(er)); b.disabled=false; }); });
        else { b.disabled=true; rpc('restore_slots_auth',{ p_slug:SLUG, p_from:di, p_to:di, p_slot:slot }).then(function(){ toast('Cours rétabli'); loadCourses(); afterPlanningChange(); }).catch(function(er){ toast(errText(er)); b.disabled=false; }); }
      }); });
    }).catch(function(er){ var host=$('gCourses'); if(host) host.innerHTML='<div class="g-empty">'+e(errText(er))+'</div>'; });
  }

  /* ====================================================================
     3. FERMETURE / VACANCES
     ==================================================================== */
  function openClosure(){
    var t=new Date(); var a=iso(addDays(t,1)), b=iso(addDays(t,7));
    var html='<p class="g-note">Tous les cours de la période sont annulés d\'un coup. Les adhérents voient « Annulé » et la série de nettoyage n\'est pas cassée.</p>'
      +'<div class="fcard"><p class="flabel">Nouvelle fermeture</p>'
      +'<div class="g-two"><div><label class="g-lab" for="gFrom">Du</label><input class="g-inp" type="date" id="gFrom" value="'+a+'"></div><div><label class="g-lab" for="gTo">Au</label><input class="g-inp" type="date" id="gTo" value="'+b+'"></div></div>'
      +'<label class="g-lab" for="gWhy" style="margin-top:12px">Motif (visible par le club)</label><input class="g-inp" id="gWhy" maxlength="60" placeholder="Vacances de Noël">'
      +'<div class="g-err" id="gClErr"></div></div>'
      +'<p class="eyebrow" style="margin:18px 2px 10px">Fermetures prévues</p><div id="gClosures"><div class="g-empty">Chargement…</div></div>';
    openPanel('Fermeture et vacances', html, '<button class="fsend" id="gClose" type="button">Fermer le club sur cette période</button>');
    $('gClose').addEventListener('click', function(){
      var btn=this, f=$('gFrom').value, to=$('gTo').value, why=($('gWhy').value||'').trim()||'Club fermé', er=$('gClErr');
      if(!f||!to||to<f){ er.textContent='Vérifiez les dates.'; return; }
      twoTap(btn, 'Confirmer la fermeture du '+shortD(f)+' au '+shortD(to), function(){
        er.textContent='';
        rpc('cancel_slots_auth',{ p_slug:SLUG, p_from:f, p_to:to, p_slot:null, p_reason:why }).then(function(n){
          btn.disabled=false; btn.textContent='Fermer le club sur cette période'; btn.classList.remove('warn');
          toast(n ? ('Club fermé · '+n+' cours annulés') : 'Aucun cours sur cette période'); loadClosures(); afterPlanningChange();
        }).catch(function(x){ btn.disabled=false; btn.textContent='Fermer le club sur cette période'; btn.classList.remove('warn'); er.textContent=errText(x); });
      });
    });
    loadClosures();
  }
  function loadClosures(){
    rpc('get_club_cancellations_auth',{ p_slug:SLUG }).then(function(rows){
      var host=$('gClosures'); if(!host) return;
      var today=iso(new Date());
      rows=(rows||[]).filter(function(r){ return r.date>=today; });
      // Regroupe par motif et par dates consécutives.
      var groups=[];
      rows.sort(function(a,b){ return a.reason===b.reason ? (a.date<b.date?-1:1) : (a.reason<b.reason?-1:1); });
      rows.forEach(function(r){
        var g=groups[groups.length-1];
        if(g && g.reason===r.reason){ var last=new Date(g.to+'T12:00:00'); var cur=new Date(r.date+'T12:00:00'); if((cur-last)/864e5<=3){ if(r.date>g.to) g.to=r.date; g.n++; return; } }
        groups.push({ reason:r.reason||'Annulé', from:r.date, to:r.date, n:1 });
      });
      groups.sort(function(a,b){ return a.from<b.from?-1:1; });
      if(!groups.length){ host.innerHTML='<div class="g-empty">Aucune fermeture prévue.</div>'; return; }
      host.innerHTML=groups.map(function(g,i){
        var when = g.from===g.to ? dLabel(g.from) : ('Du '+shortD(g.from)+' au '+shortD(g.to));
        return '<div class="rt-card"><div class="rt-top"><span class="rt-date">'+e(when)+'</span><span class="rt-pill read">'+g.n+' cours</span></div><div class="rt-type">'+e(g.reason)+'</div>'
          +'<div style="margin-top:12px"><button class="g-pbtn" type="button" data-g="'+i+'">Rouvrir</button></div></div>';
      }).join('');
      host.querySelectorAll('[data-g]').forEach(function(b){ b.addEventListener('click', function(){
        var g=groups[+b.getAttribute('data-g')];
        twoTap(b, 'Confirmer la réouverture', function(){
          rpc('restore_slots_auth',{ p_slug:SLUG, p_from:g.from, p_to:g.to, p_slot:null }).then(function(){ toast('Club rouvert'); loadClosures(); afterPlanningChange(); }).catch(function(x){ toast(errText(x)); b.disabled=false; });
        });
      }); });
    }).catch(function(x){ var host=$('gClosures'); if(host) host.innerHTML='<div class="g-empty">'+e(errText(x))+'</div>'; });
  }

  /* ====================================================================
     4. ZONES ET QR CODES
     ==================================================================== */
  var ZT={ tatami:'Tatami', training_area:'Salle d\'entraînement', changing_room:'Vestiaires', shower:'Douches', restroom:'Sanitaires', reception:'Accueil', shared_equipment:'Matériel partagé', first_aid:'Infirmerie', other:'Autre' };
  var IZ='<svg viewBox="0 0 24 24"><rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><path d="M14 14h2v2h-2zM18 18h2v2h-2zM14 18h2M18 14h2"/></svg>';
  var ICH='<svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>';
  var zonesCache=[];
  function openZones(){
    openPanel('Zones et QR codes', '<p class="g-note">Chaque zone a son QR code. Les coachs le scannent après le nettoyage. Un QR abîmé ou perdu se réimprime ici : le code reste le même.</p><div class="card list" id="gZones"><div class="g-empty">Chargement…</div></div>',
      '<button class="fsend" id="gAddZone" type="button">Ajouter une zone</button>');
    $('gAddZone').addEventListener('click', openAddZone);
    rpc('get_club_zones_auth',{ p_slug:SLUG }).then(function(z){
      zonesCache=z||[]; var host=$('gZones'); if(!host) return;
      if(!zonesCache.length){ host.innerHTML='<div class="g-empty">Aucune zone.</div>'; return; }
      host.innerHTML=zonesCache.map(function(x,i){ return '<button class="lrow" type="button" data-z="'+i+'"><span class="lic">'+IZ+'</span><span class="lt">'+e(x.name)+'</span><span class="g-row-sub">'+e(ZT[x.type]||'Zone')+(x.active?'':' · inactive')+'</span><span class="lch">'+ICH+'</span></button>'; }).join('');
      host.querySelectorAll('[data-z]').forEach(function(b){ b.addEventListener('click', function(){ openQr(zonesCache[+b.getAttribute('data-z')]); }); });
    }).catch(function(x){ var host=$('gZones'); if(host) host.innerHTML='<div class="g-empty">'+e(errText(x))+'</div>'; });
  }
  function openQr(z){
    var url=QR_BASE+encodeURIComponent(z.token);
    openPanel(z.name, '<div class="g-qr"><div id="gQrImg" class="g-empty">Création du QR code…</div><div class="g-qr-n">'+e(z.name)+'</div><div class="rt-type">'+e(ZT[z.type]||'Zone')+'</div></div>'
      +'<p class="g-note"><b>Pour l\'imprimer :</b> appuie longuement sur le QR code puis « Enregistrer dans Photos », ou fais une capture d\'écran. Imprime-le au format A5 minimum et colle-le près de la zone.</p>'
      +'<p class="g-url">'+e(url)+'</p>',
      '<button class="fsend" id="gQrBack" type="button" style="background:rgba(22,23,24,.08);color:var(--ink);box-shadow:none">Retour aux zones</button>');
    $('gQrBack').addEventListener('click', openZones);
    import('./vendor/qrcode.js').then(function(mod){
      var toStr=mod.toString || (mod.default && mod.default.toString);
      return toStr(url, { type:'svg', errorCorrectionLevel:'M', margin:2, color:{ dark:'#161718', light:'#ffffff' } });
    }).then(function(svg){
      var host=$('gQrImg'); if(!host) return;
      host.className=''; host.innerHTML='<img alt="QR code '+e(z.name)+'" src="data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg)+'">';
    }).catch(function(){ var host=$('gQrImg'); if(host) host.textContent='QR code indisponible.'; });
  }
  function openAddZone(){
    var types=['tatami','changing_room','shower','restroom','reception','shared_equipment','training_area','other'], pick='tatami';
    openPanel('Nouvelle zone', '<div class="fcard"><p class="flabel">Nom de la zone</p><input class="g-inp" id="gZName" maxlength="40" placeholder="Tatami 3"></div>'
      +'<div class="fcard"><p class="flabel">Type</p><div class="chips" id="gZType">'+types.map(function(t){ return '<button class="chip-b'+(t===pick?' on':'')+'" type="button" data-t="'+t+'">'+e(ZT[t])+'</button>'; }).join('')+'</div></div><div class="g-err" id="gZErr"></div>',
      '<button class="fsend" id="gZSave" type="button">Créer la zone et son QR code</button>');
    $('gZType').querySelectorAll('.chip-b').forEach(function(b){ b.addEventListener('click', function(){ $('gZType').querySelectorAll('.chip-b').forEach(function(x){ x.classList.remove('on'); }); b.classList.add('on'); pick=b.getAttribute('data-t'); }); });
    $('gZSave').addEventListener('click', function(){
      var btn=this, n=($('gZName').value||'').trim(); if(!n){ $('gZErr').textContent='Indiquez un nom.'; return; }
      btn.disabled=true;
      rpc('add_zone_auth',{ p_slug:SLUG, p_name:n, p_type:pick }).then(function(z){ toast('Zone créée'); openQr(z); }).catch(function(x){ btn.disabled=false; $('gZErr').textContent=errText(x); });
    });
  }

  /* ====================================================================
     5. ÉQUIPE — membres du club (même source que MATSAFE Club web : team-manage)
     ==================================================================== */
  var ROLES=['Coach','Référent','Direction','Intervenant'];
  function team(action, extra){
    var b={ action:action, slug:SLUG }; for(var k in (extra||{})) b[k]=extra[k];
    return A.callFunction('team-manage', b).then(function(r){ if(r && r.ok && r.body && r.body.ok) return r.body.members||[]; var er=new Error((r&&r.body&&r.body.error)||'http'); er.code=er.message; throw er; });
  }
  // Variante qui renvoie toute la réponse (pour savoir si l'e-mail est parti).
  function teamRaw(action, extra){
    var b={ action:action, slug:SLUG }; for(var k in (extra||{})) b[k]=extra[k];
    return A.callFunction('team-manage', b).then(function(r){ if(r && r.ok && r.body && r.body.ok) return r.body; var er=new Error((r&&r.body&&r.body.error)||'http'); er.code=er.message; throw er; });
  }
  function teamErr(x){
    var c=String((x&&(x.code||x.message))||'');
    if(c.indexOf('email_invalid')>=0) return 'Cette adresse e-mail ne semble pas valide.';
    if(c.indexOf('already_invited')>=0) return 'Cette personne a déjà été invitée.';
    if(c.indexOf('too_soon')>=0) return 'Invitation déjà renvoyée il y a moins d\'une minute.';
    if(c.indexOf('too_many_sends')>=0) return 'Trop d\'envois pour cette invitation.';
    return errText(x);
  }
  function openTeam(){
    openPanel('Équipe', '<p class="g-note">Chaque membre a son propre accès. Vous pouvez retirer quelqu\'un à tout moment, sans toucher aux autres.</p><div id="gTeam"><div class="g-empty">Chargement…</div></div>',
      '<button class="fsend" id="gAddMember" type="button">Inviter une personne</button>');
    $('gAddMember').addEventListener('click', openAddMember);
    team('list').then(renderTeam).catch(function(x){ var h=$('gTeam'); if(h) h.innerHTML='<div class="g-empty">'+e(errText(x))+'</div>'; });
  }
  function renderTeam(ms){
    var host=$('gTeam'); if(!host) return;
    if(!ms.length){ host.innerHTML='<div class="g-empty">Personne pour le moment.</div>'; return; }
    var me=member();
    host.innerHTML=ms.map(function(m){
      var mine=me&&me.id===m.id;
      var pill = mine ? '<span class="rt-pill done" style="margin-left:6px">Vous</span>'
        : m.status==='active' ? '<span class="rt-pill done" style="margin-left:6px">Actif</span>'
        : m.status==='invited' ? '<span class="rt-pill sent" style="margin-left:6px">Invitation envoyée</span>' : '';
      var sub = e(m.role||'Membre') + (m.email ? ' · <span style="text-transform:none;letter-spacing:0">'+e(m.email)+'</span>' : '');
      var btn = mine ? '' : (m.status==='invited'
        ? '<button class="g-pbtn" type="button" data-rs="'+e(m.id)+'">Renvoyer</button>'
        : '<button class="g-pbtn" type="button" data-rm="'+e(m.id)+'">Retirer</button>');
      return '<div class="rt-card g-course"><div class="g-c-main" style="min-width:0"><div class="rt-date">'+e(m.name)+pill+'</div><div class="rt-type" style="margin-top:3px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+sub+'</div></div>'+btn+'</div>';
    }).join('');
    host.querySelectorAll('[data-rm]').forEach(function(b){ b.addEventListener('click', function(){
      twoTap(b, 'Confirmer', function(){ team('remove',{ id:b.getAttribute('data-rm') }).then(function(ms2){ toast('Personne retirée'); renderTeam(ms2); }).catch(function(x){ toast(errText(x)); b.disabled=false; }); });
    }); });
    host.querySelectorAll('[data-rs]').forEach(function(b){ b.addEventListener('click', function(){
      b.disabled=true;
      teamRaw('resend',{ id:b.getAttribute('data-rs') }).then(function(r){ toast(r.mail==='sent'?'Invitation renvoyée':'Envoi impossible pour le moment'); renderTeam(r.members||[]); }).catch(function(x){ toast(teamErr(x)); b.disabled=false; });
    }); });
  }
  function openAddMember(){
    var role='Coach';
    openPanel('Inviter une personne', '<div class="fcard"><p class="flabel">Prénom</p><input class="g-inp" id="gMName" maxlength="40" placeholder="Prénom" autocomplete="off"></div>'
      +'<div class="fcard"><p class="flabel">E-mail</p><input class="g-inp" id="gMEmail" type="email" maxlength="160" placeholder="prenom@exemple.fr" autocapitalize="off" autocorrect="off" spellcheck="false" inputmode="email"></div>'
      +'<div class="fcard"><p class="flabel">Rôle</p><div class="chips" id="gMRole">'+ROLES.map(function(r){ return '<button class="chip-b'+(r===role?' on':'')+'" type="button" data-r="'+e(r)+'">'+e(r)+'</button>'; }).join('')+'</div></div>'
      +'<p class="g-note" id="gMNote">La personne reçoit un e-mail de MATSAFE. Elle crée son accès en 1 minute, avec un code reçu par e-mail. Aucun code de club à partager.</p><div class="g-err" id="gMErr"></div>',
      '<button class="fsend" id="gMSave" type="button">Envoyer l\'invitation</button>');
    $('gMRole').querySelectorAll('.chip-b').forEach(function(b){ b.addEventListener('click', function(){ $('gMRole').querySelectorAll('.chip-b').forEach(function(x){ x.classList.remove('on'); }); b.classList.add('on'); role=b.getAttribute('data-r'); }); });
    $('gMSave').addEventListener('click', function(){
      var btn=this, n=($('gMName').value||'').trim(), em=($('gMEmail').value||'').trim();
      if(!n){ $('gMErr').textContent='Indiquez un prénom.'; return; }
      if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)){ $('gMErr').textContent='Indiquez une adresse e-mail valide.'; return; }
      btn.disabled=true; $('gMErr').textContent='';
      teamRaw('invite',{ name:n, email:em, role:role }).then(function(r){
        if(r.mail==='sent') toast('Invitation envoyée à '+n);
        else if(r.mail==='existing') toast(n+' a déjà un compte MATSAFE : il peut rejoindre depuis l\'app (Accès gérant).');
        else toast(n+' ajouté à l\'équipe. L\'e-mail n\'a pas pu partir : utilisez « Renvoyer ».');
        openTeam();
      }).catch(function(x){ btn.disabled=false; $('gMErr').textContent=teamErr(x); });
    });
  }

  /* ====================================================================
     5 bis. REJOINDRE UN CLUB — invitation reçue par e-mail
     Étape 1 : l'adresse invitée reçoit un code (Supabase Auth, sans création de compte).
     Étape 2 : le code prouve l'adresse ; team-join relie CET appareil au membre invité.
     ==================================================================== */
  function authApi(path, body){
    var C=A.config;
    return fetch(C.url+'/auth/v1'+path, { method:'POST', headers:{ 'apikey':C.publishableKey, 'Content-Type':'application/json' }, body:JSON.stringify(body||{}) })
      .then(function(r){ return r.json().catch(function(){ return {}; }).then(function(j){ if(!r.ok){ var er=new Error(j.error_code||j.msg||j.error||('http_'+r.status)); er.code=er.message; throw er; } return j; }); });
  }
  function joinErr(x){
    var c=String((x&&(x.code||x.message))||'').toLowerCase();
    if(c.indexOf('no_invitation')>=0 || c.indexOf('otp_disabled')>=0 || c.indexOf('signups not allowed')>=0 || c.indexOf('user_not_found')>=0) return 'Aucune invitation pour cette adresse. Vérifiez l\'e-mail utilisé par votre club.';
    if(c.indexOf('otp_expired')>=0 || c.indexOf('invalid')>=0 || c.indexOf('token')>=0) return 'Code incorrect ou expiré. Vérifiez-le ou demandez-en un nouveau.';
    if(c.indexOf('rate')>=0 || c.indexOf('over_email')>=0 || c.indexOf('429')>=0) return 'Trop de demandes. Réessayez dans quelques minutes.';
    return 'Connexion impossible. Réessayez dans un instant.';
  }
  /* Réponse de team-join (invitation ou compte déjà membre) : relie l'appareil au club. */
  function joinOk(r, emailAt){
        // La session e-mail ne sert qu'à prouver l'adresse : on la ferme aussitôt.
        try{ fetch(A.config.url+'/auth/v1/logout',{ method:'POST', headers:{ 'apikey':A.config.publishableKey, 'Authorization':'Bearer '+emailAt } }).catch(function(){}); }catch(_){ }
        if(!(r && r.ok && r.body && r.body.ok)){ var er=new Error((r&&r.body&&r.body.error)||'http'); er.code=er.message; throw er; }
        var c=r.body.club||{}, changed=false;
        try{
          if(c.slug && c.slug!==localStorage.getItem('matsafe_club_slug')){ localStorage.setItem('matsafe_club_slug', c.slug); changed=true; }
          if(c.name) localStorage.setItem('matsafe_club_name', c.name);
          localStorage.setItem('matsafe_club_chosen','1');
        }catch(_){ }
        toast('Bienvenue'+(r.body.member&&r.body.member.name?(' '+r.body.member.name):'')+' — appareil relié au club');
        if(changed){ setTimeout(function(){ location.reload(); }, 900); return; }
        A.context().then(function(){ refreshHub(); var f=pendingAfterAuth; pendingAfterAuth=null; if(f) f(); else closePanel(); }).catch(function(){ refreshHub(); closePanel(); });
  }
  function loginErr(x){
    var c=String((x&&(x.code||x.message))||'').toLowerCase();
    if(c.indexOf('invalid_credentials')>=0 || c.indexOf('invalid login')>=0 || c.indexOf('invalid_grant')>=0) return 'E-mail ou mot de passe incorrect.';
    if(c.indexOf('email_not_confirmed')>=0) return 'Adresse e-mail pas encore confirmée.';
    if(c.indexOf('no_invitation')>=0) return 'Ce compte n\'est relié à aucun club MATSAFE.';
    if(c.indexOf('club_inactive')>=0) return 'Ce club n\'est pas encore actif.';
    return joinErr(x);
  }
  /* Se connecter : e-mail + mot de passe ; ou code par e-mail pour un membre invité. */
  function openLogin(reason, pre){
    openPanel('Se connecter', (reason?'<p class="g-note"><b>'+e(reason)+'</b></p>':'')
      +'<div class="fcard"><p class="flabel">E-mail</p><input class="g-inp" id="gLEmail" type="email" maxlength="160" placeholder="prenom@exemple.fr" autocomplete="username" autocapitalize="off" autocorrect="off" spellcheck="false" inputmode="email">'
      +'<p class="flabel" style="margin-top:14px">Mot de passe</p><input class="g-inp" id="gLPw" type="password" maxlength="200" placeholder="Mot de passe" autocomplete="current-password"></div>'
      +'<div class="g-err" id="gLErr"></div>'
      +'<button class="g-link" type="button" id="gLForgot" style="margin:4px 2px 0">Mot de passe oublié ?</button>'
      +'<div class="fcard" style="margin-top:22px"><p class="flabel">Invité par votre club ?</p><p class="g-note" style="margin:0 0 10px">Pas besoin de mot de passe : recevez un code par <span style="white-space:nowrap">e-mail</span>.</p><button class="g-pbtn" type="button" id="gLInv">Recevoir un code</button></div>',
      '<button class="fsend" id="gLGo" type="button">Se connecter</button>');
    if(pre) $('gLEmail').value=pre;
    function mail(){ var em=($('gLEmail').value||'').trim().toLowerCase(); if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)){ $('gLErr').textContent='Indiquez votre adresse e-mail.'; return ''; } return em; }
    $('gLGo').addEventListener('click', function(){
      var btn=this, em=mail(), pw=$('gLPw').value||''; if(!em) return;
      if(!pw){ $('gLErr').textContent='Indiquez votre mot de passe.'; return; }
      btn.disabled=true; $('gLErr').textContent='Connexion…';
      var emailAt=null;
      authApi('/token?grant_type=password',{ email:em, password:pw }).then(function(j){
        emailAt=j&&j.access_token; if(!emailAt) throw new Error('token');
        return A.callFunction('team-join',{ emailToken:emailAt });
      }).then(function(r){ joinOk(r, emailAt); }).catch(function(x){ btn.disabled=false; $('gLErr').textContent=loginErr(x); });
    });
    $('gLForgot').addEventListener('click', function(){
      var btn=this, em=mail(); if(!em) return;
      btn.disabled=true; $('gLErr').textContent='Envoi…';
      authApi('/recover',{ email:em }).then(function(){ openReset(em); }).catch(function(x){ btn.disabled=false; $('gLErr').textContent=joinErr(x); });
    });
    $('gLInv').addEventListener('click', function(){
      var btn=this, em=mail(); if(!em) return;
      btn.disabled=true; $('gLErr').textContent='Envoi…';
      authApi('/otp',{ email:em, create_user:false }).then(function(){ openJoinCode(em); }).catch(function(x){ btn.disabled=false; $('gLErr').textContent=joinErr(x); });
    });
  }
  /* Mot de passe oublié : code reçu par e-mail + nouveau mot de passe, puis connexion. */
  function openReset(em){
    openPanel('Nouveau mot de passe', '<div class="fcard"><p class="flabel">Code reçu par e-mail</p><p class="g-note">Nous venons d\'envoyer un code à '+e(em)+'.</p>'
      +'<input class="g-inp" id="gRCode" inputmode="numeric" autocomplete="one-time-code" maxlength="10" placeholder="Code" style="letter-spacing:.3em;text-align:center;font-size:20px">'
      +'<p class="flabel" style="margin-top:14px">Nouveau mot de passe</p><input class="g-inp" id="gRPw" type="password" maxlength="200" placeholder="8 caractères minimum" autocomplete="new-password"></div>'
      +'<div class="g-err" id="gRErr"></div>',
      '<button class="fsend" id="gRGo" type="button">Enregistrer et se connecter</button>');
    $('gRGo').addEventListener('click', function(){
      var btn=this, code=($('gRCode').value||'').replace(/\s+/g,''), pw=$('gRPw').value||'';
      if(!code){ $('gRErr').textContent='Entrez le code reçu par e-mail.'; return; }
      if(pw.length<8){ $('gRErr').textContent='Le mot de passe doit faire au moins 8 caractères.'; return; }
      btn.disabled=true; $('gRErr').textContent='Enregistrement…';
      var emailAt=null;
      authApi('/verify',{ type:'recovery', email:em, token:code }).then(function(j){
        emailAt=j&&j.access_token; if(!emailAt) throw new Error('token');
        return fetch(A.config.url+'/auth/v1/user',{ method:'PUT', headers:{ 'apikey':A.config.publishableKey, 'Authorization':'Bearer '+emailAt, 'Content-Type':'application/json' }, body:JSON.stringify({ password:pw }) })
          .then(function(r){ if(!r.ok) return r.json().catch(function(){ return {}; }).then(function(j){ var er=new Error(j.error_code||j.msg||'weak_password'); er.code=er.message; throw er; }); });
      }).then(function(){ return A.callFunction('team-join',{ emailToken:emailAt }); })
        .then(function(r){ joinOk(r, emailAt); })
        .catch(function(x){ btn.disabled=false; var c=String((x&&(x.code||x.message))||'').toLowerCase();
          $('gRErr').textContent = c.indexOf('weak')>=0||c.indexOf('same_password')>=0 ? 'Choisissez un autre mot de passe (8 caractères minimum).' : loginErr(x); });
    });
  }
  function openJoin(){
    openPanel('Rejoindre votre club', '<div class="fcard"><p class="flabel">Invitation</p><p class="g-note" style="margin:0">Indiquez l\'adresse e-mail à laquelle votre club vous a invité. Nous vous envoyons un code pour la confirmer.</p></div>'
      +'<div class="fcard"><p class="flabel">E-mail</p><input class="g-inp" id="gJEmail" type="email" maxlength="160" placeholder="prenom@exemple.fr" autocomplete="email" autocapitalize="off" autocorrect="off" spellcheck="false" inputmode="email"></div><div class="g-err" id="gJErr"></div>',
      '<button class="fsend" id="gJSend" type="button">Recevoir un code</button>');
    $('gJSend').addEventListener('click', function(){
      var btn=this, em=($('gJEmail').value||'').trim().toLowerCase();
      if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)){ $('gJErr').textContent='Indiquez une adresse e-mail valide.'; return; }
      btn.disabled=true; $('gJErr').textContent='Envoi…';
      authApi('/otp',{ email:em, create_user:false }).then(function(){ openJoinCode(em); }).catch(function(x){ btn.disabled=false; $('gJErr').textContent=joinErr(x); });
    });
  }
  function openJoinCode(em){
    openPanel('Rejoindre votre club', '<div class="fcard"><p class="flabel">Code reçu par e-mail</p><p class="g-note">Nous venons d\'envoyer un code à '+e(em)+'.</p>'
      +'<input class="g-inp" id="gJCode" inputmode="numeric" autocomplete="one-time-code" maxlength="10" placeholder="Code" style="letter-spacing:.3em;text-align:center;font-size:20px"></div>'
      +'<div class="g-err" id="gJErr"></div><button class="g-pbtn" type="button" id="gJAgain" style="margin-top:6px">Renvoyer un code</button>',
      '<button class="fsend" id="gJGo" type="button">Rejoindre le club</button>');
    $('gJAgain').addEventListener('click', function(){ var b=this; b.disabled=true; authApi('/otp',{ email:em, create_user:false }).then(function(){ toast('Nouveau code envoyé'); setTimeout(function(){ b.disabled=false; }, 60000); }).catch(function(x){ b.disabled=false; $('gJErr').textContent=joinErr(x); }); });
    $('gJGo').addEventListener('click', function(){
      var btn=this, code=(($('gJCode')||{}).value||'').replace(/\s+/g,'');
      if(!code){ $('gJErr').textContent='Entrez le code reçu par e-mail.'; return; }
      btn.disabled=true; $('gJErr').textContent='Vérification…';
      var emailAt=null;
      authApi('/verify',{ type:'email', email:em, token:code }).then(function(j){
        emailAt=j&&j.access_token; if(!emailAt) throw new Error('token');
        return A.callFunction('team-join',{ emailToken:emailAt });
      }).then(function(r){ joinOk(r, emailAt); 
      }).catch(function(x){
        btn.disabled=false;
        var msg=joinErr(x);
        // Le code a déjà été utilisé : il ne resservira pas.
        if(emailAt){
          var c=String((x&&(x.code||x.message))||'').toLowerCase();
          if(c.indexOf('no_invitation')>=0){ openLogin(null, em); $('gLErr').textContent=msg; return; }
          var ci=$('gJCode'); if(ci) ci.value='';
          msg+=' Demandez un nouveau code.';
        }
        $('gJErr').textContent=msg;
      });
    });
  }

  /* Compte salle : un gérant crée le compte de sa salle (en attente de validation MATSAFE). */
  var SAL={ g:{}, s:{}, emailAt:null };
  function fld(id, label, ph, val, attrs){ return '<div class="fcard"><p class="flabel">'+label+'</p><input class="g-inp" id="'+id+'" placeholder="'+e(ph)+'" value="'+e(val||'')+'" '+(attrs||'')+'></div>'; }
  function v(id){ return ((($(id)||{}).value)||'').trim(); }
  function salleErr(x){
    var c=String((x&&(x.code||x.message))||'').toLowerCase();
    if(c.indexOf('siret_exists')>=0) return 'Une salle avec ce SIRET existe déjà. Contactez MATSAFE.';
    if(c.indexOf('pending_exists')>=0) return 'Une demande est déjà en cours pour cette adresse e-mail.';
    if(c.indexOf('missing_fields')>=0) return 'Vérifiez le SIRET, l\'adresse, votre nom et votre e-mail.';
    if(c.indexOf('email_not_verified')>=0 || c.indexOf('token')>=0) return 'Votre code a expiré. Recommencez depuis le début.';
    return joinErr(x);
  }
  function titleCase(x){ return String(x||'').toLowerCase().replace(/(^|[\s\-'’])([a-zà-ÿ])/g, function(m,p,c){ return p+c.toUpperCase(); }); }
  function openSalle1(){
    var g=SAL.g, s=SAL.s;
    var unlocked = !!(s.found || s.manual);
    var foundCard = s.found
      ? '<div class="fcard" style="border:1.5px solid #1E7A4B"><p class="flabel" style="color:#1E7A4B">Salle trouvée</p><p style="font-weight:700;font-size:17px;margin:2px 0 4px">'+e(s.legal||'')+'</p><p class="g-note" style="margin:0">'+e(s.address||'')+', '+e(s.postal||'')+' '+e(s.city||'')+'</p>'
        +'<button class="g-pbtn" type="button" id="gSEditAddr" style="margin-top:10px">Modifier l\'adresse</button></div>'
      : '';
    var addrFields = s.manual
      ? fld('gSAddr','Adresse de la salle','Numéro et rue',s.address,'autocomplete="street-address" maxlength="160"')
        +'<div style="display:flex;gap:10px"><div style="flex:1">'+fld('gSPostal','Code postal','75000',s.postal,'inputmode="numeric" autocomplete="postal-code" maxlength="5"')+'</div><div style="flex:2">'+fld('gSCity','Ville','Ville',s.city,'autocomplete="address-level2" maxlength="80"')+'</div></div>'
      : '';
    var rest = unlocked
      ? foundCard + addrFields
        + fld('gSName','Nom affiché dans l\'app','Nom de la salle',s.name,'maxlength="80"')
        + '<p class="eyebrow" style="margin:18px 2px 10px">Vous, gérant</p>'
        + fld('gSFirst','Prénom','Prénom',g.first,'autocomplete="given-name" maxlength="60"')
        + fld('gSLast','Nom','Nom',g.last,'autocomplete="family-name" maxlength="60"')
        + fld('gSEmail','E-mail','prenom@exemple.fr',g.email,'type="email" inputmode="email" autocomplete="email" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="160"')
      : '';
    openPanel('Créer le compte de votre salle',
      '<div class="fcard"><p class="flabel">Étape 1 · SIRET de la salle</p><p class="g-note">Commencez par le numéro SIRET : nous retrouvons automatiquement le nom et l\'adresse de votre salle dans le registre officiel des entreprises.</p>'
      + '<input class="g-inp" id="gSSiret" inputmode="numeric" maxlength="20" placeholder="14 chiffres" value="'+e(s.siret||'')+'">'
      + (unlocked ? '' : '<button class="g-pbtn" type="button" id="gSManual" style="margin-top:10px">Pas de SIRET ? Saisir l\'adresse à la main</button>')
      + '</div>'
      + '<div class="g-err" id="gSErr"></div>' + rest + '<div style="height:90px"></div>',
      unlocked ? '<button class="fsend" id="gSSend" type="button">Recevoir un code</button>' : '<button class="fsend" id="gSFind" type="button">Rechercher ma salle</button>');
    function keep(){ var x;
      if((x=$('gSFirst'))) g.first=v('gSFirst'); if((x=$('gSLast'))) g.last=v('gSLast'); if((x=$('gSEmail'))) g.email=v('gSEmail').toLowerCase();
      if((x=$('gSName'))) s.name=v('gSName'); if((x=$('gSAddr'))) s.address=v('gSAddr'); if((x=$('gSPostal'))) s.postal=v('gSPostal'); if((x=$('gSCity'))) s.city=v('gSCity');
    }
    function find(){
      var sir=v('gSSiret').replace(/\D/g,''); s.siret=sir;
      if(!/^\d{14}$/.test(sir)){ $('gSErr').textContent='Le SIRET compte 14 chiffres. Il figure sur vos factures ou sur annuaire-entreprises.data.gouv.fr.'; return; }
      var bt=$('gSFind'); if(bt) bt.disabled=true; $('gSErr').textContent='Recherche…';
      A.callFunction('club-signup',{ action:'siret', siret:sir }).then(function(r){
        var d=r&&r.body;
        if(!(r && r.ok && d && d.ok)) throw new Error('http');
        if(!d.found){ if(bt) bt.disabled=false; $('gSErr').textContent='Ce SIRET n\'est pas dans le registre. Vérifiez-le, ou saisissez l\'adresse à la main.'; return; }
        keep();
        s.found=true; s.manual=false; s.legal=d.legal; s.address=d.address; s.postal=d.postal; s.city=d.city; s.inactive=!d.active;
        if(!s.name) s.name=titleCase(d.sign||d.legal||'').replace(/\s+(Sas|Sasu|Sarl|Eurl|Sa|Sci)$/i,'');
        openSalle1();
        if(s.inactive) $('gSErr').textContent='Attention : le registre indique que cet établissement est fermé.';
      }).catch(function(){ if(bt) bt.disabled=false; $('gSErr').textContent='Recherche impossible pour le moment. Réessayez, ou saisissez l\'adresse à la main.'; });
    }
    if($('gSFind')) $('gSFind').addEventListener('click', find);
    $('gSSiret').addEventListener('input', function(){ if(!unlocked && v('gSSiret').replace(/\D/g,'').length===14) find(); });
    if(unlocked) $('gSSiret').addEventListener('change', function(){ var sir=v('gSSiret').replace(/\D/g,''); if(sir!==s.siret){ keep(); s.found=false; s.manual=false; s.legal=''; s.address=''; s.postal=''; s.city=''; s.siret=sir; openSalle1(); } });
    if($('gSManual')) $('gSManual').addEventListener('click', function(){ s.siret=v('gSSiret').replace(/\D/g,''); s.manual=true; openSalle1(); });
    if($('gSEditAddr')) $('gSEditAddr').addEventListener('click', function(){ keep(); s.manual=true; s.found=false; openSalle1(); });
    if($('gSSend')) $('gSSend').addEventListener('click', function(){
      var btn=this; keep(); s.siret=v('gSSiret').replace(/\D/g,'');
      var err='';
      if(!/^\d{14}$/.test(s.siret)) err='Le SIRET compte 14 chiffres.';
      else if(!s.name) err='Indiquez le nom de la salle.';
      else if(!s.address || !s.city) err='Indiquez l\'adresse de la salle.';
      else if(!/^\d{5}$/.test(s.postal||'')) err='Le code postal compte 5 chiffres.';
      else if(!g.first || !g.last) err='Indiquez votre prénom et votre nom.';
      else if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(g.email||'')) err='Indiquez votre adresse e-mail.';
      if(err){ $('gSErr').textContent=err; $('gSErr').scrollIntoView({block:'center'}); return; }
      s.email=g.email;
      btn.disabled=true; $('gSErr').textContent='Envoi…';
      A.callFunction('club-signup',{ action:'prepare', email:g.email }).then(function(r){
        if(!(r && r.ok && r.body && r.body.ok)) throw new Error((r&&r.body&&r.body.error)||'http');
        return authApi('/otp',{ email:g.email, create_user:false });
      }).then(function(){ openSalleCode(); }).catch(function(x){ btn.disabled=false; $('gSErr').textContent=salleErr(x); });
    });
  }
  function openSalleCode(){
    var em=SAL.g.email;
    openPanel('Créer le compte de votre salle', '<div class="fcard"><p class="flabel">Dernière étape · Code reçu par e-mail</p><p class="g-note">Nous venons d\'envoyer un code à '+e(em)+'.</p>'
      +'<input class="g-inp" id="gSCode" inputmode="numeric" autocomplete="one-time-code" maxlength="10" placeholder="Code" style="letter-spacing:.3em;text-align:center;font-size:20px"></div>'
      +'<div class="g-err" id="gSErr"></div><button class="g-pbtn" type="button" id="gSAgain" style="margin-top:6px">Renvoyer un code</button>'
      +'<button class="g-pbtn" type="button" id="gSBack" style="margin-top:6px">Modifier les informations</button>',
      '<button class="fsend" id="gSGo" type="button">Envoyer pour validation</button>');
    $('gSBack').addEventListener('click', function(){ openSalle1(); });
    $('gSAgain').addEventListener('click', function(){ var b=this; b.disabled=true; authApi('/otp',{ email:em, create_user:false }).then(function(){ toast('Nouveau code envoyé'); setTimeout(function(){ b.disabled=false; }, 60000); }).catch(function(x){ b.disabled=false; $('gSErr').textContent=joinErr(x); }); });
    $('gSGo').addEventListener('click', function(){
      var btn=this, code=v('gSCode').replace(/\s+/g,''), at=null;
      if(!code){ $('gSErr').textContent='Entrez le code reçu par e-mail.'; return; }
      btn.disabled=true; $('gSErr').textContent='Envoi…';
      authApi('/verify',{ type:'email', email:em, token:code }).then(function(j){
        at=j&&j.access_token; if(!at) throw new Error('token');
        return A.callFunction('club-signup',{ action:'create', emailToken:at, gerant:SAL.g, salle:SAL.s });
      }).then(function(r){
        try{ fetch(A.config.url+'/auth/v1/logout',{ method:'POST', headers:{ 'apikey':A.config.publishableKey, 'Authorization':'Bearer '+at } }).catch(function(){}); }catch(_){ }
        if(!(r && r.ok && r.body && r.body.ok)){ var er=new Error((r&&r.body&&r.body.error)||'http'); er.code=er.message; throw er; }
        var c=r.body.club||{};
        try{ if(c.slug) localStorage.setItem('matsafe_club_slug', c.slug); if(c.name) localStorage.setItem('matsafe_club_name', c.name); localStorage.setItem('matsafe_club_chosen','1'); }catch(_){ }
        SAL={ g:{}, s:{}, emailAt:null };
        openPanel('Créer le compte de votre salle', '<div class="fcard" style="text-align:center;padding:26px 18px"><div style="width:56px;height:56px;border-radius:50%;background:#111;margin:0 auto 14px;display:flex;align-items:center;justify-content:center"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="#fff" stroke-width="2"><path d="M5 12l5 5 9-10"/></svg></div>'
          +'<p style="font-weight:700;font-size:19px;margin:0 0 6px">Demande envoyée</p><p class="g-note" style="margin:0">MATSAFE vérifie les informations de '+e(c.name||'votre salle')+'. Vous recevrez un e-mail dès que la salle est validée.</p></div>'
          +'<div class="fcard"><p class="flabel">En attendant</p><p class="g-note" style="margin:0">Vous pouvez déjà ajouter vos zones de tapis et inviter vos coachs depuis l\'onglet Équipe. La salle sera visible des adhérents une fois labellisée.</p></div>',
          '<button class="fsend" id="gSDone" type="button">Accéder à ma salle</button>');
        onClose=function(){ location.reload(); };
        $('gSDone').addEventListener('click', function(){ location.reload(); });
      }).catch(function(x){
        btn.disabled=false;
        var msg=salleErr(x);
        if(at){ var ci=$('gSCode'); if(ci) ci.value=''; if(String((x&&(x.code||x.message))||'').indexOf('missing_fields')<0) msg+=' Demandez un nouveau code.'; }
        $('gSErr').textContent=msg;
      });
    });
  }

  /* Traçabilité : dans Hygiène, « par Prénom » sur chaque validation (appareil activé). */
  var WHO={};
  window.gWhoCleaned=function(isoDay, t){ return WHO[isoDay+'|'+String(t||'').slice(0,5)] || null; };
  function loadTrace(){
    if(typeof HY==='undefined' || typeof renderHygiene!=='function') return;
    // Lecture seule : fonctionne pour un appareil activé (et pour le club pilote).
    rpc('get_club_validations_auth',{ p_slug:SLUG }).then(function(rows){
      if(!rows || !rows.length) return;
      WHO={}; rows.forEach(function(v){ if(v.by && v.time){ var k=v.iso+'|'+String(v.time).slice(0,5); if(!WHO[k]) WHO[k]=v.by; } });
      try{ if(typeof loadPlanning==='function') loadPlanning(); }catch(_){ }
      var today=new Date(); today.setHours(0,0,0,0); var out=[], zs={};
      rows.forEach(function(v){
        var p=String(v.iso).split('-'); var d=new Date(+p[0], +p[1]-1, +p[2]); var dd=Math.round((today-d)/864e5); if(dd<0) return;
        var z=v.zone||'Tatami'; zs[z]=1;
        var who=v.by ? ('par '+v.by) : 'Validé';
        out.push({ dd:dd, t:String(v.at||'').replace(':','h'), z:z, p:(v.disc?(v.disc+(v.time?' de '+v.time:'')+' · '):'')+who, ts:v.ts||1 });
      });
      out.sort(function(a,b){ return b.ts-a.ts; });
      window.gTraceOn=true;
      HY.length=0; out.forEach(function(r){ HY.push(r); });
      try{ ZONES=['Toutes zones'].concat(Object.keys(zs)); hyZoneI=0; var l=document.getElementById('hyFilterLabel'); if(l) l.textContent=ZONES[0]; }catch(_){ }
      renderHygiene();
    }).catch(function(){});
  }

  /* ====================================================================
     6. NOTIFICATIONS — rappel local « nettoyage à valider » après chaque cours
     ==================================================================== */
  var NK='matsafe_g_notif_v1';
  function nGet(){ try{ return JSON.parse(localStorage.getItem(NK)||'null')||{ on:false, delay:15 }; }catch(_){ return { on:false, delay:15 }; } }
  function nSet(o){ try{ localStorage.setItem(NK, JSON.stringify(o)); }catch(_){ } }
  function openNotif(){
    var s=nGet();
    var html='<div class="fcard"><div style="display:flex;align-items:center;gap:12px"><div style="flex:1"><b style="font-size:16px">Rappel de nettoyage</b><p class="g-note" style="margin:4px 0 0">Après chaque cours, une notification vous rappelle de valider le nettoyage s\'il ne l\'est pas encore.</p></div>'
      +'<button class="switch'+(s.on?' on':'')+'" id="gNSw" type="button" role="switch" aria-checked="'+(s.on?'true':'false')+'" aria-label="Rappel de nettoyage"></button></div></div>'
      +'<div class="fcard"><p class="flabel">Délai après la fin du cours</p><div class="chips" id="gNDelay">'+[10,15,30].map(function(m){ return '<button class="chip-b'+(s.delay===m?' on':'')+'" type="button" data-m="'+m+'">'+m+' min</button>'; }).join('')+'</div></div>'
      +'<div class="g-err" id="gNErr"></div>'
      +(LN?'':'<p class="g-note">Les notifications fonctionnent dans l\'app installée sur iPhone.</p>');
    openPanel('Notifications', html);
    $('gNSw').addEventListener('click', function(){
      var sw=this, cur=nGet();
      if(cur.on){ cur.on=false; nSet(cur); sw.classList.remove('on'); sw.setAttribute('aria-checked','false'); clearReminders(); refreshHub(); toast('Rappels désactivés'); return; }
      askPermission().then(function(ok){
        if(!ok){ $('gNErr').textContent='Autorisez les notifications de MATSAFE dans Réglages › Notifications.'; return; }
        cur.on=true; nSet(cur); sw.classList.add('on'); sw.setAttribute('aria-checked','true'); refreshHub(); scheduleReminders(true);
      });
    });
    $('gNDelay').querySelectorAll('.chip-b').forEach(function(b){ b.addEventListener('click', function(){
      $('gNDelay').querySelectorAll('.chip-b').forEach(function(x){ x.classList.remove('on'); }); b.classList.add('on');
      var cur=nGet(); cur.delay=+b.getAttribute('data-m'); nSet(cur); if(cur.on) scheduleReminders(true);
    }); });
  }
  function askPermission(){
    try{ if(window.MatSafePush) MatSafePush.enable(); }catch(_){ }
    if(!LN) return Promise.resolve(false);
    return LN.checkPermissions().then(function(p){ if(p && p.display==='granted') return true; return LN.requestPermissions().then(function(q){ return !!(q && q.display==='granted'); }); }).catch(function(){ return false; });
  }
  var NID_MIN=710000, NID_MAX=719999;
  function clearReminders(){
    if(!LN) return Promise.resolve();
    return LN.getPending().then(function(r){
      var ids=((r&&r.notifications)||[]).filter(function(n){ return n.id>=NID_MIN && n.id<=NID_MAX; }).map(function(n){ return { id:n.id }; });
      return ids.length ? LN.cancel({ notifications:ids }) : null;
    }).catch(function(){});
  }
  function weekStart(d){ var m=new Date(d); m.setHours(0,0,0,0); m.setDate(m.getDate()-((m.getDay()+6)%7)); return m; }
  function scheduleReminders(say){
    var s=nGet(); if(!LN || !s.on) return;
    var now=new Date(), w0=weekStart(now), w1=addDays(w0,7);
    Promise.all([srvRpc('get_public_hygiene',{ p_slug:SLUG, p_week_start:iso(w0) }), srvRpc('get_public_hygiene',{ p_slug:SLUG, p_week_start:iso(w1) }).catch(function(){ return null; })]).then(function(ws){
      var list=[], seen={};
      ws.forEach(function(w){ ((w&&w.days)||[]).forEach(function(d){
        if(!d.iso) return;
        (d.courses||[]).forEach(function(c){
          if(c.cancelled || c.validatedAt) return;
          var endT=c.end||c.t; if(!endT) return;
          var p=String(d.iso).split('-'), h=endT.split(':');
          var at=new Date(+p[0], +p[1]-1, +p[2], +h[0], +h[1]||0); at=new Date(at.getTime()+s.delay*60000);
          if(at<=now || at-now>8*864e5) return;
          var dayIdx=Math.round((new Date(+p[0], +p[1]-1, +p[2])-weekStart(now))/864e5);
          var id=NID_MIN + dayIdx*1440 + (+h[0])*60 + (+h[1]||0); if(id>NID_MAX) return;
          if(seen[id]) return;   // un seul rappel par horaire, même si plusieurs zones
          var n={ id:id, title:'Nettoyage à valider', body:'Cours de '+(c.d||'')+' de '+c.t+' terminé : pense à valider le nettoyage'+(c.m?(' — '+c.m):'')+'.', schedule:{ at:at, allowWhileIdle:true } };
          seen[id]=n; list.push(n);
        });
      }); });
      return clearReminders().then(function(){ return list.length ? LN.schedule({ notifications:list.slice(0,60) }) : null; }).then(function(){ if(say) toast(list.length ? ('Rappels programmés : '+list.length+' cours') : 'Aucun cours à venir'); });
    }).catch(function(){ if(say) toast('Planning indisponible pour le moment'); });
  }

  /* ====================================================================
     HUB « Gestion du club » (onglet Club)
     ==================================================================== */
  var ICONS={
    report:'<svg viewBox="0 0 24 24"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 17v-3M12 17v-6M15 17v-4"/></svg>',
    user:'<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/></svg>',
    key:'<svg viewBox="0 0 24 24"><circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3"/></svg>',
    mail:'<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3.5 6.5l8.5 6 8.5-6"/></svg>',
    building:'<svg viewBox="0 0 24 24"><path d="M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16"/><path d="M15 9h4a1 1 0 0 1 1 1v11"/><path d="M8 8h3M8 12h3M8 16h3M3 21h18"/></svg>',
    access:'<svg viewBox="0 0 24 24"><rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/></svg>',
    cancel:'<svg viewBox="0 0 24 24"><rect x="3" y="4.5" width="18" height="16.5" rx="3"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4M9.5 13.5l5 5M14.5 13.5l-5 5"/></svg>',
    closure:'<svg viewBox="0 0 24 24"><path d="M4 21V9l8-5 8 5v12"/><path d="M9 21v-6h6v6"/><path d="M3 21h18"/></svg>',
    zones:IZ,
    team:'<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><circle cx="17" cy="9" r="2.6"/><path d="M16 14.2a5 5 0 0 1 5.5 5.8"/></svg>',
    notif:'<svg viewBox="0 0 24 24"><path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 6 2.5 8.5h-17C3.5 15 6 15 6 9"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg>',
    cart:'<svg viewBox="0 0 24 24"><path d="M6 2h12l1 6H5z"/><path d="M5 8h14v11a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1z"/><path d="M9 12h6"/></svg>',
    info:'<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/></svg>'
  };
  function row(key, label){ return '<button class="lrow" type="button" data-g="'+key+'"><span class="lic">'+ICONS[key]+'</span><span class="lt">'+label+'</span><span class="g-row-sub" id="gSub_'+key+'"></span><span class="lch">'+ICH+'</span></button>'; }
  function buildHub(){
    var view=document.querySelector('.view[data-view="club"]'); if(!view || $('gHub')) return;
    var box=document.createElement('div');
    box.innerHTML='<p class="eyebrow" style="margin:18px 2px 10px">Gestion du club</p>'
      +'<div class="card list" id="gHub">'+row('access','Accès gérant')+row('cancel','Annuler un cours')+row('closure','Fermeture et vacances')+row('zones','Zones et QR codes')+row('team','Équipe')+row('report','Rapport du mois')+row('notif','Notifications')+'</div>';
    var cc=view.querySelector('.club-card'); if(cc && cc.nextSibling) view.insertBefore(box, cc.nextSibling); else view.appendChild(box);
    box.querySelectorAll('[data-g]').forEach(function(b){ b.addEventListener('click', function(){
      var k=b.getAttribute('data-g');
      if(k==='access') return openAccess();
      if(k==='notif') return openNotif();
      gate({ cancel:openCourses, closure:openClosure, zones:openZones, team:openTeam, report:openReport }[k]);
    }); });
    refreshHub();
  }
  function refreshHub(){
    try{ paintDash(); }catch(_){ }
    try{ if(enrolled() && window.MatSafePush && MatSafePush.available && !localStorage.getItem('matsafe_push_asked_g')){ localStorage.setItem('matsafe_push_asked_g','1'); MatSafePush.enable(); } }catch(_){ }
    var a=$('gSub_access'); if(a){ var m=member(); a.textContent = enrolled() ? ((m&&m.name)||'Activé') : 'À activer'; }
    var n=$('gSub_notif'); if(n) n.textContent = nGet().on ? 'Activées' : 'Désactivées';
    var p=document.querySelector('.view[data-view="profil"] .lrow .lt'); if(p && /Authentification|Accès gérant/.test(p.textContent)) p.textContent = enrolled() ? 'Accès gérant · activé' : 'Accès gérant · à activer';
    var hh=document.querySelector('.hh-title'); if(hh){ var m2=member(); if(enrolled() && m2 && m2.name){ hh.textContent='Bonjour '+m2.name; } else { hh.textContent=''; } }
    var nm=document.querySelector('.view[data-view="profil"] .prof-top .nm'); if(nm){ var mm=member(); nm.textContent = (enrolled() && mm && mm.name) ? mm.name : 'Espace coach'; }
  }
  function afterPlanningChange(){ try{ if(typeof loadPlanning==='function') loadPlanning(); }catch(_){ } scheduleReminders(false); }

  /* ====================================================================
     PROFIL — chaque ligne mène quelque part
     ==================================================================== */
  function openDetails(){
    var m=member();
    var html='<div class="fcard"><p class="flabel">Mon profil</p>'
      +'<div class="lrow" style="border-top:0"><span class="lt">Prénom</span><span class="g-row-sub" id="gMeName">'+e(m&&m.name||'—')+'</span></div>'
      +'<div class="lrow"><span class="lt">Rôle</span><span class="g-row-sub" id="gMeRole">—</span></div>'
      +'<div class="lrow"><span class="lt">Club</span><span class="g-row-sub">'+e(typeof CLUB_NAME!=='undefined'?CLUB_NAME:'')+'</span></div></div>'
      +(m ? '<div class="fcard"><p class="flabel">Modifier mon prénom</p><input class="g-inp" id="gMeInp" maxlength="40" value="'+e(m.name||'')+'"><div class="g-err" id="gMeErr"></div></div>'
          : '<p class="g-note">Activez cet appareil avec le code du club pour afficher votre prénom et votre rôle.</p>');
    openPanel('Détails personnels', html, m ? '<button class="fsend" id="gMeSave" type="button">Enregistrer</button>' : '<button class="fsend" id="gMeAct" type="button">Activer cet appareil</button>');
    if(!m){ $('gMeAct').addEventListener('click', function(){ openAccess(); }); return; }
    team('list').then(function(ms){ var me=ms.filter(function(x){ return x.id===m.id; })[0]; var r=$('gMeRole'); if(r) r.textContent=(me&&me.role)||'Membre'; }).catch(function(){});
    $('gMeSave').addEventListener('click', function(){
      var btn=this, n=($('gMeInp').value||'').trim(); if(!n){ $('gMeErr').textContent='Indiquez un prénom.'; return; }
      btn.disabled=true;
      team('update',{ id:m.id, name:n }).then(function(){
        try{ var k=A.config.storageKey+'_enroll'; var cur=JSON.parse(localStorage.getItem(k)||'{}'); if(cur.member){ cur.member.name=n; localStorage.setItem(k, JSON.stringify(cur)); } }catch(_){ }
        btn.disabled=false; toast('Prénom enregistré'); refreshHub(); openDetails();
      }).catch(function(x){ btn.disabled=false; $('gMeErr').textContent=errText(x); });
    });
  }
  function openAccount(){
    var m=member(), n=nGet();
    var html='<div class="card list">'
      +'<button class="lrow" type="button" data-a="access"><span class="lic">'+ICONS.access+'</span><span class="lt">Accès gérant</span><span class="g-row-sub">'+(enrolled()?e((m&&m.name)||'Activé'):'À activer')+'</span><span class="lch">'+ICH+'</span></button>'
      +'<button class="lrow" type="button" data-a="notif"><span class="lic">'+ICONS.notif+'</span><span class="lt">Notifications</span><span class="g-row-sub">'+(n.on?'Activées':'Désactivées')+'</span><span class="lch">'+ICH+'</span></button>'
      +'<a class="lrow" href="apropos.html"><span class="lic">'+ICONS.info+'</span><span class="lt">Confidentialité et mentions</span><span class="lch">'+ICH+'</span></a>'
      +'</div>'
      +'<p class="eyebrow" style="margin:18px 2px 10px">Cet appareil</p>'
      +'<div class="fcard"><p class="g-note" style="margin:0 0 12px">Efface de ce téléphone l\'accès gérant, les rappels et le club choisi. Rien n\'est supprimé côté club.</p>'
      +'<button class="g-pbtn" type="button" id="gWipe">Effacer les données de cet appareil</button></div>';
    openPanel('Votre compte', html);
    pBody.querySelector('[data-a="access"]').addEventListener('click', function(){ openAccess(); });
    pBody.querySelector('[data-a="notif"]').addEventListener('click', openNotif);
    $('gWipe').addEventListener('click', function(){ twoTap(this, 'Confirmer l\'effacement', function(){ wipeDevice(); }); });
  }
  function wipeDevice(){
    try{ A && A.reset && A.reset(); }catch(_){ }
    clearReminders();
    try{ ['matsafe_app_role','matsafe_space_chosen','matsafe_club_chosen','matsafe_club_slug','matsafe_club_name',NK].forEach(function(k){ localStorage.removeItem(k); }); }catch(_){ }
    location.replace('index.html');
  }
  function openLogout(){
    var m=member();
    openPanel('Déconnexion', '<div class="fcard"><p class="flabel">Quitter l\'espace gérant</p><p class="g-note" style="margin:0">'
      +(enrolled() ? ('Cet appareil ne sera plus relié au club'+(m&&m.name?' pour '+e(m.name):'')+'. Pour revenir, il faudra de nouveau le code du club.') : 'Vous revenez à l\'écran d\'accueil de l\'app.')
      +'</p></div>', '<button class="fsend" id="gOut" type="button">Me déconnecter</button>');
    $('gOut').addEventListener('click', function(){ twoTap(this, 'Confirmer la déconnexion', function(){
      try{ A && A.reset && A.reset(); }catch(_){ }
      clearReminders();
      try{ localStorage.removeItem('matsafe_app_role'); localStorage.removeItem('matsafe_space_chosen'); }catch(_){ }
      location.replace('index.html');
    }); });
  }
  function hookProfile(){
    var view=document.querySelector('.view[data-view="profil"]'); if(!view) return;
    view.querySelectorAll('.lrow').forEach(function(r){
      var t=((r.querySelector('.lt')||{}).textContent||'').trim(), fn=null;
      if(/Authentification|Accès gérant/.test(t)) fn=function(){ openAccess(); };
      else if(/Détails personnels/.test(t)) fn=openDetails;
      else if(/Votre compte/.test(t)) fn=openAccount;
      else if(/Mes commandes/.test(t)){ if(r.tagName==='A') r.setAttribute('href','boutique.html?commandes'); return; }
      if(!fn) return;
      var c=r.cloneNode(true); r.parentNode.replaceChild(c, r); c.style.cursor='pointer'; c.setAttribute('role','button'); c.addEventListener('click', fn);
    });
    var out=view.querySelector('.btn.soft');
    if(out){ var o2=out.cloneNode(true); out.parentNode.replaceChild(o2, out); o2.addEventListener('click', openLogout); }
  }

  buildHub(); hookProfile(); refreshHub();
  // Synchronise l'état d'activation avec le serveur (silencieux), puis traçabilité et rappels.
  loadTrace();
  if(A && A.context){ A.context().then(function(){ refreshHub(); loadTrace(); }).catch(function(){}); }
  scheduleReminders(false);
  document.addEventListener('visibilitychange', function(){ if(!document.hidden){ loadTrace(); scheduleReminders(false); } });

  /* ====================================================================
     TABLEAU DE BORD (accueil gérant) + BOÎTE DES RETOURS
     ==================================================================== */
  var CATS={ hygiene:'Hygiène', materiel:'Matériel', vestiaires:'Vestiaires', sanitaires:'Sanitaires', douches_sanitaires:'Douches et sanitaires', tatami:'Tatami', autre:'Autre' };
  var STS={ transmis:'Nouveau', pris_en_charge:'Pris en charge', resolu:'Résolu' };
  var retCache=null;
  var dcss=document.createElement('style'); dcss.textContent=
     '#gDash{margin:0 0 14px}#gDash .gd-card{background:#fff;border-radius:24px;padding:18px 20px;box-shadow:0 1px 2px rgba(10,10,10,.04)}'
    +'#gDash .gd-eb{font-family:Archivo,sans-serif;font-weight:800;font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#6B6B6B}'
    +'#gDash .gd-row{display:flex;gap:12px;margin-top:12px}'
    +'#gDash .gd-k{flex:1;background:#F2F0EC;border-radius:18px;padding:14px;border:0;text-align:left;font:inherit;color:#0A0A0A}'
    +'#gDash .gd-n{font-family:Archivo,sans-serif;font-weight:900;font-size:34px;line-height:1;letter-spacing:-.02em}'
    +'#gDash .gd-n small{font-size:18px;color:#8A8781;font-weight:800}'
    +'#gDash .gd-l{font-size:13px;color:#6B6B6B;margin-top:6px;line-height:1.3}'
    +'#gDash .gd-k.ok .gd-n{color:#2F7D4F}#gDash .gd-k.hot .gd-n{color:#C83E31}'
    +'#gDash .gd-todo{margin-top:12px;font-size:13.5px;color:#0A0A0A;line-height:1.4}#gDash .gd-todo b{font-weight:700}'
    +'#gDash .gd-act{display:flex;align-items:center;gap:12px;background:#fff;border-radius:24px;padding:16px 18px;border:0;width:100%;text-align:left;font:inherit;color:#0A0A0A}'
    +'#gDash .gd-act .ic{width:34px;height:34px;border-radius:50%;background:#0A0A0A;display:grid;place-items:center;flex:none}#gDash .gd-act .ic svg{width:17px;height:17px;fill:none;stroke:#fff;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}'
    +'#gDash .gd-act b{display:block;font-family:Archivo,sans-serif;font-size:16.5px}#gDash .gd-act span.s{font-size:13.5px;color:#6B6B6B}'
    +'#gDash .gd-act .ch{margin-left:auto;width:18px;height:18px;fill:none;stroke:#0A0A0A;stroke-width:2.2;stroke-linecap:round;flex:none}'
    +'.g-ret{background:#fff;border-radius:20px;padding:16px;margin:0 0 12px}.g-ret .r-top{display:flex;align-items:center;gap:8px;font-size:12.5px;color:#6B6B6B}'
    +'.g-ret .r-pill{margin-left:auto;font-weight:700;font-size:12px;padding:4px 10px;border-radius:999px;background:rgba(10,10,10,.06);color:#0A0A0A}'
    +'.g-ret .r-pill.transmis{background:#0A0A0A;color:#fff}.g-ret .r-pill.resolu{background:rgba(47,125,79,.12);color:#2F7D4F}'
    +'.g-ret .r-cat{font-family:Archivo,sans-serif;font-weight:800;font-size:16px;margin:8px 0 4px;color:#0A0A0A}'
    +'.g-ret .r-txt{font-size:14.5px;line-height:1.45;color:#0A0A0A;white-space:pre-wrap}'
    +'.g-ret .r-rep{margin-top:10px;font-size:13.5px;color:#6B6B6B;border-left:2px solid #E8E6E1;padding-left:10px}'
    +'.g-ret textarea{width:100%;margin-top:12px;border:1px solid #E8E6E1;border-radius:14px;padding:10px 12px;font:15px "IBM Plex Sans",system-ui,sans-serif;min-height:70px;resize:vertical;background:#F7F6F3}'
    +'.g-ret .r-btns{display:flex;gap:8px;margin-top:10px;flex-wrap:wrap}';
  document.head.appendChild(dcss);

  function todayIso(){ return iso(new Date()); }
  function nowMins(){ var d=new Date(); return d.getHours()*60+d.getMinutes(); }
  function mOf(t){ var a=String(t||'').split(':'); return (+a[0])*60+(+a[1]||0); }
  function buildDash(){
    var view=document.querySelector('.view[data-view="accueil"]'); if(!view || $('gDash')) return;
    var box=document.createElement('div'); box.id='gDash';
    var fine=view.querySelector('.home-fine'); if(fine) view.insertBefore(box, fine); else view.appendChild(box);
    paintDash();
  }
  function paintDash(){
    var box=$('gDash'); if(!box) return;
    if(!enrolled()){
      box.innerHTML='<button class="gd-act" type="button" id="gdAct"><span class="ic"><svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg></span><span><b>Activez votre accès gérant</b><span class="s">Pour suivre les nettoyages et répondre aux retours</span></span><svg class="ch" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></button>';
      $('gdAct').onclick=function(){ openAccess(); };
      return;
    }
    box.innerHTML='<div class="gd-card"><div class="gd-eb">Aujourd\u2019hui</div><div class="gd-row">'
      +'<div class="gd-k" id="gdClean"><div class="gd-n">–</div><div class="gd-l">nettoyages validés</div></div>'
      +'<button class="gd-k" type="button" id="gdRet"><div class="gd-n">–</div><div class="gd-l">retours à traiter</div></button>'
      +'</div><div class="gd-todo" id="gdTodo"></div></div>';
    $('gdRet').onclick=function(){ gate(openReturns); };
    loadDash();
  }
  function loadDash(){
    if(!$('gdClean')) return;
    var w=weekStart(new Date());
    srvRpc('get_public_hygiene',{ p_slug:SLUG, p_week_start:iso(w) }).then(function(data){
      var day=(data&&data.days||[]).filter(function(d){ return d.iso===todayIso(); })[0];
      var cs=(day&&day.courses||[]).filter(function(c){ return !c.cancelled; });
      var done=cs.filter(function(c){ return !!c.validatedAt; }).length, nm=nowMins();
      var late=cs.filter(function(c){ return !c.validatedAt && mOf(c.end||c.t)+15<=nm; });
      var next=cs.filter(function(c){ return !c.validatedAt && mOf(c.t)>nm; })[0];
      var k=$('gdClean'); if(!k) return;
      k.querySelector('.gd-n').innerHTML= cs.length ? (done+'<small> / '+cs.length+'</small>') : '0';
      k.classList.toggle('ok', cs.length>0 && done===cs.length);
      k.querySelector('.gd-l').textContent= cs.length ? 'nettoyages validés' : 'aucun cours aujourd\u2019hui';
      var t=$('gdTodo');
      if(late.length) t.innerHTML='À valider : <b>'+late.map(function(c){ return e(c.t)+' '+e(String(c.d||'Cours').split(' · ')[0]); }).join(', ')+'</b>';
      else if(next) t.innerHTML='Prochain cours : <b>'+e(next.t)+' '+e(String(next.d||'Cours').split(' · ')[0])+'</b>';
      else t.textContent= cs.length ? 'Tous les cours du jour sont à jour.' : '';
    }).catch(function(){});
    rpc('get_club_returns_auth',{ p_slug:SLUG }).then(function(rs){
      retCache=Array.isArray(rs)?rs:[]; var n=retCache.filter(function(r){ return r.status==='transmis'; }).length;
      var k=$('gdRet'); if(!k) return; k.querySelector('.gd-n').textContent=String(n); k.classList.toggle('hot', n>0);
      k.querySelector('.gd-l').textContent= n>1 ? 'retours à traiter' : 'retour à traiter';
    }).catch(function(){});
  }
  function fmtD(ts){ try{ var d=new Date(ts); return d.getDate()+' '+MOIS[d.getMonth()]+' · '+pad(d.getHours())+':'+pad(d.getMinutes()); }catch(_){ return ''; } }
  function openReturns(){
    var body=openPanel('Retours des adhérents','<p class="g-row-sub" style="margin:0 2px 14px;white-space:normal">Chargement…</p>');
    onClose=function(){ loadDash(); };
    rpc('get_club_returns_auth',{ p_slug:SLUG }).then(function(rs){ retCache=Array.isArray(rs)?rs:[]; renderReturns(body); })
      .catch(function(err){ body.innerHTML='<p class="g-err">'+e(errText(err))+'</p>'; });
  }
  function renderReturns(body){
    if(!retCache.length){ body.innerHTML='<div class="g-ret"><div class="r-txt">Aucun retour pour le moment. Les retours des adhérents arriveront ici, de façon anonyme.</div></div>'; return; }
    var order={ transmis:0, pris_en_charge:1, resolu:2 };
    var list=retCache.slice().sort(function(a,b){ return (order[a.status]-order[b.status]) || (String(b.createdAt).localeCompare(String(a.createdAt))); });
    body.innerHTML='<p class="g-row-sub" style="margin:0 2px 14px;white-space:normal;padding:0">Les retours sont anonymes. Votre réponse est visible par l\u2019adhérent dans son app.</p>'
      +list.map(function(r){ return '<div class="g-ret" data-id="'+e(r.id)+'"><div class="r-top"><span>'+e(fmtD(r.createdAt))+(r.zone?' · '+e(r.zone):'')+'</span><span class="r-pill '+e(r.status)+'">'+e(STS[r.status]||r.status)+'</span></div>'
        +'<div class="r-cat">'+e(CATS[r.category]||'Retour')+'</div><div class="r-txt">'+e(r.description||'')+'</div>'
        +(r.reply?'<div class="r-rep">Votre réponse : '+e(r.reply)+'</div>':'')
        +(r.status!=='resolu'?'<textarea placeholder="Répondre à l\u2019adhérent (facultatif)">'+e(r.reply||'')+'</textarea><div class="r-btns">'
          +(r.status==='transmis'?'<button class="g-pbtn" type="button" data-s="pris_en_charge">Je m\u2019en occupe</button>':'')
          +'<button class="g-pbtn" type="button" data-s="resolu">Marquer résolu</button></div>':'')
        +'</div>'; }).join('');
    body.querySelectorAll('.g-ret [data-s]').forEach(function(b){ b.addEventListener('click', function(){
      var card=b.closest('.g-ret'), id=card.getAttribute('data-id'), ta=card.querySelector('textarea'), rep=(ta&&ta.value.trim())||null, s=b.getAttribute('data-s');
      b.disabled=true;
      rpc('set_return_status_auth',{ p_slug:SLUG, p_id:id, p_status:s, p_reply:rep }).then(function(){
        retCache.forEach(function(r){ if(r.id===id){ r.status=s; if(rep) r.reply=rep; } });
        toast(s==='resolu'?'Retour marqué résolu':'Retour pris en charge'); renderReturns(body);
      }).catch(function(err){ b.disabled=false; toast(errText(err)); });
    }); });
  }
  /* ====================================================================
     RAPPORT DU MOIS (PDF à partager)
     ==================================================================== */
  var MOISL=['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
  function monthData(y, m){
    var first=new Date(y,m,1), last=new Date(y,m+1,0), today=iso(new Date()), weeks=[], w=weekStart(first);
    while(w<=last){ weeks.push(new Date(w)); w=addDays(w,7); }
    return Promise.all(weeks.map(function(ws){ return srvRpc('get_public_hygiene',{ p_slug:SLUG, p_week_start:iso(ws) }).catch(function(){ return null; }); }))
      .then(function(res){
        var out={ planned:0, done:0, weeks:[], lastAt:null }, mm=iso(first).slice(0,7);
        res.forEach(function(data, i){
          var wk={ from:weeks[i], planned:0, done:0 };
          (data&&data.days||[]).forEach(function(d){
            if(String(d.iso).slice(0,7)!==mm || d.iso>today) return;
            (d.courses||[]).forEach(function(c){ if(c.cancelled) return; wk.planned++; if(c.validatedAt){ wk.done++; if(!out.lastAt||c.validatedAt>out.lastAt) out.lastAt=c.validatedAt; } });
          });
          if(wk.planned){ out.weeks.push(wk); out.planned+=wk.planned; out.done+=wk.done; }
        });
        return out;
      });
  }
  var REP={ y:new Date().getFullYear(), m:new Date().getMonth(), data:null };
  function openReport(){
    var body=openPanel('Rapport du mois','', '<button class="fsend" type="button" id="gRepPdf" disabled>Partager le rapport (PDF)</button>');
    renderReport(body);
  }
  function renderReport(body){
    var now=new Date(), isCur=(REP.y===now.getFullYear() && REP.m===now.getMonth());
    body.innerHTML='<div class="chips" style="display:flex;gap:8px;margin:0 0 14px">'
      +'<button class="chip-b'+(isCur?' on':'')+'" type="button" data-mo="0">Ce mois-ci</button>'
      +'<button class="chip-b'+(!isCur?' on':'')+'" type="button" data-mo="-1">Mois dernier</button></div>'
      +'<div id="gRepBox"><p class="g-row-sub" style="white-space:normal;padding:0">Calcul en cours…</p></div>';
    body.querySelectorAll('[data-mo]').forEach(function(b){ b.addEventListener('click', function(){
      var d=new Date(); d.setDate(1); d.setMonth(d.getMonth()+(+b.getAttribute('data-mo'))); REP.y=d.getFullYear(); REP.m=d.getMonth(); renderReport(body); }); });
    var pdf=$('gRepPdf'); if(pdf){ pdf.disabled=true; pdf.onclick=function(){ sharePdf(pdf); }; }
    monthData(REP.y, REP.m).then(function(d){
      REP.data=d; var box=$('gRepBox'); if(!box) return;
      var pct=d.planned?Math.round(100*d.done/d.planned):0;
      box.innerHTML='<div class="gd-card" style="background:#fff;border-radius:22px;padding:18px 20px">'
        +'<div style="font-family:Archivo,sans-serif;font-weight:800;font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#6B6B6B">'+e(MOISL[REP.m]+' '+REP.y)+'</div>'
        +'<div style="display:flex;gap:12px;margin-top:12px">'
        +'<div style="flex:1;background:#F2F0EC;border-radius:18px;padding:14px"><div style="font-family:Archivo,sans-serif;font-weight:900;font-size:34px;line-height:1">'+d.done+'</div><div style="font-size:13px;color:#6B6B6B;margin-top:6px">nettoyages validés</div></div>'
        +'<div style="flex:1;background:#F2F0EC;border-radius:18px;padding:14px"><div style="font-family:Archivo,sans-serif;font-weight:900;font-size:34px;line-height:1;color:'+(pct>=90?'#2F7D4F':'#0A0A0A')+'">'+pct+'<small style="font-size:18px">%</small></div><div style="font-size:13px;color:#6B6B6B;margin-top:6px">des '+d.planned+' cours</div></div>'
        +'</div>'
        +(d.weeks.length?'<div style="margin-top:14px">'+d.weeks.map(function(w){ return '<div style="display:flex;justify-content:space-between;padding:9px 0;border-top:1px solid #E8E6E1;font-size:14px"><span>Semaine du '+w.from.getDate()+' '+e(MOIS[w.from.getMonth()])+'</span><b>'+w.done+' / '+w.planned+'</b></div>'; }).join('')+'</div>':'<p style="margin:14px 0 0;font-size:14px;color:#6B6B6B">Aucun cours enregistré sur cette période.</p>')
        +'</div><p class="g-row-sub" style="white-space:normal;padding:0;margin:12px 2px 0">Le PDF reprend ces chiffres. Vous pouvez l\u2019afficher au club ou l\u2019envoyer à vos adhérents.</p>';
      if(pdf) pdf.disabled=!d.planned;
    });
  }
  function loadScript(src){ return new Promise(function(ok,ko){ if(window.jspdf) return ok(); var s=document.createElement('script'); s.src=src; s.onload=ok; s.onerror=ko; document.head.appendChild(s); }); }
  function imgData(src){ return new Promise(function(ok){ var i=new Image(); i.onload=function(){ var c=document.createElement('canvas'); c.width=i.naturalWidth; c.height=i.naturalHeight; c.getContext('2d').drawImage(i,0,0); ok({ data:c.toDataURL('image/png'), w:i.naturalWidth, h:i.naturalHeight }); }; i.onerror=function(){ ok(null); }; i.src=src; }); }
  function buildPdf(){
    var d=REP.data, club=(typeof CLUB_NAME!=='undefined'?CLUB_NAME:'Club'), mon=MOISL[REP.m]+' '+REP.y;
    return Promise.all([loadScript('vendor/jspdf.umd.min.js'), imgData('logo-matsafe.png')]).then(function(r){
      var logo=r[1], doc=new window.jspdf.jsPDF({ unit:'mm', format:'a4' }), W=210, y=22;
      if(logo){ var lw=70, lh=lw*logo.h/logo.w; doc.addImage(logo.data,'PNG',(W-lw)/2,y,lw,lh); y+=lh+16; }
      doc.setTextColor(10,10,10); doc.setFont('helvetica','bold'); doc.setFontSize(20);
      doc.text('Rapport des nettoyages', W/2, y, { align:'center' }); y+=9;
      doc.setFont('helvetica','normal'); doc.setFontSize(13); doc.setTextColor(107,107,107);
      doc.text(club+' - '+mon.charAt(0).toUpperCase()+mon.slice(1), W/2, y, { align:'center' }); y+=18;
      var pct=d.planned?Math.round(100*d.done/d.planned):0;
      [[String(d.done),'nettoyages validés'],[pct+' %','des '+d.planned+' cours du mois']].forEach(function(k,i){
        var x=25+i*85; doc.setFillColor(242,240,236); doc.roundedRect(x,y,75,34,5,5,'F');
        doc.setTextColor(10,10,10); doc.setFont('helvetica','bold'); doc.setFontSize(26); doc.text(k[0], x+8, y+16);
        doc.setFont('helvetica','normal'); doc.setFontSize(11); doc.setTextColor(107,107,107); doc.text(k[1], x+8, y+26);
      }); y+=48;
      doc.setTextColor(10,10,10); doc.setFont('helvetica','bold'); doc.setFontSize(12); doc.text('Détail par semaine', 25, y); y+=4;
      doc.setFont('helvetica','normal'); doc.setFontSize(11);
      d.weeks.forEach(function(w){ y+=9; doc.setDrawColor(232,230,225); doc.line(25,y-6,185,y-6);
        doc.text('Semaine du '+w.from.getDate()+' '+MOISL[w.from.getMonth()], 25, y); doc.text(w.done+' / '+w.planned, 185, y, { align:'right' }); });
      y+=16; doc.setFontSize(10); doc.setTextColor(107,107,107);
      var txt=doc.splitTextToSize('Chaque nettoyage est validé au club en scannant le QR code de la zone, avec l\'heure et la personne qui l\'a fait. Les chiffres couvrent les cours du mois jusqu\'à la date du rapport, hors cours annulés.', 160);
      doc.text(txt, 25, y);
      doc.setFontSize(9); doc.text('Généré le '+new Date().toLocaleDateString('fr-FR')+' - matsafe.fr', W/2, 285, { align:'center' });
      return doc;
    });
  }
  function sharePdf(btn){
    if(!REP.data) return; var old=btn.textContent; btn.disabled=true; btn.textContent='Préparation du PDF…';
    var name='MATSAFE-rapport-'+REP.y+'-'+pad(REP.m+1)+'.pdf';
    buildPdf().then(function(doc){
      var P=window.Capacitor&&window.Capacitor.Plugins||{}, FS=P.Filesystem, SH=P.Share;
      if(FS && SH){
        var b64=doc.output('datauristring').split(',')[1];
        return FS.writeFile({ path:name, data:b64, directory:'CACHE' }).then(function(w){ return SH.share({ title:'Rapport MATSAFE', files:[w.uri], dialogTitle:'Partager le rapport' }); });
      }
      doc.save(name);
    }).catch(function(){ toast('Impossible de créer le PDF. Réessayez.'); })
      .then(function(){ btn.disabled=false; btn.textContent=old; });
  }

  buildDash();
  ['msgBtn','hdrMsgBtn'].forEach(function(id){ var mb=$(id); if(mb) mb.addEventListener('click', function(){ gate(openReturns); }); });
  document.addEventListener('visibilitychange', function(){ if(!document.hidden) loadDash(); });

  window.MatSafeGestion={ openAccess:openAccess, openCourses:function(){ gate(openCourses); }, openClosure:function(){ gate(openClosure); }, openZones:function(){ gate(openZones); }, openTeam:function(){ gate(openTeam); }, openNotif:openNotif, refresh:refreshHub };
})();
