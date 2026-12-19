// 24BuySeven ERP — Data Model, RBAC & Seed Store

window.ERP_STORAGE_KEY = '24buyseven_erp_v2';
window.MAIN_ADMIN_EMAIL = '24buyseven.official@gmail.com';
window.FALLBACK_IMG = 'assets/app_icon_512x512.png';

window.isMainOwnerEmail = function(email) {
  return String(email || '').trim().toLowerCase() === window.MAIN_ADMIN_EMAIL;
};
window.safeDisplayEmail = function(email) {
  return window.isMainOwnerEmail(email) ? '' : String(email || '');
};
window.getAccountKey = function(email) {
  const norm = String(email || '').trim().toLowerCase();
  if (!norm || window.isMainOwnerEmail(norm)) return 'main';
  return 'acct_' + norm.replace(/[^a-z0-9]/g, '_');
};

window.ico = function(name, size = 15) {
  const paths = {
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
    moon: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
    user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    userPlus: '<path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><path d="M20 8v6M23 11h-6"/>',
    users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    store: '<path d="M3 9l1-5h16l1 5"/><path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/><path d="M5 12v8h14v-8"/>',
    cart: '<circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/>',
    briefcase: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
    gallery: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/>',
    mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
    box: '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><path d="M3.27 6.96L12 12.01l8.73-5.05M12 22.08V12"/>',
    chart: '<path d="M3 3v18h18"/><rect x="7" y="10" width="3" height="7"/><rect x="12" y="6" width="3" height="11"/><rect x="17" y="13" width="3" height="4"/>',
    trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
    close: '<path d="M18 6L6 18M6 6l12 12"/>',
    eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
    eyeOff: '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>',
    message: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    mic: '<path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/>',
    sparkles: '<path d="M12 3l1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8z"/><path d="M5 3v4M3 5h4M19 17v4M17 19h4"/>'
  };
  const d = paths[name] || paths.box;
  return `<svg class="ico-svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
};

window.ROLE_META = {
  admin: {
    label: 'Main Administrator',
    nav: ['dashboard', 'products', 'branches', 'sales', 'purchases', 'customers', 'investors', 'marketing', 'users', 'settings'],
    canOverrideStock: true,
    canSeeProfit: true,
    canEditSettings: true
  },
  branch_manager: {
    label: 'Branch Manager',
    nav: ['dashboard', 'products', 'branches', 'sales', 'purchases', 'customers'],
    canOverrideStock: true,
    canSeeProfit: true,
    canEditSettings: false
  },
  cashier: {
    label: 'Shop Employee / Cashier',
    nav: ['sales', 'products', 'customers'],
    canOverrideStock: false,
    canSeeProfit: false,
    canEditSettings: false
  },
  inventory_manager: {
    label: 'Inventory Manager',
    nav: ['products', 'branches', 'purchases'],
    canOverrideStock: true,
    canSeeProfit: false,
    canEditSettings: false
  },
  wholesale_customer: {
    label: 'Wholesale Customer',
    nav: ['portal_customer'],
    canOverrideStock: false,
    canSeeProfit: false,
    canEditSettings: false
  },
  customer: {
    label: 'Retail Customer',
    nav: ['portal_customer'],
    canOverrideStock: false,
    canSeeProfit: false,
    canEditSettings: false
  },
  supplier: {
    label: 'Supplier',
    nav: ['portal_supplier'],
    canOverrideStock: false,
    canSeeProfit: false,
    canEditSettings: false
  },
  investor: {
    label: 'Investor / Shareholder',
    nav: ['portal_investor'],
    canOverrideStock: false,
    canSeeProfit: true,
    canEditSettings: false
  }
};

window.createDefaultERPState = function() {
  return {
    version: 0,
    theme: 'dark',
    activeNav: 'stock',
    selectedBranchId: 'ALL',
    currentUserId: null,
    settings: {
      businessName: '24BuySeven',
      tagline: 'POS, Stock & Profit Manager',
      adminEmail: '',
      phone: '',
      address: '',
      website: '24buyseven.com',
      social: '@24buyseven',
      currency: 'AED',
      taxRate: 0,
      logo: 'assets/app_icon_512x512.png',
      invoiceFooter: 'Thank you for shopping with 24BuySeven.'
    },
    users: [
      { id: 'USR-01', name: 'Main Owner', email: window.MAIN_ADMIN_EMAIL, phone: '', role: 'admin', branchId: 'ALL', status: 'Active', verified: true }
    ],
    branches: [
      { id: 'BR-01', name: 'Main Store', location: 'Primary', address: '', manager: 'Main Owner', phone: '', cashBalance: 0 }
    ],
    suppliers: [],
    customers: [
      { id: 'CUS-01', name: 'Walk-in Customer', type: 'Retail', email: '-', phone: '-', address: 'Counter Sale', minOrderQty: 1 }
    ],
    products: [],
    stockHistory: [],
    transfers: [],
    stockTransfers: [],
    sales: [],
    purchases: [],
    expenses: [],
    investors: [],
    cashLedger: [],
    auditLogs: []
  };
};

window.createAccountERPState = function(userObj) {
  const owner = {
    id: userObj.id || 'USR-01',
    name: userObj.name || 'Store Owner',
    email: userObj.email || '',
    phone: userObj.phone || '',
    role: 'admin',
    branchId: 'ALL',
    status: 'Active',
    verified: true
  };
  return {
    version: 0,
    theme: 'dark',
    activeNav: 'stock',
    selectedBranchId: 'ALL',
    currentUserId: owner.id,
    accountKey: window.getAccountKey(owner.email),
    settings: {
      businessName: userObj.businessName || userObj.name || 'My Store',
      tagline: 'POS, Stock & Profit Manager',
      adminEmail: owner.email,
      phone: owner.phone || '',
      address: '',
      website: '',
      social: '',
      currency: 'AED',
      taxRate: 0,
      logo: 'assets/app_icon_512x512.png',
      invoiceFooter: 'Thank you for your business.'
    },
    users: [owner],
    branches: [
      { id: 'BR-01', name: 'Main Store', location: 'Primary', address: '', manager: owner.name, phone: owner.phone || '', cashBalance: 0 }
    ],
    suppliers: [],
    customers: [
      { id: 'CUS-01', name: 'Walk-in Customer', type: 'Retail', email: '-', phone: '-', address: 'Counter Sale', minOrderQty: 1 }
    ],
    products: [],
    stockHistory: [],
    transfers: [],
    stockTransfers: [],
    sales: [],
    purchases: [],
    expenses: [],
    investors: [],
    cashLedger: [],
    auditLogs: []
  };
};
