/* ===========================================================================
   Emploi du temps — composant PARTAGÉ (espace Coach/Gérant ET espace Adhérent).
   Planning d'aperçu = Salle de démo MatSafe (jamais les données du Cube en test).
   Lecture seule, données d'illustration — sert à certifier le nettoyage, pas à
   réserver. Expose aussi MOIS_A / NOW / esc, réutilisés par les autres onglets.
   =========================================================================== */
var MOIS=['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];
var MOIS_A=['janv.','févr.','mars','avr.','mai','juin','juil.','août','sept.','oct.','nov.','déc.'];
var JOURS=['Lundi','Mardi','Mercredi','Jeudi','Vendredi','Samedi','Dimanche'];
var J1=['L','M','M','J','V','S','D'];
var NOW=new Date();
var TODAY_I=(NOW.getDay()+6)%7;                       // 0 = Lundi
var WEEK_MON=new Date(NOW); WEEK_MON.setDate(NOW.getDate()-TODAY_I); WEEK_MON.setHours(0,0,0,0);
function dOf(i){ var d=new Date(WEEK_MON); d.setDate(WEEK_MON.getDate()+i); return d; }
var selDay=TODAY_I;
// Navigation de semaine : 0 = semaine en cours, jusqu'à +3. Les semaines suivantes sont chargées
// par la page (window.edtLoadWeek) dans SCHED_W[n] ; la semaine en cours reste dans SCHED.
var EDT_WEEK=0, EDT_WMAX=3, SCHED_W={};
function vOf(i){ var d=new Date(WEEK_MON); d.setDate(WEEK_MON.getDate()+7*EDT_WEEK+i); return d; }
function vSched(){ return EDT_WEEK ? (SCHED_W[EDT_WEEK]||null) : SCHED; }
function edtGoWeek(n){
  n=Math.max(0,Math.min(EDT_WMAX,n)); if(n===EDT_WEEK) return;
  EDT_WEEK=n; selDay= n===0 ? TODAY_I : 0;
  if(n && !SCHED_W[n] && typeof window.edtLoadWeek==='function') window.edtLoadWeek(n);
  renderWeek(); renderList.now=!!(n && SCHED_W[n]); renderList(); renderList.now=false;
  var td=document.getElementById('edtToday'); if(td) td.hidden=!(n>0 || window.scrollY>90);
}

var SCHED={
  'Lundi':[{t:'12:00',d:'Grappling · Tous niveaux'},{t:'18:00',d:'MMA · Fondamentaux'},{t:'19:30',d:'Boxe pieds-poings'}],
  'Mardi':[{t:'12:00',d:'No Gi · Tous niveaux'},{t:'18:30',d:'JJB · Fondamentaux'},{t:'20:00',d:'MMA Sparring'}],
  'Mercredi':[{t:'10:00',d:'Kids · 6–10 ans'},{t:'18:00',d:'MMA · Tous niveaux'},{t:'19:30',d:'Lutte · Confirmés'}],
  'Jeudi':[{t:'12:00',d:'Boxe anglaise'},{t:'17:30',d:'Accès libre / Drills',cleanedAt:'17:15'},{t:'19:00',d:'No Gi · Confirmés',cleanedAt:'18:50'},{t:'20:00',d:'Sparring · MMA'}],
  'Vendredi':[{t:'12:00',d:'JJB · Tous niveaux'},{t:'18:00',d:'Grappling · Fondamentaux'},{t:'19:30',d:'MMA · Tous niveaux'}],
  'Samedi':[{t:'10:00',d:'Kids · 6–12 ans'},{t:'11:00',d:'JJB · Tous niveaux'},{t:'12:00',d:'MMA Sparring'}],
  'Dimanche':[{t:'11:00',d:'No Gi · Tous niveaux'},{t:'12:00',d:'Open mat · Tous niveaux'}]
};
function intensityOf(n){ var s=n.toUpperCase(); if(/MMA|SPARRING|COMP[ÉE]TITION/.test(s)) return 3; if(/JJB|NO GI|LUTTE|BOXE|GRAPPLING/.test(s)) return 2; return 1; }
function levelOf(n){ if(/Fondamentaux/i.test(n)) return 'Fondamentaux'; if(/Confirmés/i.test(n)) return 'Confirmés'; if(/Féminin/i.test(n)) return 'Féminin'; if(/Kids/i.test(n)) return 'Enfants'; return 'Tous niveaux'; }
function dispName(n){ return n.split(' · ')[0]; }
function hearts(k){ var s=''; for(var i=0;i<k;i++) s+='❤️‍🔥'; return s; }
function esc(x){ return String(x).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];}); }

