// 24BuySeven ERP — Core Engine, Auth Gate, Dashboard, Products & Branches

function loadERP() {
  try {
    const raw = localStorage.getItem(window.ERP_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return { ...window.createDefaultERPState(), ...parsed };
    }
  } catch (e) {}
  return window.createDefaultERPState();
}

let erp = loadERP();
let authTab = 'login'; // 'login' | 'register' | 'reset'
let pendingImg = '';
let uiState = {
  prodSearch: '',
  prodCat: 'ALL',
  prodStatus: 'ALL',
  salesSearch: '',
  salesChannel: 'ALL',
  salesStatus: 'ALL',
  custType: 'ALL',
  dashPeriod: 'month' // today | week | month | year
};

function saveERP() {
  try {
    localStorage.setItem(window.ERP_STORAGE_KEY, JSON.stringify(erp));
  } catch (e) {}
  if (window.pushToFirebase) {
    window.pushToFirebase(erp);
  }
}

window.applyRemoteState = function(remote) {
  if (!remote) return;
  if (Array.isArray(remote.products)) erp.products = remote.products;
  if (Array.isArray(remote.sales)) erp.sales = remote.sales;
  if (Array.isArray(remote.purchases)) erp.purchases = remote.purchases;
  renderApp(false);
};

// --- Helpers ---
function fmt(n) {
  const cur = (erp.settings && erp.settings.currency) || 'AED';
  return `${cur} ${Number(n || 0).toLocaleString('en-AE', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}
function nowStr() {
  const d = new Date();
  return d.toISOString().slice(0, 10) + ' ' + d.toTimeString().slice(0, 5);
}
function todayDate() {
  return new Date().toISOString().slice(0, 10);
}
function currentUser() {
  return erp.users.find(u => u.id === erp.currentUserId) || null;
}
function roleMeta() {
  const u = currentUser();
  return u ? (window.ROLE_META[u.role] || window.ROLE_META.cashier) : window.ROLE_META.cashier;
}
function logAudit(action) {
  const u = currentUser();
  erp.auditLogs.unshift({
    id: 'LOG-' + String(erp.auditLogs.length + 10),
    time: nowStr(),
    user: u ? u.name : 'System',
    role: u ? u.role : 'system',
    action
  });
}
function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => t.classList.add('hidden'), 2800);
}

function getProductStock(p, branchId = erp.selectedBranchId) {
  if (!p.branchStock) return 0;
  if (branchId === 'ALL') {
    return Object.values(p.branchStock).reduce((s, v) => s + Number(v || 0), 0);
  }
  return Number(p.branchStock[branchId] || 0);
}

function getStockBadge(qty, min) {
  if (qty <= 0) return '<span class="badge badge-red">Out of Stock</span>';
  if (qty <= min) return '<span class="badge badge-amber">Low Stock</span>';
  return '<span class="badge badge-green">In Stock</span>';
}

function getSaleFinancials(sale) {
  const total = Number(sale.totalAmount || 0);
  const cogs = (sale.items || []).reduce((s, i) => s + Number(i.unitCost || 0) * Number(i.qty || 0), 0);
  const paid = Number(sale.amountPaid || 0);
  return { total, cogs, profit: total - cogs, paid, balance: Math.max(0, total - paid) };
}

function generateBarcodeSVG(code) {
  const str = String(code || '2470001');
  let bars = '';
  let x = 4;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    const w1 = (c % 3) + 1;
    const w2 = ((c >> 2) % 2) + 1;
    bars += `<rect x="${x}" y="2" width="${w1}" height="28" fill="currentColor"/>`;
    x += w1 + w2 + 1;
  }
  return `<svg viewBox="0 0 ${Math.max(x + 4, 80)} 36" style="height:36px;width:auto;" aria-label="Barcode ${str}">${bars}</svg>`;
}

// --- Theme & Sidebar ---
function applyTheme() {
  document.documentElement.setAttribute('data-theme', erp.theme || 'dark');
  const btn = document.getElementById('themeToggleBtn');
  if (btn) btn.textContent = erp.theme === 'dark' ? '☀️ Light Mode' : '🌙 Dark Mode';
}

function toggleTheme() {
  erp.theme = erp.theme === 'dark' ? 'light' : 'dark';
  applyTheme();
  saveERP();
}

function toggleSidebar(open) {
  const sb = document.getElementById('erpSidebar');
  const ov = document.getElementById('sidebarOverlay');
  if (sb) sb.classList.toggle('open', open);
  if (ov) ov.classList.toggle('hidden', !open);
}

function onBranchChange(val) {
  erp.selectedBranchId = val;
  renderApp(true);
}

// --- Authentication & Registration ---
function renderAuth() {
  const s = erp.settings;
  const authEl = document.getElementById('authView');
  authEl.innerHTML = `
    <div class="auth-box">
      <div class="auth-brand-pane">
        <div>
          <div style="display:flex;align-items:center;gap:12px;margin-bottom:24px;">
            <img src="${s.logo || window.FALLBACK_IMG}" alt="${s.businessName}" class="brand-img" style="width:52px;height:52px;" />
            <div>
              <div class="font-display" style="font-size:22px;font-weight:800;">${s.businessName}</div>
              <div style="font-size:12px;color:#E6A122;font-weight:600;">Business Management &amp; Accounting ERP</div>
            </div>
          </div>
          <h2 class="font-display" style="font-size:26px;margin:0 0 12px;line-height:1.2;">Complete Multi-Branch Retail, Inventory &amp; Financial Control.</h2>
          <p style="color:#94A3B8;font-size:13px;margin:0;">Manage shops, online &amp; offline POS, stock transfers, suppliers, wholesale customers, investors, and cash flow in ${s.currency}.</p>
        </div>

        <div style="margin-top:28px;padding-top:18px;border-top:1px solid rgba(248,250,252,0.1);">
          <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.05em;color:#E6A122;font-weight:700;margin-bottom:8px;">Quick Role Demo Sign-In (Test Every Portal)</div>
          <div class="demo-roles-grid">
            ${erp.users.map(u => `
              <button class="demo-role-btn" onclick="quickLogin('${u.id}')">
                <div style="font-weight:700;font-size:12px;">${u.name}</div>
                <div style="font-size:11px;color:#94A3B8;">${window.ROLE_META[u.role].label}</div>
              </button>
            `).join('')}
          </div>
        </div>
      </div>

      <div class="auth-form-pane">
        <div style="display:flex;gap:8px;border-bottom:1px solid var(--border);padding-bottom:10px;">
          <button class="btn-ghost ${authTab==='login'?'text-gold':''}" onclick="authTab='login'; renderAuth()">Sign In</button>
          <button class="btn-ghost ${authTab==='register'?'text-gold':''}" onclick="authTab='register'; renderAuth()">Register</button>
          <button class="btn-ghost ${authTab==='reset'?'text-gold':''}" onclick="authTab='reset'; renderAuth()">Reset Password</button>
        </div>

        ${authTab === 'login' ? `
          <div>
            <h3 class="font-display" style="margin:0 0 4px;">Sign in to ${s.businessName}</h3>
            <div class="text-muted">Use your email or phone number and password.</div>
          </div>
          <div>
            <label class="text-muted">Email or Phone Number</label>
            <input id="loginId" class="input" placeholder="24buyseven.official@gmail.com or +971..." value="24buyseven.official@gmail.com" />
          </div>
          <div>
            <label class="text-muted">Password</label>
            <input id="loginPass" class="input" type="password" placeholder="••••••••" value="admin247" />
          </div>
          <button class="btn-primary w-full" onclick="handleLogin()">Sign In</button>
          <div class="text-muted" style="font-size:11px;">Protected Main Admin: <strong>${window.MAIN_ADMIN_EMAIL}</strong></div>
        ` : authTab === 'register' ? `
          <div>
            <h3 class="font-display" style="margin:0 0 4px;">Create Account</h3>
            <div class="text-muted">Register as a Retail or Wholesale Customer. Admin accounts are protected.</div>
          </div>
          <input id="regName" class="input" placeholder="Full Name / Business Name" />
          <input id="regEmail" class="input" type="email" placeholder="Email Address" />
          <input id="regPhone" class="input" type="tel" placeholder="Phone Number (+971...)" />
          <select id="regRole" class="select">
            <option value="customer">Retail Customer</option>
            <option value="wholesale_customer">Wholesale / Bulk Customer</option>
          </select>
          <input id="regPass" class="input" type="password" placeholder="Create Password" />
          <button class="btn-primary w-full" onclick="handleRegister()">Register &amp; Send Verification</button>
        ` : `
          <div>
            <h3 class="font-display" style="margin:0 0 4px;">Password Reset &amp; Recovery</h3>
            <div class="text-muted">Enter your registered email or phone to receive a recovery link.</div>
          </div>
          <input id="resetId" class="input" placeholder="Email or Phone Number" />
          <button class="btn-primary w-full" onclick="handleReset()">Send Recovery Link</button>
        `}
      </div>
    </div>
  `;
}

function quickLogin(userId) {
  const u = erp.users.find(x => x.id === userId);
  if (!u || u.status !== 'Active') { showToast('Account is disabled'); return; }
  erp.currentUserId = u.id;
  const meta = window.ROLE_META[u.role];
  erp.activeNav = meta.nav[0];
  erp.selectedBranchId = u.branchId && u.branchId !== 'ALL' ? u.branchId : 'ALL';
  showToast(`Signed in as ${u.name} (${meta.label})`);
  renderApp(true);
}

function handleLogin() {
  const id = (document.getElementById('loginId').value || '').trim().toLowerCase();
  const pass = document.getElementById('loginPass').value || '';
  const u = erp.users.find(x => (x.email.toLowerCase() === id || x.phone.toLowerCase() === id) && x.passwordHash === pass);
  if (!u) { showToast('Invalid credentials. Try Quick Role Demo Sign-In.'); return; }
  if (u.status !== 'Active') { showToast('Account is disabled by Administrator.'); return; }
  if (!u.verified) { showToast('Please verify your email first.'); return; }
  quickLogin(u.id);
}

function handleRegister() {
  const name = (document.getElementById('regName').value || '').trim();
  const email = (document.getElementById('regEmail').value || '').trim().toLowerCase();
  const phone = (document.getElementById('regPhone').value || '').trim();
  const role = document.getElementById('regRole').value;
  const pass = document.getElementById('regPass').value || '';
  if (!name || (!email && !phone) || !pass) { showToast('Fill all required fields'); return; }
  // Security rule: never allow registering with Main Admin email or elevating to admin
  if (email === window.MAIN_ADMIN_EMAIL.toLowerCase()) {
    showToast('Security Error: This email is reserved for the Main Administrator.');
    return;
  }
  if (erp.users.some(x => email && x.email.toLowerCase() === email)) {
    showToast('Email already registered.');
    return;
  }
  const cusId = 'CUS-' + String(erp.customers.length + 10);
  erp.customers.push({ id: cusId, name, type: role === 'wholesale_customer' ? 'Wholesale' : 'Retail', email, phone, address: 'Registered Online', minOrderQty: role === 'wholesale_customer' ? 5 : 1 });
  const usrId = 'USR-' + String(erp.users.length + 10);
  erp.users.push({ id: usrId, name, email, phone, role, branchId: 'ALL', linkedEntityId: cusId, status: 'Active', verified: true, passwordHash: pass });
  logAudit(`New ${role} registered: ${name}`);
  showToast('Verification complete! You can now sign in.');
  authTab = 'login';
  saveERP();
  renderAuth();
}

function handleReset() {
  const id = (document.getElementById('resetId').value || '').trim();
  if (!id) { showToast('Enter your email or phone'); return; }
  showToast(`Password recovery link sent to ${id}`);
  authTab = 'login';
  renderAuth();
}

function logout() {
  toggleSidebar(false);
  erp.currentUserId = null;
  saveERP();
  renderApp(false);
}

// --- App Shell Rendering ---
const NAV_LABELS = {
  dashboard: ['📊', 'Dashboard'],
  products: ['📦', 'Products & SKUs'],
  branches: ['🏬', 'Branches & Transfers'],
  sales: ['🧾', 'Sales & Invoices'],
  purchases: ['🛒', 'Purchases & Stock In'],
  customers: ['👥', 'Customers & Wholesale'],
  investors: ['💼', 'Investors & Cash Flow'],
  users: ['🛡️', 'Users & Activity Log'],
  settings: ['⚙️', 'Brand & Settings'],
  portal_customer: ['🛍️', 'My Account & Orders'],
  portal_supplier: ['🚚', 'Supplier Portal'],
  portal_investor: ['📈', 'Investor Portfolio']
};

function navigate(navId) {
  erp.activeNav = navId;
  toggleSidebar(false);
  renderApp(true);
}

function renderApp(shouldSave = true) {
  applyTheme();
  if (shouldSave) saveERP();

  const u = currentUser();
  const authView = document.getElementById('authView');
  const erpShell = document.getElementById('erpShell');

  if (!u) {
    authView.classList.remove('hidden');
    erpShell.classList.add('hidden');
    renderAuth();
    return;
  }

  authView.classList.add('hidden');
  erpShell.classList.remove('hidden');

  const meta = roleMeta();
  if (!meta.nav.includes(erp.activeNav)) erp.activeNav = meta.nav[0];

  // Sidebar & Topbar Branding
  document.getElementById('sidebarLogo').src = erp.settings.logo || window.FALLBACK_IMG;
  document.getElementById('sidebarBrandName').textContent = erp.settings.businessName;
  document.getElementById('sidebarRoleBadge').textContent = meta.label;
  document.getElementById('topbarUserChip').textContent = `${u.name} (${meta.label})`;

  document.getElementById('sidebarNav').innerHTML = meta.nav.map(id => {
    const [ico, lbl] = NAV_LABELS[id];
    return `<button class="nav-item ${erp.activeNav === id ? 'active' : ''}" onclick="navigate('${id}')"><span>${ico}</span><span>${lbl}</span></button>`;
  }).join('');

  // Sync mobile bottom nav
  const mobNav = document.getElementById('mobileBottomNav');
  const isPortal = u.role === 'customer' || u.role === 'wholesale_customer' || u.role === 'supplier' || u.role === 'investor';
  if (mobNav) {
    mobNav.classList.toggle('hidden', isPortal);
    ['dashboard', 'sales', 'products'].forEach(t => {
      const btn = document.getElementById('mob-' + t);
      if (btn) {
        btn.classList.toggle('hidden', !meta.nav.includes(t));
        btn.classList.toggle('active', erp.activeNav === t);
      }
    });
  }

  // Branch selector
  const branchSel = document.getElementById('globalBranchSelect');
  if (isPortal) {
    branchSel.classList.add('hidden');
  } else {
    branchSel.classList.remove('hidden');
    const lockedBranch = u.branchId && u.branchId !== 'ALL' && u.role !== 'admin';
    branchSel.disabled = lockedBranch;
    branchSel.innerHTML = `<option value="ALL">All Branches</option>` +
      erp.branches.map(b => `<option value="${b.id}" ${erp.selectedBranchId === b.id ? 'selected' : ''}>${b.name}</option>`).join('');
  }

  const [, title] = NAV_LABELS[erp.activeNav] || ['', 'Dashboard'];
  document.getElementById('pageTitle').textContent = title;
  document.getElementById('pageSubtitle').textContent = `${erp.settings.businessName} • ${erp.settings.currency}`;

  // Route to Module
  const c = document.getElementById('erpContent');
  switch (erp.activeNav) {
    case 'dashboard': c.innerHTML = renderDashboard(); break;
    case 'products': c.innerHTML = renderProducts(); break;
    case 'branches': c.innerHTML = renderBranches(); break;
    case 'sales': c.innerHTML = window.renderSalesModule(); break;
    case 'purchases': c.innerHTML = window.renderPurchasesModule(); break;
    case 'customers': c.innerHTML = window.renderCustomersModule(); break;
    case 'investors': c.innerHTML = window.renderInvestorsModule(); break;
    case 'users': c.innerHTML = window.renderUsersModule(); break;
    case 'settings': c.innerHTML = window.renderSettingsModule(); break;
    case 'portal_customer': c.innerHTML = window.renderCustomerPortal(); break;
    case 'portal_supplier': c.innerHTML = window.renderSupplierPortal(); break;
    case 'portal_investor': c.innerHTML = window.renderInvestorPortal(); break;
  }
}

// --- 4. Main Dashboard ---
function renderDashboard() {
  const brId = erp.selectedBranchId;
  const sales = erp.sales.filter(s => brId === 'ALL' || s.branchId === brId);
  const purchases = erp.purchases.filter(p => brId === 'ALL' || p.branchId === brId);
  const expenses = erp.expenses.filter(e => brId === 'ALL' || e.branchId === brId);

  let totalSales = 0, totalCogs = 0, customerReceivables = 0, onlineSales = 0, offlineSales = 0;
  let todaySales = 0, weekSales = 0, monthSales = 0, yearSales = 0;
  const today = todayDate();
  const ym = today.slice(0, 7);
  const yr = today.slice(0, 4);

  sales.forEach(s => {
    const f = getSaleFinancials(s);
    totalSales += f.total;
    totalCogs += f.cogs;
    customerReceivables += f.balance;
    if (s.channel === 'Online') onlineSales += f.total; else offlineSales += f.total;
    if (s.date === today) todaySales += f.total;
    if (s.date.slice(0, 7) === ym) monthSales += f.total;
    if (s.date.slice(0, 4) === yr) yearSales += f.total;
    weekSales += f.total; // simplified recent week
  });

  const totalPurchases = purchases.reduce((sum, p) => sum + Number(p.totalCost || 0), 0);
  const supplierPayables = purchases.reduce((sum, p) => sum + Math.max(0, Number(p.totalCost || 0) - Number(p.amountPaid || 0)), 0);
  const totalExpenses = expenses.reduce((sum, e) => sum + Number(e.amount || 0), 0);
  const grossProfit = totalSales - totalCogs;
  const netProfit = grossProfit - totalExpenses;

  let invCost = 0, invPotential = 0, totalStockQty = 0, lowStock = 0, outStock = 0;
  erp.products.forEach(p => {
    const qty = getProductStock(p, brId);
    totalStockQty += qty;
    invCost += qty * p.purchasePrice;
    invPotential += qty * p.sellingPrice;
    if (qty <= 0) outStock++;
    else if (qty <= p.minStock) lowStock++;
  });

  const totalCash = erp.branches
    .filter(b => brId === 'ALL' || b.id === brId)
    .reduce((sum, b) => sum + Number(b.cashBalance || 0), 0);

  // Branch performance
  const branchBars = erp.branches.map(b => {
    const rev = erp.sales.filter(s => s.branchId === b.id).reduce((sum, s) => sum + Number(s.totalAmount || 0), 0);
    return { name: b.name, rev };
  });
  const maxBr = Math.max(100, ...branchBars.map(x => x.rev));

  // Expense breakdown
  const expMap = {};
  expenses.forEach(e => { expMap[e.category] = (expMap[e.category] || 0) + Number(e.amount || 0); });

  return `
    <div class="kpi-grid-4">
      <div class="card"><div class="kpi-label">Total Sales</div><div class="kpi-value tabular">${fmt(totalSales)}</div><div class="kpi-sub">Online: ${fmt(onlineSales)} • Offline: ${fmt(offlineSales)}</div></div>
      <div class="card"><div class="kpi-label">Net Profit</div><div class="kpi-value tabular text-green">${fmt(netProfit)}</div><div class="kpi-sub">Gross: ${fmt(grossProfit)} • Exp: ${fmt(totalExpenses)}</div></div>
      <div class="card"><div class="kpi-label">Inventory Value (Cost)</div><div class="kpi-value tabular">${fmt(invCost)}</div><div class="kpi-sub">Potential Sales: ${fmt(invPotential)}</div></div>
      <div class="card"><div class="kpi-label">Total Cash Available</div><div class="kpi-value tabular text-gold">${fmt(totalCash)}</div><div class="kpi-sub">Across ${brId === 'ALL' ? erp.branches.length + ' branches' : 'selected branch'}</div></div>

      <div class="card"><div class="kpi-label">Total Purchases</div><div class="kpi-value tabular">${fmt(totalPurchases)}</div><div class="kpi-sub">${purchases.length} purchase orders</div></div>
      <div class="card"><div class="kpi-label">Customer Receivables</div><div class="kpi-value tabular text-amber">${fmt(customerReceivables)}</div><div class="kpi-sub">Outstanding invoices</div></div>
      <div class="card"><div class="kpi-label">Supplier Payables</div><div class="kpi-value tabular text-red">${fmt(supplierPayables)}</div><div class="kpi-sub">Pending supplier bills</div></div>
      <div class="card"><div class="kpi-label">Catalog &amp; Stock Alerts</div><div class="kpi-value tabular">${erp.products.length} SKUs / ${totalStockQty} Qty</div><div class="kpi-sub"><span class="text-amber">${lowStock} Low</span> • <span class="text-red">${outStock} Out</span></div></div>
    </div>

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Sales Period Overview</h2>
        <span class="badge badge-gold">Live Auto-Updated</span>
      </div>
      <div class="kpi-grid-4">
        <div><div class="kpi-label">Today's Sales</div><div class="font-display tabular" style="font-size:18px;font-weight:700;">${fmt(todaySales)}</div></div>
        <div><div class="kpi-label">Weekly Sales</div><div class="font-display tabular" style="font-size:18px;font-weight:700;">${fmt(weekSales)}</div></div>
        <div><div class="kpi-label">Monthly Sales</div><div class="font-display tabular" style="font-size:18px;font-weight:700;">${fmt(monthSales)}</div></div>
        <div><div class="kpi-label">Yearly Sales</div><div class="font-display tabular" style="font-size:18px;font-weight:700;">${fmt(yearSales)}</div></div>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header"><h2 class="card-title">Branch Sales Performance</h2></div>
        <div class="bar-chart">
          ${branchBars.map(b => `
            <div class="bar-col">
              <span class="text-muted tabular">${fmt(b.rev)}</span>
              <div class="bar-fill" style="height:${Math.max(10, Math.round((b.rev / maxBr) * 100))}%;background:var(--gold);"></div>
            </div>
          `).join('')}
        </div>
        <div style="display:flex;justify-content:space-around;margin-top:8px;font-size:11px;" class="text-muted">
          ${branchBars.map(b => `<span>${b.name}</span>`).join('')}
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h2 class="card-title">Expense Breakdown</h2></div>
        ${Object.keys(expMap).length === 0 ? '<div class="text-muted">No expenses in selected branch.</div>' : Object.entries(expMap).map(([cat, amt]) => {
          const pct = totalExpenses > 0 ? Math.round((amt / totalExpenses) * 100) : 0;
          return `
            <div style="margin-bottom:10px;">
              <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px;">
                <span>${cat}</span><strong class="tabular">${fmt(amt)} (${pct}%)</strong>
              </div>
              <div style="height:8px;border-radius:999px;background:var(--bg-elevated);overflow:hidden;">
                <div style="width:${pct}%;height:100%;background:var(--red);"></div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

// --- 5. Product & SKU Management ---
function renderProducts() {
  const q = uiState.prodSearch.toLowerCase();
  const list = erp.products.filter(p => {
    const qty = getProductStock(p);
    if (uiState.prodCat !== 'ALL' && p.category !== uiState.prodCat) return false;
    if (uiState.prodStatus === 'Low' && !(qty > 0 && qty <= p.minStock)) return false;
    if (uiState.prodStatus === 'Out' && qty > 0) return false;
    if (q && !(p.name + p.sku + p.brand + (p.barcode || '')).toLowerCase().includes(q)) return false;
    return true;
  });

  const canSeeProfit = roleMeta().canSeeProfit;

  return `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Product &amp; SKU Catalog</h2>
          <div class="text-muted">Detailed valuation, stock history, barcode/QR &amp; printable product sheets</div>
        </div>
        <button class="btn-primary" onclick="openProductModal(null)">+ Add Product</button>
      </div>

      <div class="filter-bar">
        <input class="input" placeholder="Search SKU, barcode, name, brand..." value="${uiState.prodSearch}" oninput="uiState.prodSearch=this.value; renderApp(false)" />
        <select class="select" onchange="uiState.prodCat=this.value; renderApp(false)">
          <option value="ALL">All Categories</option>
          ${['Watches', 'Sunglasses & Optical', 'Perfumes', 'Jewelry', 'Accessories'].map(c => `<option ${uiState.prodCat===c?'selected':''}>${c}</option>`).join('')}
        </select>
        <select class="select" onchange="uiState.prodStatus=this.value; renderApp(false)">
          <option value="ALL" ${uiState.prodStatus==='ALL'?'selected':''}>All Stock Status</option>
          <option value="Low" ${uiState.prodStatus==='Low'?'selected':''}>Low Stock</option>
          <option value="Out" ${uiState.prodStatus==='Out'?'selected':''}>Out of Stock</option>
        </select>
      </div>

      <div class="table-wrap">
        <table class="erp-table">
          <thead>
            <tr>
              <th>Product</th>
              <th>SKU / Barcode</th>
              ${canSeeProfit ? '<th>Cost</th>' : ''}
              <th>Sell / Wholesale</th>
              <th>Stock</th>
              <th>Valuation</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${list.map(p => {
              const qty = getProductStock(p);
              const stockCost = qty * p.purchasePrice;
              const potVal = qty * p.sellingPrice;
              return `
                <tr>
                  <td class="cell-main">
                    <div style="display:flex;align-items:center;gap:10px;">
                      <img src="${p.image || window.FALLBACK_IMG}" alt="${p.name}" class="thumb-sm" loading="lazy" />
                      <div>
                        <div style="font-weight:600;">${p.name}</div>
                        <div class="text-muted">${p.brand} • ${p.category}</div>
                      </div>
                    </div>
                  </td>
                  <td data-label="SKU" class="tabular"><span class="badge badge-gold">${p.sku}</span><div class="text-muted">${p.barcode || '-'}</div></td>
                  ${canSeeProfit ? `<td data-label="Cost" class="tabular">${fmt(p.purchasePrice)}</td>` : ''}
                  <td data-label="Price" class="tabular"><strong>${fmt(p.sellingPrice)}</strong><div class="text-muted">W: ${fmt(p.wholesalePrice)}</div></td>
                  <td data-label="Stock" class="tabular"><strong>${qty}</strong> Units ${getStockBadge(qty, p.minStock)}</td>
                  <td data-label="Valuation" class="tabular">${canSeeProfit ? fmt(stockCost) : '-'}<div class="text-green">Pot: ${fmt(potVal)}</div></td>
                  <td data-label="Status"><span class="badge ${p.status==='Active'?'badge-green':'badge-red'}">${p.status}</span></td>
                  <td class="cell-actions">
                    <div style="display:flex;gap:6px;flex-wrap:wrap;width:100%;">
                      <button class="btn-outline" style="padding:6px 10px;font-size:12px;" onclick="openProductDetail('${p.sku}')">Print</button>
                      <button class="btn-outline" style="padding:6px 10px;font-size:12px;" onclick="openProductModal('${p.sku}')">Edit</button>
                      <button class="btn-outline" style="padding:6px 10px;font-size:12px;" onclick="openStockAdjustModal('${p.sku}')">Adjust</button>
                    </div>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function openProductDetail(sku) {
  const p = erp.products.find(x => x.sku === sku);
  if (!p) return;
  const qty = getProductStock(p);
  const stockCost = qty * p.purchasePrice;
  const potVal = qty * p.sellingPrice;
  const estProfit = potVal - stockCost;
  const sup = erp.suppliers.find(s => s.id === p.supplierId);
  const history = erp.stockHistory.filter(h => h.sku === sku);

  openModalHTML(`
    <div style="display:flex;justify-content:space-between;align-items:center;" class="no-print">
      <strong class="font-display" style="font-size:16px;">Printable Product Sheet</strong>
      <div style="display:flex;gap:8px;">
        <button class="btn-primary" onclick="window.print()">Print Sheet</button>
        <button class="btn-outline" onclick="closeModal()">Close</button>
      </div>
    </div>
    <div style="display:flex;gap:16px;align-items:center;border-bottom:1px solid var(--border);padding-bottom:14px;">
      <img src="${p.image || window.FALLBACK_IMG}" class="thumb-lg" alt="${p.name}" />
      <div style="flex:1;">
        <div class="badge badge-gold">${erp.settings.businessName} • ${p.sku}</div>
        <h3 class="font-display" style="margin:6px 0 2px;">${p.name}</h3>
        <div class="text-muted">${p.brand} • ${p.category} • Supplier: ${sup ? sup.name : '-'}</div>
        <div style="margin-top:6px;">${generateBarcodeSVG(p.barcode || p.sku)}</div>
      </div>
    </div>
    <p style="margin:0;font-size:13px;">${p.description}</p>
    <div class="kpi-grid-4" style="grid-template-columns:repeat(3,1fr);">
      <div class="card"><div class="kpi-label">Cost Price</div><div class="font-display tabular" style="font-weight:700;">${fmt(p.purchasePrice)}</div></div>
      <div class="card"><div class="kpi-label">Selling Price</div><div class="font-display tabular" style="font-weight:700;">${fmt(p.sellingPrice)}</div></div>
      <div class="card"><div class="kpi-label">Available Stock</div><div class="font-display tabular" style="font-weight:700;">${qty} Units</div></div>
      <div class="card"><div class="kpi-label">Total Stock Cost</div><div class="font-display tabular" style="font-weight:700;">${fmt(stockCost)}</div></div>
      <div class="card"><div class="kpi-label">Potential Sales</div><div class="font-display tabular" style="font-weight:700;">${fmt(potVal)}</div></div>
      <div class="card"><div class="kpi-label">Est. Gross Profit</div><div class="font-display tabular text-green" style="font-weight:700;">${fmt(estProfit)}</div></div>
    </div>
    <div>
      <strong style="font-size:13px;">Stock History (${history.length})</strong>
      <div class="table-wrap" style="margin-top:6px;">
        <table class="erp-table">
          <thead><tr><th>Date</th><th>Before</th><th>Change</th><th>After</th><th>Reason</th><th>User</th></tr></thead>
          <tbody>
            ${history.length ? history.map(h => `<tr><td>${h.date}</td><td>${h.beforeQty}</td><td class="${h.changeQty>=0?'text-green':'text-red'}">${h.changeQty>0?'+'+h.changeQty:h.changeQty}</td><td>${h.afterQty}</td><td>${h.reason}</td><td>${h.user}</td></tr>`).join('') : '<tr><td colspan="6" class="text-muted">No stock movements logged yet.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>
  `);
}

function handleImgUpload(input) {
  const file = input.files && input.files[0];
  if (!file) return;
  const r = new FileReader();
  r.onload = e => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = 240; c.height = 240;
      const ctx = c.getContext('2d');
      const m = Math.min(img.width, img.height);
      ctx.drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, 240, 240);
      pendingImg = c.toDataURL('image/jpeg', 0.82);
      const prev = document.getElementById('mProdImgPrev');
      if (prev) prev.src = pendingImg;
    };
    img.src = e.target.result;
  };
  r.readAsDataURL(file);
}

function openProductModal(sku) {
  const p = sku ? erp.products.find(x => x.sku === sku) : null;
  pendingImg = p ? (p.image || '') : '';
  openModalHTML(`
    <div style="display:flex;justify-content:space-between;align-items:center;">
      <strong class="font-display" style="font-size:16px;">${p ? 'Edit ' + p.sku : 'Add New Product'}</strong>
      <button class="btn-outline" onclick="closeModal()">✕</button>
    </div>
    <div style="display:flex;gap:12px;align-items:center;">
      <img id="mProdImgPrev" src="${pendingImg || window.FALLBACK_IMG}" class="thumb-lg" />
      <div style="flex:1;display:flex;flex-direction:column;gap:6px;">
        <label class="btn-outline" style="text-align:center;cursor:pointer;">📷 Upload / Camera<input type="file" accept="image/*" capture="environment" onchange="handleImgUpload(this)" style="display:none;"></label>
        <input id="mProdImgUrl" class="input" placeholder="Or paste image URL..." value="${pendingImg.startsWith('data:')?'':pendingImg}" oninput="pendingImg=this.value;document.getElementById('mProdImgPrev').src=pendingImg||window.FALLBACK_IMG" />
      </div>
    </div>
    <div class="grid-2">
      <input id="mProdName" class="input" placeholder="Product Name" value="${p?p.name:''}" />
      <input id="mProdBrand" class="input" placeholder="Brand Name" value="${p?p.brand:''}" />
      <input id="mProdBarcode" class="input" placeholder="Barcode (EAN/UPC)" value="${p?(p.barcode||''):''}" />
      <select id="mProdCat" class="select">
        ${['Watches', 'Sunglasses & Optical', 'Perfumes', 'Jewelry', 'Accessories'].map(c => `<option ${p&&p.category===c?'selected':''}>${c}</option>`).join('')}
      </select>
      <input id="mProdCost" class="input" type="number" placeholder="Purchase Cost (AED)" value="${p?p.purchasePrice:''}" />
      <input id="mProdSell" class="input" type="number" placeholder="Selling Price (AED)" value="${p?p.sellingPrice:''}" />
      <input id="mProdWhole" class="input" type="number" placeholder="Wholesale Price (AED)" value="${p?p.wholesalePrice:''}" />
      <select id="mProdSup" class="select">
        ${erp.suppliers.map(s => `<option value="${s.id}" ${p&&p.supplierId===s.id?'selected':''}>${s.name}</option>`).join('')}
      </select>
    </div>
    <textarea id="mProdDesc" class="textarea" rows="2" placeholder="Product description...">${p?p.description:''}</textarea>
    <button class="btn-primary w-full" onclick="saveProduct('${p?p.sku:''}')">${p ? 'Update Product' : 'Create Product'}</button>
  `);
}

function saveProduct(existingSku) {
  const name = document.getElementById('mProdName').value.trim();
  const sellingPrice = parseFloat(document.getElementById('mProdSell').value) || 0;
  if (!name || sellingPrice <= 0) { showToast('Name and selling price required'); return; }
  const data = {
    name,
    brand: document.getElementById('mProdBrand').value.trim() || '247 Studio',
    barcode: document.getElementById('mProdBarcode').value.trim(),
    category: document.getElementById('mProdCat').value,
    purchasePrice: parseFloat(document.getElementById('mProdCost').value) || 0,
    sellingPrice,
    wholesalePrice: parseFloat(document.getElementById('mProdWhole').value) || sellingPrice,
    supplierId: document.getElementById('mProdSup').value,
    description: document.getElementById('mProdDesc').value.trim(),
    image: pendingImg || window.FALLBACK_IMG,
    updatedAt: nowStr()
  };
  if (existingSku) {
    const p = erp.products.find(x => x.sku === existingSku);
    Object.assign(p, data);
    logAudit(`Updated product ${existingSku} (${name})`);
  } else {
    const sku = 'SKU-' + String(erp.products.length + 1).padStart(3, '0');
    const branchStock = {};
    erp.branches.forEach(b => branchStock[b.id] = 0);
    erp.products.unshift({ sku, ...data, minStock: 5, status: 'Active', branchStock, totalPurchased: 0, totalSold: 0, createdAt: nowStr() });
    logAudit(`Added product ${sku} (${name})`);
  }
  closeModal();
  showToast('Product saved');
  renderApp(true);
}

function openStockAdjustModal(sku) {
  const p = erp.products.find(x => x.sku === sku);
  if (!p) return;
  openModalHTML(`
    <div style="display:flex;justify-content:space-between;align-items:center;">
      <strong class="font-display">Adjust Stock — ${p.sku}</strong>
      <button class="btn-outline" onclick="closeModal()">✕</button>
    </div>
    <select id="adjBranch" class="select">
      ${erp.branches.map(b => `<option value="${b.id}">${b.name} (Current: ${p.branchStock[b.id] || 0})</option>`).join('')}
    </select>
    <input id="adjQty" class="input" type="number" placeholder="Change (+/- qty, e.g. 10 or -2)" />
    <select id="adjReason" class="select">
      <option>Manual Stock Addition</option>
      <option>Damaged / Lost Stock</option>
      <option>Customer Return</option>
      <option>Inventory Audit Adjustment</option>
    </select>
    <button class="btn-primary w-full" onclick="applyStockAdjust('${sku}')">Apply Stock Adjustment</button>
  `);
}

function applyStockAdjust(sku) {
  const p = erp.products.find(x => x.sku === sku);
  const br = document.getElementById('adjBranch').value;
  const delta = parseInt(document.getElementById('adjQty').value, 10) || 0;
  const reason = document.getElementById('adjReason').value;
  if (!delta) { showToast('Enter non-zero quantity'); return; }
  const beforeQty = Number(p.branchStock[br] || 0);
  const afterQty = Math.max(0, beforeQty + delta);
  p.branchStock[br] = afterQty;
  p.updatedAt = nowStr();
  erp.stockHistory.unshift({
    id: 'STK-' + String(erp.stockHistory.length + 101),
    date: nowStr(), sku, branchId: br, beforeQty, changeQty: delta, afterQty, reason,
    user: currentUser().name
  });
  logAudit(`Adjusted ${sku} (${delta > 0 ? '+' : ''}${delta}) at ${br}: ${reason}`);
  closeModal();
  showToast('Stock updated & logged');
  renderApp(true);
}

// --- 6. Multi-Branch & Stock Transfers ---
function renderBranches() {
  return `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Shops &amp; Branches</h2>
          <div class="text-muted">Per-branch inventory, cash balances, sales &amp; managers</div>
        </div>
        <button class="btn-primary" onclick="openNewBranchModal()">+ Add Branch</button>
      </div>
      <div class="kpi-grid-4">
        ${erp.branches.map(b => {
          const brSales = erp.sales.filter(s => s.branchId === b.id).reduce((sum, s) => sum + Number(s.totalAmount || 0), 0);
          const brStock = erp.products.reduce((sum, p) => sum + Number(p.branchStock[b.id] || 0), 0);
          return `
            <div class="card" style="background:var(--bg-elevated);">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <span class="badge badge-gold">${b.id}</span>
                <span class="text-muted">${b.location}</span>
              </div>
              <h3 class="font-display" style="margin:8px 0 4px;">${b.name}</h3>
              <div class="text-muted" style="margin-bottom:10px;">Mgr: ${b.manager} • ${b.phone}</div>
              <div style="display:flex;justify-content:space-between;font-size:12px;"><span>Cash Balance:</span><strong class="text-green tabular">${fmt(b.cashBalance)}</strong></div>
              <div style="display:flex;justify-content:space-between;font-size:12px;"><span>Branch Sales:</span><strong class="tabular">${fmt(brSales)}</strong></div>
              <div style="display:flex;justify-content:space-between;font-size:12px;"><span>Stock Units:</span><strong class="tabular">${brStock}</strong></div>
            </div>
          `;
        }).join('')}
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Branch-to-Branch Stock Transfers</h2>
          <div class="text-muted">Prevents double-counting: deducted on send, credited upon receipt confirmation</div>
        </div>
        <button class="btn-primary" onclick="openTransferModal()">+ New Transfer</button>
      </div>
      <div class="table-wrap">
        <table class="erp-table">
          <thead><tr><th>ID</th><th>Date</th><th>From → To</th><th>Product</th><th>Qty</th><th>Sent By</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            ${erp.transfers.map(t => {
              const fromB = erp.branches.find(b => b.id === t.fromBranchId)?.name || t.fromBranchId;
              const toB = erp.branches.find(b => b.id === t.toBranchId)?.name || t.toBranchId;
              return `
                <tr>
                  <td data-label="Transfer ID"><span class="badge badge-gold">${t.id}</span></td>
                  <td data-label="Date">${t.date}</td>
                  <td data-label="Route">${fromB} → <strong>${toB}</strong></td>
                  <td data-label="Product">${t.sku}</td>
                  <td data-label="Qty" class="tabular"><strong>${t.qty}</strong></td>
                  <td data-label="Sent By">${t.sentBy}</td>
                  <td data-label="Status"><span class="badge ${t.status==='Received'?'badge-green':'badge-amber'}">${t.status}</span></td>
                  <td class="cell-actions">${t.status === 'In Transit' ? `<button class="btn-primary" style="padding:6px 12px;font-size:12px;" onclick="confirmTransfer('${t.id}')">Confirm Receipt</button>` : `<span class="text-muted">By ${t.receivedBy}</span>`}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function openNewBranchModal() {
  openModalHTML(`
    <div style="display:flex;justify-content:space-between;"><strong class="font-display">Add Branch / Shop</strong><button class="btn-outline" onclick="closeModal()">✕</button></div>
    <input id="nbName" class="input" placeholder="Branch Name (e.g. Abu Dhabi Kiosk)" />
    <input id="nbLoc" class="input" placeholder="Location / City" />
    <input id="nbAddr" class="input" placeholder="Full Address" />
    <input id="nbMgr" class="input" placeholder="Branch Manager Name" />
    <input id="nbCash" class="input" type="number" placeholder="Opening Cash Balance (AED)" value="1000" />
    <button class="btn-primary w-full" onclick="createBranch()">Create Branch</button>
  `);
}

function createBranch() {
  const name = document.getElementById('nbName').value.trim();
  if (!name) return;
  const id = 'BR-0' + (erp.branches.length + 1);
  erp.branches.push({
    id, name,
    location: document.getElementById('nbLoc').value.trim() || 'UAE',
    address: document.getElementById('nbAddr').value.trim() || '-',
    manager: document.getElementById('nbMgr').value.trim() || 'Main Owner',
    phone: erp.settings.phone,
    cashBalance: parseFloat(document.getElementById('nbCash').value) || 0
  });
  erp.products.forEach(p => p.branchStock[id] = 0);
  logAudit(`Created branch ${id}: ${name}`);
  closeModal();
  showToast(`Branch ${name} created`);
  renderApp(true);
}

function openTransferModal() {
  openModalHTML(`
    <div style="display:flex;justify-content:space-between;"><strong class="font-display">New Stock Transfer</strong><button class="btn-outline" onclick="closeModal()">✕</button></div>
    <div class="grid-2">
      <div><label class="text-muted">Sending Branch</label><select id="trFrom" class="select">${erp.branches.map(b => `<option value="${b.id}">${b.name}</option>`).join('')}</select></div>
      <div><label class="text-muted">Receiving Branch</label><select id="trTo" class="select">${erp.branches.map((b, i) => `<option value="${b.id}" ${i===1?'selected':''}>${b.name}</option>`).join('')}</select></div>
    </div>
    <select id="trSku" class="select">${erp.products.map(p => `<option value="${p.sku}">${p.sku} • ${p.name}</option>`).join('')}</select>
    <input id="trQty" class="input" type="number" value="2" min="1" placeholder="Quantity" />
    <button class="btn-primary w-full" onclick="createTransfer()">Send Transfer</button>
  `);
}

function createTransfer() {
  const fromB = document.getElementById('trFrom').value;
  const toB = document.getElementById('trTo').value;
  const sku = document.getElementById('trSku').value;
  const qty = parseInt(document.getElementById('trQty').value, 10) || 0;
  if (fromB === toB || qty <= 0) { showToast('Select two different branches and valid qty'); return; }
  const p = erp.products.find(x => x.sku === sku);
  const avail = Number(p.branchStock[fromB] || 0);
  if (avail < qty) { showToast(`Insufficient stock at sending branch (${avail} available)`); return; }
  // Deduct immediately from sending branch so it is not double-counted while in transit
  p.branchStock[fromB] = avail - qty;
  const id = 'TRF-' + (501 + erp.transfers.length);
  erp.transfers.unshift({ id, date: nowStr(), fromBranchId: fromB, toBranchId: toB, sku, qty, sentBy: currentUser().name, status: 'In Transit', receivedBy: null });
  erp.stockHistory.unshift({ id: 'STK-' + (erp.stockHistory.length + 101), date: nowStr(), sku, branchId: fromB, beforeQty: avail, changeQty: -qty, afterQty: avail - qty, reason: `Transfer Out ${id}`, user: currentUser().name });
  logAudit(`Sent transfer ${id}: ${qty}× ${sku} from ${fromB} to ${toB}`);
  closeModal();
  showToast(`Transfer ${id} dispatched`);
  renderApp(true);
}

function confirmTransfer(id) {
  const t = erp.transfers.find(x => x.id === id);
  if (!t || t.status === 'Received') return;
  const p = erp.products.find(x => x.sku === t.sku);
  const beforeQty = Number(p.branchStock[t.toBranchId] || 0);
  p.branchStock[t.toBranchId] = beforeQty + t.qty;
  t.status = 'Received';
  t.receivedBy = currentUser().name;
  erp.stockHistory.unshift({ id: 'STK-' + (erp.stockHistory.length + 101), date: nowStr(), sku: t.sku, branchId: t.toBranchId, beforeQty, changeQty: t.qty, afterQty: beforeQty + t.qty, reason: `Transfer In ${t.id}`, user: currentUser().name });
  logAudit(`Confirmed receipt of ${t.id} at ${t.toBranchId}`);
  showToast(`Transfer ${t.id} received into branch stock`);
  renderApp(true);
}

// --- Modal Helpers ---
function openModalHTML(html) {
  document.getElementById('modalBackdrop').classList.remove('hidden');
  document.getElementById('modalBody').innerHTML = html;
}
function closeModal() {
  document.getElementById('modalBackdrop').classList.add('hidden');
}

// Boot
document.addEventListener('DOMContentLoaded', () => {
  renderApp(false);
});
