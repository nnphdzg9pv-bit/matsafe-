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
  for(var i=0;i<7;i++){ var d=dOf(i);
    html+='<div class="wd'+(i===selDay?' sel':'')+(i===TODAY_I?' today':'')+'" data-i="'+i+'"><span class="wl">'+J1[i]+'</span><span class="wn">'+d.getDate()+'</span></div>';
  }
  wk.innerHTML=html;
  wk.querySelectorAll('.wd').forEach(function(el){ el.addEventListener('click', function(){ selDay=+el.getAttribute('data-i'); renderWeek(); renderList(); try{window.scrollTo({top:0,behavior:'smooth'});}catch(_){ } }); });
  var mo=document.getElementById('edtMonth'); if(mo){ var m=dOf(selDay); mo.childNodes[0].textContent=MOIS[m.getMonth()]+' '+m.getFullYear(); }
}
// Habillage adhérent : barres grises animées le temps du chargement, puis la liste apparaît.
var SKEL='<div class="sk-card">'+Array(5).join('<div class="sk-row"><div class="sk-a"><i class="sk l"></i><i class="sk m"></i></div><div class="sk-b"><i class="sk l"></i><i class="sk s"></i></div></div>')+'</div>';
var skT=null;
function renderList(){
  var host=document.getElementById('edtList'); if(!host) return;
  if(document.body.classList.contains('ms-skin') && !renderList.now){
    host.innerHTML=SKEL; clearTimeout(skT);
    skT=setTimeout(function(){ renderList.now=true; renderList(); renderList.now=false; host.classList.add('sk-in'); setTimeout(function(){ host.classList.remove('sk-in'); },300); },480);
    return;
  }
  var html='';
  for(var i=selDay;i<7;i++){
    var d=dOf(i), day=JOURS[i], cs=SCHED[day]||[];
    html+='<div class="day-card"><div class="dh">'+day+' - '+MOIS_A[d.getMonth()]+' '+d.getDate()+'</div>';
    if(!cs.length){ html+='<div class="crow"><div class="cr"><div class="cs">Aucun cours ce jour.</div></div></div>'; }
    cs.forEach(function(c){
      html+='<div class="crow">'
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
  if(edtToday) edtToday.hidden=!(on && window.scrollY>90);
}, {passive:true});
if(edtToday) edtToday.addEventListener('click', function(){ selDay=TODAY_I; renderWeek(); renderList(); try{window.scrollTo({top:0,behavior:'smooth'});}catch(_){ } });