function renderWeek(){
  var wk=document.getElementById('edtWeek'); if(!wk) return; var html='';
  for(var i=0;i<7;i++){ var d=vOf(i);
    html+='<div class="wd'+(i===selDay?' sel':'')+((i===TODAY_I&&!EDT_WEEK)?' today':'')+'" data-i="'+i+'"><span class="wl">'+J1[i]+'</span><span class="wn">'+d.getDate()+'</span></div>';
  }
  wk.innerHTML=html;
  var nav=document.getElementById('edtWkNav');
  if(!nav){ var mrow=document.querySelector('.edt-month'); if(mrow){ nav=document.createElement('div'); nav.className='edt-wknav'; nav.id='edtWkNav';
      nav.innerHTML='<button type="button" class="wk-b" data-d="-1" aria-label="Semaine précédente"><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg></button><button type="button" class="wk-b" data-d="1" aria-label="Semaine suivante"><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></button>';
      mrow.appendChild(nav); nav.querySelectorAll('.wk-b').forEach(function(b){ b.addEventListener('click', function(){ edtGoWeek(EDT_WEEK+(+b.getAttribute('data-d'))); }); }); } }
  if(nav){ var bs=nav.querySelectorAll('.wk-b'); bs[0].disabled=EDT_WEEK<=0; bs[1].disabled=EDT_WEEK>=EDT_WMAX; }
  wk.querySelectorAll('.wd').forEach(function(el){ el.addEventListener('click', function(){ selDay=+el.getAttribute('data-i'); renderWeek(); renderList(); try{window.scrollTo({top:0,behavior:'smooth'});}catch(_){ } }); });
  var mo=document.getElementById('edtMonth'); if(mo){ var m=vOf(selDay); mo.childNodes[0].textContent=MOIS[m.getMonth()]+' '+m.getFullYear(); }
}
// Habillage adhérent : barres grises animées le temps du chargement, puis la liste apparaît.
var SKEL='<div class="sk-card">'+Array(5).join('<div class="sk-row"><div class="sk-a"><i class="sk l"></i><i class="sk m"></i></div><div class="sk-b"><i class="sk l"></i><i class="sk s"></i></div></div>')+'</div>';
var skT=null;
// Recherche de cours (loupe en haut à droite) : filtre toute la semaine par nom de cours ou salle.
var EDT_Q='';
function edtNorm(s){ return String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,''); }
function renderList(){
  var host=document.getElementById('edtList'); if(!host) return;
  if(EDT_Q){
    var q=edtNorm(EDT_Q), out='', n=0;
    for(var k=0;k<7;k++){
      var VS=vSched()||{}, dk=vOf(k), dayk=JOURS[k], hits=(VS[dayk]||[]).filter(function(c){ return edtNorm(c.d+' '+(c.m||'')).indexOf(q)>=0; });
      if(!hits.length) continue; n+=hits.length;
      out+='<div class="day-card"><div class="dh">'+dayk+' - '+MOIS_A[dk.getMonth()]+' '+dk.getDate()+'</div>';
      hits.forEach(function(c){ out+='<div class="crow"><div class="cl"><div class="ct">'+c.t+'</div><div class="cd">'+(c.dur||60)+' mins</div></div><div class="cr"><div class="cn">'+esc(dispName(c.d).toUpperCase())+'</div><div class="cs">'+esc(c.m||'Tatami')+' · '+(c.cancelled?'<b>Annulé</b>':levelOf(c.d))+'</div></div></div>'; });
      out+='</div>';
    }
    host.innerHTML = n ? out : '<div class="day-card"><div class="crow"><div class="cr"><div class="cs">Aucun cours trouvé pour « '+esc(EDT_Q)+' » '+(EDT_WEEK?'cette semaine-là':'cette semaine')+'.</div></div></div></div>';
    return;
  }
  if(document.body.classList.contains('ms-skin') && !renderList.now){
    host.innerHTML=SKEL; clearTimeout(skT);
    skT=setTimeout(function(){ renderList.now=true; renderList(); renderList.now=false; host.classList.add('sk-in'); setTimeout(function(){ host.classList.remove('sk-in'); },300); },480);
    return;
  }
  var VS=vSched();
  if(!VS){ host.innerHTML=SKEL; return; }   // semaine suivante en cours de chargement
  var html='';
  for(var i=selDay;i<7;i++){
    var d=vOf(i), day=JOURS[i], cs=VS[day]||[];
    html+='<div class="day-card"><div class="dh">'+day+' - '+MOIS_A[d.getMonth()]+' '+d.getDate()+'</div>';
    if(!cs.length){ html+='<div class="crow"><div class="cr"><div class="cs">Aucun cours ce jour.</div></div></div>'; }
    // Cours passés grisés ; fine ligne rouge « maintenant » dans la journée en cours.
    var isToday=!EDT_WEEK && i===TODAY_I, dayPast=!EDT_WEEK && i<TODAY_I, nowMin=new Date().getHours()*60+new Date().getMinutes(), lined=false;
    cs.forEach(function(c){
      var st=(+String(c.t).slice(0,2))*60+(+String(c.t).slice(3,5)), past=dayPast || (isToday && st+(c.dur||60)<=nowMin);
      if(isToday && !lined && st>nowMin){ lined=true; var hh=new Date(); html+='<div class="edt-now" aria-label="Maintenant"><i></i><span>'+String(hh.getHours()).padStart(2,'0')+':'+String(hh.getMinutes()).padStart(2,'0')+'</span></div>'; }
      html+='<div class="crow'+(past?' past':'')+'">'
        +'<div class="cl"><div class="ct">'+c.t+'</div><div class="cd">'+(c.dur||60)+' mins</div></div>'
        +'<div class="cr"><div class="cn">'+esc(dispName(c.d).toUpperCase())+'</div>'
        +'<div class="cs">'+esc(c.m||'Tatami')+' · '+(c.cancelled?'<b style="color:var(--accent)">Annulé</b>':levelOf(c.d))+'</div>'
        +(c.cleanedAt?'<div class="clean"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>Tatami nettoyé à '+c.cleanedAt+(c.cleanedBy?' par '+esc(c.cleanedBy):'')+'</div>':'')
        +'</div></div>';
    });
    html+='</div>';
  }
  host.innerHTML=html;
}
renderWeek(); renderList();

