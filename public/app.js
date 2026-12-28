// 24BuySeven — BusinessX-Matched Core Flow + Advance ERP Mega-Menu

const ACTIVE_ACCOUNT_KEY = '24buyseven_active_account';
const LOCAL_ACCOUNTS_KEY = '24buyseven_local_accounts';

function getLocalAccounts() {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_ACCOUNTS_KEY) || '{}') || {};
  } catch (e) { return {}; }
}
function saveLocalAccountRecord(email, record) {
  try {
    const all = getLocalAccounts();
    all[String(email || '').trim().toLowerCase()] = record;
    localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(all));
  } catch (e) {}
}

window._activeAccountKey = localStorage.getItem(ACTIVE_ACCOUNT_KEY) || '';

function storageKeyForAccount(accountKey) {
  return window.ERP_STORAGE_KEY + '_' + (accountKey || 'main');
}

const SEED_PROD_SIGS = new Set([
  'SKU-001|Classic Chronograph Watch|2026-10-01 09:00',
  'SKU-002|Minimalist Leather Watch|2026-10-05 12:00',
  'SKU-003|Polarized Aviator Shades|2026-10-12 10:30',
  'SKU-004|Oud Royale Eau de Parfum|2026-10-20 14:15',
  'SKU-005|Sterling Curb Chain|2026-11-01 11:00',
  'SKU-006|Signature Watch & Eyewear Set|2026-11-10 09:30'
]);
const SEED_SALE_SIGS = new Set([
  'INV-2012|2026-12-11|210',
  'INV-2011|2026-12-11|140',
  'INV-2010|2026-12-10|225',
  'INV-2009|2026-12-09|500',
  'INV-2008|2026-12-08|255'
]);
const SEED_EXP_SIGS = new Set([
  'EXP-101|Dubai Mall Kiosk Fee|120',
  'EXP-102|Live Commerce TikTok & IG Ads|150',
  'EXP-103|Branded gold-trim gift boxes|65'
]);

function pruneUntouchedSampleSeedData(state) {
  if (!state || typeof state !== 'object') return false;
  let changed = false;
  if (Array.isArray(state.products)) {
    const next = state.products.filter(p => !SEED_PROD_SIGS.has(`${p.sku}|${p.name}|${p.createdAt || ''}`));
    if (next.length !== state.products.length) { state.products = next; changed = true; }
  }
  if (Array.isArray(state.sales)) {
    const next = state.sales.filter(s => !SEED_SALE_SIGS.has(`${s.id}|${s.date}|${s.totalAmount}`));
    if (next.length !== state.sales.length) { state.sales = next; changed = true; }
  }
  if (Array.isArray(state.expenses)) {
    const next = state.expenses.filter(e => !SEED_EXP_SIGS.has(`${e.id}|${e.description}|${e.amount}`));
    if (next.length !== state.expenses.length) { state.expenses = next; changed = true; }
  }
  if (Array.isArray(state.users)) {
    const demoEmails = new Set(['tariq.mgr@24buyseven.com', 'aisha.pos@24buyseven.com', 'bilal.inv@24buyseven.com', 'orders@alnoor-retail.ae', 'sarah.ahmed@example.com', 'supply@globaltimepieces.com', 'zayd.investor@24buyseven.com']);
    const next = state.users.filter(u => !demoEmails.has(String(u.email || '').toLowerCase())).map(u => {
      const c = { ...u };
      delete c.passwordHash;
      return c;
    });
    if (next.length !== state.users.length) { state.users = next; changed = true; }
  }
  return changed;
}

function loadAccountERP(accountKey, userObj = null) {
  const key = accountKey || 'main';
  try {
    const raw = localStorage.getItem(storageKeyForAccount(key));
    if (raw) {
      const parsed = JSON.parse(raw);
      const base = key === 'main' ? window.createDefaultERPState() : window.createAccountERPState(userObj || {});
      const state = { ...base, ...parsed, accountKey: key };
      if (pruneUntouchedSampleSeedData(state)) {
        try { localStorage.setItem(storageKeyForAccount(key), JSON.stringify(state)); } catch (e) {}
      }
      return state;
    }
  } catch (e) {}
  return key === 'main' ? window.createDefaultERPState() : window.createAccountERPState(userObj || {});
}

function loadERP() {
  if (!window._activeAccountKey) return window.createAccountERPState({ id: null, name: 'Guest', email: '' });
  return loadAccountERP(window._activeAccountKey);
}

let erp = loadERP();
if (!window._activeAccountKey) erp.currentUserId = null;
let authTab = 'login';
let pendingImg = '';
let pendingExpBlob = null;
let pendingExpPreview = '';
let pendingExpRemoved = false;
let addCart = [{ sku: 'SKU-001', qty: 1 }];
let uiState = {
  addTabMode: 'add',    // 'add' | 'edit' | 'expenses'
  editProductSku: '',
  editExpenseId: '',
  addSizeEnabled: false,
  saleSelectedSku: 'SKU-001',
  saleQty: 1,
  saleCustomTotal: '',
  saleShowCustomer: false,
  chartMode: 'sales',   // 'sales' | 'profit'
  prodSearch: '',
  prodCat: 'ALL',
  prodStatus: 'ALL',
  salesSearch: '',
  salesFilter: 'ALL',   // ALL | Paid | Unpaid | Online | Offline
  salesCategory: 'ALL',
  salesDatePreset: 'all', // today | yesterday | 7d | 30d | month | last_month | year | all | custom
  salesFrom: '',
  salesTo: '',
  salesDrillCategory: '',
  expSearch: '',
  custType: 'ALL',
  advanceOpen: false,
  openPickerId: '',
  reportPeriod: 'all',
  reportFrom: '',
  reportTo: '',
  reportCalMonth: '',
  reportCalOpen: false
};

let _isApplyingRemote = false;
window._initialCloudPulled = false;

function mergeUniqueByKey(primaryList, secondaryList, keyField) {
  const out = [];
  const seen = new Set();
  (Array.isArray(primaryList) ? primaryList : []).forEach(item => {
    const k = item && item[keyField];
    if (k && !seen.has(k)) { seen.add(k); out.push(item); }
    else if (!k) out.push(item);
  });
  (Array.isArray(secondaryList) ? secondaryList : []).forEach(item => {
    const k = item && item[keyField];
    if (k && !seen.has(k)) { seen.add(k); out.push(item); }
  });
  return out;
}

function backfillLegacyLocalData(accountKey) {
  const legacyKeys = ['24buyseven_erp_v2', '24buyseven_erp_v1', '24buyseven_guest_v1'];
  const before = {
    products: (erp.products || []).length,
    sales: (erp.sales || []).length,
    expenses: (erp.expenses || []).length
  };
  let migrated = 0;
  legacyKeys.forEach(lk => {
    if (localStorage.getItem(`24buyseven_migrated_${lk}_${accountKey}`)) return;
    try {
      const raw = localStorage.getItem(lk);
      if (!raw) return;
      const leg = JSON.parse(raw);
      if (leg && typeof leg === 'object') {
        const pLen = (erp.products || []).length;
        const sLen = (erp.sales || []).length;
        const eLen = (erp.expenses || []).length;
        if (Array.isArray(leg.products) && leg.products.length) {
          erp.products = mergeUniqueByKey(erp.products, leg.products, 'sku');
        }
        if (Array.isArray(leg.sales) && leg.sales.length) {
          erp.sales = mergeUniqueByKey(erp.sales, leg.sales, 'id');
        }
        if (Array.isArray(leg.expenses) && leg.expenses.length) {
          erp.expenses = mergeUniqueByKey(erp.expenses, leg.expenses, 'id');
        }
        migrated += (erp.products.length - pLen) + (erp.sales.length - sLen) + (erp.expenses.length - eLen);
      }
      localStorage.setItem(`24buyseven_migrated_${lk}_${accountKey}`, '1');
    } catch (e) {}
  });
  if (migrated > 0) {
    console.info('[24BuySeven Migration]', { accountKey, before, after: { products: erp.products.length, sales: erp.sales.length, expenses: erp.expenses.length }, migrated });
  }
  return migrated;
}

function saveERP(opts = {}) {
  if (!window._activeAccountKey) return;
  if (opts && opts.forceReplace) {
    erp.syncEpoch = Date.now();
  }
  try { localStorage.setItem(storageKeyForAccount(window._activeAccountKey), JSON.stringify(erp)); } catch (e) {}
  if (_isApplyingRemote) return;
  const u = currentUser();
  const meta = u ? { updatedBy: u.email || u.name, updatedByRole: u.role } : { updatedBy: 'system', updatedByRole: 'admin' };
  if (opts && opts.forceReplace) meta.forceReplace = true;
  const canPush = u && ['admin', 'branch_manager', 'inventory_manager', 'cashier'].includes(u.role);
  if (canPush) {
    if (!window._initialCloudPulled) {
      if (window._fbSyncState && window._fbSyncState.hasCloud) {
        window._pendingPushState = { state: erp, meta };
      }
    } else if (window.pushToFirebase) {
      window.pushToFirebase(erp, meta);
    }
  }
  if (window.syncSellerMarketplace && u && ['admin', 'branch_manager', 'inventory_manager'].includes(u.role)) {
    window.syncSellerMarketplace(erp);
  }
  if (window.pushToGoogleSheets && !(opts && opts.skipSheetPush) && u && ['admin', 'branch_manager', 'inventory_manager'].includes(u.role)) {
    window.pushToGoogleSheets(false);
  }
}

window.applyRemoteState = function(remote, key) {
  if (!remote) return;
  if (key && window._activeAccountKey && key !== window._activeAccountKey) return;
  _isApplyingRemote = true;
  let needsBackfillPush = false;
  try {
    const isInitialMerge = !window._initialCloudPulled;
    const hasPendingLocal = Boolean(window._pendingPushState);
    const remoteEpoch = Number(remote.syncEpoch || 0);
    const localEpoch = Number(erp.syncEpoch || 0);
    const cloudReplaced = remoteEpoch > localEpoch;
    window._initialCloudPulled = true;
    if (remote.version) erp.version = Number(remote.version);
    if (remoteEpoch > 0) erp.syncEpoch = remoteEpoch;

    const idKeys = [
      ['products', 'sku'],
      ['sales', 'id'],
      ['expenses', 'id'],
      ['purchases', 'id'],
      ['branches', 'id'],
      ['transfers', 'id'],
      ['stockTransfers', 'id'],
      ['stockHistory', 'id'],
      ['customers', 'id'],
      ['suppliers', 'id'],
      ['investors', 'id'],
      ['cashLedger', 'id'],
      ['users', 'id'],
      ['auditLogs', 'id']
    ];

    idKeys.forEach(([k, idField]) => {
      if (Array.isArray(remote[k])) {
        if (!cloudReplaced && (isInitialMerge || hasPendingLocal) && Array.isArray(erp[k]) && erp[k].length > 0) {
          const merged = mergeUniqueByKey(remote[k], erp[k], idField);
          if (merged.length > remote[k].length) needsBackfillPush = true;
          erp[k] = merged;
        } else {
          erp[k] = remote[k];
        }
      }
    });

    if (!Array.isArray(erp.transfers)) erp.transfers = Array.isArray(erp.stockTransfers) ? erp.stockTransfers : [];
    if (!Array.isArray(erp.stockTransfers)) erp.stockTransfers = erp.transfers;
    if (remote.settings && typeof remote.settings === 'object') {
      erp.settings = { ...erp.settings, ...remote.settings };
      if (['24BuySeven', '24 Buy Seven'].includes(erp.settings.businessName)) erp.settings.businessName = '24buy7.org';
      if (window.isMainOwnerEmail && window.isMainOwnerEmail(erp.settings.adminEmail)) {
        erp.settings.adminEmail = '';
      }
    }
    if (Array.isArray(erp.investors)) {
      erp.investors.forEach(inv => {
        if (window.isMainOwnerEmail && window.isMainOwnerEmail(inv.email)) inv.email = '';
      });
    }
    if (typeof window.reconcileZeroPriceSales === 'function') {
      window.reconcileZeroPriceSales('', true);
    }
    if (typeof window.applyOwnerSheetPhotos === 'function') {
      if (window.applyOwnerSheetPhotos(erp, true) > 0) needsBackfillPush = true;
    }
    if (erp.selectedBranchId && erp.selectedBranchId !== 'ALL' && !(erp.branches || []).some(b => b.id === erp.selectedBranchId)) {
      erp.selectedBranchId = 'ALL';
    }
    if (uiState.saleSelectedSku && !(erp.products || []).some(p => p.sku === uiState.saleSelectedSku)) {
      uiState.saleSelectedSku = erp.products[0]?.sku || '';
    }
    try { localStorage.setItem(storageKeyForAccount(window._activeAccountKey), JSON.stringify(erp)); } catch (e) {}
    renderApp(false);
    if (typeof updateSyncBadges === 'function') updateSyncBadges();
  } finally {
    _isApplyingRemote = false;
  }
  if (needsBackfillPush) {
    saveERP();
  }
};

// --- Helpers ---
const CURRENCY_RATES = {
  AED: 1,
  USD: 0.2723,
  EUR: 0.251,
  GBP: 0.214,
  SAR: 1.021,
  INR: 22.9,
  PKR: 75.8
};

const LANG_PACK = {
  en: {
    label: 'English', dir: 'ltr', menu: 'Menu', allNav: 'Navigation & Tools', profile: 'Profile',
    add: 'Add', sales: 'Sales', stock: 'Stock', report: 'Report',
    branches: 'Branches & Transfers', purchases: 'Purchases & Stock',
    customers: 'Customers & Wholesale', investors: 'Investors & Cash',
    marketing: 'Email Marketing', users: 'Users & Activity', backup: 'Universal Import & Export', settings: 'Brand & Settings',
    addCat: '+ Add Category', delCat: 'Delete Category', edit: 'Edit', print: 'Print', del: 'Delete',
    save: 'SAVE', cancel: 'Cancel', category: 'Category', allCats: 'All Categories', reportingPeriod: 'Reporting Period'
  },
  ar: {
    label: 'العربية (Arabic)', dir: 'rtl', menu: 'القائمة', allNav: 'التنقل والأدوات', profile: 'الملف الشخصي',
    add: 'إضافة', sales: 'المبيعات', stock: 'المخزون', report: 'التقارير',
    branches: 'الفروع والتحويلات', purchases: 'المشتريات والمخزون',
    customers: 'العملاء والجملة', investors: 'المستثمرون والنقد',
    marketing: 'التسويق عبر البريد', users: 'المستخدمون والنشاط', settings: 'العلامة والإعدادات',
    addCat: '+ إضافة فئة', delCat: 'حذف الفئة', edit: 'تعديل', print: 'طباعة', del: 'حذف',
    save: 'حفظ', cancel: 'إلغاء', category: 'الفئة', allCats: 'كل الفئات', reportingPeriod: 'فترة التقرير'
  },
  hi: {
    label: 'हिन्दी (Hindi)', dir: 'ltr', menu: 'मेनू', allNav: 'नेविगेशन और टूल्स', profile: 'प्रोफ़ाइल',
    add: 'जोड़ें', sales: 'बिक्री', stock: 'स्टॉक', report: 'रिपोर्ट',
    branches: 'शाखाएं और ट्रांसफर', purchases: 'खरीद और स्टॉक',
    customers: 'ग्राहक और थोक', investors: 'निवेशक और नकद',
    marketing: 'ईमेल मार्केटिंग', users: 'उपयोगकर्ता और गतिविधि', settings: 'ब्रांड और सेटिंग्स',
    addCat: '+ श्रेणी जोड़ें', delCat: 'श्रेणी हटाएं', edit: 'संपादित करें', print: 'प्रिंट', del: 'हटाएं',
    save: 'सहेजें', cancel: 'रद्द करें', category: 'श्रेणी', allCats: 'सभी श्रेणियाँ', reportingPeriod: 'रिपोर्ट अवधि'
  },
  ur: {
    label: 'اردو (Urdu)', dir: 'rtl', menu: 'مینو', allNav: 'نیویگیشن اور ٹولز', profile: 'پروفائل',
    add: 'شامل کریں', sales: 'فروخت', stock: 'اسٹاک', report: 'رپورٹ',
    branches: 'برانچز اور ٹرانسفر', purchases: 'خریداری اور اسٹاک',
    customers: 'کسٹمرز اور ہول سیل', investors: 'سرمایہ کار اور نقد',
    marketing: 'ای میل مارکیٹنگ', users: 'صارفین اور سرگرمی', settings: 'برانڈ اور سیٹنگز',
    addCat: '+ زمرہ شامل کریں', delCat: 'زمرہ حذف کریں', edit: 'ترمیم', print: 'پرنٹ', del: 'حذف کریں',
    save: 'محفوظ کریں', cancel: 'منسوخ', category: 'زمرہ', allCats: 'تمام زمرے', reportingPeriod: 'رپورٹ کی مدت'
  },
  tl: {
    label: 'Tagalog / Filipino', dir: 'ltr', menu: 'Menu', allNav: 'Nabigasyon at Mga Tool', profile: 'Profile',
    add: 'Dagdag', sales: 'Benta', stock: 'Imbentaryo', report: 'Ulat',
    branches: 'Mga Sangay at Lipat', purchases: 'Mga Bili at Stock',
    customers: 'Mga Customer at Pakyawan', investors: 'Mga Mamumuhunan at Pera',
    marketing: 'Email Marketing', users: 'Mga User at Aktibidad', settings: 'Brand at Mga Setting',
    addCat: '+ Magdagdag ng Kategorya', delCat: 'Tanggalin ang Kategorya', edit: 'I-edit', print: 'I-print', del: 'Tanggalin',
    save: 'I-SAVE', cancel: 'Kanselahin', category: 'Kategorya', allCats: 'Lahat ng Kategorya', reportingPeriod: 'Panahon ng Ulat'
  },
  es: {
    label: 'Español (Spanish)', dir: 'ltr', menu: 'Menú', allNav: 'Navegación y Herramientas', profile: 'Perfil',
    add: 'Añadir', sales: 'Ventas', stock: 'Inventario', report: 'Informe',
    branches: 'Sucursales y Traslados', purchases: 'Compras y Stock',
    customers: 'Clientes y Mayoreo', investors: 'Inversores y Caja',
    marketing: 'Email Marketing', users: 'Usuarios y Actividad', settings: 'Marca y Ajustes',
    addCat: '+ Añadir Categoría', delCat: 'Eliminar Categoría', edit: 'Editar', print: 'Imprimir', del: 'Eliminar',
    save: 'GUARDAR', cancel: 'Cancelar', category: 'Categoría', allCats: 'Todas las Categorías', reportingPeriod: 'Período del Informe'
  },
  fr: {
    label: 'Français (French)', dir: 'ltr', menu: 'Menu', allNav: 'Navigation et Outils', profile: 'Profil',
    add: 'Ajouter', sales: 'Ventes', stock: 'Stock', report: 'Rapport',
    branches: 'Succursales et Transferts', purchases: 'Achats et Stock',
    customers: 'Clients et Gros', investors: 'Investisseurs et Caisse',
    marketing: 'Email Marketing', users: 'Utilisateurs et Activité', settings: 'Marque et Paramètres',
    addCat: '+ Ajouter Catégorie', delCat: 'Supprimer Catégorie', edit: 'Modifier', print: 'Imprimer', del: 'Supprimer',
    save: 'ENREGISTRER', cancel: 'Annuler', category: 'Catégorie', allCats: 'Toutes les Catégories', reportingPeriod: 'Période du Rapport'
  },
  zh: {
    label: '中文 (Mandarin)', dir: 'ltr', menu: '菜单', allNav: '导航与工具', profile: '个人资料',
    add: '添加', sales: '销售', stock: '库存', report: '报表',
    branches: '分店与调拨', purchases: '采购与库存',
    customers: '客户与批发', investors: '投资者与现金',
    marketing: '邮件营销', users: '用户与动态', settings: '品牌与设置',
    addCat: '+ 添加分类', delCat: '删除分类', edit: '编辑', print: '打印', del: '删除',
    save: '保存', cancel: '取消', category: '分类', allCats: '所有分类', reportingPeriod: '报表周期'
  },
  ru: {
    label: 'Русский (Russian)', dir: 'ltr', menu: 'Меню', allNav: 'Навигация и Инструменты', profile: 'Профиль',
    add: 'Добавить', sales: 'Продажи', stock: 'Склад', report: 'Отчёт',
    branches: 'Филиалы и Перемещения', purchases: 'Закупки и Склад',
    customers: 'Клиенты и Опт', investors: 'Инвесторы и Касса',
    marketing: 'Email Маркетинг', users: 'Пользователи и Журнал', settings: 'Бренд и Настройки',
    addCat: '+ Добавить категорию', delCat: 'Удалить категорию', edit: 'Изменить', print: 'Печать', del: 'Удалить',
    save: 'СОХРАНИТЬ', cancel: 'Отмена', category: 'Категория', allCats: 'Все категории', reportingPeriod: 'Период отчёта'
  },
  pt: {
    label: 'Português (Portuguese)', dir: 'ltr', menu: 'Menu', allNav: 'Navegação e Ferramentas', profile: 'Perfil',
    add: 'Adicionar', sales: 'Vendas', stock: 'Estoque', report: 'Relatório',
    branches: 'Filiais e Transferências', purchases: 'Compras e Estoque',
    customers: 'Clientes e Atacado', investors: 'Investidores e Caixa',
    marketing: 'Email Marketing', users: 'Usuários e Atividade', settings: 'Marca e Ajustes',
    addCat: '+ Adicionar Categoria', delCat: 'Excluir Categoria', edit: 'Editar', print: 'Imprimir', del: 'Excluir',
    save: 'SALVAR', cancel: 'Cancelar', category: 'Categoria', allCats: 'Todas as Categorias', reportingPeriod: 'Período do Relatório'
  },
  bn: {
    label: 'বাংলা (Bengali)', dir: 'ltr', menu: 'মেনু', allNav: 'নেভিগেশন ও টুলস', profile: 'প্রোফাইল',
    add: 'যোগ করুন', sales: 'বিক্রি', stock: 'স্টক', report: 'রিপোর্ট',
    branches: 'শাখা ও স্থানান্তর', purchases: 'ক্রয় ও স্টক',
    customers: 'ক্রেতা ও পাইকারি', investors: 'বিনিয়োগকারী ও নগদ',
    marketing: 'ইমেইল মার্কেটিং', users: 'ব্যবহারকারী ও কার্যক্রম', settings: 'ব্র্যান্ড ও সেটিংস',
    addCat: '+ বিভাগ যোগ করুন', delCat: 'বিভাগ মুছুন', edit: 'সম্পাদনা', print: 'প্রিন্ট', del: 'মুছুন',
    save: 'সংরক্ষণ করুন', cancel: 'বাতিল', category: 'বিভাগ', allCats: 'সব বিভাগ', reportingPeriod: 'রিপোর্টের সময়কাল'
  },
  tr: {
    label: 'Türkçe (Turkish)', dir: 'ltr', menu: 'Menü', allNav: 'Gezinme ve Araçlar', profile: 'Profil',
    add: 'Ekle', sales: 'Satış', stock: 'Stok', report: 'Rapor',
    branches: 'Şubeler ve Transferler', purchases: 'Satın Alma ve Stok',
    customers: 'Müşteriler ve Toptan', investors: 'Yatırımcılar ve Kasa',
    marketing: 'E-posta Pazarlama', users: 'Kullanıcılar ve İşlemler', settings: 'Marka ve Ayarlar',
    addCat: '+ Kategori Ekle', delCat: 'Kategoriyi Sil', edit: 'Düzenle', print: 'Yazdır', del: 'Sil',
    save: 'KAYDET', cancel: 'İptal', category: 'Kategori', allCats: 'Tüm Kategoriler', reportingPeriod: 'Rapor Dönemi'
  },
  fa: {
    label: 'فارسی (Persian)', dir: 'rtl', menu: 'منو', allNav: 'ناوبری و ابزارها', profile: 'پروفایل',
    add: 'افزودن', sales: 'فروش', stock: 'موجودی', report: 'گزارش',
    branches: 'شعبه‌ها و انتقال', purchases: 'خرید و موجودی',
    customers: 'مشتریان و عمده', investors: 'سرمایه‌گذاران و نقد',
    marketing: 'بازاریابی ایمیلی', users: 'کاربران و فعالیت', settings: 'برند و تنظیمات',
    addCat: '+ افزودن دسته‌بندی', delCat: 'حذف دسته‌بندی', edit: 'ویرایش', print: 'چاپ', del: 'حذف',
    save: 'ذخیره', cancel: 'لغو', category: 'دسته‌بندی', allCats: 'همه دسته‌ها', reportingPeriod: 'دوره گزارش'
  }
};

function currentLang() {
  const l = (erp && erp.settings && erp.settings.language) || 'en';
  return LANG_PACK[l] ? l : 'en';
}
function t(key) {
  const l = currentLang();
  return (LANG_PACK[l] && LANG_PACK[l][key]) || LANG_PACK.en[key] || key;
}
function applyLanguage() {
  const l = currentLang();
  const pack = LANG_PACK[l];
  document.documentElement.setAttribute('dir', pack.dir || 'ltr');
  document.documentElement.setAttribute('lang', l);
  const menuLbl = document.querySelector('#advanceMenuBtn [data-i18n="menu"]');
  if (menuLbl) menuLbl.textContent = pack.menu;
  const navTitle = document.querySelector('#advanceMegaMenu [data-i18n="allNav"]');
  if (navTitle) navTitle.textContent = pack.allNav;
  const profLbl = document.querySelector('#advanceMegaMenu [data-i18n="profile"]');
  if (profLbl) profLbl.textContent = pack.profile;
  ['add', 'sales', 'stock', 'report'].forEach(k => {
    const el = document.querySelector(`#mob-${k} span:last-child`);
    if (el) el.textContent = pack[k];
  });
}
function setGlobalCurrency(cur) {
  if (!erp.settings) erp.settings = {};
  erp.settings.currency = CURRENCY_RATES[cur] ? cur : 'AED';
  showToast(`Currency switched to ${erp.settings.currency}`);
  renderApp(true);
}
function setGlobalLanguage(lang) {
  if (!erp.settings) erp.settings = {};
  erp.settings.language = LANG_PACK[lang] ? lang : 'en';
  applyLanguage();
  showToast('Language updated');
  renderApp(true);
}

const DEFAULT_PROD_CATS = ['Watches', 'Sunglasses & Optical', 'Perfumes', 'Jewelry', 'Accessories'];
const DEFAULT_EXP_CATS = ['Stall / Table Rental', 'Packaging', 'Marketing & Advertising', 'Delivery Charges', 'Transportation', 'Employee Payments', 'Storage'];

function getProductCategories() {
  if (!erp.settings) erp.settings = {};
  if (!Array.isArray(erp.settings.productCategories) || !erp.settings.productCategories.length) {
    erp.settings.productCategories = [...DEFAULT_PROD_CATS];
  }
  const set = new Set(erp.settings.productCategories);
  (erp.products || []).forEach(p => { if (p.category) set.add(p.category); });
  return Array.from(set);
}

function getExpenseCategories() {
  if (!erp.settings) erp.settings = {};
  if (!Array.isArray(erp.settings.expenseCategories) || !erp.settings.expenseCategories.length) {
    erp.settings.expenseCategories = [...DEFAULT_EXP_CATS];
  }
  const set = new Set(erp.settings.expenseCategories);
  (erp.expenses || []).forEach(e => { if (e.category) set.add(e.category); });
  return Array.from(set);
}

let _catReturnContext = null;

function onCategorySelectChange(sel, type, onNormalFn) {
  if (sel.value === '__ADD_NEW__') {
    const prev = (type === 'product' ? uiState.prodCat : uiState.expSelectedCat) || '';
    sel.value = prev;
    openAddCategoryModal(type, sel.id);
    return;
  }
  if (onNormalFn) onNormalFn(sel.value);
}

function openAddCategoryModal(type = 'product', targetSelectId = '', editSku = '') {
  _catReturnContext = { type, targetSelectId, editSku };
  const label = type === 'expense' ? 'Expense Category' : 'Product Category';
  openModalHTML(`
    <div style="display:flex;justify-content:space-between;align-items:center;">
      <strong class="font-display">Add ${label}</strong>
      <button class="btn-outline" onclick="closeCategoryModal()">✕</button>
    </div>
    <div>
      <label class="field-label" for="newCatNameInput">Category Name</label>
      <input id="newCatNameInput" class="input" placeholder="e.g. ${type === 'expense' ? 'Utilities & Internet' : 'Leather Bags'}" autofocus />
    </div>
    <div class="grid-2">
      <button class="btn-outline" onclick="closeCategoryModal()">${t('cancel')}</button>
      <button class="btn-primary" onclick="saveNewCategory('${type}')">Add Category</button>
    </div>
  `);
}

