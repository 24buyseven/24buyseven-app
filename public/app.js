// 24 Buy Seven — Web & Mobile POS, Daily Sales & Inventory Logic

const STORAGE_KEY = '24buyseven_state_v1';
const FALLBACK_IMG = 'assets/app_icon_512x512.png';

const defaultProducts = [
  { sku: 'SKU-001', name: 'Classic Chronograph Watch', category: 'Watches', brand: 'TimeCraft', cost: 45, sell: 95, stock: 14, min: 5, variant: '42mm Steel', image: 'assets/products/chrono_watch.jpg' },
  { sku: 'SKU-002', name: 'Minimalist Leather Watch', category: 'Watches', brand: 'TimeCraft', cost: 30, sell: 68, stock: 3, min: 4, variant: 'Black Strap', image: 'assets/products/leather_watch.jpg' },
  { sku: 'SKU-003', name: 'Polarized Aviator Shades', category: 'Sunglasses & Optical', brand: 'SunLux', cost: 22, sell: 55, stock: 19, min: 5, variant: 'Gold Frame', image: 'assets/products/aviator_shades.jpg' },
  { sku: 'SKU-004', name: 'Oud Royale Eau de Parfum', category: 'Perfumes', brand: 'Al Noor', cost: 28, sell: 75, stock: 11, min: 4, variant: '100ml', image: 'assets/products/oud_perfume.jpg' },
  { sku: 'SKU-005', name: 'Sterling Curb Chain', category: 'Jewelry', brand: '247 Studio', cost: 35, sell: 85, stock: 0, min: 3, variant: '20 inch', image: 'assets/products/curb_chain.jpg' },
  { sku: 'SKU-006', name: 'Signature Watch & Eyewear Set', category: 'Accessories', brand: '247 Studio', cost: 52, sell: 105, stock: 8, min: 3, variant: 'Gift Box', image: 'assets/products/gift_set.jpg' }
];

const defaultState = {
  activeTab: 'report',
  activeChannelFilter: 'All', // All | Online | Offline
  salesFilter: 'All',
  salesSearch: '',
  stockFilter: 'All',
  stockCategory: 'All',
  stockSearch: '',
  chartMode: 'sales',
  addMode: 'sale',
  staffPermissions: {
    editStock: true,
    showProfit: true
  },
  products: defaultProducts,
  transactions: [
    { id: 'INV-2012', type: 'sale', date: '2026-12-11', time: '18:22', customer: 'Sarah Ahmed', channel: 'Online', method: 'COD', status: 'Unpaid', items: [{ sku: 'SKU-006', name: 'Signature Watch & Eyewear Set', qty: 2, sell: 105, cost: 52 }], discount: 0 },
    { id: 'INV-2011', type: 'sale', date: '2026-12-11', time: '16:40', customer: 'Omar Khan', channel: 'Offline', method: 'Card', status: 'Paid', items: [{ sku: 'SKU-001', name: 'Classic Chronograph Watch', qty: 1, sell: 95, cost: 45 }, { sku: 'SKU-003', name: 'Polarized Aviator Shades', qty: 1, sell: 55, cost: 22 }], discount: 10 },
    { id: 'EXP-104', type: 'expense', date: '2026-12-11', time: '14:10', category: 'Stall / Table Rental', description: 'Mall Kiosk Weekend Fee', amount: 120, channel: 'Offline', method: 'Cash' },
    { id: 'INV-2010', type: 'sale', date: '2026-12-10', time: '20:15', customer: 'Walk-in Customer', channel: 'Offline', method: 'Cash', status: 'Paid', items: [{ sku: 'SKU-004', name: 'Oud Royale Eau de Parfum', qty: 3, sell: 75, cost: 28 }], discount: 0 },
    { id: 'EXP-103', type: 'expense', date: '2026-12-10', time: '11:30', category: 'Marketing & Advertising', description: 'Live Commerce TikTok Boost', amount: 150, channel: 'Online', method: 'Card' },
    { id: 'INV-2009', type: 'sale', date: '2026-12-09', time: '19:05', customer: 'Layla Mansoor', channel: 'Online', method: 'Bank Transfer', status: 'Unpaid', items: [{ sku: 'SKU-002', name: 'Minimalist Leather Watch', qty: 2, sell: 68, cost: 30 }], discount: 0 },
    { id: 'INV-2008', type: 'sale', date: '2026-12-08', time: '15:50', customer: 'Tariq Ali', channel: 'Online', method: 'Card', status: 'Paid', items: [{ sku: 'SKU-005', name: 'Sterling Curb Chain', qty: 3, sell: 85, cost: 35 }], discount: 0 }
  ],
  cart: [{ sku: 'SKU-001', qty: 1 }]
};

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = { ...defaultState, ...JSON.parse(raw) };
      // Backfill sample images if cached products don't have an image yet
      parsed.products = (parsed.products || []).map(p => {
        if (!p.image) {
          const def = defaultProducts.find(d => d.sku === p.sku);
          return { ...p, image: def ? def.image : FALLBACK_IMG };
        }
        return p;
      });
      return parsed;
    }
  } catch (e) {}
  return structuredClone(defaultState);
}

let state = loadState();
let pendingProductImage = '';

function persistState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (e) {}
  if (window.pushToFirebase) {
    window.pushToFirebase(state);
  }
}

window.applyRemoteState = function(remote) {
  if (!remote) return;
  if (Array.isArray(remote.products)) state.products = remote.products;
  if (Array.isArray(remote.transactions)) state.transactions = remote.transactions;
  render(false);
};

