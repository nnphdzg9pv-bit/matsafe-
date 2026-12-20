/* MatSafe — « Mes salles » (espace adhérent).
 * Un adhérent peut suivre jusqu'à 3 salles (sa salle principale + une salle en déplacement, etc.).
 * La salle ACTIVE reste dans matsafe_club_slug / matsafe_club_name : tout le reste de l'app
 * (planning, hygiène, infos, retours, Club labellisé) la suit automatiquement.
 * Liste : localStorage « matsafe_my_clubs » = [{slug, name, city}] — la 1re est la salle principale.
 */
(function(){
  'use strict';
  var KEY='matsafe_my_clubs', MAX=3;
  function ls(k,v){ try{ if(v===undefined) return localStorage.getItem(k); if(v===null) localStorage.removeItem(k); else localStorage.setItem(k,v); }catch(_){ return null; } }
  function e(s){ return String(s==null?'':s).replace(/[&<>"]/g,function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]; }); }

  function list(){
    var a=[]; try{ a=JSON.parse(ls(KEY)||'[]')||[]; }catch(_){ a=[]; }
    a=a.filter(function(x){ return x && x.slug; });
    // Migration : un adhérent déjà installé a une seule salle choisie → elle devient sa salle principale.
    var cur=ls('matsafe_club_slug');
    if(!a.length && cur){ a=[{ slug:cur, name:ls('matsafe_club_name')||cur, city:'' }]; save(a); }
    return a;
  }
  function save(a){ ls(KEY, JSON.stringify(a.slice(0,MAX))); }
  function active(){ return ls('matsafe_club_slug'); }
  function setActive(c){ ls('matsafe_club_slug', c.slug); ls('matsafe_club_name', c.name); ls('matsafe_club_chosen','1'); }

  /* Ajout depuis la carte des clubs : la salle rejoint la liste (sans effacer l'ancienne) et devient active. */
  function add(c){
    var a=list(), item={ slug:c.slug, name:c.name, city:c.city||'' };
    var i=a.findIndex(function(x){ return x.slug===c.slug; });
    if(i>=0) a[i]=item;
    else { if(a.length>=MAX) a.splice(MAX-1,1); a.push(item); }   // liste pleine : on remplace la dernière salle secondaire, jamais la principale
    save(a); setActive(item);
  }
  function remove(slug){
    var a=list(); if(a.length<=1) return;
    a=a.filter(function(x){ return x.slug!==slug; }); save(a);
    if(active()===slug) setActive(a[0]);
  }
  function makePrimary(slug){
    var a=list(), i=a.findIndex(function(x){ return x.slug===slug; }); if(i<=0) return;
    var it=a.splice(i,1)[0]; a.unshift(it); save(a);
  }
  function switchTo(slug){
    var c=list().filter(function(x){ return x.slug===slug; })[0]; if(!c || c.slug===active()) return;
    setActive(c); location.reload();   // recharge : planning, hygiène, infos… de la nouvelle salle
  }

  window.MatSafeSalles={ list:list, add:add, remove:remove, makePrimary:makePrimary, switchTo:switchTo, active:active, MAX:MAX };

  /* ---------------- Interface (seulement dans l'app, pas sur la carte) ---------------- */
  if(!document.querySelector('.view[data-view="accueil"]')) return;

  var css=''
    +'.sl-sw{display:flex;gap:6px;background:var(--soft2,#F2F0EC);border-radius:999px;padding:4px;margin:4px 0 12px;overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none}'
    +'.sl-sw::-webkit-scrollbar{display:none}'
    +'.sl-sw button{flex:1 1 0;min-width:0;border:0;border-radius:999px;padding:9px 14px;font:inherit;font-weight:600;font-size:14px;background:transparent;color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:pointer}'
    +'.sl-sw button.on{background:var(--ink);color:#fff;font-weight:700}'
    +'.sl-bk{position:fixed;inset:0;z-index:180;background:rgba(22,23,24,.35);opacity:0;transition:opacity .25s;pointer-events:none}'
    +'.sl-bk.on{opacity:1;pointer-events:auto}'
    +'.sl-sh{position:fixed;left:0;right:0;bottom:0;z-index:181;background:var(--bg,#F2F0EC);border-radius:28px 28px 0 0;padding:12px 20px calc(var(--safe-b,0px) + 28px);transform:translateY(105%);transition:transform .3s cubic-bezier(.2,.8,.2,1);max-width:640px;margin:0 auto}'
    +'.sl-sh.on{transform:none}'
    +'.sl-grip{width:40px;height:5px;border-radius:5px;background:#D8D5CF;margin:0 auto 16px}'
    +'.sl-sh h2{margin:0 0 4px;font-size:24px;font-weight:800;letter-spacing:-.01em}'
    +'.sl-sh .sl-p{margin:0 0 14px;color:var(--muted);font-size:14.5px;line-height:1.45}'
    +'.sl-card{background:#fff;border-radius:20px;padding:2px 16px}'
    +'.sl-row{display:flex;align-items:center;gap:12px;padding:14px 0;border-top:1px solid var(--line,#E8E6E1)}'
    +'.sl-row:first-child{border-top:0}'
    +'.sl-radio{flex:none;width:22px;height:22px;border-radius:50%;border:2px solid #D8D5CF;background:#fff;cursor:pointer;padding:0}'
    +'.sl-radio.on{border:0;background:var(--ink);box-shadow:inset 0 0 0 6px var(--ink),inset 0 0 0 8px #fff}'
    +'.sl-tx{flex:1;min-width:0;cursor:pointer}'
    +'.sl-tx b{display:block;font-size:16px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}'
    +'.sl-tx span{display:block;font-size:13px;color:var(--muted);margin-top:1px}'
    +'.sl-act{flex:none;border:0;background:none;font:inherit;font-size:13px;font-weight:700;color:var(--ink2,#5C5F5B);padding:6px 0 6px 6px;cursor:pointer}'
    +'.sl-add{display:flex;align-items:center;gap:12px;padding:14px 0;border-top:1px solid var(--line,#E8E6E1);text-decoration:none;color:var(--ink);font-weight:700;font-size:16px}'
    +'.sl-add i{width:22px;text-align:center;font-style:normal;font-size:24px;font-weight:300;line-height:1}'
    +'.sl-full{font-size:13px;color:var(--muted);margin:12px 2px 0}';
  var st=document.createElement('style'); st.textContent=css; document.head.appendChild(st);

  /* 1) Carte planning : bascule entre les salles dès qu'il y en a au moins 2 */
  function paintSwitch(){
    var a=list(), cur=active();
    document.querySelectorAll('.plan-club').forEach(function(h){
      var card=h.parentNode, sw=card.querySelector('.sl-sw'), eb=card.querySelector('.ma-eb');
      if(a.length<2){ if(sw) sw.remove(); h.style.display=''; if(eb) eb.textContent='Planning'; return; }
      if(eb) eb.textContent='Planning · '+a.length+' salles';
      h.style.display='none';
      if(!sw){ sw=document.createElement('div'); sw.className='sl-sw'; sw.setAttribute('role','tablist'); h.parentNode.insertBefore(sw, h.nextSibling); }
      sw.innerHTML=a.map(function(c){ return '<button type="button" role="tab" aria-selected="'+(c.slug===cur)+'" class="'+(c.slug===cur?'on':'')+'" data-slug="'+e(c.slug)+'">'+e(c.name)+'</button>'; }).join('');
      sw.querySelectorAll('button').forEach(function(b){ b.addEventListener('click', function(){ switchTo(b.getAttribute('data-slug')); }); });
    });
  }

  /* 2) Feuille « Mes salles » */
  var bk=null, sh=null;
  function build(){
    if(sh) return;
    bk=document.createElement('div'); bk.className='sl-bk';
    sh=document.createElement('div'); sh.className='sl-sh'; sh.setAttribute('role','dialog'); sh.setAttribute('aria-label','Mes salles');
    document.body.appendChild(bk); document.body.appendChild(sh);
    bk.addEventListener('click', close);
  }
  function render(){
    var a=list(), cur=active();
    sh.innerHTML='<div class="sl-grip"></div><h2>Mes salles</h2><p class="sl-p">Choisissez la salle affichée dans l\'app. Vous pouvez en suivre jusqu\'à '+MAX+'.</p>'
      +'<div class="sl-card">'
      +a.map(function(c,i){
        var sub= i===0 ? (c.city?e(c.city)+' · ':'')+'Ma salle principale' : (c.city?e(c.city):'Salle secondaire');
        var act = i===0 ? '' : '<button class="sl-act" type="button" data-rm="'+e(c.slug)+'">Retirer</button>';
        return '<div class="sl-row"><button class="sl-radio'+(c.slug===cur?' on':'')+'" type="button" aria-label="Afficher '+e(c.name)+'" data-go="'+e(c.slug)+'"></button><div class="sl-tx" data-go="'+e(c.slug)+'"><b>'+e(c.name)+'</b><span>'+sub+'</span></div>'+act+'</div>';
      }).join('')
      +(a.length<MAX ? '<a class="sl-add" href="choisir-club.html?ajout=1"><i>+</i>Ajouter une salle</a>' : '')
      +'</div>'
      +(a.length>=MAX ? '<p class="sl-full">Vous suivez déjà '+MAX+' salles. Retirez-en une pour en ajouter une autre.</p>' : '');
    sh.querySelectorAll('[data-go]').forEach(function(x){ x.addEventListener('click', function(){ var s=x.getAttribute('data-go'); if(s===active()){ close(); return; } switchTo(s); }); });
    sh.querySelectorAll('[data-rm]').forEach(function(x){ x.addEventListener('click', function(){ var s=x.getAttribute('data-rm'), wasActive=(s===active()); remove(s); if(wasActive) location.reload(); else { render(); paintSwitch(); } }); });
    sh.querySelectorAll('[data-main]').forEach(function(x){ x.addEventListener('click', function(){ makePrimary(x.getAttribute('data-main')); render(); paintSwitch(); }); });
  }
  function open(){ build(); render(); requestAnimationFrame(function(){ bk.classList.add('on'); sh.classList.add('on'); }); }
  function close(){ if(!sh) return; bk.classList.remove('on'); sh.classList.remove('on'); }
  window.MatSafeSalles.open=open; window.MatSafeSalles.close=close;
  window.MatSafeSalles.isOpen=function(){ return !!(sh && sh.classList.contains('on')); };

  /* 3) « Changer de club » devient « Mes salles » (Réglages + onglet Club) */
  document.querySelectorAll('a.lrow[href="choisir-club.html"]').forEach(function(a){
    var t=a.querySelector('.lt'); if(t) t.textContent='Mes salles';
    a.addEventListener('click', function(ev){ ev.preventDefault(); try{ if(typeof closeSet==='function') closeSet(); }catch(_){ } open(); });
  });

  list(); paintSwitch();
})();