function closeCategoryModal() {
  const ctx = _catReturnContext;
  _catReturnContext = null;
  if (ctx && ctx.targetSelectId === 'mProdCat') {
    openProductModal(ctx.editSku || null);
  } else {
    closeModal();
  }
}

function saveNewCategory(type) {
  const name = (document.getElementById('newCatNameInput')?.value || '').trim();
  if (!name) { showToast('Enter a category name'); return; }
  if (!erp.settings) erp.settings = {};
  const list = type === 'expense' ? getExpenseCategories() : getProductCategories();
  if (!list.some(c => c.toLowerCase() === name.toLowerCase())) {
    list.push(name);
  }
  if (type === 'expense') {
    erp.settings.expenseCategories = list;
    uiState.expSelectedCat = name;
  } else {
    erp.settings.productCategories = list;
    if (_catReturnContext && _catReturnContext.targetSelectId === 'stockCat') uiState.prodCat = name;
    uiState.addSelectedCat = name;
  }
  logAudit(`Added ${type} category: ${name}`);
  showToast(`Category "${name}" added`);
  const ctx = _catReturnContext;
  _catReturnContext = null;
  if (ctx && ctx.targetSelectId === 'mProdCat') {
    saveERP();
    openProductModal(ctx.editSku || null, name);
  } else {
    closeModal();
    renderApp(true);
  }
}

function openManageCategoriesModal(type = 'product', targetSelectId = '', editSku = '') {
  _catReturnContext = { type, targetSelectId, editSku };
  const cats = type === 'expense' ? getExpenseCategories() : getProductCategories();
  const title = type === 'expense' ? 'Manage Expense Categories' : 'Manage Product Categories';
  openModalHTML(`
    <div style="display:flex;justify-content:space-between;align-items:center;">
      <strong class="font-display">${title}</strong>
      <button class="btn-outline" onclick="closeCategoryModal()">✕</button>
    </div>
    <button class="btn-primary w-full" onclick="openAddCategoryModal('${type}', '${targetSelectId}', '${editSku}')">${t('addCat')}</button>
    <div style="display:flex;flex-direction:column;gap:6px;max-height:260px;overflow-y:auto;">
      ${cats.map(c => {
        const count = type === 'expense'
          ? (erp.expenses || []).filter(e => e.category === c).length
          : (erp.products || []).filter(p => p.category === c).length;
        const safeC = c.replace(/'/g, "\\'");
        return `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;border:1px solid var(--border);border-radius:10px;background:var(--bg-elevated);">
            <div style="min-width:0;flex:1;">
              <div class="wrap-text" style="font-weight:600;font-size:13px;">${c}</div>
              <div class="text-muted" style="font-size:11px;">${count} ${type === 'expense' ? 'expense entries' : 'products'}</div>
            </div>
            <button type="button" class="btn-outline btn-danger-outline" style="min-height:30px;padding:4px 8px;" onclick="confirmDeleteCategory('${type}', '${safeC}')" title="Delete ${c}" aria-label="Delete ${c}">${ico('trash', 14)}</button>
          </div>
        `;
      }).join('')}
    </div>
  `);
}