// --- Helpers ---
function fmtAED(n) {
  return 'AED ' + Number(n).toLocaleString('en-AE', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}
function getProductImg(sku) {
  const p = state.products.find(x => x.sku === sku);
  return (p && p.image) ? p.image : FALLBACK_IMG;
}
function getStockStatus(p) {
  if (p.stock <= 0) return 'Out of Stock';
  if (p.stock <= p.min) return 'Low Stock';
  return 'In Stock';
}
function calcSaleTotals(tx) {
  const gross = tx.items.reduce((s, i) => s + i.sell * i.qty, 0);
  const total = Math.max(0, gross - (tx.discount || 0));
  const cogs = tx.items.reduce((s, i) => s + i.cost * i.qty, 0);
  return { total, cogs, profit: total - cogs };
}
function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => t.classList.add('hidden'), 2600);
}

// --- Navigation ---
function switchTab(tab) {
  state.activeTab = tab;
  render();
}

function updateNav() {
  ['add', 'sales', 'stock', 'report'].forEach(t => {
    const mob = document.getElementById('mob-' + t);
    const side = document.getElementById('side-' + t);
    if (mob) mob.classList.toggle('active', t === state.activeTab);
    if (side) side.classList.toggle('active', t === state.activeTab);
  });
}

function render(shouldPersist = true) {
  if (shouldPersist) persistState();
  updateNav();
  const chLabel = (state.activeChannelFilter === 'All' ? 'All Channels' : state.activeChannelFilter) + ' • AED';
  const topLbl = document.getElementById('topbarChannelLabel');
  const sideLbl = document.getElementById('sidebarChannelLabel');
  if (topLbl) topLbl.textContent = chLabel;
  if (sideLbl) sideLbl.textContent = chLabel;

  const main = document.getElementById('mainContent');
  if (state.activeTab === 'report') main.innerHTML = renderReport();
  else if (state.activeTab === 'add') main.innerHTML = renderAdd();
  else if (state.activeTab === 'sales') main.innerHTML = renderSales();
  else if (state.activeTab === 'stock') main.innerHTML = renderStock();
}

// --- Screens ---
function renderReport() {
  const showProfit = state.staffPermissions.showProfit;
  const salesTx = state.transactions.filter(t => t.type === 'sale' && (state.activeChannelFilter === 'All' || t.channel === state.activeChannelFilter));
  const expTx = state.transactions.filter(t => t.type === 'expense' && (state.activeChannelFilter === 'All' || t.channel === state.activeChannelFilter || t.channel === 'Both'));

  let totalRevenue = 0, totalCogs = 0, unpaidTotal = 0, unpaidCount = 0, onlineRev = 0, offlineRev = 0;
  salesTx.forEach(tx => {
    const { total, cogs } = calcSaleTotals(tx);
    totalRevenue += total;
    totalCogs += cogs;
    if (tx.status === 'Unpaid') { unpaidTotal += total; unpaidCount++; }
    if (tx.channel === 'Online') onlineRev += total; else offlineRev += total;
  });
  const totalExpenses = expTx.reduce((s, e) => s + e.amount, 0);
  const netProfit = totalRevenue - totalCogs - totalExpenses;
  const margin = totalRevenue > 0 ? Math.round((netProfit / totalRevenue) * 100) : 0;
  const onlinePct = (onlineRev + offlineRev) > 0 ? Math.round((onlineRev / (onlineRev + offlineRev)) * 100) : 50;

  const dayMap = {};
  state.transactions.forEach(tx => {
    if (!dayMap[tx.date]) dayMap[tx.date] = { sales: 0, profit: 0 };
    if (tx.type === 'sale') {
      const { total, profit } = calcSaleTotals(tx);
      dayMap[tx.date].sales += total;
      dayMap[tx.date].profit += profit;
    } else {
      dayMap[tx.date].profit -= tx.amount;
    }
  });
  const days = Object.keys(dayMap).sort();
  const maxVal = Math.max(100, ...days.map(d => Math.max(dayMap[d].sales, dayMap[d].profit)));

  return `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">
      <div>
        <h1 class="font-display" style="margin:0;font-size:20px;">Business Overview</h1>
        <div class="text-muted" style="font-size:12px;">December 2026 • Live P&amp;L</div>
      </div>
      <button onclick="openModal('exportModal')" class="btn-secondary">↗ Export</button>
    </div>

    <div class="kpi-grid">
      <div class="card">
        <div class="kpi-label">Total Sales</div>
        <div class="kpi-val font-display tabular">${fmtAED(totalRevenue)}</div>
        <div class="kpi-sub">${salesTx.length} orders</div>
      </div>
      <div class="card">
        <div class="kpi-label">Net Profit</div>
        <div class="kpi-val font-display tabular text-green">${showProfit ? fmtAED(netProfit) : 'Hidden'}</div>
        <div class="kpi-sub text-green">${showProfit ? margin + '% net margin' : 'Staff restricted'}</div>
      </div>
      <div class="card">
        <div class="kpi-label">Operating Expenses</div>
        <div class="kpi-val font-display tabular text-red">${fmtAED(totalExpenses)}</div>
        <div class="kpi-sub">${expTx.length} entries</div>
      </div>
      <div class="card">
        <div class="kpi-label">Product Cost (COGS)</div>
        <div class="kpi-val font-display tabular">${showProfit ? fmtAED(totalCogs) : 'Hidden'}</div>
        <div class="kpi-sub">Inventory cost</div>
      </div>
    </div>

    <div class="card" onclick="state.salesFilter='Unpaid'; switchTab('sales')" style="cursor:pointer;display:flex;align-items:center;justify-content:space-between;border-color:rgba(230,161,34,0.4);">
      <div>
        <div class="text-gold" style="font-size:12px;font-weight:600;">To Collect (Unpaid / COD)</div>
        <div class="font-display tabular" style="font-size:20px;font-weight:700;margin-top:2px;">${fmtAED(unpaidTotal)}</div>
        <div class="text-muted" style="font-size:12px;">${unpaidCount} pending invoices • Click to manage</div>
      </div>
      <span class="text-gold" style="font-size:20px;font-weight:700;">›</span>
    </div>

    <div class="card" style="display:flex;flex-direction:column;gap:8px;">
      <div style="display:flex;justify-content:space-between;font-size:12px;">
        <strong>Channel Split</strong>
        <span class="text-muted">Online ${onlinePct}% • Offline ${100 - onlinePct}%</span>
      </div>
      <div style="height:10px;border-radius:999px;background:var(--bg-obsidian);overflow:hidden;display:flex;">
        <div style="width:${onlinePct}%;background:var(--gold);"></div>
        <div style="width:${100 - onlinePct}%;background:var(--sky);"></div>
      </div>
      <div style="display:flex;justify-content:space-between;font-size:12px;" class="text-muted tabular">
        <span>● Online (Live): ${fmtAED(onlineRev)}</span>
        <span>● Offline (Kiosk): ${fmtAED(offlineRev)}</span>
      </div>
    </div>

    <div class="card" style="display:flex;flex-direction:column;gap:12px;">
      <div style="display:flex;align-items:center;justify-content:space-between;">
        <div>
          <div class="font-display" style="font-weight:700;font-size:15px;">Daily Trends</div>
          <div class="text-muted" style="font-size:12px;">Last ${days.length} active days</div>
        </div>
        <div style="background:var(--bg-obsidian);padding:3px;border-radius:999px;display:flex;gap:2px;">
          <button onclick="state.chartMode='sales'; render()" style="border:none;padding:5px 12px;border-radius:999px;font-size:12px;cursor:pointer;${state.chartMode==='sales'?'background:var(--gold);color:#181D23;font-weight:700;':'background:transparent;color:var(--muted);'}">Sales</button>
          ${showProfit ? `<button onclick="state.chartMode='profit'; render()" style="border:none;padding:5px 12px;border-radius:999px;font-size:12px;cursor:pointer;${state.chartMode==='profit'?'background:var(--green);color:#181D23;font-weight:700;':'background:transparent;color:var(--muted);'}">Profit</button>` : ''}
        </div>
      </div>
      <div class="chart-bars">
        ${days.map(d => {
          const val = Math.max(0, state.chartMode === 'sales' ? dayMap[d].sales : dayMap[d].profit);
          const pct = Math.max(8, Math.round((val / maxVal) * 100));
          const col = state.chartMode === 'sales' ? 'var(--gold)' : 'var(--green)';
          return `
            <div class="chart-col">
              <span class="text-muted tabular" style="font-size:11px;">${Math.round(val)}</span>
              <div class="chart-bar" style="height:${pct}%;background:${col};"></div>
            </div>
          `;
        }).join('')}
      </div>
      <div style="display:flex;justify-content:space-between;font-size:12px;" class="text-muted">
        ${days.map(d => `<span style="flex:1;text-align:center;">${d.slice(5)}</span>`).join('')}
      </div>
    </div>
  `;
}

