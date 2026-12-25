/* MatSafe — Boutique de l'espace gérant (version 1.1 de l'appli).
 *
 * - Catalogue : RPC shop_catalog (prix TTC + « Disponible » / « Épuisé, de retour dans environ N jours »).
 * - Paiement : fonction shop-checkout (le serveur recalcule les prix et réserve le stock),
 *   puis la page Stripe s'ouvre dans une fenêtre Safari par-dessus l'appli (module natif
 *   @capacitor/browser). Repli : nouvel onglet / Safari si le module est absent.
 * - Mes commandes : RPC shop_my_orders, rafraîchi au retour du paiement.
 *
 * Accès données via les helpers LÉGERS fournis par gerant.html (rpc, checkout) — aucun
 * client Supabase lourd chargé. Aucune clé secrète ici : seulement la session du gérant.
 */

const Cap = window.Capacitor || null;
const isNative = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
let Browser = null;
try{ if(isNative && Cap.registerPlugin) Browser = Cap.registerPlugin('Browser'); }catch(_){}

const EUR = new Intl.NumberFormat('fr-FR', { style:'currency', currency:'EUR' });
const euros = (cents)=> EUR.format((Number(cents)||0) / 100);

const STATUS = {
  en_attente_paiement: ['Paiement en cours', 'wait'],
  payee:      ['Payée', 'ok'],
  preparee:   ['En préparation', 'ok'],
  expediee:   ['Expédiée', 'ok'],
  livree:     ['Livrée', 'ok'],
  annulee:    ['Annulée', 'off'],
  remboursee: ['Remboursée', 'off'],
  expiree:    ['Abandonnée', 'off'],
};

// Famille « Désinfectant MatSafe » : les variantes (parfums) sont regroupées en une
// seule carte avec choix du parfum en option. Reconnaissance par le nom du produit.
const FAMILY_RE = /^Désinfectant MatSafe/i;
const FAMILY_TITLE = 'Désinfectant MatSafe — 5 L';
function parfumOf(name){ const m = String(name||'').match(/5\s*L\s*(.+)$/i); return (m ? m[1] : String(name||'')).trim(); }