function confirmDeleteCategory(type, catName) {
  const count = type === 'expense'
    ? (erp.expenses || []).filter(e => e.category === catName).length
    : (erp.products || []).filter(p => p.category === catName).length;
  const itemWord = type === 'expense' ? 'expense entries' : 'products';
  const impact = count > 0
    ? `<strong>${count} ${itemWord}</strong> currently use this category. Deleting it will remove it from category selectors.`
    : `No ${itemWord} currently use this category.`;
  const safeC = catName.replace(/'/g, "\\'");
  openModalHTML(`
    <div style="display:flex;justify-content:space-between;align-items:center;">
      <strong class="font-display">Delete Category "${catName}"?</strong>
      <button class="btn-outline" onclick="openManageCategoriesModal('${type}', '${_catReturnContext?.targetSelectId || ''}', '${_catReturnContext?.editSku || ''}')">✕</button>
    </div>
    <div class="card" style="background:rgba(239,68,68,0.08);border-color:rgba(239,68,68,0.35);padding:12px;">
      <div style="font-size:13px;line-height:1.45;">Are you sure you want to permanently delete the category <strong>${catName}</strong>?</div>
      <div class="text-muted" style="margin-top:6px;font-size:12px;">${impact}</div>
    </div>
    <div class="grid-2">
      <button class="btn-outline" onclick="openManageCategoriesModal('${type}', '${_catReturnContext?.targetSelectId || ''}', '${_catReturnContext?.editSku || ''}')">${t('cancel')}</button>
      <button class="btn-primary" style="background:var(--red);color:#fff;" onclick="deleteCategoryConfirmed('${type}', '${safeC}')">${t('del')}</button>
    </div>
  `);
}

function deleteCategoryConfirmed(type, catName) {
  if (!erp.settings) erp.settings = {};
  if (type === 'expense') {
    const list = getExpenseCategories().filter(c => c !== catName);
    erp.settings.expenseCategories = list.length ? list : ['Other'];
    if (uiState.expSelectedCat === catName) uiState.expSelectedCat = erp.settings.expenseCategories[0];
  } else {
    const list = getProductCategories().filter(c => c !== catName);
    erp.settings.productCategories = list.length ? list : ['Other'];
    if (uiState.prodCat === catName) uiState.prodCat = 'ALL';
    if (uiState.addSelectedCat === catName) uiState.addSelectedCat = erp.settings.productCategories[0];
  }
  logAudit(`Deleted ${type} category: ${catName}`);
  showToast(`Deleted category "${catName}"`);
  const ctx = _catReturnContext;
  _catReturnContext = null;
  if (ctx && ctx.targetSelectId === 'mProdCat') {
    saveERP();
    openProductModal(ctx.editSku || null);
  } else {
    closeModal();
    renderApp(true);
  }
}

function fmt(n) {
  const cur = (erp.settings && erp.settings.currency) || 'AED';
  const rate = CURRENCY_RATES[cur] || 1;
  const converted = Number(n || 0) * rate;
  return `${cur}\u00A0${converted.toLocaleString('en-AE', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}
function localDateStr(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function nowStr() {
  const d = new Date();
  return localDateStr(d) + ' ' + d.toTimeString().slice(0, 5);
}
function todayDate() { return localDateStr(new Date()); }
window.todayDate = todayDate;
function currentUser() { return erp.users.find(u => u.id === erp.currentUserId) || null; }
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
  window._toastTimer = setTimeout(() => t.classList.add('hidden'), 2600);
}

function getProductStock(p, branchId = erp.selectedBranchId) {
  if (!p.branchStock) return 0;
  if (branchId === 'ALL') return Object.values(p.branchStock).reduce((s, v) => s + Number(v || 0), 0);
  return Number(p.branchStock[branchId] || 0);
}
function getStockStatusLabel(qty, min) {
  if (qty <= 0) return 'Out of Stock';
  if (qty <= min) return 'Low Stock';
  return 'In Stock';
}
function getStockBadge(qty, min) {
  if (qty <= 0) return '<span class="badge badge-red">Out</span>';
  if (qty <= min) return '<span class="badge badge-amber">Low</span>';
  return '<span class="badge badge-green">In Stock</span>';
}
function getSaleFinancials(sale) {
  const prods = erp.products || [];
  let total = Number(sale.totalAmount || 0);
  if (total <= 0 && Array.isArray(sale.items) && sale.items.length) {
    const calcTot = sale.items.reduce((s, i) => {
      const p = Number(i.unitPrice || 0) > 0 ? Number(i.unitPrice) : Number((prods.find(x => x.sku === i.sku) || {}).sellingPrice || 0);
      return s + p * Number(i.qty || 1);
    }, 0) - Number(sale.discount || 0);
    if (calcTot > 0) total = Math.max(0, calcTot);
  }
  const cogs = (sale.items || []).reduce((s, i) => {
    const c = Number(i.unitCost || 0) > 0 ? Number(i.unitCost) : Number((prods.find(x => x.sku === i.sku) || {}).purchasePrice || 0);
    return s + c * Number(i.qty || 0);
  }, 0);
  const paid = Number(sale.amountPaid || 0);
  return { total, cogs, profit: total - cogs, paid, balance: Math.max(0, total - paid) };
}

window.reconcileZeroPriceSales = function(targetSku = '', skipSave = false) {
  const prods = erp.products || [];
  let changedCount = 0;
  (erp.sales || []).forEach(sale => {
    if (!Array.isArray(sale.items)) return;
    let saleChanged = false;
    sale.items.forEach(it => {
      if (targetSku && it.sku !== targetSku) return;
      const prod = prods.find(p => p.sku === it.sku);
      if (!prod) return;
      if (Number(it.unitCost || 0) <= 0 && Number(prod.purchasePrice || 0) > 0) {
        it.unitCost = Number(prod.purchasePrice);
        saleChanged = true;
      }
      if (Number(it.unitPrice || 0) <= 0 && Number(prod.sellingPrice || 0) > 0) {
        it.unitPrice = Number(prod.sellingPrice);
        saleChanged = true;
      }
    });
    if (saleChanged) {
      if (Number(sale.totalAmount || 0) <= 0) {
        const sub = sale.items.reduce((s, i) => s + Number(i.unitPrice || 0) * Number(i.qty || 1), 0);
        const newTot = Math.max(0, sub - Number(sale.discount || 0));
        if (newTot > 0) {
          sale.totalAmount = newTot;
          if (String(sale.status || '').toLowerCase() === 'paid' && Number(sale.amountPaid || 0) <= 0) {
            sale.amountPaid = newTot;
            const br = (erp.branches || []).find(b => b.id === sale.branchId);
            if (br) br.cashBalance = Number(br.cashBalance || 0) + newTot;
          }
        }
      }
      changedCount++;
    }
  });
  if (changedCount > 0 && !skipSave) {
    saveERP();
  }
  return changedCount;
};
function generateBarcodeSVG(code) {
  const str = String(code || '2470001');
  let bars = '', x = 4;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    const w1 = (c % 3) + 1, w2 = ((c >> 2) % 2) + 1;
    bars += `<rect x="${x}" y="2" width="${w1}" height="28" fill="currentColor"/>`;
    x += w1 + w2 + 1;
  }
  return `<svg viewBox="0 0 ${Math.max(x + 4, 80)} 36" style="height:34px;width:auto;" aria-label="Barcode ${str}">${bars}</svg>`;
}

// --- Theme & Navigation ---
function applyTheme() {
  document.documentElement.setAttribute('data-theme', erp.theme || 'dark');
  const btn = document.getElementById('themeToggleBtn');
  if (btn) btn.innerHTML = erp.theme === 'dark' ? `${ico('sun', 13)} Light` : `${ico('moon', 13)} Dark`;
}
function toggleTheme() {
  erp.theme = erp.theme === 'dark' ? 'light' : 'dark';
  applyTheme();
  saveERP();
}
function toggleAdvanceMenu(force) {
  uiState.advanceOpen = typeof force === 'boolean' ? force : !uiState.advanceOpen;
  const menu = document.getElementById('advanceMegaMenu');
  const backdrop = document.getElementById('drawerBackdrop');
  if (backdrop) backdrop.classList.toggle('hidden', !uiState.advanceOpen);
  if (menu) {
    menu.classList.remove('hidden');
    menu.classList.toggle('open', uiState.advanceOpen);
  }
}
function onBranchChange(val) {
  erp.selectedBranchId = val;
  renderApp(true);
}
function navigate(viewId) {
  if (viewId === 'ai') {
    toggleAdvanceMenu(false);
    if (window.toggleAIOverlay) window.toggleAIOverlay(true);
    return;
  }
  erp.activeNav = viewId;
  toggleAdvanceMenu(false);
  renderApp(true);
}

function togglePasswordVisibility(inputId, btn) {
  const inp = document.getElementById(inputId);
  if (!inp) return;
  const show = inp.type === 'password';
  inp.type = show ? 'text' : 'password';
  if (btn) {
    btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    btn.setAttribute('aria-pressed', show ? 'true' : 'false');
    btn.innerHTML = ico(show ? 'eyeOff' : 'eye', 16);
  }
}

function pwFieldHTML(id, placeholder, extraAttrs = '') {
  return `<div class="pw-wrap"><input id="${id}" class="input" type="password" placeholder="${placeholder}" ${extraAttrs} /><button type="button" class="pw-eye-btn" onclick="togglePasswordVisibility('${id}', this)" aria-label="Show password" aria-pressed="false">${ico('eye', 16)}</button></div>`;
}

// --- Auth Gate (No Default Email/Password Prefill + Google Sign-In) ---
function renderAuth() {
  const s = erp.settings;
  const authEl = document.getElementById('authView');
  authEl.innerHTML = `
    <div class="auth-card">
      <div style="display:flex;align-items:center;gap:12px;">
        <img src="${s.logo || window.FALLBACK_IMG}" alt="${s.businessName}" class="bx-avatar" style="width:46px;height:46px;" />
        <div>
          <div class="font-display" style="font-size:20px;font-weight:800;">${s.businessName}</div>
          <div class="text-muted">Simple POS, Stock &amp; Profit Manager</div>
        </div>
      </div>

      <div class="seg-toggle">
        <button class="seg-btn ${authTab==='login'?'active-gold':''}" onclick="authTab='login'; renderAuth()">Sign In</button>
        <button class="seg-btn ${authTab==='register'?'active-gold':''}" onclick="authTab='register'; renderAuth()">Sign Up</button>
      </div>

      ${authTab === 'login' ? `
        <button class="btn-google" onclick="handleGoogleSignIn()">
          <svg width="18" height="18" viewBox="0 0 24 24"><path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.5 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.8 9.1-9.2 0-.6-.1-1.1-.2-1.6H12z"/></svg>
          <span>Continue with Google</span>
        </button>

        <div class="divider-or">or sign in with email / username</div>

        <div>
          <label class="field-label" for="loginId">Email, Username or Phone</label>
          <input id="loginId" class="input" type="text" placeholder="Enter your email, username or phone" autocomplete="username" />
        </div>
        <div>
          <label class="field-label" for="loginPass">Password</label>
          ${pwFieldHTML('loginPass', 'Enter your password', 'autocomplete="current-password"')}
        </div>
        <button class="btn-primary w-full" onclick="handleLogin()">Sign In</button>
        <div style="display:flex;justify-content:flex-start;align-items:center;">
          <button class="btn-ghost" style="padding:0;font-size:12px;" onclick="authTab='reset'; renderAuth()">Forgot password?</button>
        </div>
      ` : authTab === 'register' ? `
        <div>
          <label class="field-label" for="regName">Full Name / Store Name</label>
          <input id="regName" class="input" placeholder="e.g. Sarah Ahmed" />
        </div>
        <div>
          <label class="field-label" for="regUsername">Username (Optional, unique)</label>
          <input id="regUsername" class="input" placeholder="e.g. sarah_store" autocomplete="username" />
        </div>
        <div>
          <label class="field-label" for="regEmail">Email Address</label>
          <input id="regEmail" class="input" type="email" placeholder="you@example.com" />
        </div>
        <div>
          <label class="field-label" for="regPhone">Phone Number</label>
          <input id="regPhone" class="input" type="tel" placeholder="+971 50 000 0000" />
        </div>
        <div>
          <label class="field-label" for="regPass">Create Password</label>
          ${pwFieldHTML('regPass', 'Create a strong password (min 6 chars)', 'autocomplete="new-password"')}
        </div>
        <button class="btn-primary w-full" onclick="handleRegister()">Create Account</button>
      ` : `
        <div>
          <label class="field-label" for="resetId">Registered Email</label>
          <input id="resetId" class="input" placeholder="Enter your email" />
        </div>
        <button class="btn-primary w-full" onclick="handleReset()">Send Password Reset Link</button>
        <button class="btn-outline w-full" onclick="authTab='login'; renderAuth()">Back to Sign In</button>
      `}

      <div style="border-top:1px solid var(--border);padding-top:10px;text-align:center;">
        <button class="btn-ghost w-full" style="color:var(--gold);font-size:12.5px;" onclick="openPublicShopGuest()">Browse Public Shop Marketplace →</button>
      </div>
    </div>
  `;
}

async function activateAccountSession(accountKey, userObj) {
  window._activeAccountKey = accountKey;
  window._initialCloudPulled = false;
  localStorage.setItem(ACTIVE_ACCOUNT_KEY, accountKey);
  erp = loadAccountERP(accountKey, userObj);
  backfillLegacyLocalData(accountKey);

  if (accountKey === 'main') {
    const mainU = erp.users.find(x => window.isMainOwnerEmail && window.isMainOwnerEmail(x.email)) || erp.users[0];
    if (mainU) erp.currentUserId = mainU.id;
  } else {
    let u = erp.users.find(x => (userObj.email && x.email.toLowerCase() === userObj.email.toLowerCase()) || x.id === userObj.id);
    if (!u) {
      u = {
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
      erp.users = [u];
    } else {
      u.role = 'admin';
      if (userObj.name) u.name = userObj.name;
    }
    erp.currentUserId = u.id;
  }

  erp.activeNav = erp.activeNav && ['add', 'sales', 'stock', 'report'].includes(erp.activeNav) ? erp.activeNav : 'stock';
  erp.selectedBranchId = 'ALL';
  uiState.saleSelectedSku = erp.products[0]?.sku || '';
  uiState.editProductSku = erp.products[0]?.sku || '';
  try { localStorage.setItem(storageKeyForAccount(accountKey), JSON.stringify(erp)); } catch (e) {}

  const cur = currentUser();
  if (cur && cur.twoFactorEnabled && cur.twoFactorSecret && !window._session2FAVerified && window.prompt2FAChallenge) {
    erp.currentUserId = null;
    window._activeAccountKey = '';
    renderApp(false);
    window.prompt2FAChallenge(cur.twoFactorSecret, cur.twoFactorRecoveryHashes || [], async (usedRecIdx) => {
      window._session2FAVerified = true;
      if (usedRecIdx >= 0 && Array.isArray(cur.twoFactorRecoveryHashes)) {
        cur.twoFactorRecoveryHashes.splice(usedRecIdx, 1);
      }
      erp.currentUserId = cur.id;
      window._activeAccountKey = accountKey;
      if (usedRecIdx >= 0) saveERP();
      showToast(`Signed in as ${cur.name}`);
      renderApp(false);
      if (window.bindAccountFirebaseSync) window.bindAccountFirebaseSync(accountKey, true);
    });
    return;
  }

  showToast(`Signed in as ${cur ? cur.name : 'Store Owner'}`);
  renderApp(false);

  if (window.bindAccountFirebaseSync) {
    window.bindAccountFirebaseSync(accountKey, true);
    if (window.pullFromFirebaseNow) {
      try {
        const hadCloud = await window.pullFromFirebaseNow();
        if (!hadCloud) {
          window._initialCloudPulled = true;
          saveERP();
        } else if (window._pendingPushState && window.pushToFirebase) {
          const pending = window._pendingPushState;
          window._pendingPushState = null;
          window.pushToFirebase(pending.state, pending.meta);
        }
      } catch (e) {
        window._initialCloudPulled = true;
      }
      if (window.autoEnsureGoogleSheets) {
        if (window.applyOwnerSheetPhotos && window.applyOwnerSheetPhotos(erp, false) > 0) renderApp(false);
        window.autoEnsureGoogleSheets();
      } else {
        setTimeout(() => {
          if (window.applyOwnerSheetPhotos && window.applyOwnerSheetPhotos(erp, false) > 0) renderApp(false);
          if (window.autoEnsureGoogleSheets) window.autoEnsureGoogleSheets();
        }, 500);
      }
    } else {
      window._initialCloudPulled = true;
    }
  } else {
    window._initialCloudPulled = true;
  }
}

window.onFirebaseRedirectUser = function(fbUser) {
  if (fbUser && fbUser.email) {
    completeGoogleLogin(fbUser.email, fbUser.displayName, fbUser.uid);
  }
};

window.onFirebaseRedirectError = function(err) {
  if (!err) return;
  if (err.code === 'auth/account-exists-with-different-credential') {
    showToast('An account already exists with this email. Sign in with your password first.');
  } else if (err.code === 'auth/operation-not-allowed') {
    showToast('Enable Google Sign-In in Firebase Console → Authentication → Sign-in method.');
  } else {
    showToast(err.message || 'Google Sign-In failed.');
  }
};

window.onFirebaseAuthRestored = function(fbUser) {
  if (!fbUser || !fbUser.email) return;
  const normEmail = fbUser.email.trim().toLowerCase();
  if (!window._activeAccountKey) {
    completeGoogleLogin(normEmail, fbUser.displayName, fbUser.uid);
  } else if (window.bindAccountFirebaseSync) {
    window.bindAccountFirebaseSync(window._activeAccountKey, true);
    if (window.pullFromFirebaseNow) {
      window.pullFromFirebaseNow().then((hadCloud) => {
        if (!hadCloud && !window._initialCloudPulled) {
          window._initialCloudPulled = true;
          saveERP();
        } else if (window._pendingPushState && window.pushToFirebase) {
          const p = window._pendingPushState;
          window._pendingPushState = null;
          window.pushToFirebase(p.state, p.meta);
        }
      }).catch(() => {
        window._initialCloudPulled = true;
      });
    }
  }
};

if (window._pendingRedirectUser) {
  const u = window._pendingRedirectUser;
  window._pendingRedirectUser = null;
  window.onFirebaseRedirectUser(u);
} else if (window._pendingRedirectError) {
  const e = window._pendingRedirectError;
  window._pendingRedirectError = null;
  window.onFirebaseRedirectError(e);
}

async function handleGoogleSignIn() {
  if (window.firebaseReady) await window.firebaseReady;
  if (!window.firebaseGoogleSignIn) {
    showToast('Google Sign-In requires Firebase Cloud config. Sign in or Sign Up below.');
    return;
  }
  try {
    const fbUser = await window.firebaseGoogleSignIn();
    if (fbUser && fbUser.email) {
      completeGoogleLogin(fbUser.email, fbUser.displayName, fbUser.uid);
    }
  } catch (e) {
    if (e && e.code === 'auth/popup-closed-by-user') {
      showToast('Google sign-in was cancelled');
    } else if (e && e.code === 'auth/account-exists-with-different-credential') {
      showToast('An account already exists with this email. Sign in with your password first.');
    } else if (e && e.code === 'auth/operation-not-allowed') {
      showToast('Enable Google Sign-In in Firebase Console → Authentication → Sign-in method.');
    } else if (e && e.code === 'auth/popup-blocked') {
      showToast('Pop-up blocked. Redirecting to Google Sign-In...');
    } else {
      showToast((e && e.message) || 'Google sign-in failed.');
    }
  }
}

function recordAuthActivity(action, userObj = {}, provider = 'Email') {
  const rawEmail = (userObj.email || '').trim().toLowerCase();
  const rawPhone = (userObj.phone || '').trim();
  const isOwner = Boolean(rawEmail && window.isMainOwnerEmail && window.isMainOwnerEmail(rawEmail));
  const payload = {
    uid: userObj.id || '',
    name: userObj.name || (isOwner ? 'Main Owner' : (rawEmail ? rawEmail.split('@')[0] : 'User')),
    email: isOwner ? '' : rawEmail,
    phone: rawPhone,
    provider,
    action
  };
  if (!isOwner && rawEmail && rawEmail.includes('@')) {
    if (window.syncMarketingSubscriber) {
      window.syncMarketingSubscriber({ email: rawEmail, name: payload.name, source: `${action} (${provider})` }).catch(() => {});
    } else {
      try {
        const mReg = JSON.parse(localStorage.getItem('24buyseven_marketing_subs') || '{}');
        const mKey = rawEmail.replace(/[^a-z0-9_]/gi, '_');
        if (!mReg[mKey]) {
          const now = new Date().toISOString();
          mReg[mKey] = { key: mKey, email: rawEmail, name: payload.name, source: `${action} (${provider})`, status: 'Subscribed', subscribedAt: now, updatedAt: now };
          localStorage.setItem('24buyseven_marketing_subs', JSON.stringify(mReg));
        }
      } catch (e) {}
    }
  }
  if (window.recordUserActivity) {
    window.recordUserActivity({ ...userObj, email: rawEmail, provider, action }).catch(() => {});
  } else {
    try {
      const reg = JSON.parse(localStorage.getItem('24buyseven_user_registry') || '{}');
      const keySrc = isOwner ? 'main_owner' : (rawEmail || rawPhone || userObj.id || 'unknown');
      const safeKey = keySrc.replace(/[^a-z0-9_]/gi, '_');
      const prev = reg[safeKey] || {};
      const now = new Date().toISOString();
      reg[safeKey] = {
        ...payload,
        key: safeKey,
        isOwner,
        lastAction: action,
        signUpAt: prev.signUpAt || now,
        lastSignInAt: now,
        signInCount: Number(prev.signInCount || 0) + 1
      };
      localStorage.setItem('24buyseven_user_registry', JSON.stringify(reg));
    } catch (e) {}
  }
}

async function completeGoogleLogin(emailRaw, displayName, uid) {
  const email = (emailRaw || '').trim().toLowerCase();
  if (!email || !email.includes('@')) { showToast('Enter a valid Google email'); return; }
  let accountKey = window.getAccountKey(email);
  let role = 'admin';
  let branchId = 'ALL';
  let resolvedName = displayName || email.split('@')[0];
  if (window.resolveBusinessAccountForEmail && !window.isMainOwnerEmail(email)) {
    const team = await window.resolveBusinessAccountForEmail(email);
    if (team && team.businessKey) {
      accountKey = team.businessKey;
      role = team.role || 'cashier';
      branchId = team.branchId || 'ALL';
      if (team.name) resolvedName = team.name;
    }
  }
  const userObj = { id: uid || 'USR-01', name: resolvedName, email, phone: '', role, branchId };
  saveLocalAccountRecord(email, { ...userObj, accountKey });
  recordAuthActivity('Sign In', userObj, 'Google');
  closeModal();
  activateAccountSession(accountKey, userObj);
}

function confirmGoogleSignIn() {
  const email = (document.getElementById('gEmailInput').value || '').trim().toLowerCase();
  completeGoogleLogin(email);
}

async function openSyncStatusModal() {
  const st = window._fbSyncState || { mode: 'local', label: 'Local Live' };
  if ((st.mode === 'queued' || st.error) && window.retryFirebaseSync) {
    showToast('Retrying cloud sync...');
    await window.retryFirebaseSync();
    return;
  }
  const extra = st.error ? ` (${st.error})` : '';
  showToast(`Sync Status: ${st.label}${extra}`);
}

function quickLogin(userId) {
  const u = erp.users.find(x => x.id === userId);
  if (!u || u.status !== 'Active') { showToast('Account is disabled'); return; }
  erp.currentUserId = u.id;
  erp.activeNav = 'stock';
  erp.selectedBranchId = 'ALL';
  showToast(`Signed in as ${u.name}`);
  renderApp(true);
}

async function handleLogin() {
  const rawId = (document.getElementById('loginId')?.value || '').trim().toLowerCase();
  const pass = document.getElementById('loginPass')?.value || '';
  if (!rawId || !pass) { showToast('Enter your email, username, or phone and password'); return; }

  // Resolve username to registered email if identifier has no @
  let id = rawId;
  if (!id.includes('@')) {
    const accts = getLocalAccounts();
    const byUser = Object.values(accts).find(a => a && a.username && a.username.toLowerCase() === id);
    if (byUser && byUser.email) id = byUser.email.trim().toLowerCase();
  }

  if (window.firebaseReady) await window.firebaseReady;

  // 1. Try Firebase Email/Password Auth if available
  if (window.firebaseEmailSignIn && id.includes('@')) {
    try {
      const fbUser = await window.firebaseEmailSignIn(id, pass);
      if (fbUser && fbUser.email) {
        const normEmail = fbUser.email.trim().toLowerCase();
        let accountKey = window.getAccountKey(normEmail);
        let role = 'admin';
        let branchId = 'ALL';
        let name = fbUser.displayName || normEmail.split('@')[0];
        if (window.resolveBusinessAccountForEmail && !window.isMainOwnerEmail(normEmail)) {
          const team = await window.resolveBusinessAccountForEmail(normEmail);
          if (team && team.businessKey) {
            accountKey = team.businessKey;
            role = team.role || 'cashier';
            branchId = team.branchId || 'ALL';
            if (team.name) name = team.name;
          }
        }
        const userObj = { id: fbUser.uid, name, email: normEmail, phone: '', role, branchId };
        saveLocalAccountRecord(normEmail, { ...userObj, accountKey });
        recordAuthActivity('Sign In', userObj, 'Email');
        activateAccountSession(accountKey, userObj);
        return;
      }
    } catch (e) {
      const code = e && e.code ? e.code : '';
      if (code === 'auth/wrong-password' || code === 'auth/invalid-credential' || code === 'auth/user-not-found') {
        showToast('Incorrect email/username or password (or this email uses Continue with Google).');
        return;
      }
      if (code === 'auth/too-many-requests') {
        showToast('Too many login attempts. Try again shortly or use Continue with Google.');
        return;
      }
    }
  }

  // 2. Check Main Owner local credentials (offline/local fallback only)
  if (!window._fbSyncState?.hasCloud && (window.isMainOwnerEmail(id) || id === '+971502470000')) {
    const mainState = loadAccountERP('main');
    const mainU = mainState.users.find(x => window.isMainOwnerEmail(x.email));
    if (mainU && mainU.passwordHash === pass) {
      recordAuthActivity('Sign In', mainU, 'Email');
      activateAccountSession('main', mainU);
      return;
    }
  }

  // 3. Check local isolated accounts registry (offline/local fallback only)
  if (!window._fbSyncState?.hasCloud || !id.includes('@')) {
    const accounts = getLocalAccounts();
    const matched = Object.values(accounts).find(a =>
      ((a.email && a.email.toLowerCase() === id) ||
       (a.username && a.username.toLowerCase() === rawId) ||
       (a.phone && a.phone.toLowerCase() === rawId)) && a.passwordHash === pass
    );
    if (matched) {
      if (window.firebaseEmailSignUp && matched.email && matched.email.includes('@') && pass.length >= 6) {
        window.firebaseEmailSignUp(matched.email, pass).catch(() => {});
      }
      recordAuthActivity('Sign In', matched, 'Email');
      activateAccountSession(matched.accountKey || window.getAccountKey(matched.email || matched.phone), matched);
      return;
    }
  }

  showToast('Invalid email/username or password');
}

async function handleRegister() {
  const name = (document.getElementById('regName')?.value || '').trim();
  const usernameRaw = (document.getElementById('regUsername')?.value || '').trim().toLowerCase();
  const username = usernameRaw ? usernameRaw.replace(/[^a-z0-9_]/g, '') : '';
  const email = (document.getElementById('regEmail')?.value || '').trim().toLowerCase();
  const phone = (document.getElementById('regPhone')?.value || '').trim();
  const pass = document.getElementById('regPass')?.value || '';
  if (!name || (!email && !phone) || !pass) { showToast('Fill all required fields'); return; }
  if (pass.length < 6) { showToast('Password must be at least 6 characters'); return; }

  const accounts = getLocalAccounts();
  if (username && Object.values(accounts).some(a => a && a.username && a.username.toLowerCase() === username)) {
    showToast('Username already taken. Choose a different username.');
    return;
  }

  if (window.firebaseReady) await window.firebaseReady;

  const lookupKey = email || phone.toLowerCase();
  if (accounts[lookupKey] && !window.firebaseEmailSignUp) {
    showToast('Account already exists. Please sign in.');
    return;
  }

  let uid = 'USR-' + Date.now();
  if (window.firebaseEmailSignUp && email) {
    try {
      const fbUser = await window.firebaseEmailSignUp(email, pass);
      if (fbUser && fbUser.uid) uid = fbUser.uid;
    } catch (e) {
      const code = e && e.code ? e.code : '';
      if (code === 'auth/email-already-in-use') {
        showToast('Email already registered. Please sign in.');
        return;
      }
      if (code === 'auth/invalid-email') {
        showToast('Please enter a valid email address.');
        return;
      }
      if (code === 'auth/weak-password') {
        showToast('Password must be at least 6 characters.');
        return;
      }
      if (window._fbSyncState && window._fbSyncState.hasCloud) {
        showToast('Cloud registration failed: ' + (e.message || code));
        return;
      }
    }
  }

  const accountKey = window.getAccountKey(email || phone);
  const userObj = { id: uid, name, username, businessName: name, email, phone, role: 'admin', accountKey };
  saveLocalAccountRecord(lookupKey, window.firebaseEmailSignUp ? userObj : { ...userObj, passwordHash: pass });
  recordAuthActivity('Sign Up', userObj, 'Email');
  activateAccountSession(accountKey, userObj);
}

async function handleReset() {
  const id = (document.getElementById('resetId')?.value || '').trim().toLowerCase();
  if (!id || !id.includes('@')) { showToast('Enter a valid registered email address'); return; }

  if (window.firebaseReady) await window.firebaseReady;

  if (!window.firebasePasswordReset) {
    showToast('Password reset requires live cloud connection. Please sign in with Google or contact support.');
    return;
  }

  try {
    await window.firebasePasswordReset(id);
    showToast(`Password reset link sent to ${id}. Check your inbox & spam folder.`);
    authTab = 'login';
    renderAuth();
  } catch (e) {
    const code = e && e.code ? e.code : '';
    if (code === 'auth/user-not-found') {
      showToast('No account found with that email. Please Sign Up first.');
    } else if (code === 'auth/invalid-email') {
      showToast('Please enter a valid email address.');
    } else if (code === 'auth/operation-not-allowed') {
      showToast('Email sign-in is not enabled on Firebase yet.');
    } else {
      showToast('Could not send reset email: ' + (e && e.message ? e.message : 'Try again'));
    }
  }
}

function renderActiveSessionsRows(sessions = []) {
  const list = Array.isArray(sessions) && sessions.length ? sessions : [{
    userName: currentUser()?.name || 'Current User',
    userRole: currentUser()?.role || 'admin',
    deviceLabel: 'This Device',
    isCurrent: true,
    lastSeenAt: new Date().toISOString()
  }];
  return list.map(s => `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid var(--border);font-size:12px;">
      <div style="min-width:0;flex:1;">
        <div style="font-weight:600;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
          <span>${s.userName || 'User'}</span>
          ${s.isCurrent ? '<span class="badge badge-gold">This Device</span>' : '<span class="badge">Active</span>'}
        </div>
        <div class="text-muted" style="font-size:11px;">${s.deviceLabel || 'Web Session'} • ${s.userRole || 'member'}</div>
      </div>
      <span style="display:inline-flex;align-items:center;gap:5px;font-size:11px;color:#10b981;font-weight:600;">
        <span style="width:6px;height:6px;border-radius:50%;background:#10b981;display:inline-block;"></span>Online
      </span>
    </div>
  `).join('');
}

function updateSyncBadges(syncState = window._fbSyncState, sessions = window._activeSessions) {
  const st = syncState || { mode: 'local', label: 'Local Live' };
  const activeCount = Math.max(1, Array.isArray(sessions) ? sessions.length : 1);
  const isLive = st.mode === 'live';
  const isQueued = st.mode === 'queued';
  const dotColor = isLive ? '#10b981' : (isQueued ? '#f59e0b' : '#94a3b8');
  const labelText = st.label === 'Offline Queued' ? 'Sync Pending' : (st.label || 'Live Sync');
  const drawerEl = document.getElementById('drawerSyncStatus');
  if (drawerEl) {
    drawerEl.innerHTML = `
      <span style="display:inline-flex;align-items:center;gap:6px;font-weight:600;">
        <span style="width:7px;height:7px;border-radius:50%;background:${dotColor};display:inline-block;"></span>${labelText}
      </span>
      <span class="text-muted" style="font-size:11px;">${activeCount} active ${activeCount === 1 ? 'session' : 'sessions'}</span>
    `;
  }
  const profEl = document.getElementById('profileActiveSessions');
  if (profEl) {
    profEl.innerHTML = renderActiveSessionsRows(sessions);
  }
  const profCountEl = document.getElementById('profileActiveCount');
  if (profCountEl) {
    profCountEl.textContent = `${activeCount} online`;
  }
}
window.onSyncStateChange = updateSyncBadges;

function logout() {
  toggleAdvanceMenu(false);
  if (window.clearSessionPresence) window.clearSessionPresence();
  if (window.unbindAccountFirebaseSync) window.unbindAccountFirebaseSync();
  localStorage.removeItem(ACTIVE_ACCOUNT_KEY);
  window._activeAccountKey = '';
  window._initialCloudPulled = false;
  window._pendingPushState = null;
  window._session2FAVerified = false;
  try { sessionStorage.removeItem('24buyseven_gs_token'); sessionStorage.removeItem('24buyseven_gs_exp'); } catch (e) {}
  pendingImg = '';
  pendingExpBlob = null;
  pendingExpPreview = '';
  pendingExpRemoved = false;
  uiState.editExpenseId = '';
  erp = window.createAccountERPState({ id: null, name: 'Guest', email: '' });
  erp.currentUserId = null;
  if (window.firebaseSignOut) window.firebaseSignOut();
  renderApp(false);
}

// --- Unified Hamburger Menu Items ---
const ADVANCE_MODULES = [
  { id: 'stock', key: 'stock', ico: ico('box', 18), title: 'Stock', sub: 'Inventory & pricing', roles: ['admin', 'branch_manager', 'inventory_manager', 'cashier'] },
  { id: 'add', key: 'add', ico: ico('camera', 18), title: 'Add Stock', sub: 'New items & edits', roles: ['admin', 'branch_manager', 'inventory_manager'] },
  { id: 'sales', key: 'sales', ico: ico('cart', 18), title: 'Sales', sub: 'Orders & invoices', roles: ['admin', 'branch_manager', 'cashier'] },
  { id: 'report', key: 'report', ico: ico('chart', 18), title: 'Report', sub: 'KPIs & calendars', roles: ['admin', 'branch_manager', 'cashier', 'inventory_manager'] },
  { id: 'branches', key: 'branches', ico: ico('store', 18), title: 'Branches & Transfers', sub: 'Multi-shop stock & transfers', roles: ['admin', 'branch_manager', 'inventory_manager'] },
  { id: 'purchases', key: 'purchases', ico: ico('cart', 18), title: 'Purchases & Stock', sub: 'Supplier POs & payables', roles: ['admin', 'branch_manager', 'inventory_manager'] },
  { id: 'customers', key: 'customers', ico: ico('users', 18), title: 'Customers & Wholesale', sub: 'Retail & bulk accounts', roles: ['admin', 'branch_manager', 'cashier'] },
  { id: 'investors', key: 'investors', ico: ico('briefcase', 18), title: 'Investors & Cash', sub: 'Shareholders & custody', roles: ['admin'] },
  { id: 'marketing', key: 'marketing', ico: ico('mail', 18), title: 'Email Marketing', sub: 'Newsletter & subscribers', roles: ['admin', 'branch_manager'] },
  { id: 'shop', key: 'shop', ico: ico('store', 18), title: 'Public Shop', sub: 'Marketplace & storefront', roles: ['admin', 'branch_manager', 'inventory_manager', 'cashier'] },
  { id: 'myshop', key: 'myshop', ico: ico('user', 18), title: 'My Public Shop', sub: 'Instagram-style storefront', roles: ['admin', 'branch_manager'] },
  { id: 'chat', key: 'chat', ico: ico('message', 18), title: 'Chat / Contact Us', sub: 'WhatsApp support & sellers', roles: ['admin', 'branch_manager', 'inventory_manager', 'cashier'] },
  { id: 'ai', key: 'ai', ico: ico('sparkles', 18), title: 'AI Assistant', sub: 'Voice & text business helper', roles: ['admin', 'branch_manager', 'inventory_manager', 'cashier'] },
  { id: 'users', key: 'users', ico: ico('shield', 18), title: 'Users & Activity', sub: 'Roles & audit trail', roles: ['admin'] },
  { id: 'backup', key: 'backup', ico: ico('box', 18), title: 'Universal Import & Export', sub: 'Migration, backup & account transfer', roles: ['admin', 'branch_manager', 'inventory_manager'] },
  { id: 'settings', key: 'settings', ico: ico('settings', 18), title: 'Brand & Settings', sub: 'Logo, currency & info', roles: ['admin'] }
];

function renderApp(shouldSave = true) {
  applyTheme();
  applyLanguage();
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

  const isPortal = ['customer', 'wholesale_customer', 'supplier', 'investor'].includes(u.role);
  const meta = roleMeta();

  // Topbar
  document.getElementById('topbarLogo').src = sanitizeImgSrc(erp.settings.logo);
  document.getElementById('topbarStoreName').textContent = erp.settings.businessName;
  const brName = erp.selectedBranchId === 'ALL' ? 'All Branches' : (erp.branches.find(b => b.id === erp.selectedBranchId)?.name || erp.selectedBranchId);
  document.getElementById('topbarChannelLabel').textContent = `${brName} • ${erp.settings.currency}`;

  // Global Currency & Language Selectors inside Hamburger Menu
  const curSel = document.getElementById('globalCurrencySelect');
  if (curSel) {
    const activeCur = (erp.settings && erp.settings.currency) || 'AED';
    curSel.innerHTML = Object.keys(CURRENCY_RATES).map(c => `<option value="${c}" ${activeCur === c ? 'selected' : ''}>${c}</option>`).join('');
  }
  const langSel = document.getElementById('globalLangSelect');
  if (langSel) {
    const activeLang = currentLang();
    langSel.innerHTML = Object.keys(LANG_PACK).map(l => `<option value="${l}" ${activeLang === l ? 'selected' : ''}>${LANG_PACK[l].label || l}</option>`).join('');
  }

  // Branch selector
  const branchSel = document.getElementById('globalBranchSelect');
  if (isPortal) {
    branchSel.classList.add('hidden');
  } else {
    branchSel.classList.remove('hidden');
    const locked = u.branchId && u.branchId !== 'ALL' && u.role !== 'admin';
    branchSel.disabled = locked;
    branchSel.innerHTML = `<option value="ALL">All Branches</option>` +
      erp.branches.map(b => `<option value="${b.id}" ${erp.selectedBranchId === b.id ? 'selected' : ''}>${b.name}</option>`).join('');
  }

  // Unified Hamburger Menu
  const advBtn = document.getElementById('advanceMenuBtn');
  const allowedAdv = ADVANCE_MODULES.filter(m => m.roles.includes(u.role));
  if (advBtn) advBtn.classList.toggle('hidden', isPortal || allowedAdv.length === 0);
  const megaGrid = document.getElementById('megaMenuGrid');
  if (megaGrid) {
    megaGrid.innerHTML = allowedAdv.map(m => `
      <button class="mega-item ${erp.activeNav === m.id ? 'active' : ''}" onclick="navigate('${m.id}')">
        <span class="mega-ico">${m.ico}</span>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex:1;min-width:0;">
          <span class="mega-item-title">${t(m.key) !== m.key ? t(m.key) : m.title}</span>
          <span class="mega-item-sub">${m.sub}</span>
        </div>
      </button>
    `).join('');
  }

  // Bottom 5-Tab Nav (Add, Sales, Stock, Report, Shop)
  const mobNav = document.getElementById('mobileBottomNav');
  if (mobNav) {
    mobNav.classList.toggle('hidden', isPortal);
    ['add', 'sales', 'stock', 'report', 'shop'].forEach(t => {
      const btn = document.getElementById('mob-' + t);
      if (btn) btn.classList.toggle('active', erp.activeNav === t);
    });
  }

  // Route View (preserve active input focus & cursor for smooth mobile/desktop typing)
  const c = document.getElementById('erpContent');
  const activeEl = document.activeElement;
  const activeId = (activeEl && c.contains(activeEl) && activeEl.id) ? activeEl.id : null;
  const selStart = (activeId && typeof activeEl.selectionStart === 'number') ? activeEl.selectionStart : null;
  const selEnd = (activeId && typeof activeEl.selectionEnd === 'number') ? activeEl.selectionEnd : null;

  switch (erp.activeNav) {
    case 'report': c.innerHTML = renderReport(); break;
    case 'add': c.innerHTML = renderAdd(); break;
    case 'sales': c.innerHTML = renderSales(); break;
    case 'stock': c.innerHTML = renderStock(); break;
    case 'shop': c.innerHTML = window.renderShopModule ? window.renderShopModule() : ''; break;
    case 'myshop':
      c.innerHTML = window.renderShopModule ? window.renderShopModule() : '';
      if (window.openMyPublicShop) setTimeout(() => window.openMyPublicShop(), 0);
      break;
    case 'chat': c.innerHTML = window.renderContactUsModule ? window.renderContactUsModule() : ''; break;
    case 'ai': c.innerHTML = window.renderAIAssistantModule ? window.renderAIAssistantModule() : ''; break;
    case 'branches': c.innerHTML = renderBranches(); break;
    case 'purchases': c.innerHTML = window.renderPurchasesModule(); break;
    case 'customers': c.innerHTML = window.renderCustomersModule(); break;
    case 'investors': c.innerHTML = window.renderInvestorsModule(); break;
    case 'marketing': c.innerHTML = renderMarketing(); break;
    case 'users': c.innerHTML = window.renderUsersModule(); break;
    case 'backup': c.innerHTML = window.renderBackupModule(); break;
    case 'settings': c.innerHTML = window.renderSettingsModule(); break;
    case 'portal_customer': c.innerHTML = window.renderCustomerPortal(); break;
    case 'portal_supplier': c.innerHTML = window.renderSupplierPortal(); break;
    case 'portal_investor': c.innerHTML = window.renderInvestorPortal(); break;
    default: c.innerHTML = renderReport();
  }
  enhanceSearchableSelects();
  updateSyncBadges();
  if (activeId) {
    const nextEl = document.getElementById(activeId);
    if (nextEl && typeof nextEl.focus === 'function') {
      nextEl.focus({ preventScroll: true });
      if (selStart !== null && typeof nextEl.setSelectionRange === 'function') {
        try { nextEl.setSelectionRange(selStart, selEnd); } catch (_) {}
      }
    }
  }
}

// ==========================================
// 4 CORE BUSINESSX SCREENS
// ==========================================

// 1. REPORT (Reporting Period + All Date Options + Interactive Calendar + Date-Filtered KPIs & History)
function shiftDateStr(dateStr, daysDelta) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + daysDelta));
  return dt.toISOString().slice(0, 10);
}

function getReportDateRange() {
  const today = todayDate();
  const [ty, tm] = today.split('-').map(Number);
  const p = uiState.reportPeriod || 'all';
  if (p === 'today') return { from: today, to: today, label: `Today (${today})` };
  if (p === 'yesterday') {
    const yest = shiftDateStr(today, -1);
    return { from: yest, to: yest, label: `Yesterday (${yest})` };
  }
  if (p === '7d') {
    const from = shiftDateStr(today, -6);
    return { from, to: today, label: `Last 7 Days (${from} → ${today})` };
  }
  if (p === 'month') {
    const from = `${ty}-${String(tm).padStart(2, '0')}-01`;
    const lastD = new Date(Date.UTC(ty, tm, 0)).getUTCDate();
    const to = `${ty}-${String(tm).padStart(2, '0')}-${String(lastD).padStart(2, '0')}`;
    const mName = new Date(Date.UTC(ty, tm - 1, 1)).toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    return { from, to, label: mName };
  }
  if (p === 'last_month') {
    const pm = tm === 1 ? 12 : tm - 1;
    const py = tm === 1 ? ty - 1 : ty;
    const from = `${py}-${String(pm).padStart(2, '0')}-01`;
    const lastD = new Date(Date.UTC(py, pm, 0)).getUTCDate();
    const to = `${py}-${String(pm).padStart(2, '0')}-${String(lastD).padStart(2, '0')}`;
    const mName = new Date(Date.UTC(py, pm - 1, 1)).toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    return { from, to, label: mName };
  }
  if (p === 'year') {
    return { from: `${ty}-01-01`, to: `${ty}-12-31`, label: `Year ${ty}` };
  }
  if (p === 'day' && uiState.reportFrom) {
    return { from: uiState.reportFrom, to: uiState.reportFrom, label: `Date: ${uiState.reportFrom}` };
  }
  if (p === 'custom' && (uiState.reportFrom || uiState.reportTo)) {
    const from = uiState.reportFrom || uiState.reportTo;
    const to = uiState.reportTo || uiState.reportFrom;
    return from <= to ? { from, to, label: `${from} → ${to}` } : { from: to, to: from, label: `${to} → ${from}` };
  }
  return { from: '', to: '', label: 'All Time' };
}

function setReportPreset(preset) {
  uiState.reportPeriod = preset;
  const rng = getReportDateRange();
  uiState.reportFrom = rng.from;
  uiState.reportTo = rng.to;
  if (rng.from) uiState.reportCalMonth = rng.from.slice(0, 7);
  renderApp(false);
}

function selectReportCalendarDay(dateStr) {
  uiState.reportPeriod = 'day';
  uiState.reportFrom = dateStr;
  uiState.reportTo = dateStr;
  uiState.reportCalMonth = dateStr.slice(0, 7);
  renderApp(false);
}

function shiftReportCalMonth(delta) {
  const base = uiState.reportCalMonth || todayDate().slice(0, 7);
  const [y, m] = base.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  uiState.reportCalMonth = dt.toISOString().slice(0, 7);
  renderApp(false);
}

function selectReportMonth(ym) {
  if (!ym) return;
  const [y, m] = ym.split('-').map(Number);
  const lastD = new Date(Date.UTC(y, m, 0)).getUTCDate();
  uiState.reportPeriod = 'custom';
  uiState.reportFrom = `${ym}-01`;
  uiState.reportTo = `${ym}-${String(lastD).padStart(2, '0')}`;
  uiState.reportCalMonth = ym;
  renderApp(false);
}

function renderReportCalendar(activeDaysSet, range) {
  const today = todayDate();
  const ym = uiState.reportCalMonth || (range.from ? range.from.slice(0, 7) : today.slice(0, 7));
  const [y, m] = ym.split('-').map(Number);
  const firstDow = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const monthLabel = new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });

  let cells = '';
  for (let i = 0; i < firstDow; i++) cells += '<div></div>';
  for (let d = 1; d <= daysInMonth; d++) {
    const ds = `${ym}-${String(d).padStart(2, '0')}`;
    const isSel = (range.from && range.to && (ds === range.from || ds === range.to));
    const inRange = (range.from && range.to && ds > range.from && ds < range.to);
    const isToday = ds === today;
    const hasData = activeDaysSet.has(ds);
    cells += `
      <button type="button" class="rep-cal-day ${isSel ? 'selected' : (inRange ? 'in-range' : '')} ${isToday ? 'is-today' : ''}" onclick="selectReportCalendarDay('${ds}')">
        <span>${d}</span>
        ${hasData ? '<span class="rep-cal-dot"></span>' : ''}
      </button>
    `;
  }

  return `
    <div class="rep-cal-card">
      <div class="grid-2" style="gap:8px;">
        <div>
          <label class="field-label" for="repFromDate">From Date</label>
          <input id="repFromDate" class="input" type="date" value="${uiState.reportFrom || range.from || ''}" onchange="uiState.reportPeriod='custom'; uiState.reportFrom=this.value; if(this.value) uiState.reportCalMonth=this.value.slice(0,7); renderApp(false)" />
        </div>
        <div>
          <label class="field-label" for="repToDate">To Date</label>
          <input id="repToDate" class="input" type="date" value="${uiState.reportTo || range.to || ''}" onchange="uiState.reportPeriod='custom'; uiState.reportTo=this.value; renderApp(false)" />
        </div>
      </div>

      <div>
        <label class="field-label" for="repMonthJump">Pick Month / Year</label>
        <input id="repMonthJump" class="input" type="month" value="${ym}" onchange="selectReportMonth(this.value)" />
      </div>

      <div class="rep-cal-head">
        <button type="button" class="btn-outline" style="min-height:30px;padding:2px 10px;" onclick="shiftReportCalMonth(-1)">‹</button>
        <strong class="font-display" style="font-size:13px;">${monthLabel}</strong>
        <button type="button" class="btn-outline" style="min-height:30px;padding:2px 10px;" onclick="shiftReportCalMonth(1)">›</button>
      </div>
      <div class="rep-cal-weekdays">
        <span>Su</span><span>Mo</span><span>Tu</span><span>We</span><span>Th</span><span>Fr</span><span>Sa</span>
      </div>
      <div class="rep-cal-grid">${cells}</div>
    </div>
  `;
}

function renderReport() {
  const brId = erp.selectedBranchId;
  const canProfit = roleMeta().canSeeProfit;
  const range = getReportDateRange();
  const inDateRange = (dateStr) => {
    const d = String(dateStr || '').slice(0, 10);
    if (!d) return !range.from;
    if (range.from && d < range.from) return false;
    if (range.to && d > range.to) return false;
    return true;
  };

  const branchSales = erp.sales.filter(s => brId === 'ALL' || s.branchId === brId);
  const branchExp = erp.expenses.filter(e => brId === 'ALL' || e.branchId === brId);

  const activeDaysSet = new Set();
  branchSales.forEach(s => { if (s.date) activeDaysSet.add(String(s.date).slice(0, 10)); });
  branchExp.forEach(e => { if (e.date) activeDaysSet.add(String(e.date).slice(0, 10)); });

  const sales = branchSales.filter(s => inDateRange(s.date));
  const expenses = branchExp.filter(e => inDateRange(e.date));

  let totalSales = 0, totalCogs = 0, unpaidTotal = 0, unpaidCount = 0;
  sales.forEach(s => {
    const f = getSaleFinancials(s);
    totalSales += f.total;
    totalCogs += f.cogs;
    if (f.balance > 0) { unpaidTotal += f.balance; unpaidCount++; }
  });
  const totalExp = expenses.reduce((sum, e) => sum + Number(e.amount || 0), 0);
  const grossProfit = totalSales - totalCogs;
  const netProfit = grossProfit - totalExp;
  const margin = totalSales > 0 ? Math.round((netProfit / totalSales) * 100) : 0;
  const hasSheet = Boolean(erp.settings && (erp.settings.googleSheetId || erp.settings.sheetsWebhookUrl));
  const canSheetSync = hasSheet && currentUser() && ['admin', 'branch_manager', 'inventory_manager'].includes(currentUser().role);

  // Daily trends
  const dayMap = {};
  sales.forEach(s => {
    const f = getSaleFinancials(s);
    if (!dayMap[s.date]) dayMap[s.date] = { sales: 0, profit: 0, count: 0 };
    dayMap[s.date].sales += f.total;
    dayMap[s.date].profit += f.profit;
    dayMap[s.date].count += 1;
  });
  const days = Object.keys(dayMap).sort();
  const avgDay = days.length ? totalSales / days.length : 0;
  const maxVal = Math.max(100, ...days.map(d => Math.max(dayMap[d].sales, dayMap[d].profit)));

  const presets = [
    { id: 'all', label: 'All Time' },
    { id: 'today', label: 'Today' },
    { id: 'yesterday', label: 'Yesterday' },
    { id: '7d', label: 'Last 7 Days' },
    { id: 'month', label: 'This Month' },
    { id: 'last_month', label: 'Last Month' },
    { id: 'year', label: 'This Year' },
    { id: 'custom', label: 'Custom' }
  ];

  return `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
      <div onclick="uiState.reportCalOpen=!uiState.reportCalOpen; renderApp(false)" style="cursor:pointer;" title="Click to toggle calendar">
        <div class="kpi-label">Reporting Period</div>
        <div class="font-display" style="font-size:16px;font-weight:700;">${range.label}</div>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;">
        ${canSheetSync ? `<button class="btn-outline" style="border-color:var(--gold);color:var(--gold);" onclick="exactSyncFromGoogleSheet()" title="Exact match totals with connected Google Sheet">⟳ Sync Sheet</button>` : ''}
        <button class="btn-outline" style="display:inline-flex;align-items:center;gap:6px;" onclick="uiState.reportCalOpen=!uiState.reportCalOpen; renderApp(false)">${ico('calendar', 14)} ${uiState.reportCalOpen ? 'Hide Calendar' : 'Calendar'}</button>
        <button class="btn-outline" onclick="openExportModal()">↗ Export</button>
      </div>
    </div>

    <div class="rep-chip-row">
      ${presets.map(pr => `
        <button class="chip ${uiState.reportPeriod===pr.id || (pr.id==='custom' && uiState.reportPeriod==='day') ? 'active' : ''}" onclick="setReportPreset('${pr.id}')">${pr.label}</button>
      `).join('')}
    </div>

    ${uiState.reportCalOpen ? renderReportCalendar(activeDaysSet, range) : ''}

    <div class="kpi-grid-2 kpi-grid-4">
      <div class="card">
        <div class="kpi-label">Sales</div>
        <div class="kpi-value tabular">${fmt(totalSales)}</div>
        <div class="kpi-sub">${sales.length} orders • COGS ${canProfit ? fmt(totalCogs) : 'Hidden'}</div>
      </div>
      <div class="card">
        <div class="kpi-label">Net Profit</div>
        <div class="kpi-value tabular text-green">${canProfit ? fmt(netProfit) : 'Hidden'}</div>
        <div class="kpi-sub text-green">${canProfit ? `Gross ${fmt(grossProfit)} • ${margin}% margin` : 'Staff restricted'}</div>
      </div>
      <div class="card">
        <div class="kpi-label">Expenses</div>
        <div class="kpi-value tabular text-red">${fmt(totalExp)}</div>
        <div class="kpi-sub">${expenses.length} entries</div>
      </div>
      <div class="card">
        <div class="kpi-label">Avg / Day</div>
        <div class="kpi-value tabular">${fmt(avgDay)}</div>
        <div class="kpi-sub">${days.length} active days</div>
      </div>
    </div>

    <div class="card" onclick="uiState.salesFilter='Unpaid'; navigate('sales')" style="cursor:pointer;display:flex;align-items:center;justify-content:space-between;border-color:rgba(239,68,68,0.35);">
      <div>
        <div class="kpi-label text-red">To collect (Unpaid / COD)</div>
        <div class="kpi-value tabular text-red">${fmt(unpaidTotal)}</div>
        <div class="kpi-sub">${unpaidCount} unpaid sales • Tap to view</div>
      </div>
      <span class="text-red" style="font-size:20px;font-weight:700;">›</span>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Daily Trends</h2>
          <div class="text-muted">Sales &amp; Profit by active day</div>
        </div>
        <div class="seg-toggle" style="width:auto;min-width:140px;">
          <button class="seg-btn ${uiState.chartMode==='sales'?'active-gold':''}" style="min-height:30px;padding:4px 12px;font-size:12px;" onclick="uiState.chartMode='sales'; renderApp(false)">Sales</button>
          ${canProfit ? `<button class="seg-btn ${uiState.chartMode==='profit'?'active-gold':''}" style="min-height:30px;padding:4px 12px;font-size:12px;" onclick="uiState.chartMode='profit'; renderApp(false)">Profit</button>` : ''}
        </div>
      </div>
      ${days.length === 0 ? `
        <div class="text-muted" style="text-align:center;padding:24px 8px;">No sales recorded for this date period.</div>
      ` : `
        <div class="bar-chart">
          ${days.map(d => {
            const val = Math.max(0, uiState.chartMode === 'sales' ? dayMap[d].sales : dayMap[d].profit);
            const pct = Math.max(10, Math.round((val / maxVal) * 100));
            return `
              <div class="bar-col">
                <span class="text-muted tabular" style="font-size:10px;">${Math.round(val)}</span>
                <div class="bar-fill" style="height:${pct}%;background:${uiState.chartMode==='sales'?'var(--gold)':'var(--green)'};"></div>
              </div>
            `;
          }).join('')}
        </div>
        <div style="display:flex;justify-content:space-between;margin-top:6px;font-size:11px;" class="text-muted">
          ${days.map(d => `<span style="flex:1;text-align:center;">${d.slice(5)}</span>`).join('')}
        </div>
      `}
    </div>

    <div class="card">
      <div class="card-header">
        <h2 class="card-title">Sales History</h2>
        <div style="display:flex;gap:6px;align-items:center;">
          <button class="btn-outline" style="min-height:28px;padding:3px 9px;font-size:11px;" onclick="exportBusinessPackage('reports')">Export Report</button>
          <button class="btn-ghost" style="padding:2px 6px;font-size:12px;" onclick="navigate('sales')">Show all ›</button>
        </div>
      </div>
      ${days.length === 0 ? `
        <div class="text-muted" style="text-align:center;padding:16px 8px;">No sales in selected date range.</div>
      ` : days.slice().reverse().map(d => `
        <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--border);cursor:pointer;" onclick="selectReportCalendarDay('${d}')">
          <div>
            <div style="font-weight:600;">${d}</div>
            <div class="text-muted">${dayMap[d].count} sales</div>
          </div>
          <div style="text-align:right;">
            <div class="font-display tabular" style="font-weight:700;">${fmt(dayMap[d].sales)}</div>
            ${canProfit ? `<div class="text-green tabular" style="font-size:11px;">+ ${fmt(dayMap[d].profit)} profit</div>` : ''}
          </div>
        </div>
      `).join('')}
    </div>

    ${expenses.length > 0 ? `
      <div class="card">
        <div class="card-header" style="gap:8px;flex-wrap:wrap;">
          <h2 class="card-title">Expenses (${expenses.length})</h2>
          <div style="display:flex;align-items:center;gap:8px;">
            <span class="text-red tabular" style="font-weight:700;">${fmt(totalExp)}</span>
            <button class="btn-outline btn-danger-outline" style="padding:3px 10px;min-height:26px;font-size:11px;" onclick="confirmClearHistory('expenses')">Clear History</button>
          </div>
        </div>
        ${expenses.map(e => `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid var(--border);">
            <div style="min-width:0;flex:1;">
              <div style="font-weight:600;font-size:13px;">${e.category}</div>
              <div class="text-muted">${e.description} • ${String(e.date).slice(0, 10)}</div>
            </div>
            <div style="display:flex;align-items:center;gap:8px;flex-shrink:0;">
              <div class="font-display tabular text-red" style="font-weight:700;">- ${fmt(e.amount)}</div>
              <button class="btn-outline btn-danger-outline" style="padding:2px 8px;min-height:26px;font-size:11px;" onclick="confirmDeleteExpense('${e.id}')">${t('del')}</button>
            </div>
          </div>
        `).join('')}
      </div>
    ` : ''}
  `;
}

// Custom Product Picker with Thumbnails & Smaller Text
function renderProductPicker(opts) {
  const { id, selectedSku, branchId = erp.selectedBranchId, showStock = false, showPrice = false, onSelectFn = 'onGenericPickerSelect' } = opts;
  const products = erp.products || [];
  const sel = products.find(p => p.sku === selectedSku) || products[0] || null;
  const isOpen = uiState.openPickerId === id;
  if (!sel) {
    return `<div class="text-muted" style="font-size:12px;padding:8px 0;">No products available. Add a product first.</div>`;
  }
  const selSub = showStock ? `${getProductStock(sel, branchId)} in stock` : (showPrice ? fmt(sel.sellingPrice) : sel.sku);
  return `
    <div class="prod-picker" data-picker-id="${id}">
      <input type="hidden" id="${id}" value="${sel.sku}" />
      <button type="button" class="prod-picker-trigger" onclick="event.stopPropagation(); toggleProductPicker('${id}')">
        <img src="${sel.image || window.FALLBACK_IMG}" alt="${sel.name}" class="prod-picker-thumb" />
        <span class="prod-picker-text">${sel.sku} • ${sel.name}</span>
        <span class="prod-picker-sub">${selSub}</span>
        <span style="font-size:11px;color:var(--text-muted);flex-shrink:0;">▾</span>
      </button>
      ${isOpen ? `
        <div class="prod-picker-menu" onclick="event.stopPropagation()">
          <input class="input prod-picker-search" placeholder="Search item, SKU, or date..." oninput="filterPickerOptions(this)" onclick="event.stopPropagation()" autofocus />
          ${products.map(p => {
            const sub = showStock ? `${getProductStock(p, branchId)} left` : (showPrice ? fmt(p.sellingPrice) : '');
            const searchMeta = `${p.sku} ${p.name} ${p.barcode || ''} ${p.stockDate || ''}`.toLowerCase();
            return `
              <button type="button" class="prod-picker-opt ${p.sku === sel.sku ? 'selected' : ''}" data-search="${searchMeta.replace(/"/g, '&quot;')}" onclick="event.stopPropagation(); ${onSelectFn}('${id}', '${p.sku}')">
                <img src="${sanitizeImgSrc(p.image)}" alt="${p.name}" class="prod-picker-thumb" loading="lazy" onerror="this.onerror=null;this.src=window.FALLBACK_IMG;" />
                <span class="prod-picker-text">${p.sku} • ${p.name}</span>
                ${sub ? `<span class="prod-picker-sub">${sub}</span>` : ''}
              </button>
            `;
          }).join('')}
        </div>
      ` : ''}
    </div>
  `;
}

function filterPickerOptions(input) {
  const q = String(input.value || '').trim().toLowerCase();
  const menu = input.closest('.prod-picker-menu');
  if (!menu) return;
  menu.querySelectorAll('.prod-picker-opt').forEach(btn => {
    const txt = (btn.getAttribute('data-search') || btn.textContent || '').toLowerCase();
    btn.style.display = (!q || txt.includes(q)) ? '' : 'none';
  });
}

function toggleProductPicker(id) {
  uiState.openPickerId = uiState.openPickerId === id ? '' : id;
  const inModal = !document.getElementById('modalBackdrop').classList.contains('hidden');
  if (inModal) {
    const picker = document.querySelector(`.prod-picker[data-picker-id="${id}"]`);
    if (picker) {
      const menu = picker.querySelector('.prod-picker-menu');
      if (menu) { menu.remove(); uiState.openPickerId = ''; return; }
    }
  }
  renderApp(false);
}

function onEditProdPickerSelect(id, sku) {
  uiState.openPickerId = '';
  uiState.editProductSku = sku;
  pendingImg = '';
  renderApp(false);
}

function onSaleProdPickerSelect(id, sku) {
  uiState.openPickerId = '';
  uiState.saleSelectedSku = sku;
  uiState.saleCustomTotal = '';
  renderApp(false);
}

document.addEventListener('click', () => {
  if (uiState.openPickerId) {
    uiState.openPickerId = '';
    renderApp(false);
  }
});

// 2. ADD TAB (Add | Edit Product | Expenses with Camera/Gallery receipt upload)
function renderAdd() {
  const hasProds = erp.products.length > 0;
  const mode = uiState.addTabMode || 'add';
  const isEdit = mode === 'edit' && hasProds;
  const isExp = mode === 'expenses';

  const segBar = `
    <div class="seg-toggle" style="grid-template-columns:repeat(3,1fr);">
      <button class="seg-btn ${mode==='add'?'active-gold':''}" onclick="uiState.addTabMode='add'; pendingImg=''; renderApp(false)">Add</button>
      <button class="seg-btn ${isEdit?'active-gold':''}" onclick="if(!erp.products.length){showToast('No products to edit yet');return;} uiState.addTabMode='edit'; uiState.editProductSku=erp.products[0].sku; pendingImg=''; renderApp(false)">Edit</button>
      <button class="seg-btn ${isExp?'active-red':''}" onclick="uiState.addTabMode='expenses'; renderApp(false)">Expenses</button>
    </div>
  `;

  if (isExp) {
    return segBar + renderExpensesSection();
  }

  const editProd = isEdit ? (erp.products.find(p => p.sku === uiState.editProductSku) || erp.products[0]) : null;
  if (isEdit && editProd && !pendingImg) pendingImg = editProd.image || '';

  const nextId = isEdit ? editProd.sku : getNextSequentialSKU();
  const curImg = pendingImg || (editProd ? editProd.image : '') || window.FALLBACK_IMG;
  const curQty = editProd ? getProductStock(editProd) : 1;

  return `
    ${segBar}

    <div class="card" style="display:flex;flex-direction:column;gap:12px;">
      ${isEdit ? `
        <div>
          <label class="field-label">Select Item to Edit</label>
          ${renderProductPicker({ id: 'editSelectProd', selectedSku: editProd.sku, onSelectFn: 'onEditProdPickerSelect' })}
        </div>
      ` : ''}

      <div style="display:flex;align-items:center;gap:14px;">
        <img id="mProdImgPrev" src="${curImg}" alt="Product Preview" class="thumb-lg" style="width:68px;height:68px;border-radius:14px;" />
        <div style="display:flex;flex-direction:column;gap:8px;">
          <label style="display:inline-flex;align-items:center;gap:8px;font-weight:600;color:var(--gold);cursor:pointer;font-size:13px;">
            ${ico('camera', 15)}<span>Camera</span>
            <input type="file" accept="image/*" capture="environment" onchange="handleImgUpload(this)" style="display:none;" />
          </label>
          <label style="display:inline-flex;align-items:center;gap:8px;font-weight:600;color:var(--gold);cursor:pointer;font-size:13px;">
            ${ico('gallery', 15)}<span>Gallery</span>
            <input type="file" accept="image/*" onchange="handleImgUpload(this)" style="display:none;" />
          </label>
        </div>
      </div>

      <div>
        <label class="field-label" for="addItemId">Item ID</label>
        <div style="position:relative;">
          <input id="addItemId" class="input tabular" value="${nextId}" ${isEdit ? 'readonly' : ''} />
          <span style="position:absolute;right:12px;top:50%;transform:translateY(-50%);font-size:11px;font-weight:700;color:var(--gold);">AUTO</span>
        </div>
      </div>

      <div>
        <label class="field-label" for="addItemName">Item Name</label>
        <input id="addItemName" class="input" placeholder="e.g. Classic Chronograph Watch" value="${editProd ? editProd.name : ''}" />
      </div>

      <div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
          <label class="field-label" for="addItemCat" style="margin:0;">${t('category')}</label>
          <div style="display:flex;gap:6px;align-items:center;">
            <button type="button" class="btn-ghost" style="padding:2px 6px;font-size:11px;color:var(--gold);" onclick="openAddCategoryModal('product', 'addItemCat')">${t('addCat')}</button>
            <button type="button" class="btn-ghost text-red" style="padding:2px 6px;font-size:11px;" onclick="openManageCategoriesModal('product', 'addItemCat')" title="${t('delCat')}">${ico('trash', 12)}</button>
          </div>
        </div>
        <select id="addItemCat" class="select" onchange="onCategorySelectChange(this, 'product', v => { uiState.addSelectedCat = v; })">
          ${getProductCategories().map(c => {
            const curC = editProd ? editProd.category : (uiState.addSelectedCat || getProductCategories()[0]);
            return `<option value="${c}" ${curC===c?'selected':''}>${c}</option>`;
          }).join('')}
          <option value="__ADD_NEW__">${t('addCat')}</option>
        </select>
      </div>

      <div>
        <button class="btn-ghost" style="padding:2px 0;color:var(--gold);font-size:12px;" onclick="uiState.addSizeEnabled=!uiState.addSizeEnabled; renderApp(false)">
          ${uiState.addSizeEnabled ? '− Hide Size / Variant' : '+ Add Size / Variant'}
        </button>
        ${uiState.addSizeEnabled ? `
          <div style="margin-top:6px;">
            <label class="field-label" for="addItemSize">Size / Variant</label>
            <input id="addItemSize" class="input" placeholder="e.g. M, L, XL or 42mm" value="${editProd ? (editProd.description || '') : ''}" />
          </div>
        ` : ''}
      </div>

      <div class="grid-2">
        <div>
          <label class="field-label" for="addItemQty">Quantity</label>
          <input id="addItemQty" class="input tabular" type="number" inputmode="numeric" min="0" step="1" placeholder="0" value="${curQty}" oninput="sanitizeNumericInput(this)" />
        </div>
        <div>
          <label class="field-label" for="addItemDate">Stock Date <span class="text-red">*</span></label>
          <input id="addItemDate" class="input" type="date" value="${editProd ? (editProd.stockDate || todayDate()) : todayDate()}" required />
        </div>
      </div>

      <div class="grid-2">
        <div>
          <label class="field-label" for="addItemCost">Cost Price (${erp.settings.currency})</label>
          <input id="addItemCost" class="input tabular" type="number" step="0.1" placeholder="0.0" value="${editProd ? editProd.purchasePrice : ''}" />
        </div>
        <div>
          <label class="field-label" for="addItemSell">Selling Price (${erp.settings.currency})</label>
          <input id="addItemSell" class="input tabular" type="number" step="0.1" placeholder="0.0" value="${editProd ? editProd.sellingPrice : ''}" />
        </div>
      </div>

      <div>
        <label class="field-label" for="addItemTax">Tax Percent (%)</label>
        <input id="addItemTax" class="input tabular" type="number" value="0" />
      </div>

      <div class="text-muted" style="font-size:11px;">Ignore taxes if already included in cost price.</div>

      <button class="btn-primary w-full" onclick="saveAddTabProduct('${isEdit ? editProd.sku : ''}')">${t('save')}</button>
    </div>
  `;
}

function saveAddTabProduct(existingSku) {
  const name = (document.getElementById('addItemName').value || '').trim();
  const catVal = (document.getElementById('addItemCat')?.value || '').trim();
  const category = (catVal && catVal !== '__ADD_NEW__') ? catVal : getProductCategories()[0];
  const stockDate = (document.getElementById('addItemDate')?.value || '').trim();
  const cost = parseFloat(document.getElementById('addItemCost').value) || 0;
  const sell = parseFloat(document.getElementById('addItemSell').value) || 0;
  const qty = Math.max(0, parseInt(document.getElementById('addItemQty').value, 10) || 0);
  const sizeEl = document.getElementById('addItemSize');
  const desc = sizeEl ? sizeEl.value.trim() : '';
  const targetBranch = erp.selectedBranchId !== 'ALL' ? erp.selectedBranchId : erp.branches[0].id;

  if (!name) {
    showToast('Enter Item Name');
    return;
  }
  if (!stockDate) {
    showToast('Please select a Stock Date');
    return;
  }

  if (existingSku) {
    const p = erp.products.find(x => x.sku === existingSku);
    if (!p.branchStock) p.branchStock = {};
    const before = Number(p.branchStock[targetBranch] || 0);
    p.name = name;
    p.category = category;
    p.stockDate = stockDate;
    p.purchasePrice = cost;
    p.sellingPrice = sell;
    p.wholesalePrice = Math.round(sell * 0.75);
    if (desc) p.description = desc;
    if (pendingImg) p.image = pendingImg;
    p.branchStock[targetBranch] = qty;
    p.updatedAt = nowStr();
    const delta = qty - before;
    if (delta !== 0) {
      erp.stockHistory.unshift({ id: 'STK-' + (erp.stockHistory.length + 101), date: nowStr(), sku: existingSku, branchId: targetBranch, beforeQty: before, changeQty: delta, afterQty: qty, reason: 'Manual Stock Update', user: currentUser()?.name || 'Owner' });
    }
    const updatedSales = window.reconcileZeroPriceSales ? window.reconcileZeroPriceSales(existingSku, true) : 0;
    logAudit(`Updated ${existingSku}: ${name} (${stockDate})${updatedSales ? ` • Reconciled ${updatedSales} zero-price sale(s)` : ''}`);
    showToast(updatedSales ? `${existingSku} updated (${updatedSales} past sale(s) updated)` : `${existingSku} updated`);
  } else {
    const sku = (document.getElementById('addItemId').value || '').trim() || getNextSequentialSKU();
    const branchStock = {};
    erp.branches.forEach(b => branchStock[b.id] = 0);
    branchStock[targetBranch] = qty;
    erp.products.unshift({
      sku,
      barcode: String(Date.now()).slice(-12),
      name,
      brand: '247 Studio',
      category,
      description: desc || '24buy7.org item',
      image: pendingImg || window.FALLBACK_IMG,
      supplierId: erp.suppliers[0]?.id || 'SUP-01',
      purchasePrice: cost,
      sellingPrice: sell,
      wholesalePrice: Math.round(sell * 0.75),
      stockDate,
      minStock: 5,
      status: 'Active',
      branchStock,
      totalPurchased: qty,
      totalSold: 0,
      createdAt: nowStr(),
      updatedAt: nowStr()
    });
    erp.stockHistory.unshift({ id: 'STK-' + (erp.stockHistory.length + 101), date: nowStr(), sku, branchId: targetBranch, beforeQty: 0, changeQty: qty, afterQty: qty, reason: 'Initial Stock', user: currentUser()?.name || 'Owner' });
    logAudit(`Added product ${sku}: ${name}`);
    showToast(`${sku} saved to Stock`);
  }
  pendingImg = '';
  navigate('stock');
}

// 3. SALES TAB (Exact BusinessX UI: Total sale till now card + Sale|Expense form + SOLD button + Today's Sales list)
function renderSales() {
  const brId = erp.selectedBranchId;
  const canProfit = roleMeta().canSeeProfit;
  const branchSales = erp.sales.filter(s => brId === 'ALL' || s.branchId === brId);
  const branchExp = erp.expenses.filter(e => brId === 'ALL' || e.branchId === brId);

  let totalSales = 0, totalCogs = 0;
  branchSales.forEach(s => {
    const f = getSaleFinancials(s);
    totalSales += f.total;
    totalCogs += f.cogs;
  });
  const totalExpenses = branchExp.reduce((sum, e) => sum + Number(e.amount || 0), 0);
  const netProfit = totalSales - totalCogs - totalExpenses;

  const selProd = erp.products.find(p => p.sku === uiState.saleSelectedSku) || erp.products[0];
  const calcTotal = selProd ? (selProd.sellingPrice * uiState.saleQty) : 0;
  const displayTotal = uiState.saleCustomTotal !== '' ? uiState.saleCustomTotal : calcTotal;
  const defaultBr = brId !== 'ALL' ? brId : erp.branches[0].id;

  const today = todayDate();
  const yest = shiftDateStr(today, -1);
  const d7 = shiftDateStr(today, -6);
  const d30 = shiftDateStr(today, -29);
  const ym = today.slice(0, 7);
  const yr = today.slice(0, 4);
  const [ty, tm] = today.split('-').map(Number);
  const pm = tm === 1 ? 12 : tm - 1;
  const py = tm === 1 ? ty - 1 : ty;
  const lastYm = `${py}-${String(pm).padStart(2, '0')}`;

  const salePieces = (s) => (s.items || []).reduce((a, i) => a + Number(i.qty || 1), 0);
  let todayPieces = 0, todayTx = 0, todayRev = 0, yestPieces = 0, last7Pieces = 0, monthPieces = 0, allPieces = 0;
  branchSales.forEach(s => {
    const pc = salePieces(s);
    const dt = String(s.date || '').slice(0, 10);
    allPieces += pc;
    if (dt === today) { todayPieces += pc; todayTx += 1; todayRev += Number(s.totalAmount || 0); }
    if (dt === yest) yestPieces += pc;
    if (dt >= d7 && dt <= today) last7Pieces += pc;
    if (dt.startsWith(ym)) monthPieces += pc;
  });

  const prodCatMap = {};
  (erp.products || []).forEach(p => { prodCatMap[p.sku] = p.category || 'General'; });
  const dynamicCats = [...new Set([...(erp.products || []).map(p => p.category).filter(Boolean), ...(erp.settings.productCategories || [])])];

  const q = uiState.salesSearch.toLowerCase();
  const filteredSales = branchSales.filter(item => {
    const dt = String(item.date || '').slice(0, 10);
    const dp = uiState.salesDatePreset || 'all';
    if (dp === 'today' && dt !== today) return false;
    if (dp === 'yesterday' && dt !== yest) return false;
    if (dp === '7d' && (dt < d7 || dt > today)) return false;
    if (dp === '30d' && (dt < d30 || dt > today)) return false;
    if (dp === 'month' && !dt.startsWith(ym)) return false;
    if (dp === 'last_month' && !dt.startsWith(lastYm)) return false;
    if (dp === 'year' && !dt.startsWith(yr)) return false;
    if (dp === 'custom') {
      if (uiState.salesFrom && dt < uiState.salesFrom) return false;
      if (uiState.salesTo && dt > uiState.salesTo) return false;
    }
    if (uiState.salesCategory !== 'ALL') {
      const hasCat = (item.items || []).some(it => (prodCatMap[it.sku] || 'General') === uiState.salesCategory);
      if (!hasCat) return false;
    }
    if (uiState.salesFilter === 'Paid' && item.status !== 'Paid') return false;
    if (uiState.salesFilter === 'Unpaid' && item.status !== 'Unpaid' && item.status !== 'Partial') return false;
    if (uiState.salesFilter === 'Online' && item.channel !== 'Online') return false;
    if (uiState.salesFilter === 'Offline' && item.channel !== 'Offline') return false;
    if (q && !JSON.stringify(item).toLowerCase().includes(q)) return false;
    return true;
  });

  // Category-wise & Product-level breakdown from filteredSales
  const catSummary = {};
  const prodDrill = {};
  filteredSales.forEach(s => {
    (s.items || []).forEach(it => {
      const cat = prodCatMap[it.sku] || 'General';
      if (uiState.salesCategory !== 'ALL' && cat !== uiState.salesCategory) return;
      const qty = Number(it.qty || 1);
      const prodObj = (erp.products || []).find(p => p.sku === it.sku);
      const effSell = Number(it.unitPrice || 0) > 0 ? Number(it.unitPrice) : Number((prodObj && prodObj.sellingPrice) || 0);
      const effCost = Number(it.unitCost || 0) > 0 ? Number(it.unitCost) : Number((prodObj && prodObj.purchasePrice) || 0);
      const rev = effSell * qty;
      const cost = effCost * qty;
      if (!catSummary[cat]) catSummary[cat] = { skus: new Set(), pieces: 0, rev: 0, cost: 0 };
      catSummary[cat].skus.add(it.sku);
      catSummary[cat].pieces += qty;
      catSummary[cat].rev += rev;
      catSummary[cat].cost += cost;

      const pKey = `${cat}::${it.sku}`;
      if (!prodDrill[pKey]) prodDrill[pKey] = { cat, sku: it.sku, name: it.name, pieces: 0, rev: 0, cost: 0 };
      prodDrill[pKey].pieces += qty;
      prodDrill[pKey].rev += rev;
      prodDrill[pKey].cost += cost;
    });
  });
  const catRows = Object.keys(catSummary).map(c => ({
    cat: c,
    productsSold: catSummary[c].skus.size,
    pieces: catSummary[c].pieces,
    rev: catSummary[c].rev,
    profit: catSummary[c].rev - catSummary[c].cost
  })).sort((a, b) => b.rev - a.rev);
  const activeDrillCat = uiState.salesDrillCategory || (uiState.salesCategory !== 'ALL' ? uiState.salesCategory : '');
  const drillRows = activeDrillCat ? Object.values(prodDrill).filter(x => x.cat === activeDrillCat).sort((a, b) => b.pieces - a.pieces) : [];

  return `
    <!-- Top Summary Card (Total sale till now / EXPENSES / NET PROFIT) -->
    <div class="card" style="display:flex;justify-content:space-between;align-items:center;">
      <div>
        <div class="kpi-label">Total sale till now</div>
        <div class="font-display tabular" style="font-size:24px;font-weight:800;color:var(--gold);margin-top:2px;">${fmt(totalSales)}</div>
      </div>
      <div style="text-align:right;">
        <div style="font-size:10px;color:var(--text-muted);text-transform:uppercase;">Expenses</div>
        <div class="font-display tabular text-red" style="font-size:13px;font-weight:700;">${fmt(totalExpenses)}</div>
        <div style="font-size:10px;color:var(--text-muted);text-transform:uppercase;margin-top:4px;">Net Profit</div>
        <div class="font-display tabular text-green" style="font-size:13px;font-weight:700;">${canProfit ? fmt(netProfit) : 'Hidden'}</div>
      </div>
    </div>

    <!-- Main Sale Entry Card -->
    <div class="card" style="display:flex;flex-direction:column;gap:12px;">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <div>
          <div class="font-display" style="font-size:15px;font-weight:700;">Sold details</div>
          <div class="text-muted" style="font-size:11px;">Tap the date to back-date.</div>
        </div>
        <input id="saleDate" class="input" type="date" value="${todayDate()}" style="width:auto;min-height:34px;padding:4px 10px;font-size:12px;border-radius:999px;" aria-label="Sale Date" />
      </div>

      <div>
        <label class="field-label">Product</label>
        ${renderProductPicker({ id: 'saleProdSelect', selectedSku: selProd ? selProd.sku : '', branchId: defaultBr, showStock: true, onSelectFn: 'onSaleProdPickerSelect' })}
      </div>

      <div>
        <label class="field-label" for="saleQtyInput">Quantity Sold</label>
        <input id="saleQtyInput" class="input tabular" type="number" inputmode="numeric" min="1" step="1" placeholder="1" value="${uiState.saleQty === '' ? '' : uiState.saleQty}" oninput="onSaleQtyInput(this)" onblur="onSaleQtyBlur(this)" />
      </div>

      <div>
        <label class="field-label" for="saleTotalInput">Sold At (Total Price • ${erp.settings.currency})</label>
        <input id="saleTotalInput" class="input tabular" type="number" step="0.1" value="${displayTotal}" oninput="uiState.saleCustomTotal=this.value" />
      </div>

      <div>
        <button class="btn-ghost" style="padding:2px 0;color:var(--gold);font-size:12px;display:inline-flex;align-items:center;gap:6px;" onclick="uiState.saleShowCustomer=!uiState.saleShowCustomer; renderApp(false)">
          ${ico('userPlus', 14)} ${uiState.saleShowCustomer ? 'Hide customer &amp; payment options' : 'Add customer name / Unpaid (Udhaar)'}
        </button>
        ${uiState.saleShowCustomer ? `
          <div class="grid-2" style="margin-top:8px;">
            <div>
              <label class="field-label" for="saleCustSel">Customer</label>
              <select id="saleCustSel" class="select">${erp.customers.map(c => `<option value="${c.id}">${c.name} (${c.type})</option>`).join('')}</select>
            </div>
            <div>
              <label class="field-label" for="saleStatusSel">Payment Status</label>
              <select id="saleStatusSel" class="select"><option value="Paid">Paid</option><option value="Unpaid">Unpaid (Udhaar / COD)</option></select>
            </div>
            <div>
              <label class="field-label" for="saleChanSel">Channel</label>
              <select id="saleChanSel" class="select"><option value="Offline">Offline (Shop)</option><option value="Online">Online (Live)</option></select>
            </div>
            <div>
              <label class="field-label" for="saleMethodSel">Method</label>
              <select id="saleMethodSel" class="select"><option>Cash</option><option>Card</option><option>Bank Transfer</option><option>COD</option></select>
            </div>
          </div>
        ` : ''}
      </div>

      <button class="btn-primary w-full" onclick="submitQuickSale()">SOLD</button>
    </div>

    <!-- Volume & Period Summary Strip -->
    <div class="card" style="display:flex;flex-direction:column;gap:8px;">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
        <span class="font-display nowrap" style="font-weight:700;font-size:14px;">Sales Volume &amp; Category Analytics</span>
        <span class="badge badge-gold">${filteredSales.length} matching sales</span>
      </div>
      <div class="rep-chip-row">
        <div class="card" style="flex:0 0 auto;padding:7px 10px;background:var(--bg-elevated);"><div class="text-muted" style="font-size:10px;">Today</div><div class="font-display tabular" style="font-size:13px;font-weight:700;">${todayPieces} pcs • ${todayTx} tx</div><div class="text-gold tabular" style="font-size:11px;">${fmt(todayRev)}</div></div>
        <div class="card" style="flex:0 0 auto;padding:7px 10px;background:var(--bg-elevated);"><div class="text-muted" style="font-size:10px;">Yesterday</div><div class="font-display tabular" style="font-size:13px;font-weight:700;">${yestPieces} pcs</div></div>
        <div class="card" style="flex:0 0 auto;padding:7px 10px;background:var(--bg-elevated);"><div class="text-muted" style="font-size:10px;">Last 7 Days</div><div class="font-display tabular" style="font-size:13px;font-weight:700;">${last7Pieces} pcs</div></div>
        <div class="card" style="flex:0 0 auto;padding:7px 10px;background:var(--bg-elevated);"><div class="text-muted" style="font-size:10px;">This Month</div><div class="font-display tabular" style="font-size:13px;font-weight:700;">${monthPieces} pcs</div></div>
        <div class="card" style="flex:0 0 auto;padding:7px 10px;background:var(--bg-elevated);"><div class="text-muted" style="font-size:10px;">All Time</div><div class="font-display tabular" style="font-size:13px;font-weight:700;">${allPieces} pcs</div></div>
      </div>

      ${catRows.length > 0 ? `
        <div class="table-scroll">
          <table style="width:100%;border-collapse:collapse;font-size:12px;">
            <thead>
              <tr style="border-bottom:1px solid var(--border);color:var(--text-muted);text-align:left;">
                <th style="padding:5px 4px;">Category</th>
                <th style="padding:5px 4px;text-align:right;">Products</th>
                <th style="padding:5px 4px;text-align:right;">Pieces</th>
                <th style="padding:5px 4px;text-align:right;">Revenue</th>
                ${canProfit ? `<th style="padding:5px 4px;text-align:right;">Gross Profit</th>` : ''}
              </tr>
            </thead>
            <tbody>
              ${catRows.map(r => `
                <tr style="border-bottom:1px solid var(--border);cursor:pointer;${activeDrillCat===r.cat?'background:rgba(230,161,34,0.10);':''}" onclick="uiState.salesDrillCategory=(uiState.salesDrillCategory==='${r.cat}'?'':'${r.cat}'); renderApp(false)">
                  <td style="padding:6px 4px;font-weight:600;color:var(--gold);">${r.cat}</td>
                  <td class="tabular" style="padding:6px 4px;text-align:right;">${r.productsSold}</td>
                  <td class="tabular" style="padding:6px 4px;text-align:right;font-weight:700;">${r.pieces}</td>
                  <td class="tabular" style="padding:6px 4px;text-align:right;">${fmt(r.rev)}</td>
                  ${canProfit ? `<td class="tabular text-green" style="padding:6px 4px;text-align:right;">${fmt(r.profit)}</td>` : ''}
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      ` : ''}

      ${drillRows.length > 0 ? `
        <div class="card" style="background:var(--bg-elevated);padding:8px 10px;display:flex;flex-direction:column;gap:4px;">
          <div style="font-weight:700;font-size:12px;color:var(--gold);">${activeDrillCat} — Product Breakdown</div>
          ${drillRows.map(d => `
            <div style="display:flex;justify-content:space-between;font-size:11.5px;border-top:1px solid var(--border);padding-top:4px;">
              <span>${d.name} (${d.sku})</span>
              <span class="tabular"><strong>${d.pieces} pcs</strong> • ${fmt(d.rev)}</span>
            </div>
          `).join('')}
        </div>
      ` : ''}
    </div>

    <!-- Today / Recent Sales Feed -->
    <div style="display:flex;flex-direction:column;gap:8px;margin-top:4px;">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
        <span class="font-display nowrap" style="font-weight:700;font-size:14px;">Recent • ${filteredSales.length} of ${branchSales.length} sales</span>
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
          <button class="btn-outline" style="padding:4px 9px;min-height:28px;font-size:11px;" onclick="exportBusinessPackage('sales')">Export Sales</button>
          <button class="btn-outline" style="padding:4px 9px;min-height:28px;font-size:11px;" onclick="openImportFilePicker('sales')">Import Sales</button>
          ${branchSales.length > 0 ? `
            <button class="btn-outline btn-danger-outline" style="padding:4px 10px;min-height:28px;font-size:11px;" onclick="confirmClearHistory('sales')">Clear History</button>
          ` : ''}
        </div>
      </div>

      <div class="rep-chip-row">
        ${[
          ['all', 'All Time'], ['today', 'Today'], ['yesterday', 'Yesterday'],
          ['7d', 'Last 7 Days'], ['30d', 'Last 30 Days'], ['month', 'This Month'],
          ['last_month', 'Last Month'], ['year', 'This Year'], ['custom', 'Custom']
        ].map(([k, lbl]) => `
          <button class="chip ${(uiState.salesDatePreset||'all')===k?'active':''}" onclick="uiState.salesDatePreset='${k}'; renderApp(false)">${lbl}</button>
        `).join('')}
      </div>
      ${uiState.salesDatePreset === 'custom' ? `
        <div class="grid-2">
          <div><label class="field-label">From</label><input type="date" class="input" value="${uiState.salesFrom}" onchange="uiState.salesFrom=this.value; renderApp(false)" /></div>
          <div><label class="field-label">To</label><input type="date" class="input" value="${uiState.salesTo}" onchange="uiState.salesTo=this.value; renderApp(false)" /></div>
        </div>
      ` : ''}

      <div class="rep-chip-row">
        ${['ALL', 'Paid', 'Unpaid', 'Online', 'Offline'].map(f => `
          <button class="chip ${uiState.salesFilter===f?'active':''}" onclick="uiState.salesFilter='${f}'; renderApp(false)">${f==='ALL'?'All':f}</button>
        `).join('')}
      </div>
    </div>

    <div class="grid-2">
      <div>
        <label class="field-label" for="salesSearchInput">Search Sales History</label>
        <input id="salesSearchInput" class="input" placeholder="Invoice #, customer, item..." value="${uiState.salesSearch}" oninput="uiState.salesSearch=this.value; renderApp(false)" />
      </div>
      <div>
        <label class="field-label" for="salesCatSelect">Category</label>
        <select id="salesCatSelect" class="select" onchange="uiState.salesCategory=this.value; uiState.salesDrillCategory=''; renderApp(false)">
          <option value="ALL" ${uiState.salesCategory==='ALL'?'selected':''}>All Categories</option>
          ${dynamicCats.map(c => `<option value="${c}" ${uiState.salesCategory===c?'selected':''}>${c}</option>`).join('')}
        </select>
      </div>
    </div>

    <div style="display:flex;flex-direction:column;gap:8px;">
      ${filteredSales.map(item => {
        const f = getSaleFinancials(item);
        const isBundle = item.items.length > 1;
        const title = isBundle ? `Bundle • ${item.items.length} items` : item.items[0].name;
        const prod = erp.products.find(p => p.sku === item.items[0].sku);
        return `
          <div class="bx-item-card" style="flex-direction:column;align-items:stretch;cursor:pointer;" onclick="openPrintableInvoice('${item.id}')">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
              <div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1;">
                <img src="${prod?.image || window.FALLBACK_IMG}" alt="${title}" class="thumb-sm" loading="lazy" />
                <div style="min-width:0;flex:1;">
                  <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;">
                    <span class="badge badge-gold">${item.id}</span>
                    <span class="badge">${item.channel}</span>
                    ${item.status !== 'Paid' ? `<span class="badge badge-red">${item.status}</span>` : ''}
                  </div>
                  <div style="font-weight:600;font-size:13px;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${title}</div>
                  <div class="text-muted"><span class="nowrap">${item.customerName}</span> • <span class="nowrap">${item.date}</span></div>
                </div>
              </div>
              <div style="text-align:right;flex-shrink:0;">
                <div class="font-display tabular nowrap" style="font-weight:700;font-size:15px;">${fmt(f.total)}</div>
                ${canProfit ? `<div class="text-green tabular nowrap" style="font-size:11px;">+ ${fmt(f.profit)} profit</div>` : ''}
              </div>
            </div>
            <div class="sale-action-row" onclick="event.stopPropagation()">
              ${item.status !== 'Refunded'
                ? `<button class="btn-outline" onclick="confirmRefundSale('${item.id}')">Refund</button>`
                : `<span class="badge badge-red">Refunded</span>`}
              <button class="btn-outline" onclick="openPrintableInvoice('${item.id}')">Invoice</button>
              <button class="btn-outline btn-danger-outline sale-delete-btn" onclick="confirmDeleteSale('${item.id}')">${t('del')}</button>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

function getNextSequentialSKU() {
  let maxNum = 0;
  const existing = new Set((erp.products || []).map(p => String(p.sku || '').trim()));
  (erp.products || []).forEach(p => {
    const m = String(p.sku || '').trim().match(/^0*(\d+)$/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > maxNum) maxNum = n;
    }
  });
  let next = maxNum + 1;
  let candidate = String(next).padStart(3, '0');
  while (existing.has(candidate)) {
    next += 1;
    candidate = String(next).padStart(3, '0');
  }
  return candidate;
}

