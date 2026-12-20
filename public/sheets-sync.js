// 24BuySeven — Complete Google Sheets Integration, 16-Tab Accounting Workbook,
// Bidirectional Synchronization, Drive File Recovery & Multi-Sheet .xlsx Exporter.
// Zero emojis: uses consistent 24BuySeven SVG icon system.

(function() {
  const SHEET_TABS = [
    'Dashboard',
    'Products & Inventory',
    'Stock Movements',
    'Sales',
    'Sales History & Analytics',
    'Purchases',
    'Expenses',
    'Customers',
    'Suppliers',
    'Branches & Shops',
    'Cash & Financial',
    'Investors & Shareholders',
    'Invoices',
    'Reports',
    'Settings & Business Info',
    'Sync & Activity Log'
  ];

  let _sheetsPushTimer = null;
  let _sheetsPollTimer = null;
  let _sheetsSyncing = false;

  function getErp() {
    return typeof erp !== 'undefined' ? erp : window.erp;
  }

  function resolveAk() {
    return window._activeAccountKey || 'main';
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
    return new Blob([...localParts, ...centralParts, new Uint8Array(eocd)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  function xmlEsc(v) {
    return String(v === null || v === undefined ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function colLetter(idx) {
    let s = '';
    let n = idx + 1;
    while (n > 0) {
      const m = (n - 1) % 26;
      s = String.fromCharCode(65 + m) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }

  // --- Build All 16 Structured Tabs from Live ERP State ---
  window.buildWorkbookTables = function(state) {
    const st = state || getErp() || {};
    const cfg = st.settings || {};
    const cur = cfg.currency || 'AED';
    const prods = st.products || [];
    const sales = st.sales || [];
    const purchases = st.purchases || [];
    const expenses = st.expenses || [];
    const customers = st.customers || [];
    const suppliers = st.suppliers || [];
    const branches = st.branches || [];
    const stockHist = st.stockHistory || [];
    const cashLedger = st.cashLedger || [];
    const investors = st.investors || [];
    const auditLogs = st.auditLogs || [];
    const u = window.currentUser ? window.currentUser() : null;

    const totalStockQty = prods.reduce((s, p) => s + Object.values(p.branchStock || {}).reduce((a, b) => a + Number(b || 0), 0), 0);
    const totalStockCost = prods.reduce((s, p) => s + Object.values(p.branchStock || {}).reduce((a, b) => a + Number(b || 0), 0) * Number(p.purchasePrice || 0), 0);
    const potentialSellVal = prods.reduce((s, p) => s + Object.values(p.branchStock || {}).reduce((a, b) => a + Number(b || 0), 0) * Number(p.sellingPrice || 0), 0);
    const totalSalesRev = sales.reduce((s, x) => s + Number(x.totalAmount || 0), 0);
    const totalCogs = sales.reduce((s, x) => s + (x.items || []).reduce((a, i) => a + Number(i.unitCost || 0) * Number(i.qty || 0), 0), 0);
    const totalPurchasesCost = purchases.reduce((s, p) => s + Number(p.totalCost || 0), 0);
    const totalExpenses = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
    const grossProfit = totalSalesRev - totalCogs;
    const netProfit = grossProfit - totalExpenses;
    const outstandingCust = sales.reduce((s, x) => s + Math.max(0, Number(x.totalAmount || 0) - Number(x.amountPaid || 0)), 0);

    // 1. Dashboard
    const dashboard = [
      ['24BuySeven Business Dashboard', cfg.businessName || '24BuySeven', 'Currency', cur, 'Generated At', new Date().toISOString()],
      ['Contact', cfg.phone || '', 'Email', window.safeDisplayEmail ? window.safeDisplayEmail(cfg.adminEmail) : '', 'Address', cfg.address || ''],
      [],
      ['Key Metric', 'Value', 'Formula / Source'],
      ['Total Products', prods.length, '=COUNTA(\'Products & Inventory\'!A2:A1000)'],
      ['Total Stock Quantity', totalStockQty, '=SUM(\'Products & Inventory\'!L2:L1000)'],
      ['Total Stock Purchase Value', totalStockCost, '=SUM(\'Products & Inventory\'!N2:N1000)'],
      ['Potential Inventory Sales Value', potentialSellVal, '=SUM(\'Products & Inventory\'!O2:O1000)'],
      ['Total Sales Revenue', totalSalesRev, '=SUM(\'Sales\'!K2:K5000)'],
      ['Total Purchases', totalPurchasesCost, '=SUM(\'Purchases\'!G2:G5000)'],
      ['Total Expenses', totalExpenses, '=SUM(\'Expenses\'!D2:D5000)'],
      ['Gross Profit', grossProfit, 'Net Sales - COGS'],
      ['Net Profit', netProfit, 'Gross Profit - Operating Expenses'],
      ['Outstanding Customer Payments', outstandingCust, 'Unpaid / Partial Invoices'],
      [],
      ['Recent Business Activity', 'User', 'Time'],
      ...auditLogs.slice(0, 10).map(l => [l.action, l.user, l.time])
    ];

    // 2. Products & Inventory
    const productsTab = [
      ['ProductID', 'SKU', 'Barcode', 'PictureURL', 'ProductName', 'Category', 'Brand', 'Description', 'PurchasePrice', 'SellingPrice', 'QtyPurchased', 'CurrentStock', 'QtySold', 'StockCostValue', 'PotentialSalesValue', 'Status', 'Branch', 'DateAdded', 'LastUpdated'],
      ...prods.map((p, idx) => {
        const r = idx + 2;
        const qty = Object.values(p.branchStock || {}).reduce((a, b) => a + Number(b || 0), 0);
        const brNames = Object.keys(p.branchStock || {}).map(bid => (branches.find(b => b.id === bid)?.name || bid)).join(', ');
        return [
          p.sku, p.sku, p.barcode || '', p.image && !p.image.startsWith('data:') ? p.image : '',
          p.name, p.category || 'General', p.brand || '', p.description || '',
          Number(p.purchasePrice || 0), Number(p.sellingPrice || 0),
          Number(p.totalPurchased || qty), qty, Number(p.totalSold || 0),
          `=L${r}*I${r}`, `=L${r}*J${r}`, p.status || 'Active', brNames || 'Main Store',
          p.createdAt || '', p.updatedAt || ''
        ];
      })
    ];

    // 3. Stock Movements
    const movementsTab = [
      ['MovementID', 'ProductID', 'ProductName', 'Branch', 'PrevStock', 'StockAdded', 'StockDeducted', 'CurrentStock', 'MovementType', 'Reason', 'Reference', 'DateTime', 'UserResponsible'],
      ...stockHist.map(h => {
        const prod = prods.find(p => p.sku === h.sku);
        const br = branches.find(b => b.id === h.branchId);
        const chg = Number(h.changeQty || 0);
        return [
          h.id, h.sku, prod ? prod.name : h.sku, br ? br.name : (h.branchId || 'Main'),
          Number(h.beforeQty || 0), chg > 0 ? chg : 0, chg < 0 ? Math.abs(chg) : 0,
          Number(h.afterQty || 0), chg >= 0 ? 'Inflow' : 'Outflow', h.reason || '',
          h.ref || '', h.date || '', h.user || ''
        ];
      })
    ];

    // 4. Sales
    const salesTab = [
      ['SaleID', 'InvoiceNo', 'ProductID', 'ProductName', 'Category', 'QtySold', 'PurchaseCost', 'SellingPrice', 'Discount', 'AmountPaid', 'TotalSaleAmount', 'PaymentMethod', 'PaymentStatus', 'Customer', 'Branch', 'Channel', 'SaleDateTime', 'RecordedBy']
    ];
    sales.forEach(s => {
      const br = branches.find(b => b.id === s.branchId);
      const items = Array.isArray(s.items) && s.items.length ? s.items : [{ sku: '-', name: 'Sale', qty: 1, unitCost: 0, unitPrice: s.totalAmount }];
      items.forEach((it, idx) => {
        const prod = prods.find(p => p.sku === it.sku);
        salesTab.push([
          `${s.id}-${idx + 1}`, s.id, it.sku || '', it.name || '', prod ? prod.category : 'General',
          Number(it.qty || 1), Number(it.unitCost || 0), Number(it.unitPrice || 0),
          idx === 0 ? Number(s.discount || 0) : 0,
          idx === 0 ? Number(s.amountPaid || 0) : 0,
          idx === 0 ? Number(s.totalAmount || 0) : Number(it.unitPrice || 0) * Number(it.qty || 1),
          s.method || 'Cash', s.status || 'Paid', s.customerName || 'Walk-in',
          br ? br.name : (s.branchId || 'Main'), s.channel || 'Offline',
          `${s.date || ''} ${s.time || ''}`.trim(), s.salesperson || ''
        ]);
      });
    });

    // 5. Sales History & Analytics (Category-wise & Product-wise breakdown)
    const catStats = {};
    sales.forEach(s => {
      (s.items || []).forEach(it => {
        const prod = prods.find(p => p.sku === it.sku);
        const cat = (prod && prod.category) || 'General';
        if (!catStats[cat]) catStats[cat] = { skus: new Set(), qty: 0, tx: 0, rev: 0, cost: 0 };
        catStats[cat].skus.add(it.sku);
        catStats[cat].qty += Number(it.qty || 1);
        catStats[cat].tx += 1;
        catStats[cat].rev += Number(it.unitPrice || 0) * Number(it.qty || 1);
        catStats[cat].cost += Number(it.unitCost || 0) * Number(it.qty || 1);
      });
    });
    const salesAnalyticsTab = [
      ['Category', 'ProductsSold', 'PiecesSold', 'Transactions', 'TotalRevenue', 'TotalCost', 'GrossProfit'],
      ...Object.keys(catStats).map(c => {
        const stC = catStats[c];
        return [c, stC.skus.size, stC.qty, stC.tx, stC.rev, stC.cost, stC.rev - stC.cost];
      })
    ];

    // 6. Purchases
    const purchasesTab = [
      ['PurchaseID', 'Supplier', 'Product', 'Category', 'QtyPurchased', 'UnitCost', 'TotalCost', 'PaymentStatus', 'InvoiceRef', 'Branch', 'PurchaseDate', 'RecordedBy'],
      ...purchases.map(p => {
        const prod = prods.find(x => x.sku === p.sku);
        const br = branches.find(b => b.id === p.branchId);
        return [
          p.id, p.supplierName || p.supplierId || '', p.productName || p.sku, prod ? prod.category : 'General',
          Number(p.qty || 0), Number(p.unitCost || 0), Number(p.totalCost || 0),
          p.status || 'Paid', p.notes || '', br ? br.name : (p.branchId || ''), p.date || '', u ? u.name : ''
        ];
      })
    ];

    // 7. Expenses
    const expensesTab = [
      ['ExpenseID', 'Category', 'Description', 'Amount', 'PaymentMethod', 'Branch', 'Date', 'ReceiptRef', 'RecordedBy'],
      ...expenses.map(e => {
        const br = branches.find(b => b.id === e.branchId);
        return [e.id, e.category || 'Operations', e.description || '', Number(e.amount || 0), e.method || 'Cash', br ? br.name : (e.branchId || ''), e.date || '', e.photoUrl && !e.photoUrl.startsWith('data:') ? e.photoUrl : (e.photoUrl ? 'Attached' : ''), e.recordedBy || ''];
      })
    ];

    // 8. Customers
    const customersTab = [
      ['CustomerID', 'Name', 'ContactInfo', 'PurchaseCount', 'TotalPurchases', 'OutstandingBalance', 'CustomerType', 'DateRegistered'],
      ...customers.map(c => {
        const cSales = sales.filter(s => s.customerId === c.id);
        const tot = cSales.reduce((sum, s) => sum + Number(s.totalAmount || 0), 0);
        const due = cSales.reduce((sum, s) => sum + Math.max(0, Number(s.totalAmount || 0) - Number(s.amountPaid || 0)), 0);
        return [c.id, c.name, `${c.phone || ''} ${c.email || ''}`.trim(), cSales.length, tot, due, c.type || 'Retail', c.createdAt || ''];
      })
    ];

    // 9. Suppliers
    const suppliersTab = [
      ['SupplierID', 'SupplierName', 'ContactDetails', 'ProductsSupplied', 'PurchaseCount', 'AmountPaid', 'OutstandingBalance', 'DateRegistered'],
      ...suppliers.map(sup => {
        const sPo = purchases.filter(p => p.supplierId === sup.id);
        const paid = sPo.reduce((sum, p) => sum + Number(p.amountPaid || 0), 0);
        const due = sPo.reduce((sum, p) => sum + Math.max(0, Number(p.totalCost || 0) - Number(p.amountPaid || 0)), 0);
        return [sup.id, sup.name, `${sup.contact || ''} ${sup.phone || ''} ${sup.email || ''}`.trim(), [...new Set(sPo.map(p => p.productName))].join(', '), sPo.length, paid, due, sup.createdAt || ''];
      })
    ];

    // 10. Branches & Shops
    const branchesTab = [
      ['BranchID', 'BranchName', 'Location', 'Manager', 'ProductsAssigned', 'CurrentStock', 'SalesTotal', 'ExpensesTotal', 'ProfitEstimate', 'CashBalance'],
      ...branches.map(b => {
        const bStock = prods.reduce((sum, p) => sum + Number((p.branchStock && p.branchStock[b.id]) || 0), 0);
        const bSales = sales.filter(s => s.branchId === b.id);
        const bRev = bSales.reduce((sum, s) => sum + Number(s.totalAmount || 0), 0);
        const bCogs = bSales.reduce((sum, s) => sum + (s.items || []).reduce((a, i) => a + Number(i.unitCost || 0) * Number(i.qty || 0), 0), 0);
        const bExp = expenses.filter(e => e.branchId === b.id).reduce((sum, e) => sum + Number(e.amount || 0), 0);
        return [b.id, b.name, b.location || '', b.manager || '', prods.filter(p => p.branchStock && p.branchStock[b.id] > 0).length, bStock, bRev, bExp, bRev - bCogs - bExp, Number(b.cashBalance || 0)];
      })
    ];

    // 11. Cash & Financial Transactions
    let runBal = 0;
    const cashTab = [
      ['TransactionID', 'Type', 'Description', 'AmountReceived', 'AmountSpent', 'PaymentMethod', 'Reference', 'Date', 'RunningBalance'],
      ...[...cashLedger].reverse().map(c => {
        const amt = Number(c.amount || 0);
        runBal += amt;
        return [c.id, c.type || '', c.note || '', amt >= 0 ? amt : 0, amt < 0 ? Math.abs(amt) : 0, c.method || 'Cash', c.holder || c.person || '', c.date || '', runBal];
      }).reverse()
    ];

    // 12. Investors & Shareholders
    const investorsTab = [
      ['InvestorID', 'Name', 'InvestmentAmount', 'InvestmentDate', 'SharePct', 'Contributions', 'Withdrawals', 'Distributions', 'CurrentBalance'],
      ...investors.map(inv => [
        inv.id, inv.name, Number(inv.initialCapital || 0), inv.startDate || '', Number(inv.sharePct || 0),
        Number(inv.contributions || 0), Number(inv.withdrawals || 0), Number(inv.profitDistributed || 0),
        Number(inv.initialCapital || 0) + Number(inv.contributions || 0) - Number(inv.withdrawals || 0)
      ])
    ];

    // 13. Invoices (A4 Portrait Printable Register)
    const invoicesTab = [
      ['InvoiceNo', 'InvoiceDate', 'Customer', 'ProductDetails', 'Qty', 'UnitPrice', 'Discount', 'Tax', 'Total', 'PaymentStatus', 'Method', 'BusinessBranding'],
      ...sales.map(s => {
        const qtySum = (s.items || []).reduce((a, i) => a + Number(i.qty || 1), 0);
        const det = (s.items || []).map(i => `${i.name} (${i.sku}) x${i.qty}`).join('; ');
        return [s.id, s.date || '', s.customerName || 'Walk-in', det, qtySum, qtySum ? Number(s.totalAmount || 0) / qtySum : 0, Number(s.discount || 0), Number(s.tax || 0), Number(s.totalAmount || 0), s.status || 'Paid', s.method || 'Cash', cfg.businessName || '24BuySeven'];
      })
    ];

    // 14. Reports
    const reportsTab = [
      ['ReportSection', 'Metric', 'Value'],
      ['Sales', 'Total Sales Revenue', totalSalesRev],
      ['Sales', 'Cost of Goods Sold (COGS)', totalCogs],
      ['Profit', 'Gross Profit', grossProfit],
      ['Expenses', 'Total Operating Expenses', totalExpenses],
      ['Profit', 'Net Profit', netProfit],
      ['Inventory', 'Total Stock Cost Value', totalStockCost],
      ['Inventory', 'Potential Selling Value', potentialSellVal],
      ['Purchases', 'Total Purchases Cost', totalPurchasesCost]
    ];

    // 15. Settings & Business Information
    const settingsTab = [
      ['SettingKey', 'Value'],
      ['Business Name', cfg.businessName || '24BuySeven'],
      ['Currency', cur],
      ['Contact Email', window.safeDisplayEmail ? window.safeDisplayEmail(cfg.adminEmail) : ''],
      ['Phone', cfg.phone || ''],
      ['Address', cfg.address || ''],
      ['Invoice Footer', cfg.invoiceFooter || ''],
      ['Tax Rate (%)', Number(cfg.taxRate || 0)],
      ['Google Sheet ID', cfg.googleSheetId || 'Not Linked'],
      ['Last Sync', cfg.googleSheetLastSync || 'Never']
    ];

    // 16. Sync & Activity Log
    const syncLogTab = [
      ['RecordID', 'ActionPerformed', 'Source', 'UserResponsible', 'DateTime', 'Status'],
      ...auditLogs.slice(0, 100).map(l => [l.id, l.action, 'Website / Cloud', l.user, l.time, 'Synced'])
    ];

    return {
      'Dashboard': dashboard,
      'Products & Inventory': productsTab,
      'Stock Movements': movementsTab,
      'Sales': salesTab,
      'Sales History & Analytics': salesAnalyticsTab,
      'Purchases': purchasesTab,
      'Expenses': expensesTab,
      'Customers': customersTab,
      'Suppliers': suppliersTab,
      'Branches & Shops': branchesTab,
      'Cash & Financial': cashTab,
      'Investors & Shareholders': investorsTab,
      'Invoices': invoicesTab,
      'Reports': reportsTab,
      'Settings & Business Info': settingsTab,
      'Sync & Activity Log': syncLogTab
    };
  };

  // --- Multi-Sheet OOXML .xlsx Generator ---
  window.downloadExcelWorkbook = function() {
    const st = getErp();
    const tables = window.buildWorkbookTables(st);
    const names = Object.keys(tables);
    const entries = [];

    entries.push({
      name: '[Content_Types].xml',
      data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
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
</Relationships>`
    });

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
      const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
  <sheetData>
    ${rows.map((r, rIdx) => {
      if (!r || !r.length) return '';
      return `<row r="${rIdx + 1}">${r.map((val, cIdx) => {
        const ref = `${colLetter(cIdx)}${rIdx + 1}`;
        if (typeof val === 'number' && !Number.isNaN(val)) {
          return `<c r="${ref}"><v>${val}</v></c>`;
        }
        const s = String(val === null || val === undefined ? '' : val);
        if (s.startsWith('=')) {
          return `<c r="${ref}"><f>${xmlEsc(s.slice(1))}</f></c>`;
        }
        return `<c r="${ref}" t="inlineStr"><is><t>${xmlEsc(s)}</t></is></c>`;
      }).join('')}</row>`;
    }).join('\n    ')}
  </sheetData>
  <pageSetup paperSize="9" orientation="${['Invoices', 'Dashboard', 'Reports', 'Settings & Business Info'].includes(n) ? 'portrait' : 'landscape'}"/>
</worksheet>`;
      entries.push({ name: `xl/worksheets/sheet${idx + 1}.xml`, data: sheetXml });
    });

    const blob = buildZip(entries);
    const biz = ((st && st.settings && st.settings.businessName) || '24buyseven').toLowerCase().replace(/[^a-z0-9]+/g, '_');
    const fn = `${biz}_workbook_${new Date().toISOString().slice(0, 10)}.xlsx`;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = fn;
    document.body.appendChild(a); a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 1000);
    if (window.showToast) window.showToast(`Downloaded ${fn} (16 tabs)`);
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
    if (savedId) {
      try {
        const f = await gsFetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(savedId)}?fields=id,name,trashed,webViewLink`, token);
        if (f && f.id && !f.trashed) return f;
      } catch (e) {}
    }
    const q = encodeURIComponent(`mimeType='application/vnd.google-apps.spreadsheet' and trashed=false and appProperties has { key='bsAccountKey' and value='${ak}' }`);
    const list = await gsFetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,webViewLink)&pageSize=5`, token);
    return (list.files && list.files[0]) || null;
  }

  async function createWorkbookInDrive(token, state, ak) {
    const title = `24BuySeven — ${(state.settings && state.settings.businessName) || 'Business Workbook'}`;
    const created = await gsFetch('https://sheets.googleapis.com/v4/spreadsheets', token, {
      method: 'POST',
      body: JSON.stringify({
        properties: { title, locale: 'en_US', timeZone: 'Asia/Dubai' },
        sheets: SHEET_TABS.map(t => ({
          properties: {
            title: t,
            gridProperties: { frozenRowCount: 1 }
          }
        }))
      })
    });
    const sheetId = created.spreadsheetId;
    // Tag with appProperties so moving folders never breaks discovery
    await gsFetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(sheetId)}?fields=id,name,webViewLink`, token, {
      method: 'PATCH',
      body: JSON.stringify({ appProperties: { app: '24buyseven', bsAccountKey: ak } })
    }).catch(() => {});

    // Apply dark/gold header formatting on all 16 tabs
    const formatReqs = (created.sheets || []).map(sh => ({
      repeatCell: {
        range: { sheetId: sh.properties.sheetId, startRowIndex: 0, endRowIndex: 1 },
        cell: {
          userEnteredFormat: {
            backgroundColor: { red: 0.11, green: 0.13, blue: 0.17 },
            textFormat: { foregroundColor: { red: 0.90, green: 0.63, blue: 0.13 }, bold: true }
          }
        },
        fields: 'userEnteredFormat(backgroundColor,textFormat)'
      }
    }));
    await gsFetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}:batchUpdate`, token, {
      method: 'POST',
      body: JSON.stringify({ requests: formatReqs })
    }).catch(() => {});

    return { id: sheetId, name: title, webViewLink: created.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${sheetId}` };
  }

  let _autoProvisionRunning = false;
  window.startSheetsAutoSync = function() {
    clearInterval(_sheetsPollTimer);
    _sheetsPollTimer = setInterval(() => {
      if (document.visibilityState !== 'visible' || navigator.onLine === false) return;
      const st = getErp();
      if (!st || !st.settings || !st.settings.googleSheetId) return;
      const tok = window.getGoogleSheetsAccessToken ? window.getGoogleSheetsAccessToken() : '';
      if (!tok) return;
      if (Number(st.settings.googleSheetPending || 0) > 0) {
        window.pushToGoogleSheets(true);
      } else {
        window.pullFromGoogleSheets(true);
      }
    }, 45000);
  };

  if (!window._gsLifecycleBound) {
    window._gsLifecycleBound = true;
    window.addEventListener('online', () => {
      const st = getErp();
      if (st && st.settings && st.settings.googleSheetId && Number(st.settings.googleSheetPending || 0) > 0) {
        window.pushToGoogleSheets(true);
      } else if (st && st.settings && st.settings.googleSheetId) {
        window.pullFromGoogleSheets(true);
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        const st = getErp();
        if (st && st.settings && st.settings.googleSheetId) {
          window.pullFromGoogleSheets(true);
        }
      }
    });
  }

  window.autoEnsureGoogleSheets = async function() {
    if (_autoProvisionRunning) return;
    const st = getErp();
    if (!st || !st.settings) return;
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
      await window.pushToGoogleSheets(true);
      window.startSheetsAutoSync();
      if (window.logAudit) window.logAudit(`${isNew ? 'Created' : 'Reconnected'} Google Sheets workbook (${file.name})`);
      if (window.saveERP) window.saveERP();
      window.showToast(isNew ? 'Created 16-tab Google Sheets workbook & synced!' : 'Reconnected to existing Google Sheets workbook!');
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
    if (!st || !st.settings || !st.settings.googleSheetId) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      st.settings.googleSheetPending = Number(st.settings.googleSheetPending || 0) + 1;
      st.settings.googleSheetStatus = 'Pending (Offline)';
      return;
    }
    const token = window.getGoogleSheetsAccessToken ? window.getGoogleSheetsAccessToken() : '';
    if (!token) {
      st.settings.googleSheetPending = Number(st.settings.googleSheetPending || 0) + 1;
      st.settings.googleSheetStatus = 'Authorization Required';
      return;
    }

    const runPush = async () => {
      if (_sheetsSyncing) return;
      _sheetsSyncing = true;
      try {
        const tables = window.buildWorkbookTables(st);
        const data = Object.keys(tables).map(tab => ({
          range: `'${tab}'!A1`,
          majorDimension: 'ROWS',
          values: tables[tab]
        }));
        await gsFetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(st.settings.googleSheetId)}/values:batchUpdate`, token, {
          method: 'POST',
          body: JSON.stringify({ valueInputOption: 'USER_ENTERED', data })
        });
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
    _sheetsPushTimer = setTimeout(runPush, 1500);
  };

  window.pullFromGoogleSheets = async function(quiet = false) {
    const st = getErp();
    if (!st || !st.settings || !st.settings.googleSheetId) {
      if (!quiet) window.showToast('No Google Sheets workbook linked yet.');
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    const token = window.getGoogleSheetsAccessToken ? window.getGoogleSheetsAccessToken() : '';
    if (!token) {
      if (!quiet) window.showToast('Please click Reconnect Google Sheets to authorize.');
      return;
    }
    if (_sheetsSyncing) return;
    _sheetsSyncing = true;
    try {
      st.settings.googleSheetStatus = 'Synchronizing';
      const ranges = ['Products & Inventory!A2:S1000', 'Expenses!A2:I1000', 'Customers!A2:H1000'].map(r => `ranges=${encodeURIComponent(r)}`).join('&');
      const res = await gsFetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(st.settings.googleSheetId)}/values:batchGet?${ranges}`, token);
      const vr = res.valueRanges || [];
      const prodRows = (vr[0] && vr[0].values) || [];
      const expRows = (vr[1] && vr[1].values) || [];
      const custRows = (vr[2] && vr[2].values) || [];

      let added = 0, updated = 0;
      const defaultBr = (st.branches && st.branches[0] && st.branches[0].id) || 'BR-01';

      // Safe bidirectional merge for Products (preserving stable SKU/ID)
      prodRows.forEach(r => {
        const sku = String(r[1] || r[0] || '').trim();
        const name = String(r[4] || '').trim();
        if (!sku || !name) return;
        const cost = Number(r[8] || 0);
        const sell = Number(r[9] || 0);
        const existing = (st.products || []).find(p => p.sku === sku);
        if (!existing) {
          const qty = Number(r[11] || 0);
          st.products.push({
            sku, barcode: r[2] || '', image: r[3] || window.FALLBACK_IMG, name,
            category: r[5] || 'General', brand: r[6] || '', description: r[7] || '',
            purchasePrice: cost, sellingPrice: sell, wholesalePrice: sell,
            minStock: 5, status: r[15] || 'Active', publishedToShop: true,
            branchStock: { [defaultBr]: qty }, totalPurchased: qty, totalSold: 0,
            createdAt: window.nowStr ? window.nowStr() : new Date().toISOString(),
            updatedAt: window.nowStr ? window.nowStr() : new Date().toISOString()
          });
          added++;
        } else if (Number(existing.sellingPrice) !== sell || Number(existing.purchasePrice) !== cost || existing.name !== name) {
          existing.name = name;
          existing.purchasePrice = cost;
          existing.sellingPrice = sell;
          existing.category = r[5] || existing.category;
          existing.updatedAt = window.nowStr ? window.nowStr() : new Date().toISOString();
          updated++;
        }
      });

      // Safe ID-deduplicated Expenses from Sheets
      expRows.forEach(r => {
        const id = String(r[0] || '').trim();
        const amt = Number(r[3] || 0);
        if (!id || amt <= 0) return;
        if (!(st.expenses || []).some(e => e.id === id)) {
          st.expenses.unshift({
            id, category: r[1] || 'Operations', description: r[2] || 'Sheet Expense',
            amount: amt, method: r[4] || 'Cash', branchId: defaultBr,
            date: r[6] || (window.todayDate ? window.todayDate() : new Date().toISOString().slice(0, 10)),
            recordedBy: r[8] || 'Google Sheets'
          });
          added++;
        }
      });

      // Safe ID-deduplicated Customers from Sheets
      custRows.forEach(r => {
        const id = String(r[0] || '').trim();
        const name = String(r[1] || '').trim();
        if (!id || !name) return;
        if (!(st.customers || []).some(c => c.id === id)) {
          st.customers.push({ id, name, phone: r[2] || '', email: '', type: r[6] || 'Retail', minOrderQty: 1 });
          added++;
        }
      });

      st.settings.googleSheetStatus = 'Up to Date';
      st.settings.googleSheetLastSync = new Date().toISOString();
      st.settings.googleSheetError = '';
      if (added || updated) {
        if (window.logAudit) window.logAudit(`Pulled from Google Sheets: ${added} added, ${updated} updated`);
        if (window.saveERP) window.saveERP();
      }
      if (!quiet || added || updated) {
        window.showToast(`Sheets Sync: ${added} added, ${updated} updated`);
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

  window.linkExistingGoogleSheetPrompt = function() {
    window.openModalHTML(`
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong class="font-display">Link Existing Google Sheet</strong>
        <button class="btn-outline" onclick="closeModal()">✕</button>
      </div>
      <div class="text-muted">Paste your existing 24BuySeven Google Sheets URL or File ID to reconnect without creating duplicates:</div>
      <input id="linkSheetUrlInput" class="input" placeholder="https://docs.google.com/spreadsheets/d/..." />
      <button class="btn-primary w-full" onclick="confirmLinkExistingSheet()">Verify &amp; Connect Workbook</button>
    `);
  };

  window.confirmLinkExistingSheet = async function() {
    const raw = (document.getElementById('linkSheetUrlInput')?.value || '').trim();
    const m = raw.match(/\/d\/([a-zA-Z0-9_-]+)/) || [null, raw];
    const id = m[1];
    if (!id || id.length < 10) { window.showToast('Enter a valid Google Sheet URL or ID'); return; }
    const token = window.getGoogleSheetsAccessToken ? window.getGoogleSheetsAccessToken() : '';
    if (!token) { window.showToast('Please authorize Google Sheets first'); return; }
    try {
      const meta = await gsFetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(id)}?fields=spreadsheetId,properties.title,spreadsheetUrl`, token);
      const st = getErp();
      st.settings.googleSheetId = meta.spreadsheetId;
      st.settings.googleSheetName = (meta.properties && meta.properties.title) || 'Linked Workbook';
      st.settings.googleSheetUrl = meta.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${meta.spreadsheetId}`;
      st.settings.googleSheetStatus = 'Connected';
      window.closeModal();
      if (window.saveERP) window.saveERP();
      window.showToast(`Linked workbook: ${st.settings.googleSheetName}`);
      if (window.renderApp) window.renderApp(false);
    } catch (err) {
      window.showToast('Could not access workbook: ' + err.message);
    }
  };
})();
