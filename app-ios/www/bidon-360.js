/* ===========================================================================
   MatSafe — Bidon 5 L en 3D (three.js r128, hors-ligne via vendor/three.min.js)
   Une seule source : utilisé par bidon-360.html (démo) et boutique.html.
   Rendu : fond studio, inclinaison, ombre de contact, balancement au repos,
   rotation 360° au doigt avec inertie. Étiquette dessinée en code (Anton + Barlow).
   Finitions : 'white' (défaut) / 'black'. Pas de mention « certifié », pas de fournisseur.
   API : var view = MSBidon.mount(container, { finish:'white' }); view.setFinish('black'); view.dispose();
   =========================================================================== */
(function(){
  'use strict';

  var ACCENT = 0xC83F32;   // rouge MatSafe
  var INK    = '#161718';
  var INK2   = '#5C5F5B';
  var MUTE   = '#9A9D97';
  var LINE   = '#ECECE8';

  // ---- API de secours si three.js n'a pas pu se charger -------------------
  if (typeof THREE === 'undefined') {
    window.MSBidon = { mount: function(){ return { setFinish:function(){}, dispose:function(){} }; } };
    return;
  }

  // ---- Utilitaires canvas -------------------------------------------------
  function roundRect(g, x, y, w, h, r){
    g.beginPath();
    g.moveTo(x+r, y);
    g.arcTo(x+w, y,   x+w, y+h, r);
    g.arcTo(x+w, y+h, x,   y+h, r);
    g.arcTo(x,   y+h, x,   y,   r);
    g.arcTo(x,   y,   x+w, y,   r);
    g.closePath();
  }
  // Texte centré avec interlettrage (letter-spacing) dessiné à la main.
  function tracked(g, text, cx, y, font, track, color){
    g.font = font; g.fillStyle = color; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    var chars = Array.prototype.slice.call(String(text));
    var tot = 0, i;
    for (i=0;i<chars.length;i++){ tot += g.measureText(chars[i]).width + (i<chars.length-1?track:0); }
    var x = cx - tot/2;
    for (i=0;i<chars.length;i++){ g.fillText(chars[i], x, y); x += g.measureText(chars[i]).width + track; }
  }

  // ---- Étiquette (CanvasTexture) ------------------------------------------
  function makeLabelTexture(){
    var c = document.createElement('canvas'); c.width = 768; c.height = 1024;
    var g = c.getContext('2d');
    var tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 8;
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;

    function draw(){
      g.clearRect(0,0,c.width,c.height);
      var m = 54, pw = c.width-2*m, ph = c.height-2*m, x = m, y = m, r = 56, cx = c.width/2;
      // Panneau blanc (coins transparents -> on voit la couleur du bidon)
      g.save();
      g.shadowColor = 'rgba(20,25,20,.16)'; g.shadowBlur = 34; g.shadowOffsetY = 12;
      roundRect(g, x, y, pw, ph, r); g.fillStyle = '#FFFFFF'; g.fill();
      g.restore();
      roundRect(g, x+1.5, y+1.5, pw-3, ph-3, r-1.5); g.lineWidth = 3; g.strokeStyle = LINE; g.stroke();

      // Pastille ronde MatSafe en haut
      g.beginPath(); g.arc(cx, 190, 44, 0, Math.PI*2); g.fillStyle = '#C83F32'; g.fill();
      g.fillStyle = '#FFFFFF'; g.font = "400 56px 'Anton', sans-serif";
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('M', cx, 196);

      // Wordmark MATSAFE
      tracked(g, 'MATSAFE', cx, 360, "400 128px 'Anton', sans-serif", 5, INK);
      // Filet rouge
      g.fillStyle = '#C83F32'; roundRect(g, cx-140, 392, 280, 9, 5); g.fill();
      // Ligne produit
      tracked(g, 'DÉSINFECTANT', cx, 480, "800 52px 'Barlow', sans-serif", 7, INK2);

      // Contenance 5 L
      tracked(g, '5 L', cx, 720, "400 212px 'Anton', sans-serif", 2, INK);

      // Sous-titres
      tracked(g, 'NETTOYANT CONCENTRÉ', cx, 842, "700 38px 'Barlow', sans-serif", 6, MUTE);
      tracked(g, 'SURFACES · TATAMIS',   cx, 902, "600 34px 'Barlow', sans-serif", 6, MUTE);

      tex.needsUpdate = true;
    }

    draw(); // 1er rendu (polices système en attendant)
    if (document.fonts && document.fonts.load){
      Promise.all([
        document.fonts.load("400 120px 'Anton'"),
        document.fonts.load("800 52px 'Barlow'"),
        document.fonts.load("700 38px 'Barlow'"),
        document.fonts.load("600 34px 'Barlow'")
      ]).then(draw).catch(function(){});
    }
    return tex;
  }

  // ---- Environnement studio (reflets plastique, invisible = pas un fond) --
  function makeEnv(renderer){
    try{
      var pmrem = new THREE.PMREMGenerator(renderer);
      var es = new THREE.Scene();
      es.background = new THREE.Color(0x0b0c0b);
      function soft(w,h,col,px,py,pz,rx,ry){
        var mesh = new THREE.Mesh(new THREE.PlaneGeometry(w,h), new THREE.MeshBasicMaterial({ color: col }));
        mesh.position.set(px,py,pz);
        if (rx) mesh.rotation.x = rx;
        if (ry) mesh.rotation.y = ry;
        es.add(mesh);
      }
      soft(9, 5, 0xffffff, 0, 7, 1.5, Math.PI/2, 0);    // grande softbox au-dessus
      soft(5, 9, 0xf4f4f1, -6.5, 2, 3.5, 0, Math.PI/2); // softbox gauche
      soft(4, 7, 0xd0d4cd, 6.5, 1.5, -2, 0, -Math.PI/2);// appoint droite (plus doux)
      soft(7, 4, 0x8f948c, 0, -4, 2, -Math.PI/2, 0);    // sol gris
      var env = pmrem.fromScene(es, 0.04).texture;
      pmrem.dispose();
      return env;
    }catch(_){ return null; }
  }

  // ---- Forme : rectangle arrondi (section du bidon) -----------------------
  function roundedRectShape(w, h, r){
    var s = new THREE.Shape();
    var x = -w/2, y = -h/2;
    s.moveTo(x+r, y);
    s.lineTo(x+w-r, y);
    s.quadraticCurveTo(x+w, y, x+w, y+r);
    s.lineTo(x+w, y+h-r);
    s.quadraticCurveTo(x+w, y+h, x+w-r, y+h);
    s.lineTo(x+r, y+h);
    s.quadraticCurveTo(x, y+h, x, y+h-r);
    s.lineTo(x, y+r);
    s.quadraticCurveTo(x, y, x+r, y);
    return s;
  }

  // ---- Construction du bidon ---------------------------------------------
  function buildCan(bodyMat, redMat, labelMat){
    var can = new THREE.Group();

    var W = 1.42, H = 1.92, R = 0.26, DEPTH = 0.44, BEV = 0.13;
    var shape = roundedRectShape(W, H, R);
    var geo = new THREE.ExtrudeGeometry(shape, {
      depth: DEPTH, bevelEnabled: true, bevelThickness: BEV, bevelSize: BEV,
      bevelSegments: 5, steps: 1, curveSegments: 26
    });
    geo.center();
    var body = new THREE.Mesh(geo, bodyMat);
    body.castShadow = true; body.receiveShadow = false;
    can.add(body);

    var box = new THREE.Box3().setFromObject(body);
    var topY = box.max.y, frontZ = box.max.z, botY = box.min.y;

    // Étiquette sur la face avant
    var lab = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.4), labelMat);
    lab.position.set(0, -0.02, frontZ + 0.007);
    can.add(lab);

    // Col + bouchon (vers l'avant droit du dessus)
    var neck = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.17, 0.18, 30), redMat);
    neck.position.set(0.30, topY + 0.06, frontZ - 0.16);
    neck.castShadow = true; can.add(neck);
    var cap = new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.205, 0.20, 30), redMat);
    cap.position.set(0.30, topY + 0.21, frontZ - 0.16);
    cap.castShadow = true; can.add(cap);
    // Anneau fin sous le bouchon
    var ring = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.022, 10, 30), redMat);
    ring.rotation.x = Math.PI/2; ring.position.set(0.30, topY + 0.115, frontZ - 0.16);
    can.add(ring);

    // Poignée : arche gauche-droite sur le dessus
    var hz = box.min.z * 0.35;
    var curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.44, topY - 0.02, hz),
      new THREE.Vector3(-0.42, topY + 0.30, hz),
      new THREE.Vector3( 0.00, topY + 0.38, hz),
      new THREE.Vector3( 0.42, topY + 0.30, hz),
      new THREE.Vector3( 0.44, topY - 0.02, hz)
    ]);
    var handle = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, 0.072, 16, false), redMat);
    handle.castShadow = true; can.add(handle);

    can.userData.metrics = { topY: topY, botY: botY, frontZ: frontZ };
    return can;
  }

  // ---- Montage ------------------------------------------------------------
  function mount(container, opts){
    opts = opts || {};
    if (!container){ return { setFinish:function(){}, dispose:function(){} }; }

    var reduce = false;
    try { reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch(_){}

    var renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    if (THREE.sRGBEncoding) renderer.outputEncoding = THREE.sRGBEncoding;
    // Couleurs fidèles à la marque (pas d'ACES : il délave le rouge en saumon et éclaircit le noir).
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.position = 'relative';
    renderer.domElement.style.zIndex = '1';
    container.appendChild(renderer.domElement);
    // 3D en place -> on masque l'image de secours (fallback si WebGL indisponible).
    var fb = container.querySelector('.fallimg'); if (fb) fb.style.display = 'none';

    var scene = new THREE.Scene();   // fond transparent : rien derrière le bidon
    var env = makeEnv(renderer);
    if (env) scene.environment = env;

    var camera = new THREE.PerspectiveCamera(31, 1, 0.1, 100);
    camera.position.set(0, 0.18, 5.4);
    camera.lookAt(0, 0.02, 0);

    // Couleurs : les hex sont en sRGB -> conversion en linéaire (sinon rouge délavé en saumon / noir grisé).
    function C(hex){ var c = new THREE.Color(hex); if (c.convertSRGBToLinear) c.convertSRGBToLinear(); return c; }
    var COL_BLACK = C(0x151618), COL_WHITE = C(0xF3F3F1);

    // Matériaux — bidon noir par défaut
    var bodyMat = new THREE.MeshStandardMaterial({ color: COL_BLACK.clone(), roughness: 0.5, metalness: 0.0 });
    var redMat  = new THREE.MeshStandardMaterial({ color: C(ACCENT),         roughness: 0.34, metalness: 0.08 });
    var labelMat= new THREE.MeshStandardMaterial({ map: makeLabelTexture(), transparent: true, roughness: 0.55, metalness: 0.0 });
    if (env){ bodyMat.envMapIntensity = 0.5; redMat.envMapIntensity = 0.55; labelMat.envMapIntensity = 0.2; }

    var can = buildCan(bodyMat, redMat, labelMat);
    scene.add(can);
    var mtr = can.userData.metrics;

    // Lumières studio (ambiance basse pour garder un noir profond)
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8d918a, 0.42));
    scene.add(new THREE.AmbientLight(0xffffff, 0.14));
    var key = new THREE.DirectionalLight(0xffffff, 1.0);
    key.position.set(2.6, 4.4, 3.3); key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 0.5; key.shadow.camera.far = 14;
    key.shadow.camera.left = -3; key.shadow.camera.right = 3;
    key.shadow.camera.top = 3; key.shadow.camera.bottom = -3;
    key.shadow.bias = -0.0006; key.shadow.radius = 6;
    scene.add(key);
    var fill = new THREE.DirectionalLight(0xffffff, 0.34); fill.position.set(-3.2, 1.6, 2.4); scene.add(fill);
    var rim  = new THREE.DirectionalLight(0xffffff, 0.62); rim.position.set(-1.6, 2.6, -3.2); scene.add(rim);

    // Sol + ombre de contact
    var floor = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), new THREE.ShadowMaterial({ opacity: 0.20 }));
    floor.rotation.x = -Math.PI/2; floor.position.y = mtr.botY - 0.02; floor.receiveShadow = true;
    scene.add(floor);

    // ---- Interaction : rotation au doigt + inertie ----
    var rotY = 0, velY = 0, dragging = false, lastX = 0, lastT = 0;
    var userTiltX = 0, lastY = 0;
    var idleLevel = 0;          // 0 (actif) -> 1 (repos) : balancement
    var baseTiltX = 0.05;
    var el = container;

    function now(){ return (window.performance && performance.now) ? performance.now() : Date.now(); }
    function onDown(e){
      dragging = true; velY = 0; lastX = e.clientX; lastY = e.clientY; lastT = now();
      el.classList.add('drag');
      try { el.setPointerCapture(e.pointerId); } catch(_){}
    }
    function onMove(e){
      if (!dragging) return;
      var t = now(), dt = t - lastT;
      var dx = e.clientX - lastX, dy = e.clientY - lastY;
      rotY += dx * 0.0108;
      if (dt > 0) velY = (dx * 0.0108) / dt * 16;
      userTiltX = Math.max(-0.22, Math.min(0.22, userTiltX - dy * 0.004));
      lastX = e.clientX; lastY = e.clientY; lastT = t;
      if (e.cancelable) e.preventDefault();
    }
    function onUp(e){
      if (!dragging) return;
      dragging = false; el.classList.remove('drag');
      try { el.releasePointerCapture(e.pointerId); } catch(_){}
    }
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
    el.addEventListener('pointerleave', function(e){ if (dragging) onUp(e); });

    // ---- Dimensionnement ----
    function resize(){
      var w = container.clientWidth || 320, h = container.clientHeight || 300;
      renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.updateProjectionMatrix();
    }
    var ro = null;
    if (window.ResizeObserver){ ro = new ResizeObserver(resize); ro.observe(container); }
    else window.addEventListener('resize', resize);
    resize();

    // ---- Boucle ----
    var raf = 0, alive = true;
    function loop(t){
      if (!alive) return;
      var active = dragging || Math.abs(velY) > 0.0006;
      idleLevel += ((active ? 0 : 1) - idleLevel) * 0.02;

      if (!dragging){
        rotY += velY;
        velY *= 0.95;
        if (Math.abs(velY) < 0.0002) velY = 0;
        if (!active) userTiltX += (0 - userTiltX) * 0.06;
      }

      var swayY = reduce ? 0 : Math.sin(t * 0.0011) * 0.11 * idleLevel;
      var swayZ = reduce ? 0 : Math.sin(t * 0.0009) * 0.022 * idleLevel;
      var swayX = reduce ? 0 : Math.sin(t * 0.0007) * 0.015 * idleLevel;

      can.rotation.y = rotY + swayY;
      can.rotation.x = baseTiltX + userTiltX + swayX;
      can.rotation.z = swayZ;

      renderer.render(scene, camera);
      raf = requestAnimationFrame(loop);
    }
    raf = requestAnimationFrame(loop);

    // ---- Contrôleur ----
    var ctrl = {
      setFinish: function(name){
        var white = /white|blanc/i.test(String(name||''));
        bodyMat.color.copy(white ? COL_WHITE : COL_BLACK);
        bodyMat.roughness = white ? 0.42 : 0.5;
      },
      spin: function(){ velY = 0.09; },  // petit élan (optionnel)
      dispose: function(){
        alive = false; if (raf) cancelAnimationFrame(raf);
        el.removeEventListener('pointerdown', onDown);
        el.removeEventListener('pointermove', onMove);
        el.removeEventListener('pointerup', onUp);
        el.removeEventListener('pointercancel', onUp);
        if (ro) ro.disconnect(); else window.removeEventListener('resize', resize);
        try { renderer.dispose(); } catch(_){}
        if (renderer.domElement && renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
      }
    };
    if (opts.finish) ctrl.setFinish(opts.finish);
    return ctrl;
  }

  window.MSBidon = { mount: mount };
})();