function sanitizeNumericInput(el) {
  const raw = String(el.value || '').replace(/[^\d]/g, '');
  if (el.value !== raw) el.value = raw;
}

function onSaleQtyInput(el) {
  const raw = String(el.value || '').replace(/[^\d]/g, '');
  if (el.value !== raw && raw !== '') el.value = raw;
  uiState.saleQty = raw;
  uiState.saleCustomTotal = '';
  const p = erp.products.find(x => x.sku === uiState.saleSelectedSku) || erp.products[0];
  const qtyNum = Math.max(0, parseInt(raw, 10) || 0);
  const totalEl = document.getElementById('saleTotalInput');
  if (totalEl && p) {
    totalEl.value = qtyNum > 0 ? Number((qtyNum * p.sellingPrice).toFixed(2)) : '';
  }
}

function onSaleQtyBlur(el) {
  const parsed = Math.max(1, parseInt(el.value, 10) || 1);
  uiState.saleQty = parsed;
  el.value = parsed;
  if (!uiState.saleCustomTotal) {
    const p = erp.products.find(x => x.sku === uiState.saleSelectedSku) || erp.products[0];
    const totalEl = document.getElementById('saleTotalInput');
    if (totalEl && p) totalEl.value = Number((parsed * p.sellingPrice).toFixed(2));
  }
}

