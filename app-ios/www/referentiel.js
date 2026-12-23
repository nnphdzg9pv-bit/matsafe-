/* MatSafe — Référentiel du label (espace gérant, onglet Club).
 * Ouvre le référentiel en plein écran (2 pages en image, nettes et zoomables par pincement)
 * avec un bouton « Partager » qui envoie le PDF (AirDrop, Mail, impression…). */
(function(){
  var btn=document.getElementById('refOpen'); if(!btn) return;
  var P=document.createElement('div'); P.className='ffull'; P.id='refPanel'; P.setAttribute('aria-hidden','true');
  P.innerHTML='<div class="ffull-top"><button class="ffull-x" type="button" id="refX" aria-label="Retour"><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg></button>'
    +'<h2 style="flex:1">Référentiel</h2>'
    +'<button class="ffull-x" type="button" id="refShare" aria-label="Partager le PDF"><svg viewBox="0 0 24 24"><path d="M12 3v12M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/></svg></button></div>'
    +'<div class="ffull-body" style="padding-bottom:calc(var(--safe-b) + 40px)">'
    +'<img src="assets/ref-1.jpg" alt="Référentiel MatSafe, exigences 1 à 8" style="display:block;width:100%;height:auto;border-radius:14px;margin:0 0 14px;box-shadow:0 10px 26px -20px rgba(20,25,20,.35)">'
    +'<img src="assets/ref-2.jpg" alt="Référentiel MatSafe, exigences 9 à 17" style="display:block;width:100%;height:auto;border-radius:14px;box-shadow:0 10px 26px -20px rgba(20,25,20,.35)">'
    +'</div>';
  document.body.appendChild(P);
  function open(){ P.classList.add('on'); P.setAttribute('aria-hidden','false'); }
  function close(){ P.classList.remove('on'); P.setAttribute('aria-hidden','true'); }
  window.msRefClose=function(){ if(P.classList.contains('on')){ close(); return true; } return false; };
  btn.addEventListener('click', open);
  P.querySelector('#refX').onclick=close;
  P.querySelector('#refShare').onclick=function(){
    var Pl=(window.Capacitor&&window.Capacitor.Plugins)||{};
    fetch('assets/referentiel-matsafe.pdf').then(function(r){ return r.blob(); }).then(function(b){
      if(Pl.Filesystem&&Pl.Share){
        return new Promise(function(ok){ var fr=new FileReader(); fr.onload=function(){ ok(String(fr.result).split(',')[1]); }; fr.readAsDataURL(b); })
          .then(function(b64){ return Pl.Filesystem.writeFile({ path:'Referentiel-MatSafe.pdf', data:b64, directory:'CACHE' }); })
          .then(function(w){ return Pl.Share.share({ title:'Référentiel MatSafe', files:[w.uri], dialogTitle:'Partager le référentiel' }); });
      }
      if(navigator.share && window.File){ var f=new File([b],'Referentiel-MatSafe.pdf',{type:'application/pdf'}); if(!navigator.canShare||navigator.canShare({files:[f]})) return navigator.share({ files:[f], title:'Référentiel MatSafe' }); }
      window.open('assets/referentiel-matsafe.pdf','_blank');
    }).catch(function(){});
  };
})();
