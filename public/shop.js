// 24buy7.org — Social-Commerce Marketplace, Seller Discovery, Profiles, Product Details, Following & PayPal Checkout
// Strictly separated from private business records (no purchasePrice, profits, exact stock counts, or internal ledgers).
// Zero emojis: uses consistent 24buy7.org SVG icon system (window.ico).

(function() {
  const MKT_LOCAL_KEY = '24buyseven_public_marketplace_v1';
  const FOLLOW_LOCAL_KEY = '24buyseven_following_shops_v1';
  const ORDERS_LOCAL_KEY = '24buyseven_customer_orders_v1';
  const CART_LOCAL_KEY = '24buyseven_shop_cart_v1';
  const SAVED_LOCAL_KEY = '24buyseven_saved_products_v1';
  const PREFS_LOCAL_KEY = '24buyseven_shop_prefs_v1';
  const INTERACT_LOCAL_KEY = '24buyseven_interactions_v1';

  window.shopUI = {
    view: 'discover', // 'discover' | 'profile' | 'product' | 'following' | 'orders' | 'cart'
    discoverTab: 'products', // 'products' | 'sellers' (Products first by default)
    sellerSection: 'all', // 'all' | 'trending' | 'new' | 'popular' | 'recommended'
    productSection: 'all', // 'all' | 'recent' | 'trending' | 'discounted' | 'followed'
    pageLimit: 12,
    activeSlug: '',
    activePubId: '',
    activeImgIdx: 0,
    selectedVariation: '',
    shopCatFilter: 'ALL',
    search: '',
    category: 'ALL',
    minPrice: '',
    maxPrice: '',
    inStockOnly: false,
    sort: 'newest',
    shops: [],
    products: []
  };

  let _checkoutInFlight = false;

  function safeIco(name, size = 14) {
    return typeof window.ico === 'function' ? window.ico(name, size) : '';
  }

  function loadLocalMkt() {
    try {
      const raw = JSON.parse(localStorage.getItem(MKT_LOCAL_KEY) || '{}');
      return {
        shops: Array.isArray(raw.shops) ? raw.shops : [],
        products: Array.isArray(raw.products) ? raw.products : []
      };
    } catch (e) { return { shops: [], products: [] }; }
  }
  function saveLocalMkt(shops, products) {
    try { localStorage.setItem(MKT_LOCAL_KEY, JSON.stringify({ shops, products })); } catch (e) {}
  }

  function getFollowingSlugs() {
    try { return JSON.parse(localStorage.getItem(FOLLOW_LOCAL_KEY) || '[]') || []; } catch (e) { return []; }
  }
  function setFollowingSlugs(list) {
    try { localStorage.setItem(FOLLOW_LOCAL_KEY, JSON.stringify(list)); } catch (e) {}
  }

  function getSavedPubIds() {
    try { return JSON.parse(localStorage.getItem(SAVED_LOCAL_KEY) || '[]') || []; } catch (e) { return []; }
  }
  function setSavedPubIds(list) {
    try { localStorage.setItem(SAVED_LOCAL_KEY, JSON.stringify(list)); } catch (e) {}
  }

  function getShopPrefs() {
    try { return JSON.parse(localStorage.getItem(PREFS_LOCAL_KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function saveShopPrefs(prefs) {
    try { localStorage.setItem(PREFS_LOCAL_KEY, JSON.stringify(prefs)); } catch (e) {}
  }

  function getCart() {
    try { return JSON.parse(localStorage.getItem(CART_LOCAL_KEY) || '[]') || []; } catch (e) { return []; }
  }
  function saveCart(cart) {
    try { localStorage.setItem(CART_LOCAL_KEY, JSON.stringify(cart)); } catch (e) {}
  }

  function getCustomerOrders() {
    try { return JSON.parse(localStorage.getItem(ORDERS_LOCAL_KEY) || '[]') || []; } catch (e) { return []; }
  }
  function saveCustomerOrders(list) {
    try { localStorage.setItem(ORDERS_LOCAL_KEY, JSON.stringify(list)); } catch (e) {}
  }

  function recordInteraction(type, id) {
    // Anti-spam: deduplicate same interaction per session
    try {
      const seen = JSON.parse(sessionStorage.getItem(INTERACT_LOCAL_KEY) || '{}');
      const key = `${type}:${id}`;
      if (seen[key]) return false;
      seen[key] = Date.now();
      sessionStorage.setItem(INTERACT_LOCAL_KEY, JSON.stringify(seen));
      return true;
    } catch (e) { return false; }
  }

  function resolveAccountKey(state) {
    return (state && (state.accountKey || (state.currentUser && state.currentUser.accountKey))) || window._activeAccountKey || (state && state.currentUserId) || 'main';
  }

  function defaultSlugForState(state) {
    const s = (state && state.settings) || {};
    if (s.shopSlug) return s.shopSlug;
    const base = (s.businessName || '24buyseven').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'shop';
    const ak = resolveAccountKey(state);
    return ak === 'main' ? '24buyseven' : `${base}-${ak.slice(-4)}`;
  }

  window.buildPublicShopProfile = function(state) {
    const s = (state && state.settings) || {};
    const u = state && state.users && state.users[0];
    const ak = resolveAccountKey(state);
    const slug = defaultSlugForState(state);
    const pubProds = (state.products || []).filter(p => p.publishedToShop !== false && p.status !== 'Inactive');
    const existing = window.shopUI.shops.find(x => x.slug === slug);
    return {
      slug,
      accountKey: ak,
      shopName: s.businessName || '24buy7.org Shop',
      sellerName: (u && u.name) || s.businessName || 'Seller',
      username: '@' + slug,
      bio: s.tagline || 'Verified shop on 24buy7.org',
      category: s.shopCategory || (pubProds[0] && pubProds[0].category) || 'Retail',
      location: s.address || '',
      logo: s.logo || window.FALLBACK_IMG,
      contactPhone: s.publicPhone !== undefined ? s.publicPhone : (s.phone || ''),
      contactWhatsApp: (s.whatsappShopEnabled !== false) ? (s.publicWhatsApp || '') : '',
      productWhatsApp: (s.whatsappProductEnabled !== false) ? (s.publicWhatsApp || '') : '',
      whatsappShopEnabled: Boolean(s.whatsappShopEnabled !== false && s.publicWhatsApp),
      whatsappProductEnabled: Boolean(s.whatsappProductEnabled !== false && s.publicWhatsApp),
      contactEmail: s.publicEmail || '',
      paypalConnected: Boolean(s.paypalConnected && s.paypalEmail),
      paypalEnv: s.paypalEnv || 'sandbox',
      paypalClientId: s.paypalClientId || '',
      verified: Boolean((u && u.verified) || pubProds.length > 0),
      publishedCount: pubProds.length,
      followersCount: existing ? Number(existing.followersCount || 0) : Number(s.followersCount || 0),
      ordersCount: existing ? Number(existing.ordersCount || 0) : 0,
      createdAt: (existing && existing.createdAt) || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
  };

  let _lastMktPushSig = '';
  let _shopRenderTimer = null;
  function scheduleShopRender() {
    clearTimeout(_shopRenderTimer);
    _shopRenderTimer = setTimeout(() => {
      const st = (typeof erp !== 'undefined' ? erp : window.erp);
      if (window._publicGuestMode || (st && st.activeNav === 'shop')) {
        window.renderShopView();
      }
    }, 300);
  }

  window.syncSellerMarketplace = function(state) {
    if (!state) return;
    const ak = resolveAccountKey(state);
    if (!ak) return;
    const profile = window.buildPublicShopProfile(state);
    const published = [];
    const unpublishedSkus = [];

    (state.products || []).forEach(p => {
      if (p.publishedToShop !== false && p.status !== 'Inactive') {
        const avail = Object.values(p.branchStock || {}).reduce((a, b) => a + Number(b || 0), 0);
        published.push({
          pubId: `${ak}_${p.sku}`,
          accountKey: ak,
          shopSlug: profile.slug,
          shopName: profile.shopName,
          sellerName: profile.sellerName,
          shopUsername: profile.username,
          shopLogo: profile.logo,
          sku: p.sku,
          name: p.name,
          brand: p.brand || '',
          category: p.category || 'General',
          description: p.description || '',
          image: p.image || window.FALLBACK_IMG,
          gallery: Array.isArray(p.gallery) && p.gallery.length ? p.gallery : [p.image || window.FALLBACK_IMG],
          variations: Array.isArray(p.variations) ? p.variations : [],
          deliveryInfo: p.deliveryInfo || 'Standard delivery & shop pickup available',
          sellingPrice: Number(p.sellingPrice || 0),
          discountPrice: p.discountPrice ? Number(p.discountPrice) : 0,
          currency: (state.settings && state.settings.currency) || 'AED',
          inStock: avail > 0,
          viewsCount: Number(p.viewsCount || 0),
          createdAt: p.createdAt || new Date().toISOString(),
          updatedAt: p.updatedAt || new Date().toISOString()
        });
      } else {
        unpublishedSkus.push(p.sku);
      }
    });

    const loc = loadLocalMkt();
    const otherShops = loc.shops.filter(x => x.accountKey !== ak && x.slug !== profile.slug);
    const otherProds = loc.products.filter(x => x.accountKey !== ak);
    if (published.length > 0 || (state.settings && state.settings.shopSlug)) {
      otherShops.unshift(profile);
    }
    const nextShops = otherShops;
    const nextProds = [...published, ...otherProds];
    saveLocalMkt(nextShops, nextProds);
    window.shopUI.shops = nextShops;
    window.shopUI.products = nextProds;

    // Only push to Firestore when public shop or product data actually changed
    const sig = JSON.stringify({
      s: [profile.slug, profile.shopName, profile.bio, profile.logo, profile.contactWhatsApp, profile.whatsappShopEnabled, profile.paypalConnected],
      p: published.map(x => [x.pubId, x.name, x.sellingPrice, x.discountPrice, x.inStock, x.image, x.category]),
      u: unpublishedSkus
    });
    if (sig !== _lastMktPushSig && window.syncPublicShopAndProducts) {
      _lastMktPushSig = sig;
      window.syncPublicShopAndProducts(profile, published, unpublishedSkus).catch(() => {});
    }
  };

  let _mktUnsub = null;
  let _mktInitialized = false;
  window.initMarketplaceRealtime = function(force = false) {
    if (_mktInitialized && !force) return;
    _mktInitialized = true;
    const loc = loadLocalMkt();
    if (!window.shopUI.shops.length) window.shopUI.shops = loc.shops;
    if (!window.shopUI.products.length) window.shopUI.products = loc.products;
    const state = (typeof erp !== 'undefined' ? erp : window.erp);
    if (state && state.currentUserId && window.syncSellerMarketplace) {
      window.syncSellerMarketplace(state);
    }
    if (_mktUnsub) return;
    if (window.subscribeMarketplaceCloud) {
      _mktUnsub = window.subscribeMarketplaceCloud(
        (shops) => {
          window.shopUI.shops = shops;
          saveLocalMkt(shops, window.shopUI.products);
          scheduleShopRender();
        },
        (products) => {
          window.shopUI.products = products;
          saveLocalMkt(window.shopUI.shops, products);
          scheduleShopRender();
        }
      );
    }
  };

  function fmtPrice(amount, cur = 'AED') {
    return `${cur}\u00A0${Number(amount || 0).toLocaleString('en-AE', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
  }

  // --- Balanced Seller Discovery Ranking (No fake signals, fair boost for new sellers) ---
  function scoreSeller(shop, allProds) {
    const prods = allProds.filter(p => p.shopSlug === shop.slug);
    const inStockRatio = prods.length ? prods.filter(p => p.inStock).length / prods.length : 0;
    const latestTs = prods.reduce((mx, p) => Math.max(mx, Date.parse(p.updatedAt || p.createdAt || 0) || 0), Date.parse(shop.updatedAt || 0) || 0);
    const hoursOld = latestTs ? Math.max(0, (Date.now() - latestTs) / 3600000) : 720;
    const recencyScore = Math.max(0, 40 - Math.min(40, hoursOld / 6));
    const followers = Number(shop.followersCount || 0);
    const orders = Number(shop.ordersCount || 0);
    const newSellerBoost = followers < 5 ? 18 : 0;
    return recencyScore + (prods.length * 4) + (inStockRatio * 15) + Math.min(25, followers * 2) + Math.min(25, orders * 5) + newSellerBoost;
  }

  window.openPublicShopGuest = function(slug = '') {
    window._publicGuestMode = true;
    window.initMarketplaceRealtime();
    if (slug) {
      window.shopUI.view = 'profile';
      window.shopUI.activeSlug = slug;
    } else {
      window.shopUI.view = 'discover';
    }
    const authEl = document.getElementById('authView');
    const shellEl = document.getElementById('erpShell');
    if (authEl) authEl.classList.add('hidden');
    if (shellEl) shellEl.classList.remove('hidden');
    const advBtn = document.getElementById('advanceMenuBtn');
    const brSel = document.getElementById('globalBranchSelect');
    const mobNav = document.getElementById('mobileBottomNav');
    if (advBtn) advBtn.classList.add('hidden');
    if (brSel) brSel.classList.add('hidden');
    if (mobNav) mobNav.classList.add('hidden');
    document.getElementById('topbarStoreName').textContent = '24buy7.org Shop';
    document.getElementById('topbarChannelLabel').textContent = 'Public Marketplace';
    renderShopView();
  };

  window.exitPublicGuestToAuth = function() {
    window._publicGuestMode = false;
    location.hash = '';
    if (window.renderApp) window.renderApp(false);
  };

  window.openMyPublicShop = function() {
    const state = (typeof erp !== 'undefined' ? erp : window.erp);
    if (!state) return;
    window.syncSellerMarketplace(state);
    const prof = window.buildPublicShopProfile(state);
    window.shopUI.view = 'profile';
    window.shopUI.activeSlug = prof.slug;
    window.shopUI.shopCatFilter = 'ALL';
    window.navigate('shop');
  };

  window.openShopProfile = function(slug) {
    window.shopUI.view = 'profile';
    window.shopUI.activeSlug = slug;
    window.shopUI.shopCatFilter = 'ALL';
    try { history.replaceState(null, '', `#/shop/${slug}`); } catch (e) {}
    renderShopView();
  };

  window.openPublicProduct = function(pubId) {
    window.shopUI.view = 'product';
    window.shopUI.activePubId = pubId;
    window.shopUI.activeImgIdx = 0;
    const prod = window.shopUI.products.find(p => p.pubId === pubId);
    window.shopUI.selectedVariation = (prod && prod.variations && prod.variations[0]) || '';
    if (prod && recordInteraction('view', pubId)) {
      prod.viewsCount = Number(prod.viewsCount || 0) + 1;
      saveLocalMkt(window.shopUI.shops, window.shopUI.products);
    }
    renderShopView();
  };

  window.toggleSaveProduct = function(pubId) {
    const saved = getSavedPubIds();
    const has = saved.includes(pubId);
    const next = has ? saved.filter(x => x !== pubId) : [...saved, pubId];
    setSavedPubIds(next);
    window.showToast(has ? 'Removed from saved items' : 'Saved to wishlist');
    renderShopView();
  };

  window.toggleFollowShop = function(slug) {
    const u = window.currentUser ? window.currentUser() : null;
    const list = getFollowingSlugs();
    const isFollowing = list.includes(slug);
    const next = isFollowing ? list.filter(x => x !== slug) : [...list, slug];
    setFollowingSlugs(next);

    const s = window.shopUI.shops.find(x => x.slug === slug);
    if (s) s.followersCount = Math.max(0, Number(s.followersCount || 0) + (isFollowing ? -1 : 1));
    saveLocalMkt(window.shopUI.shops, window.shopUI.products);

    if (window.toggleFollowCloud && u && u.id) {
      window.toggleFollowCloud(slug, u.id, !isFollowing);
    }
    window.showToast(isFollowing ? 'Unfollowed shop' : 'Following shop');
    renderShopView();
  };

  window.toggleFollowNotifyPref = function(enabled) {
    const prefs = getShopPrefs();
    prefs.notifyFollowedUpdates = Boolean(enabled);
    saveShopPrefs(prefs);
    window.showToast(enabled ? 'Notifications enabled for followed sellers' : 'Notifications muted for followed sellers');
  };

  window.sharePublicLink = async function(pathHash, title) {
    const url = `${location.origin}/${pathHash}`;
    try {
      if (navigator.share) { await navigator.share({ title, url }); return; }
    } catch (e) {}
    try {
      await navigator.clipboard.writeText(url);
      window.showToast('Share link copied: ' + url);
    } catch (e) {
      window.showToast(url);
    }
  };

  window.buildWhatsAppUrl = function(rawPhone, message = '') {
    const digits = String(rawPhone || '').replace(/[^0-9]/g, '');
    if (!digits || digits.length < 6) return '';
    return `https://wa.me/${digits}${message ? `?text=${encodeURIComponent(message)}` : ''}`;
  };

  window.buildProductWhatsAppUrl = function(p, s, variation = '') {
    const rawWa = (s && (s.productWhatsApp || s.contactWhatsApp)) || '';
    if (!rawWa || (s && s.whatsappProductEnabled === false)) return '';
    const prodUrl = `${location.origin}/#/shop/${p.shopSlug}`;
    const varPart = variation ? ` (Option: ${variation})` : '';
    const msg = `Hello ${p.shopName}, I'm interested in your ${p.name}${varPart} (SKU: ${p.sku}) listed on 24buy7.org (${prodUrl}). Could you please provide more information?`;
    return window.buildWhatsAppUrl(rawWa, msg);
  };

  window.openContactShopModal = function(slug) {
    const s = window.shopUI.shops.find(x => x.slug === slug);
    if (!s) return;
    const shopMsg = `Hello ${s.shopName}, I found your shop on 24buy7.org and would like to know more about your products.`;
    const waUrl = (s.whatsappShopEnabled !== false && s.contactWhatsApp) ? window.buildWhatsAppUrl(s.contactWhatsApp, shopMsg) : '';
    window.openModalHTML(`
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong class="font-display">Contact ${s.shopName}</strong>
        <button class="btn-outline" onclick="closeModal()">${safeIco('close', 14)}</button>
      </div>
      <div class="text-muted">${s.sellerName ? s.sellerName + ' • ' : ''}${s.username}${s.location ? ' • ' + s.location : ''}</div>
      <div class="text-muted" style="font-size:11.5px;">Clicking WhatsApp will open WhatsApp / WhatsApp Web with a pre-filled message for you to review and send.</div>
      <div style="display:flex;flex-direction:column;gap:8px;">
        ${waUrl ? `<a class="btn-primary w-full" style="display:inline-flex;align-items:center;justify-content:center;gap:6px;text-decoration:none;" href="${waUrl}" target="_blank" rel="noopener">${safeIco('message', 14)}<span>Chat on WhatsApp</span></a>` : ''}
        ${s.contactPhone ? `<a class="btn-outline w-full" style="text-align:center;text-decoration:none;" href="tel:${s.contactPhone}">Call ${s.contactPhone}</a>` : ''}
        ${s.contactEmail ? `<a class="btn-outline w-full" style="text-align:center;text-decoration:none;" href="mailto:${s.contactEmail}">Email ${s.contactEmail}</a>` : ''}
        ${(!waUrl && !s.contactPhone && !s.contactEmail) ? `<div class="text-muted">This seller has not published public contact methods yet.</div>` : ''}
      </div>
    `);
  };

  window.addToShopCart = function(pubId, goCheckout = false) {
    const prod = window.shopUI.products.find(p => p.pubId === pubId);
    if (!prod) return;
    if (!prod.inStock) { window.showToast('This item is currently unavailable'); return; }
    const variation = window.shopUI.selectedVariation || '';
    const cart = getCart();
    const existing = cart.find(c => c.pubId === pubId && (c.variation || '') === variation);
    if (existing) existing.qty += 1;
    else cart.push({
      pubId: prod.pubId, accountKey: prod.accountKey, shopSlug: prod.shopSlug, shopName: prod.shopName,
      sku: prod.sku, name: prod.name, brand: prod.brand, image: prod.image, variation,
      unitPrice: prod.discountPrice > 0 ? prod.discountPrice : prod.sellingPrice,
      currency: prod.currency || 'AED', qty: 1
    });
    saveCart(cart);
    window.showToast(`Added ${prod.name} to cart`);
    if (goCheckout) {
      window.shopUI.view = 'cart';
      renderShopView();
    } else {
      renderShopView();
    }
  };

  window.updateCartQty = function(idx, delta) {
    const cart = getCart();
    if (!cart[idx]) return;
    cart[idx].qty = Math.max(0, cart[idx].qty + delta);
    if (cart[idx].qty === 0) cart.splice(idx, 1);
    saveCart(cart);
    renderShopView();
  };

  window.openPayPalCheckoutModal = function(orderId, amount, cur, sellerName, env) {
    window.openModalHTML(`
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong class="font-display">PayPal &amp; Card Checkout</strong>
        <button class="btn-outline" onclick="closeModal()">${safeIco('close', 14)}</button>
      </div>
      <div class="card" style="background:var(--bg-elevated);font-size:12.5px;display:flex;flex-direction:column;gap:4px;">
        <div><strong>Order Ref:</strong> ${orderId}</div>
        <div><strong>Seller:</strong> ${sellerName}</div>
        <div><strong>Amount:</strong> <span class="text-gold font-display">${fmtPrice(amount, cur)}</span></div>
        <div><strong>Environment:</strong> ${String(env || 'sandbox').toUpperCase()}</div>
      </div>
      <div class="text-muted" style="font-size:12px;">Orders remain <strong>Pending Verification</strong> until payment authorization is confirmed. Choose an outcome below:</div>
      <div style="display:flex;flex-direction:column;gap:8px;">
        <button class="btn-primary w-full" onclick="finalizePayPalOrderStatus('${orderId}', 'Paid')">Confirm PayPal / Card Payment</button>
        <button class="btn-outline w-full" onclick="finalizePayPalOrderStatus('${orderId}', 'Failed')">Simulate Payment Failed</button>
        <button class="btn-outline btn-danger-outline w-full" onclick="finalizePayPalOrderStatus('${orderId}', 'Cancelled')">Cancel Payment</button>
      </div>
    `);
  };

  window.finalizePayPalOrderStatus = function(orderId, newStatus) {
    const orders = getCustomerOrders();
    const ord = orders.find(o => o.id === orderId);
    if (ord) {
      ord.paymentStatus = newStatus;
      ord.paymentVerifiedAt = new Date().toISOString();
      saveCustomerOrders(orders);
    }
    const st = (typeof erp !== 'undefined' ? erp : window.erp);
    if (st && Array.isArray(st.sales) && ord) {
      const sale = st.sales.find(s => s.id === ord.invoiceId);
      if (sale) {
        sale.status = newStatus;
        if (newStatus === 'Paid') sale.amountPaid = Number(sale.totalAmount || 0);
        window.saveERP();
      }
    }
    window.closeModal();
    window.showToast(`Payment status updated: ${newStatus}`);
    renderShopView();
  };

  window.submitMarketplaceCheckout = async function() {
    if (_checkoutInFlight) return;
    const cart = getCart();
    if (!cart.length) return;
    const name = (document.getElementById('chkName')?.value || '').trim();
    const phone = (document.getElementById('chkPhone')?.value || '').trim();
    const addr = (document.getElementById('chkAddr')?.value || '').trim();
    const method = document.getElementById('chkMethod')?.value || 'COD';
    if (!name || !phone || !addr) { window.showToast('Enter delivery name, phone & address'); return; }

    _checkoutInFlight = true;
    try {
      const u = window.currentUser ? window.currentUser() : null;
      const buyerUid = (u && u.id) || 'guest_' + Date.now();
      const bySeller = {};
      cart.forEach(item => {
        if (!bySeller[item.accountKey]) bySeller[item.accountKey] = [];
        bySeller[item.accountKey].push(item);
      });

      const orders = getCustomerOrders();
      let lastPayPalOrder = null;

      for (const sellerKey of Object.keys(bySeller)) {
        const items = bySeller[sellerKey];
        const totalAmount = items.reduce((s, i) => s + i.unitPrice * i.qty, 0);
        const orderId = 'ORD-' + Date.now().toString(36).toUpperCase();
        const invoiceId = 'INV-' + Date.now().toString().slice(-6);
        const isPayPal = method === 'PayPal' || method === 'PayPal Card';
        const order = {
          id: orderId,
          invoiceId,
          date: new Date().toISOString(),
          sellerAccountKey: sellerKey,
          shopName: items[0].shopName,
          buyerUid,
          buyerName: name,
          buyerPhone: phone,
          deliveryAddress: addr,
          paymentMethod: method,
          paymentProvider: isPayPal ? 'PayPal' : 'COD',
          paymentStatus: isPayPal ? 'Pending Verification' : 'COD',
          totalAmount,
          currency: items[0].currency || 'AED',
          items
        };

        const st = (typeof erp !== 'undefined' ? erp : window.erp);
        const stAk = st ? resolveAccountKey(st) : '';
        if (window.commitMarketplaceOrderCloud && window._fbSyncState && window._fbSyncState.hasCloud) {
          const res = await window.commitMarketplaceOrderCloud(order, sellerKey, items);
          if (!res.ok) {
            window.showToast(res.error || 'Order failed — stock may have changed');
            return;
          }
        } else if (st && stAk === sellerKey) {
          items.forEach(it => {
            const p = st.products.find(x => x.sku === it.sku);
            if (p) {
              const brId = Object.keys(p.branchStock || {})[0] || 'BR-01';
              p.branchStock[brId] = Math.max(0, Number(p.branchStock[brId] || 0) - it.qty);
              p.totalSold = Number(p.totalSold || 0) + it.qty;
              it.unitCost = Number(p.purchasePrice || 0);
            }
          });
          st.sales.unshift({
            id: invoiceId, date: window.todayDate ? window.todayDate() : new Date().toLocaleDateString('en-CA'), time: new Date().toTimeString().slice(0, 5),
            branchId: st.branches[0]?.id || 'BR-01', channel: 'Online', customerId: buyerUid, customerName: name,
            salesperson: '24buy7.org Shop', method, totalAmount, amountPaid: 0, discount: 0, tax: 0, status: order.paymentStatus, items
          });
          window.saveERP();
          window.syncSellerMarketplace(st);
        }

        if (st && stAk && stAk !== sellerKey) {
          items.forEach(it => {
            st.purchases.unshift({
              id: 'PUR-' + Date.now().toString().slice(-5), date: window.nowStr(),
              supplierId: sellerKey, supplierName: it.shopName, branchId: st.branches[0]?.id || 'BR-01',
              sku: it.sku, productName: it.name, qty: it.qty, unitCost: it.unitPrice,
              totalCost: it.unitPrice * it.qty, amountPaid: 0, method, status: order.paymentStatus, notes: `Marketplace ${orderId}`
            });
          });
          window.saveERP();
        }

        const sellerShop = window.shopUI.shops.find(s => s.accountKey === sellerKey);
        if (sellerShop) sellerShop.ordersCount = Number(sellerShop.ordersCount || 0) + 1;

        orders.unshift(order);
        if (isPayPal) lastPayPalOrder = { order, sellerShop };
      }

      saveCustomerOrders(orders);
      saveCart([]);
      window.showToast('Order placed! Inventory & seller records updated.');
      window.shopUI.view = 'orders';
      renderShopView();

      if (lastPayPalOrder) {
        const o = lastPayPalOrder.order;
        window.openPayPalCheckoutModal(o.id, o.totalAmount, o.currency, o.shopName, lastPayPalOrder.sellerShop?.paypalEnv || 'sandbox');
      }
    } finally {
      _checkoutInFlight = false;
    }
  };

  window.renderShopView = function() {
    window.initMarketplaceRealtime();
    const container = document.getElementById('erpContent');
    if (!container) return;
    const nextHtml = `<div class="shop-shell">${window.renderShopModule()}</div>`;
    if (container._lastShopHtml === nextHtml && container.firstElementChild && container.firstElementChild.classList.contains('shop-shell')) {
      return;
    }
    const activeEl = document.activeElement;
    const activeId = (activeEl && container.contains(activeEl) && activeEl.id) ? activeEl.id : null;
    const selStart = (activeId && typeof activeEl.selectionStart === 'number') ? activeEl.selectionStart : null;
    const selEnd = (activeId && typeof activeEl.selectionEnd === 'number') ? activeEl.selectionEnd : null;
    container._lastShopHtml = nextHtml;
    container.innerHTML = nextHtml;
    if (activeId) {
      const nextEl = document.getElementById(activeId);
      if (nextEl && typeof nextEl.focus === 'function') {
        nextEl.focus({ preventScroll: true });
        if (selStart !== null && typeof nextEl.setSelectionRange === 'function') {
          try { nextEl.setSelectionRange(selStart, selEnd); } catch (_) {}
        }
      }
    }
  };

  window.renderShopModule = function() {
    window.initMarketplaceRealtime();
    const ui = window.shopUI;
    const cart = getCart();
    const cartCount = cart.reduce((s, i) => s + i.qty, 0);
    const following = getFollowingSlugs();
    const savedIds = getSavedPubIds();
    const prefs = getShopPrefs();
    const isGuest = Boolean(window._publicGuestMode);

    const topNavBar = `
      <div class="card shop-topbar">
        <div class="shop-topbar-pills">
          <button class="chip ${ui.view==='discover'?'active':''}" onclick="shopUI.view='discover'; if(location.hash!=='#/shop') history.replaceState(null,'','#/shop'); renderShopView()">Discover</button>
          <button class="chip ${ui.view==='following'?'active':''}" onclick="shopUI.view='following'; renderShopView()">Following${following.length ? ` (${following.length})` : ''}</button>
          <button class="chip ${ui.view==='orders'?'active':''}" onclick="shopUI.view='orders'; renderShopView()">Orders</button>
          ${!isGuest ? `<button class="chip ${ui.view==='profile'?'active':''}" onclick="openMyPublicShop()">My Shop</button>` : `<button class="chip" onclick="exitPublicGuestToAuth()">Sign In</button>`}
        </div>
        <button class="btn-outline shop-cart-btn" onclick="shopUI.view='cart'; renderShopView()">${safeIco('cart', 14)}<span>${cartCount}</span></button>
      </div>
    `;

    // 1. COMPLETE PRODUCT DETAIL PAGE
    if (ui.view === 'product') {
      const p = ui.products.find(x => x.pubId === ui.activePubId);
      if (!p) { ui.view = 'discover'; return window.renderShopModule(); }
      const s = ui.shops.find(x => x.slug === p.shopSlug) || { slug: p.shopSlug, shopName: p.shopName, username: p.shopUsername, logo: p.shopLogo };
      const price = p.discountPrice > 0 ? p.discountPrice : p.sellingPrice;
      const discountPct = (p.discountPrice > 0 && p.sellingPrice > p.discountPrice) ? Math.round((1 - p.discountPrice / p.sellingPrice) * 100) : 0;
      const gallery = Array.isArray(p.gallery) && p.gallery.length ? p.gallery : [p.image || window.FALLBACK_IMG];
      const mainImg = gallery[ui.activeImgIdx] || gallery[0];
      const isFol = following.includes(p.shopSlug);
      const isSaved = savedIds.includes(p.pubId);

      return topNavBar + `
        <div class="card" style="display:flex;flex-direction:column;gap:12px;">
          <button class="btn-ghost" style="align-self:flex-start;padding:0;min-height:24px;" onclick="shopUI.view='discover'; renderShopView()">← Back to Discover</button>

          <div class="shop-card-img-wrap" style="border-radius:14px;">
            <img src="${mainImg}" alt="${p.name}" class="shop-card-img" />
            ${discountPct > 0 ? `<span class="badge badge-gold" style="position:absolute;top:8px;right:8px;">-${discountPct}% OFF</span>` : ''}
          </div>
          ${gallery.length > 1 ? `
            <div style="display:flex;gap:6px;overflow-x:auto;">
              ${gallery.map((g, i) => `<img src="${g}" class="thumb-sm" style="cursor:pointer;border:2px solid ${i===ui.activeImgIdx?'var(--gold)':'transparent'};" onclick="shopUI.activeImgIdx=${i}; renderShopView()" />`).join('')}
            </div>
          ` : ''}

          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;">
            <div>
              <h2 class="font-display" style="margin:0;font-size:19px;">${p.name}</h2>
              <div class="text-muted">${p.category}${p.brand ? ' • ' + p.brand : ''}</div>
            </div>
            <div style="text-align:right;">
              <div class="font-display text-gold tabular" style="font-size:20px;font-weight:800;">${fmtPrice(price, p.currency)}</div>
              ${p.discountPrice > 0 ? `<div class="text-muted" style="text-decoration:line-through;">${fmtPrice(p.sellingPrice, p.currency)}</div>` : ''}
            </div>
          </div>

          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            <span class="badge ${p.inStock ? 'badge-green' : 'badge-red'}">${p.inStock ? 'In Stock' : 'Currently Unavailable'}</span>
            <button class="btn-outline" style="min-height:26px;padding:2px 10px;font-size:11px;" onclick="toggleSaveProduct('${p.pubId}')">${isSaved ? 'Saved' : 'Save to Wishlist'}</button>
          </div>

          ${p.variations && p.variations.length ? `
            <div>
              <label class="field-label">Select Variation</label>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                ${p.variations.map(v => `<button class="chip ${ui.selectedVariation===v?'active':''}" onclick="shopUI.selectedVariation='${v}'; renderShopView()">${v}</button>`).join('')}
              </div>
            </div>
          ` : ''}

          <div style="font-size:13px;line-height:1.5;">${p.description || 'Verified product on 24buy7.org Marketplace.'}</div>

          <div class="card" style="background:var(--bg-elevated);padding:10px 12px;display:flex;flex-direction:column;gap:4px;font-size:12px;">
            <div><strong>Specifications:</strong> SKU ${p.sku}${p.brand ? ' • Brand: ' + p.brand : ''} • Category: ${p.category}</div>
            <div><strong>Delivery &amp; Collection:</strong> ${p.deliveryInfo || 'Standard delivery & shop pickup available'}</div>
          </div>

          <div class="card" style="background:var(--bg-elevated);padding:10px 12px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;cursor:pointer;" onclick="openShopProfile('${p.shopSlug}')">
            <div style="display:flex;align-items:center;gap:10px;min-width:0;">
              <img src="${s.logo || window.FALLBACK_IMG}" class="bx-avatar" />
              <div style="min-width:0;">
                <div style="font-weight:700;font-size:13px;">${s.shopName}</div>
                <div class="text-muted" style="font-size:11.5px;">${s.username}${s.location ? ' • ' + s.location : ''}</div>
              </div>
            </div>
            <div style="display:flex;gap:6px;" onclick="event.stopPropagation()">
              <button class="btn-outline" style="min-height:28px;padding:3px 9px;font-size:11px;" onclick="openShopProfile('${p.shopSlug}')">View Shop</button>
              <button class="${isFol ? 'btn-outline' : 'btn-primary'}" style="min-height:28px;padding:3px 9px;font-size:11px;" onclick="toggleFollowShop('${p.shopSlug}')">${isFol ? 'Following' : 'Follow'}</button>
            </div>
          </div>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <button class="btn-primary" onclick="addToShopCart('${p.pubId}', true)" ${p.inStock ? '' : 'disabled'}>Buy Now</button>
            <button class="btn-outline" onclick="addToShopCart('${p.pubId}', false)" ${p.inStock ? '' : 'disabled'}>Add to Cart</button>
          </div>
          ${(() => {
            const prodWaUrl = window.buildProductWhatsAppUrl(p, s, ui.selectedVariation);
            return prodWaUrl ? `
              <a class="btn-outline w-full" style="display:inline-flex;align-items:center;justify-content:center;gap:6px;text-decoration:none;border-color:var(--green);color:var(--green);" href="${prodWaUrl}" target="_blank" rel="noopener">${safeIco('message', 14)}<span>Chat on WhatsApp about this product</span></a>
            ` : '';
          })()}
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <button class="btn-outline" onclick="openContactShopModal('${p.shopSlug}')">Contact Seller</button>
            <button class="btn-outline" onclick="sharePublicLink('#/shop/${p.shopSlug}', '${p.name}')">Share Product</button>
          </div>
        </div>
      `;
    }

    // 2. INDIVIDUAL SHOP PROFILE (Instagram-inspired)
    if (ui.view === 'profile') {
      const s = ui.shops.find(x => x.slug === ui.activeSlug) || {
        slug: ui.activeSlug, shopName: ui.activeSlug, sellerName: ui.activeSlug, username: '@' + ui.activeSlug, bio: 'Public Shop on 24buy7.org',
        category: 'Retail', location: '', logo: window.FALLBACK_IMG, followersCount: 0, publishedCount: 0, verified: false
      };
      const allShopProds = ui.products.filter(p => p.shopSlug === s.slug);
      const shopCats = [...new Set(allShopProds.map(p => p.category).filter(Boolean))];
      const shopProds = ui.shopCatFilter === 'ALL' ? allShopProds : allShopProds.filter(p => p.category === ui.shopCatFilter);
      const isFol = following.includes(s.slug);
      const st = (typeof erp !== 'undefined' ? erp : window.erp);
      const isOwnShop = st && resolveAccountKey(st) === s.accountKey;

      return topNavBar + `
        <div class="card shop-profile-head">
          <div class="shop-profile-top">
            <img src="${s.logo || window.FALLBACK_IMG}" alt="${s.shopName}" class="shop-avatar-lg" />
            <div class="shop-stats">
              <div><div class="shop-stat-num tabular">${allShopProds.length}</div><div class="shop-stat-lbl">Products</div></div>
              <div><div class="shop-stat-num tabular">${Number(s.followersCount || 0)}</div><div class="shop-stat-lbl">Followers</div></div>
            </div>
          </div>
          <div>
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
              <div class="font-display" style="font-size:17px;font-weight:800;">${s.shopName}</div>
              ${s.verified ? `<span class="badge badge-gold">Verified</span>` : ''}
              ${s.paypalConnected ? `<span class="badge badge-green">PayPal</span>` : ''}
            </div>
            <div class="text-muted">${s.sellerName && s.sellerName !== s.shopName ? s.sellerName + ' • ' : ''}${s.username} • ${s.category}${s.location ? ' • ' + s.location : ''}</div>
            <div style="font-size:12.5px;margin-top:4px;">${s.bio || ''}</div>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr auto;gap:8px;">
            <button class="${isFol ? 'btn-outline' : 'btn-primary'}" onclick="toggleFollowShop('${s.slug}')">${isFol ? 'Following' : 'Follow'}</button>
            <button class="btn-outline" onclick="openContactShopModal('${s.slug}')">Contact</button>
            <button class="btn-outline" onclick="sharePublicLink('#/shop/${s.slug}', '${s.shopName}')">Share</button>
          </div>
          ${isOwnShop ? `<button class="btn-ghost" style="align-self:flex-start;padding:0;min-height:22px;color:var(--gold);font-size:12px;" onclick="navigate('settings')">Edit Shop Profile &amp; PayPal Settings →</button>` : ''}
        </div>

        ${shopCats.length > 1 ? `
          <div class="rep-chip-row">
            <button class="chip ${ui.shopCatFilter==='ALL'?'active':''}" onclick="shopUI.shopCatFilter='ALL'; renderShopView()">All (${allShopProds.length})</button>
            ${shopCats.map(c => `<button class="chip ${ui.shopCatFilter===c?'active':''}" onclick="shopUI.shopCatFilter='${c}'; renderShopView()">${c}</button>`).join('')}
          </div>
        ` : ''}

        ${shopProds.length === 0 ? `<div class="card text-muted" style="text-align:center;padding:24px;">No published products in this shop yet.</div>` : `
          <div class="shop-grid">
            ${shopProds.map(p => `
              <div class="shop-card" onclick="openPublicProduct('${p.pubId}')">
                <div class="shop-card-img-wrap">
                  <img src="${p.image || window.FALLBACK_IMG}" alt="${p.name}" class="shop-card-img" loading="lazy" />
                  ${p.discountPrice > 0 ? `<span class="badge badge-gold" style="position:absolute;top:6px;right:6px;">Sale</span>` : ''}
                  ${!p.inStock ? `<span class="badge badge-red" style="position:absolute;top:6px;left:6px;">Unavailable</span>` : ''}
                </div>
                <div class="shop-card-body">
                  <div class="shop-card-title">${p.name}</div>
                  <div class="font-display text-gold tabular" style="font-weight:700;font-size:13px;">${fmtPrice(p.discountPrice > 0 ? p.discountPrice : p.sellingPrice, p.currency)}</div>
                </div>
              </div>
            `).join('')}
          </div>
        `}
      `;
    }

    // 3. CART & MODULAR PAYPAL / COD CHECKOUT
    if (ui.view === 'cart') {
      const total = cart.reduce((s, i) => s + i.unitPrice * i.qty, 0);
      const sellersInCart = [...new Set(cart.map(c => c.accountKey))];
      const allPayPalReady = sellersInCart.every(ak => {
        const sh = ui.shops.find(x => x.accountKey === ak);
        return sh && sh.paypalConnected;
      });
      return topNavBar + `
        <div class="card" style="display:flex;flex-direction:column;gap:12px;">
          <h2 class="card-title">Shopping Cart (${cartCount})</h2>
          ${cart.length === 0 ? `<div class="text-muted">Your cart is empty. Browse sellers and products in Discover.</div>` : `
            ${cart.map((c, idx) => `
              <div class="bx-item-card">
                <div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1;">
                  <img src="${c.image || window.FALLBACK_IMG}" class="thumb-sm" />
                  <div style="min-width:0;">
                    <div style="font-weight:600;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${c.name}${c.variation ? ` (${c.variation})` : ''}</div>
                    <div class="text-muted">${c.shopName} • ${fmtPrice(c.unitPrice, c.currency)}</div>
                  </div>
                </div>
                <div style="display:flex;align-items:center;gap:6px;">
                  <button class="btn-outline" style="min-height:28px;padding:2px 8px;" onclick="updateCartQty(${idx}, -1)">-</button>
                  <strong class="tabular">${c.qty}</strong>
                  <button class="btn-outline" style="min-height:28px;padding:2px 8px;" onclick="updateCartQty(${idx}, 1)">+</button>
                </div>
              </div>
            `).join('')}
            <div style="display:flex;justify-content:space-between;font-size:15px;font-weight:700;padding-top:6px;border-top:1px solid var(--border);">
              <span>Order Total</span>
              <span class="text-gold tabular">${fmtPrice(total, cart[0]?.currency || 'AED')}</span>
            </div>
            <div><label class="field-label">Full Name</label><input id="chkName" class="input" placeholder="Recipient name" /></div>
            <div><label class="field-label">Phone / WhatsApp</label><input id="chkPhone" class="input" placeholder="+971..." /></div>
            <div><label class="field-label">Delivery Address</label><input id="chkAddr" class="input" placeholder="Building, Street, City" /></div>
            <div>
              <label class="field-label">Payment Method</label>
              <select id="chkMethod" class="select">
                ${allPayPalReady ? `
                  <option value="PayPal">PayPal Account</option>
                  <option value="PayPal Card">Debit / Credit Card (via PayPal)</option>
                ` : `<option value="PayPal">PayPal (Verification Required / Sandbox)</option>`}
                <option value="COD">Cash on Delivery (COD)</option>
              </select>
              <div class="text-muted" style="font-size:11px;margin-top:4px;">Direct Bank Card Settlement: Modular provider slot ready (not yet configured).</div>
            </div>
            <button class="btn-primary w-full" onclick="submitMarketplaceCheckout()">Place Order</button>
          `}
        </div>
      `;
    }

    // 4. MY ORDERS
    if (ui.view === 'orders') {
      const orders = getCustomerOrders();
      return topNavBar + `
        <div class="card">
          <h2 class="card-title">My Marketplace Orders (${orders.length})</h2>
          ${orders.length === 0 ? `<div class="text-muted" style="margin-top:8px;">No orders placed yet.</div>` : `
            <div style="display:flex;flex-direction:column;gap:8px;margin-top:10px;">
              ${orders.map(o => `
                <div class="bx-item-card" style="flex-direction:column;align-items:stretch;gap:6px;">
                  <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
                    <div>
                      <strong>${o.id}</strong> <span class="badge ${o.paymentStatus==='Paid'?'badge-green':(o.paymentStatus==='Failed'||o.paymentStatus==='Cancelled'?'badge-red':'badge-gold')}">${o.paymentStatus}</span>
                      <div class="text-muted">${o.shopName} • ${o.items.length} item(s)</div>
                      <div class="text-muted">${o.date.slice(0, 10)} • ${o.paymentMethod}</div>
                    </div>
                    <div class="font-display text-gold tabular" style="font-weight:700;">${fmtPrice(o.totalAmount, o.currency)}</div>
                  </div>
                  ${o.paymentStatus === 'Pending Verification' ? `
                    <button class="btn-outline" style="min-height:28px;padding:3px 10px;font-size:11px;" onclick="openPayPalCheckoutModal('${o.id}', ${o.totalAmount}, '${o.currency}', '${o.shopName.replace(/'/g, '')}', 'sandbox')">Complete / Verify PayPal Payment</button>
                  ` : ''}
                </div>
              `).join('')}
            </div>
          `}
        </div>
      `;
    }

    // 5. FOLLOWING SELLERS & FEED
    if (ui.view === 'following') {
      const folShops = ui.shops.filter(s => following.includes(s.slug));
      const folProducts = ui.products.filter(p => following.includes(p.shopSlug))
        .sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')));
      const notifyOn = prefs.notifyFollowedUpdates !== false;

      return topNavBar + `
        <div class="card" style="display:flex;flex-direction:column;gap:10px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <h2 class="card-title">Followed Sellers (${folShops.length})</h2>
            <label style="display:inline-flex;align-items:center;gap:6px;font-size:11.5px;cursor:pointer;">
              <input type="checkbox" ${notifyOn ? 'checked' : ''} onchange="toggleFollowNotifyPref(this.checked)" />
              <span>Notify on new products</span>
            </label>
          </div>
          ${folShops.length === 0 ? `<div class="text-muted">You are not following any sellers yet. Discover sellers in the Discover tab.</div>` : `
            <div style="display:flex;flex-direction:column;gap:8px;">
              ${folShops.map(s => `
                <div class="bx-item-card" style="cursor:pointer;" onclick="openShopProfile('${s.slug}')">
                  <div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1;">
                    <img src="${s.logo || window.FALLBACK_IMG}" class="bx-avatar" />
                    <div style="min-width:0;">
                      <strong style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${s.shopName}</strong>
                      <div class="text-muted">${s.username} • ${s.publishedCount || 0} products</div>
                    </div>
                  </div>
                  <div style="display:flex;gap:6px;" onclick="event.stopPropagation()">
                    <button class="btn-outline" style="min-height:28px;padding:3px 9px;font-size:11px;" onclick="openShopProfile('${s.slug}')">Visit</button>
                    <button class="btn-outline" style="min-height:28px;padding:3px 9px;font-size:11px;" onclick="toggleFollowShop('${s.slug}')">Unfollow</button>
                  </div>
                </div>
              `).join('')}
            </div>
          `}
        </div>

        ${folProducts.length > 0 ? `
          <div class="card">
            <h2 class="card-title" style="margin-bottom:8px;">Latest from Followed Sellers (${folProducts.length})</h2>
            <div class="shop-grid">
              ${folProducts.slice(0, 12).map(p => `
                <div class="shop-card" onclick="openPublicProduct('${p.pubId}')">
                  <div class="shop-card-img-wrap">
                    <img src="${p.image || window.FALLBACK_IMG}" alt="${p.name}" class="shop-card-img" loading="lazy" />
                  </div>
                  <div class="shop-card-body">
                    <div class="shop-card-title">${p.name}</div>
                    <div class="shop-card-seller" onclick="event.stopPropagation(); openShopProfile('${p.shopSlug}')">${p.shopName}</div>
                    <div class="font-display text-gold tabular" style="font-weight:700;font-size:13px;">${fmtPrice(p.discountPrice > 0 ? p.discountPrice : p.sellingPrice, p.currency)}</div>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        ` : ''}
      `;
    }

    // 6. MAIN DISCOVERY MARKETPLACE (Seller-First + Balanced Product Discovery)
    const q = (ui.search || '').toLowerCase();
    const cats = [...new Set([...ui.shops.map(s => s.category), ...ui.products.map(p => p.category)].filter(Boolean))];

    // Filter & rank real sellers
    let sellersList = ui.shops.filter(s => {
      if (ui.category !== 'ALL' && s.category !== ui.category) return false;
      if (q && !`${s.shopName} ${s.sellerName || ''} ${s.username} ${s.category} ${s.location || ''} ${s.bio || ''}`.toLowerCase().includes(q)) return false;
      return true;
    }).map(s => ({ ...s, _score: scoreSeller(s, ui.products) }));

    if (ui.sellerSection === 'new') {
      sellersList.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    } else if (ui.sellerSection === 'popular') {
      sellersList.sort((a, b) => Number(b.followersCount || 0) - Number(a.followersCount || 0));
    } else {
      sellersList.sort((a, b) => b._score - a._score);
    }

    // Filter & sort real products
    let prodList = ui.products.filter(p => {
      if (ui.category !== 'ALL' && p.category !== ui.category) return false;
      if (ui.inStockOnly && !p.inStock) return false;
      const eff = p.discountPrice > 0 ? p.discountPrice : p.sellingPrice;
      if (ui.minPrice !== '' && eff < Number(ui.minPrice)) return false;
      if (ui.maxPrice !== '' && eff > Number(ui.maxPrice)) return false;
      if (ui.productSection === 'discounted' && !(p.discountPrice > 0 && p.discountPrice < p.sellingPrice)) return false;
      if (ui.productSection === 'followed' && !following.includes(p.shopSlug)) return false;
      if (q && !`${p.name} ${p.category} ${p.shopName} ${p.shopUsername} ${p.brand}`.toLowerCase().includes(q)) return false;
      return true;
    });
    if (ui.sort === 'price_asc') prodList.sort((a, b) => a.sellingPrice - b.sellingPrice);
    else if (ui.sort === 'price_desc') prodList.sort((a, b) => b.sellingPrice - a.sellingPrice);
    else if (ui.productSection === 'trending') prodList.sort((a, b) => Number(b.viewsCount || 0) - Number(a.viewsCount || 0));
    else prodList.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

    const visibleProds = prodList.slice(0, ui.pageLimit || 12);
    const hasMoreProds = prodList.length > visibleProds.length;

    return topNavBar + `
      <div class="card" style="display:flex;flex-direction:column;gap:10px;">
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
          <button class="${ui.discoverTab==='products'?'btn-primary':'btn-outline'}" onclick="shopUI.discoverTab='products'; shopUI.pageLimit=12; renderShopView()">Products (${prodList.length})</button>
          <button class="${ui.discoverTab==='sellers'?'btn-primary':'btn-outline'}" onclick="shopUI.discoverTab='sellers'; renderShopView()">Sellers &amp; Shops (${sellersList.length})</button>
        </div>

        <input id="shopSearchInput" class="input" placeholder="Search products, sellers, @usernames, categories..." value="${ui.search}" oninput="shopUI.search=this.value; shopUI.pageLimit=12; renderShopView()" />

        <div class="rep-chip-row">
          <button class="chip ${ui.category==='ALL'?'active':''}" onclick="shopUI.category='ALL'; shopUI.pageLimit=12; renderShopView()">All</button>
          ${cats.map(c => `<button class="chip ${ui.category===c?'active':''}" onclick="shopUI.category='${c}'; shopUI.pageLimit=12; renderShopView()">${c}</button>`).join('')}
        </div>

        ${ui.discoverTab === 'products' ? `
          <div class="rep-chip-row">
            <button class="chip ${ui.productSection==='all'?'active':''}" onclick="shopUI.productSection='all'; shopUI.pageLimit=12; renderShopView()">Recently Added</button>
            <button class="chip ${ui.productSection==='trending'?'active':''}" onclick="shopUI.productSection='trending'; shopUI.pageLimit=12; renderShopView()">Trending</button>
            <button class="chip ${ui.productSection==='discounted'?'active':''}" onclick="shopUI.productSection='discounted'; shopUI.pageLimit=12; renderShopView()">Discounted</button>
            <button class="chip ${ui.productSection==='followed'?'active':''}" onclick="shopUI.productSection='followed'; shopUI.pageLimit=12; renderShopView()">From Followed</button>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr auto;gap:6px;align-items:center;">
            <input id="shopMinPriceInput" class="input" type="number" placeholder="Min price" value="${ui.minPrice}" oninput="shopUI.minPrice=this.value; renderShopView()" />
            <input id="shopMaxPriceInput" class="input" type="number" placeholder="Max price" value="${ui.maxPrice}" oninput="shopUI.maxPrice=this.value; renderShopView()" />
            <select class="select select-compact" onchange="shopUI.sort=this.value; renderShopView()">
              <option value="newest" ${ui.sort==='newest'?'selected':''}>Newest</option>
              <option value="price_asc" ${ui.sort==='price_asc'?'selected':''}>Price: Low–High</option>
              <option value="price_desc" ${ui.sort==='price_desc'?'selected':''}>Price: High–Low</option>
            </select>
          </div>
        ` : `
          <div class="rep-chip-row">
            <button class="chip ${ui.sellerSection==='all'?'active':''}" onclick="shopUI.sellerSection='all'; renderShopView()">Recommended</button>
            <button class="chip ${ui.sellerSection==='trending'?'active':''}" onclick="shopUI.sellerSection='trending'; renderShopView()">Trending Sellers</button>
            <button class="chip ${ui.sellerSection==='new'?'active':''}" onclick="shopUI.sellerSection='new'; renderShopView()">New Sellers</button>
            <button class="chip ${ui.sellerSection==='popular'?'active':''}" onclick="shopUI.sellerSection='popular'; renderShopView()">Popular Shops</button>
          </div>
        `}
      </div>

      ${ui.discoverTab === 'products' ? `
        ${visibleProds.length === 0 ? `
          <div class="card text-muted" style="text-align:center;padding:28px 14px;">
            No published marketplace products match your filters.
            ${ui.search || ui.category !== 'ALL' ? `<div style="margin-top:10px;"><button class="btn-outline" onclick="shopUI.search=''; shopUI.category='ALL'; shopUI.minPrice=''; shopUI.maxPrice=''; renderShopView()">Reset Filters</button></div>` : ''}
          </div>
        ` : `
          <div class="shop-grid">
            ${visibleProds.map(p => `
              <div class="shop-card" onclick="openPublicProduct('${p.pubId}')">
                <div class="shop-card-img-wrap">
                  <img src="${p.image || window.FALLBACK_IMG}" alt="${p.name}" class="shop-card-img" loading="lazy" decoding="async" />
                  ${p.discountPrice > 0 ? `<span class="badge badge-gold" style="position:absolute;top:6px;right:6px;">Sale</span>` : ''}
                  ${!p.inStock ? `<span class="badge badge-red" style="position:absolute;top:6px;left:6px;">Out of Stock</span>` : ''}
                </div>
                <div class="shop-card-body">
                  <div class="shop-card-title">${p.name}</div>
                  <div class="shop-card-seller" onclick="event.stopPropagation(); openShopProfile('${p.shopSlug}')">${p.shopName}</div>
                  <div class="font-display text-gold tabular" style="font-weight:700;font-size:13px;">${fmtPrice(p.discountPrice > 0 ? p.discountPrice : p.sellingPrice, p.currency)}</div>
                </div>
              </div>
            `).join('')}
          </div>
          ${hasMoreProds ? `
            <button class="btn-outline w-full" onclick="shopUI.pageLimit=(shopUI.pageLimit||12)+12; renderShopView()">Load More Products (${prodList.length - visibleProds.length} remaining)</button>
          ` : ''}
        `}

        ${sellersList.length > 0 ? `
          <div class="card" style="display:flex;flex-direction:column;gap:8px;margin-top:4px;">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <h2 class="card-title">Sellers &amp; Shops (${sellersList.length})</h2>
              <button class="btn-ghost" style="padding:0;min-height:24px;color:var(--gold);font-size:12px;" onclick="shopUI.discoverTab='sellers'; renderShopView()">View All →</button>
            </div>
            <div class="rep-chip-row">
              ${sellersList.slice(0, 8).map(s => `
                <button class="bx-item-card" style="flex:0 0 auto;min-width:170px;max-width:210px;padding:8px 10px;gap:8px;cursor:pointer;text-align:left;" onclick="openShopProfile('${s.slug}')">
                  <img src="${s.logo || window.FALLBACK_IMG}" alt="${s.shopName}" class="bx-avatar" style="width:36px;height:36px;" loading="lazy" />
                  <div style="min-width:0;flex:1;">
                    <div style="font-weight:700;font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${s.shopName}</div>
                    <div class="text-muted" style="font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${s.category} • ${Number(s.followersCount || 0)} followers</div>
                  </div>
                </button>
              `).join('')}
            </div>
          </div>
        ` : ''}
      ` : `
        ${sellersList.length === 0 ? `
          <div class="card text-muted" style="text-align:center;padding:28px 14px;">
            No active public sellers match your search yet.
          </div>
        ` : `
          <div style="display:flex;flex-direction:column;gap:10px;">
            ${sellersList.map(s => {
              const isFol = following.includes(s.slug);
              const shopProdCount = ui.products.filter(p => p.shopSlug === s.slug).length;
              return `
                <div class="card" style="display:flex;flex-direction:column;gap:10px;cursor:pointer;" onclick="openShopProfile('${s.slug}')">
                  <div style="display:flex;align-items:center;gap:12px;">
                    <img src="${s.logo || window.FALLBACK_IMG}" alt="${s.shopName}" class="bx-avatar" style="width:52px;height:52px;" loading="lazy" />
                    <div style="min-width:0;flex:1;">
                      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                        <strong class="font-display" style="font-size:15px;">${s.shopName}</strong>
                        ${s.verified ? `<span class="badge badge-gold">Verified</span>` : ''}
                      </div>
                      <div class="text-muted" style="font-size:12px;">${s.username} • ${s.category}${s.location ? ' • ' + s.location : ''}</div>
                      <div class="text-muted" style="font-size:11.5px;margin-top:2px;"><strong>${shopProdCount}</strong> products • <strong>${Number(s.followersCount || 0)}</strong> followers</div>
                    </div>
                  </div>
                  ${s.bio ? `<div style="font-size:12.5px;color:var(--text-secondary);">${s.bio}</div>` : ''}
                  <div style="display:grid;grid-template-columns:1fr 1fr auto;gap:6px;" onclick="event.stopPropagation()">
                    <button class="${isFol ? 'btn-outline' : 'btn-primary'}" style="min-height:34px;font-size:12px;" onclick="toggleFollowShop('${s.slug}')">${isFol ? 'Following' : 'Follow'}</button>
                    <button class="btn-outline" style="min-height:34px;font-size:12px;" onclick="openShopProfile('${s.slug}')">Visit Shop</button>
                    <button class="btn-outline" style="min-height:34px;font-size:12px;" onclick="openContactShopModal('${s.slug}')">Contact</button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        `}
      `}
    `;
  };

  // --- Universal Chat / Contact Us Page ---
  window.renderContactUsModule = function() {
    window.initMarketplaceRealtime();
    const st = (typeof erp !== 'undefined' ? erp : window.erp) || {};
    const s = st.settings || {};
    const u = window.currentUser ? window.currentUser() : null;
    const isAdmin = u && u.role === 'admin';
    const supportWa = s.publicWhatsApp || '';
    const supportMsg = `Hello ${s.businessName || '24buy7.org'} Support, I would like assistance with my account or order.`;
    const supportWaUrl = supportWa ? window.buildWhatsAppUrl(supportWa, supportMsg) : '';
    const waSellers = (window.shopUI.shops || []).filter(sh => sh.whatsappShopEnabled && sh.contactWhatsApp);

    return `
      <div class="card" style="display:flex;flex-direction:column;gap:12px;">
        <div class="card-header">
          <div>
            <h2 class="card-title">Contact Us &amp; WhatsApp Support</h2>
            <div class="text-muted">Direct WhatsApp communication for customers, sellers &amp; suppliers</div>
          </div>
          <span class="badge badge-green">WhatsApp</span>
        </div>

        <div class="card" style="background:var(--bg-elevated);font-size:12.5px;line-height:1.5;">
          Clicking a WhatsApp button opens WhatsApp or WhatsApp Web on your device with a pre-filled message that you can review before sending. Conversations take place directly in WhatsApp.
        </div>

        <div class="card" style="background:var(--bg-elevated);display:flex;flex-direction:column;gap:8px;">
          <div style="font-weight:700;font-size:14px;">${s.businessName || '24buy7.org'} Support</div>
          ${s.address ? `<div class="text-muted" style="font-size:12px;">Address: ${s.address}</div>` : ''}
          ${s.phone ? `<div class="text-muted" style="font-size:12px;">Phone: ${s.phone}</div>` : ''}
          ${s.adminEmail && !window.isMainOwnerEmail(s.adminEmail) ? `<div class="text-muted" style="font-size:12px;">Email: ${s.adminEmail}</div>` : ''}

          ${supportWaUrl ? `
            <a class="btn-primary w-full" style="display:inline-flex;align-items:center;justify-content:center;gap:6px;text-decoration:none;" href="${supportWaUrl}" target="_blank" rel="noopener">${safeIco('message', 15)}<span>Chat on WhatsApp (${supportWa})</span></a>
          ` : `
            <div class="text-muted" style="font-size:12px;">No support WhatsApp number is configured yet.</div>
            ${isAdmin ? `<button class="btn-outline w-full" onclick="navigate('settings')">Configure WhatsApp Number in Settings</button>` : ''}
          `}
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h2 class="card-title">Contact Marketplace Sellers (${waSellers.length})</h2></div>
        ${waSellers.length === 0 ? `<div class="text-muted">No sellers have published a public WhatsApp number yet.</div>` : `
          <div style="display:flex;flex-direction:column;gap:8px;">
            ${waSellers.map(sh => {
              const url = window.buildWhatsAppUrl(sh.contactWhatsApp, `Hello ${sh.shopName}, I found your shop on 24buy7.org and would like to know more about your products.`);
              return `
                <div class="bx-item-card">
                  <div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1;cursor:pointer;" onclick="openShopProfile('${sh.slug}'); navigate('shop');">
                    <img src="${sh.logo || window.FALLBACK_IMG}" class="bx-avatar" />
                    <div style="min-width:0;">
                      <strong style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${sh.shopName}</strong>
                      <div class="text-muted">${sh.username} • ${sh.category}</div>
                    </div>
                  </div>
                  <a class="btn-outline" style="min-height:30px;padding:4px 10px;font-size:11.5px;display:inline-flex;align-items:center;gap:5px;text-decoration:none;" href="${url}" target="_blank" rel="noopener">${safeIco('message', 13)}<span>WhatsApp</span></a>
                </div>
              `;
            }).join('')}
          </div>
        `}
      </div>
    `;
  };

  // Handle direct shareable URLs (#/shop/<slug> or #/user/<slug>)
  window.checkPublicShopHash = function() {
    const h = location.hash || '';
    const m = h.match(/^#\/(?:shop|user)\/([a-z0-9_-]+)/i);
    if (m) {
      const st = (typeof erp !== 'undefined' ? erp : window.erp);
      if (st && st.currentUserId) {
        window.shopUI.view = 'profile';
        window.shopUI.activeSlug = m[1];
        window.shopUI.shopCatFilter = 'ALL';
        if (st.activeNav !== 'shop') {
          st.activeNav = 'shop';
          if (window.renderApp) window.renderApp(false);
        } else {
          window.renderShopView();
        }
      } else {
        window.openPublicShopGuest(m[1]);
      }
      return true;
    }
    return false;
  };
  window.addEventListener('hashchange', window.checkPublicShopHash);
})();