// Bascule Liste / Grille
document.querySelectorAll('.seg-b').forEach(function(b){ b.addEventListener('click', function(){
  document.querySelectorAll('.seg-b').forEach(function(x){ x.classList.remove('on'); });
  b.classList.add('on');
  document.getElementById('edtList').classList.toggle('grille', b.getAttribute('data-mode')==='grille');
}); });

// Bouton « Aujourd'hui » au défilement
var edtToday=document.getElementById('edtToday');
window.addEventListener('scroll', function(){
  var e=document.querySelector('.view[data-view="emploi"]');
  var on=e && e.classList.contains('on');
  if(edtToday) edtToday.hidden=!(on && (window.scrollY>90 || EDT_WEEK>0));
}, {passive:true});
if(edtToday) edtToday.addEventListener('click', function(){ if(EDT_WEEK){ edtGoWeek(0); edtToday.hidden=window.scrollY<=90; } selDay=TODAY_I; renderWeek(); renderList(); try{window.scrollTo({top:0,behavior:'smooth'});}catch(_){ } });

// Barre de recherche plein haut (même geste que Maison Sportive) : loupe → champ + croix.
(function(){
  var btn=document.getElementById('searchBtn'); if(!btn) return;
  var bar=document.createElement('div'); bar.className='edt-sbar'; bar.setAttribute('aria-hidden','true');
  bar.innerHTML='<label class="edt-sbox"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg><input id="edtQ" type="search" enterkeyhint="search" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="Rechercher des cours"></label><button class="rbtn edt-sx" type="button" aria-label="Fermer la recherche"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>';
  document.body.appendChild(bar);
  var inp=bar.querySelector('input');
  function open(){ bar.classList.add('on'); bar.setAttribute('aria-hidden','false'); document.body.classList.add('edt-searching'); setTimeout(function(){ try{ inp.focus(); }catch(_){ } }, 30); }
  function close(){ bar.classList.remove('on'); bar.setAttribute('aria-hidden','true'); document.body.classList.remove('edt-searching'); inp.value=''; inp.blur(); if(EDT_Q){ EDT_Q=''; renderList.now=true; renderList(); renderList.now=false; } }
  btn.addEventListener('click', open);
  bar.querySelector('.edt-sx').addEventListener('click', close);
  inp.addEventListener('input', function(){ EDT_Q=inp.value.trim(); renderList.now=true; renderList(); renderList.now=false; try{ window.scrollTo(0,0); }catch(_){ } });
  inp.addEventListener('keydown', function(ev){ if(ev.key==='Enter'){ inp.blur(); } });
  window.edtCloseSearch=close;
  // Changer d'onglet ferme la recherche.
  document.querySelectorAll('.tab').forEach(function(t){ t.addEventListener('click', function(){ if(bar.classList.contains('on')) close(); }); });
})();

// Texte « une seule ligne » : réduit la taille juste ce qu'il faut pour tenir sur la largeur de l'écran.
(function(){
  function fit(){ document.querySelectorAll('.one-line').forEach(function(el){
    el.style.fontSize=''; el.style.whiteSpace=''; var fs=parseFloat(getComputedStyle(el).fontSize)||15, n=0;
    while(el.scrollWidth>el.clientWidth+1 && fs>10.5 && n<40){ fs-=0.25; el.style.fontSize=fs+'px'; n++; }
    if(el.scrollWidth>el.clientWidth+1){ el.style.fontSize=''; el.style.whiteSpace='normal'; }   // très petit écran : retour à la ligne plutôt que texte coupé
  }); }
  fit(); window.addEventListener('resize', fit);
  if(document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
  setTimeout(fit, 400);
})();

window.edtSetWeek=function(n,sched){ SCHED_W[n]=sched; if(EDT_WEEK===n){ renderList.now=true; renderList(); renderList.now=false; } };
