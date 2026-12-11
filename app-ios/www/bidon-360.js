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

  // ---------- Étiquette (CanvasTexture) proche de la vraie ----------
  function makeLabelTexture(){
    var c=document.createElement('canvas'); c.width=920; c.height=940;
    var g=c.getContext('2d');
    var tex=new THREE.CanvasTexture(c); tex.anisotropy=8;
    if (THREE.sRGBEncoding) tex.encoding=THREE.sRGBEncoding;

    function draw(){
      g.clearRect(0,0,c.width,c.height);
      // Panneau crème
      roundRectPath(g,6,6,c.width-12,c.height-12,26);
      g.fillStyle='#F1EDE2'; g.fill();
      var pad=66;

      // Colonne claims (droite)
      g.textAlign='left';
      tracked(g,'Virucide.',     c.width-pad, 232, "800 42px 'Barlow',sans-serif", 0, '#1b1b1b','right');
      tracked(g,'Bactéricide.',  c.width-pad, 286, "800 42px 'Barlow',sans-serif", 0, '#1b1b1b','right');
      tracked(g,'Fongicide.',    c.width-pad, 340, "800 42px 'Barlow',sans-serif", 0, '#1b1b1b','right');

      // Wordmark MATSAFE
      tracked(g,'MATSAFE', pad-4, 322, "400 150px 'Anton',sans-serif", 2, '#C83F32','left');
      // Sous-titre produit (rouge)
      tracked(g,'NETTOYANT DÉSINFECTANT MULTI-SURFACES', pad, 372, "700 25px 'Barlow',sans-serif", 1, '#C83F32','left');
      tracked(g,'SPÉCIAL TATAMIS', pad, 404, "700 25px 'Barlow',sans-serif", 1, '#C83F32','left');

      // Blocs texte (mode d'emploi / précautions) — illisibles à l'échelle
      g.font="700 22px 'Barlow',sans-serif"; g.fillStyle='#1b1b1b'; g.textAlign='left';
      g.fillText("MODE D'EMPLOI", pad, 486);
      greek(g, pad, 500, 360, 5, 20, 'rgba(27,27,27,0.55)');
      g.fillStyle='#1b1b1b'; g.fillText("PRÉCAUTIONS", pad, 636);
      greek(g, pad, 650, 360, 5, 20, 'rgba(27,27,27,0.55)');
      greek(g, pad, 820, 300, 2, 18, 'rgba(27,27,27,0.40)');

      // 5 L (bas droite)
      tracked(g,'5 L', c.width-pad, 892, "400 150px 'Anton',sans-serif", 2, '#1b1b1b','right');

      tex.needsUpdate=true;
    }
    draw();
    if (document.fonts && document.fonts.load){
      Promise.all([ document.fonts.load("400 120px 'Anton'"), document.fonts.load("800 42px 'Barlow'"), document.fonts.load("700 25px 'Barlow'") ]).then(draw).catch(function(){});
    }
    return tex;
  }

  // ---------- Environnement studio (reflets, invisible) ----------
  function makeEnv(renderer){
    try{
      var pmrem=new THREE.PMREMGenerator(renderer);
      var es=new THREE.Scene(); es.background=new THREE.Color(0x0b0c0b);
      function soft(w,h,col,px,py,pz,rx,ry){ var m=new THREE.Mesh(new THREE.PlaneGeometry(w,h), new THREE.MeshBasicMaterial({color:col})); m.position.set(px,py,pz); if(rx)m.rotation.x=rx; if(ry)m.rotation.y=ry; es.add(m); }
      soft(9,5,0xffffff, 0,7,1.5, Math.PI/2,0);
      soft(5,9,0xeef0ec, -6.5,2,3.5, 0,Math.PI/2);
      soft(5,8,0xd6dad2, 6.5,2,2.5, 0,-Math.PI/2);
      soft(6,4,0x9aa09a, 0,-4,2, -Math.PI/2,0);
      var env=pmrem.fromScene(es,0.04).texture; pmrem.dispose(); return env;
    }catch(_){ return null; }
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
    var HW=0.60, DEPTH=0.44, BEV=0.10;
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
    var lab=new THREE.Mesh(new THREE.PlaneGeometry(0.98,1.04), labelMat);
    lab.position.set(0, -0.26, frontZ+0.006); can.add(lab);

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
    renderer.toneMapping=THREE.NoToneMapping;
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
    var bodyMat=new Phys({ color:COL_BLACK.clone(), roughness:0.46, metalness:0.0 });
    if('clearcoat' in bodyMat){ bodyMat.clearcoat=0.5; bodyMat.clearcoatRoughness=0.28; }
    var capMat =new THREE.MeshStandardMaterial({ color:C(0x161618), roughness:0.4, metalness:0.0 });
    var labelMat=new THREE.MeshStandardMaterial({ map:makeLabelTexture(), transparent:true, roughness:0.6, metalness:0.0 });
    if(env){ bodyMat.envMapIntensity=0.6; capMat.envMapIntensity=0.6; labelMat.envMapIntensity=0.2; }

    var can=buildCan(bodyMat, capMat, labelMat);
    scene.add(can);
    var mtr=can.userData.metrics;

    // Lumières (noir -> besoin de lisérés/rim)
    scene.add(new THREE.HemisphereLight(0xffffff,0x82867f,0.40));
    scene.add(new THREE.AmbientLight(0xffffff,0.12));
    var key=new THREE.DirectionalLight(0xffffff,1.05);
    key.position.set(2.6,4.2,3.4); key.castShadow=true;
    key.shadow.mapSize.set(1024,1024); key.shadow.camera.near=0.5; key.shadow.camera.far=14;
    key.shadow.camera.left=-3; key.shadow.camera.right=3; key.shadow.camera.top=3; key.shadow.camera.bottom=-3;
    key.shadow.bias=-0.0006; key.shadow.radius=6; scene.add(key);
    var rimL=new THREE.DirectionalLight(0xffffff,0.75); rimL.position.set(-3.2,2.2,-2.6); scene.add(rimL);
    var rimR=new THREE.DirectionalLight(0xffffff,0.55); rimR.position.set(3.4,1.6,-2.8); scene.add(rimR);
    var fill=new THREE.DirectionalLight(0xffffff,0.28); fill.position.set(-2.4,0.6,2.6); scene.add(fill);

    // Sol + ombre de contact
    var floor=new THREE.Mesh(new THREE.PlaneGeometry(16,16), new THREE.ShadowMaterial({ opacity:0.2 }));
    floor.rotation.x=-Math.PI/2; floor.position.y=mtr.botY-0.04; floor.receiveShadow=true; scene.add(floor);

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
