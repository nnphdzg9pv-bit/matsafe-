/* MatSafe — Boutique de l'espace gérant (version 1.1 de l'appli).
 *
 * - Catalogue : rpc shop_catalog (prix TTC + « Disponible » / « Épuisé, de retour dans environ N jours »).
 * - Paiement : fonction shop-checkout (le serveur recalcule les prix et réserve le stock),
 *   puis la page de paiement Stripe s'ouvre dans une fenêtre Safari par-dessus l'appli
 *   (module natif @capacitor/browser). Repli : nouvel onglet / Safari si le module est absent.
 * - Mes commandes : rpc shop_my_orders, rafraîchi au retour du paiement.
 *
 * Aucune clé secrète ici : seulement la session du gérant connecté.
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

export function initShop({ sb, getClub, show, haptic }){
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
    const { data, error } = await sb.rpc('shop_catalog');
    if(error){ list.innerHTML = '<p class="shop-empty">Catalogue indisponible pour le moment. Réessayez.</p>'; return; }
    PRODUCTS = data || [];
    // Retire du panier ce qui n'est plus proposé ou plus disponible.
    for(const id of [...CART.keys()]){
      const p = PRODUCTS.find(x=>x.product_id===id);
      if(!p || p.disponibilite !== 'Disponible') CART.delete(id);
      else if(CART.get(id) > p.max_per_order) CART.set(id, p.max_per_order);
    }
    renderCatalog();
  }

  function renderCatalog(){
    const list = $('shopList'); list.innerHTML = '';
    if(!PRODUCTS.length){ list.innerHTML = '<p class="shop-empty">Aucun produit proposé pour le moment.</p>'; renderTotal(); return; }
    PRODUCTS.forEach(p=>{
      const ok = p.disponibilite === 'Disponible';
      const row = document.createElement('div'); row.className = 'prod';
      row.innerHTML =
        (p.image_url ? '<img class="prod-img" alt="">' : '') +
        '<div class="prod-info"><b class="prod-name"></b><span class="prod-unit"></span>' +
        '<span class="prod-price"></span><span class="badge"></span></div>' +
        '<div class="stepper"><button class="st-minus" aria-label="Retirer un">−</button>' +
        '<span class="st-qty">0</span><button class="st-plus" aria-label="Ajouter un">+</button></div>';
      if(p.image_url) row.querySelector('.prod-img').src = p.image_url;
      row.querySelector('.prod-name').textContent = p.name;
      row.querySelector('.prod-unit').textContent = p.unit_label || '';
      row.querySelector('.prod-price').textContent = euros(p.unit_price_ttc_cents) + ' TTC';
      const badge = row.querySelector('.badge');
      badge.textContent = p.disponibilite; badge.classList.add(ok ? 'ok' : 'off');

      const qtyEl = row.querySelector('.st-qty'), minus = row.querySelector('.st-minus'), plus = row.querySelector('.st-plus');
      const refresh = ()=>{
        const q = CART.get(p.product_id) || 0;
        qtyEl.textContent = q;
        minus.disabled = !ok || q <= 0;
        plus.disabled = !ok || q >= p.max_per_order;
      };
      minus.addEventListener('click', ()=>{ const q=(CART.get(p.product_id)||0)-1; if(q<=0) CART.delete(p.product_id); else CART.set(p.product_id,q); haptic('light'); refresh(); renderTotal(); });
      plus.addEventListener('click', ()=>{
        const q=(CART.get(p.product_id)||0)+1;
        if(q > p.max_per_order){ msg('Maximum '+p.max_per_order+' par commande pour ce produit.', 'err'); haptic('warning'); return; }
        CART.set(p.product_id,q); haptic('light'); refresh(); renderTotal();
      });
      refresh();
      list.appendChild(row);
    });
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
  async function readError(error){
    try{
      const res = error && error.context;
      if(res && typeof res.json === 'function'){ const j = await res.json(); if(j && j.error) return j.error; }
    }catch(_){}
    return 'Commande impossible pour le moment. Vérifiez votre connexion et réessayez.';
  }

  async function pay(){
    const club = getClub(); if(!club || busy) return;
    const lines = [...CART.entries()].map(([product_id, quantity])=>({ product_id, quantity }));
    if(!lines.length) return;
    busy = true; renderTotal(); haptic('medium');
    msg('Préparation du paiement…');
    const { data, error } = await sb.functions.invoke('shop-checkout', { body:{ club_id: club.id, channel:'appli', lines } });
    busy = false; renderTotal();
    if(error || !data || !data.url){
      msg(await readError(error), 'err'); haptic('error');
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

  /* Stripe prévient le serveur en quelques secondes : on relit les commandes
   * jusqu'à ce que la dernière ne soit plus « Paiement en cours » (max ~30 s). */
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
      if(tries >= 10){ msg("Paiement pas encore confirmé. Si vous l'avez validé, il apparaîtra ici dans quelques minutes. Sinon, la commande sera annulée automatiquement.", ''); return; }
      pollTimer = setTimeout(step, 3000);
    };
    step();
  }

  /* ---------- Mes commandes ---------- */
  async function loadOrders(){
    const club = getClub(); const ul = $('shopOrders');
    if(!club) return [];
    const { data, error } = await sb.rpc('shop_my_orders', { p_club: club.id });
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
