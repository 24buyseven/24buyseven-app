// 24BuySeven — Public Marketplace, Individual Shop Profiles (Instagram-inspired), Cart, Orders & PayPal Checkout
// Strictly separated from private business records (no purchasePrice, profits, exact stock counts, or internal ledgers).

(function() {
  const MKT_LOCAL_KEY = '24buyseven_public_marketplace_v1';
  const FOLLOW_LOCAL_KEY = '24buyseven_following_shops_v1';
  const ORDERS_LOCAL_KEY = '24buyseven_customer_orders_v1';
  const CART_LOCAL_KEY = '24buyseven_shop_cart_v1';

  window.shopUI = {
    view: 'discover', // 'discover' | 'profile' | 'product' | 'following' | 'orders' | 'cart'
    activeSlug: '',
    activePubId: '',
    search: '',
    category: 'ALL',
    sort: 'newest', // 'newest' | 'discounted' | 'price_asc' | 'price_desc'
    shops: [],
    products: []
  };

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
    const ak = resolveAccountKey(state);
    const slug = defaultSlugForState(state);
    const pubProds = (state.products || []).filter(p => p.publishedToShop !== false && p.status !== 'Inactive');
    const existing = window.shopUI.shops.find(x => x.slug === slug);
    return {
      slug,
      accountKey: ak,
      shopName: s.businessName || '24BuySeven Shop',
      username: '@' + slug,
      bio: s.tagline || 'Verified shop on 24BuySeven',
      category: s.shopCategory || (pubProds[0] && pubProds[0].category) || 'Retail',
      location: s.address || '',
      logo: s.logo || window.FALLBACK_IMG,
      contactPhone: s.publicPhone !== undefined ? s.publicPhone : (s.phone || ''),
      contactWhatsApp: s.publicWhatsApp || s.phone || '',
      contactEmail: s.publicEmail || '',
      paypalClientId: s.paypalClientId || '',
      publishedCount: pubProds.length,
      followersCount: existing ? Number(existing.followersCount || 0) : Number(s.followersCount || 0),
      updatedAt: new Date().toISOString()
    };
  };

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
          shopUsername: profile.username,
          shopLogo: profile.logo,
          sku: p.sku,
          name: p.name,
          brand: p.brand || '',
          category: p.category || 'General',
          description: p.description || '',
          image: p.image || window.FALLBACK_IMG,
          sellingPrice: Number(p.sellingPrice || 0),
          discountPrice: p.discountPrice ? Number(p.discountPrice) : 0,
          currency: (state.settings && state.settings.currency) || 'AED',
          inStock: avail > 0,
          createdAt: p.createdAt || new Date().toISOString(),
          updatedAt: p.updatedAt || new Date().toISOString()
        });
      } else {
        unpublishedSkus.push(p.sku);
      }
    });

    // Update local cross-tab store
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

    if (window.syncPublicShopAndProducts) {
      window.syncPublicShopAndProducts(profile, published, unpublishedSkus).catch(() => {});
    }
  };

  let _mktUnsub = null;
  window.initMarketplaceRealtime = function() {
    const loc = loadLocalMkt();
    window.shopUI.shops = loc.shops;
    window.shopUI.products = loc.products;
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
          const st = (typeof erp !== 'undefined' ? erp : window.erp);
          if (window._publicGuestMode || (st && st.activeNav === 'shop')) renderShopView();
        },
        (products) => {
          window.shopUI.products = products;
          saveLocalMkt(window.shopUI.shops, products);
          const st = (typeof erp !== 'undefined' ? erp : window.erp);
          if (window._publicGuestMode || (st && st.activeNav === 'shop')) renderShopView();
        }
      );
    }
  };

  function fmtPrice(amount, cur = 'AED') {
    return `${cur}\u00A0${Number(amount || 0).toLocaleString('en-AE', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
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
    document.getElementById('topbarStoreName').textContent = '24BuySeven Shop';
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
    window.navigate('shop');
  };

  window.openShopProfile = function(slug) {
    window.shopUI.view = 'profile';
    window.shopUI.activeSlug = slug;
    location.hash = `#/shop/${slug}`;
    renderShopView();
  };

  window.openPublicProduct = function(pubId) {
    window.shopUI.view = 'product';
    window.shopUI.activePubId = pubId;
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
    window.showToast(isFollowing ? 'Unfollowed shop' : 'Following shop!');
    renderShopView();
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

  window.openContactShopModal = function(slug) {
    const s = window.shopUI.shops.find(x => x.slug === slug);
    if (!s) return;
    const waNum = (s.contactWhatsApp || s.contactPhone || '').replace(/[^0-9]/g, '');
    window.openModalHTML(`
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong class="font-display">Contact ${s.shopName}</strong>
        <button class="btn-outline" onclick="closeModal()">✕</button>
      </div>
      <div class="text-muted">${s.username}${s.location ? ' • ' + s.location : ''}</div>
      <div style="display:flex;flex-direction:column;gap:8px;">
        ${waNum ? `<a class="btn-primary w-full" style="text-align:center;text-decoration:none;" href="https://wa.me/${waNum}" target="_blank" rel="noopener">Message on WhatsApp</a>` : ''}
        ${s.contactPhone ? `<a class="btn-outline w-full" style="text-align:center;text-decoration:none;" href="tel:${s.contactPhone}">Call ${s.contactPhone}</a>` : ''}
        ${s.contactEmail ? `<a class="btn-outline w-full" style="text-align:center;text-decoration:none;" href="mailto:${s.contactEmail}">Email ${s.contactEmail}</a>` : ''}
        ${(!waNum && !s.contactPhone && !s.contactEmail) ? `<div class="text-muted">This seller has not published contact methods yet.</div>` : ''}
      </div>
    `);
  };

  window.addToShopCart = function(pubId, goCheckout = false) {
    const prod = window.shopUI.products.find(p => p.pubId === pubId);
    if (!prod) return;
    if (!prod.inStock) { window.showToast('This item is currently unavailable'); return; }
    const cart = getCart();
    const existing = cart.find(c => c.pubId === pubId);
    if (existing) existing.qty += 1;
    else cart.push({
      pubId: prod.pubId, accountKey: prod.accountKey, shopSlug: prod.shopSlug, shopName: prod.shopName,
      sku: prod.sku, name: prod.name, brand: prod.brand, image: prod.image,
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

  window.submitMarketplaceCheckout = async function() {
    const cart = getCart();
    if (!cart.length) return;
    const name = (document.getElementById('chkName')?.value || '').trim();
    const phone = (document.getElementById('chkPhone')?.value || '').trim();
    const addr = (document.getElementById('chkAddr')?.value || '').trim();
    const method = document.getElementById('chkMethod')?.value || 'PayPal';
    if (!name || !phone || !addr) { window.showToast('Enter delivery name, phone & address'); return; }

    const u = window.currentUser ? window.currentUser() : null;
    const buyerUid = (u && u.id) || 'guest_' + Date.now();

    // Group by seller accountKey
    const bySeller = {};
    cart.forEach(item => {
      if (!bySeller[item.accountKey]) bySeller[item.accountKey] = [];
      bySeller[item.accountKey].push(item);
    });

    const orders = getCustomerOrders();
    for (const sellerKey of Object.keys(bySeller)) {
      const items = bySeller[sellerKey];
      const totalAmount = items.reduce((s, i) => s + i.unitPrice * i.qty, 0);
      const orderId = 'ORD-' + Date.now().toString(36).toUpperCase();
      const invoiceId = 'INV-' + Date.now().toString().slice(-6);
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
        paymentStatus: method === 'PayPal' ? 'Pending Verification' : 'COD',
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
        // Local same-session test fallback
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
          id: invoiceId, date: new Date().toISOString().slice(0, 10), time: new Date().toTimeString().slice(0, 5),
          branchId: st.branches[0]?.id || 'BR-01', channel: 'Online', customerId: buyerUid, customerName: name,
          salesperson: '24BuySeven Shop', method, totalAmount, amountPaid: 0, discount: 0, tax: 0, status: order.paymentStatus, items
        });
        window.saveERP();
        window.syncSellerMarketplace(st);
      }

      // If buyer is also a business seller, record as a Purchase in their workspace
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

      orders.unshift(order);
    }

    saveCustomerOrders(orders);
    saveCart([]);
    window.showToast('Order placed! Inventory & seller records updated.');
    window.shopUI.view = 'orders';
    renderShopView();
  };

  window.renderShopView = function() {
    window.initMarketplaceRealtime();
    const container = document.getElementById('erpContent');
    if (!container) return;
    container.innerHTML = window.renderShopModule();
  };

  window.renderShopModule = function() {
    window.initMarketplaceRealtime();
    const ui = window.shopUI;
    const cart = getCart();
    const cartCount = cart.reduce((s, i) => s + i.qty, 0);
    const following = getFollowingSlugs();
    const isGuest = Boolean(window._publicGuestMode);

    const topNavBar = `
      <div class="card" style="padding:10px 12px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button class="chip ${ui.view==='discover'?'active':''}" onclick="shopUI.view='discover'; location.hash='#/shop'; renderShopView()">Discover</button>
          <button class="chip ${ui.view==='following'?'active':''}" onclick="shopUI.view='following'; renderShopView()">Following (${following.length})</button>
          <button class="chip ${ui.view==='orders'?'active':''}" onclick="shopUI.view='orders'; renderShopView()">My Orders</button>
          ${!isGuest ? `<button class="chip" onclick="openMyPublicShop()">My Shop</button>` : `<button class="chip" onclick="exitPublicGuestToAuth()">Sign In</button>`}
        </div>
        <button class="btn-outline" style="min-height:32px;padding:4px 10px;font-size:12px;" onclick="shopUI.view='cart'; renderShopView()">🛒 Cart (${cartCount})</button>
      </div>
    `;

    // 1. PRODUCT DETAIL PAGE
    if (ui.view === 'product') {
      const p = ui.products.find(x => x.pubId === ui.activePubId);
      if (!p) { ui.view = 'discover'; return window.renderShopModule(); }
      const price = p.discountPrice > 0 ? p.discountPrice : p.sellingPrice;
      return topNavBar + `
        <div class="card" style="display:flex;flex-direction:column;gap:12px;">
          <button class="btn-ghost" style="align-self:flex-start;padding:0;min-height:24px;" onclick="openShopProfile('${p.shopSlug}')">← ${p.shopName} (${p.shopUsername})</button>
          <div class="shop-card-img-wrap" style="border-radius:14px;">
            <img src="${p.image || window.FALLBACK_IMG}" alt="${p.name}" class="shop-card-img" />
          </div>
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
          <div>
            <span class="badge ${p.inStock ? 'badge-green' : 'badge-red'}">${p.inStock ? 'In Stock' : 'Currently Unavailable'}</span>
          </div>
          <div style="font-size:13px;line-height:1.5;">${p.description || 'Verified product on 24BuySeven Marketplace.'}</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <button class="btn-primary" onclick="addToShopCart('${p.pubId}', true)" ${p.inStock ? '' : 'disabled'}>Buy Now</button>
            <button class="btn-outline" onclick="addToShopCart('${p.pubId}', false)" ${p.inStock ? '' : 'disabled'}>Add to Cart</button>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <button class="btn-outline" onclick="openContactShopModal('${p.shopSlug}')">Contact Seller</button>
            <button class="btn-outline" onclick="sharePublicLink('#/shop/${p.shopSlug}', '${p.name}')">Share</button>
          </div>
        </div>
      `;
    }

    // 2. INDIVIDUAL SHOP PROFILE (Instagram-inspired)
    if (ui.view === 'profile') {
      const s = ui.shops.find(x => x.slug === ui.activeSlug) || {
        slug: ui.activeSlug, shopName: ui.activeSlug, username: '@' + ui.activeSlug, bio: 'Public Shop on 24BuySeven',
        category: 'Retail', location: '', logo: window.FALLBACK_IMG, followersCount: 0, publishedCount: 0
      };
      const shopProds = ui.products.filter(p => p.shopSlug === s.slug);
      const isFol = following.includes(s.slug);
      return topNavBar + `
        <div class="card shop-profile-head">
          <div class="shop-profile-top">
            <img src="${s.logo || window.FALLBACK_IMG}" alt="${s.shopName}" class="shop-avatar-lg" />
            <div class="shop-stats">
              <div><div class="shop-stat-num tabular">${shopProds.length}</div><div class="shop-stat-lbl">Products</div></div>
              <div><div class="shop-stat-num tabular">${Number(s.followersCount || 0)}</div><div class="shop-stat-lbl">Followers</div></div>
            </div>
          </div>
          <div>
            <div class="font-display" style="font-size:17px;font-weight:800;">${s.shopName}</div>
            <div class="text-muted">${s.username} • ${s.category}${s.location ? ' • ' + s.location : ''}</div>
            <div style="font-size:12.5px;margin-top:4px;">${s.bio || ''}</div>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr auto;gap:8px;">
            <button class="${isFol ? 'btn-outline' : 'btn-primary'}" onclick="toggleFollowShop('${s.slug}')">${isFol ? 'Following ✓' : 'Follow'}</button>
            <button class="btn-outline" onclick="openContactShopModal('${s.slug}')">Contact</button>
            <button class="btn-outline" onclick="sharePublicLink('#/shop/${s.slug}', '${s.shopName}')">Share</button>
          </div>
        </div>

        ${shopProds.length === 0 ? `<div class="card text-muted" style="text-align:center;padding:24px;">No published products in this shop yet.</div>` : `
          <div class="shop-grid">
            ${shopProds.map(p => `
              <div class="shop-card" onclick="openPublicProduct('${p.pubId}')">
                <div class="shop-card-img-wrap">
                  <img src="${p.image || window.FALLBACK_IMG}" alt="${p.name}" class="shop-card-img" loading="lazy" />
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

    // 3. CART & PAYPAL CHECKOUT
    if (ui.view === 'cart') {
      const total = cart.reduce((s, i) => s + i.unitPrice * i.qty, 0);
      return topNavBar + `
        <div class="card" style="display:flex;flex-direction:column;gap:12px;">
          <h2 class="card-title">Shopping Cart (${cartCount})</h2>
          ${cart.length === 0 ? `<div class="text-muted">Your cart is empty. Browse products in Discover!</div>` : `
            ${cart.map((c, idx) => `
              <div class="bx-item-card">
                <div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1;">
                  <img src="${c.image || window.FALLBACK_IMG}" class="thumb-sm" />
                  <div style="min-width:0;">
                    <div style="font-weight:600;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${c.name}</div>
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
                <option value="PayPal">PayPal (Order &amp; PayPal Checkout)</option>
                <option value="COD">Cash on Delivery (COD)</option>
              </select>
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
                <div class="bx-item-card">
                  <div>
                    <div><span class="badge badge-gold">${o.id}</span> <span class="badge">${o.paymentStatus}</span></div>
                    <div style="font-weight:600;margin-top:4px;">${o.shopName} • ${o.items.length} item(s)</div>
                    <div class="text-muted">${o.date.slice(0,10)} • ${o.paymentMethod}</div>
                  </div>
                  <div class="font-display text-gold tabular" style="font-weight:700;">${fmtPrice(o.totalAmount, o.currency)}</div>
                </div>
              `).join('')}
            </div>
          `}
        </div>
      `;
    }

    // 5. FOLLOWING SHOPS
    if (ui.view === 'following') {
      const folShops = ui.shops.filter(s => following.includes(s.slug));
      return topNavBar + `
        <div class="card">
          <h2 class="card-title">Shops You Follow (${folShops.length})</h2>
          ${folShops.length === 0 ? `<div class="text-muted" style="margin-top:8px;">You are not following any shops yet.</div>` : `
            <div style="display:flex;flex-direction:column;gap:8px;margin-top:10px;">
              ${folShops.map(s => `
                <div class="bx-item-card" style="cursor:pointer;" onclick="openShopProfile('${s.slug}')">
                  <div style="display:flex;align-items:center;gap:10px;">
                    <img src="${s.logo || window.FALLBACK_IMG}" class="bx-avatar" />
                    <div><strong>${s.shopName}</strong><div class="text-muted">${s.username} • ${s.publishedCount} products</div></div>
                  </div>
                  <button class="btn-outline" onclick="event.stopPropagation(); openShopProfile('${s.slug}')">Visit</button>
                </div>
              `).join('')}
            </div>
          `}
        </div>
      `;
    }

    // 6. MAIN DISCOVERY MARKETPLACE
    const q = (ui.search || '').toLowerCase();
    const cats = [...new Set(ui.products.map(p => p.category).filter(Boolean))];
    let list = ui.products.filter(p => {
      if (ui.category !== 'ALL' && p.category !== ui.category) return false;
      if (ui.sort === 'discounted' && !(p.discountPrice > 0 && p.discountPrice < p.sellingPrice)) return false;
      if (q && !`${p.name} ${p.category} ${p.shopName} ${p.shopUsername} ${p.brand}`.toLowerCase().includes(q)) return false;
      return true;
    });
    if (ui.sort === 'price_asc') list.sort((a, b) => a.sellingPrice - b.sellingPrice);
    else if (ui.sort === 'price_desc') list.sort((a, b) => b.sellingPrice - a.sellingPrice);
    else list.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

    return topNavBar + `
      <div class="card" style="display:flex;flex-direction:column;gap:10px;">
        <input class="input" placeholder="Search products, shops, @usernames..." value="${ui.search}" oninput="shopUI.search=this.value; renderShopView()" />
        <div class="rep-chip-row">
          <button class="chip ${ui.category==='ALL'?'active':''}" onclick="shopUI.category='ALL'; renderShopView()">All</button>
          ${cats.map(c => `<button class="chip ${ui.category===c?'active':''}" onclick="shopUI.category='${c}'; renderShopView()">${c}</button>`).join('')}
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <span class="text-muted">${list.length} published product(s)</span>
          <select class="select select-compact" onchange="shopUI.sort=this.value; renderShopView()">
            <option value="newest" ${ui.sort==='newest'?'selected':''}>New Arrivals</option>
            <option value="discounted" ${ui.sort==='discounted'?'selected':''}>Discounted</option>
            <option value="price_asc" ${ui.sort==='price_asc'?'selected':''}>Price: Low–High</option>
            <option value="price_desc" ${ui.sort==='price_desc'?'selected':''}>Price: High–Low</option>
          </select>
        </div>
      </div>

      ${list.length === 0 ? `
        <div class="card text-muted" style="text-align:center;padding:28px 14px;">
          No published marketplace products yet. Sellers can publish products from <strong>Stock</strong> or <strong>Add → Edit</strong>.
        </div>
      ` : `
        <div class="shop-grid">
          ${list.map(p => `
            <div class="shop-card" onclick="openPublicProduct('${p.pubId}')">
              <div class="shop-card-img-wrap">
                <img src="${p.image || window.FALLBACK_IMG}" alt="${p.name}" class="shop-card-img" loading="lazy" />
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
      `}
    `;
  };

  // Handle direct shareable URLs (#/shop/<slug> or #/user/<slug>)
  window.checkPublicShopHash = function() {
    const h = location.hash || '';
    const m = h.match(/^#\/(?:shop|user)\/([a-z0-9_-]+)/i);
    if (m) {
      const st = (typeof erp !== 'undefined' ? erp : window.erp);
      if (st && st.currentUserId) {
        window.openShopProfile(m[1]);
        window.navigate('shop');
      } else {
        window.openPublicShopGuest(m[1]);
      }
      return true;
    }
    return false;
  };
  window.addEventListener('hashchange', window.checkPublicShopHash);
})();