function confirmRefundSale(id) {
  const s = erp.sales.find(x => x.id === id);
  if (!s) return;
  if (s.status === 'Refunded') { showToast(`${s.id} is already refunded`); return; }
  const itemSummary = (s.items || []).map(it => `${it.qty} × ${it.name}`).join(', ');
  openModalHTML(`
    <div style="display:flex;flex-direction:column;gap:14px;">
      <div class="font-display" style="font-size:17px;font-weight:700;">Refund Sale ${s.id}?</div>
      <div style="font-size:13px;color:var(--text-secondary);line-height:1.5;">
        This will mark <strong>${s.id}</strong> (${fmt(s.totalAmount)}) as <strong>Refunded</strong>, restore stock for <strong>${itemSummary}</strong>, and adjust branch cash.
      </div>
      <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:4px;">
        <button class="btn-outline" onclick="closeModal()">Cancel</button>
        <button class="btn-primary" onclick="refundSale('${s.id}'); closeModal()">Confirm Refund</button>
      </div>
    </div>
  `);
}

function refundSale(id) {
  const s = erp.sales.find(x => x.id === id);
  if (!s || s.status === 'Refunded') return;
  const branchId = s.branchId || erp.branches[0]?.id;
  (s.items || []).forEach(it => {
    const p = erp.products.find(x => x.sku === it.sku);
    if (p) {
      if (!p.branchStock) p.branchStock = {};
      const prevQty = Number(p.branchStock[branchId] || 0);
      const restoreQty = Number(it.qty || 0);
      const newQty = prevQty + restoreQty;
      p.branchStock[branchId] = newQty;
      p.totalSold = Math.max(0, Number(p.totalSold || 0) - restoreQty);
      p.updatedAt = nowStr();
      erp.stockHistory.unshift({
        id: 'STK-' + (erp.stockHistory.length + 101),
        date: nowStr(),
        sku: p.sku,
        productName: p.name,
        branchId,
        beforeQty: prevQty,
        changeQty: restoreQty,
        afterQty: newQty,
        reason: `Sale Refund (${s.id})`,
        user: currentUser().name
      });
    }
  });
  const paid = Number(s.amountPaid || 0);
  if (paid > 0) {
    const br = erp.branches.find(b => b.id === branchId);
    if (br) br.cashBalance = Number(br.cashBalance || 0) - paid;
    erp.cashLedger.unshift({
      id: 'CSH-' + (erp.cashLedger.length + 10),
      date: nowStr(),
      type: 'Sale Refund',
      amount: -paid,
      person: currentUser().name,
      holder: br ? br.name : branchId,
      branchId,
      note: `Refund ${s.id}`
    });
  }
  s.status = 'Refunded';
  s.refundedAt = nowStr();
  logAudit(`Refunded sale ${s.id} (${fmt(s.totalAmount)}) & restored stock`);
  showToast(`Refunded ${s.id} • Stock restored`);
  renderApp(true);
}

function confirmDeleteSale(id) {
  const s = erp.sales.find(x => x.id === id);
  if (!s) return;
  openModalHTML(`
    <div style="display:flex;flex-direction:column;gap:14px;">
      <div class="font-display" style="font-size:17px;font-weight:700;color:var(--accent-red);">Delete Sale Record?</div>
      <div style="font-size:13px;color:var(--text-secondary);line-height:1.5;">
        Are you sure you want to permanently delete sale <strong>${s.id}</strong> (${fmt(s.totalAmount)} • ${s.date})?
        ${s.status !== 'Refunded' ? '<br><span class="text-muted">Tip: Use Refund first if you also want to return items to stock.</span>' : ''}
      </div>
      <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:4px;">
        <button class="btn-outline" onclick="closeModal()">No</button>
        <button class="btn-outline btn-danger-outline" style="background:rgba(248,113,113,0.14);" onclick="deleteSale('${s.id}'); closeModal()">Yes, Delete</button>
      </div>
    </div>
  `);
}

function deleteSale(id) {
  const idx = erp.sales.findIndex(x => x.id === id);
  if (idx === -1) return;
  const s = erp.sales[idx];
  const paid = Number(s.amountPaid || 0);
  if (paid > 0 && s.status !== 'Refunded') {
    const br = erp.branches.find(b => b.id === s.branchId);
    if (br) br.cashBalance = Number(br.cashBalance || 0) - paid;
    erp.cashLedger.unshift({
      id: 'CSH-' + (erp.cashLedger.length + 10),
      date: nowStr(),
      type: 'Sale Deleted',
      amount: -paid,
      person: currentUser().name,
      holder: br ? br.name : s.branchId,
      branchId: s.branchId,
      note: `Deleted ${s.id}`
    });
  }
  erp.sales.splice(idx, 1);
  logAudit(`Deleted sale record ${s.id} (${fmt(s.totalAmount)})`);
  showToast(`Deleted sale ${s.id}`);
  saveERP({ forceReplace: true });
  renderApp(false);
}

function confirmDeleteExpense(id) {
  const e = erp.expenses.find(x => x.id === id);
  if (!e) return;
  openModalHTML(`
    <div style="display:flex;flex-direction:column;gap:14px;">
      <div class="font-display" style="font-size:17px;font-weight:700;color:var(--accent-red);">Delete Expense Record?</div>
      <div style="font-size:13px;color:var(--text-secondary);line-height:1.5;">
        Are you sure you want to permanently delete <strong>${e.category}</strong> (${fmt(e.amount)} • ${String(e.date).slice(0, 10)})?
      </div>
      <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:4px;">
        <button class="btn-outline" onclick="closeModal()">No</button>
        <button class="btn-outline btn-danger-outline" style="background:rgba(248,113,113,0.14);" onclick="deleteExpense('${e.id}'); closeModal()">Yes, Delete</button>
      </div>
    </div>
  `);
}

function deleteExpense(id) {
  const idx = erp.expenses.findIndex(x => x.id === id);
  if (idx === -1) return;
  const e = erp.expenses[idx];
  if (e.photoPath && window.deleteExpensePhoto) {
    window.deleteExpensePhoto(e.photoPath);
  }
  const amt = Number(e.amount || 0);
  if (amt > 0) {
    const br = erp.branches.find(b => b.id === e.branchId);
    if (br) br.cashBalance = Number(br.cashBalance || 0) + amt;
    erp.cashLedger.unshift({
      id: 'CSH-' + (erp.cashLedger.length + 10),
      date: nowStr(),
      type: 'Expense Deleted',
      amount: amt,
      person: currentUser().name,
      holder: br ? br.name : e.branchId,
      branchId: e.branchId,
      note: `Deleted ${e.id}`
    });
  }
  erp.expenses.splice(idx, 1);
  if (uiState.editExpenseId === id) uiState.editExpenseId = '';
  logAudit(`Deleted expense ${e.id} (${fmt(amt)})`);
  showToast(`Deleted expense ${e.category}`);
  saveERP({ forceReplace: true });
  renderApp(false);
}

function confirmClearHistory(mode = 'all') {
  const brId = erp.selectedBranchId;
  const sCount = erp.sales.filter(s => brId === 'ALL' || s.branchId === brId).length;
  const eCount = erp.expenses.filter(e => brId === 'ALL' || e.branchId === brId).length;
  const scopeLabel = brId === 'ALL' ? 'all branches' : (erp.branches.find(b => b.id === brId)?.name || brId);
  openModalHTML(`
    <div style="display:flex;flex-direction:column;gap:14px;">
      <div class="font-display" style="font-size:17px;font-weight:700;color:var(--accent-red);">Clear History (${scopeLabel})?</div>
      <div style="font-size:13px;color:var(--text-secondary);line-height:1.5;">
        Choose which records to permanently remove for <strong>${scopeLabel}</strong>. This action cannot be undone.
      </div>
      <div style="display:flex;flex-direction:column;gap:8px;">
        ${mode !== 'expenses' && sCount > 0 ? `<button class="btn-outline btn-danger-outline w-full" onclick="clearHistory('sales'); closeModal()">Clear Sales History (${sCount})</button>` : ''}
        ${eCount > 0 ? `<button class="btn-outline btn-danger-outline w-full" onclick="clearHistory('expenses'); closeModal()">Clear Expense History (${eCount})</button>` : ''}
        ${mode === 'all' && sCount > 0 && eCount > 0 ? `<button class="btn-outline btn-danger-outline w-full" style="background:rgba(248,113,113,0.14);font-weight:700;" onclick="clearHistory('all'); closeModal()">Clear All Sales &amp; Expenses (${sCount + eCount})</button>` : ''}
      </div>
      <div style="display:flex;justify-content:flex-end;">
        <button class="btn-outline" onclick="closeModal()">Cancel</button>
      </div>
    </div>
  `);
}

function clearHistory(mode = 'all') {
  const brId = erp.selectedBranchId;
  let clearedSales = 0;
  let clearedExp = 0;
  if (mode === 'all' || mode === 'sales') {
    const before = erp.sales.length;
    erp.sales = erp.sales.filter(s => !(brId === 'ALL' || s.branchId === brId));
    clearedSales = before - erp.sales.length;
  }
  if (mode === 'all' || mode === 'expenses') {
    const before = erp.expenses.length;
    erp.expenses = erp.expenses.filter(e => !(brId === 'ALL' || e.branchId === brId));
    clearedExp = before - erp.expenses.length;
  }
  logAudit(`Cleared history (${mode}): ${clearedSales} sales, ${clearedExp} expenses`);
  showToast(`Cleared ${clearedSales} sales, ${clearedExp} expenses`);
  saveERP({ forceReplace: true });
  renderApp(false);
}

function submitQuickSale() {
  const branchId = erp.selectedBranchId !== 'ALL' ? erp.selectedBranchId : erp.branches[0].id;
  const p = erp.products.find(x => x.sku === uiState.saleSelectedSku) || erp.products[0];
  const qty = Math.max(1, parseInt(document.getElementById('saleQtyInput').value, 10) || 1);
  const totalAmount = Math.max(0, parseFloat(document.getElementById('saleTotalInput').value) || 0);
  const date = document.getElementById('saleDate').value || todayDate();

  const custEl = document.getElementById('saleCustSel');
  const statusEl = document.getElementById('saleStatusSel');
  const chanEl = document.getElementById('saleChanSel');
  const methodEl = document.getElementById('saleMethodSel');

  const cust = custEl ? (erp.customers.find(c => c.id === custEl.value) || erp.customers[3]) : (erp.customers.find(c => c.name === 'Walk-in Customer') || erp.customers[0]);
  const status = statusEl ? statusEl.value : 'Paid';
  const channel = chanEl ? chanEl.value : 'Offline';
  const method = methodEl ? methodEl.value : 'Cash';

  const avail = getProductStock(p, branchId);
  if (!roleMeta().canOverrideStock && avail < qty) {
    showToast(`Not enough stock for ${p.name} (${avail} left)`);
    return;
  }

  const prevStock = Number(p.branchStock[branchId] || 0);
  const nextStock = Math.max(0, prevStock - qty);
  p.branchStock[branchId] = nextStock;
  p.totalSold = Number(p.totalSold || 0) + qty;
  p.updatedAt = nowStr();

  const unitPrice = qty > 0 ? totalAmount / qty : p.sellingPrice;
  const amountPaid = status === 'Paid' ? totalAmount : 0;
  const invId = 'INV-' + String(2013 + erp.sales.length);

  erp.stockHistory.unshift({
    id: 'STK-' + (erp.stockHistory.length + 101),
    date: nowStr(),
    sku: p.sku,
    branchId,
    beforeQty: prevStock,
    changeQty: -qty,
    afterQty: nextStock,
    reason: `${channel} Sale ${invId}`,
    user: currentUser().name
  });

  erp.sales.unshift({
    id: invId, date, time: new Date().toTimeString().slice(0, 5),
    branchId, channel, customerId: cust.id, customerName: cust.name,
    salesperson: currentUser().name, method, totalAmount, amountPaid, discount: 0, tax: 0, status,
    items: [{ sku: p.sku, name: p.name, brand: p.brand, qty, unitPrice, unitCost: p.purchasePrice }]
  });

  if (amountPaid > 0) {
    const br = erp.branches.find(b => b.id === branchId);
    if (br) br.cashBalance = Number(br.cashBalance || 0) + amountPaid;
    erp.cashLedger.unshift({ id: 'CSH-' + (erp.cashLedger.length + 10), date: nowStr(), type: 'Sale Inflow', amount: amountPaid, person: currentUser().name, holder: br ? br.name : branchId, branchId, note: `${invId} (${method})` });
  }
  logAudit(`Recorded ${channel} sale ${invId} (${fmt(totalAmount)})`);
  uiState.saleQty = 1;
  uiState.saleCustomTotal = '';
  showToast(`Sold! ${invId} (${fmt(totalAmount)})`);
  renderApp(true);
}