function renderAdd() {
  if (state.addMode === 'expense') {
    return `
      <div class="seg-toggle">
        <button onclick="state.addMode='sale'; render()" class="seg-btn">Sale</button>
        <button onclick="state.addMode='expense'; render()" class="seg-btn active-red">Expense</button>
      </div>
      <div class="card" style="display:flex;flex-direction:column;gap:12px;">
        <h2 class="font-display" style="margin:0;font-size:18px;">Log Operating Expense</h2>
        <div>
          <label class="text-muted" style="font-size:12px;display:block;margin-bottom:4px;">Category</label>
          <select id="expCat" class="select">
            <option>Stall / Table Rental</option>
            <option>Packaging</option>
            <option>Marketing &amp; Advertising</option>
            <option>Delivery Charges</option>
            <option>Transportation</option>
            <option>Employee Payments</option>
            <option>Storage</option>
          </select>
        </div>
        <div>
          <label class="text-muted" style="font-size:12px;display:block;margin-bottom:4px;">Description</label>
          <input id="expDesc" class="input" type="text" placeholder="e.g. Branded gift boxes &amp; bubble wrap" />
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
          <div>
            <label class="text-muted" style="font-size:12px;display:block;margin-bottom:4px;">Amount (AED)</label>
            <input id="expAmt" class="input tabular" type="number" placeholder="120" />
          </div>
          <div>
            <label class="text-muted" style="font-size:12px;display:block;margin-bottom:4px;">Channel</label>
            <select id="expChan" class="select">
              <option>Offline</option>
              <option>Online</option>
              <option>Both</option>
            </select>
          </div>
        </div>
        <button onclick="submitExpense()" class="btn-danger">Record Expense</button>
      </div>
    `;
  }

  const cartSubtotal = state.cart.reduce((s, c) => {
    const p = state.products.find(x => x.sku === c.sku);
    return s + (p ? p.sell * c.qty : 0);
  }, 0);
  const cartCost = state.cart.reduce((s, c) => {
    const p = state.products.find(x => x.sku === c.sku);
    return s + (p ? p.cost * c.qty : 0);
  }, 0);

  return `
    <div class="seg-toggle">
      <button onclick="state.addMode='sale'; render()" class="seg-btn active-gold">Sale</button>
      <button onclick="state.addMode='expense'; render()" class="seg-btn">Expense</button>
    </div>

    <div class="card" style="display:flex;flex-direction:column;gap:14px;">
      <div style="display:flex;align-items:center;justify-content:space-between;">
        <h2 class="font-display" style="margin:0;font-size:18px;">New Sale</h2>
        <button onclick="quickScanBarcode()" class="btn-secondary">▥ Scan Barcode</button>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
        <div>
          <label class="text-muted" style="font-size:12px;display:block;margin-bottom:4px;">Customer</label>
          <input id="saleCust" class="input" type="text" value="Walk-in Customer" />
        </div>
        <div>
          <label class="text-muted" style="font-size:12px;display:block;margin-bottom:4px;">Channel</label>
          <select id="saleChan" class="select">
            <option value="Offline">Offline (Kiosk)</option>
            <option value="Online">Online (Live)</option>
          </select>
        </div>
      </div>

      <div style="display:flex;flex-direction:column;gap:8px;">
        <div style="display:flex;justify-content:space-between;font-size:12px;">
          <span class="text-muted">Items (${state.cart.length})</span>
          <button onclick="addCartRow()" style="background:none;border:none;color:var(--gold);font-weight:600;cursor:pointer;font-size:12px;">+ Add item (Bundle)</button>
        </div>
        ${state.cart.map((c, idx) => {
          const p = state.products.find(x => x.sku === c.sku) || state.products[0];
          return `
            <div style="background:var(--bg-obsidian);border:1px solid var(--border);border-radius:12px;padding:10px;display:flex;gap:10px;align-items:center;">
              <img src="${p.image || FALLBACK_IMG}" alt="${p.name}" class="prod-thumb-sm" />
              <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:6px;">
                <div style="display:flex;align-items:center;gap:6px;">
                  <select onchange="state.cart[${idx}].sku=this.value; render()" class="select" style="padding:6px 8px;">
                    ${state.products.map(pr => `<option value="${pr.sku}" ${pr.sku===c.sku?'selected':''}>${pr.sku} • ${pr.name} (${pr.stock} left)</option>`).join('')}
                  </select>
                  ${state.cart.length > 1 ? `<button onclick="state.cart.splice(${idx},1); render()" style="background:none;border:none;color:var(--red);cursor:pointer;">✕</button>` : ''}
                </div>
                <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;">
                  <span class="text-muted">Sell: <strong style="color:var(--snow)">${fmtAED(p.sell)}</strong> ${state.staffPermissions.showProfit ? '• Cost: ' + fmtAED(p.cost) : ''}</span>
                  <div style="display:flex;align-items:center;gap:8px;">
                    <button onclick="state.cart[${idx}].qty=Math.max(1,state.cart[${idx}].qty-1); render()" style="width:26px;height:26px;border-radius:6px;border:none;background:var(--bg-onyx);color:var(--snow);cursor:pointer;">-</button>
                    <strong class="tabular">${c.qty}</strong>
                    <button onclick="state.cart[${idx}].qty++; render()" style="width:26px;height:26px;border-radius:6px;border:none;background:var(--bg-onyx);color:var(--snow);cursor:pointer;">+</button>
                  </div>
                </div>
              </div>
            </div>
          `;
        }).join('')}
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
        <div>
          <label class="text-muted" style="font-size:12px;display:block;margin-bottom:4px;">Payment Method</label>
          <select id="saleMethod" class="select">
            <option>Cash</option>
            <option>Card</option>
            <option>Bank Transfer</option>
            <option>COD</option>
          </select>
        </div>
        <div>
          <label class="text-muted" style="font-size:12px;display:block;margin-bottom:4px;">Payment Status</label>
          <select id="saleStatus" class="select">
            <option value="Paid">Paid</option>
            <option value="Unpaid">Unpaid (Udhaar / COD)</option>
          </select>
        </div>
      </div>

      ${state.staffPermissions.showProfit ? `
        <div style="display:flex;justify-content:space-between;padding-top:10px;border-top:1px solid var(--border);font-size:12px;">
          <span class="text-muted">Estimated Profit</span>
          <strong class="text-green tabular">+ ${fmtAED(cartSubtotal - cartCost)}</strong>
        </div>
      ` : ''}

      <button onclick="submitSale()" class="btn-primary">Complete Sale • ${fmtAED(cartSubtotal)}</button>
    </div>
  `;
}

