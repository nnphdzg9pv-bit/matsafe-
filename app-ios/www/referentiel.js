/* MatSafe — Référentiel du label (espace gérant, onglet Hygiène).
 * Version digitale fidèle au PDF : fond crème, logo MATSAFE rouge, « RÉFÉRENTIEL »,
 * exigences numérotées avec leur point de couleur, titres en capitales condensées.
 * Bouton « Partager » en haut à droite : envoie le PDF (AirDrop, Mail, impression…). */
(function(){
  var btn=document.getElementById('refOpen'); if(!btn) return;
  var REF=[["01", "r", "GARANTIR L'HYGIÈNE DES MAINS", "Points d'eau équipés de savon et d'un moyen de séchage, et gel hydroalcoolique disponible en permanence à plusieurs endroits du club. Les points de contact (poignées, interrupteurs, robinets) sont nettoyés fréquemment."], ["02", "r", "DÉSINFECTER LE TATAMI APRÈS CHAQUE SÉANCE", "La surface de combat est nettoyée puis désinfectée après chaque séance, et sans délai en cas de souillure."], ["03", "r", "TRAITER SANS DÉLAI TOUTE EXPOSITION AU SANG", "Arrêt du combat, isolement de la zone, retrait du sang, nettoyage puis désinfection : toujours les deux étapes, toujours dans cet ordre. Le pratiquant qui saigne arrête l'entraînement et ne reprend pas la séance."], ["04", "r", "UTILISER UN DÉSINFECTANT ADAPTÉ", "Un produit bactéricide, fongicide et virucide, utilisé à la bonne dilution et en respectant son temps de pause."], ["05", "r", "DÉDIER UN MATÉRIEL D'ENTRETIEN AU TATAMI", "Serpillière, raclette et seau réservés au tatami, identifiés et jamais utilisés ailleurs."], ["06", "r", "ÉCARTER TOUT PRATIQUANT À RISQUE INFECTIEUX", "En cas de plaie non cicatrisée, de lésion cutanée suspecte d'être de nature infectieuse, de fièvre ou de fatigue inhabituelle, le pratiquant ne s'entraîne pas et est orienté vers une consultation médicale. Reprise à la résolution des symptômes ou après avis médical. Le club ne pose aucun diagnostic."], ["07", "r", "FORMER LES COACHS À LA GESTION DU RISQUE INFECTIEUX", "Chaque coach sait réagir face au sang, à une lésion suspecte ou à une surface souillée."], ["08", "o", "ENTRETENIR LES DOUCHES ET SANITAIRES", "Nettoyage régulier, détartrage si nécessaire et séchage des zones humides."], ["09", "o", "MAINTENIR L'HYGIÈNE DES VESTIAIRES", "Sols, bancs et casiers nettoyés selon la fréquentation."], ["10", "o", "ASSAINIR LE MATÉRIEL DE PRÊT DU CLUB", "Gants et protections nettoyés et mis à sécher après chaque usage. Sacs de frappe nettoyés régulièrement."], ["11", "o", "PRÉSERVER L'INTÉGRITÉ DU TATAMI", "Toute zone déchirée ou fissurée est réparée, recouverte ou mise hors d'usage."], ["12", "o", "AÉRER LA SALLE DE COMBAT", "L'air est renouvelé pendant et après les séances, et le tatami sèche après le nettoyage : la chaleur et l'humidité favorisent la prolifération des bactéries et des champignons."], ["13", "o", "DÉSIGNER UN RÉFÉRENT HYGIÈNE", "Une personne identifiée du club est responsable de l'application du protocole d'hygiène, du suivi des nettoyages et de la réponse aux signalements."], ["14", "o", "VALIDER LES NETTOYAGES DU TATAMI", "Enregistrer les nettoyages du tatami dans MatSafe Club, pour que les pratiquants les voient."], ["15", "o", "AFFICHER LES RÈGLES D'HYGIÈNE DES PRATIQUANTS", "Douche à l'eau et au savon avant et après chaque séance, serviette individuelle, textiles lavés à 60\u00a0°C, tenue propre et sèche, ongles courts, cheveux attachés, claquettes hors du tatami, effets personnels non partagés, signalement des lésions."], ["16", "o", "RÉPONDRE AUX SIGNALEMENTS", "Chaque signalement d'un pratiquant reçoit une réponse et, si nécessaire, une correction."], ["17", "g", "MAINTENIR LA PROPRETÉ DE L'ACCUEIL ET DES ESPACES COMMUNS", "Entrée et circulations propres, rangées et dégagées, poubelles vidées selon l'usage."]];
  var COL={ r:'#D03828', o:'#E08818', g:'#2F7D4F' };
  function e(x){ return String(x).replace(/[&<>"]/g,function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]; }); }
  var css=document.createElement('style'); css.textContent=
     "@font-face{font-family:'Barlow Condensed';font-weight:400;font-display:swap;src:url(fonts/barlow-condensed-latin-400-normal.woff2) format('woff2')}"
    +"@font-face{font-family:'Barlow Condensed';font-weight:500;font-display:swap;src:url(fonts/barlow-condensed-latin-500-normal.woff2) format('woff2')}"
    +"@font-face{font-family:'Barlow Condensed';font-weight:700;font-display:swap;src:url(fonts/barlow-condensed-latin-700-normal.woff2) format('woff2')}"
    +'#refPanel{background:#F5F1E8}'
    +'#refPanel .ffull-top{background:#F5F1E8}'
    +'#refPanel .rf-doc{max-width:560px;margin:0 auto;padding:6px 6px 0;font-family:"Barlow Condensed","Arial Narrow",sans-serif;color:#111}'
    +'#refPanel .rf-head{text-align:center;margin:4px 0 26px}'
    +'#refPanel .rf-head img{display:block;width:150px;height:auto;margin:0 auto}'
    +'#refPanel .rf-head b{display:block;font-weight:700;font-size:26px;letter-spacing:.01em;margin-top:2px}'
    +'#refPanel .rf-it{display:flex;gap:12px;align-items:flex-start;margin:0 0 22px}'
    +'#refPanel .rf-n{flex:none;display:flex;align-items:center;gap:7px;font-weight:700;font-size:21px;line-height:1;min-width:46px}'
    +'#refPanel .rf-d{display:inline-block;width:10px;height:10px;border-radius:50%}'
    +'#refPanel .rf-it b{display:block;font-weight:700;font-size:18px;line-height:1.15;text-transform:uppercase;letter-spacing:.01em}'
    +'#refPanel .rf-it span{display:block;font-weight:400;font-size:16px;line-height:1.35;color:#222;margin-top:4px}'
    +'#refPanel .rf-foot{font-weight:700;font-size:16px;line-height:1.35;text-align:center;margin:30px 10px 0}';
  document.head.appendChild(css);
  var P=document.createElement('div'); P.className='ffull'; P.id='refPanel'; P.setAttribute('aria-hidden','true');
  P.innerHTML='<div class="ffull-top"><button class="ffull-x" type="button" id="refX" aria-label="Retour"><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg></button>'
    +'<span style="flex:1"></span>'
    +'<button class="ffull-x" type="button" id="refShare" aria-label="Partager le PDF"><svg viewBox="0 0 24 24"><path d="M12 3v12M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/></svg></button></div>'
    +'<div class="ffull-body" style="padding-bottom:calc(var(--safe-b) + 40px)"><div class="rf-doc">'
    +'<div class="rf-head"><img src="logo-matsafe.png" alt="MATSAFE"><b>RÉFÉRENTIEL</b></div>'
    +REF.map(function(r){ return '<div class="rf-it"><span class="rf-n"><em class="rf-d" style="background:'+COL[r[1]]+'"></em>'+e(r[0])+'</span><div><b>'+e(r[2])+'</b><span>'+e(r[3])+'</span></div></div>'; }).join('')
    +'<p class="rf-foot">Ce référentiel a été construit avec des experts en hygiène, un médecin dermatologue, infectiologue.</p></div></div>';
  document.body.appendChild(P);
  function open(){ P.classList.add('on'); P.setAttribute('aria-hidden','false'); P.querySelector('.ffull-body').scrollTop=0; }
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