// --- EXPENSES SECTION (Located under Add Tab next to Add / Edit, with Receipt Photo Upload & CRUD) ---
function renderExpensesSection() {
  const brId = erp.selectedBranchId;
  const defaultBr = brId !== 'ALL' ? brId : erp.branches[0].id;
  const editExp = uiState.editExpenseId ? erp.expenses.find(e => e.id === uiState.editExpenseId) : null;

  const curPhoto = pendingExpRemoved ? '' : (pendingExpPreview || (editExp && editExp.photoUrl) || '');
  const expDateVal = editExp ? String(editExp.date || todayDate()).slice(0, 10) : todayDate();

  const branchExp = erp.expenses.filter(e => brId === 'ALL' || e.branchId === brId);
  const q = (uiState.expSearch || '').toLowerCase();
  const filteredExp = branchExp.filter(e => !q || `${e.description} ${e.category} ${e.id}`.toLowerCase().includes(q));
  const totalExp = branchExp.reduce((sum, e) => sum + Number(e.amount || 0), 0);

  return `
    <div class="card" style="display:flex;flex-direction:column;gap:12px;">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <div>
          <div class="font-display" style="font-size:15px;font-weight:700;">${editExp ? `Edit Expense (${editExp.id})` : 'Expense details'}</div>
          <div class="text-muted" style="font-size:11px;">Tap the date to back-date • Receipt photo optional</div>
        </div>
        <input id="expDate" class="input" type="date" value="${expDateVal}" style="width:auto;min-height:34px;padding:4px 10px;font-size:12px;border-radius:999px;" aria-label="Expense Date" />
      </div>

      <!-- Receipt / Photo Upload (Matches Add Stock Camera + Gallery pattern) -->
      <div style="display:flex;align-items:center;gap:14px;">
        <div id="expPhotoBox" style="width:68px;height:68px;border-radius:14px;border:1px dashed var(--border);background:var(--bg-elevated);display:flex;align-items:center;justify-content:center;overflow:hidden;flex-shrink:0;">
          ${curPhoto
            ? `<img id="expPhotoPrev" src="${curPhoto}" alt="Receipt" style="width:100%;height:100%;object-fit:cover;" />`
            : `<span style="opacity:0.55;display:inline-flex;">${ico('box', 20)}</span>`
          }
        </div>
        <div style="display:flex;flex-direction:column;gap:7px;">
          <label style="display:inline-flex;align-items:center;gap:8px;font-weight:600;color:var(--gold);cursor:pointer;font-size:13px;">
            ${ico('camera', 15)}<span>Camera</span>
            <input type="file" accept="image/*" capture="environment" onchange="handleExpenseImgUpload(this)" style="display:none;" />
          </label>
          <label style="display:inline-flex;align-items:center;gap:8px;font-weight:600;color:var(--gold);cursor:pointer;font-size:13px;">
            ${ico('gallery', 15)}<span>Gallery</span>
            <input type="file" accept="image/*" onchange="handleExpenseImgUpload(this)" style="display:none;" />
          </label>
          ${curPhoto ? `<button type="button" class="btn-ghost" style="padding:0;min-height:20px;font-size:11px;color:var(--red);text-align:left;" onclick="clearExpensePhoto()">Remove photo</button>` : ''}
        </div>
      </div>

      <div>
        <label class="field-label" for="expDesc">Description (what was this for?)</label>
        <input id="expDesc" class="input" placeholder="e.g. Dubai Mall Kiosk Fee" value="${editExp ? editExp.description : ''}" />
      </div>

      <div>
        <label class="field-label" for="expAmt">Amount (${erp.settings.currency})</label>
        <input id="expAmt" class="input tabular" type="number" step="0.1" placeholder="0.0" value="${editExp ? editExp.amount : ''}" />
      </div>

      <div class="grid-2">
        <div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
            <label class="field-label" for="expCat" style="margin:0;">${t('category')}</label>
            <div style="display:flex;gap:4px;align-items:center;">
              <button type="button" class="btn-ghost" style="padding:1px 5px;font-size:11px;color:var(--gold);" onclick="openAddCategoryModal('expense', 'expCat')">${t('addCat')}</button>
              <button type="button" class="btn-ghost text-red" style="padding:1px 5px;font-size:11px;" onclick="openManageCategoriesModal('expense', 'expCat')" title="${t('delCat')}">${ico('trash', 12)}</button>
            </div>
          </div>
          <select id="expCat" class="select" onchange="onCategorySelectChange(this, 'expense', v => { uiState.expSelectedCat = v; })">
            ${getExpenseCategories().map(c => `<option value="${c}" ${(editExp ? editExp.category : uiState.expSelectedCat)===c?'selected':''}>${c}</option>`).join('')}
            <option value="__ADD_NEW__">${t('addCat')}</option>
          </select>
        </div>
        <div>
          <label class="field-label" for="expBranch">Branch</label>
          <select id="expBranch" class="select">${erp.branches.map(b => `<option value="${b.id}" ${(editExp ? editExp.branchId : defaultBr)===b.id?'selected':''}>${b.name}</option>`).join('')}</select>
        </div>
      </div>

      <div style="display:flex;gap:8px;">
        <button id="expSubmitBtn" class="btn-primary w-full" style="background:var(--red);color:#fff;" onclick="submitExpenseForm()">${editExp ? 'UPDATE EXPENSE' : 'SAVE EXPENSE'}</button>
        ${editExp ? `<button class="btn-outline" onclick="cancelEditExpense()">Cancel</button>` : ''}
      </div>
    </div>

    <!-- Expenses History List -->
    <div style="display:flex;justify-content:space-between;align-items:center;margin-top:4px;gap:8px;flex-wrap:wrap;">
      <span class="font-display nowrap" style="font-weight:700;font-size:14px;">Expenses • ${branchExp.length} entries</span>
      <div style="display:flex;align-items:center;gap:8px;">
        <span class="font-display tabular text-red nowrap" style="font-weight:700;font-size:13px;">Total ${fmt(totalExp)}</span>
        ${branchExp.length > 0 ? `<button class="btn-outline btn-danger-outline" style="padding:3px 9px;min-height:26px;font-size:11px;" onclick="confirmClearHistory('expenses')">Clear</button>` : ''}
      </div>
    </div>

    <div>
      <label class="field-label" for="expSearchInput">Search Expenses</label>
      <input id="expSearchInput" class="input" placeholder="Search description, category, ID..." value="${uiState.expSearch || ''}" oninput="uiState.expSearch=this.value; renderApp(false)" />
    </div>

    <div style="display:flex;flex-direction:column;gap:8px;">
      ${filteredExp.length === 0 ? `<div class="card text-muted" style="text-align:center;">No expenses recorded yet.</div>` : filteredExp.map(e => `
        <div class="bx-item-card border-l-red">
          <div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1;">
            ${e.photoUrl
              ? `<img src="${e.photoUrl}" alt="Receipt" class="thumb-sm" style="cursor:pointer;" onclick="openExpensePhotoModal('${e.id}')" />`
              : `<div class="thumb-sm" style="display:flex;align-items:center;justify-content:center;background:var(--bg-elevated);color:var(--text-muted);">${ico('box', 16)}</div>`
            }
            <div style="min-width:0;flex:1;">
              <div style="font-weight:600;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${e.description}</div>
              <div class="text-muted">${e.category} • <span class="nowrap">${e.date}</span></div>
            </div>
          </div>
          <div style="text-align:right;flex-shrink:0;display:flex;flex-direction:column;align-items:flex-end;gap:4px;">
            <div class="font-display text-red tabular nowrap" style="font-weight:700;font-size:14px;">- ${fmt(e.amount)}</div>
            <div style="display:flex;gap:4px;">
              <button class="btn-outline" style="min-height:26px;padding:2px 8px;font-size:11px;" onclick="editExpenseItem('${e.id}')">Edit</button>
              <button class="btn-outline btn-danger-outline" style="min-height:26px;padding:2px 8px;font-size:11px;" onclick="confirmDeleteExpense('${e.id}')">${t('del')}</button>
            </div>
          </div>
        </div>
      `).join('')}
    </div>
  `;
}

function handleExpenseImgUpload(input) {
  const file = input.files && input.files[0];
  if (!file) return;
  if (!file.type.startsWith('image/')) { showToast('Please select a valid image file'); return; }
  if (file.size > 10 * 1024 * 1024) { showToast('Image too large (max 10MB)'); return; }

  const r = new FileReader();
  r.onload = e => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 1024;
      let w = img.width, h = img.height;
      if (w > maxDim || h > maxDim) {
        if (w >= h) { h = Math.round(h * maxDim / w); w = maxDim; }
        else { w = Math.round(w * maxDim / h); h = maxDim; }
      }
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      pendingExpPreview = c.toDataURL('image/jpeg', 0.78);
      pendingExpRemoved = false;
      c.toBlob((blob) => {
        pendingExpBlob = blob;
      }, 'image/jpeg', 0.78);
      renderApp(false);
    };
    img.src = e.target.result;
  };
  r.readAsDataURL(file);
}

function clearExpensePhoto() {
  pendingExpBlob = null;
  pendingExpPreview = '';
  pendingExpRemoved = true;
  renderApp(false);
}

function editExpenseItem(id) {
  uiState.editExpenseId = id;
  pendingExpBlob = null;
  pendingExpPreview = '';
  pendingExpRemoved = false;
  renderApp(false);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function cancelEditExpense() {
  uiState.editExpenseId = '';
  pendingExpBlob = null;
  pendingExpPreview = '';
  pendingExpRemoved = false;
  renderApp(false);
}

function openExpensePhotoModal(id) {
  const e = erp.expenses.find(x => x.id === id);
  if (!e || !e.photoUrl) return;
  openModalHTML(`
    <div style="display:flex;justify-content:space-between;align-items:center;">
      <strong class="font-display">${e.id} • Receipt Photo</strong>
      <button class="btn-outline" onclick="closeModal()">✕</button>
    </div>
    <img src="${e.photoUrl}" alt="Expense Receipt" style="width:100%;max-height:70vh;object-fit:contain;border-radius:12px;" />
    <div class="text-muted">${e.description} • <strong class="text-red">${fmt(e.amount)}</strong></div>
  `);
}

async function submitExpenseForm() {
  const branchId = document.getElementById('expBranch').value;
  const category = document.getElementById('expCat').value;
  const description = document.getElementById('expDesc').value.trim() || category;
  const amount = parseFloat(document.getElementById('expAmt').value) || 0;
  const expDate = (document.getElementById('expDate')?.value || todayDate()) + ' ' + new Date().toTimeString().slice(0, 5);
  if (amount <= 0) { showToast('Enter a valid amount'); return; }

  const btn = document.getElementById('expSubmitBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }

  const isEdit = Boolean(uiState.editExpenseId);
  const existing = isEdit ? erp.expenses.find(x => x.id === uiState.editExpenseId) : null;
  const id = existing ? existing.id : ('EXP-' + String(101 + erp.expenses.length));

  let photoUrl = existing ? (existing.photoUrl || '') : '';
  let photoPath = existing ? (existing.photoPath || '') : '';

  if (pendingExpRemoved) {
    if (photoPath && window.deleteExpensePhoto) await window.deleteExpensePhoto(photoPath);
    photoUrl = '';
    photoPath = '';
  }

  if (pendingExpBlob) {
    const uidOrKey = window._activeAccountKey || (currentUser() ? currentUser().id : '');
    if (uidOrKey && window.uploadExpensePhoto) {
      try {
        const res = await window.uploadExpensePhoto(uidOrKey, id, pendingExpBlob);
        if (res) {
          photoUrl = res.photoUrl;
          photoPath = res.photoPath;
        }
      } catch (err) {
        photoUrl = pendingExpPreview || '';
      }
    } else {
      photoUrl = pendingExpPreview || '';
    }
  }

  if (existing) {
    const oldBr = erp.branches.find(b => b.id === existing.branchId);
    if (oldBr) oldBr.cashBalance = Number(oldBr.cashBalance || 0) + Number(existing.amount || 0);
    existing.date = expDate;
    existing.branchId = branchId;
    existing.category = category;
    existing.description = description;
    existing.amount = amount;
    existing.photoUrl = photoUrl;
    existing.photoPath = photoPath;
    const newBr = erp.branches.find(b => b.id === branchId);
    if (newBr) newBr.cashBalance = Number(newBr.cashBalance || 0) - amount;
    logAudit(`Updated expense ${id}: ${fmt(amount)}`);
    showToast(`Expense ${id} updated`);
  } else {
    erp.expenses.unshift({
      id, date: expDate, branchId, category, description, amount,
      method: 'Cash', recordedBy: currentUser().name,
      photoUrl, photoPath
    });
    const br = erp.branches.find(b => b.id === branchId);
    if (br) br.cashBalance = Number(br.cashBalance || 0) - amount;
    erp.cashLedger.unshift({ id: 'CSH-' + (erp.cashLedger.length + 10), date: nowStr(), type: 'Expense', amount: -amount, person: currentUser().name, holder: br ? br.name : branchId, branchId, note: description });
    logAudit(`Logged expense ${id}: ${fmt(amount)}`);
    showToast(`Expense (${fmt(amount)}) saved`);
  }

  uiState.editExpenseId = '';
  pendingExpBlob = null;
  pendingExpPreview = '';
  pendingExpRemoved = false;
  renderApp(true);
}

// 4. STOCK (Hero Stock Cost + Filter Pills + BusinessX Item Cards)
function renderStock() {
  const brId = erp.selectedBranchId;
  const canProfit = roleMeta().canSeeProfit;
  let totalCost = 0, totalUnits = 0, inCount = 0, lowCount = 0, outCount = 0;

  erp.products.forEach(p => {
    const qty = getProductStock(p, brId);
    totalCost += qty * p.purchasePrice;
    totalUnits += qty;
    if (qty <= 0) outCount++;
    else if (qty <= p.minStock) lowCount++;
    else inCount++;
  });

  const q = uiState.prodSearch.toLowerCase();
  const list = erp.products.filter(p => {
    const qty = getProductStock(p, brId);
    if (uiState.prodCat !== 'ALL' && p.category !== uiState.prodCat) return false;
    if (uiState.prodStatus === 'In Stock' && !(qty > p.minStock)) return false;
    if (uiState.prodStatus === 'Low Stock' && !(qty > 0 && qty <= p.minStock)) return false;
    if (uiState.prodStatus === 'Out of Stock' && qty > 0) return false;
    if (q && !(p.name + p.sku + p.brand + (p.barcode || '') + (p.stockDate || '') + (p.createdAt || '')).toLowerCase().includes(q)) return false;
    return true;
  });

  return `
    <div class="card" style="display:flex;justify-content:space-between;align-items:center;border-color:rgba(230,161,34,0.35);">
      <div>
        <div class="kpi-label">Total Stock Cost</div>
        <div class="kpi-value tabular">${canProfit ? fmt(totalCost) : 'Hidden'}</div>
        <div class="kpi-sub text-gold">${totalUnits} units • ${erp.products.length} items</div>
      </div>
      <div style="display:flex;flex-direction:column;gap:6px;align-items:flex-end;">
        <button class="btn-primary" style="padding:8px 14px;" onclick="openProductModal(null)">+ Add Item</button>
        <div style="display:flex;gap:6px;">
          <button class="btn-outline" style="min-height:28px;padding:3px 9px;font-size:11px;" onclick="exportBusinessPackage('stock')">Export Stock</button>
          <button class="btn-outline" style="min-height:28px;padding:3px 9px;font-size:11px;" onclick="openImportFilePicker('stock')">Import Stock</button>
        </div>
      </div>
    </div>

    <div class="grid-2">
      <div>
        <label class="field-label" for="stockSearch">Search Stock</label>
        <input id="stockSearch" class="input" placeholder="Search name, SKU, barcode, or date (YYYY-MM-DD)..." value="${uiState.prodSearch}" oninput="uiState.prodSearch=this.value; renderApp(false)" />
      </div>
      <div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
          <label class="field-label" for="stockCat" style="margin:0;">${t('category')}</label>
          <div style="display:flex;gap:4px;align-items:center;">
            <button type="button" class="btn-ghost" style="padding:1px 5px;font-size:11px;color:var(--gold);" onclick="openAddCategoryModal('product', 'stockCat')">${t('addCat')}</button>
            <button type="button" class="btn-ghost text-red" style="padding:1px 5px;font-size:11px;" onclick="openManageCategoriesModal('product', 'stockCat')" title="${t('delCat')}">${ico('trash', 12)}</button>
          </div>
        </div>
        <select id="stockCat" class="select" onchange="onCategorySelectChange(this, 'product', v => { uiState.prodCat=v; renderApp(false); })">
          <option value="ALL">${t('allCats')}</option>
          ${getProductCategories().map(c => `<option value="${c}" ${uiState.prodCat===c?'selected':''}>${c}</option>`).join('')}
          <option value="__ADD_NEW__">${t('addCat')}</option>
        </select>
      </div>
    </div>

    <div class="chip-row">
      <button class="chip ${uiState.prodStatus==='ALL'?'active':''}" onclick="uiState.prodStatus='ALL'; renderApp(false)">All (${erp.products.length})</button>
      <button class="chip ${uiState.prodStatus==='In Stock'?'active':''}" onclick="uiState.prodStatus='In Stock'; renderApp(false)">In stock (${inCount})</button>
      <button class="chip ${uiState.prodStatus==='Low Stock'?'active':''}" onclick="uiState.prodStatus='Low Stock'; renderApp(false)">Low (${lowCount})</button>
      <button class="chip ${uiState.prodStatus==='Out of Stock'?'active':''}" onclick="uiState.prodStatus='Out of Stock'; renderApp(false)">Out of stock (${outCount})</button>
    </div>

    <div style="display:flex;flex-direction:column;gap:8px;">
      ${list.length === 0 ? `
        <div class="card text-muted" style="text-align:center;padding:24px 12px;">
          ${erp.products.length === 0 ? 'No products added yet. Add your first product to get started.' : 'No matching products found.'}
        </div>
      ` : list.map(p => {
        const qty = getProductStock(p, brId);
        const cls = qty <= 0 ? 'border-l-red' : (qty <= p.minStock ? 'border-l-amber' : 'border-l-green');
        const qtyCol = qty <= 0 ? 'text-red' : (qty <= p.minStock ? 'text-amber' : 'text-green');
        const itemDate = p.stockDate || (p.updatedAt || p.createdAt || '').slice(0, 10) || '—';
        return `
          <div class="bx-item-card stock-item-card ${cls}">
            <img src="${sanitizeImgSrc(p.image)}" alt="${p.name}" class="thumb-sm" loading="lazy" onerror="this.onerror=null;this.src=window.FALLBACK_IMG;" />
            <div style="min-width:0;flex:1;display:flex;flex-direction:column;gap:4px;">
              <div class="stock-row-head">
                <strong class="stock-row-title wrap-text">${p.name}</strong>
                <span class="stock-row-date tabular">${itemDate}</span>
                <span class="stock-row-qty font-display tabular ${qtyCol}">${qty}</span>
              </div>
              <div class="text-muted" style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                <span class="nowrap">${p.sku}</span>
                <span>•</span>
                <span class="nowrap">${p.category || 'Product'}</span>
                ${getStockBadge(qty, p.minStock)}
              </div>
              <div class="text-muted tabular">${canProfit ? `<span class="nowrap">Cost ${fmt(p.purchasePrice)}</span> · ` : ''}<span class="nowrap">Sell <strong style="color:var(--text-primary)">${fmt(p.sellingPrice)}</strong></span></div>
              <div class="stock-action-row">
                <button class="btn-outline" onclick="openProductModal('${p.sku}')">${t('edit')}</button>
                <button class="btn-outline" onclick="openProductDetail('${p.sku}')">Details</button>
                <button class="btn-outline" style="${p.publishedToShop !== false ? 'border-color:var(--green);color:var(--green);' : ''}" onclick="togglePublishProduct('${p.sku}')">${p.publishedToShop !== false ? 'Live ✓' : 'Publish'}</button>
                <button class="btn-outline" onclick="openProductDetail('${p.sku}')">${t('print')}</button>
                <button class="btn-outline btn-danger-outline stock-delete-btn" onclick="confirmDeleteProduct('${p.sku}')">${t('del')}</button>
              </div>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

function togglePublishProduct(sku) {
  const p = erp.products.find(x => x.sku === sku);
  if (!p) return;
  const isNowLive = p.publishedToShop === false;
  p.publishedToShop = isNowLive;
  p.updatedAt = new Date().toISOString();
  logAudit(`${isNowLive ? 'Published' : 'Unpublished'} ${p.name} (${p.sku}) ${isNowLive ? 'to' : 'from'} Public Shop`);
  if (!isNowLive && window.deletePublicProductInCloud && erp.currentUser?.accountKey) {
    window.deletePublicProductInCloud(erp.currentUser.accountKey, p.sku);
  }
  saveERP();
  renderApp(false);
  showToast(isNowLive ? `${p.name} is Live in Public Shop` : `${p.name} hidden from Public Shop`);
}
window.togglePublishProduct = togglePublishProduct;

function confirmDeleteProduct(sku) {
  const p = erp.products.find(x => x.sku === sku);
  if (!p) return;
  openModalHTML(`
    <div style="display:flex;justify-content:space-between;align-items:center;">
      <strong class="font-display">Confirm Permanent Delete</strong>
      <button class="btn-outline" onclick="closeModal()">✕</button>
    </div>
    <div style="display:flex;align-items:center;gap:10px;">
      <img src="${sanitizeImgSrc(p.image)}" class="thumb-sm" onerror="this.onerror=null;this.src=window.FALLBACK_IMG;" />
      <div class="text-muted">Are you sure you want to permanently delete <strong>${p.name}</strong> (${p.sku})? This action cannot be undone.</div>
    </div>
    <div class="grid-2">
      <button class="btn-outline" onclick="closeModal()">No</button>
      <button class="btn-primary" style="background:var(--red);color:#fff;" onclick="deleteProduct('${p.sku}')">Yes, Delete</button>
    </div>
  `);
}

function deleteProduct(sku) {
  const idx = erp.products.findIndex(x => x.sku === sku);
  if (idx === -1) { closeModal(); return; }
  const removed = erp.products[idx];
  erp.products.splice(idx, 1);
  if (uiState.saleSelectedSku === sku) uiState.saleSelectedSku = erp.products[0]?.sku || '';
  if (uiState.editProductSku === sku) uiState.editProductSku = erp.products[0]?.sku || '';
  if (window.deletePublicProductInCloud && erp.currentUser?.accountKey) {
    window.deletePublicProductInCloud(erp.currentUser.accountKey, sku);
  }
  logAudit(`Deleted product ${sku}: ${removed.name}`);
  closeModal();
  showToast(`Deleted ${sku}`);
  saveERP({ forceReplace: true });
  renderApp(false);
}

// ==========================================
// PROFILE, EXPORT & PRODUCT MODALS
// ==========================================
function isCurrentAccountOwner() {
  const u = currentUser();
  if (window._activeAccountKey === 'main') return true;
  return Boolean(u && u.email && window.isMainOwnerEmail && window.isMainOwnerEmail(u.email));
}

function renderRegisteredUsersRows(list) {
  if (!list || !list.length) {
    return '<div class="text-muted" style="padding:8px 0;">No sign-ups or sign-ins recorded yet.</div>';
  }
  return list.map(item => {
    const isOwnerEntry = item.isOwner || (item.email && window.isMainOwnerEmail && window.isMainOwnerEmail(item.email));
    const contact = isOwnerEntry ? 'Main Owner Account' : (item.email || item.phone || '—');
    const lastTime = item.lastSignInAt ? item.lastSignInAt.slice(0, 16).replace('T', ' ') : '—';
    const signUpTime = item.signUpAt ? item.signUpAt.slice(0, 10) : '—';
    return `
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;padding:7px 0;border-bottom:1px solid var(--border);font-size:12px;">
        <div style="min-width:0;flex:1;">
          <div class="wrap-text" style="font-weight:600;">${item.name || 'User'} <span class="badge badge-gray" style="font-size:10px;padding:1px 6px;">${item.provider || 'Email'}</span></div>
          <div class="text-muted wrap-text" style="font-size:11px;">${contact}</div>
        </div>
        <div style="text-align:right;flex-shrink:0;">
          <div class="tabular" style="font-size:11px;font-weight:600;">${item.lastAction || 'Sign In'} (${item.signInCount || 1}x)</div>
          <div class="text-muted tabular" style="font-size:10px;">Joined ${signUpTime} • Last ${lastTime}</div>
        </div>
      </div>
    `;
  }).join('');
}

function openProfileModal() {
  const u = currentUser() || { name: 'Store Owner', email: '', phone: '' };
  const safeEmail = window.safeDisplayEmail ? window.safeDisplayEmail(u.email) : (u.email || '');
  const displayEmail = safeEmail || (isCurrentAccountOwner() ? 'Owner Account (Protected)' : (u.phone || 'Not set'));
  const isOwner = isCurrentAccountOwner();
  let localUsers = [];
  if (isOwner) {
    try {
      const reg = JSON.parse(localStorage.getItem('24buyseven_user_registry') || '{}');
      localUsers = Object.values(reg).sort((a, b) => String(b.lastSignInAt || '').localeCompare(String(a.lastSignInAt || '')));
    } catch (e) {}
  }

  const shopKey = window._activeAccountKey || 'main';
  const defaultSlug = (erp.settings.shopSlug || erp.settings.businessName || shopKey).toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'shop';
  const shareUrl = `${location.origin}/user/${encodeURIComponent(defaultSlug)}`;

  openModalHTML(`
    <div style="display:flex;justify-content:space-between;align-items:center;">
      <strong class="font-display" style="font-size:16px;">Profile &amp; Account</strong>
      <button class="btn-outline" onclick="closeModal()">✕</button>
    </div>
    <div style="display:flex;align-items:center;gap:12px;">
      <img id="profAvatarPrev" src="${sanitizeImgSrc(erp.settings.logo)}" class="bx-avatar" style="width:52px;height:52px;" onerror="this.onerror=null;this.src=window.FALLBACK_IMG;" />
      <div style="min-width:0;flex:1;">
        <div class="font-display wrap-text" style="font-weight:700;font-size:16px;">${erp.settings.businessName}</div>
        <div class="text-muted wrap-text">${u.name}${safeEmail ? ' • ' + safeEmail : ''}</div>
        <div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap;">
          <label class="btn-outline" style="min-height:26px;padding:2px 8px;font-size:11px;cursor:pointer;display:inline-flex;align-items:center;gap:4px;">${ico('camera', 12)} Camera<input type="file" accept="image/*" capture="environment" onchange="handleProfileAvatarUpload(this)" style="display:none;" /></label>
          <label class="btn-outline" style="min-height:26px;padding:2px 8px;font-size:11px;cursor:pointer;display:inline-flex;align-items:center;gap:4px;">${ico('gallery', 12)} Avatar<input type="file" accept="image/*" onchange="handleProfileAvatarUpload(this)" style="display:none;" /></label>
        </div>
      </div>
    </div>
    <div class="grid-2">
      <div><label class="field-label">User Name</label><input id="profUserName" class="input" value="${u.name || ''}" /></div>
      <div><label class="field-label">Store Name</label><input id="profBizName" class="input" value="${erp.settings.businessName || ''}" /></div>
    </div>
    <div>
      <label class="field-label">Sign-up Email</label>
      <input class="input" value="${displayEmail}" readonly />
    </div>
    <div style="border-top:1px solid var(--border);padding-top:10px;display:flex;flex-direction:column;gap:6px;">
      <label class="field-label" for="profShopSlug">Shareable Shop Link (Editable Username)</label>
      <div style="display:flex;gap:6px;align-items:center;">
        <span class="text-muted" style="font-size:11px;white-space:nowrap;">/user/</span>
        <input id="profShopSlug" class="input" value="${defaultSlug}" placeholder="username" oninput="previewShopSlug()" />
        <button type="button" class="btn-outline" style="white-space:nowrap;" onclick="saveShopSlug()">Save URL</button>
      </div>
      <div style="display:flex;gap:6px;">
        <input id="profShopLink" class="input" value="${shareUrl}" readonly style="font-size:11px;" />
        <button type="button" class="btn-outline" style="white-space:nowrap;" onclick="copyShopLink()">Copy Link</button>
      </div>
      <div id="profSlugStatus" class="text-muted" style="font-size:11px;"></div>
    </div>
    ${erp.settings.googleSheetUrl ? `
    <div style="border-top:1px solid var(--border);padding-top:10px;display:flex;align-items:center;justify-content:space-between;gap:8px;">
      <div style="min-width:0;">
        <div class="field-label" style="margin:0;">Connected Google Sheet</div>
        <div class="text-muted wrap-text" style="font-size:11px;">${erp.settings.googleSheetName || '24BuySeven Business Workbook'} • ${erp.settings.googleSheetStatus || 'Connected'}</div>
      </div>
      <a href="${erp.settings.googleSheetUrl}" target="_blank" rel="noopener noreferrer" class="btn-outline" style="white-space:nowrap;text-decoration:none;display:inline-flex;align-items:center;gap:4px;">Open Google Sheet</a>
    </div>` : ''}
    <button class="btn-primary w-full" onclick="saveProfileModal()">Save Profile</button>
    <div style="border-top:1px solid var(--border);padding-top:10px;display:flex;flex-direction:column;gap:8px;">
      <strong class="font-display" style="font-size:13px;">Change Sign-up Email</strong>
      <div class="grid-2">
        <div><label class="field-label">New Sign-up Email</label><input id="profNewEmail" class="input" type="email" placeholder="newemail@example.com" autocomplete="email" /></div>
        <div><label class="field-label">Current Password</label>${pwFieldHTML('profEmailPass', 'If password login', 'autocomplete="current-password"')}</div>
      </div>
      <button type="button" class="btn-outline w-full" onclick="changeProfileEmail()">Update Sign-up Email</button>
    </div>
    <div style="border-top:1px solid var(--border);padding-top:10px;display:flex;flex-direction:column;gap:8px;">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong class="font-display" style="font-size:13px;">Secondary / Additional Login Emails</strong>
        <span class="badge ${((erp.settings.secondaryEmails && erp.settings.secondaryEmails.length) || erp.settings.secondaryEmail) ? 'badge-green' : ''}">${((erp.settings.secondaryEmails && erp.settings.secondaryEmails.length) || (erp.settings.secondaryEmail ? 1 : 0))} linked</span>
      </div>
      <div class="text-muted" style="font-size:11px;">Add one or more alternate emails so you can also sign in (Google or Password) to this same business account.</div>
      <div id="profSecondaryList" style="display:flex;flex-direction:column;gap:6px;">
        ${(() => {
          const list = Array.isArray(erp.settings.secondaryEmails) && erp.settings.secondaryEmails.length
            ? erp.settings.secondaryEmails
            : (erp.settings.secondaryEmail ? [{ email: erp.settings.secondaryEmail }] : []);
          if (!list.length) return '<div class="text-muted" style="font-size:11px;">No secondary emails added yet.</div>';
          return list.map(item => `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;border:1px solid var(--border);border-radius:8px;background:var(--bg-elevated);">
              <div style="min-width:0;display:flex;align-items:center;gap:6px;">
                <span class="badge badge-green" style="font-size:10px;">Active</span>
                <span class="wrap-text" style="font-size:12px;">${item.email}</span>
              </div>
              <button type="button" class="btn-outline text-red" style="min-height:28px;padding:2px 10px;font-size:11px;white-space:nowrap;" onclick="removeSecondaryEmail('${item.email}')">Remove</button>
            </div>
          `).join('');
        })()}
      </div>
      <div class="grid-2">
        <div><label class="field-label">Add Secondary Email</label><input id="profSecondaryEmail" class="input" type="email" value="" placeholder="alternate@example.com" autocomplete="email" /></div>
        <div><label class="field-label">Password (Optional)</label>${pwFieldHTML('profSecondaryPass', 'Min 6 chars for password login', 'autocomplete="new-password"')}</div>
      </div>
      <button type="button" class="btn-outline w-full" onclick="saveSecondaryEmail()">+ Add Secondary Email</button>
    </div>
    <div style="border-top:1px solid var(--border);padding-top:10px;display:flex;flex-direction:column;gap:8px;">
      <strong class="font-display" style="font-size:13px;">Change Password</strong>
      <div>
        <label class="field-label">Current Password</label>
        ${pwFieldHTML('profCurrentPass', 'Enter current password', 'required autocomplete="current-password"')}
      </div>
      <div class="grid-2">
        <div><label class="field-label">New Password</label>${pwFieldHTML('profNewPass', 'Min 6 chars', 'required autocomplete="new-password"')}</div>
        <div><label class="field-label">Confirm Password</label>${pwFieldHTML('profConfirmPass', 'Repeat password', 'required autocomplete="new-password"')}</div>
      </div>
      <button class="btn-outline w-full" onclick="changeProfilePassword()">Update Password</button>
    </div>
    ${window.renderProfile2FASection ? window.renderProfile2FASection(u) : ''}
    <div style="border-top:1px solid var(--border);padding-top:10px;display:flex;flex-direction:column;gap:6px;">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong class="font-display" style="font-size:13px;">Active Sessions (Live)</strong>
        <span id="profileActiveCount" class="badge">${Math.max(1, (window._activeSessions || []).length)} online</span>
      </div>
      <div id="profileActiveSessions" style="max-height:140px;overflow-y:auto;padding-right:4px;">
        ${renderActiveSessionsRows(window._activeSessions)}
      </div>
    </div>
    ${isOwner ? `
      <div style="border-top:1px solid var(--border);padding-top:10px;display:flex;flex-direction:column;gap:6px;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong class="font-display" style="font-size:13px;">Registered Users &amp; Activity (Owner Only)</strong>
          <button class="btn-ghost" style="padding:2px 6px;font-size:11px;" onclick="refreshRegisteredUsersUI()">↻ Refresh</button>
        </div>
        <div id="ownerRegUsersList" style="max-height:190px;overflow-y:auto;padding-right:4px;">
          ${renderRegisteredUsersRows(localUsers)}
        </div>
      </div>
    ` : ''}
    <div class="grid-2">
      <button class="btn-outline" style="display:inline-flex;align-items:center;justify-content:center;gap:6px;" onclick="toggleTheme()">${erp.theme==='dark'? `${ico('sun', 14)} Switch to Light` : `${ico('moon', 14)} Switch to Dark`}</button>
      <button class="btn-outline text-red" onclick="closeModal(); logout()">Sign Out</button>
    </div>
  `);

  if (isOwner) refreshRegisteredUsersUI();
}

async function refreshRegisteredUsersUI() {
  const el = document.getElementById('ownerRegUsersList');
  if (!el) return;
  if (window.fetchRegisteredUsers) {
    try {
      const list = await window.fetchRegisteredUsers();
      const target = document.getElementById('ownerRegUsersList');
      if (target) target.innerHTML = renderRegisteredUsersRows(list);
    } catch (e) {}
  }
}

function saveProfileModal() {
  const u = currentUser();
  const uname = (document.getElementById('profUserName')?.value || '').trim();
  const bname = (document.getElementById('profBizName')?.value || '').trim();
  if (u && uname) u.name = uname;
  if (bname) erp.settings.businessName = bname;
  saveERP();
  closeModal();
  showToast('Profile updated');
  renderApp(false);
}

async function changeProfilePassword() {
  const currentPass = document.getElementById('profCurrentPass')?.value || '';
  const newPass = document.getElementById('profNewPass')?.value || '';
  const confirmPass = document.getElementById('profConfirmPass')?.value || '';
  if (!currentPass) { showToast('Enter your current password'); return; }
  if (!newPass || newPass.length < 6) { showToast('New password must be at least 6 characters'); return; }
  if (newPass !== confirmPass) { showToast('New passwords do not match'); return; }

  const u = currentUser();
  if (u && u.passwordHash && u.passwordHash !== currentPass) {
    showToast('Current password is incorrect');
    return;
  }

  if (window.firebaseUpdatePassword) {
    try {
      await window.firebaseUpdatePassword(newPass, currentPass);
    } catch (e) {
      const code = e && e.code ? e.code : '';
      if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
        showToast('Current password is incorrect');
        return;
      }
      if (code === 'auth/requires-recent-login') {
        showToast('Please sign out and sign back in before changing password.');
        return;
      }
    }
  }
  if (u) {
    u.passwordHash = newPass;
    const key = (u.email || u.phone || '').trim().toLowerCase();
    if (key) {
      const accounts = getLocalAccounts();
      if (accounts[key]) {
        accounts[key].passwordHash = newPass;
        saveLocalAccountRecord(key, accounts[key]);
      }
    }
  }
  saveERP();
  closeModal();
  showToast('Password updated successfully');
}

async function changeProfileEmail() {
  const newEmail = (document.getElementById('profNewEmail')?.value || '').trim().toLowerCase();
  const currentPass = document.getElementById('profEmailPass')?.value || '';
  if (!newEmail || !newEmail.includes('@')) {
    showToast('Enter a valid new email address');
    return;
  }
  const u = currentUser();
  if (u && u.email && u.email.toLowerCase() === newEmail) {
    showToast('New email is the same as your current email');
    return;
  }

  let mode = 'local';
  if (window.firebaseUpdateEmail) {
    try {
      const res = await window.firebaseUpdateEmail(newEmail, currentPass);
      mode = (res && res.mode) || 'updated';
    } catch (e) {
      const code = e && e.code ? e.code : '';
      if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
        showToast('Current password is incorrect');
        return;
      }
      if (code === 'auth/email-already-in-use') {
        showToast('This email is already used by another account. Use Secondary Login Email instead.');
        return;
      }
      if (code === 'auth/requires-recent-login') {
        showToast('Please enter your current password or sign out & sign back in first.');
        return;
      }
      showToast((e && e.message) || 'Could not update sign-up email');
      return;
    }
  }

  const businessKey = window._activeAccountKey || 'main';
  if (window.registerTeamMemberInCloud) {
    await window.registerTeamMemberInCloud({
      email: newEmail,
      name: (u && u.name) || 'Store Owner',
      role: (u && u.role) || 'admin',
      branchId: (u && u.branchId) || 'ALL',
      businessKey,
      status: 'Active'
    }, currentPass || (u && u.passwordHash) || '').catch(() => {});
  }

  if (u) {
    if (mode !== 'verification_sent') {
      u.email = newEmail;
      if (window.isMainOwnerEmail && !window.isMainOwnerEmail(newEmail)) {
        erp.settings.adminEmail = newEmail;
      }
    } else {
      erp.settings.pendingPrimaryEmail = newEmail;
    }
    saveLocalAccountRecord(newEmail, {
      id: u.id,
      name: u.name,
      email: newEmail,
      role: u.role || 'admin',
      branchId: u.branchId || 'ALL',
      passwordHash: u.passwordHash || currentPass || '',
      accountKey: businessKey
    });
  }
  logAudit(`Requested sign-up email update to ${newEmail}`);
  saveERP();
  closeModal();
  if (mode === 'verification_sent') {
    showToast(`Verification link sent to ${newEmail}. Click it to complete the email change!`);
  } else {
    showToast(`Sign-up email updated to ${newEmail}`);
  }
  renderApp(false);
}

async function saveSecondaryEmail() {
  const secEmail = (document.getElementById('profSecondaryEmail')?.value || '').trim().toLowerCase();
  const secPass = document.getElementById('profSecondaryPass')?.value || '';
  if (!secEmail || !secEmail.includes('@')) {
    showToast('Enter a valid secondary email address');
    return;
  }
  if (secPass && secPass.length < 6) {
    showToast('Secondary password must be at least 6 characters');
    return;
  }
  const u = currentUser();
  if (u && u.email && u.email.toLowerCase() === secEmail) {
    showToast('Secondary email must be different from your primary email');
    return;
  }

  const businessKey = window._activeAccountKey || 'main';
  if (window.registerTeamMemberInCloud) {
    try {
      await window.registerTeamMemberInCloud({
        email: secEmail,
        name: (u && u.name) ? `${u.name} (Secondary)` : 'Secondary Login',
        role: (u && u.role) || 'admin',
        branchId: (u && u.branchId) || 'ALL',
        businessKey,
        status: 'Active'
      }, secPass);
    } catch (e) {
      showToast('Could not save secondary email: ' + ((e && e.message) || 'Permission error'));
      return;
    }
  }

  if (!Array.isArray(erp.settings.secondaryEmails)) {
    erp.settings.secondaryEmails = erp.settings.secondaryEmail ? [{ email: erp.settings.secondaryEmail, addedAt: nowStr() }] : [];
  }
  if (!erp.settings.secondaryEmails.some(x => String(x.email || '').toLowerCase() === secEmail)) {
    erp.settings.secondaryEmails.push({ email: secEmail, addedAt: nowStr() });
  }
  erp.settings.secondaryEmail = erp.settings.secondaryEmails[0] ? erp.settings.secondaryEmails[0].email : secEmail;
  if (u) u.secondaryEmail = erp.settings.secondaryEmail;

  saveLocalAccountRecord(secEmail, {
    id: (u && u.id) || ('SEC-' + Date.now()),
    name: (u && u.name) || 'Store Owner',
    email: secEmail,
    role: (u && u.role) || 'admin',
    branchId: (u && u.branchId) || 'ALL',
    passwordHash: secPass || (u && u.passwordHash) || '',
    accountKey: businessKey
  });

  logAudit(`Added secondary login email: ${secEmail}`);
  saveERP();
  openProfileModal();
  showToast(`Added ${secEmail} — you can now sign in with it!`);
}

async function removeSecondaryEmail(targetEmail) {
  const secEmail = String(targetEmail || erp.settings.secondaryEmail || '').trim().toLowerCase();
  if (!secEmail) return;
  const businessKey = window._activeAccountKey || 'main';
  if (window.disableTeamMemberInCloud) {
    await window.disableTeamMemberInCloud(secEmail, businessKey).catch(() => {});
  }
  if (Array.isArray(erp.settings.secondaryEmails)) {
    erp.settings.secondaryEmails = erp.settings.secondaryEmails.filter(x => String(x.email || '').toLowerCase() !== secEmail);
  } else {
    erp.settings.secondaryEmails = [];
  }
  erp.settings.secondaryEmail = erp.settings.secondaryEmails[0] ? erp.settings.secondaryEmails[0].email : '';
  const u = currentUser();
  if (u) u.secondaryEmail = erp.settings.secondaryEmail;
  logAudit(`Removed secondary login email (${secEmail})`);
  saveERP();
  openProfileModal();
  showToast(`Removed ${secEmail}`);
}

function openExportModal() {
  openModalHTML(`
    <div style="display:flex;justify-content:space-between;align-items:center;">
      <strong class="font-display" style="font-size:16px;">Export Report</strong>
      <button class="btn-outline" onclick="closeModal()">✕</button>
    </div>
    <button class="btn-primary w-full" onclick="closeModal(); window.print()">Print / Save PDF</button>
    <button class="btn-outline w-full" onclick="exportSalesCSV()">Download CSV / Excel</button>
  `);
}

function exportSalesCSV() {
  const rows = [['Invoice', 'Date', 'Customer', 'Channel', 'Status', 'Total', 'Paid']];
  erp.sales.forEach(s => rows.push([s.id, s.date, s.customerName, s.channel, s.status, s.totalAmount, s.amountPaid]));
  const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = '24buy7.org_Sales.csv';
  a.click();
  closeModal();
  showToast('Downloaded 24buy7.org_Sales.csv');
}

function openProductDetail(sku) {
  const p = erp.products.find(x => x.sku === sku);
  if (!p) return;
  const qty = getProductStock(p);
  const stockCost = qty * p.purchasePrice;
  const potVal = qty * p.sellingPrice;
  const history = erp.stockHistory.filter(h => h.sku === sku);
  const historyRows = history.slice(0, 30).map(h => {
    const br = erp.branches.find(b => b.id === h.branchId);
    const ch = Number(h.changeQty ?? h.change ?? 0);
    const chLabel = ch > 0 ? `+${ch}` : String(ch);
    const chColor = ch > 0 ? 'var(--accent-green)' : (ch < 0 ? 'var(--accent-red)' : 'var(--text-secondary)');
    const bQty = h.beforeQty ?? h.prevQty ?? '—';
    const aQty = h.afterQty ?? h.newQty ?? '—';
    return `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid var(--border);font-size:12px;">
        <div style="min-width:0;flex:1;">
          <div style="font-weight:600;">${h.reason || 'Stock Adjustment'}</div>
          <div class="text-muted" style="font-size:11px;">${h.date || '—'}${br ? ` • ${br.name}` : ''}${h.user ? ` • ${h.user}` : ''}</div>
        </div>
        <div style="text-align:right;flex-shrink:0;" class="tabular">
          <div style="font-weight:700;color:${chColor};">${chLabel}</div>
          <div class="text-muted" style="font-size:11px;">${bQty} → ${aQty}</div>
        </div>
      </div>
    `;
  }).join('');

  openModalHTML(`
    <div style="display:flex;justify-content:space-between;align-items:center;" class="no-print">
      <strong class="font-display">Product Details & Sheet</strong>
      <div style="display:flex;gap:8px;">
        <button class="btn-primary" onclick="window.print()">Print</button>
        <button class="btn-outline" onclick="closeModal()">Close</button>
      </div>
    </div>
    <div style="display:flex;gap:12px;align-items:center;border-bottom:1px solid var(--border);padding-bottom:12px;">
      <img src="${p.image || window.FALLBACK_IMG}" class="thumb-lg" />
      <div>
        <span class="badge badge-gold">${p.sku}</span>
        <h3 class="font-display" style="margin:4px 0 2px;">${p.name}</h3>
        <div class="text-muted">${p.category || 'Product'}</div>
        <div style="margin-top:4px;">${generateBarcodeSVG(p.barcode || p.sku)}</div>
      </div>
    </div>
    <div class="kpi-grid-2">
      <div class="card"><div class="kpi-label">Cost Price</div><div class="kpi-value tabular">${fmt(p.purchasePrice)}</div></div>
      <div class="card"><div class="kpi-label">Selling Price</div><div class="kpi-value tabular">${fmt(p.sellingPrice)}</div></div>
      <div class="card"><div class="kpi-label">Available Stock</div><div class="kpi-value tabular">${qty} Units</div></div>
      <div class="card"><div class="kpi-label">Stock Cost / Pot.</div><div class="kpi-value tabular text-green">${fmt(stockCost)} / ${fmt(potVal)}</div></div>
    </div>
    <div class="card" style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;font-size:12px;">
      <div><div class="text-muted" style="font-size:11px;">Stock Date</div><div class="tabular" style="font-weight:600;">${p.stockDate || '—'}</div></div>
      <div><div class="text-muted" style="font-size:11px;">Last Modified</div><div class="tabular" style="font-weight:600;">${p.updatedAt || '—'}</div></div>
      <div><div class="text-muted" style="font-size:11px;">Created</div><div class="tabular" style="font-weight:600;">${p.createdAt || '—'}</div></div>
    </div>
    <div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
        <strong style="font-size:13px;">Stock Adjustment History</strong>
        <span class="badge">${history.length}</span>
      </div>
      <div class="card" style="max-height:240px;overflow-y:auto;padding:4px 12px;">
        ${history.length ? historyRows : '<div class="text-muted" style="padding:12px 0;font-size:12px;">No stock adjustments recorded yet.</div>'}
      </div>
    </div>
  `);
}

function sanitizeImgSrc(src) {
  const s = String(src || '').trim();
  if (!s || s === 'undefined' || s === 'null') return window.FALLBACK_IMG;
  return s;
}
window.sanitizeImgSrc = sanitizeImgSrc;

document.addEventListener('error', (e) => {
  const t = e && e.target;
  if (t && t.tagName === 'IMG' && window.FALLBACK_IMG && t.getAttribute('src') !== window.FALLBACK_IMG) {
    t.src = window.FALLBACK_IMG;
  }
}, true);

function compressImageFile(file, opts = {}) {
  const maxDim = opts.maxDim || 380;
  const targetBytes = (opts.targetKB || 22) * 1024;
  return new Promise((resolve, reject) => {
    const finishFromImg = (img, revokeUrl) => {
      try {
        const w = img.naturalWidth || img.width || maxDim;
        const h = img.naturalHeight || img.height || maxDim;
        const scale = Math.min(1, maxDim / Math.max(w, h));
        const cw = Math.max(1, Math.round(w * scale));
        const ch = Math.max(1, Math.round(h * scale));
        const c = document.createElement('canvas');
        c.width = cw;
        c.height = ch;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, cw, ch);
        ctx.drawImage(img, 0, 0, cw, ch);

        const qualities = [0.78, 0.66, 0.54, 0.42];
        let out = c.toDataURL('image/jpeg', qualities[0]);
        for (let i = 1; i < qualities.length; i++) {
          const approxBytes = Math.round((out.length - 23) * 0.75);
          if (approxBytes <= targetBytes) break;
          out = c.toDataURL('image/jpeg', qualities[i]);
        }
        if (revokeUrl) URL.revokeObjectURL(revokeUrl);
        resolve(out);
      } catch (err) {
        if (revokeUrl) URL.revokeObjectURL(revokeUrl);
        reject(err);
      }
    };

    if (window.URL && URL.createObjectURL) {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => finishFromImg(img, url);
      img.onerror = () => {
        URL.revokeObjectURL(url);
        const r = new FileReader();
        r.onload = (ev) => {
          const img2 = new Image();
          img2.onload = () => finishFromImg(img2, null);
          img2.onerror = () => reject(new Error('Unsupported image format'));
          img2.src = ev.target.result;
        };
        r.onerror = () => reject(new Error('Failed to read image'));
        r.readAsDataURL(file);
      };
      img.src = url;
    } else {
      const r = new FileReader();
      r.onload = (ev) => {
        const img = new Image();
        img.onload = () => finishFromImg(img, null);
        img.onerror = () => reject(new Error('Unsupported image format'));
        img.src = ev.target.result;
      };
      r.onerror = () => reject(new Error('Failed to read image'));
      r.readAsDataURL(file);
    }
  });
}
window.compressImageFile = compressImageFile;

