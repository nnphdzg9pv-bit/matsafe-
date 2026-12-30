/* MATSAFE — « Mon parcours » (espace adhérent).
 * Les clubs où l'adhérent s'est entraîné, avec leurs dates et leur statut labellisé.
 * Lié au compte : il suit l'adhérent quand il change de club ou de téléphone.
 * window.MatSafeParcours.open(list) ouvre l'écran ; list = [{name, city, from, to, labelSince}]
 * (dates ISO « AAAA-MM-JJ », to = null pour le club actuel, labelSince = null si non labellisé).
 */
(function(){
  if(!document.querySelector('.home-hero')) return;   // espace adhérent uniquement
  var MOIS=['janv.','févr.','mars','avr.','mai','juin','juil.','août','sept.','oct.','nov.','déc.'];
  function esc(x){ return String(x==null?'':x).replace(/[&<>"]/g,function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]; }); }
  function md(iso){ var d=new Date(iso+'T12:00:00'); return MOIS[d.getMonth()]+' '+d.getFullYear(); }
  function months(a,b){ var x=new Date(a+'T12:00:00'), y=b?new Date(b+'T12:00:00'):new Date(); return Math.max(0,(y.getFullYear()-x.getFullYear())*12+y.getMonth()-x.getMonth()); }
  function dur(m){ var y=Math.floor(m/12), r=m%12; if(!y) return (r||1)+' mois'; return y+' an'+(y>1?'s':'')+(r?' '+r+' mois':''); }
  var SH='<svg viewBox="0 0 24 24"><path d="M12 3l7 3v5c0 4.5-3 7.6-7 9-4-1.4-7-4.5-7-9V6z"/><path d="M9 12l2 2 4-4"/></svg>';

  var css=document.createElement('style'); css.textContent=
   '#pcPanel{background:#F2F0EC;overflow:auto}'
  +'#pcPanel .pc-top{padding:calc(env(safe-area-inset-top) + 14px) 20px 0;display:flex;justify-content:space-between;align-items:center}'
  +'#pcPanel .pc-x{width:40px;height:40px;border-radius:50%;border:0;background:#fff;display:grid;place-items:center}'
  +'#pcPanel .pc-x svg{width:18px;height:18px;fill:none;stroke:#0A0A0A;stroke-width:2.2;stroke-linecap:round}'
  +'#pcPanel .pc-b{padding:14px 20px 44px}'
  +'#pcPanel h1{font-family:\'IBM Plex Sans\',sans-serif;font-weight:800;font-size:30px;line-height:1.1;letter-spacing:-.02em;margin:0}'
  +'#pcPanel .pc-lead{margin:8px 0 18px;color:#5C5F5B;font-size:15px;line-height:1.4}'
  +'#pcPanel .pc-sum{background:#fff;color:#161718;border-radius:20px;padding:16px 18px;display:flex;gap:18px;box-shadow:0 10px 26px -22px rgba(20,25,20,.35)}'
  +'#pcPanel .pc-sum div{flex:1}#pcPanel .pc-sum div+div{border-left:1px solid #EEECE8;padding-left:18px}'
  +'#pcPanel .pc-sum b{display:block;font:800 28px/1 \'IBM Plex Sans\',sans-serif;letter-spacing:-.02em}'
  +'#pcPanel .pc-sum span{display:block;margin-top:6px;font-size:13px;color:#5C5F5B;line-height:1.3}'
  +'#pcPanel .pc-list{position:relative;margin-top:22px;padding-left:22px}'
  +'#pcPanel .pc-list:before{content:"";position:absolute;left:6px;top:10px;bottom:24px;width:2px;background:#DCD9D3}'
  +'#pcPanel .pc-it{position:relative;background:#fff;border-radius:20px;padding:15px 18px 16px;margin-bottom:12px}'
  +'#pcPanel .pc-it:before{content:"";position:absolute;left:-21px;top:20px;width:12px;height:12px;border-radius:50%;background:#F2F0EC;border:2px solid #0A0A0A}'
  +'#pcPanel .pc-it.now:before{background:#0A0A0A}'
  +'#pcPanel .pc-when{font-size:12.5px;color:#6B6B6B;display:flex;justify-content:space-between;gap:8px}'
  +'#pcPanel .pc-now{font-weight:700;color:#0A0A0A}'
  +'#pcPanel .pc-name{font:700 19px/1.2 \'IBM Plex Sans\',sans-serif;margin-top:6px;letter-spacing:-.01em}'
  +'#pcPanel .pc-list.one{padding-left:0;margin-top:12px}#pcPanel .pc-list.one:before,#pcPanel .pc-list.one .pc-it:before{display:none}'
  +'#pcPanel .pc-city{font-size:13.5px;color:#6B6B6B;margin-top:2px}'
  +'#pcPanel .pc-lb{display:flex;align-items:center;gap:7px;margin-top:12px;padding-top:11px;border-top:1px solid #E8E6E1;font-size:13.5px;font-weight:600}'
  +'#pcPanel .pc-lb svg{width:18px;height:18px;fill:none;stroke:#C83E31;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex:none}'
  +'#pcPanel .pc-lb.no{color:#6B6B6B;font-weight:500}#pcPanel .pc-lb.no svg{stroke:#B5B2AC}'
  +'#pcPanel .pc-sh svg{width:19px;height:19px;fill:none;stroke:#0A0A0A;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}'
  +'#pcPanel .pc-note{text-align:center;margin:18px 8px 0;font-size:12px;color:#9A9D97;line-height:1.45}'
  +'#pcPanel .pc-empty{background:#fff;border-radius:22px;padding:22px 20px;font-size:15px;line-height:1.45;color:#3A3A3A}';
  document.head.appendChild(css);

  var P=document.createElement('div'); P.className='ffull'; P.id='pcPanel'; P.setAttribute('aria-hidden','true'); document.body.appendChild(P);
  function close(){ P.classList.remove('on'); P.setAttribute('aria-hidden','true'); }
  window.msParcoursClose=function(){ if(P.classList.contains('on')){ close(); return true; } return false; };

  var LAST=[];
  function open(list){
    var loading=list===null; LAST=list||[];
    list=(list||[]).slice().sort(function(a,b){ return (b.from||'').localeCompare(a.from||''); });
    var lbM=0, clubs=list.length;
    list.forEach(function(c){ if(c.labelSince){ var s=c.labelSince>c.from?c.labelSince:c.from; lbM+=months(s,c.to); } });
    var items=list.map(function(c){
      var now=!c.to;
      var lb=c.labelSince ? '<div class="pc-lb">'+SH+'Club labellisé MATSAFE'+(c.labelSince>c.from?' depuis '+md(c.labelSince):'')+'</div>'
                          : '<div class="pc-lb no">'+SH+'Pas encore labellisé</div>';
      return '<div class="pc-it'+(now?' now':'')+'"><div class="pc-when"><span>'+md(c.from)+' — '+(now?'aujourd\u2019hui':md(c.to))+'</span>'+(now?'<span class="pc-now">Club actuel</span>':'<span>'+dur(months(c.from,c.to))+'</span>')+'</div>'
        +'<div class="pc-name">'+esc(c.name)+'</div>'+(c.city?'<div class="pc-city">'+esc(c.city)+'</div>':'')+lb+'</div>';
    }).join('');
    P.innerHTML='<div class="pc-top"><button class="pc-x" type="button" aria-label="Retour"><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg></button>'
      +(clubs?'<button class="pc-x pc-sh" type="button" id="pcShare" aria-label="Partager mon parcours"><svg viewBox="0 0 24 24"><path d="M12 3v12M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/></svg></button>':'')+'</div>'
      +'<div class="pc-b"><h1>Mon parcours</h1><p class="pc-lead">Les clubs où vous vous êtes entraîné, et leur engagement pour votre hygiène.</p>'
      +(clubs ? '<div class="pc-sum"><div><b>'+clubs+'</b><span>club'+(clubs>1?'s':'')+'</span></div><div><b>'+(lbM?(lbM<24?lbM+' mois':Math.floor(lbM/12)+' ans'):(list.some(function(c){ return c.labelSince; })?'1er mois':'—'))+'</b><span>dans des clubs labellisés</span></div></div>'
               +'<div class="pc-list'+(clubs===1?' one':'')+'">'+items+'</div>'
              : '<div class="pc-empty">'+(loading?'Chargement de votre parcours…':'Votre parcours commence dès que vous choisissez votre club dans l\u2019app.')+'</div>')
      +'<p class="pc-note">Votre parcours est lié à votre compte. Il vous suit si vous changez de club ou de téléphone. Votre club ne le voit pas.</p></div>';
    P.classList.add('on'); P.setAttribute('aria-hidden','false');
    P.querySelector('.pc-x').onclick=close;
    var sb=P.querySelector('#pcShare'); if(sb) sb.onclick=function(){ shareImage(LAST.slice().sort(function(a,b){ return (b.from||'').localeCompare(a.from||''); })); };
  }
  /* ---------- Données : Supabase (compte de l'adhérent) ---------- */
  var URL_='https://enhyrejspgjywnqgmoth.supabase.co';
  var ANON='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVuaHlyZWpzcGdqeXducWdtb3RoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTAwNTgzNzgsImV4cCI6MjEwNTYzNDM3OH0.W0TDwJVB4hF7Xs0MmZGa0SRDq130lQUv4aCNGe_lAfo';
  var A=function(){ return window.MatSafeAccount; };
  function rpc(fn, body){
    return A().fresh().then(function(s){
      return fetch(URL_+'/rest/v1/rpc/'+fn,{ method:'POST', headers:{ apikey:ANON, Authorization:'Bearer '+s.at, 'Content-Type':'application/json' }, body:JSON.stringify(body||{}) })
        .then(function(r){ if(!r.ok) throw new Error('HTTP '+r.status); return r.text(); }).then(function(t){ return t?JSON.parse(t):null; });
    });
  }
  // Le club principal = la 1re salle de « Mes salles » (à défaut, la salle active).
  function principal(){ var l=window.MatSafeSalles&&MatSafeSalles.list(); if(l&&l.length) return l[0].slug; try{ return localStorage.getItem('matsafe_club_slug'); }catch(_){ return null; } }
  function sync(){
    if(!A()||!A().connected()) return; var slug=principal(); if(!slug) return;
    var k='matsafe_parcours_synced', v=slug; try{ v=(JSON.parse(localStorage.getItem('matsafe_adh_session_v1')||'{}').uid||'')+':'+slug; }catch(_){ } try{ if(localStorage.getItem(k)===v) return; }catch(_){ }
    rpc('parcours_set_club',{ p_slug:slug }).then(function(){ try{ localStorage.setItem(k,v); }catch(_){ } }).catch(function(){});
  }
  function load(){
    open(null);   // écran tout de suite, rempli dès que les données arrivent
    return rpc('parcours_get').then(function(rows){
      if(!P.classList.contains('on')) return;
      open((rows||[]).map(function(r){ return { name:r.name, city:r.city, from:r.started_at, to:r.ended_at, labelSince:r.label_since }; }));
    }).catch(function(){ if(P.classList.contains('on')){ var e=P.querySelector('.pc-empty'); if(e) e.textContent='Impossible de charger votre parcours. Vérifiez votre connexion puis réessayez.'; } });
  }

  /* ---------- Partage : une image du parcours ---------- */
  function shareImage(list){
    var W=1080,H=1350,c=document.createElement('canvas'); c.width=W; c.height=H; var g=c.getContext('2d');
    g.fillStyle='#F2F0EC'; g.fillRect(0,0,W,H);
    function draw(){
      var fn=(A()&&A().firstName())||'';
      g.fillStyle='#0A0A0A'; g.font='900 92px Archivo, sans-serif'; g.fillText('Mon parcours',80,300);
      g.fillStyle='#6B6B6B'; g.font='400 38px "IBM Plex Sans", sans-serif';
      g.fillText((fn?fn+' s\u2019entraîne':'Je m\u2019entraîne')+' dans des clubs',80,370); g.fillText('engagés pour l\u2019hygiène des combattants.',80,420);
      var y=520; list.slice(0,4).forEach(function(it){
        g.fillStyle='#FFFFFF'; rr(g,80,y,W-160,170,36); g.fill();
        g.fillStyle='#6B6B6B'; g.font='400 30px "IBM Plex Sans", sans-serif'; g.fillText(md(it.from)+' — '+(it.to?md(it.to):'aujourd\u2019hui'),124,y+56);
        g.fillStyle='#0A0A0A'; g.font='800 46px Archivo, sans-serif'; g.fillText(clip(g,it.name,W-260),124,y+112);
        g.font='600 30px "IBM Plex Sans", sans-serif'; g.fillStyle=it.labelSince?'#C83E31':'#9A978F'; g.fillText(it.labelSince?'Club labellisé MATSAFE':'Pas encore labellisé',124,y+152);
        y+=196; });
      g.fillStyle='#0A0A0A'; g.font='700 30px "IBM Plex Sans", sans-serif'; g.fillText('matsafe.fr',80,H-80);
      var data=c.toDataURL('image/png'), b64=data.split(',')[1], Pl=(window.Capacitor&&window.Capacitor.Plugins)||{};
      if(Pl.Filesystem&&Pl.Share) return Pl.Filesystem.writeFile({ path:'mon-parcours-matsafe.png', data:b64, directory:'CACHE' })
        .then(function(w){ return Pl.Share.share({ title:'Mon parcours MATSAFE', files:[w.uri], dialogTitle:'Partager mon parcours' }); }).catch(function(){});
      if(navigator.share){ return fetch(data).then(function(r){ return r.blob(); }).then(function(bl){ return navigator.share({ files:[new File([bl],'mon-parcours-matsafe.png',{type:'image/png'})], title:'Mon parcours MATSAFE' }); }).catch(function(){}); }
    }
    var logo=new Image(); logo.onload=function(){ var w=300,h=w*logo.height/logo.width; g.drawImage(logo,80,110,w,h); draw(); }; logo.onerror=draw; logo.src='logo-matsafe.png';
  }
  function rr(g,x,y,w,h,r){ g.beginPath(); g.moveTo(x+r,y); g.arcTo(x+w,y,x+w,y+h,r); g.arcTo(x+w,y+h,x,y+h,r); g.arcTo(x,y+h,x,y,r); g.arcTo(x,y,x+w,y,r); g.closePath(); }
  function clip(g,t,max){ if(g.measureText(t).width<=max) return t; while(t.length>1&&g.measureText(t+'…').width>max) t=t.slice(0,-1); return t+'…'; }

  /* ---------- Points d'entrée : accueil + Réglages ---------- */
  var css2=document.createElement('style'); css2.textContent=
   '#pcRow .ar-ic{width:34px;height:34px;border-radius:50%;background:#0A0A0A;display:grid;place-items:center;flex:none}'
  +'#pcRow .ar-ic svg{width:17px;height:17px;fill:none;stroke:#fff;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}'
  +'#pcRow .ar-t{flex:1;margin-left:12px;min-width:0;text-align:left}#pcRow .ar-t b{display:block;font-family:Archivo,sans-serif;font-size:16.5px;color:#0A0A0A}'
  +'#pcRow .ar-t span{font-size:13.5px;color:#6B6B6B}#pcRow .ar-ch{width:18px;height:18px;fill:none;stroke:#0A0A0A;stroke-width:2.2;stroke-linecap:round;flex:none}';
  document.head.appendChild(css2);
  var IC='<svg viewBox="0 0 24 24"><circle cx="6" cy="18" r="2.2"/><circle cx="18" cy="6" r="2.2"/><path d="M8 17h5a3 3 0 0 0 0-6h-2a3 3 0 0 1 0-6h5"/></svg>';
  var fine=document.querySelector('.home-fine');
  var row=document.createElement('a'); row.href='#'; row.id='pcRow'; row.className=fine?fine.className:'home-fine';
  row.innerHTML='<span class="ar-ic">'+IC+'</span><span class="ar-t"><b>Mon parcours</b><span>Votre historique de clubs</span></span><svg class="ar-ch" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>';
  if(fine) fine.parentNode.insertBefore(row, fine);
  row.addEventListener('click', function(e){ e.preventDefault(); load(); });
  var setList=document.querySelector('#setSheet .card.list');
  var sRow=document.createElement('button'); sRow.className='lrow'; sRow.type='button'; sRow.id='setPc';
  sRow.innerHTML='<span class="lic">'+IC+'</span><span class="lt">Mon parcours</span>';
  if(setList){ var acc=document.getElementById('setAcc'); setList.insertBefore(sRow, acc?acc.nextSibling:setList.firstChild); }
  sRow.addEventListener('click', function(){ var x=document.getElementById('setX'); if(x) x.click(); load(); });
  function paint(){ var c=!!(A()&&A().connected()); row.hidden=!c; row.style.display=c?'flex':'none'; sRow.hidden=!c; }
  document.addEventListener('matsafe:account', function(){ paint(); sync(); });
  document.addEventListener('visibilitychange', function(){ if(!document.hidden) sync(); });
  paint(); sync();

  window.MatSafeParcours={ open:open, load:load, sync:sync };
})();
