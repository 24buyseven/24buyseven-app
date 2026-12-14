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

window.ROLE_META = {
  admin: {
    label: 'Main Administrator',
    nav: ['dashboard', 'products', 'branches', 'sales', 'purchases', 'customers', 'investors', 'users', 'settings'],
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
    theme: 'dark', // 'dark' | 'light'
    activeNav: 'dashboard',
    selectedBranchId: 'ALL',
    currentUserId: null, // null -> show Auth Gate
    settings: {
      businessName: '24BuySeven',
      tagline: 'Style & Essentials, Open 24/7 • See It Live. Love It Daily.',
      adminEmail: '',
      phone: '+971 50 247 0000',
      address: 'Dubai Mall & Live Commerce Hub, Dubai, UAE',
      website: '24buyseven.com',
      social: '@24buyseven',
      currency: 'AED',
      taxRate: 5,
      logo: 'assets/app_icon_512x512.png',
      invoiceFooter: 'Thank you for shopping with 24BuySeven. Verified live & delivered fast.'
    },
    users: [
      { id: 'USR-01', name: 'Main Owner', email: window.MAIN_ADMIN_EMAIL, phone: '+971502470000', role: 'admin', branchId: 'ALL', status: 'Active', verified: true, passwordHash: 'admin247' },
      { id: 'USR-02', name: 'Tariq Al Mansoor', email: 'tariq.mgr@24buyseven.com', phone: '+971502470002', role: 'branch_manager', branchId: 'BR-01', status: 'Active', verified: true, passwordHash: 'demo123' },
      { id: 'USR-03', name: 'Aisha Cashier', email: 'aisha.pos@24buyseven.com', phone: '+971502470003', role: 'cashier', branchId: 'BR-01', status: 'Active', verified: true, passwordHash: 'demo123' },
      { id: 'USR-04', name: 'Bilal Stock', email: 'bilal.inv@24buyseven.com', phone: '+971502470004', role: 'inventory_manager', branchId: 'BR-02', status: 'Active', verified: true, passwordHash: 'demo123' },
      { id: 'USR-05', name: 'Al Noor Wholesale', email: 'orders@alnoor-retail.ae', phone: '+971502470005', role: 'wholesale_customer', branchId: 'ALL', linkedEntityId: 'CUS-02', status: 'Active', verified: true, passwordHash: 'demo123' },
      { id: 'USR-06', name: 'Sarah Ahmed', email: 'sarah.ahmed@example.com', phone: '+971502470006', role: 'customer', branchId: 'ALL', linkedEntityId: 'CUS-01', status: 'Active', verified: true, passwordHash: 'demo123' },
      { id: 'USR-07', name: 'Global Timepieces Ltd', email: 'supply@globaltimepieces.com', phone: '+971502470007', role: 'supplier', branchId: 'ALL', linkedEntityId: 'SUP-01', status: 'Active', verified: true, passwordHash: 'demo123' },
      { id: 'USR-08', name: 'Zayd Al Hashimi', email: 'zayd.investor@24buyseven.com', phone: '+971502470008', role: 'investor', branchId: 'ALL', linkedEntityId: 'INVST-01', status: 'Active', verified: true, passwordHash: 'demo123' }
    ],
    branches: [
      { id: 'BR-01', name: 'Dubai Mall Kiosk', location: 'Downtown Dubai', address: 'Level 2, Fashion Catwalk Kiosk K-14', manager: 'Tariq Al Mansoor', phone: '+971 4 247 1001', cashBalance: 4850 },
      { id: 'BR-02', name: 'Online Live Hub', location: 'Al Quoz Studio', address: 'Warehouse 8, Al Quoz Industrial 3', manager: 'Main Owner', phone: '+971 4 247 1002', cashBalance: 9420 },
      { id: 'BR-03', name: 'Marina Walk Stall', location: 'Dubai Marina', address: 'Promenade Stall M-04', manager: 'Aisha Cashier', phone: '+971 4 247 1003', cashBalance: 2150 }
    ],
    suppliers: [
      { id: 'SUP-01', name: 'Global Timepieces Ltd', contact: 'Karim Haddad', phone: '+971 55 100 2200', email: 'supply@globaltimepieces.com', address: 'Deira Gold Souq, Dubai' },
      { id: 'SUP-02', name: 'OpticSource Co', contact: 'Elena Vance', phone: '+971 55 300 4400', email: 'orders@opticsource.ae', address: 'JLT Cluster D, Dubai' },
      { id: 'SUP-03', name: 'Al Noor Fragrances', contact: 'Faisal Al Noor', phone: '+971 55 500 6600', email: 'b2b@alnoorperfumes.ae', address: 'Sharjah Industrial 4' }
    ],
    customers: [
      { id: 'CUS-01', name: 'Sarah Ahmed', type: 'Retail', email: 'sarah.ahmed@example.com', phone: '+971 50 111 2233', address: 'Jumeirah 1, Dubai', minOrderQty: 1 },
      { id: 'CUS-02', name: 'Al Noor Wholesale', type: 'Wholesale', email: 'orders@alnoor-retail.ae', phone: '+971 50 444 5566', address: 'Al Ain Center, Bur Dubai', minOrderQty: 5 },
      { id: 'CUS-03', name: 'Omar Khan', type: 'Retail', email: 'omar.khan@example.com', phone: '+971 52 777 8899', address: 'Business Bay, Dubai', minOrderQty: 1 },
      { id: 'CUS-04', name: 'Walk-in Customer', type: 'Retail', email: '-', phone: '-', address: 'Counter Sale', minOrderQty: 1 }
    ],
    products: [
      {
        sku: 'SKU-001', barcode: '6291041500011', name: 'Classic Chronograph Watch', brand: 'TimeCraft',
        category: 'Watches', description: 'Stainless steel 42mm water-resistant chronograph wristwatch.',
        image: 'assets/products/chrono_watch.jpg', supplierId: 'SUP-01',
        purchasePrice: 45, sellingPrice: 95, wholesalePrice: 72, minStock: 5, status: 'Active',
        branchStock: { 'BR-01': 8, 'BR-02': 10, 'BR-03': 4 },
        totalPurchased: 25, totalSold: 3, createdAt: '2026-10-01 09:00', updatedAt: '2026-12-11 16:40'
      },
      {
        sku: 'SKU-002', barcode: '6291041500028', name: 'Minimalist Leather Watch', brand: 'TimeCraft',
        category: 'Watches', description: 'Slim quartz dress watch with genuine black leather strap.',
        image: 'assets/products/leather_watch.jpg', supplierId: 'SUP-01',
        purchasePrice: 30, sellingPrice: 68, wholesalePrice: 50, minStock: 5, status: 'Active',
        branchStock: { 'BR-01': 2, 'BR-02': 1, 'BR-03': 1 },
        totalPurchased: 12, totalSold: 8, createdAt: '2026-10-03 10:15', updatedAt: '2026-12-09 19:05'
      },
      {
        sku: 'SKU-003', barcode: '6291041500035', name: 'Polarized Aviator Shades', brand: 'SunLux',
        category: 'Sunglasses & Optical', description: 'UV400 polarized gold-frame aviator sunglasses.',
        image: 'assets/products/aviator_shades.jpg', supplierId: 'SUP-02',
        purchasePrice: 22, sellingPrice: 55, wholesalePrice: 40, minStock: 6, status: 'Active',
        branchStock: { 'BR-01': 12, 'BR-02': 15, 'BR-03': 6 },
        totalPurchased: 40, totalSold: 7, createdAt: '2026-10-05 11:30', updatedAt: '2026-12-11 16:40'
      },
      {
        sku: 'SKU-004', barcode: '6291041500042', name: 'Oud Royale Eau de Parfum', brand: 'Al Noor',
        category: 'Perfumes', description: 'Long-lasting 100ml luxury amber Oud fragrance.',
        image: 'assets/products/oud_perfume.jpg', supplierId: 'SUP-03',
        purchasePrice: 28, sellingPrice: 75, wholesalePrice: 54, minStock: 5, status: 'Active',
        branchStock: { 'BR-01': 5, 'BR-02': 8, 'BR-03': 3 },
        totalPurchased: 20, totalSold: 4, createdAt: '2026-10-08 14:00', updatedAt: '2026-12-10 20:15'
      },
      {
        sku: 'SKU-005', barcode: '6291041500059', name: 'Sterling Curb Chain', brand: '247 Studio',
        category: 'Jewelry', description: '925 sterling silver 20-inch curb chain necklace.',
        image: 'assets/products/curb_chain.jpg', supplierId: 'SUP-01',
        purchasePrice: 35, sellingPrice: 85, wholesalePrice: 62, minStock: 4, status: 'Active',
        branchStock: { 'BR-01': 0, 'BR-02': 0, 'BR-03': 0 },
        totalPurchased: 10, totalSold: 10, createdAt: '2026-10-12 12:00', updatedAt: '2026-12-08 15:50'
      },
      {
        sku: 'SKU-006', barcode: '6291041500066', name: 'Signature Watch & Eyewear Set', brand: '247 Studio',
        category: 'Accessories', description: 'Luxury gift box with watch and sunglasses.',
        image: 'assets/products/gift_set.jpg', supplierId: 'SUP-01',
        purchasePrice: 52, sellingPrice: 105, wholesalePrice: 80, minStock: 4, status: 'Active',
        branchStock: { 'BR-01': 4, 'BR-02': 6, 'BR-03': 2 },
        totalPurchased: 15, totalSold: 3, createdAt: '2026-10-15 16:00', updatedAt: '2026-12-11 18:22'
      }
    ],
    stockHistory: [
      { id: 'STK-101', date: '2026-12-11 18:22', sku: 'SKU-006', branchId: 'BR-02', beforeQty: 8, changeQty: -2, afterQty: 6, reason: 'Online Sale INV-2012', user: 'Main Owner' },
      { id: 'STK-102', date: '2026-12-11 16:40', sku: 'SKU-001', branchId: 'BR-01', beforeQty: 9, changeQty: -1, afterQty: 8, reason: 'Offline Sale INV-2011', user: 'Aisha Cashier' },
      { id: 'STK-103', date: '2026-12-10 10:00', sku: 'SKU-003', branchId: 'BR-02', beforeQty: 5, changeQty: 10, afterQty: 15, reason: 'Supplier Purchase PUR-1003', user: 'Bilal Stock' }
    ],
    transfers: [
      { id: 'TRF-501', date: '2026-12-10 15:30', fromBranchId: 'BR-02', toBranchId: 'BR-01', sku: 'SKU-001', qty: 4, sentBy: 'Bilal Stock', status: 'Received', receivedBy: 'Tariq Al Mansoor' },
      { id: 'TRF-502', date: '2026-12-12 09:15', fromBranchId: 'BR-02', toBranchId: 'BR-03', sku: 'SKU-003', qty: 3, sentBy: 'Bilal Stock', status: 'In Transit', receivedBy: null }
    ],
    sales: [
      {
        id: 'INV-2012', date: '2026-12-11', time: '18:22', branchId: 'BR-02', channel: 'Online',
        customerId: 'CUS-01', customerName: 'Sarah Ahmed', salesperson: 'Main Owner',
        method: 'COD', totalAmount: 210, amountPaid: 0, discount: 0, tax: 0, status: 'Unpaid',
        items: [{ sku: 'SKU-006', name: 'Signature Watch & Eyewear Set', brand: '247 Studio', qty: 2, unitPrice: 105, unitCost: 52 }]
      },
      {
        id: 'INV-2011', date: '2026-12-11', time: '16:40', branchId: 'BR-01', channel: 'Offline',
        customerId: 'CUS-03', customerName: 'Omar Khan', salesperson: 'Aisha Cashier',
        method: 'Card', totalAmount: 140, amountPaid: 140, discount: 10, tax: 0, status: 'Paid',
        items: [
          { sku: 'SKU-001', name: 'Classic Chronograph Watch', brand: 'TimeCraft', qty: 1, unitPrice: 95, unitCost: 45 },
          { sku: 'SKU-003', name: 'Polarized Aviator Shades', brand: 'SunLux', qty: 1, unitPrice: 55, unitCost: 22 }
        ]
      },
      {
        id: 'INV-2010', date: '2026-12-10', time: '20:15', branchId: 'BR-01', channel: 'Offline',
        customerId: 'CUS-04', customerName: 'Walk-in Customer', salesperson: 'Aisha Cashier',
        method: 'Cash', totalAmount: 225, amountPaid: 225, discount: 0, tax: 0, status: 'Paid',
        items: [{ sku: 'SKU-004', name: 'Oud Royale Eau de Parfum', brand: 'Al Noor', qty: 3, unitPrice: 75, unitCost: 28 }]
      },
      {
        id: 'INV-2009', date: '2026-12-09', time: '19:05', branchId: 'BR-02', channel: 'Online',
        customerId: 'CUS-02', customerName: 'Al Noor Wholesale', salesperson: 'Main Owner',
        method: 'Bank Transfer', totalAmount: 500, amountPaid: 250, discount: 0, tax: 0, status: 'Partial',
        items: [{ sku: 'SKU-002', name: 'Minimalist Leather Watch', brand: 'TimeCraft', qty: 10, unitPrice: 50, unitCost: 30 }]
      },
      {
        id: 'INV-2008', date: '2026-12-08', time: '15:50', branchId: 'BR-03', channel: 'Offline',
        customerId: 'CUS-03', customerName: 'Omar Khan', salesperson: 'Aisha Cashier',
        method: 'Card', totalAmount: 255, amountPaid: 255, discount: 0, tax: 0, status: 'Paid',
        items: [{ sku: 'SKU-005', name: 'Sterling Curb Chain', brand: '247 Studio', qty: 3, unitPrice: 85, unitCost: 35 }]
      }
    ],
    purchases: [
      { id: 'PUR-1001', date: '2026-10-10 11:00', supplierId: 'SUP-01', supplierName: 'Global Timepieces Ltd', branchId: 'BR-02', sku: 'SKU-001', productName: 'Classic Chronograph Watch', qty: 15, unitCost: 45, totalCost: 675, amountPaid: 675, method: 'Bank Transfer', status: 'Paid', notes: 'Initial stock batch' },
      { id: 'PUR-1002', date: '2026-11-18 14:20', supplierId: 'SUP-03', supplierName: 'Al Noor Fragrances', branchId: 'BR-01', sku: 'SKU-004', productName: 'Oud Royale Eau de Parfum', qty: 10, unitCost: 28, totalCost: 280, amountPaid: 150, method: 'Cash', status: 'Partial', notes: 'Balance due Net 15' },
      { id: 'PUR-1003', date: '2026-12-10 10:00', supplierId: 'SUP-02', supplierName: 'OpticSource Co', branchId: 'BR-02', sku: 'SKU-003', productName: 'Polarized Aviator Shades', qty: 10, unitCost: 22, totalCost: 220, amountPaid: 220, method: 'Card', status: 'Paid', notes: 'Restock for holiday live' }
    ],
    expenses: [
      { id: 'EXP-101', date: '2026-12-11 14:10', branchId: 'BR-01', category: 'Stall / Table Rental', description: 'Dubai Mall Kiosk Fee', amount: 120, method: 'Cash', recordedBy: 'Tariq Al Mansoor' },
      { id: 'EXP-102', date: '2026-12-10 11:30', branchId: 'BR-02', category: 'Marketing & Advertising', description: 'Live Commerce TikTok & IG Ads', amount: 150, method: 'Card', recordedBy: 'Main Owner' },
      { id: 'EXP-103', date: '2026-12-09 09:45', branchId: 'BR-02', category: 'Packaging', description: 'Branded gold-trim gift boxes', amount: 65, method: 'Cash', recordedBy: 'Bilal Stock' }
    ],
    investors: [
      { id: 'INVST-01', name: 'Zayd Al Hashimi', contact: '+971 50 900 1122', email: 'zayd.investor@24buyseven.com', sharePct: 30, initialCapital: 15000, contributions: 2000, withdrawals: 1200, profitDistributed: 850, startDate: '2026-09-01' },
      { id: 'INVST-02', name: 'Main Owner (Founder)', contact: '+971 50 247 0000', email: '', sharePct: 70, initialCapital: 35000, contributions: 0, withdrawals: 0, profitDistributed: 1980, startDate: '2026-09-01' }
    ],
    cashLedger: [
      { id: 'CSH-01', date: '2026-12-12 09:00', type: 'Contribution', amount: 2000, person: 'Zayd Al Hashimi', holder: 'Main Owner (Bank)', branchId: 'BR-02', note: 'Q4 inventory expansion capital' },
      { id: 'CSH-02', date: '2026-12-11 14:10', type: 'Expense', amount: -120, person: 'Tariq Al Mansoor', holder: 'Dubai Mall Kiosk Till', branchId: 'BR-01', note: 'Kiosk rental fee' },
      { id: 'CSH-03', date: '2026-12-11 16:40', type: 'Sale Inflow', amount: 140, person: 'Aisha Cashier', holder: 'Card Terminal / Bank', branchId: 'BR-01', note: 'INV-2011 payment' },
      { id: 'CSH-04', date: '2026-12-10 18:00', type: 'Withdrawal', amount: -1200, person: 'Zayd Al Hashimi', holder: 'Zayd Al Hashimi', branchId: 'BR-02', note: 'Investor draw' }
    ],
    auditLogs: [
      { id: 'LOG-01', time: '2026-12-12 09:15', user: 'Bilal Stock', role: 'inventory_manager', action: 'Created Stock Transfer TRF-502 (3× SKU-003 -> Marina Walk Stall)' },
      { id: 'LOG-02', time: '2026-12-11 18:22', user: 'Main Owner', role: 'admin', action: 'Recorded Online Sale INV-2012 (AED 210, COD Unpaid)' },
      { id: 'LOG-03', time: '2026-12-11 16:40', user: 'Aisha Cashier', role: 'cashier', action: 'Recorded Offline Sale INV-2011 (AED 140, Card Paid)' }
    ]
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
    verified: true,
    passwordHash: userObj.passwordHash || ''
  };
  return {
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
