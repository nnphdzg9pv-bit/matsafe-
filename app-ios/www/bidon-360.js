/* ===========================================================================
   MatSafe — Bidon 5 L en 3D (three.js r128, hors-ligne via vendor/three.min.js)
   Une seule source : bidon-360.html (démo) + boutique.html.
   Rendu : corps noir mat, poignée intégrée (trou de préhension), bouchon
   classique, étiquette dessinée en code (Anton + Barlow) proche de la vraie.
   Animation : tour 360° continu (turntable) + légère lévitation, glisser pour
   piloter avec inertie, ombre de contact. Fond transparent (rien derrière).
   API : var v = MSBidon.mount(container, { finish:'black' }); v.setFinish('white'); v.dispose();
   =========================================================================== */
(function(){
  'use strict';

  var RED = 0xC83F32;

  if (typeof THREE === 'undefined') {
    window.MSBidon = { mount: function(){ return { setFinish:function(){}, dispose:function(){} }; } };
    return;
  }

  // ---------- Utilitaires canvas ----------
  function roundRectPath(g,x,y,w,h,r){ g.beginPath(); g.moveTo(x+r,y); g.arcTo(x+w,y,x+w,y+h,r); g.arcTo(x+w,y+h,x,y+h,r); g.arcTo(x,y+h,x,y,r); g.arcTo(x,y,x+w,y,r); g.closePath(); }
  function tracked(g,text,x,y,font,track,color,align){
    g.font=font; g.fillStyle=color; g.textBaseline='alphabetic';
    var chars=Array.prototype.slice.call(String(text)); var i, tot=0;
    for(i=0;i<chars.length;i++){ tot+=g.measureText(chars[i]).width+(i<chars.length-1?track:0); }
    var sx = align==='right' ? x-tot : (align==='center' ? x-tot/2 : x);
    for(i=0;i<chars.length;i++){ g.fillText(chars[i],sx,y); sx+=g.measureText(chars[i]).width+track; }
    return tot;
  }
  function greek(g, x, y, w, lines, lh, color){
    g.fillStyle=color;
    for(var i=0;i<lines;i++){ var ww = w*(0.72+0.28*Math.abs(Math.sin(i*1.7))); roundRectPath(g,x,y+i*lh,ww,Math.max(2,lh*0.34),1.5); g.fill(); }
  }

  // ---------- Étiquette (CanvasTexture) — fidèle à la vraie MATSAFE ----------
  function makeLabelTexture(){
    var c=document.createElement('canvas'); c.width=1040; c.height=940;
    var g=c.getContext('2d');
    var tex=new THREE.CanvasTexture(c); tex.anisotropy=8;
    if (THREE.sRGBEncoding) tex.encoding=THREE.sRGBEncoding;
    var RED='#CF463A', INK='#1a1a1a', GREY='#4a4a48';

    function lines(arr,x,y,lh,font,color){ g.font=font; g.fillStyle=color; g.textAlign='left'; g.textBaseline='alphabetic'; for(var i=0;i<arr.length;i++) g.fillText(arr[i],x,y+i*lh); }

    function draw(){
      g.clearRect(0,0,c.width,c.height);
      // Panneau crème
      roundRectPath(g,5,5,c.width-10,c.height-10,22);
      g.fillStyle='#F2EEE4'; g.fill();
      var pad=72, W=c.width;

      // Claims (haut droite)
      tracked(g,'Virucide.',    W-pad, 152, "800 38px 'IBM Plex Sans',sans-serif", 0, INK,'right');
      tracked(g,'Bactéricide.', W-pad, 198, "800 38px 'IBM Plex Sans',sans-serif", 0, INK,'right');
      tracked(g,'Fongicide.',   W-pad, 244, "800 38px 'IBM Plex Sans',sans-serif", 0, INK,'right');

      // Wordmark MATSAFE (gros, rouge, gras) — tient à gauche des claims
      tracked(g,'MATSAFE', pad-2, 312, "800 150px 'IBM Plex Sans',sans-serif", -3, RED,'left');
      // Sous-titre produit (rouge, petit)
      tracked(g,'NETTOYANT DÉSINFECTANT MULTI-SURFACES', pad, 366, "700 24px 'IBM Plex Sans',sans-serif", 1, RED,'left');
      tracked(g,'SPÉCIAL TATAMIS', pad, 398, "700 24px 'IBM Plex Sans',sans-serif", 1, RED,'left');

      // MODE D'EMPLOI
      g.font="800 23px 'IBM Plex Sans',sans-serif"; g.fillStyle=INK; g.textAlign='left'; g.textBaseline='alphabetic';
      g.fillText("MODE D'EMPLOI", pad, 476);
      lines([
        "1. Pulvériser sur la surface à traiter",
        "    (tatamis, zones de contact…).",
        "2. Laisser agir au moins 30 secondes.",
        "3. Essuyer avec un chiffon propre ou",
        "    une raclette si nécessaire."
      ], pad, 504, 27, "500 20px 'IBM Plex Sans',sans-serif", GREY);

      // PRÉCAUTIONS
      g.font="800 23px 'IBM Plex Sans',sans-serif"; g.fillStyle=INK; g.fillText("PRÉCAUTIONS", pad, 668);
      lines([
        "Tenir hors de portée des enfants. Éviter",
        "le contact avec les yeux. En cas de projection,",
        "rincer abondamment à l'eau. Produit biocide."
      ], pad, 696, 27, "500 20px 'IBM Plex Sans',sans-serif", GREY);

      // Mentions fines (illisibles à l'échelle)
      greek(g, pad, 826, 330, 2, 18, 'rgba(26,26,26,0.38)');

      // 5 L (bas droite)
      tracked(g,'5 L', W-pad, 876, "800 150px 'IBM Plex Sans',sans-serif", 0, INK,'right');

      tex.needsUpdate=true;
    }
    draw();
    if (document.fonts && document.fonts.load){
      Promise.all([ document.fonts.load("800 180px 'IBM Plex Sans'"), document.fonts.load("700 24px 'IBM Plex Sans'"), document.fonts.load("500 20px 'IBM Plex Sans'") ]).then(draw).catch(function(){});
    }
    return tex;
  }

  // ---------- Environnement studio (reflets réalistes, invisible à l'écran) ----------
  function makeEnv(renderer){
    try{
      var pmrem=new THREE.PMREMGenerator(renderer);
      var es=new THREE.Scene();
      // Dégradé vertical (plafond clair -> sol sombre) : donne des reflets gradués sur le plastique
      var gc=document.createElement('canvas'); gc.width=8; gc.height=256; var gg=gc.getContext('2d');
      var grd=gg.createLinearGradient(0,0,0,256);
      grd.addColorStop(0,'#45484b'); grd.addColorStop(0.46,'#191a1c'); grd.addColorStop(1,'#050506');
      gg.fillStyle=grd; gg.fillRect(0,0,8,256);
      var bg=new THREE.CanvasTexture(gc); bg.mapping=THREE.EquirectangularReflectionMapping;
      es.background=bg;
      function soft(w,h,col,px,py,pz,rx,ry){ var m=new THREE.Mesh(new THREE.PlaneGeometry(w,h), new THREE.MeshBasicMaterial({color:col})); m.position.set(px,py,pz); if(rx)m.rotation.x=rx; if(ry)m.rotation.y=ry; es.add(m); }
      soft(12,6,0xffffff, 0,8,2.5, Math.PI/2,0);     // grande softbox au plafond
      soft(6,11,0xf4f6f3, -8,2.5,4, 0,Math.PI/2);     // softbox gauche (clé)
      soft(5,9,0xd2d7d0, 7.5,2,2.5, 0,-Math.PI/2);    // softbox droite (douce)
      soft(3.4,3.4,0xffffff, -2.2,3.2,6.5, 0,0);      // accent frontal (petit highlight)
      var env=pmrem.fromScene(es,0.025).texture; pmrem.dispose(); return env;
    }catch(_){ return null; }
  }

  // Carte de rugosité procédurale : micro-imperfections pour casser l'aspect « CG »
  function makeRoughMap(){
    var n=256, cv=document.createElement('canvas'); cv.width=cv.height=n; var g=cv.getContext('2d');
    var id=g.createImageData(n,n), d=id.data;
    for(var i=0;i<n*n;i++){ var v=120+(Math.random()*2-1)*16; d[i*4]=d[i*4+1]=d[i*4+2]=v; d[i*4+3]=255; }
    g.putImageData(id,0,0);
    var t=new THREE.CanvasTexture(cv); t.wrapS=t.wrapT=THREE.RepeatWrapping; t.repeat.set(4,4); return t;
  }

  // Ombre douce (AO) radiale sous le produit
  function makeAOTexture(){
    var n=256, cv=document.createElement('canvas'); cv.width=cv.height=n; var g=cv.getContext('2d');
    var grd=g.createRadialGradient(n/2,n/2,2, n/2,n/2,n/2);
    grd.addColorStop(0,'rgba(8,9,10,0.55)'); grd.addColorStop(0.55,'rgba(8,9,10,0.25)'); grd.addColorStop(1,'rgba(8,9,10,0)');
    g.fillStyle=grd; g.fillRect(0,0,n,n);
    return new THREE.CanvasTexture(cv);
  }

  // ---------- Formes ----------
  function roundedRect(path,x,y,w,h,r){
    path.moveTo(x+r,y);
    path.lineTo(x+w-r,y); path.quadraticCurveTo(x+w,y,x+w,y+r);
    path.lineTo(x+w,y+h-r); path.quadraticCurveTo(x+w,y+h,x+w-r,y+h);
    path.lineTo(x+r,y+h); path.quadraticCurveTo(x,y+h,x,y+h-r);
    path.lineTo(x,y+r); path.quadraticCurveTo(x,y,x+r,y);
  }

  function buildCan(bodyMat, capMat, labelMat){
    var can=new THREE.Group();

    // Corps : jerrycan 5 L — plus haut que large, épaule à gauche (col/bouchon),
    // poignée intégrée en haut-droite (bosse + trou de préhension). D'après la réf.
    var HW=0.60, DEPTH=0.54, BEV=0.11;
    var s=new THREE.Shape();
    s.moveTo(-HW+0.17, -0.98);
    s.lineTo(HW-0.17, -0.98);
    s.quadraticCurveTo(HW, -0.98, HW, -0.80);          // coin bas-droite
    s.lineTo(HW, 0.74);                                 // côté droit
    s.quadraticCurveTo(HW, 0.88, HW-0.07, 0.90);        // épaule droite -> bosse poignée
    s.quadraticCurveTo(0.40, 1.00, 0.24, 0.99);         // sommet de la poignée
    s.quadraticCurveTo(0.12, 0.98, 0.05, 0.86);         // redescente vers l'épaule
    s.quadraticCurveTo(-0.12, 0.79, -0.32, 0.79);       // épaule (plat) vers la gauche
    s.quadraticCurveTo(-0.52, 0.79, -HW, 0.73);         // coin haut-gauche
    s.lineTo(-HW, -0.80);                                // côté gauche
    s.quadraticCurveTo(-HW, -0.98, -HW+0.17, -0.98);    // coin bas-gauche
    // Trou de préhension sous la bosse (poignée)
    var hole=new THREE.Path(); roundedRect(hole, 0.14, 0.50, 0.40, 0.25, 0.10);
    s.holes.push(hole);

    var geo=new THREE.ExtrudeGeometry(s,{ depth:DEPTH, bevelEnabled:true, bevelThickness:BEV, bevelSize:BEV, bevelSegments:4, steps:1, curveSegments:30 });
    geo.center();
    var body=new THREE.Mesh(geo, bodyMat); body.castShadow=true; can.add(body);

    var box=new THREE.Box3().setFromObject(body);
    var topY=box.max.y, frontZ=box.max.z, botY=box.min.y;

    // Étiquette (face avant, partie basse-centrale)
    var lab=new THREE.Mesh(new THREE.PlaneGeometry(1.06,0.958), labelMat);
    lab.position.set(0, -0.24, frontZ+0.006); can.add(lab);

    // Bouchon classique (haut-gauche) : col + bouchon cranté + disque, posé sur l'épaule
    var cx=-0.33, cz=frontZ-0.16, shY=0.79;
    var neck=new THREE.Mesh(new THREE.CylinderGeometry(0.125,0.14,0.12,28), capMat);
    neck.position.set(cx, shY+0.05, cz); neck.castShadow=true; can.add(neck);
    var cap=new THREE.Mesh(new THREE.CylinderGeometry(0.155,0.158,0.20,32), capMat);
    cap.position.set(cx, shY+0.19, cz); cap.castShadow=true; can.add(cap);
    var disc=new THREE.Mesh(new THREE.CylinderGeometry(0.142,0.142,0.02,32), capMat);
    disc.position.set(cx, shY+0.295, cz); can.add(disc);

    can.userData.metrics={ topY:topY, botY:botY, frontZ:frontZ };
    return can;
  }

  // ---------- Montage ----------
  function mount(container, opts){
    opts=opts||{};
    if(!container){ return { setFinish:function(){}, dispose:function(){} }; }

    var reduce=false;
    try{ reduce=window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; }catch(_){}

    var renderer=new THREE.WebGLRenderer({ antialias:true, alpha:true, powerPreference:'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
    if (THREE.sRGBEncoding) renderer.outputEncoding=THREE.sRGBEncoding;
    // Tone-mapping filmique : rendu plus photographique (reflets roulés, noir dense)
    renderer.toneMapping=THREE.ACESFilmicToneMapping; renderer.toneMappingExposure=1.0;
    renderer.shadowMap.enabled=true; renderer.shadowMap.type=THREE.PCFSoftShadowMap;
    renderer.domElement.style.cssText='display:block;width:100%;height:100%;position:relative;z-index:1';
    container.appendChild(renderer.domElement);
    var fb=container.querySelector('.fallimg'); if(fb) fb.style.display='none';

    var scene=new THREE.Scene();  // fond transparent
    var env=makeEnv(renderer); if(env) scene.environment=env;

    var camera=new THREE.PerspectiveCamera(30,1,0.1,100);
    camera.position.set(0,0.12,5.6); camera.lookAt(0,0,0);

    function C(hex){ var c=new THREE.Color(hex); if(c.convertSRGBToLinear) c.convertSRGBToLinear(); return c; }
    var COL_BLACK=C(0x121213), COL_WHITE=C(0xEDEDEA);

    var Phys = THREE.MeshPhysicalMaterial || THREE.MeshStandardMaterial;
    var roughTex = makeRoughMap();
    // Corps : plastique noir dense, base rugueuse (soft-touch) + vernis glossy (clearcoat)
    var bodyMat=new Phys({ color:COL_BLACK.clone(), roughness:0.92, metalness:0.0, roughnessMap:roughTex });
    if('clearcoat' in bodyMat){ bodyMat.clearcoat=0.5; bodyMat.clearcoatRoughness=0.34; }
    // Bouchon : plastique un peu plus mat
    var capMat =new Phys({ color:C(0x141416), roughness:0.6, metalness:0.0 });
    if('clearcoat' in capMat){ capMat.clearcoat=0.45; capMat.clearcoatRoughness=0.38; }
    var labelMat=new THREE.MeshStandardMaterial({ map:makeLabelTexture(), transparent:true, roughness:0.66, metalness:0.0 });
    if(env){ bodyMat.envMapIntensity=0.62; capMat.envMapIntensity=0.55; labelMat.envMapIntensity=0.18; }

    var can=buildCan(bodyMat, capMat, labelMat);
    scene.add(can);
    var mtr=can.userData.metrics;

    // Lumières : l'environnement fait le gros du modelé ; ici lisérés/rim + clé douce
    scene.add(new THREE.HemisphereLight(0xffffff,0x7e827b,0.28));
    scene.add(new THREE.AmbientLight(0xffffff,0.06));
    var key=new THREE.DirectionalLight(0xffffff,0.85);
    key.position.set(2.6,4.2,3.4); key.castShadow=true;
    key.shadow.mapSize.set(2048,2048); key.shadow.camera.near=0.5; key.shadow.camera.far=14;
    key.shadow.camera.left=-3; key.shadow.camera.right=3; key.shadow.camera.top=3; key.shadow.camera.bottom=-3;
    key.shadow.bias=-0.0005; key.shadow.radius=8; scene.add(key);
    var rimL=new THREE.DirectionalLight(0xffffff,0.55); rimL.position.set(-3.4,2.4,-2.6); scene.add(rimL);
    var rimR=new THREE.DirectionalLight(0xffffff,0.4); rimR.position.set(3.6,1.6,-2.8); scene.add(rimR);
    var fill=new THREE.DirectionalLight(0xffffff,0.2); fill.position.set(-2.4,0.6,2.6); scene.add(fill);

    // Sol + ombre de contact (ombre portée réelle + halo AO sous le produit)
    var floorY=mtr.botY-0.04;
    var floor=new THREE.Mesh(new THREE.PlaneGeometry(16,16), new THREE.ShadowMaterial({ opacity:0.26 }));
    floor.rotation.x=-Math.PI/2; floor.position.y=floorY; floor.receiveShadow=true; scene.add(floor);
    var aoMat=new THREE.MeshBasicMaterial({ map:makeAOTexture(), transparent:true, depthWrite:false });
    var ao=new THREE.Mesh(new THREE.PlaneGeometry(2.4,1.7), aoMat);
    ao.rotation.x=-Math.PI/2; ao.position.set(0, floorY+0.002, 0.15); scene.add(ao);

    // ---------- Interaction : glisser + inertie + turntable ----------
    var rotY=-0.35, velY=0, dragging=false, lastX=0, lastY=0, lastT=0, userTiltX=0;
    var autoSpeed=0.0052, baseTiltX=0.04, el=container;
    function now(){ return (window.performance&&performance.now)?performance.now():Date.now(); }
    function onDown(e){ dragging=true; velY=0; lastX=e.clientX; lastY=e.clientY; lastT=now(); el.classList.add('drag'); try{ el.setPointerCapture(e.pointerId); }catch(_){} }
    function onMove(e){ if(!dragging) return; var t=now(), dt=t-lastT, dx=e.clientX-lastX, dy=e.clientY-lastY;
      rotY+=dx*0.0108; if(dt>0) velY=(dx*0.0108)/dt*16;
      userTiltX=Math.max(-0.2,Math.min(0.2,userTiltX-dy*0.004));
      lastX=e.clientX; lastY=e.clientY; lastT=t; if(e.cancelable) e.preventDefault(); }
    function onUp(e){ if(!dragging) return; dragging=false; el.classList.remove('drag'); try{ el.releasePointerCapture(e.pointerId); }catch(_){} }
    el.addEventListener('pointerdown',onDown); el.addEventListener('pointermove',onMove);
    el.addEventListener('pointerup',onUp); el.addEventListener('pointercancel',onUp);
    el.addEventListener('pointerleave',function(e){ if(dragging) onUp(e); });

    function resize(){ var w=container.clientWidth||320, h=container.clientHeight||300; renderer.setSize(w,h,false); camera.aspect=w/h; camera.updateProjectionMatrix(); }
    var ro=null; if(window.ResizeObserver){ ro=new ResizeObserver(resize); ro.observe(container); } else window.addEventListener('resize',resize);
    resize();

    var raf=0, alive=true;
    function loop(t){
      if(!alive) return;
      var active=dragging||Math.abs(velY)>0.0006;
      if(!dragging){ rotY+=velY; velY*=0.95; if(Math.abs(velY)<0.0002) velY=0; if(!active && !reduce) userTiltX+=(0-userTiltX)*0.05; }
      if(!active && !reduce) rotY+=autoSpeed;   // tour continu
      can.rotation.y=rotY;
      can.rotation.x=baseTiltX+userTiltX+(reduce?0:Math.sin(t*0.0006)*0.02);
      can.position.y=reduce?0:Math.sin(t*0.0008)*0.04;   // lévitation
      renderer.render(scene,camera);
      raf=requestAnimationFrame(loop);
    }
    raf=requestAnimationFrame(loop);

    var ctrl={
      setFinish:function(name){ var white=/white|blanc/i.test(String(name||'')); bodyMat.color.copy(white?COL_WHITE:COL_BLACK); bodyMat.roughness=white?0.44:0.52; },
      dispose:function(){ alive=false; if(raf) cancelAnimationFrame(raf);
        el.removeEventListener('pointerdown',onDown); el.removeEventListener('pointermove',onMove);
        el.removeEventListener('pointerup',onUp); el.removeEventListener('pointercancel',onUp);
        if(ro) ro.disconnect(); else window.removeEventListener('resize',resize);
        try{ renderer.dispose(); }catch(_){}
        if(renderer.domElement&&renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement); }
    };
    if(opts.finish) ctrl.setFinish(opts.finish);
    return ctrl;
  }

  window.MSBidon={ mount:mount };
})();