async function handleImgUpload(input) {
  const file = input.files && input.files[0];
  if (!file) return;
  try {
    const optimized = await compressImageFile(file, { maxDim: 480, targetKB: 40 });
    pendingImg = optimized;
    const prev = document.getElementById('mProdImgPrev');
    if (prev) prev.src = optimized;
    const urlInput = document.getElementById('mProdImgUrl');
    if (urlInput) urlInput.value = '';
    const kb = Math.max(1, Math.round((optimized.length - 23) * 0.75 / 1024));
    showToast(`Image optimized (${kb} KB)`);
  } catch (err) {
    showToast('Could not process image. Try JPG or PNG.');
  } finally {
    input.value = '';
  }
}

function onModalBranchStockChange(sku) {
  const brId = document.getElementById('mProdBranch')?.value;
  const qtyEl = document.getElementById('mProdQty');
  if (!brId || !qtyEl) return;
  const p = sku ? erp.products.find(x => x.sku === sku) : null;
  qtyEl.value = p && p.branchStock ? Number(p.branchStock[brId] || 0) : 0;
}

function openProductModal(sku, preselectCat = '') {
  const p = sku ? erp.products.find(x => x.sku === sku) : null;
  pendingImg = p ? (p.image || '') : '';
  const branches = erp.branches || [];
  const defaultBr = (erp.selectedBranchId && erp.selectedBranchId !== 'ALL') ? erp.selectedBranchId : (branches[0]?.id || 'BR-01');
  const curBrQty = p && p.branchStock ? Number(p.branchStock[defaultBr] || 0) : 0;
  const prodCats = getProductCategories();
  const activeCat = preselectCat || (p && p.category) || prodCats[0];

  openModalHTML(`
    <div style="display:flex;justify-content:space-between;align-items:center;">
      <strong class="font-display">${p ? 'Edit ' + p.sku : 'Add New Product'}</strong>
      <button class="btn-outline" onclick="closeModal()">✕</button>
    </div>
    <div style="display:flex;gap:12px;align-items:center;">
      <img id="mProdImgPrev" src="${sanitizeImgSrc(pendingImg)}" class="thumb-lg" onerror="this.onerror=null;this.src=window.FALLBACK_IMG;" />
      <div style="flex:1;display:flex;flex-direction:column;gap:6px;">
        <div class="grid-2" style="gap:6px;">
          <label class="btn-outline" style="text-align:center;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;">${ico('camera', 14)} Camera<input type="file" accept="image/*" capture="environment" onchange="handleImgUpload(this)" style="display:none;"></label>
          <label class="btn-outline" style="text-align:center;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;">${ico('gallery', 14)} Gallery<input type="file" accept="image/*" onchange="handleImgUpload(this)" style="display:none;"></label>
        </div>
        <input id="mProdImgUrl" class="input" placeholder="Or paste image URL..." value="${pendingImg.startsWith('data:')?'':pendingImg}" oninput="pendingImg=this.value;document.getElementById('mProdImgPrev').src=sanitizeImgSrc(pendingImg)" />
      </div>
    </div>
    <div><label class="field-label">Product Name</label><input id="mProdName" class="input" value="${p?p.name:''}" /></div>
    <div class="grid-2">
      <div><label class="field-label">Barcode</label><input id="mProdBarcode" class="input" value="${p?(p.barcode||''):''}" /></div>
      <div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
          <label class="field-label" for="mProdCat" style="margin:0;">${t('category')}</label>
          <div style="display:flex;gap:4px;align-items:center;">
            <button type="button" class="btn-ghost" style="padding:1px 4px;font-size:10.5px;color:var(--gold);" onclick="openAddCategoryModal('product', 'mProdCat', '${p?p.sku:''}')">+ Add</button>
            <button type="button" class="btn-ghost text-red" style="padding:1px 4px;font-size:10.5px;" onclick="openManageCategoriesModal('product', 'mProdCat', '${p?p.sku:''}')" title="${t('delCat')}">${ico('trash', 12)}</button>
          </div>
        </div>
        <select id="mProdCat" class="select" onchange="if(this.value==='__ADD_NEW__'){openAddCategoryModal('product','mProdCat','${p?p.sku:''}');}">
          ${prodCats.map(c => `<option value="${c}" ${activeCat===c?'selected':''}>${c}</option>`).join('')}
          <option value="__ADD_NEW__">${t('addCat')}</option>
        </select>
      </div>
      <div><label class="field-label">Cost Price (${erp.settings.currency})</label><input id="mProdCost" class="input tabular" type="number" value="${p?p.purchasePrice:''}" /></div>
      <div><label class="field-label">Selling Price (${erp.settings.currency})</label><input id="mProdSell" class="input tabular" type="number" value="${p?p.sellingPrice:''}" /></div>
    </div>
    <div style="border-top:1px solid var(--border);padding-top:10px;display:flex;flex-direction:column;gap:8px;">
      <strong class="font-display" style="font-size:13px;">Stock Quantity &amp; Branch</strong>
      <div class="grid-2">
        <div><label class="field-label">Branch</label><select id="mProdBranch" class="select" onchange="onModalBranchStockChange('${p?p.sku:''}')">${branches.map(b => `<option value="${b.id}" ${b.id===defaultBr?'selected':''}>${b.name}</option>`).join('')}</select></div>
        <div><label class="field-label">Stock Quantity</label><input id="mProdQty" class="input tabular" type="number" inputmode="numeric" min="0" step="1" placeholder="0" value="${curBrQty}" oninput="sanitizeNumericInput(this)" /></div>
      </div>
      <div><label class="field-label">Adjustment Reason</label><select id="mProdReason" class="select"><option>Manual Stock Update</option><option>New Stock Arrival</option><option>Damaged / Lost Stock</option><option>Customer Return</option></select></div>
    </div>
    <div>
      <label class="field-label" for="mProdDate">Stock Date <span class="text-red">*</span></label>
      <input id="mProdDate" class="input" type="date" value="${p ? (p.stockDate || todayDate()) : todayDate()}" required />
    </div>
    <button class="btn-primary w-full" onclick="saveProduct('${p?p.sku:''}')">${p ? 'Update Product' : 'Save Product'}</button>
  `);
}

function saveProduct(existingSku) {
  const name = document.getElementById('mProdName').value.trim();
  const stockDate = (document.getElementById('mProdDate')?.value || '').trim();
  const sellingPrice = parseFloat(document.getElementById('mProdSell').value) || 0;
  if (!name) { showToast('Product name required'); return; }
  if (!stockDate) { showToast('Please select a Stock Date'); return; }
  const brId = document.getElementById('mProdBranch')?.value || (erp.branches[0]?.id || 'BR-01');
  const newQty = Math.max(0, parseInt(document.getElementById('mProdQty')?.value, 10) || 0);
  const reason = document.getElementById('mProdReason')?.value || 'Manual Stock Update';

  const existing = existingSku ? erp.products.find(x => x.sku === existingSku) : null;
  const data = {
    name,
    stockDate,
    brand: existing ? (existing.brand || '247 Studio') : '247 Studio',
    barcode: document.getElementById('mProdBarcode').value.trim(),
    category: document.getElementById('mProdCat').value,
    purchasePrice: parseFloat(document.getElementById('mProdCost').value) || 0,
    sellingPrice,
    wholesalePrice: existing ? (existing.wholesalePrice || sellingPrice) : sellingPrice,
    supplierId: existing ? (existing.supplierId || '') : (erp.suppliers[0]?.id || ''),
    description: existing ? (existing.description || '') : '',
    image: pendingImg || (existing ? existing.image : window.FALLBACK_IMG),
    updatedAt: nowStr()
  };
  if (existing) {
    if (!existing.branchStock) existing.branchStock = {};
    const before = Number(existing.branchStock[brId] || 0);
    Object.assign(existing, data);
    existing.branchStock[brId] = newQty;
    const delta = newQty - before;
    if (delta !== 0) {
      erp.stockHistory.unshift({ id: 'STK-' + (erp.stockHistory.length + 101), date: nowStr(), sku: existingSku, branchId: brId, beforeQty: before, changeQty: delta, afterQty: newQty, reason, user: currentUser()?.name || 'Owner' });
    }
    const updatedSales = window.reconcileZeroPriceSales ? window.reconcileZeroPriceSales(existingSku, true) : 0;
    logAudit(`Updated ${existingSku}${updatedSales ? ` • Reconciled ${updatedSales} zero-price sale(s)` : ''}`);
  } else {
    const sku = getNextSequentialSKU();
    const branchStock = {};
    erp.branches.forEach(b => branchStock[b.id] = 0);
    branchStock[brId] = newQty;
    erp.products.unshift({ sku, ...data, minStock: 5, status: 'Active', branchStock, totalPurchased: newQty, totalSold: 0, createdAt: nowStr() });
    erp.stockHistory.unshift({ id: 'STK-' + (erp.stockHistory.length + 101), date: nowStr(), sku, branchId: brId, beforeQty: 0, changeQty: newQty, afterQty: newQty, reason: reason === 'Manual Stock Update' ? 'Initial Stock' : reason, user: currentUser()?.name || 'Owner' });
    logAudit(`Added ${sku}`);
  }
  pendingImg = '';
  closeModal();
  showToast('Product saved');
  renderApp(true);
}

