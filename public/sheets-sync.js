// 24BuySeven / 24buy7.org — Bidirectional Google Sheets & Excel (.xlsx) Sync
// Matched 1:1 to Master Workbook (1y3_7vY1UTgEcsD3v3QOtyCHe22oqDRr3J3UicZsRxr8):
// Tabs: Dashboard, Products & Inventory, Sales, Expenses, Purchases, Reports & Accounts.
// Zero emojis: uses consistent 24BuySeven SVG icon system.

(function() {
  const DEFAULT_MASTER_SHEET_ID = '1y3_7vY1UTgEcsD3v3QOtyCHe22oqDRr3J3UicZsRxr8';
  const SHEET_TABS = [
    'Dashboard',
    'Products & Inventory',
    'Sales',
    'Expenses',
    'Purchases',
    'Reports & Accounts',
    'Data Calc'
  ];

  // Owner-only real product photos extracted from the master Google Sheet (1y3_7vY...)
  const OWNER_SHEET_PHOTOS = [
    { sku: '1', keys: ['ultra luxurious watch', 'ultra luxury watch', 'ultra luxury watches'], img: 'assets/products/prod_1.jpg' },
    { sku: '2', keys: ['luxurious watch'], img: 'assets/products/prod_2.jpg' },
    { sku: '3', keys: ['normal watch'], img: 'assets/products/prod_3.jpg' },
    { sku: '4', keys: ['watch'], exact: true, img: 'assets/products/prod_4.jpg' },
    { sku: '5', keys: ['eyewear opticals', 'eyewear'], img: 'assets/products/prod_5.jpg' },
    { sku: '6', keys: ['sv silvaper 24k', 'vs silvaper', 'silvaper 24'], img: 'assets/products/prod_6.jpg' },
    { sku: '7', keys: ['sv silvaper 30k', 'silvaper 30'], img: 'assets/products/prod_7.jpg' },
    { sku: '8', keys: ['romio pilot', 'romio'], img: 'assets/products/prod_8.jpg' },
    { sku: '9', keys: ['al fakher cloud box 50', 'cloud box 50'], img: 'assets/products/prod_9.jpg' },
    { sku: '10', keys: ['bounce 50k', 'bounce  50k', 'bounce'], img: 'assets/products/prod_10.jpg' },
    { sku: '11', keys: ['mazaya 50k', 'mazaya'], img: 'assets/products/prod_11.jpg' },
    { sku: '12', keys: ['misjoy 80k', 'misjoy quest', 'misjoy'], img: 'assets/products/prod_12.jpg' },
    { sku: '13', keys: ['al fakher big cloud 60', 'big cloud 60'], img: 'assets/products/prod_13.jpg' },
    { sku: '14', keys: ['ring-jewelry', 'ring jewelry'], img: 'assets/products/prod_14.jpg' },
    { sku: '15', keys: ['bracelet-jewelry', 'bracelet jewelry'], img: 'assets/products/prod_15.jpg' },
    { sku: '16', keys: ['half set jewelry', 'half set'], img: 'assets/products/prod_16.jpg' },
    { sku: '17', keys: ['full set jewelry', 'full set'], img: 'assets/products/prod_17.jpg' },
    { sku: '18', keys: ['i phones', 'iphones', 'iphone'], img: 'assets/products/prod_18.jpg' },
    { sku: '19', keys: ['androids', 'android'], img: 'assets/products/prod_19.jpg' }
  ];

  function resolveOwnerPhotoForProduct(sku, name) {
    const cleanSku = String(sku || '').trim().replace(/^0+/, '').replace(/\.0$/, '');
    const cleanName = String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
    for (const entry of OWNER_SHEET_PHOTOS) {
      if (cleanName) {
        if (entry.exact ? entry.keys.includes(cleanName) : entry.keys.some(k => cleanName.includes(k))) {
          return entry.img;
        }
      }
    }
    if (cleanSku) {
      const bySku = OWNER_SHEET_PHOTOS.find(e => e.sku === cleanSku);
      if (bySku) return bySku.img;
    }
    return '';
  }

  window.applyOwnerSheetPhotos = function(state, skipSave = false) {
    if (resolveAk() !== 'main') return 0;
    const st = state || getErp();
    if (!st || !Array.isArray(st.products)) return 0;
    let changed = 0;
    st.products.forEach(p => {
      const curImg = String(p.image || '').trim();
      const isDefaultIcon = !curImg || curImg.includes('app_icon_512x512') || curImg.includes('favicon');
      if (!isDefaultIcon) return;
      const matched = resolveOwnerPhotoForProduct(p.sku, p.name);
      if (matched && curImg !== matched) {
        p.image = matched;
        changed++;
      }
    });
    if (changed > 0 && !skipSave && window.saveERP) window.saveERP();
    return changed;
  };

  let _sheetsPushTimer = null;
  let _sheetsPollTimer = null;
  let _sheetsSyncing = false;
  let _autoProvisionRunning = false;

  function getErp() {
    return typeof erp !== 'undefined' ? erp : window.erp;
  }

  function resolveAk() {
    return window._activeAccountKey || 'main';
  }

  function toPublicImageUrl(img) {
    if (!img || typeof img !== 'string') return '';
    const s = img.trim();
    if (!s || s.startsWith('data:')) return '';
    if (s.startsWith('http://') || s.startsWith('https://')) return s;
    const origin = (typeof location !== 'undefined' && location.origin && location.origin.startsWith('http'))
      ? location.origin : 'https://24buy7.org';
    return `${origin}/${s.replace(/^\/+/, '')}`;
  }

  function parseSheetDate(val) {
    if (val === null || val === undefined || val === '') return '';
    if (typeof val === 'number' && val > 20000 && val < 90000) {
      const ms = Date.UTC(1899, 11, 30) + Math.round(val * 86400000);
      return new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
    }
    const s = String(val).trim();
    if (/^\d{5}(\.\d+)?$/.test(s)) {
      const n = Number(s);
      if (n > 20000 && n < 90000) {
        const ms = Date.UTC(1899, 11, 30) + Math.round(n * 86400000);
        return new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
      }
    }
    return s;
  }

  // --- Shared CRC32 + STORE ZIP for .xlsx Export ---
  const CRC_TABLE = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    CRC_TABLE[n] = c >>> 0;
  }
  function crc32(bytes) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  const te = new TextEncoder();

  function buildZip(entries) {
    const localParts = [], centralParts = [];
    let offset = 0;
    entries.forEach(ent => {
      const nameBytes = te.encode(ent.name);
      const dataBytes = typeof ent.data === 'string' ? te.encode(ent.data) : ent.data;
      const crc = crc32(dataBytes), size = dataBytes.length;
      const lh = new ArrayBuffer(30), lv = new DataView(lh);
      lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true);
      lv.setUint32(14, crc, true); lv.setUint32(18, size, true); lv.setUint32(22, size, true);
      lv.setUint16(26, nameBytes.length, true);
      localParts.push(new Uint8Array(lh), nameBytes, dataBytes);

      const ch = new ArrayBuffer(46), cv = new DataView(ch);
      cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true);
      cv.setUint32(16, crc, true); cv.setUint32(20, size, true); cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true); cv.setUint32(42, offset, true);
      centralParts.push(new Uint8Array(ch), nameBytes);
      offset += 30 + nameBytes.length + size;
    });
    const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
    const eocd = new ArrayBuffer(22), ev = new DataView(eocd);
    ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, entries.length, true); ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true); ev.setUint32(16, offset, true);
    return new Blob([...localParts, ...centralParts, new Uint8Array(eocd)], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
  }

  function xmlEsc(v) {
    return String(v === null || v === undefined ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function colLetter(idx) {
    let s = '', n = idx + 1;
    while (n > 0) {
      const m = (n - 1) % 26;
      s = String.fromCharCode(65 + m) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }

  // --- Build Workbook Matching Master Google Sheet Columns ---
  window.buildWorkbookTables = function(state) {
    const st = state || getErp() || {};
    const cfg = st.settings || {};
    const cur = cfg.currency || 'AED';
    const bizName = (cfg.businessName || '24buy7.org').toUpperCase();
    const prods = st.products || [];
    const sales = st.sales || [];
    const purchases = st.purchases || [];
    const expenses = st.expenses || [];
    const customers = st.customers || [];
    const suppliers = st.suppliers || [];
    const branches = st.branches || [];
    const auditLogs = st.auditLogs || [];
    const safeEmail = window.safeDisplayEmail ? window.safeDisplayEmail(cfg.adminEmail) : '';
    const todayStr = window.todayDate ? window.todayDate() : new Date().toISOString().slice(0, 10);

    const lowStockCount = prods.filter(p => {
      const q = Object.values(p.branchStock || {}).reduce((a, b) => a + Number(b || 0), 0);
      return q > 0 && q <= Number(p.lowStockAlert || 5);
    }).length;
    const outStockCount = prods.filter(p => Object.values(p.branchStock || {}).reduce((a, b) => a + Number(b || 0), 0) <= 0).length;
    const unpaidCustCount = sales.filter(s => String(s.status || '').toLowerCase() === 'unpaid' || Number(s.totalAmount || 0) > Number(s.amountPaid || 0)).length;
    const unpaidSuppCount = purchases.filter(p => String(p.status || '').toLowerCase() === 'unpaid').length;
    const outstandingCust = sales.reduce((sum, x) => sum + Math.max(0, Number(x.totalAmount || 0) - Number(x.amountPaid || 0)), 0);
    const todaySales = sales.filter(s => String(s.date || '').startsWith(todayStr)).reduce((sum, s) => sum + Number(s.totalAmount || 0), 0);

    // 1. Dashboard (Formulas aligned to Sales!H, Sales!P, Expenses!D, Purchases!H, Products & Inventory!O)
    const dashboard = [
      [`${bizName}  —  RETAIL BUSINESS & INVENTORY DASHBOARD`, '', '', '', '', ''],
      [`Currency: ${cur}   •   ${safeEmail || '24buy7.org'}   •   Updated: ${new Date().toLocaleString()}   •   All KPIs update automatically`, '', '', '', '', ''],
      [],
      [`TOTAL SALES REVENUE (${cur})`, `GROSS PROFIT (${cur})`, `NET PROFIT (${cur})`, `TOTAL EXPENSES (${cur})`, `TOTAL PURCHASES (${cur})`, `INVENTORY VALUE (${cur})`],
      [`=SUM(Sales!H2:H5000)`, `=A5-B9`, `=B5-D5`, `=SUM(Expenses!D2:D5000)`, `=SUM(Purchases!H2:H5000)`, `=SUM('Products & Inventory'!O2:O2000)`],
      [],
      ['MONTHLY FINANCIAL SUMMARY', `Value (${cur})`, '', 'LIVE BUSINESS ALERTS & CONTROLS', 'Count', 'Status'],
      ['Total Sales Revenue', '=A5', '', 'Total Products (SKUs)', `=COUNTA('Products & Inventory'!A2:A2000)`, 'Active'],
      ['Cost of Goods Sold (COGS)', `=SUM(Sales!O2:O5000)`, '', 'Remaining Inventory Qty', `=SUM('Products & Inventory'!L2:L2000)`, 'In Stock'],
      ['Gross Profit', '=B5', '', 'Low Stock Products', lowStockCount, lowStockCount > 0 ? 'Restock' : 'OK'],
      ['Operating Expenses', '=D5', '', 'Out of Stock Products', outStockCount, outStockCount > 0 ? 'Out of Stock' : 'OK'],
      ['Net Profit', '=C5', '', 'Unpaid Customer Invoices', unpaidCustCount, unpaidCustCount > 0 ? 'Follow Up' : 'OK'],
      ['Total Purchases', '=E5', '', 'Unpaid Supplier Invoices', unpaidSuppCount, unpaidSuppCount > 0 ? 'Pay Soon' : 'OK'],
      [`Today's Sales (${todayStr})`, todaySales, '', 'Outstanding Customer Due', outstandingCust, outstandingCust > 0 ? 'Follow Up' : 'Clear'],
      [],
      ['BRANCH PERFORMANCE SUMMARY', '', '', '', '', ''],
      ['Branch Name', 'Location', 'Stock Units', `Total Sales (${cur})`, `Expenses (${cur})`, `Est. Profit (${cur})`],
      ...(branches.length ? branches.map(b => {
        const bStock = prods.reduce((sum, p) => sum + Number((p.branchStock && p.branchStock[b.id]) || 0), 0);
        const bSales = sales.filter(s => s.branchId === b.id);
        const bRev = bSales.reduce((sum, s) => sum + Number(s.totalAmount || 0), 0);
        const bCogs = bSales.reduce((sum, s) => sum + (s.items || []).reduce((a, i) => a + Number(i.unitCost || 0) * Number(i.qty || 0), 0), 0);
        const bExp = expenses.filter(e => e.branchId === b.id).reduce((sum, e) => sum + Number(e.amount || 0), 0);
        return [b.name, b.location || 'Main', bStock, bRev, bExp, bRev - bCogs - bExp];
      }) : [['Main Store', 'Primary', `=SUM('Products & Inventory'!L2:L2000)`, '=A5', '=D5', '=C5']]),
      [],
      ['RECENT BUSINESS ACTIVITY', '', '', '', '', ''],
      ['Action / Update', 'User', 'Timestamp', '', '', ''],
      ...(auditLogs.length ? auditLogs.slice(0, 8).map(l => [l.action || '', l.user || 'Owner', l.time || '', '', '', '']) : [['Workbook synchronized', 'Owner', new Date().toISOString(), '', '', '']])
    ];

    // 2. Products & Inventory (A:SKU, B:Name, C:Picture, D:Photo URL, E:Category, F:Brand, G:Desc, H:Supplier, I:Buy, J:Sell, K:Opening, L:Current, M:Min, N:Status, O:Value, P:Profit/Unit, Q:Branch)
    const productsTab = [
      [
        'SKU', 'Product Name', 'Product Picture', 'Photo URL', 'Category', 'Brand Name', 'Description',
        'Supplier Name', `Purchase Price (${cur})`, `Selling Price (${cur})`,
        'Opening Stock', 'Current Stock', 'Min Stock Alert', 'Stock Status',
        `Total Stock Value (${cur})`, `Expected Profit / Unit (${cur})`, 'Branch'
      ],
      ...prods.map((p, idx) => {
        const r = idx + 2;
        const qty = Object.values(p.branchStock || {}).reduce((a, b) => a + Number(b || 0), 0);
        const brNames = Object.keys(p.branchStock || {}).map(bid => (branches.find(b => b.id === bid)?.name || bid)).join(', ');
        const photoUrl = toPublicImageUrl(p.image);
        const picFormula = photoUrl ? `=IF(D${r}="","",IMAGE(D${r}, 1))` : (p.image ? 'App Photo' : '');
        return [
          p.sku, p.name, picFormula, photoUrl, p.category || 'General', p.brand || '247 Studio', p.description || '',
          p.supplierName || '', Number(p.purchasePrice || 0), Number(p.sellingPrice || 0),
          Number(p.openingStock !== undefined ? p.openingStock : qty), qty, Number(p.lowStockAlert || 5),
          `=IF(L${r}<=0,"Out of Stock",IF(L${r}<=M${r},"Low Stock","In Stock"))`,
          `=L${r}*I${r}`, `=J${r}-I${r}`, brNames || 'Main Store'
        ];
      })
    ];

    // 3. Sales (A:SKU, B:Picture, C:DateTime, D:Name, E:Desc, F:Qty, G:UnitPrice, H:Total, I:Channel, J:Method, K:Status, L:Branch, M:By, N:Customer, O:COGS, P:Profit, Q:Invoice#)
    const salesTab = [
      [
        'SKU', 'Product Picture', 'Sales Date & Time', 'Product Name', 'Descriptions',
        'Qty Sold', `Final Unit Price (${cur})`, `Total Sales Amount (${cur})`, 'Sales Channel',
        'Payment Method', 'Payment Status', 'Branch', 'Recorded By', 'Customer Name',
        `COGS (${cur})`, `Gross Profit (${cur})`, 'Sales Invoice #'
      ]
    ];
    sales.forEach((s, sIdx) => {
      const br = branches.find(b => b.id === s.branchId);
      const items = Array.isArray(s.items) && s.items.length ? s.items : [{ sku: '-', name: 'Sale', qty: 1, unitCost: 0, unitPrice: s.totalAmount }];
      items.forEach((it, idx) => {
        const r = salesTab.length + 1;
        const prod = prods.find(p => String(p.sku) === String(it.sku));
        const qty = Number(it.qty || 1);
        const unitSell = Number(it.unitPrice || 0) > 0 ? Number(it.unitPrice) : Number((prod && prod.sellingPrice) || 0);
        const unitCost = Number(it.unitCost || 0) > 0 ? Number(it.unitCost) : Number((prod && prod.purchasePrice) || 0);
        const totalAmt = idx === 0 && Number(s.totalAmount || 0) > 0 ? Number(s.totalAmount) : Math.max(0, qty * unitSell);
        const cogs = qty * unitCost;
        const picFormula = `=IF(D${r}="","",IFERROR(INDEX('Products & Inventory'!$C$2:$C$1000,MATCH(A${r},'Products & Inventory'!$A$2:$A$1000,0)),""))`;
        salesTab.push([
          it.sku || '', picFormula, `${s.date || ''} ${s.time || ''}`.trim(),
          it.name || (prod ? prod.name : ''), (prod && prod.description) || '',
          qty, unitSell, totalAmt, s.channel || 'Offline', s.method || 'Cash', s.status || 'Paid',
          br ? br.name : (s.branchId || 'Main Store'), s.salesperson || '', s.customerName || 'Walk-in Customer',
          cogs, `=H${r}-O${r}`, s.id || `INV-${1000 + sIdx}`
        ]);
      });
    });

    // 4. Expenses (A:Date, B:Category, C:Description, D:Amount, E:Method, F:Branch, G:Receipt Pic, H:URL, I:By, J:ID)
    const expensesTab = [
      ['Date', 'Expense Category', 'Description', `Amount (${cur})`, 'Payment Method', 'Branch / Location', 'Receipt Picture', 'Receipt Photo URL', 'Recorded By', 'Expense ID'],
      ...expenses.map((e, idx) => {
        const r = idx + 2;
        const br = branches.find(b => b.id === e.branchId);
        const recUrl = toPublicImageUrl(e.photoUrl);
        const recFormula = recUrl ? `=IMAGE(H${r}, 1)` : (e.photoUrl ? 'App Photo' : '');
        return [
          e.date || '', e.category || 'Operations', e.description || '', Number(e.amount || 0),
          e.method || 'Cash', br ? br.name : (e.branchId || 'Main Store'),
          recFormula, recUrl, e.recordedBy || '', e.id || ''
        ];
      })
    ];

    // 5. Purchases (A:Date, B:Invoice#, C:Supplier, D:SKU, E:Product, F:Qty, G:UnitCost, H:Total, I:Status, J:Method, K:Branch, L:Notes)
    const purchasesTab = [
      ['Purchase Date', 'Purchase Invoice #', 'Supplier Name', 'SKU', 'Product Name', 'Qty Purchased', `Unit Purchase Price (${cur})`, `Total Purchase Amount (${cur})`, 'Payment Status', 'Payment Method', 'Branch', 'Notes'],
      ...purchases.map(p => {
        const br = branches.find(b => b.id === p.branchId);
        return [
          p.date || '', p.id || '', p.supplierName || p.supplierId || '', p.sku || '',
          p.productName || p.sku || '', Number(p.qty || 0), Number(p.unitCost || 0),
          Number(p.totalCost || 0), p.status || 'Paid', p.method || 'Cash',
          br ? br.name : (p.branchId || 'Main Store'), p.notes || ''
        ];
      })
    ];

    // 6. Reports & Accounts
    const reportsTab = [
      [`${bizName} — REPORTS, BRANCHES & CONTACTS`, '', '', '', '', '', ''],
      [],
      ['BRANCHES & CASH BALANCES', '', '', '', '', '', ''],
      ['Branch ID', 'Branch Name', 'Location', 'Manager', 'Stock Units', `Sales (${cur})`, `Cash Balance (${cur})`],
      ...branches.map(b => {
        const bStock = prods.reduce((sum, p) => sum + Number((p.branchStock && p.branchStock[b.id]) || 0), 0);
        const bRev = sales.filter(s => s.branchId === b.id).reduce((sum, s) => sum + Number(s.totalAmount || 0), 0);
        return [b.id, b.name, b.location || '', b.manager || '', bStock, bRev, Number(b.cashBalance || 0)];
      }),
      [],
      ['CUSTOMERS & SUPPLIERS', '', '', '', '', '', ''],
      ['Type', 'ID', 'Name', 'Contact Info', 'Orders / POs', `Total (${cur})`, `Outstanding (${cur})`],
      ...customers.map(c => {
        const cSales = sales.filter(s => s.customerId === c.id);
        const tot = cSales.reduce((sum, s) => sum + Number(s.totalAmount || 0), 0);
        const paid = cSales.reduce((sum, s) => sum + Number(s.amountPaid || 0), 0);
        return ['Customer', c.id, c.name, `${c.phone || ''} ${c.email || ''}`.trim(), cSales.length, tot, Math.max(0, tot - paid)];
      }),
      ...suppliers.map(sup => {
        const sPo = purchases.filter(p => p.supplierId === sup.id);
        const tot = sPo.reduce((sum, p) => sum + Number(p.totalCost || 0), 0);
        const paid = sPo.reduce((sum, p) => sum + Number(p.amountPaid || 0), 0);
        return ['Supplier', sup.id, sup.name, `${sup.contact || ''} ${sup.phone || ''}`.trim(), sPo.length, tot, Math.max(0, tot - paid)];
      }),
      [],
      ['BUSINESS SETTINGS', '', '', '', '', '', ''],
      ['Setting', 'Value', '', '', '', '', ''],
      ['Business Name', cfg.businessName || '24buy7.org', '', '', '', '', ''],
      ['Currency', cur, '', '', '', '', ''],
      ['Admin Email', safeEmail || '', '', '', '', '', ''],
      ['Phone', cfg.phone || '', '', '', '', '', ''],
      ['Address', cfg.address || '', '', '', '', '', '']
    ];

    // 7. Data Calc (Dropdown Reference Lists — clean template for all users)
    const prodCats = [...new Set(['Watches', 'Sunglasses & Optical', 'Vape', 'Fragrances', 'Accessories', 'Jewelry', 'Electronics', ...prods.map(p => p.category).filter(Boolean)])];
    const expCats = ['Service', 'Office Assets', 'Rent & Utilities', 'Marketing & Ads', 'Shipping & Delivery', 'Packaging', 'Transportation', 'Employee Payments', 'Miscellaneous'];
    const payMethods = ['Cash', 'Card', 'Bank Transfer', 'Online Payment', 'Credit'];
    const brNamesList = branches.length ? branches.map(b => b.name) : ['Main Store'];
    const channels = ['Offline', 'Online', 'Live Commerce', 'Wholesale'];
    const statuses = ['Paid', 'Partial', 'Pending', 'Unpaid', 'Refunded'];
    const maxLen = Math.max(prodCats.length, expCats.length, payMethods.length, brNamesList.length, channels.length, statuses.length);
    const dataCalcTab = [
      ['Product Categories', 'Expense Categories', 'Payment Methods', 'Branches / Locations', 'Sales Channels', 'Payment Statuses']
    ];
    for (let i = 0; i < maxLen; i++) {
      dataCalcTab.push([
        prodCats[i] || '', expCats[i] || '', payMethods[i] || '',
        brNamesList[i] || '', channels[i] || '', statuses[i] || ''
      ]);
    }

    return {
      'Dashboard': dashboard,
      'Products & Inventory': productsTab,
      'Sales': salesTab,
      'Expenses': expensesTab,
      'Purchases': purchasesTab,
      'Reports & Accounts': reportsTab,
      'Data Calc': dataCalcTab
    };
  };

  // --- Styled OOXML .xlsx Generator ---
  function buildStylesXml() {
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="2">
    <numFmt numFmtId="164" formatCode="#,##0.00"/>
    <numFmt numFmtId="165" formatCode="#,##0"/>
  </numFmts>
  <fonts count="8">
    <font><sz val="10"/><color rgb="FF1E293B"/><name val="Calibri"/></font>
    <font><b/><sz val="16"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><sz val="10"/><color rgb="FFCBD5E1"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FF0F172A"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FFF8FAFC"/><name val="Calibri"/></font>
    <font><b/><sz val="9"/><color rgb="FF475569"/><name val="Calibri"/></font>
    <font><b/><sz val="13"/><color rgb="FF0F172A"/><name val="Calibri"/></font>
    <font><b/><sz val="13"/><color rgb="FF065F46"/><name val="Calibri"/></font>
  </fonts>
  <fills count="8">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF0F172A"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1E293B"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFE2E8F0"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF8FAFC"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFECFDF5"/></patternFill></fill>
  </fills>
  <borders count="4">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFE2E8F0"/></left>
      <right style="thin"><color rgb="FFE2E8F0"/></right>
      <top style="thin"><color rgb="FFE2E8F0"/></top>
      <bottom style="thin"><color rgb="FFE2E8F0"/></bottom>
    </border>
    <border>
      <left style="thin"><color rgb="FFCBD5E1"/></left>
      <right style="thin"><color rgb="FFCBD5E1"/></right>
      <top style="thin"><color rgb="FFCBD5E1"/></top>
      <bottom style="medium"><color rgb="FFCBD5E1"/></bottom>
    </border>
    <border>
      <bottom style="medium"><color rgb="FFE5A122"/></bottom>
    </border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="15">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" horizontal="left"/></xf>
    <xf numFmtId="0" fontId="2" fillId="2" borderId="3" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" horizontal="left"/></xf>
    <xf numFmtId="0" fontId="3" fillId="4" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" horizontal="left"/></xf>
    <xf numFmtId="0" fontId="4" fillId="3" borderId="3" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" horizontal="left" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="5" fillId="5" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" horizontal="center" wrapText="1"/></xf>
    <xf numFmtId="164" fontId="6" fillId="0" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" horizontal="center"/></xf>
    <xf numFmtId="165" fontId="6" fillId="0" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" horizontal="center"/></xf>
    <xf numFmtId="164" fontId="7" fillId="7" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" horizontal="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center" horizontal="left"/></xf>
    <xf numFmtId="0" fontId="0" fillId="6" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" horizontal="left"/></xf>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" horizontal="right"/></xf>
    <xf numFmtId="164" fontId="0" fillId="6" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" horizontal="right"/></xf>
    <xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" horizontal="right"/></xf>
    <xf numFmtId="165" fontId="0" fillId="6" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" horizontal="right"/></xf>
  </cellXfs>
</styleSheet>`;
  }

  function cellStyleFor(tabName, rIdx, cIdx, val, rows) {
    if (tabName === 'Dashboard') {
      if (rIdx === 0) return 1;
      if (rIdx === 1) return 2;
      if (rIdx === 3) return 5;
      if (rIdx === 4) return (cIdx === 1 || cIdx === 2) ? 8 : 6;
      const firstCell = String((rows[rIdx] && rows[rIdx][0]) || '');
      if (['MONTHLY FINANCIAL SUMMARY', 'Branch Name', 'Action / Update'].includes(firstCell)) return 4;
      if (['BRANCH PERFORMANCE SUMMARY', 'RECENT BUSINESS ACTIVITY'].includes(firstCell)) return 3;
      const isOdd = rIdx % 2 === 1;
      if (typeof val === 'number' || String(val || '').startsWith('=')) {
        if (rIdx >= 7 && rIdx <= 13 && cIdx === 4) return isOdd ? 14 : 13;
        return isOdd ? 12 : 11;
      }
      return isOdd ? 10 : 9;
    }

    if (tabName === 'Reports & Accounts') {
      if (rIdx === 0) return 1;
      const firstCell = String((rows[rIdx] && rows[rIdx][0]) || '');
      if (['BRANCHES & CASH BALANCES', 'CUSTOMERS & SUPPLIERS', 'BUSINESS SETTINGS'].includes(firstCell)) return 3;
      if (['Branch ID', 'Type', 'Setting'].includes(firstCell)) return 4;
      const isOdd = rIdx % 2 === 1;
      if (typeof val === 'number') return isOdd ? 12 : 11;
      return isOdd ? 10 : 9;
    }

    if (rIdx === 0) return 4;
    const isOdd = rIdx % 2 === 1;
    const sVal = String(val === null || val === undefined ? '' : val);
    if (typeof val === 'number' || sVal.startsWith('=')) {
      if ((tabName === 'Products & Inventory' && (cIdx === 10 || cIdx === 11 || cIdx === 12)) ||
          (tabName === 'Sales' && cIdx === 5) ||
          (tabName === 'Purchases' && cIdx === 5)) {
        return isOdd ? 14 : 13;
      }
      return isOdd ? 12 : 11;
    }
    return isOdd ? 10 : 9;
  }

  function computeColWidths(rows) {
    const maxCols = rows.reduce((m, r) => Math.max(m, r ? r.length : 0), 1);
    const widths = new Array(maxCols).fill(14);
    rows.forEach((r, rIdx) => {
      if (!r || rIdx === 0 || rIdx === 1) return;
      r.forEach((val, cIdx) => {
        const s = String(val === null || val === undefined ? '' : val);
        if (s.startsWith('=')) { widths[cIdx] = Math.max(widths[cIdx], 18); return; }
        widths[cIdx] = Math.min(36, Math.max(widths[cIdx], s.length + 4));
      });
    });
    return widths;
  }

  window.downloadExcelWorkbook = function() {
    const st = getErp();
    const tables = window.buildWorkbookTables(st);
    const names = Object.keys(tables);
    const entries = [];

    entries.push({
      name: '[Content_Types].xml',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${names.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('\n  ')}
</Types>`
    });

    entries.push({
      name: '_rels/.rels',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
    });

    entries.push({
      name: 'xl/_rels/workbook.xml.rels',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${names.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('\n  ')}
  <Relationship Id="rId${names.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
    });

    entries.push({ name: 'xl/styles.xml', data: buildStylesXml() });

    entries.push({
      name: 'xl/workbook.xml',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    ${names.map((n, i) => `<sheet name="${xmlEsc(n.slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('\n    ')}
  </sheets>
</workbook>`
    });

    names.forEach((n, idx) => {
      const rows = tables[n];
      const widths = computeColWidths(rows);
      const isDataTab = n !== 'Dashboard' && n !== 'Reports & Accounts';
      const maxColRef = colLetter(Math.max(0, widths.length - 1));
      const merges = [];
      if (n === 'Dashboard') {
        merges.push('A1:F1', 'A2:F2');
        rows.forEach((r, rIdx) => {
          const first = String((r && r[0]) || '');
          if (['BRANCH PERFORMANCE SUMMARY', 'RECENT BUSINESS ACTIVITY'].includes(first)) {
            merges.push(`A${rIdx + 1}:F${rIdx + 1}`);
          }
        });
      } else if (n === 'Reports & Accounts') {
        merges.push('A1:G1');
        rows.forEach((r, rIdx) => {
          const first = String((r && r[0]) || '');
          if (['BRANCHES & CASH BALANCES', 'CUSTOMERS & SUPPLIERS', 'BUSINESS SETTINGS'].includes(first)) {
            merges.push(`A${rIdx + 1}:G${rIdx + 1}`);
          }
        });
      }

      const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetViews><sheetView workbookViewId="0"${isDataTab ? '><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView>' : '/>'}</sheetViews>
  <cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>
  <sheetData>
    ${rows.map((r, rIdx) => {
      if (!r || !r.length) return `<row r="${rIdx + 1}" ht="12" customHeight="1"/>`;
      let ht = 22;
      if ((n === 'Dashboard' || n === 'Reports & Accounts') && rIdx === 0) ht = 32;
      else if (n === 'Dashboard' && rIdx === 4) ht = 28;
      else if ((n === 'Products & Inventory' || n === 'Expenses') && rIdx > 0) ht = 34;
      else if (rIdx === 0) ht = 26;
      return `<row r="${rIdx + 1}" ht="${ht}" customHeight="1">${r.map((val, cIdx) => {
        const ref = `${colLetter(cIdx)}${rIdx + 1}`;
        const styleId = cellStyleFor(n, rIdx, cIdx, val, rows);
        if (typeof val === 'number' && !Number.isNaN(val)) {
          return `<c r="${ref}" s="${styleId}"><v>${val}</v></c>`;
        }
        const s = String(val === null || val === undefined ? '' : val);
        if (s.startsWith('=')) {
          return `<c r="${ref}" s="${styleId}"><f>${xmlEsc(s.slice(1))}</f></c>`;
        }
        return `<c r="${ref}" s="${styleId}" t="inlineStr"><is><t>${xmlEsc(s)}</t></is></c>`;
      }).join('')}</row>`;
    }).join('\n    ')}
  </sheetData>
  ${merges.length ? `<mergeCells count="${merges.length}">${merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}
  ${isDataTab && rows.length > 1 ? `<autoFilter ref="A1:${maxColRef}${rows.length}"/>` : ''}
  <pageSetup paperSize="9" orientation="${n === 'Dashboard' ? 'portrait' : 'landscape'}"/>
</worksheet>`;
      entries.push({ name: `xl/worksheets/sheet${idx + 1}.xml`, data: sheetXml });
    });

    const blob = buildZip(entries);
    const biz = ((st && st.settings && st.settings.businessName) || '24buy7').toLowerCase().replace(/[^a-z0-9]+/g, '_');
    const fn = `${biz}_workbook_${new Date().toISOString().slice(0, 10)}.xlsx`;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = fn;
    document.body.appendChild(a); a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 1000);
    if (window.showToast) window.showToast(`Downloaded ${fn} (7 styled tabs)`);
  };

  // --- Shared Bidirectional Merge Helper (Google Sheets Pull & .xlsx Import) ---
  function resolveBranchId(st, branchLabel) {
    const branches = st.branches || [];
    const defaultBr = (branches[0] && branches[0].id) || 'BR-01';
    if (!branchLabel) return defaultBr;
    const low = String(branchLabel).toLowerCase();
    const match = branches.find(b => b.id.toLowerCase() === low || low.includes((b.name || '').toLowerCase()));
    return match ? match.id : defaultBr;
  }

  function normSkuVal(v) {
    return String(v === null || v === undefined ? '' : v).trim().replace(/\.0$/, '');
  }

  function mergeWorkbookRowsIntoErp(st, { prodRows = [], expRows = [], saleRows = [], purRows = [], exactMode = false }) {
    let added = 0, updated = 0;

    // Preserve any custom uploaded product images before exactMode rebuild
    const prevImgBySku = new Map();
    const prevImgByName = new Map();
    (st.products || []).forEach(p => {
      if (p && p.image && !String(p.image).includes('app_icon_512x512')) {
        prevImgBySku.set(normSkuVal(p.sku), p.image);
        if (p.name) prevImgByName.set(String(p.name).trim().toLowerCase(), p.image);
      }
    });

    if (exactMode) {
      if (prodRows.length) st.products = [];
      if (saleRows.length) st.sales = [];
      if (expRows.length) st.expenses = [];
      if (purRows.length) st.purchases = [];
    }

    // 1. Products & Inventory (A:SKU, B:Name, C:Picture, D:Photo URL, E:Cat, F:Brand, G:Desc, H:Supp, I:Buy, J:Sell, K:Open, L:Curr, M:Min, Q:Branch)
    prodRows.forEach(r => {
      const sku = normSkuVal(r[0]);
      const name = String(r[1] || '').trim();
      if (!sku || !name || sku === 'SKU') return;
      const photoUrl = String(r[3] || '').trim();
      const cat = String(r[4] || 'General').trim();
      const brand = String(r[5] || '').trim();
      const desc = String(r[6] || '').trim();
      const supp = String(r[7] || '').trim();
      const cost = Number(r[8] || 0);
      const sell = Number(r[9] || 0);
      const qty = r[11] !== undefined && r[11] !== '' && !String(r[11]).startsWith('=') ? Number(r[11]) : Number(r[10] || 0);
      const minAlert = Number(r[12] || 5);
      const targetBr = resolveBranchId(st, r[16]);
      const nameLow = name.toLowerCase();
      const existing = (st.products || []).find(p =>
        normSkuVal(p.sku) === sku ||
        (p.name && String(p.name).trim().toLowerCase() === nameLow)
      );
      if (!existing) {
        const preservedImg = photoUrl || prevImgBySku.get(sku) || prevImgByName.get(nameLow) || '';
        st.products.push({
          sku, name, category: cat, brand: brand || '247 Studio', description: desc,
          image: preservedImg, supplierName: supp,
          purchasePrice: cost, sellingPrice: sell, wholesalePrice: sell,
          openingStock: Number(r[10] || qty),
          lowStockAlert: minAlert, status: 'Active',
          branchStock: { [targetBr]: qty }, totalPurchased: Number(r[10] || qty), totalSold: 0,
          createdAt: window.nowStr ? window.nowStr() : new Date().toISOString()
        });
        added++;
      } else {
        let changed = false;
        if (existing.name !== name) { existing.name = name; changed = true; }
        if (Number(existing.purchasePrice) !== cost) { existing.purchasePrice = cost; changed = true; }
        if (Number(existing.sellingPrice) !== sell) { existing.sellingPrice = sell; changed = true; }
        if (cat && existing.category !== cat) { existing.category = cat; changed = true; }
        if (photoUrl && photoUrl !== existing.image) { existing.image = photoUrl; changed = true; }
        if (desc && existing.description !== desc) { existing.description = desc; changed = true; }
        if (!Number.isNaN(qty) && r[11] !== undefined && r[11] !== '' && !String(r[11]).startsWith('=')) {
          const curTotal = Object.values(existing.branchStock || {}).reduce((a, b) => a + Number(b || 0), 0);
          if (curTotal !== qty) {
            if (!existing.branchStock) existing.branchStock = {};
            existing.branchStock[targetBr] = qty;
            changed = true;
          }
        }
        if (changed) {
          existing.updatedAt = window.nowStr ? window.nowStr() : new Date().toISOString();
          updated++;
        }
      }
    });

    // 2. Sales (A:SKU, C:DateTime, D:Name, F:Qty, G:UnitPrice, H:Total, I:Channel, J:Method, K:Status, L:Branch, M:By, N:Customer, O:COGS, P:Profit, Q:Invoice#)
    const seenInv = new Set();
    const realSaleKeys = new Set();
    saleRows.forEach((r, idx) => {
      const rawSku = normSkuVal(r[0]);
      const prodName = String(r[3] || '').trim();
      const qty = Number(r[5] || 0);
      const unitSell = Number(r[6] || 0);
      const total = Number(r[7] || 0);
      if ((!rawSku && !prodName) || rawSku === 'SKU' || qty <= 0) return;

      const prod = (st.products || []).find(p =>
        (rawSku && normSkuVal(p.sku) === rawSku) ||
        (prodName && p.name && String(p.name).trim().toLowerCase() === prodName.toLowerCase())
      );
      const sku = rawSku || (prod ? normSkuVal(prod.sku) : 'ITEM');

      // Read Invoice # from Column Q (index 16) with fallback to legacy Column R (index 17)
      const rawInv = String(r[16] || r[17] || '').trim();
      let invNo = rawInv || `INV-ROW-${idx + 2}`;
      if (seenInv.has(invNo)) invNo = `${invNo}-R${idx + 2}`;
      seenInv.add(invNo);

      const brId = resolveBranchId(st, r[11]);
      const dateStr = parseSheetDate(r[2]) || (window.todayDate ? window.todayDate() : new Date().toISOString().slice(0, 10));
      const dayOnly = dateStr.slice(0, 10);
      const status = String(r[10] || 'Paid').trim();
      const unitCost = Number(r[14] || 0) > 0 ? Number(r[14]) / qty : (prod ? Number(prod.purchasePrice || 0) : 0);

      if (rawInv) realSaleKeys.add(`${dayOnly}|${qty}|${total}`);

      const existing = (st.sales || []).find(s => s.id === invNo);
      if (!existing) {
        st.sales.push({
          id: invNo,
          date: dayOnly,
          time: dateStr.slice(11, 16) || '',
          customerName: r[13] || 'Walk-in Customer',
          items: [{ sku, name: prodName || (prod ? prod.name : sku), qty, unitCost, unitPrice: unitSell || (total / qty) }],
          discount: 0,
          totalAmount: total,
          amountPaid: status.toLowerCase() === 'unpaid' ? 0 : total,
          channel: r[8] || 'Offline',
          method: r[9] || 'Cash',
          status,
          branchId: brId,
          salesperson: r[12] || 'Google Sheets'
        });
        added++;
      } else {
        let sChg = false;
        if (Number(existing.totalAmount) !== total) { existing.totalAmount = total; sChg = true; }
        if (existing.status !== status) { existing.status = status; sChg = true; }
        if (status.toLowerCase() === 'paid' && Number(existing.amountPaid) !== total) { existing.amountPaid = total; sChg = true; }
        if (existing.items && existing.items[0] && Math.abs(Number(existing.items[0].unitCost || 0) - unitCost) > 0.001) {
          existing.items[0].unitCost = unitCost;
          sChg = true;
        }
        if (sChg) updated++;
      }
    });

    // Clean up any legacy INV-SH-* duplicate rows created before column Q fix
    if (!exactMode && realSaleKeys.size > 0 && Array.isArray(st.sales)) {
      const beforeLen = st.sales.length;
      st.sales = st.sales.filter(s => {
        if (!s || !String(s.id || '').startsWith('INV-SH-')) return true;
        const q = (s.items || []).reduce((sum, i) => sum + Number(i.qty || 1), 0);
        const key = `${String(s.date || '').slice(0, 10)}|${q}|${Number(s.totalAmount || 0)}`;
        return !realSaleKeys.has(key);
      });
      if (st.sales.length < beforeLen) updated += (beforeLen - st.sales.length);
    }

    // 3. Expenses (A:Date, B:Category, C:Description, D:Amount, E:Method, F:Branch, H:URL, I:By, J:ID)
    expRows.forEach(r => {
      const desc = String(r[2] || '').trim();
      const amt = Number(r[3] || 0);
      const dt = parseSheetDate(r[0]) || (window.todayDate ? window.todayDate() : new Date().toISOString().slice(0, 10));
      const id = String(r[9] || '').trim() || `EXP-SH-${dt.slice(0, 10)}-${desc.slice(0, 10).replace(/\W+/g, '')}-${amt}`;
      const recUrl = String(r[7] || '').trim();
      if (!desc || amt <= 0 || String(r[0] || '') === 'Date') return;
      const existing = (st.expenses || []).find(e => e.id === id);
      if (!existing) {
        st.expenses.push({
          id, date: dt,
          category: r[1] || 'Operations', description: desc,
          amount: amt, method: r[4] || 'Cash', branchId: resolveBranchId(st, r[5]),
          photoUrl: recUrl || '', recordedBy: r[8] || 'Google Sheets'
        });
        added++;
      } else if (Number(existing.amount) !== amt || (recUrl && existing.photoUrl !== recUrl)) {
        existing.amount = amt;
        if (recUrl) existing.photoUrl = recUrl;
        updated++;
      }
    });

    // 4. Purchases (A:Date, B:Invoice#, C:Supplier, D:SKU, E:Product, F:Qty, G:UnitCost, H:Total, I:Status, J:Method, K:Branch, L:Notes)
    purRows.forEach(r => {
      const id = String(r[1] || '').trim();
      const sku = normSkuVal(r[3]);
      const qty = Number(r[5] || 0);
      if (!id || !sku || qty <= 0 || id === 'Purchase Invoice #') return;
      if (!(st.purchases || []).some(p => p.id === id)) {
        const unitCost = Number(r[6] || 0);
        const totalCost = Number(r[7] || qty * unitCost);
        st.purchases.push({
          id,
          date: parseSheetDate(r[0]) || (window.todayDate ? window.todayDate() : new Date().toISOString().slice(0, 10)),
          supplierName: r[2] || 'Supplier',
          sku,
          productName: r[4] || sku,
          qty,
          unitCost,
          totalCost,
          amountPaid: String(r[8] || '').toLowerCase() === 'unpaid' ? 0 : totalCost,
          status: r[8] || 'Paid',
          method: r[9] || 'Cash',
          branchId: resolveBranchId(st, r[10]),
          notes: r[11] || ''
        });
        added++;
      }
    });

    if (typeof window.applyOwnerSheetPhotos === 'function') {
      const picUpdated = window.applyOwnerSheetPhotos(st, true);
      if (picUpdated > 0) updated += picUpdated;
    }

    if ((added > 0 || updated > 0) && typeof window.reconcileZeroPriceSales === 'function') {
      window.reconcileZeroPriceSales('', true);
    }

    return { added, updated };
  }

  // --- Offline .xlsx Importer (Central-Directory ZIP Parser + Embedded Cell Images) ---
  async function unzipEntries(arrayBuf) {
    const u8 = new Uint8Array(arrayBuf);
    const dv = new DataView(arrayBuf);
    const files = {};
    const media = {};

    // Locate End of Central Directory (EOCD 0x06054b50) to support Google Sheets streaming ZIPs (bit 3 data descriptors)
    let eocdOffset = -1;
    for (let pos = u8.length - 22; pos >= Math.max(0, u8.length - 65558); pos--) {
      if (dv.getUint32(pos, true) === 0x06054b50) { eocdOffset = pos; break; }
    }
    if (eocdOffset < 0) return { files, media };

    const totalEntries = dv.getUint16(eocdOffset + 10, true);
    let cdPos = dv.getUint32(eocdOffset + 16, true);
    const td = new TextDecoder();

    for (let idx = 0; idx < totalEntries && cdPos + 46 <= u8.length; idx++) {
      if (dv.getUint32(cdPos, true) !== 0x02014b50) break;
      const method = dv.getUint16(cdPos + 10, true);
      const compSize = dv.getUint32(cdPos + 20, true);
      const nameLen = dv.getUint16(cdPos + 28, true);
      const extraLen = dv.getUint16(cdPos + 30, true);
      const commentLen = dv.getUint16(cdPos + 32, true);
      const lhOffset = dv.getUint32(cdPos + 42, true);
      const name = td.decode(u8.slice(cdPos + 46, cdPos + 46 + nameLen));
      cdPos += 46 + nameLen + extraLen + commentLen;

      if (lhOffset + 30 > u8.length) continue;
      const lhNameLen = dv.getUint16(lhOffset + 26, true);
      const lhExtraLen = dv.getUint16(lhOffset + 28, true);
      const dataStart = lhOffset + 30 + lhNameLen + lhExtraLen;
      const slice = u8.slice(dataStart, dataStart + compSize);
      const isMedia = name.startsWith('xl/media/');

      if (method === 0) {
        if (isMedia) media[name] = slice;
        else files[name] = td.decode(slice);
      } else if (method === 8 && typeof DecompressionStream !== 'undefined') {
        try {
          const ds = new DecompressionStream('deflate-raw');
          const resp = new Response(new Response(slice).body.pipeThrough(ds));
          if (isMedia) media[name] = new Uint8Array(await resp.arrayBuffer());
          else files[name] = await resp.text();
        } catch (e) {}
      }
    }
    return { files, media };
  }

  async function compressMediaBytesToDataUrl(bytes, fileName) {
    try {
      const mime = /\.png$/i.test(fileName) ? 'image/png' : (/\.webp$/i.test(fileName) ? 'image/webp' : 'image/jpeg');
      const blob = new Blob([bytes], { type: mime });
      if (typeof window.compressImageFile === 'function') {
        return await window.compressImageFile(blob, { maxDim: 320, targetKB: 18 });
      }
      return await new Promise((resolve) => {
        const fr = new FileReader();
        fr.onload = () => resolve(fr.result || '');
        fr.onerror = () => resolve('');
        fr.readAsDataURL(blob);
      });
    } catch (e) {
      return '';
    }
  }

  function extractDrawingRowImageMap(files, sheetIdx) {
    const relsKey = `xl/worksheets/_rels/sheet${sheetIdx}.xml.rels`;
    const sheetRels = files[relsKey];
    let drawingPath = `xl/drawings/drawing${sheetIdx}.xml`;
    if (sheetRels) {
      const m = sheetRels.match(/Target="([^"]*drawings\/drawing\d+\.xml)"/);
      if (m) drawingPath = m[1].replace(/^\.\.\//, 'xl/');
    }
    const drXmlStr = files[drawingPath];
    const drRelsPath = drawingPath.replace('xl/drawings/', 'xl/drawings/_rels/') + '.rels';
    const drRelsStr = files[drRelsPath];
    if (!drXmlStr || !drRelsStr) return {};

    const rMap = {};
    const relDoc = new DOMParser().parseFromString(drRelsStr, 'application/xml');
    relDoc.querySelectorAll('Relationship').forEach(rel => {
      const id = rel.getAttribute('Id');
      const tgt = (rel.getAttribute('Target') || '').replace(/^\.\.\//, 'xl/');
      if (id && tgt) rMap[id] = tgt;
    });

    const rowMap = {};
    const drDoc = new DOMParser().parseFromString(drXmlStr, 'application/xml');
    const anchors = Array.from(drDoc.getElementsByTagName('*')).filter(el => el.localName && el.localName.endsWith('Anchor'));
    anchors.forEach(anchor => {
      let rowNum = 0, rId = '';
      const fromEl = Array.from(anchor.getElementsByTagName('*')).find(el => el.localName === 'from');
      if (fromEl) {
        const rowEl = Array.from(fromEl.getElementsByTagName('*')).find(el => el.localName === 'row');
        if (rowEl && rowEl.textContent) rowNum = parseInt(rowEl.textContent, 10) + 1;
      }
      const blipEl = Array.from(anchor.getElementsByTagName('*')).find(el => el.localName === 'blip');
      if (blipEl) {
        for (const attr of Array.from(blipEl.attributes)) {
          if (attr.localName === 'embed' || attr.name.endsWith(':embed')) rId = attr.value;
        }
      }
      if (rowNum > 1 && rId && rMap[rId]) rowMap[rowNum] = rMap[rId];
    });
    return rowMap;
  }

  function parseSheetXmlRows(xmlStr, sharedStrings) {
    const doc = new DOMParser().parseFromString(xmlStr, 'application/xml');
    const out = [];
    const colToIdx = (ref) => {
      const m = String(ref || '').match(/^([A-Z]+)/);
      if (!m) return 0;
      let idx = 0;
      for (let i = 0; i < m[1].length; i++) idx = idx * 26 + (m[1].charCodeAt(i) - 64);
      return idx - 1;
    };
    doc.querySelectorAll('row').forEach(rowEl => {
      const rNum = parseInt(rowEl.getAttribute('r') || '0', 10);
      const row = [];
      row._excelRow = rNum;
      rowEl.querySelectorAll('c').forEach(c => {
        const cIdx = colToIdx(c.getAttribute('r'));
        const t = c.getAttribute('t');
        const vEl = c.querySelector('v');
        const isEl = c.querySelector('is t');
        let val = '';
        if (isEl) val = isEl.textContent || '';
        else if (vEl) {
          val = vEl.textContent || '';
          if (t === 's') val = sharedStrings[Number(val)] || '';
        }
        row[cIdx] = val;
      });
      if (row.some(x => x !== undefined && x !== '')) out.push(row);
    });
    return out;
  }

  window.importExcelWorkbook = async function(input) {
    const file = input && input.files && input.files[0];
    if (!file) return;
    try {
      let buf;
      try {
        buf = await file.arrayBuffer();
      } catch (readErr) {
        buf = await new Promise((resolve, reject) => {
          const fr = new FileReader();
          fr.onload = () => resolve(fr.result);
          fr.onerror = () => reject(readErr);
          fr.readAsArrayBuffer(file);
        });
      }
      const { files, media } = await unzipEntries(buf);
      if (!files['xl/workbook.xml']) {
        window.showToast('Invalid .xlsx workbook file');
        return;
      }
      const sst = [];
      if (files['xl/sharedStrings.xml']) {
        const sDoc = new DOMParser().parseFromString(files['xl/sharedStrings.xml'], 'application/xml');
        sDoc.querySelectorAll('si').forEach(si => {
          sst.push(Array.from(si.querySelectorAll('t')).map(t => t.textContent || '').join(''));
        });
      }
      const wbDoc = new DOMParser().parseFromString(files['xl/workbook.xml'], 'application/xml');
      const sheetsByName = {};
      const sheetIdxByName = {};
      Array.from(wbDoc.querySelectorAll('sheet')).forEach((s, idx) => {
        const name = s.getAttribute('name') || '';
        const xml = files[`xl/worksheets/sheet${idx + 1}.xml`];
        if (xml) {
          sheetsByName[name] = parseSheetXmlRows(xml, sst);
          sheetIdxByName[name] = idx + 1;
        }
      });

      // Extract embedded Excel cell images for Products & Inventory
      const prodRows = (sheetsByName['Products & Inventory'] || []).slice(1);
      const prodSheetIdx = sheetIdxByName['Products & Inventory'];
      let embeddedPhotos = 0;
      if (prodSheetIdx && Object.keys(media).length > 0) {
        const rowImgMap = extractDrawingRowImageMap(files, prodSheetIdx);
        for (const r of prodRows) {
          const rNum = r._excelRow;
          const mediaPath = rNum ? rowImgMap[rNum] : '';
          if (mediaPath && media[mediaPath] && !String(r[3] || '').trim()) {
            const dataUrl = await compressMediaBytesToDataUrl(media[mediaPath], mediaPath);
            if (dataUrl) {
              r[3] = dataUrl;
              embeddedPhotos++;
            }
          }
        }
      }

      const st = getErp();
      const { added, updated } = mergeWorkbookRowsIntoErp(st, {
        prodRows,
        saleRows: (sheetsByName['Sales'] || []).slice(1),
        expRows: (sheetsByName['Expenses'] || []).slice(1),
        purRows: (sheetsByName['Purchases'] || []).slice(1)
      });
      if (added || updated) {
        if (window.logAudit) window.logAudit(`Imported Excel (.xlsx): ${added} added, ${updated} updated${embeddedPhotos ? ` (${embeddedPhotos} pictures)` : ''}`);
        if (window.saveERP) window.saveERP();
      }
      window.showToast(`Excel Import: ${added} added, ${updated} updated${embeddedPhotos ? ` • ${embeddedPhotos} photos` : ''}`);
      if (window.renderApp) window.renderApp(false);
    } catch (err) {
      const msg = (err && err.message) || 'Unknown error';
      if (/could not be read|permission|NotReadableError/i.test(msg)) {
        window.showToast('Cannot read file — close it in Excel first or copy it to Downloads and try again.');
      } else {
        window.showToast('Excel import failed: ' + msg);
      }
    } finally {
      if (input) input.value = '';
    }
  };

  // --- Google Sheets API v4 & Drive API v3 Operations ---
  async function gsFetch(url, token, opts = {}) {
    const res = await fetch(url, {
      ...opts,
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
        ...(opts.headers || {})
      }
    });
    if (res.status === 401 || res.status === 403) {
      const st = getErp();
      if (st && st.settings) st.settings.googleSheetStatus = 'Authorization Required';
      throw new Error('Google Sheets authorization expired or revoked. Click Reconnect Google Sheets.');
    }
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`Google API (${res.status}): ${txt.slice(0, 140)}`);
    }
    return res.json();
  }

  async function findExistingWorkbook(token, ak, savedId) {
    // Only main owner account auto-links to DEFAULT_MASTER_SHEET_ID; all other users get their own clean empty template
    const tryIds = ak === 'main' ? [savedId, DEFAULT_MASTER_SHEET_ID].filter(Boolean) : [savedId].filter(Boolean);
    for (const id of tryIds) {
      try {
        const f = await gsFetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?fields=id,name,trashed,webViewLink`, token);
        if (f && f.id && !f.trashed) return f;
      } catch (e) {}
    }
    const q = encodeURIComponent(`mimeType='application/vnd.google-apps.spreadsheet' and trashed=false and appProperties has { key='bsAccountKey' and value='${ak}' }`);
    const list = await gsFetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,webViewLink)&pageSize=5`, token);
    return (list.files && list.files[0]) || null;
  }

  async function applyGoogleSheetStyling(token, sheetId, sheetsMeta) {
    const requests = [];
    (sheetsMeta || []).forEach(sh => {
      const sid = sh.properties.sheetId;
      const title = sh.properties.title;
      if (title === 'Dashboard') {
        requests.push(
          { mergeCells: { range: { sheetId: sid, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: 6 }, mergeType: 'MERGE_ALL' } },
          { mergeCells: { range: { sheetId: sid, startRowIndex: 1, endRowIndex: 2, startColumnIndex: 0, endColumnIndex: 6 }, mergeType: 'MERGE_ALL' } },
          {
            repeatCell: {
              range: { sheetId: sid, startRowIndex: 0, endRowIndex: 2, startColumnIndex: 0, endColumnIndex: 6 },
              cell: { userEnteredFormat: { backgroundColor: { red: 0.06, green: 0.09, blue: 0.16 }, textFormat: { foregroundColor: { red: 1, green: 1, blue: 1 }, bold: true, fontSize: 13 } } },
              fields: 'userEnteredFormat(backgroundColor,textFormat)'
            }
          }
        );
      } else {
        requests.push({
          repeatCell: {
            range: { sheetId: sid, startRowIndex: 0, endRowIndex: 1 },
            cell: { userEnteredFormat: { backgroundColor: { red: 0.12, green: 0.16, blue: 0.23 }, textFormat: { foregroundColor: { red: 0.98, green: 0.98, blue: 0.99 }, bold: true } } },
            fields: 'userEnteredFormat(backgroundColor,textFormat)'
          }
        });
      }
      requests.push({ autoResizeDimensions: { dimensions: { sheetId: sid, dimension: 'COLUMNS', startIndex: 0, endIndex: 18 } } });
    });
    if (requests.length) {
      await gsFetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}:batchUpdate`, token, {
        method: 'POST',
        body: JSON.stringify({ requests })
      }).catch(() => {});
    }
  }

  async function createWorkbookInDrive(token, state, ak) {
    const title = `24buy7.org — ${(state.settings && state.settings.businessName) || 'Business Workbook'}`;
    const created = await gsFetch('https://sheets.googleapis.com/v4/spreadsheets', token, {
      method: 'POST',
      body: JSON.stringify({
        properties: { title, locale: 'en_US', timeZone: 'Asia/Dubai' },
        sheets: SHEET_TABS.map((t, i) => ({
          properties: {
            title: t,
            tabColor: i === 0 ? { red: 0.06, green: 0.09, blue: 0.16 } : { red: 0.90, green: 0.63, blue: 0.13 },
            gridProperties: { frozenRowCount: t === 'Dashboard' || t === 'Reports & Accounts' ? 0 : 1 }
          }
        }))
      })
    });
    const sheetId = created.spreadsheetId;
    await gsFetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(sheetId)}?fields=id,name,webViewLink`, token, {
      method: 'PATCH',
      body: JSON.stringify({ appProperties: { app: '24buyseven', bsAccountKey: ak } })
    }).catch(() => {});
    await applyGoogleSheetStyling(token, sheetId, created.sheets);
    return { id: sheetId, name: title, webViewLink: created.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${sheetId}` };
  }

  async function ensureSheetTabsExist(token, sheetId) {
    const meta = await gsFetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}?fields=sheets.properties`, token);
    const existing = (meta.sheets || []).map(s => s.properties.title);
    const missing = SHEET_TABS.filter(t => !existing.includes(t));
    if (missing.length) {
      await gsFetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}:batchUpdate`, token, {
        method: 'POST',
        body: JSON.stringify({
          requests: missing.map(t => ({
            addSheet: { properties: { title: t, gridProperties: { frozenRowCount: t === 'Dashboard' || t === 'Reports & Accounts' ? 0 : 1 } } }
          }))
        })
      }).catch(() => {});
    }
  }

  window.startSheetsAutoSync = function() {
    clearInterval(_sheetsPollTimer);
    _sheetsPollTimer = setInterval(() => {
      if (document.visibilityState !== 'visible' || navigator.onLine === false) return;
      const st = getErp();
      if (!st || !st.settings || (!st.settings.googleSheetId && !st.settings.sheetsWebhookUrl)) return;
      const webhook = (st.settings.sheetsWebhookUrl || '').trim();
      const tok = window.getGoogleSheetsAccessToken ? window.getGoogleSheetsAccessToken() : '';
      if (!webhook && !tok) {
        window.pullFromGoogleSheets(true);
        return;
      }
      if (Number(st.settings.googleSheetPending || 0) > 0) {
        window.pushToGoogleSheets(true);
      } else {
        window.pullFromGoogleSheets(true);
      }
    }, 20000);
  };

  if (!window._gsLifecycleBound) {
    window._gsLifecycleBound = true;
    window.addEventListener('online', () => {
      const st = getErp();
      if (st && st.settings && (st.settings.googleSheetId || st.settings.sheetsWebhookUrl)) {
        if (Number(st.settings.googleSheetPending || 0) > 0) window.pushToGoogleSheets(true);
        else window.pullFromGoogleSheets(true);
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        const st = getErp();
        if (st && st.settings && (st.settings.googleSheetId || st.settings.sheetsWebhookUrl)) {
          window.pullFromGoogleSheets(true);
        }
      }
    });
  }

  window.autoEnsureGoogleSheets = async function() {
    if (_autoProvisionRunning) return;
    const st = getErp();
    if (!st || !st.settings) return;
    if (st.settings.sheetsWebhookUrl) {
      window.startSheetsAutoSync();
      window.pullFromGoogleSheets(true);
      return;
    }
    if (st.settings.googleSheetId) {
      window.startSheetsAutoSync();
    }
    const token = window.getGoogleSheetsAccessToken ? window.getGoogleSheetsAccessToken() : '';
    if (!token) return;
    const ak = resolveAk();
    _autoProvisionRunning = true;
    try {
      let file = await findExistingWorkbook(token, ak, st.settings.googleSheetId);
      let isNew = false;
      if (!file) {
        file = await createWorkbookInDrive(token, st, ak);
        isNew = true;
      }
      const changed = st.settings.googleSheetId !== file.id;
      st.settings.googleSheetId = file.id;
      st.settings.googleSheetName = file.name;
      st.settings.googleSheetUrl = file.webViewLink || `https://docs.google.com/spreadsheets/d/${file.id}`;
      const u = window.currentUser ? window.currentUser() : null;
      if (u && u.email) st.settings.googleSheetEmail = u.email;
      await window.pullFromGoogleSheets(true);
      await window.pushToGoogleSheets(true);
      window.startSheetsAutoSync();
      if (isNew || changed) {
        if (window.logAudit) window.logAudit(`${isNew ? 'Auto-created' : 'Auto-linked'} Google Sheets workbook (${file.name})`);
        if (window.saveERP) window.saveERP();
        if (isNew && window.showToast) window.showToast(`Created Google Sheet: ${file.name}`);
      }
    } catch (err) {
      st.settings.googleSheetError = err.message || 'Auto-sync note';
    } finally {
      _autoProvisionRunning = false;
    }
  };

  window.connectAndProvisionGoogleSheets = async function() {
    if (!window.authorizeGoogleSheets) {
      window.showToast('Google authorization requires live Firebase Hosting.');
      return;
    }
    const st = getErp();
    const ak = resolveAk();
    try {
      st.settings.googleSheetStatus = 'Synchronizing';
      if (window.renderApp) window.renderApp(false);
      const authRes = await window.authorizeGoogleSheets();
      const token = authRes.accessToken;
      let file = await findExistingWorkbook(token, ak, st.settings.googleSheetId);
      let isNew = false;
      if (!file) {
        file = await createWorkbookInDrive(token, st, ak);
        isNew = true;
      }
      st.settings.googleSheetId = file.id;
      st.settings.googleSheetName = file.name;
      st.settings.googleSheetUrl = file.webViewLink || `https://docs.google.com/spreadsheets/d/${file.id}`;
      st.settings.googleSheetEmail = authRes.email;
      st.settings.googleSheetStatus = 'Synchronizing';
      await window.pullFromGoogleSheets(true);
      await window.pushToGoogleSheets(true);
      window.startSheetsAutoSync();
      if (window.logAudit) window.logAudit(`${isNew ? 'Created' : 'Connected'} Google Sheets workbook (${file.name})`);
      if (window.saveERP) window.saveERP();
      window.showToast(isNew ? 'Created 6-tab Google Sheets workbook & synced!' : `Connected & synced: ${file.name}`);
      if (window.renderApp) window.renderApp(false);
    } catch (err) {
      st.settings.googleSheetStatus = 'Error';
      st.settings.googleSheetError = err.message || 'Authorization failed';
      window.showToast(st.settings.googleSheetError);
      if (window.renderApp) window.renderApp(false);
    }
  };

  window.pushToGoogleSheets = async function(immediate = false) {
    const st = getErp();
    if (!st || !st.settings || (!st.settings.googleSheetId && !st.settings.sheetsWebhookUrl)) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      st.settings.googleSheetPending = Number(st.settings.googleSheetPending || 0) + 1;
      st.settings.googleSheetStatus = 'Pending (Offline)';
      return;
    }
    const webhook = (st.settings.sheetsWebhookUrl || '').trim();
    const token = window.getGoogleSheetsAccessToken ? window.getGoogleSheetsAccessToken() : '';
    if (!webhook && !token) {
      st.settings.googleSheetPending = Number(st.settings.googleSheetPending || 0) + 1;
      st.settings.googleSheetStatus = 'Authorization Required';
      return;
    }

    const runPush = async () => {
      if (_sheetsSyncing) return;
      _sheetsSyncing = true;
      try {
        const tables = window.buildWorkbookTables(st);
        if (webhook) {
          const resp = await fetch(webhook, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({ action: 'push', tables })
          });
          if (!resp.ok) throw new Error(`Bridge HTTP ${resp.status}`);
          const resJson = await resp.json().catch(() => ({ ok: true }));
          if (resJson && resJson.error) throw new Error(resJson.error);
          if (resJson.sheetId) st.settings.googleSheetId = resJson.sheetId;
          if (resJson.sheetName) st.settings.googleSheetName = resJson.sheetName;
          if (resJson.sheetUrl) st.settings.googleSheetUrl = resJson.sheetUrl;
          st.settings.googleSheetStatus = 'Up to Date';
          st.settings.googleSheetLastSync = new Date().toISOString();
          st.settings.googleSheetPending = 0;
          st.settings.googleSheetError = '';
          if (window.renderApp && st.activeNav === 'settings') window.renderApp(false);
          return;
        }
        await ensureSheetTabsExist(token, st.settings.googleSheetId);
        const data = Object.keys(tables).map(tab => ({
          range: `'${tab}'!A1`,
          majorDimension: 'ROWS',
          values: tables[tab]
        }));
        await gsFetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(st.settings.googleSheetId)}/values:batchUpdate`, token, {
          method: 'POST',
          body: JSON.stringify({ valueInputOption: 'USER_ENTERED', data })
        });
        const clearRanges = [
          { tab: 'Products & Inventory', endCol: 'Q', maxRow: 2000 },
          { tab: 'Sales', endCol: 'R', maxRow: 5000 },
          { tab: 'Expenses', endCol: 'J', maxRow: 5000 },
          { tab: 'Purchases', endCol: 'L', maxRow: 5000 }
        ].map(cfg => {
          const nextRow = ((tables[cfg.tab] || []).length || 1) + 1;
          return `'${cfg.tab}'!A${nextRow}:${cfg.endCol}${cfg.maxRow}`;
        });
        await gsFetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(st.settings.googleSheetId)}/values:batchClear`, token, {
          method: 'POST',
          body: JSON.stringify({ ranges: clearRanges })
        }).catch(() => {});
        st.settings.googleSheetStatus = 'Up to Date';
        st.settings.googleSheetLastSync = new Date().toISOString();
        st.settings.googleSheetPending = 0;
        st.settings.googleSheetError = '';
        if (window.renderApp && st.activeNav === 'settings') window.renderApp(false);
      } catch (err) {
        st.settings.googleSheetStatus = 'Error';
        st.settings.googleSheetError = err.message || 'Sync failed';
        st.settings.googleSheetFailedCount = Number(st.settings.googleSheetFailedCount || 0) + 1;
      } finally {
        _sheetsSyncing = false;
      }
    };

    if (immediate) return runPush();
    clearTimeout(_sheetsPushTimer);
    st.settings.googleSheetStatus = 'Synchronizing';
    _sheetsPushTimer = setTimeout(runPush, 1200);
  };

  async function fetchPublicSheetRows(sheetId, tabName) {
    const url = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(sheetId)}/gviz/tq?tqx=out:json&headers=1&sheet=${encodeURIComponent(tabName)}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('Sheet is private or unreachable');
    const txt = await res.text();
    const m = txt.match(/google\.visualization\.Query\.setResponse\(([\s\S]+)\);?\s*$/);
    if (!m) throw new Error('Sheet requires Google sign-in (not shared with link)');
    const json = JSON.parse(m[1]);
    if (json.status === 'error') throw new Error((json.errors && json.errors[0] && json.errors[0].detailed_message) || 'Sheet read error');
    const rows = (json.table && json.table.rows) || [];
    return rows.map(r => (r.c || []).map(cell => {
      if (!cell || cell.v === null || cell.v === undefined) return '';
      if (typeof cell.v === 'string' && cell.v.startsWith('Date(')) {
        const dm = cell.v.match(/Date\((\d+),(\d+),(\d+)(?:,(\d+),(\d+),(\d+))?\)/);
        if (dm) {
          const dt = new Date(Number(dm[1]), Number(dm[2]), Number(dm[3]), Number(dm[4] || 0), Number(dm[5] || 0), Number(dm[6] || 0));
          return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}${dm[4] ? ` ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}` : ''}`;
        }
        return cell.f || '';
      }
      return cell.v;
    }));
  }

  window.pullFromGoogleSheets = async function(quiet = false, exactMode = false) {
    const st = getErp();
    if (!st || !st.settings || (!st.settings.googleSheetId && !st.settings.sheetsWebhookUrl)) {
      if (!quiet) window.showToast('No Google Sheets workbook linked yet.');
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    if (_sheetsSyncing) return;
    _sheetsSyncing = true;
    const webhook = (st.settings.sheetsWebhookUrl || '').trim();
    const token = window.getGoogleSheetsAccessToken ? window.getGoogleSheetsAccessToken() : '';
    try {
      st.settings.googleSheetStatus = 'Synchronizing';
      let prodRows = [], saleRows = [], expRows = [], purRows = [];
      if (webhook) {
        const sep = webhook.includes('?') ? '&' : '?';
        const resp = await fetch(`${webhook}${sep}action=pull`);
        if (!resp.ok) throw new Error(`Bridge HTTP ${resp.status}`);
        const json = await resp.json();
        if (json && json.error) throw new Error(json.error);
        if (json.sheetId) st.settings.googleSheetId = json.sheetId;
        if (json.sheetName) st.settings.googleSheetName = json.sheetName;
        if (json.sheetUrl) st.settings.googleSheetUrl = json.sheetUrl;
        prodRows = json.prodRows || [];
        saleRows = json.saleRows || [];
        expRows = json.expRows || [];
        purRows = json.purRows || [];
      } else if (token) {
        const ranges = [
          'Products & Inventory!A2:Q1000',
          'Sales!A2:R2000',
          'Expenses!A2:J1000',
          'Purchases!A2:L1000'
        ].map(r => `ranges=${encodeURIComponent(r)}`).join('&');
        const res = await gsFetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(st.settings.googleSheetId)}/values:batchGet?${ranges}`, token);
        const vr = res.valueRanges || [];
        prodRows = (vr[0] && vr[0].values) || [];
        saleRows = (vr[1] && vr[1].values) || [];
        expRows = (vr[2] && vr[2].values) || [];
        purRows = (vr[3] && vr[3].values) || [];
      } else {
        // Zero-auth fallback for "Anyone with the link" Google Sheets
        const [pR, sR, eR, uR] = await Promise.all([
          fetchPublicSheetRows(st.settings.googleSheetId, 'Products & Inventory').catch(() => []),
          fetchPublicSheetRows(st.settings.googleSheetId, 'Sales').catch(() => []),
          fetchPublicSheetRows(st.settings.googleSheetId, 'Expenses').catch(() => []),
          fetchPublicSheetRows(st.settings.googleSheetId, 'Purchases').catch(() => [])
        ]);
        prodRows = pR; saleRows = sR; expRows = eR; purRows = uR;
      }

      const { added, updated } = mergeWorkbookRowsIntoErp(st, { prodRows, saleRows, expRows, purRows, exactMode });

      st.settings.googleSheetStatus = (webhook || token) ? 'Up to Date' : 'Connected (Read-Only Link)';
      st.settings.googleSheetLastSync = new Date().toISOString();
      st.settings.googleSheetError = '';
      if (exactMode || added || updated) {
        if (window.logAudit) window.logAudit(`${exactMode ? 'Exact sync' : 'Pulled'} from Google Sheets: ${added} added, ${updated} updated`);
        if (window.saveERP) window.saveERP({ forceReplace: Boolean(exactMode), skipSheetPush: true });
      }
      if (!quiet || exactMode || added || updated) {
        window.showToast(exactMode ? `Exact Sheet Sync Complete (${st.products.length} items, ${st.sales.length} sales)` : `Sheets Sync: ${added} added, ${updated} updated`);
        if (window.renderApp) window.renderApp(false);
      } else if (window.renderApp && st.activeNav === 'settings') {
        window.renderApp(false);
      }
    } catch (err) {
      st.settings.googleSheetStatus = 'Error';
      st.settings.googleSheetError = err.message || 'Pull failed';
      if (!quiet) window.showToast(st.settings.googleSheetError);
      if (window.renderApp && (!quiet || st.activeNav === 'settings')) window.renderApp(false);
    } finally {
      _sheetsSyncing = false;
    }
  };

  window.exactSyncFromGoogleSheet = async function() {
    if (!confirm('Replace local app products, sales, expenses & purchases with the exact live rows from your connected Google Sheet? (Custom photos are preserved and duplicates are removed.)')) return;
    await window.pullFromGoogleSheets(false, true);
  };

  window.linkExistingGoogleSheetPrompt = function() {
    const prefill = resolveAk() === 'main' ? `https://docs.google.com/spreadsheets/d/${DEFAULT_MASTER_SHEET_ID}/edit` : '';
    window.openModalHTML(`
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong class="font-display">Link Existing Google Sheet</strong>
        <button class="btn-outline" onclick="closeModal()">✕</button>
      </div>
      <div class="text-muted">Paste your existing 24buy7.org Google Sheets URL or File ID to reconnect without creating duplicates:</div>
      <input id="linkSheetUrlInput" class="input" value="${prefill}" placeholder="https://docs.google.com/spreadsheets/d/..." />
      <button class="btn-primary w-full" onclick="confirmLinkExistingSheet()">Verify &amp; Connect Workbook</button>
    `);
  };

  window.confirmLinkExistingSheet = async function() {
    const raw = (document.getElementById('linkSheetUrlInput')?.value || '').trim();
    const m = raw.match(/\/d\/([a-zA-Z0-9_-]+)/) || [null, raw];
    const id = m[1];
    if (!id || id.length < 10) { window.showToast('Enter a valid Google Sheet URL or ID'); return; }
    let token = window.getGoogleSheetsAccessToken ? window.getGoogleSheetsAccessToken() : '';
    const st = getErp();
    try {
      // 1. Try public link read first (works with ZERO OAuth popup when sheet is shared with link!)
      let linkedPublicly = false;
      if (!token) {
        try {
          await fetchPublicSheetRows(id, 'Products & Inventory');
          linkedPublicly = true;
        } catch (e) {}
      }

      if (linkedPublicly) {
        st.settings.googleSheetId = id;
        st.settings.googleSheetName = st.settings.googleSheetName || '24BuySeven Master Workbook';
        st.settings.googleSheetUrl = `https://docs.google.com/spreadsheets/d/${id}/edit`;
        st.settings.googleSheetStatus = 'Connected (Link Sync)';
        st.settings.googleSheetError = '';
        window.closeModal();
        await window.pullFromGoogleSheets(false);
        window.startSheetsAutoSync();
        if (window.saveERP) window.saveERP();
        window.showToast('Linked & synced via Google Sheet link!');
        if (window.renderApp) window.renderApp(false);
        return;
      }

      // 2. Otherwise use Google OAuth for private sheets / full 2-way write access
      if (!token) {
        if (!window.authorizeGoogleSheets) { window.showToast('Google authorization requires live Firebase Hosting.'); return; }
        const authRes = await window.authorizeGoogleSheets();
        token = authRes.accessToken;
        if (authRes.email) st.settings.googleSheetEmail = authRes.email;
      }
      const meta = await gsFetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(id)}?fields=spreadsheetId,properties.title,spreadsheetUrl`, token);
      st.settings.googleSheetId = meta.spreadsheetId;
      st.settings.googleSheetName = (meta.properties && meta.properties.title) || 'Linked Workbook';
      st.settings.googleSheetUrl = meta.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${meta.spreadsheetId}`;
      st.settings.googleSheetStatus = 'Connected';
      st.settings.googleSheetError = '';
      window.closeModal();
      await window.pullFromGoogleSheets(true);
      await window.pushToGoogleSheets(true);
      window.startSheetsAutoSync();
      if (window.saveERP) window.saveERP();
      window.showToast(`Linked & synced: ${st.settings.googleSheetName}`);
      if (window.renderApp) window.renderApp(false);
    } catch (err) {
      window.showToast('Could not access workbook: ' + err.message);
    }
  };

  // --- Permanent Direct Apps Script Bridge (Zero OAuth Warning, 24/7 2-Way Sync Across All Devices) ---
  const APPS_SCRIPT_BRIDGE_CODE = `function doGet(e) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  function readTab(name, cols) {
    var sh = ss.getSheetByName(name);
    if (!sh) return [];
    var last = sh.getLastRow();
    if (last < 2) return [];
    return sh.getRange(2, 1, last - 1, cols).getDisplayValues();
  }
  var out = {
    ok: true,
    sheetId: ss.getId(),
    sheetName: ss.getName(),
    sheetUrl: ss.getUrl(),
    prodRows: readTab('Products & Inventory', 17),
    saleRows: readTab('Sales', 18),
    expRows: readTab('Expenses', 10),
    purRows: readTab('Purchases', 12)
  };
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var payload = JSON.parse(e.postData.contents || '{}');
  var tables = payload.tables || {};
  Object.keys(tables).forEach(function(tab) {
    var rows = tables[tab];
    if (!rows || !rows.length) return;
    var sh = ss.getSheetByName(tab) || ss.insertSheet(tab);
    var maxCols = 1;
    rows.forEach(function(r) { if (r && r.length > maxCols) maxCols = r.length; });
    var norm = rows.map(function(r) {
      var a = (r || []).slice(0, maxCols);
      while (a.length < maxCols) a.push('');
      return a;
    });
    sh.getRange(1, 1, norm.length, maxCols).setValues(norm);
    var prevLast = sh.getLastRow();
    if (prevLast > norm.length) {
      sh.getRange(norm.length + 1, 1, prevLast - norm.length, maxCols).clearContent();
    }
  });
  return ContentService.createTextOutput(JSON.stringify({
    ok: true,
    sheetId: ss.getId(),
    sheetName: ss.getName(),
    sheetUrl: ss.getUrl()
  })).setMimeType(ContentService.MimeType.JSON);
}`;

  window.copySheetsBridgeScript = async function() {
    try {
      await navigator.clipboard.writeText(APPS_SCRIPT_BRIDGE_CODE);
      window.showToast('Apps Script copied! Paste it in your Sheet → Extensions → Apps Script.');
    } catch (e) {
      const ta = document.getElementById('sheetsBridgeCodeBox');
      if (ta) { ta.select(); document.execCommand('copy'); }
      window.showToast('Apps Script copied!');
    }
  };

  window.openSheetsBridgeSetupModal = function() {
    const st = getErp();
    const curUrl = (st && st.settings && st.settings.sheetsWebhookUrl) || '';
    window.openModalHTML(`
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong class="font-display">Permanent Direct Sheet Bridge (No Warning)</strong>
        <button class="btn-outline" onclick="closeModal()">✕</button>
      </div>
      <div class="text-muted" style="font-size:12px;">Connect your Google Sheet permanently for 24/7 automatic 2-way sync across all devices — <strong>no "Unverified App" popup and never expires</strong>:</div>
      <ol style="margin:0;padding-left:18px;font-size:12px;color:var(--text-secondary);display:flex;flex-direction:column;gap:4px;">
        <li>Open your Google Sheet → click <strong>Extensions → Apps Script</strong>.</li>
        <li>Delete any existing code, click <strong>Copy Bridge Code</strong> below, and paste it in.</li>
        <li>Click <strong>Deploy → New deployment → Web app</strong> → Execute as: <strong>Me</strong>, Who has access: <strong>Anyone</strong> → Deploy.</li>
        <li>Copy the <strong>Web app URL</strong> (<code>https://script.google.com/macros/s/.../exec</code>) and paste it below.</li>
      </ol>
      <textarea id="sheetsBridgeCodeBox" class="input" readonly style="height:86px;font-family:monospace;font-size:10px;resize:none;">${APPS_SCRIPT_BRIDGE_CODE.replace(/</g, '&lt;')}</textarea>
      <button type="button" class="btn-outline w-full" onclick="copySheetsBridgeScript()">Copy Apps Script Bridge Code</button>
      <div>
        <label class="field-label">Google Apps Script Web App URL</label>
        <input id="sheetsBridgeUrlInput" class="input" value="${curUrl}" placeholder="https://script.google.com/macros/s/.../exec" />
      </div>
      <div style="display:flex;gap:8px;">
        <button type="button" class="btn-primary" style="flex:1;" onclick="saveSheetsWebhookUrl()">Connect &amp; Sync Permanently</button>
        ${curUrl ? `<button type="button" class="btn-outline text-red" onclick="removeSheetsWebhookUrl()">Disconnect</button>` : ''}
      </div>
    `);
  };

  window.saveSheetsWebhookUrl = async function() {
    const url = (document.getElementById('sheetsBridgeUrlInput')?.value || '').trim();
    if (!url || !/^https:\/\/script\.google\.com\/macros\/s\//.test(url)) {
      window.showToast('Paste a valid https://script.google.com/macros/s/.../exec URL');
      return;
    }
    const st = getErp();
    st.settings.sheetsWebhookUrl = url;
    st.settings.googleSheetStatus = 'Synchronizing';
    st.settings.googleSheetError = '';
    window.closeModal();
    if (window.renderApp) window.renderApp(false);
    await window.pullFromGoogleSheets(true);
    await window.pushToGoogleSheets(true);
    window.startSheetsAutoSync();
    if (window.logAudit) window.logAudit('Connected Permanent Google Sheet Direct Bridge');
    if (window.saveERP) window.saveERP();
    window.showToast('Permanent 2-way Google Sheet Bridge connected!');
    if (window.renderApp) window.renderApp(false);
  };

  window.removeSheetsWebhookUrl = function() {
    const st = getErp();
    st.settings.sheetsWebhookUrl = '';
    st.settings.googleSheetStatus = st.settings.googleSheetId ? 'Connected (Link Sync)' : 'Not Connected';
    window.closeModal();
    if (window.saveERP) window.saveERP();
    window.showToast('Direct Bridge disconnected');
    if (window.renderApp) window.renderApp(false);
  };
})();