function renderSales() {
  const q = state.salesSearch.toLowerCase();
  const filtered = state.transactions.filter(tx => {
    if (state.activeChannelFilter !== 'All' && tx.channel !== state.activeChannelFilter && tx.channel !== 'Both') return false;
    if (state.salesFilter === 'Paid' && (tx.type !== 'sale' || tx.status !== 'Paid')) return false;
    if (state.salesFilter === 'Unpaid' && (tx.type !== 'sale' || tx.status !== 'Unpaid')) return false;
    if (state.salesFilter === 'Online' && tx.channel !== 'Online') return false;
    if (state.salesFilter === 'Offline' && tx.channel !== 'Offline') return false;
    if (q && !JSON.stringify(tx).toLowerCase().includes(q)) return false;
    return true;
  });

  const filters = ['All', 'Paid', 'Unpaid', 'Online', 'Offline'];
  return `
    <div style="display:flex;flex-direction:column;gap:10px;">
      <input class="input" type="text" value="${state.salesSearch}" oninput="state.salesSearch=this.value; render()" placeholder="Search invoice, customer, SKU..." />
      <div class="chip-row">
        ${filters.map(f => `<button onclick="state.salesFilter='${f}'; render()" class="chip ${state.salesFilter===f?'active':''}">${f === 'Unpaid' ? 'Unpaid / COD' : f}</button>`).join('')}
      </div>
    </div>

    <div style="display:flex;flex-direction:column;gap:10px;">
      ${filtered.map(tx => {
        if (tx.type === 'expense') {
          return `
            <div class="card border-l-red" style="display:flex;justify-content:space-between;align-items:center;">
              <div>
                <div style="font-weight:600;font-size:13px;">${tx.category}</div>
                <div class="text-muted" style="font-size:12px;">${tx.description} • ${tx.channel}</div>
              </div>
              <div style="text-align:right;">
                <div class="font-display text-red tabular" style="font-weight:700;">- ${fmtAED(tx.amount)}</div>
                <div class="text-muted" style="font-size:11px;">${tx.date}</div>
              </div>
            </div>
          `;
        }
        const { total, profit } = calcSaleTotals(tx);
        const isBundle = tx.items.length > 1;
        const title = isBundle ? `Bundle • ${tx.items.length} items` : tx.items[0].name;
        const thumb = getProductImg(tx.items[0].sku);
        return `
          <div class="card" onclick="openInvoice('${tx.id}')" style="cursor:pointer;display:flex;flex-direction:column;gap:8px;">
            <div style="display:flex;justify-content:space-between;gap:10px;align-items:center;">
              <div style="display:flex;gap:10px;align-items:center;min-width:0;">
                <img src="${thumb}" alt="${title}" class="prod-thumb-sm" />
                <div style="min-width:0;">
                  <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                    <span class="badge badge-gold">${tx.id}</span>
                    <span class="badge">${tx.channel}</span>
                    ${tx.status === 'Unpaid' ? '<span class="badge badge-red">Unpaid</span>' : ''}
                  </div>
                  <div style="font-weight:600;font-size:14px;margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${title}</div>
                  <div class="text-muted" style="font-size:12px;">${tx.customer} • ${tx.date} ${tx.time}</div>
                </div>
              </div>
              <div style="text-align:right;flex-shrink:0;">
                <div class="font-display tabular" style="font-weight:700;font-size:15px;">${fmtAED(total)}</div>
                ${state.staffPermissions.showProfit ? `<div class="text-green tabular" style="font-size:12px;">+ ${fmtAED(profit)}</div>` : ''}
              </div>
            </div>
            ${isBundle ? `
              <div style="padding-top:8px;border-top:1px solid var(--border);display:flex;flex-direction:column;gap:4px;">
                ${tx.items.map(i => `<div style="display:flex;justify-content:space-between;font-size:12px;" class="text-muted"><span>${i.qty}× ${i.name}</span><span class="tabular">${fmtAED(i.sell * i.qty)}</span></div>`).join('')}
              </div>
            ` : ''}
          </div>
        `;
      }).join('')}
    </div>
  `;
}