function openStockAdjustModal(sku) {
  const p = erp.products.find(x => x.sku === sku);
  if (!p) return;
  openModalHTML(`
    <div style="display:flex;justify-content:space-between;align-items:center;"><strong class="font-display">Adjust Stock — ${p.sku}</strong><button class="btn-outline" onclick="closeModal()">✕</button></div>
    <div><label class="field-label">Branch</label><select id="adjBranch" class="select">${erp.branches.map(b => `<option value="${b.id}">${b.name} (Current: ${p.branchStock[b.id] || 0})</option>`).join('')}</select></div>
    <div><label class="field-label">Quantity Change (+/-)</label><input id="adjQty" class="input tabular" type="number" placeholder="e.g. 10 or -2" /></div>
    <div><label class="field-label">Reason</label><select id="adjReason" class="select"><option>Manual Stock Addition</option><option>Damaged / Lost Stock</option><option>Customer Return</option></select></div>
    <button class="btn-primary w-full" onclick="applyStockAdjust('${sku}')">Apply Adjustment</button>
  `);
}

function applyStockAdjust(sku) {
  const p = erp.products.find(x => x.sku === sku);
  const br = document.getElementById('adjBranch').value;
  const delta = parseInt(document.getElementById('adjQty').value, 10) || 0;
  const reason = document.getElementById('adjReason').value;
  if (!delta) return;
  const before = Number(p.branchStock[br] || 0);
  const after = Math.max(0, before + delta);
  p.branchStock[br] = after;
  erp.stockHistory.unshift({ id: 'STK-' + (erp.stockHistory.length + 101), date: nowStr(), sku, branchId: br, beforeQty: before, changeQty: delta, afterQty: after, reason, user: currentUser().name });
  logAudit(`Adjusted ${sku} (${delta}) at ${br}`);
  closeModal();
  showToast('Stock updated');
  renderApp(true);
}

// --- Branches & Transfers (Accessed via Advance Menu) ---
function getTransfersList() {
  if (!Array.isArray(erp.transfers)) {
    erp.transfers = Array.isArray(erp.stockTransfers) ? erp.stockTransfers : [];
  }
  erp.stockTransfers = erp.transfers;
  return erp.transfers;
}

let pendingBranchImg = '';

async function handleBranchImgUpload(input) {
  const file = input.files && input.files[0];
  if (!file) return;
  try {
    const optimized = await compressImageFile(file, { maxDim: 480, targetKB: 40 });
    pendingBranchImg = optimized;
    const prev = document.getElementById('mBranchImgPrev');
    if (prev) prev.src = optimized;
    const urlInput = document.getElementById('mBranchImgUrl');
    if (urlInput) urlInput.value = '';
    const kb = Math.max(1, Math.round((optimized.length - 23) * 0.75 / 1024));
    showToast(`Branch photo optimized (${kb} KB)`);
  } catch (err) {
    showToast('Could not process image. Try JPG or PNG.');
  } finally {
    input.value = '';
  }
}

function renderBranches() {
  const branches = Array.isArray(erp.branches) ? erp.branches : [];
  const transfers = getTransfersList();
  return `
    <div class="card">
      <div class="card-header">
        <div><h2 class="card-title">Branches &amp; Shops</h2><div class="text-muted">Per-branch cash &amp; stock</div></div>
        <button class="btn-primary" onclick="openNewBranchModal()">+ Add Branch</button>
      </div>
      <div class="kpi-grid-2">
        ${branches.map(b => `
          <div class="card" style="background:var(--bg-elevated);">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
              <div style="display:flex;align-items:center;gap:8px;min-width:0;">
                <img src="${sanitizeImgSrc(b.image)}" alt="${b.name}" class="branch-thumb" onerror="this.onerror=null;this.src=window.FALLBACK_IMG;" />
                <span class="badge badge-gold">${b.id}</span>
              </div>
              <button class="btn-outline" style="min-height:28px;padding:2px 8px;font-size:11px;" onclick="openEditBranchModal('${b.id}')">Edit</button>
            </div>
            <h3 class="font-display wrap-text" style="margin:8px 0 2px;font-size:15px;">${b.name}</h3>
            <div class="text-muted wrap-text">${b.location || 'Primary'}</div>
            <div class="text-muted wrap-text">Mgr: ${b.manager || 'Owner'}</div>
            <div style="margin-top:8px;font-size:12px;">Cash: <strong class="text-green tabular nowrap">${fmt(b.cashBalance || 0)}</strong></div>
          </div>
        `).join('')}
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div><h2 class="card-title">Stock Transfers</h2><div class="text-muted">Prevents double-counting during transit</div></div>
        <button class="btn-primary" onclick="openTransferModal()">+ New Transfer</button>
      </div>
      ${transfers.length === 0 ? `
        <div class="text-muted" style="text-align:center;padding:18px 8px;">No stock transfers recorded yet. Add 2+ branches and tap <strong>+ New Transfer</strong> to move stock.</div>
      ` : `
        <div class="table-wrap">
          <table class="erp-table">
            <thead><tr><th>ID</th><th>Route</th><th>SKU</th><th>Qty</th><th>Status</th><th>Action</th></tr></thead>
            <tbody>
              ${transfers.map(t => {
                const fromB = branches.find(b => b.id === t.fromBranchId)?.name || t.fromBranchId;
                const toB = branches.find(b => b.id === t.toBranchId)?.name || t.toBranchId;
                return `
                  <tr>
                    <td data-label="ID"><span class="badge badge-gold">${t.id}</span></td>
                    <td data-label="Route"><div class="cell-stack"><span>${fromB}</span><span>→ <strong>${toB}</strong></span></div></td>
                    <td data-label="SKU">${t.sku}</td>
                    <td data-label="Qty" class="tabular">${t.qty}</td>
                    <td data-label="Status"><span class="badge ${t.status==='Received'?'badge-green':'badge-amber'}">${t.status}</span></td>
                    <td class="cell-actions">${t.status === 'In Transit' ? `<button class="btn-primary" style="padding:5px 10px;font-size:11px;" onclick="confirmTransfer('${t.id}')">Confirm Receipt</button>` : `<span class="text-muted">${t.receivedBy || 'Received'}</span>`}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      `}
    </div>
  `;
}

function openNewBranchModal() {
  pendingBranchImg = '';
  openModalHTML(`
    <div style="display:flex;justify-content:space-between;"><strong class="font-display">Add Branch</strong><button class="btn-outline" onclick="closeModal()">✕</button></div>
    <div style="display:flex;gap:12px;align-items:center;">
      <img id="mBranchImgPrev" src="${sanitizeImgSrc('')}" class="thumb-lg" onerror="this.onerror=null;this.src=window.FALLBACK_IMG;" />
      <div style="flex:1;display:flex;flex-direction:column;gap:6px;">
        <div class="grid-2" style="gap:6px;">
          <label class="btn-outline" style="text-align:center;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;">${ico('camera', 14)} Camera<input type="file" accept="image/*" capture="environment" onchange="handleBranchImgUpload(this)" style="display:none;"></label>
          <label class="btn-outline" style="text-align:center;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;">${ico('gallery', 14)} Gallery<input type="file" accept="image/*" onchange="handleBranchImgUpload(this)" style="display:none;"></label>
        </div>
        <input id="mBranchImgUrl" class="input" placeholder="Or paste branch image URL..." oninput="pendingBranchImg=this.value;document.getElementById('mBranchImgPrev').src=sanitizeImgSrc(pendingBranchImg)" />
      </div>
    </div>
    <div><label class="field-label">Branch Name</label><input id="nbName" class="input" placeholder="e.g. Abu Dhabi Kiosk" /></div>
    <div><label class="field-label">Location</label><input id="nbLoc" class="input" placeholder="City / Mall" /></div>
    <div><label class="field-label">Manager</label><input id="nbMgr" class="input" placeholder="Manager Name" /></div>
    <div><label class="field-label">Opening Cash (${erp.settings.currency})</label><input id="nbCash" class="input tabular" type="number" value="1000" /></div>
    <button class="btn-primary w-full" onclick="createBranch()">Create Branch</button>
  `);
}
function createBranch() {
  const name = document.getElementById('nbName').value.trim();
  if (!name) { showToast('Branch name required'); return; }
  if (!Array.isArray(erp.branches)) erp.branches = [];
  const nextNum = erp.branches.length + 1;
  const id = 'BR-' + String(nextNum).padStart(2, '0');
  erp.branches.push({ id, name, image: pendingBranchImg || '', location: document.getElementById('nbLoc').value.trim() || 'UAE', address: '-', manager: document.getElementById('nbMgr').value.trim() || 'Main Owner', phone: erp.settings.phone || '', cashBalance: parseFloat(document.getElementById('nbCash').value) || 0 });
  (erp.products || []).forEach(p => { if (!p.branchStock) p.branchStock = {}; p.branchStock[id] = 0; });
  logAudit(`Created branch ${id}: ${name}`);
  closeModal();
  showToast('Branch added');
  renderApp(true);
}
function openEditBranchModal(id) {
  const b = (erp.branches || []).find(x => x.id === id);
  if (!b) return;
  pendingBranchImg = b.image || '';
  openModalHTML(`
    <div style="display:flex;justify-content:space-between;align-items:center;"><strong class="font-display">Edit Branch — ${b.id}</strong><button class="btn-outline" onclick="closeModal()">✕</button></div>
    <div style="display:flex;gap:12px;align-items:center;">
      <img id="mBranchImgPrev" src="${sanitizeImgSrc(pendingBranchImg)}" class="thumb-lg" onerror="this.onerror=null;this.src=window.FALLBACK_IMG;" />
      <div style="flex:1;display:flex;flex-direction:column;gap:6px;">
        <div class="grid-2" style="gap:6px;">
          <label class="btn-outline" style="text-align:center;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;">${ico('camera', 14)} Camera<input type="file" accept="image/*" capture="environment" onchange="handleBranchImgUpload(this)" style="display:none;"></label>
          <label class="btn-outline" style="text-align:center;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;">${ico('gallery', 14)} Gallery<input type="file" accept="image/*" onchange="handleBranchImgUpload(this)" style="display:none;"></label>
        </div>
        <input id="mBranchImgUrl" class="input" placeholder="Or paste branch image URL..." value="${pendingBranchImg.startsWith('data:')?'':pendingBranchImg}" oninput="pendingBranchImg=this.value;document.getElementById('mBranchImgPrev').src=sanitizeImgSrc(pendingBranchImg)" />
      </div>
    </div>
    <div><label class="field-label">Branch Name</label><input id="ebName" class="input" value="${b.name}" /></div>
    <div class="grid-2">
      <div><label class="field-label">Location</label><input id="ebLoc" class="input" value="${b.location || ''}" /></div>
      <div><label class="field-label">Manager</label><input id="ebMgr" class="input" value="${b.manager || ''}" /></div>
    </div>
    <div><label class="field-label">Address</label><input id="ebAddr" class="input" value="${b.address || ''}" /></div>
    <div class="grid-2">
      <div><label class="field-label">Phone</label><input id="ebPhone" class="input" value="${b.phone || ''}" /></div>
      <div><label class="field-label">Cash Balance (${erp.settings.currency})</label><input id="ebCash" class="input tabular" type="number" value="${b.cashBalance || 0}" /></div>
    </div>
    <div style="display:flex;gap:8px;">
      ${erp.branches.length > 1 ? `<button class="btn-outline text-red" onclick="deleteBranch('${b.id}')">Delete</button>` : ''}
      <button class="btn-primary" style="flex:1;" onclick="saveBranchEdit('${b.id}')">Save Branch</button>
    </div>
  `);
}
function saveBranchEdit(id) {
  const b = (erp.branches || []).find(x => x.id === id);
  if (!b) return;
  const name = document.getElementById('ebName').value.trim();
  if (!name) { showToast('Branch name required'); return; }
  b.name = name;
  b.image = pendingBranchImg || b.image || '';
  b.location = document.getElementById('ebLoc').value.trim() || 'UAE';
  b.manager = document.getElementById('ebMgr').value.trim() || 'Main Owner';
  b.address = document.getElementById('ebAddr').value.trim() || '-';
  b.phone = document.getElementById('ebPhone').value.trim() || '-';
  b.cashBalance = parseFloat(document.getElementById('ebCash').value) || 0;
  logAudit(`Updated branch ${id}: ${name}`);
  closeModal();
  showToast('Branch updated');
  renderApp(true);
}

// --- Email Marketing & Google Ecosystem Sync (Accessed via Advance Menu) ---
function getLocalMarketingList() {
  try {
    const map = JSON.parse(localStorage.getItem('24buyseven_marketing_subs') || '{}');
    return Object.values(map).sort((a, b) => String(b.subscribedAt || '').localeCompare(String(a.subscribedAt || '')));
  } catch (e) { return []; }
}

function renderMarketingRows(list) {
  if (!list || !list.length) {
    return '<div class="text-muted" style="text-align:center;padding:16px 8px;">No subscribers yet. Registered users and manual subscriptions appear here automatically.</div>';
  }
  return list.map(s => `
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;padding:8px 0;border-bottom:1px solid var(--border);font-size:12px;">
      <div style="min-width:0;flex:1;">
        <div class="wrap-text" style="font-weight:600;">${s.name || 'Subscriber'} <span class="badge badge-green" style="font-size:10px;padding:1px 6px;">${s.status || 'Subscribed'}</span></div>
        <div class="text-muted wrap-text" style="font-size:11px;">${s.email}</div>
      </div>
      <div style="text-align:right;flex-shrink:0;">
        <div style="font-size:11px;font-weight:600;">${s.source || 'Subscription'}</div>
        <div class="text-muted tabular" style="font-size:10px;">${(s.subscribedAt || '').slice(0, 10)}</div>
      </div>
    </div>
  `).join('');
}

function renderMarketing() {
  const isOwner = isCurrentAccountOwner();
  const u = currentUser() || {};
  const list = isOwner ? getLocalMarketingList() : [];
  if (isOwner) setTimeout(() => { refreshMarketingUI(); }, 40);

  return `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">${isOwner ? 'Email Marketing &amp; Subscriptions' : 'Email Updates Subscription'}</h2>
          <div class="text-muted">${isOwner ? 'Auto-captures new sign-ups &amp; syncs with Google Contacts / Gmail (Owner Only)' : 'Subscribe to receive product updates, offers, and store announcements'}</div>
        </div>
        ${isOwner ? `<button class="btn-outline" onclick="refreshMarketingUI()">↻ Sync List</button>` : ''}
      </div>
      <div class="grid-2" style="gap:8px;margin-bottom:8px;">
        <div><label class="field-label">Subscriber Name</label><input id="mktSubName" class="input" placeholder="e.g. Sara Ahmed" value="${!isOwner && u.name ? u.name : ''}" /></div>
        <div><label class="field-label">Email Address</label><input id="mktSubEmail" class="input" type="email" placeholder="customer@gmail.com" value="${!isOwner && u.email ? u.email : ''}" /></div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn-primary" onclick="subscribeMarketingEmail()">Subscribe &amp; Save</button>
        ${isOwner ? `
          <button class="btn-outline" onclick="exportMarketingCSV()">Export Google Contacts CSV</button>
          <button class="btn-outline" onclick="openGmailCampaign()">Compose in Gmail</button>
        ` : ''}
      </div>
    </div>

    ${isOwner ? `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Mailing List (<span id="mktSubCount">${list.length}</span>)</h2>
          <span class="badge badge-gold">Owner Only</span>
        </div>
        <div id="mktSubList">${renderMarketingRows(list)}</div>
      </div>
    ` : ''}
  `;
}

async function refreshMarketingUI() {
  if (!isCurrentAccountOwner() || !window.fetchMarketingSubscribers) return;
  try {
    const list = await window.fetchMarketingSubscribers();
    const el = document.getElementById('mktSubList');
    const cnt = document.getElementById('mktSubCount');
    if (el) el.innerHTML = renderMarketingRows(list);
    if (cnt) cnt.textContent = String(list.length);
  } catch (e) {}
}

async function subscribeMarketingEmail() {
  const name = (document.getElementById('mktSubName')?.value || '').trim();
  const email = (document.getElementById('mktSubEmail')?.value || '').trim().toLowerCase();
  if (!email || !email.includes('@')) { showToast('Enter a valid email address'); return; }
  if (window.syncMarketingSubscriber) {
    await window.syncMarketingSubscriber({ email, name: name || email.split('@')[0], source: 'Manual Subscription' });
  } else {
    const mReg = JSON.parse(localStorage.getItem('24buyseven_marketing_subs') || '{}');
    const sk = email.replace(/[^a-z0-9_]/gi, '_');
    const now = new Date().toISOString();
    mReg[sk] = { key: sk, email, name: name || email.split('@')[0], source: 'Manual Subscription', status: 'Subscribed', subscribedAt: now, updatedAt: now };
    localStorage.setItem('24buyseven_marketing_subs', JSON.stringify(mReg));
  }
  if (isCurrentAccountOwner()) {
    if (document.getElementById('mktSubName')) document.getElementById('mktSubName').value = '';
    if (document.getElementById('mktSubEmail')) document.getElementById('mktSubEmail').value = '';
    refreshMarketingUI();
  }
  showToast('Subscribed successfully');
}

function exportMarketingCSV() {
  if (!isCurrentAccountOwner()) return;
  const list = getLocalMarketingList();
  if (!list.length) { showToast('No subscribers to export yet'); return; }
  const rows = [['Name', 'E-mail 1 - Value', 'Source', 'Status', 'Subscribed Date']];
  list.forEach(s => rows.push([s.name || '', s.email, s.source || '', s.status || 'Subscribed', (s.subscribedAt || '').slice(0, 10)]));
  const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = '24buy7.org_GoogleContacts_Subscribers.csv';
  a.click();
  showToast('Downloaded Google Contacts / Sheets CSV');
}

function openGmailCampaign() {
  if (!isCurrentAccountOwner()) return;
  const list = getLocalMarketingList();
  if (!list.length) { showToast('No subscribers in mailing list yet'); return; }
  const bcc = encodeURIComponent(list.map(s => s.email).join(','));
  const subj = encodeURIComponent(`${erp.settings.businessName || '24buy7.org'} — New Arrivals & Offers`);
  window.open(`https://mail.google.com/mail/?view=cm&fs=1&bcc=${bcc}&su=${subj}`, '_blank', 'noopener');
}
function deleteBranch(id) {
  if (!Array.isArray(erp.branches) || erp.branches.length <= 1) return;
  erp.branches = erp.branches.filter(x => x.id !== id);
  if (erp.selectedBranchId === id) erp.selectedBranchId = 'ALL';
  logAudit(`Deleted branch ${id}`);
  closeModal();
  showToast('Branch removed');
  renderApp(true);
}
function openTransferModal() {
  const branches = erp.branches || [];
  const products = erp.products || [];
  if (branches.length < 2) {
    showToast('Add at least 2 branches first to transfer stock');
    return;
  }
  if (!products.length) {
    showToast('Add a product first before creating a transfer');
    return;
  }
  openModalHTML(`
    <div style="display:flex;justify-content:space-between;"><strong class="font-display">New Stock Transfer</strong><button class="btn-outline" onclick="closeModal()">✕</button></div>
    <div class="grid-2">
      <div><label class="field-label">From Branch</label><select id="trFrom" class="select">${branches.map(b => `<option value="${b.id}">${b.name}</option>`).join('')}</select></div>
      <div><label class="field-label">To Branch</label><select id="trTo" class="select">${branches.map((b, i) => `<option value="${b.id}" ${i===1?'selected':''}>${b.name}</option>`).join('')}</select></div>
    </div>
    <div><label class="field-label">Product</label><select id="trSku" class="select">${products.map(p => `<option value="${p.sku}">${p.sku} • ${p.name}</option>`).join('')}</select></div>
    <div><label class="field-label">Quantity</label><input id="trQty" class="input tabular" type="number" value="1" min="1" /></div>
    <button class="btn-primary w-full" onclick="createTransfer()">Send Transfer</button>
  `);
}
function createTransfer() {
  const fromB = document.getElementById('trFrom').value, toB = document.getElementById('trTo').value;
  const sku = document.getElementById('trSku').value, qty = parseInt(document.getElementById('trQty').value, 10) || 0;
  if (fromB === toB || qty <= 0) { showToast('Select two different branches and qty > 0'); return; }
  const p = (erp.products || []).find(x => x.sku === sku);
  if (!p) { showToast('Product not found'); return; }
  if (!p.branchStock) p.branchStock = {};
  const avail = Number(p.branchStock[fromB] || 0);
  if (avail < qty) { showToast(`Only ${avail} available in selected branch`); return; }
  p.branchStock[fromB] = avail - qty;
  const transfers = getTransfersList();
  const id = 'TRF-' + (501 + transfers.length);
  transfers.unshift({ id, date: nowStr(), fromBranchId: fromB, toBranchId: toB, sku, qty, sentBy: currentUser()?.name || 'Owner', status: 'In Transit', receivedBy: null });
  erp.stockTransfers = transfers;
  logAudit(`Created stock transfer ${id}: ${qty}x ${sku} (${fromB} -> ${toB})`);
  closeModal();
  showToast(`Transfer ${id} sent`);
  renderApp(true);
}
function confirmTransfer(id) {
  const transfers = getTransfersList();
  const t = transfers.find(x => x.id === id);
  if (!t || t.status === 'Received') return;
  const p = (erp.products || []).find(x => x.sku === t.sku);
  if (p) {
    if (!p.branchStock) p.branchStock = {};
    p.branchStock[t.toBranchId] = Number(p.branchStock[t.toBranchId] || 0) + t.qty;
  }
  t.status = 'Received';
  t.receivedBy = currentUser()?.name || 'Owner';
  logAudit(`Received stock transfer ${t.id}`);
  showToast(`Transfer ${t.id} received`);
  renderApp(true);
}

// --- Modal Helpers & Searchable Selects ---
function enhanceSearchableSelects(root = document) {
  root.querySelectorAll('select.select').forEach(sel => {
    const next = sel.nextElementSibling;
    if (next && next.classList.contains('ss-wrap')) next.remove();
    if (sel.classList.contains('hidden') || sel.disabled || !sel.options.length) {
      sel.style.display = '';
      return;
    }
    sel.style.display = 'none';
    const wrap = document.createElement('div');
    wrap.className = 'prod-picker ss-wrap';
    wrap.style.cssText = sel.style.cssText;
    wrap.style.display = '';
    wrap.style.padding = '0';
    wrap.style.border = 'none';
    wrap.style.background = 'none';

    const curOpt = sel.options[sel.selectedIndex] || sel.options[0];
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'prod-picker-trigger';
    trigger.style.minHeight = sel.style.minHeight || '38px';
    trigger.style.padding = '6px 10px';
    trigger.innerHTML = `<span class="prod-picker-text">${curOpt ? curOpt.text : ''}</span><span style="font-size:11px;color:var(--text-muted);flex-shrink:0;">▾</span>`;

    const menu = document.createElement('div');
    menu.className = 'prod-picker-menu hidden';

    const search = document.createElement('input');
    search.className = 'input prod-picker-search';
    search.placeholder = 'Search...';
    search.addEventListener('click', ev => ev.stopPropagation());
    search.addEventListener('input', () => {
      const q = search.value.trim().toLowerCase();
      menu.querySelectorAll('.prod-picker-opt').forEach(btn => {
        btn.style.display = (!q || btn.textContent.toLowerCase().includes(q)) ? '' : 'none';
      });
    });
    menu.appendChild(search);

    Array.from(sel.options).forEach(opt => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `prod-picker-opt ${opt.value === sel.value ? 'selected' : ''}`;
      btn.textContent = opt.text;
      btn.addEventListener('click', ev => {
        ev.stopPropagation();
        sel.value = opt.value;
        trigger.querySelector('.prod-picker-text').textContent = opt.text;
        menu.classList.add('hidden');
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      });
      menu.appendChild(btn);
    });

    trigger.addEventListener('click', ev => {
      ev.stopPropagation();
      const wasHidden = menu.classList.contains('hidden');
      document.querySelectorAll('.ss-wrap .prod-picker-menu').forEach(m => m.classList.add('hidden'));
      if (wasHidden) {
        menu.classList.remove('hidden');
        search.value = '';
        menu.querySelectorAll('.prod-picker-opt').forEach(b => b.style.display = '');
        setTimeout(() => search.focus(), 10);
      }
    });

    wrap.appendChild(trigger);
    wrap.appendChild(menu);
    sel.parentNode.insertBefore(wrap, sel.nextSibling);
  });
}

document.addEventListener('click', () => {
  document.querySelectorAll('.ss-wrap .prod-picker-menu').forEach(m => m.classList.add('hidden'));
});

function openModalHTML(html) {
  document.getElementById('modalBackdrop').classList.remove('hidden');
  document.getElementById('modalBody').innerHTML = html;
  enhanceSearchableSelects(document.getElementById('modalBody'));
}
function closeModal() {
  document.getElementById('modalBackdrop').classList.add('hidden');
}

async function handleProfileAvatarUpload(input) {
  const file = input.files && input.files[0];
  if (!file) return;
  try {
    const optimized = await compressImageFile(file, { maxDim: 256, targetKB: 30 });
    erp.settings.logo = optimized;
    const prev = document.getElementById('profAvatarPrev');
    if (prev) prev.src = optimized;
    const topLogo = document.getElementById('topbarLogo');
    if (topLogo) topLogo.src = optimized;
    saveERP();
    showToast('Profile avatar updated');
  } catch (e) {
    showToast('Could not process avatar image');
  } finally {
    input.value = '';
  }
}

function copyShopLink() {
  const el = document.getElementById('profShopLink');
  if (!el) return;
  const val = el.value;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(val).then(() => showToast('Shop link copied!')).catch(() => {
      el.select();
      document.execCommand('copy');
      showToast('Shop link copied!');
    });
  } else {
    el.select();
    document.execCommand('copy');
    showToast('Shop link copied!');
  }
}

function previewShopSlug() {
  const inp = document.getElementById('profShopSlug');
  const link = document.getElementById('profShopLink');
  if (!inp || !link) return;
  const clean = inp.value.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
  link.value = `${location.origin}/user/${encodeURIComponent(clean || 'username')}`;
}

async function saveShopSlug() {
  const inp = document.getElementById('profShopSlug');
  const statusEl = document.getElementById('profSlugStatus');
  if (!inp) return;
  const raw = inp.value.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
  inp.value = raw;
  previewShopSlug();
  const key = window._activeAccountKey || 'main';
  let res = { ok: false, error: 'Username must be 3–32 characters.' };
  if (window.claimShopUsername) {
    res = await window.claimShopUsername(raw, key);
  } else if (raw.length >= 3 && raw.length <= 32) {
    let slugs = {};
    try { slugs = JSON.parse(localStorage.getItem('24buyseven_shop_slugs') || '{}'); } catch (e) {}
    if (slugs[raw] && slugs[raw] !== key) {
      res = { ok: false, error: `Username "${raw}" is already taken.` };
    } else {
      Object.keys(slugs).forEach(k => { if (slugs[k] === key) delete slugs[k]; });
      slugs[raw] = key;
      localStorage.setItem('24buyseven_shop_slugs', JSON.stringify(slugs));
      res = { ok: true, slug: raw };
    }
  }
  if (!res.ok) {
    if (statusEl) { statusEl.className = 'text-red'; statusEl.textContent = res.error; }
    showToast(res.error);
    return;
  }
  erp.settings.shopSlug = res.slug;
  saveERP();
  if (statusEl) { statusEl.className = 'text-green'; statusEl.textContent = `Saved: /user/${res.slug}`; }
  showToast('Shop URL updated!');
}

document.addEventListener('click', (e) => {
  const el = e && e.target;
  if (el && el.tagName === 'INPUT' && (el.type === 'date' || el.type === 'month') && typeof el.showPicker === 'function') {
    try { el.showPicker(); } catch (_) {}
  }
});

document.addEventListener('DOMContentLoaded', () => {
  if (!window.checkPublicShopHash || !window.checkPublicShopHash()) renderApp(false);
});