export function initShop({ rpc, checkout, getClub, show, haptic }){
  const $ = (id)=>document.getElementById(id);
  let PRODUCTS = [];
  const CART = new Map();   // product_id -> quantité
  let busy = false;
  let pollTimer = null;
  let awaitingReturn = false;

  function msg(text, kind){ const el=$('shopMsg'); el.className = 'msg' + (kind ? ' '+kind : ''); el.textContent = text || ''; }

  /* ---------- Ouverture de l'écran ---------- */
  async function open(){
    if(!getClub()) return;
    haptic('light');
    $('shopClub').textContent = getClub().name;
    msg('');
    show('shop');
    await Promise.all([loadCatalog(), loadOrders()]);
  }
  function leave(){ stopPolling(); }

  /* ---------- Catalogue ---------- */
  async function loadCatalog(){
    const list = $('shopList');
    list.innerHTML = '<p class="shop-empty">Chargement…</p>';
    const { data, error } = await rpc('shop_catalog');
    if(error){ list.innerHTML = '<p class="shop-empty">Catalogue indisponible pour le moment. Réessayez.</p>'; return; }
    PRODUCTS = Array.isArray(data) ? data : [];
    // Retire du panier ce qui n'est plus proposé ou plus disponible.
    for(const id of [...CART.keys()]){
      const p = PRODUCTS.find(x=>x.product_id===id);
      if(!p || p.disponibilite !== 'Disponible') CART.delete(id);
      else if(CART.get(id) > p.max_per_order) CART.set(id, p.max_per_order);
    }
    renderCatalog();
  }

  function stepperOps(getSel, qtyEl, minus, plus, paint){
    minus.addEventListener('click', ()=>{ const p=getSel(); const q=(CART.get(p.product_id)||0)-1; if(q<=0) CART.delete(p.product_id); else CART.set(p.product_id,q); haptic('light'); paint(); renderTotal(); });
    plus.addEventListener('click', ()=>{ const p=getSel(); const q=(CART.get(p.product_id)||0)+1; if(q > p.max_per_order){ msg('Maximum '+p.max_per_order+' par commande pour ce produit.', 'err'); haptic('warning'); return; } CART.set(p.product_id,q); haptic('light'); paint(); renderTotal(); });
  }

  // Carte unique « Désinfectant MatSafe — 5 L » avec parfum en option.
  function renderFamily(variants){
    const card = document.createElement('div'); card.className = 'prod prod-fam';
    card.innerHTML =
      '<div class="prod-info" style="width:100%">' +
        '<span class="badge reco">Produit recommandé par MatSafe</span>' +
        '<b class="prod-name">' + FAMILY_TITLE + '</b>' +
        '<span class="prod-unit">bidon 5 L · parfum au choix</span>' +
        '<div class="parfums"></div>' +
        '<span class="prod-desc"></span>' +
        '<div class="prod-row"><span class="prod-price"></span><span class="badge avail"></span></div>' +
        '<div class="stepper"><button class="st-minus" aria-label="Retirer un">−</button><span class="st-qty">0</span><button class="st-plus" aria-label="Ajouter un">+</button></div>' +
      '</div>';
    let sel = variants[0];
    const parfums = card.querySelector('.parfums');
    variants.forEach(v=>{
      const b = document.createElement('button'); b.type='button'; b.className='parfum'; b.textContent = parfumOf(v.name);
      b.addEventListener('click', ()=>{ sel = v; haptic('light'); paint(); });
      v._btn = b; parfums.appendChild(b);
    });
    const qtyEl = card.querySelector('.st-qty'), minus = card.querySelector('.st-minus'), plus = card.querySelector('.st-plus');
    const descEl = card.querySelector('.prod-desc'), priceEl = card.querySelector('.prod-price'), availEl = card.querySelector('.badge.avail');
    function paint(){
      variants.forEach(v=> v._btn.classList.toggle('on', v===sel));
      const ok = sel.disponibilite === 'Disponible';
      descEl.textContent = sel.description || '';
      priceEl.textContent = euros(sel.unit_price_ttc_cents) + ' TTC';
      availEl.textContent = sel.disponibilite; availEl.className = 'badge avail ' + (ok ? 'ok' : 'off');
      const q = CART.get(sel.product_id) || 0; qtyEl.textContent = q;
      minus.disabled = !ok || q <= 0; plus.disabled = !ok || q >= sel.max_per_order;
    }
    stepperOps(()=>sel, qtyEl, minus, plus, paint);
    paint();
    return card;
  }

  // Carte produit simple (ex. produit de test).
  function renderSingle(p){
    const ok = p.disponibilite === 'Disponible';
    const row = document.createElement('div'); row.className = 'prod';
    row.innerHTML =
      (p.image_url ? '<img class="prod-img" alt="">' : '') +
      '<div class="prod-info"><b class="prod-name"></b><span class="prod-unit"></span>' +
      (p.description ? '<span class="prod-desc"></span>' : '') +
      '<span class="prod-price"></span><span class="badge avail"></span></div>' +
      '<div class="stepper"><button class="st-minus" aria-label="Retirer un">−</button>' +
      '<span class="st-qty">0</span><button class="st-plus" aria-label="Ajouter un">+</button></div>';
    if(p.image_url) row.querySelector('.prod-img').src = p.image_url;
    row.querySelector('.prod-name').textContent = p.name;
    row.querySelector('.prod-unit').textContent = p.unit_label || '';
    if(p.description){ row.querySelector('.prod-desc').textContent = p.description; }
    row.querySelector('.prod-price').textContent = euros(p.unit_price_ttc_cents) + ' TTC';
    const badge = row.querySelector('.badge.avail'); badge.textContent = p.disponibilite; badge.classList.add(ok ? 'ok' : 'off');
    const qtyEl = row.querySelector('.st-qty'), minus = row.querySelector('.st-minus'), plus = row.querySelector('.st-plus');
    function paint(){ const q = CART.get(p.product_id)||0; qtyEl.textContent = q; minus.disabled = !ok || q<=0; plus.disabled = !ok || q>=p.max_per_order; }
    stepperOps(()=>p, qtyEl, minus, plus, paint);
    paint();
    return row;
  }

  function renderCatalog(){
    const list = $('shopList'); list.innerHTML = '';
    if(!PRODUCTS.length){ list.innerHTML = '<p class="shop-empty">Aucun produit proposé pour le moment.</p>'; renderTotal(); return; }
    const fam = PRODUCTS.filter(p=> FAMILY_RE.test(p.name||''));
    const others = PRODUCTS.filter(p=> !FAMILY_RE.test(p.name||''));
    if(fam.length) list.appendChild(renderFamily(fam));
    others.forEach(p=> list.appendChild(renderSingle(p)));
    renderTotal();
  }

  function renderTotal(){
    let total = 0, n = 0;
    CART.forEach((q,id)=>{ const p = PRODUCTS.find(x=>x.product_id===id); if(p){ total += q * p.unit_price_ttc_cents; n += q; } });
    $('shopTotal').textContent = euros(total);
    $('shopCount').textContent = n ? (n + (n>1 ? ' articles' : ' article')) : 'Panier vide';
    $('shopPay').disabled = busy || n === 0;
  }

  /* ---------- Paiement ---------- */
  function readError(error){
    if(error && error.body && error.body.error) return String(error.body.error);
    return 'Commande impossible pour le moment. Vérifiez votre connexion et réessayez.';
  }

  async function pay(){
    const club = getClub(); if(!club || busy) return;
    const lines = [...CART.entries()].map(([product_id, quantity])=>({ product_id, quantity }));
    if(!lines.length) return;
    busy = true; renderTotal(); haptic('medium');
    msg('Préparation du paiement…');
    const { data, error } = await checkout({ club_id: club.id, channel:'appli', lines });
    busy = false; renderTotal();
    if(error || !data || !data.url){
      msg(readError(error), 'err'); haptic('error');
      loadCatalog(); // la disponibilité a peut-être changé
      return;
    }
    CART.clear(); renderTotal();
    msg('Commande ' + (data.order_number || '') + ' créée. Terminez le paiement sur la page sécurisée Stripe.', 'ok');
    awaitingReturn = true;
    await openPayment(data.url);
    loadCatalog(); loadOrders();
  }

  async function openPayment(url){
    if(Browser){
      try{ await Browser.open({ url, presentationStyle:'popover' }); return; }catch(_){}
    }
    window.open(url, '_blank', 'noopener');
  }

  /* Retour du paiement : fenêtre Safari fermée, ou appli revenue au premier plan. */
  function onReturn(){
    if(!awaitingReturn) return;
    awaitingReturn = false;
    if($('view-shop').classList.contains('hidden')) return;
    msg('Vérification du paiement…');
    startPolling();
  }
  try{ if(Browser && Browser.addListener) Browser.addListener('browserFinished', onReturn); }catch(_){}
  document.addEventListener('visibilitychange', ()=>{ if(document.visibilityState === 'visible') onReturn(); });

  function stopPolling(){ if(pollTimer){ clearTimeout(pollTimer); pollTimer = null; } }
  function startPolling(){
    stopPolling();
    let tries = 0;
    const step = async ()=>{
      tries++;
      const orders = await loadOrders();
      const last = orders && orders[0];
      if(last && last.status === 'payee'){ msg('Paiement reçu, merci ! Commande ' + last.order_number + '.', 'ok'); haptic('success'); loadCatalog(); return; }
      if(!last || last.status !== 'en_attente_paiement'){ msg(''); return; }
      if(tries >= 10){ msg("Paiement pas encore confirmé. S'il a été validé, il apparaîtra ici dans quelques minutes. Sinon, la commande sera annulée automatiquement.", ''); return; }
      pollTimer = setTimeout(step, 3000);
    };
    step();
  }

  /* ---------- Mes commandes ---------- */
  async function loadOrders(){
    const club = getClub(); const ul = $('shopOrders');
    if(!club) return [];
    const { data, error } = await rpc('shop_my_orders', { p_club: club.id });
    if(error){ ul.innerHTML = '<li class="shop-empty">Commandes indisponibles pour le moment.</li>'; return []; }
    const orders = Array.isArray(data) ? data : [];
    ul.innerHTML = '';
    if(!orders.length){ ul.innerHTML = '<li class="shop-empty">Aucune commande pour l’instant.</li>'; return orders; }
    orders.forEach(o=>{
      const [label, kind] = STATUS[o.status] || [o.status, ''];
      const li = document.createElement('li');
      li.innerHTML = '<div class="ord-head"><b class="ord-num"></b><span class="badge"></span></div>' +
                     '<div class="ord-meta"></div><div class="ord-lines"></div>';
      li.querySelector('.ord-num').textContent = o.order_number;
      const b = li.querySelector('.badge'); b.textContent = label; if(kind) b.classList.add(kind);
      const d = o.created_at ? new Date(o.created_at).toLocaleDateString('fr-FR', { day:'numeric', month:'short', year:'numeric' }) : '';
      li.querySelector('.ord-meta').textContent = d + ' · ' + euros(o.total_ttc_cents) + ' TTC';
      li.querySelector('.ord-lines').textContent = (o.lines || []).map(l=> l.quantity + ' × ' + l.name).join(', ');
      ul.appendChild(li);
    });
    return orders;
  }

  $('toShop').addEventListener('click', open);
  $('shopPay').addEventListener('click', pay);
  $('shopRefresh').addEventListener('click', ()=>{ haptic('light'); loadCatalog(); loadOrders(); });

  return { open, leave };
}