function renderStock() {
  const totalVal = state.products.reduce((s, p) => s + Math.max(0, p.stock) * p.cost, 0);
  const totalUnits = state.products.reduce((s, p) => s + Math.max(0, p.stock), 0);
  const counts = {
    All: state.products.length,
    'In Stock': state.products.filter(p => getStockStatus(p) === 'In Stock').length,
    'Low Stock': state.products.filter(p => getStockStatus(p) === 'Low Stock').length,
    'Out of Stock': state.products.filter(p => getStockStatus(p) === 'Out of Stock').length
  };
  const q = state.stockSearch.toLowerCase();
  const filtered = state.products.filter(p => {
    if (state.stockFilter !== 'All' && getStockStatus(p) !== state.stockFilter) return false;
    if (state.stockCategory !== 'All' && p.category !== state.stockCategory) return false;
    if (q && !(p.name + p.sku + p.brand).toLowerCase().includes(q)) return false;
    return true;
  });

  return `
    <div class="card" style="display:flex;justify-content:space-between;align-items:center;border-color:rgba(230,161,34,0.35);">
      <div>
        <div class="text-muted" style="font-size:12px;">Total Inventory Value</div>
        <div class="font-display tabular" style="font-size:24px;font-weight:700;margin-top:2px;">${state.staffPermissions.showProfit ? fmtAED(totalVal) : 'Hidden'}</div>
        <div class="text-gold" style="font-size:12px;margin-top:2px;">${totalUnits} units across ${state.products.length} SKUs</div>
      </div>
      ${state.staffPermissions.editStock ? `<button onclick="openModal('addProductModal')" class="btn-secondary">+ New SKU</button>` : ''}
    </div>

    <div style="display:flex;flex-direction:column;gap:10px;">
      <div style="display:flex;gap:8px;">
        <input class="input" type="text" value="${state.stockSearch}" oninput="state.stockSearch=this.value; render()" placeholder="Search SKU or product..." style="flex:1;" />
        <select onchange="state.stockCategory=this.value; render()" class="select" style="width:auto;">
          <option value="All">All Categories</option>
          <option ${state.stockCategory==='Watches'?'selected':''}>Watches</option>
          <option ${state.stockCategory==='Sunglasses & Optical'?'selected':''}>Sunglasses &amp; Optical</option>
          <option ${state.stockCategory==='Perfumes'?'selected':''}>Perfumes</option>
          <option ${state.stockCategory==='Jewelry'?'selected':''}>Jewelry</option>
          <option ${state.stockCategory==='Accessories'?'selected':''}>Accessories</option>
        </select>
      </div>
      <div class="chip-row">
        ${Object.keys(counts).map(k => `<button onclick="state.stockFilter='${k}'; render()" class="chip ${state.stockFilter===k?'active':''}">${k} (${counts[k]})</button>`).join('')}
      </div>
    </div>

    <div style="display:flex;flex-direction:column;gap:10px;">
      ${filtered.map(p => {
        const st = getStockStatus(p);
        const cls = st === 'In Stock' ? 'border-l-green' : (st === 'Low Stock' ? 'border-l-amber' : 'border-l-red');
        const col = st === 'In Stock' ? 'text-green' : (st === 'Low Stock' ? 'text-amber' : 'text-red');
        return `
          <div class="card ${cls}" style="display:flex;justify-content:space-between;align-items:center;gap:12px;">
            <div style="display:flex;align-items:center;gap:12px;min-width:0;">
              <img src="${p.image || FALLBACK_IMG}" alt="${p.name}" class="prod-thumb" />
              <div style="min-width:0;">
                <div style="display:flex;gap:6px;align-items:center;">
                  <span class="badge badge-gold">${p.sku}</span>
                  <span class="badge">${p.variant}</span>
                </div>
                <div style="font-weight:600;font-size:14px;margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${p.name}</div>
                <div class="text-muted tabular" style="font-size:12px;">
                  ${state.staffPermissions.showProfit ? 'Cost ' + fmtAED(p.cost) + ' • ' : ''}Sell <strong style="color:var(--snow)">${fmtAED(p.sell)}</strong>
                </div>
              </div>
            </div>
            <div style="text-align:right;flex-shrink:0;display:flex;flex-direction:column;align-items:flex-end;gap:4px;">
              <div class="font-display tabular ${col}" style="font-size:20px;font-weight:700;line-height:1;">${p.stock}</div>
              ${state.staffPermissions.editStock ? `
                <div style="display:flex;gap:4px;">
                  <button onclick="openEditProduct('${p.sku}')" class="btn-secondary" style="padding:3px 7px;font-size:11px;color:var(--snow);border-color:var(--border);">Edit</button>
                  <button onclick="restockProduct('${p.sku}')" class="btn-secondary" style="padding:3px 7px;font-size:11px;">+5</button>
                </div>
              ` : '<span class="text-muted" style="font-size:11px;">in stock</span>'}
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

// --- Image Upload & Compression ---
function handleImageFile(input) {
  const file = input.files && input.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    const img = new Image();
    img.onload = () => {
      const size = 240;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      const minSide = Math.min(img.width, img.height);
      const sx = (img.width - minSide) / 2;
      const sy = (img.height - minSide) / 2;
      ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
      pendingProductImage = canvas.toDataURL('image/jpeg', 0.82);
      const prev = document.getElementById('prodImgPreview');
      const urlInput = document.getElementById('prodImgUrl');
      if (prev) prev.src = pendingProductImage;
      if (urlInput) urlInput.value = '';
      showToast('Picture attached');
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

function previewUrlImage(val) {
  pendingProductImage = val.trim();
  const prev = document.getElementById('prodImgPreview');
  if (prev) prev.src = pendingProductImage || FALLBACK_IMG;
}

// --- Actions ---
function addCartRow() {
  const next = state.products.find(p => !state.cart.some(c => c.sku === p.sku)) || state.products[0];
  state.cart.push({ sku: next.sku, qty: 1 });
  render(false);
}

function quickScanBarcode() {
  state.cart = [{ sku: 'SKU-001', qty: 1 }];
  showToast('Scanned SKU-001: Classic Chronograph Watch');
  render(false);
}

function submitSale() {
  const cust = document.getElementById('saleCust').value.trim() || 'Walk-in Customer';
  const chan = document.getElementById('saleChan').value;
  const method = document.getElementById('saleMethod').value;
  const status = document.getElementById('saleStatus').value;

  const items = state.cart.map(c => {
    const p = state.products.find(x => x.sku === c.sku);
    p.stock = Math.max(0, p.stock - c.qty);
    return { sku: p.sku, name: p.name, qty: c.qty, sell: p.sell, cost: p.cost };
  });
  const newId = 'INV-' + (2013 + state.transactions.length);
  state.transactions.unshift({
    id: newId, type: 'sale', date: '2026-12-11', time: new Date().toTimeString().slice(0, 5),
    customer: cust, channel: chan, method, status, items, discount: 0
  });
  state.cart = [{ sku: 'SKU-001', qty: 1 }];
  showToast(`Sale ${newId} recorded & stock updated`);
  switchTab('sales');
}

function submitExpense() {
  const cat = document.getElementById('expCat').value;
  const desc = document.getElementById('expDesc').value.trim() || cat;
  const amt = parseFloat(document.getElementById('expAmt').value) || 0;
  const chan = document.getElementById('expChan').value;
  if (amt <= 0) { showToast('Enter a valid AED amount'); return; }
  state.transactions.unshift({
    id: 'EXP-' + (105 + state.transactions.length), type: 'expense',
    date: '2026-12-11', time: new Date().toTimeString().slice(0, 5), category: cat, description: desc, amount: amt, channel: chan, method: 'Cash'
  });
  showToast(`Expense (${fmtAED(amt)}) logged`);
  switchTab('sales');
}

function restockProduct(sku) {
  const p = state.products.find(x => x.sku === sku);
  if (p) { p.stock += 5; showToast(`Restocked +5 units of ${p.sku}`); render(); }
}

function markPaid(id) {
  const tx = state.transactions.find(t => t.id === id);
  if (tx) { tx.status = 'Paid'; closeModal(); showToast(`${id} marked as Paid`); render(); }
}

function exportCSV() {
  const rows = [['ID', 'Type', 'Date', 'Customer/Category', 'Channel', 'Status', 'Total (AED)']];
  state.transactions.forEach(tx => {
    if (tx.type === 'sale') {
      const { total } = calcSaleTotals(tx);
      rows.push([tx.id, 'Sale', tx.date, tx.customer, tx.channel, tx.status, total]);
    } else {
      rows.push([tx.id, 'Expense', tx.date, tx.category, tx.channel, 'Paid', -tx.amount]);
    }
  });
  const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = '24BuySeven_Report.csv';
  a.click();
  closeModal();
  showToast('Downloaded 24BuySeven_Report.csv');
}

// --- Modals ---
function productFormHTML(p = null) {
  const isEdit = !!p;
  pendingProductImage = p ? (p.image || '') : '';
  return `
    <div style="display:flex;justify-content:space-between;align-items:center;">
      <strong class="font-display" style="font-size:16px;">${isEdit ? 'Edit ' + p.sku : 'Add New Product SKU'}</strong>
      <button onclick="closeModal()" style="background:none;border:none;color:var(--muted);font-size:16px;cursor:pointer;">✕</button>
    </div>

    <div class="img-picker-row">
      <img id="prodImgPreview" src="${pendingProductImage || FALLBACK_IMG}" alt="Preview" class="img-preview" />
      <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:6px;">
        <label class="btn-secondary" style="display:inline-block;text-align:center;cursor:pointer;">
          📷 Choose / Take Picture
          <input type="file" accept="image/*" capture="environment" onchange="handleImageFile(this)" style="display:none;" />
        </label>
        <input id="prodImgUrl" class="input" style="padding:6px 8px;font-size:11px;" placeholder="Or paste Image URL..." value="${pendingProductImage.startsWith('data:') ? '' : pendingProductImage}" oninput="previewUrlImage(this.value)" />
      </div>
    </div>

    <input id="newProdName" class="input" placeholder="Product Name" value="${p ? p.name : ''}" />
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
      <select id="newProdCat" class="select">
        ${['Watches', 'Sunglasses & Optical', 'Perfumes', 'Jewelry', 'Accessories'].map(c => `<option ${p && p.category===c?'selected':''}>${c}</option>`).join('')}
      </select>
      <input id="newProdVar" class="input" placeholder="Variant (e.g. 42mm)" value="${p ? p.variant : ''}" />
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;">
      <div>
        <label class="text-muted" style="font-size:11px;display:block;margin-bottom:2px;">Cost (AED)</label>
        <input id="newProdCost" class="input tabular" type="number" placeholder="45" value="${p ? p.cost : ''}" />
      </div>
      <div>
        <label class="text-muted" style="font-size:11px;display:block;margin-bottom:2px;">Sell (AED)</label>
        <input id="newProdSell" class="input tabular" type="number" placeholder="95" value="${p ? p.sell : ''}" />
      </div>
      <div>
        <label class="text-muted" style="font-size:11px;display:block;margin-bottom:2px;">Stock Qty</label>
        <input id="newProdQty" class="input tabular" type="number" placeholder="10" value="${p ? p.stock : ''}" />
      </div>
    </div>
    <div style="display:flex;gap:8px;">
      ${isEdit ? `<button onclick="deleteProduct('${p.sku}')" style="padding:12px 14px;border-radius:12px;border:none;background:rgba(239,68,68,0.18);color:var(--red);font-weight:700;cursor:pointer;">Delete</button>` : ''}
      <button onclick="${isEdit ? `saveProductEdit('${p.sku}')` : 'createProduct()'}" class="btn-primary" style="flex:1;">${isEdit ? 'Save Changes' : 'Save Product'}</button>
    </div>
  `;
}

function openEditProduct(sku) {
  const p = state.products.find(x => x.sku === sku);
  if (!p) return;
  document.getElementById('modalBackdrop').classList.remove('hidden');
  document.getElementById('modalBody').innerHTML = productFormHTML(p);
}

function saveProductEdit(sku) {
  const p = state.products.find(x => x.sku === sku);
  if (!p) return;
  const name = document.getElementById('newProdName').value.trim();
  const sell = parseFloat(document.getElementById('newProdSell').value) || 0;
  if (!name || sell <= 0) { showToast('Enter product name and selling price'); return; }
  p.name = name;
  p.category = document.getElementById('newProdCat').value;
  p.variant = document.getElementById('newProdVar').value.trim() || 'Standard';
  p.cost = parseFloat(document.getElementById('newProdCost').value) || 0;
  p.sell = sell;
  p.stock = parseInt(document.getElementById('newProdQty').value, 10) || 0;
  p.image = pendingProductImage || FALLBACK_IMG;
  closeModal();
  showToast(`Updated ${sku}`);
  render();
}

function deleteProduct(sku) {
  if (state.products.length <= 1) { showToast('Keep at least 1 product'); return; }
  state.products = state.products.filter(x => x.sku !== sku);
  state.cart = state.cart.filter(c => c.sku !== sku);
  if (state.cart.length === 0) state.cart = [{ sku: state.products[0].sku, qty: 1 }];
  closeModal();
  showToast(`Removed ${sku}`);
  render();
}

function openModal(type) {
  document.getElementById('modalBackdrop').classList.remove('hidden');
  const body = document.getElementById('modalBody');

  if (type === 'staffModal') {
    body.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong class="font-display" style="font-size:16px;">Store &amp; Staff Controls</strong>
        <button onclick="closeModal()" style="background:none;border:none;color:var(--muted);font-size:16px;cursor:pointer;">✕</button>
      </div>
      <div>
        <div class="text-muted" style="font-size:12px;margin-bottom:6px;">Active Sales Channel</div>
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;">
          ${['All', 'Online', 'Offline'].map(ch => `
            <button onclick="state.activeChannelFilter='${ch}'; closeModal(); render()" style="padding:8px;border-radius:10px;border:none;font-size:12px;font-weight:600;cursor:pointer;${state.activeChannelFilter===ch?'background:var(--gold);color:#181D23;':'background:var(--bg-obsidian);color:var(--muted);'}">${ch}</button>
          `).join('')}
        </div>
      </div>
      <div style="background:var(--bg-obsidian);border-radius:12px;padding:12px;display:flex;flex-direction:column;gap:10px;">
        <div class="text-gold" style="font-size:12px;font-weight:600;">Staff Access Controls</div>
        <label style="display:flex;justify-content:space-between;font-size:13px;">
          <span>Allow Staff to Edit Stock</span>
          <input type="checkbox" ${state.staffPermissions.editStock?'checked':''} onchange="state.staffPermissions.editStock=this.checked; render()" />
        </label>
        <label style="display:flex;justify-content:space-between;font-size:13px;">
          <span>Show Cost Price &amp; Profit</span>
          <input type="checkbox" ${state.staffPermissions.showProfit?'checked':''} onchange="state.staffPermissions.showProfit=this.checked; render()" />
        </label>
      </div>
      <div style="background:var(--bg-obsidian);border-radius:12px;padding:12px;font-size:12px;" class="text-muted">
        <div style="color:var(--snow);font-weight:600;margin-bottom:4px;">Firebase Project: buy-seven (802573487258)</div>
        <div>Offline-first local persistence active. Add your Firebase Web SDK keys in <code>firebase-sync.js</code> for live multi-device Firestore sync.</div>
      </div>
    `;
  } else if (type === 'exportModal') {
    body.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong class="font-display" style="font-size:16px;">Export Business Reports</strong>
        <button onclick="closeModal()" style="background:none;border:none;color:var(--muted);font-size:16px;cursor:pointer;">✕</button>
      </div>
      <button onclick="closeModal(); window.print()" class="btn-primary">Print / Save as PDF</button>
      <button onclick="exportCSV()" class="btn-secondary" style="width:100%;padding:12px;">Download CSV / Excel</button>
    `;
  } else if (type === 'addProductModal') {
    body.innerHTML = productFormHTML(null);
  }
}

function createProduct() {
  const name = document.getElementById('newProdName').value.trim();
  const category = document.getElementById('newProdCat').value;
  const variant = document.getElementById('newProdVar').value.trim() || 'Standard';
  const cost = parseFloat(document.getElementById('newProdCost').value) || 0;
  const sell = parseFloat(document.getElementById('newProdSell').value) || 0;
  const stock = parseInt(document.getElementById('newProdQty').value, 10) || 0;
  if (!name || sell <= 0) { showToast('Enter product name and selling price'); return; }
  const sku = 'SKU-' + String(state.products.length + 1).padStart(3, '0');
  state.products.unshift({
    sku, name, category, brand: '247 Studio', cost, sell, stock, min: 4, variant,
    image: pendingProductImage || FALLBACK_IMG
  });
  closeModal();
  showToast(`Added ${sku}: ${name}`);
  render();
}

function openInvoice(id) {
  const tx = state.transactions.find(t => t.id === id);
  if (!tx) return;
  const { total } = calcSaleTotals(tx);
  document.getElementById('modalBackdrop').classList.remove('hidden');
  document.getElementById('modalBody').innerHTML = `
    <div style="display:flex;justify-content:space-between;padding-bottom:10px;border-bottom:1px solid var(--border);">
      <div>
        <div class="font-display" style="font-weight:700;font-size:16px;">24 <span class="text-gold">Buy</span> Seven</div>
        <div class="text-muted" style="font-size:11px;">24buyseven.com • @24buyseven</div>
      </div>
      <div style="text-align:right;">
        <div class="text-gold" style="font-weight:700;font-size:13px;">${tx.id}</div>
        <div class="text-muted" style="font-size:11px;">${tx.date}</div>
      </div>
    </div>
    <div style="font-size:12px;display:flex;flex-direction:column;gap:4px;">
      <div style="display:flex;justify-content:space-between;"><span class="text-muted">Customer:</span><span>${tx.customer}</span></div>
      <div style="display:flex;justify-content:space-between;"><span class="text-muted">Channel / Method:</span><span>${tx.channel} • ${tx.method}</span></div>
      <div style="display:flex;justify-content:space-between;"><span class="text-muted">Status:</span><span class="${tx.status==='Paid'?'text-green':'text-red'}" style="font-weight:600;">${tx.status}</span></div>
    </div>
    <div style="background:var(--bg-obsidian);border-radius:12px;padding:12px;display:flex;flex-direction:column;gap:8px;font-size:12px;">
      ${tx.items.map(i => `<div style="display:flex;justify-content:space-between;"><span>${i.qty}× ${i.name}</span><strong class="tabular">${fmtAED(i.sell * i.qty)}</strong></div>`).join('')}
      <div style="padding-top:8px;border-top:1px solid var(--border);display:flex;justify-content:space-between;font-size:14px;" class="font-display">
        <strong>Total</strong>
        <strong class="text-gold tabular">${fmtAED(total)}</strong>
      </div>
    </div>
    <div style="display:flex;gap:8px;" class="no-print">
      ${tx.status === 'Unpaid' ? `<button onclick="markPaid('${tx.id}')" style="flex:1;padding:10px;border-radius:10px;border:none;background:var(--green);color:#181D23;font-weight:700;cursor:pointer;">Mark Paid</button>` : ''}
      <button onclick="window.print()" class="btn-primary" style="flex:1;">Print / PDF</button>
      <button onclick="closeModal()" class="btn-secondary">Close</button>
    </div>
  `;
}

function closeModal() {
  document.getElementById('modalBackdrop').classList.add('hidden');
}

render(false);
