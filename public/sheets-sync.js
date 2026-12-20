// 24BuySeven — Complete Google Sheets Integration, 7-Tab App-Style Accounting Workbook,
// Bidirectional Synchronization, Offline Queue, Drive Auto-Provisioning & Styled .xlsx Exporter.
// Zero emojis: uses consistent 24BuySeven SVG icon system.

(function() {
  const SHEET_TABS = [
    'Dashboard',
    'Stock & Products',
    'Sales',
    'Expenses',
    'Purchases',
    'Customers & Suppliers',
    'Branches & Finance'
  ];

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

  // --- Build Clean 7-Tab App-Style Workbook from Live ERP State ---
  window.buildWorkbookTables = function(state) {
    const st = state || getErp() || {};
    const cfg = st.settings || {};
    const cur = cfg.currency || 'AED';
    const bizName = cfg.businessName || '24BuySeven';
    const prods = st.products || [];
    const sales = st.sales || [];
    const purchases = st.purchases || [];
    const expenses = st.expenses || [];
    const customers = st.customers || [];
    const suppliers = st.suppliers || [];
    const branches = st.branches || [];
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
    const lowStockProds = prods.filter(p => {
      const q = Object.values(p.branchStock || {}).reduce((a, b) => a + Number(b || 0), 0);
      return q <= Number(p.lowStockAlert || 5);
    });
    const safeEmail = window.safeDisplayEmail ? window.safeDisplayEmail(cfg.adminEmail) : '';
    const todayStr = window.todayDate ? window.todayDate() : new Date().toISOString().slice(0, 10);
    const todaySales = sales.filter(s => String(s.date || '').startsWith(todayStr)).reduce((sum, s) => sum + Number(s.totalAmount || 0), 0);

    // 1. Dashboard (App-Style KPI Grid + Branch Summary + Low Stock + Recent Activity)
    const dashboard = [
      [`${bizName} — Business Dashboard`, '', '', '', '', ''],
      [`Currency: ${cur}   |   Updated: ${new Date().toLocaleString()}   |   ${safeEmail || cfg.phone || '24BuySeven ERP'}`, '', '', '', '', ''],
      [],
      [`TOTAL SALES REVENUE (${cur})`, `GROSS PROFIT (${cur})`, `NET PROFIT (${cur})`, `TOTAL EXPENSES (${cur})`, `TOTAL PURCHASES (${cur})`, `OUTSTANDING DUE (${cur})`],
      [`=SUM(Sales!J2:J5000)`, `=SUM(Sales!J2:J5000)-SUMPRODUCT(Sales!F2:F5000,Sales!G2:G5000)`, `=B5-D5`, `=SUM(Expenses!E2:E5000)`, `=SUM(Purchases!H2:H5000)`, `=SUM(Sales!J2:J5000)-SUM(Sales!K2:K5000)`],
      [],
      [`TODAY'S SALES (${cur})`, 'TOTAL PRODUCTS', 'AVAILABLE STOCK UNITS', `STOCK COST VALUE (${cur})`, `POTENTIAL SALES VALUE (${cur})`, 'LOW STOCK ITEMS'],
      [todaySales, `=COUNTA('Stock & Products'!A2:A2000)`, `=SUM('Stock & Products'!H2:H2000)`, `=SUM('Stock & Products'!J2:J2000)`, `=SUM('Stock & Products'!K2:K2000)`, lowStockProds.length],
      [],
      ['BRANCH PERFORMANCE SUMMARY', '', '', '', '', ''],
      ['Branch Name', 'Location', 'Stock Units', `Sales (${cur})`, `Expenses (${cur})`, `Est. Profit (${cur})`],
      ...(branches.length ? branches.map(b => {
        const bStock = prods.reduce((sum, p) => sum + Number((p.branchStock && p.branchStock[b.id]) || 0), 0);
        const bSales = sales.filter(s => s.branchId === b.id);
        const bRev = bSales.reduce((sum, s) => sum + Number(s.totalAmount || 0), 0);
        const bCogs = bSales.reduce((sum, s) => sum + (s.items || []).reduce((a, i) => a + Number(i.unitCost || 0) * Number(i.qty || 0), 0), 0);
        const bExp = expenses.filter(e => e.branchId === b.id).reduce((sum, e) => sum + Number(e.amount || 0), 0);
        return [b.name, b.location || 'Main', bStock, bRev, bExp, bRev - bCogs - bExp];
      }) : [['Main Store', 'Primary', totalStockQty, totalSalesRev, totalExpenses, netProfit]]),
      [],
      ['LOW STOCK ALERTS (REORDER SOON)', '', '', '', '', ''],
      ['SKU', 'Product Name', 'Category', 'Available Stock', `Selling Price (${cur})`, 'Status'],
      ...(lowStockProds.length ? lowStockProds.slice(0, 12).map(p => {
        const q = Object.values(p.branchStock || {}).reduce((a, b) => a + Number(b || 0), 0);
        return [p.sku, p.name, p.category || 'General', q, Number(p.sellingPrice || 0), q <= 0 ? 'Out of Stock' : 'Low Stock'];
      }) : [['-', 'All products are well stocked', '-', 0, 0, 'Healthy']]),
      [],
      ['RECENT BUSINESS ACTIVITY', '', '', '', '', ''],
      ['Activity / Transaction', 'User', 'Timestamp', '', '', ''],
      ...(auditLogs.length ? auditLogs.slice(0, 10).map(l => [l.action || '', l.user || 'Owner', l.time || '', '', '', '']) : [['Workbook generated', u ? u.name : 'Owner', new Date().toISOString(), '', '', '']])
    ];

    // 2. Stock & Products
    const productsTab = [
      ['ProductID', 'SKU', 'Product Name', 'Category', 'Brand', `Purchase Price (${cur})`, `Selling Price (${cur})`, 'Available Stock', 'Qty Sold', `Stock Cost Value (${cur})`, `Potential Sales Value (${cur})`, `Est. Profit (${cur})`, 'Status', 'Branch', 'Last Updated'],
      ...prods.map((p, idx) => {
        const r = idx + 2;
        const qty = Object.values(p.branchStock || {}).reduce((a, b) => a + Number(b || 0), 0);
        const brNames = Object.keys(p.branchStock || {}).map(bid => (branches.find(b => b.id === bid)?.name || bid)).join(', ');
        return [
          p.sku, p.sku, p.name, p.category || 'General', p.brand || '',
          Number(p.purchasePrice || 0), Number(p.sellingPrice || 0),
          qty, Number(p.totalSold || 0),
          `=H${r}*F${r}`, `=H${r}*G${r}`, `=K${r}-J${r}`,
          p.status || 'Active', brNames || 'Main Store', p.updatedAt || p.createdAt || ''
        ];
      })
    ];

    // 3. Sales
    const salesTab = [
      ['SaleID', 'Invoice No', 'Date & Time', 'Product Name', 'Category', 'Qty', `Unit Cost (${cur})`, `Selling Price (${cur})`, `Discount (${cur})`, `Total Amount (${cur})`, `Amount Paid (${cur})`, 'Status', 'Method', 'Customer', 'Branch', 'Channel', 'Recorded By']
    ];
    sales.forEach(s => {
      const br = branches.find(b => b.id === s.branchId);
      const items = Array.isArray(s.items) && s.items.length ? s.items : [{ sku: '-', name: 'Sale', qty: 1, unitCost: 0, unitPrice: s.totalAmount }];
      items.forEach((it, idx) => {
        const prod = prods.find(p => p.sku === it.sku);
        salesTab.push([
          `${s.id}-${idx + 1}`, s.id, `${s.date || ''} ${s.time || ''}`.trim(),
          it.name || '', prod ? prod.category : 'General',
          Number(it.qty || 1), Number(it.unitCost || 0), Number(it.unitPrice || 0),
          idx === 0 ? Number(s.discount || 0) : 0,
          idx === 0 ? Number(s.totalAmount || 0) : Number(it.unitPrice || 0) * Number(it.qty || 1),
          idx === 0 ? Number(s.amountPaid || 0) : 0,
          s.status || 'Paid', s.method || 'Cash', s.customerName || 'Walk-in',
          br ? br.name : (s.branchId || 'Main Store'), s.channel || 'Offline', s.salesperson || ''
        ]);
      });
    });

    // 4. Expenses
    const expensesTab = [
      ['ExpenseID', 'Date', 'Category', 'Description', `Amount (${cur})`, 'Payment Method', 'Branch', 'Receipt', 'Recorded By'],
      ...expenses.map(e => {
        const br = branches.find(b => b.id === e.branchId);
        return [
          e.id, e.date || '', e.category || 'Operations', e.description || '',
          Number(e.amount || 0), e.method || 'Cash', br ? br.name : (e.branchId || 'Main Store'),
          e.photoUrl && !e.photoUrl.startsWith('data:') ? e.photoUrl : (e.photoUrl ? 'Attached' : ''),
          e.recordedBy || ''
        ];
      })
    ];

    // 5. Purchases
    const purchasesTab = [
      ['PurchaseID', 'Date', 'Supplier', 'Product', 'Category', 'Qty', `Unit Cost (${cur})`, `Total Cost (${cur})`, 'Status', 'Branch', 'Notes'],
      ...purchases.map(p => {
        const prod = prods.find(x => x.sku === p.sku);
        const br = branches.find(b => b.id === p.branchId);
        return [
          p.id, p.date || '', p.supplierName || p.supplierId || '', p.productName || p.sku,
          prod ? prod.category : 'General', Number(p.qty || 0), Number(p.unitCost || 0),
          Number(p.totalCost || 0), p.status || 'Paid', br ? br.name : (p.branchId || 'Main Store'), p.notes || ''
        ];
      })
    ];

    // 6. Customers & Suppliers
    const partiesTab = [
      ['PartyType', 'ID', 'Name', 'Contact Info', 'Orders / Purchases', `Total Amount (${cur})`, `Amount Paid (${cur})`, `Outstanding Balance (${cur})`, 'Tier / Category'],
      ...customers.map(c => {
        const cSales = sales.filter(s => s.customerId === c.id);
        const tot = cSales.reduce((sum, s) => sum + Number(s.totalAmount || 0), 0);
        const paid = cSales.reduce((sum, s) => sum + Number(s.amountPaid || 0), 0);
        return ['Customer', c.id, c.name, `${c.phone || ''} ${c.email || ''}`.trim(), cSales.length, tot, paid, Math.max(0, tot - paid), c.type || 'Retail'];
      }),
      ...suppliers.map(sup => {
        const sPo = purchases.filter(p => p.supplierId === sup.id);
        const tot = sPo.reduce((sum, p) => sum + Number(p.totalCost || 0), 0);
        const paid = sPo.reduce((sum, p) => sum + Number(p.amountPaid || 0), 0);
        return ['Supplier', sup.id, sup.name, `${sup.contact || ''} ${sup.phone || ''} ${sup.email || ''}`.trim(), sPo.length, tot, paid, Math.max(0, tot - paid), 'Supplier'];
      })
    ];

    // 7. Branches & Finance (Branches + Cash Ledger + Investors + Business Settings)
    let runBal = 0;
    const cashRows = [...cashLedger].reverse().map(c => {
      const amt = Number(c.amount || 0);
      runBal += amt;
      return [c.id, c.date || '', c.type || '', c.note || '', amt >= 0 ? amt : 0, amt < 0 ? Math.abs(amt) : 0, c.method || 'Cash', runBal];
    }).reverse();

    const financeTab = [
      [`${bizName} — Branches, Cash & Settings`, '', '', '', '', '', '', ''],
      [],
      ['BRANCHES & SHOPS', '', '', '', '', '', '', ''],
      ['BranchID', 'Branch Name', 'Location', 'Manager', 'Products', 'Current Stock', `Sales (${cur})`, `Cash Balance (${cur})`],
      ...branches.map(b => {
        const bStock = prods.reduce((sum, p) => sum + Number((p.branchStock && p.branchStock[b.id]) || 0), 0);
        const bRev = sales.filter(s => s.branchId === b.id).reduce((sum, s) => sum + Number(s.totalAmount || 0), 0);
        return [b.id, b.name, b.location || '', b.manager || '', prods.filter(p => p.branchStock && p.branchStock[b.id] > 0).length, bStock, bRev, Number(b.cashBalance || 0)];
      }),
      [],
      ['CASH & FINANCIAL LEDGER', '', '', '', '', '', '', ''],
      ['TransactionID', 'Date', 'Type', 'Description', `Received (${cur})`, `Spent (${cur})`, 'Method', `Running Balance (${cur})`],
      ...(cashRows.length ? cashRows : [['-', todayStr, 'Opening', 'No cash transactions recorded yet', 0, 0, 'Cash', 0]]),
      [],
      ['INVESTORS & SHAREHOLDERS', '', '', '', '', '', '', ''],
      ['InvestorID', 'Name', `Initial Capital (${cur})`, 'Share %', `Contributions (${cur})`, `Withdrawals (${cur})`, `Distributions (${cur})`, `Current Balance (${cur})`],
      ...(investors.length ? investors.map(inv => [
        inv.id, inv.name, Number(inv.initialCapital || 0), Number(inv.sharePct || 0),
        Number(inv.contributions || 0), Number(inv.withdrawals || 0), Number(inv.profitDistributed || 0),
        Number(inv.initialCapital || 0) + Number(inv.contributions || 0) - Number(inv.withdrawals || 0)
      ]) : [['-', 'No investors added', 0, 0, 0, 0, 0, 0]]),
      [],
      ['BUSINESS SETTINGS', '', '', '', '', '', '', ''],
      ['Setting', 'Value', '', '', '', '', '', ''],
      ['Business Name', bizName, '', '', '', '', '', ''],
      ['Currency', cur, '', '', '', '', '', ''],
      ['Contact Email', safeEmail || '', '', '', '', '', '', ''],
      ['Phone', cfg.phone || '', '', '', '', '', '', ''],
      ['Address', cfg.address || '', '', '', '', '', '', ''],
      ['Tax Rate (%)', Number(cfg.taxRate || 0), '', '', '', '', '', '']
    ];

    return {
      'Dashboard': dashboard,
      'Stock & Products': productsTab,
      'Sales': salesTab,
      'Expenses': expensesTab,
      'Purchases': purchasesTab,
      'Customers & Suppliers': partiesTab,
      'Branches & Finance': financeTab
    };
  };

  // --- Styled OOXML .xlsx Generator (Matching App Dashboard & Brand Colors) ---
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

  function isIntColumn(tabName, cIdx) {
    if (tabName === 'Stock & Products') return cIdx === 7 || cIdx === 8;
    if (tabName === 'Sales') return cIdx === 5;
    if (tabName === 'Purchases') return cIdx === 5;
    if (tabName === 'Customers & Suppliers') return cIdx === 4;
    return false;
  }

  function cellStyleFor(tabName, rIdx, cIdx, val, rows) {
    if (tabName === 'Dashboard') {
      if (rIdx === 0) return 1;
      if (rIdx === 1) return 2;
      if (rIdx === 3 || rIdx === 6) return 5;
      if (rIdx === 4) return (cIdx === 1 || cIdx === 2) ? 8 : 6;
      if (rIdx === 7) return (cIdx === 1 || cIdx === 2 || cIdx === 5) ? 7 : 6;
      const firstCell = String((rows[rIdx] && rows[rIdx][0]) || '');
      if (['BRANCH PERFORMANCE SUMMARY', 'LOW STOCK ALERTS (REORDER SOON)', 'RECENT BUSINESS ACTIVITY'].includes(firstCell)) return 3;
      if (['Branch Name', 'SKU', 'Activity / Transaction'].includes(firstCell)) return 4;
      const isOdd = rIdx % 2 === 1;
      if (typeof val === 'number') {
        if (cIdx === 2 || cIdx === 3) return isOdd ? 14 : 13;
        return isOdd ? 12 : 11;
      }
      return isOdd ? 10 : 9;
    }

    if (tabName === 'Branches & Finance') {
      if (rIdx === 0) return 1;
      const firstCell = String((rows[rIdx] && rows[rIdx][0]) || '');
      if (['BRANCHES & SHOPS', 'CASH & FINANCIAL LEDGER', 'INVESTORS & SHAREHOLDERS', 'BUSINESS SETTINGS'].includes(firstCell)) return 3;
      if (['BranchID', 'TransactionID', 'InvestorID', 'Setting'].includes(firstCell)) return 4;
      const isOdd = rIdx % 2 === 1;
      if (typeof val === 'number') return isOdd ? 12 : 11;
      return isOdd ? 10 : 9;
    }

    if (rIdx === 0) return 4;
    const isOdd = rIdx % 2 === 1;
    const sVal = String(val === null || val === undefined ? '' : val);
    if (typeof val === 'number' || sVal.startsWith('=')) {
      if (isIntColumn(tabName, cIdx)) return isOdd ? 14 : 13;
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
      const isDataTab = n !== 'Dashboard' && n !== 'Branches & Finance';
      const maxColRef = colLetter(Math.max(0, widths.length - 1));
      const merges = [];
      if (n === 'Dashboard') {
        merges.push('A1:F1', 'A2:F2');
        rows.forEach((r, rIdx) => {
          const first = String((r && r[0]) || '');
          if (['BRANCH PERFORMANCE SUMMARY', 'LOW STOCK ALERTS (REORDER SOON)', 'RECENT BUSINESS ACTIVITY'].includes(first)) {
            merges.push(`A${rIdx + 1}:F${rIdx + 1}`);
          }
        });
      } else if (n === 'Branches & Finance') {
        merges.push('A1:H1');
        rows.forEach((r, rIdx) => {
          const first = String((r && r[0]) || '');
          if (['BRANCHES & SHOPS', 'CASH & FINANCIAL LEDGER', 'INVESTORS & SHAREHOLDERS', 'BUSINESS SETTINGS'].includes(first)) {
            merges.push(`A${rIdx + 1}:H${rIdx + 1}`);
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
      let ht = 21;
      if ((n === 'Dashboard' || n === 'Branches & Finance') && rIdx === 0) ht = 30;
      else if (n === 'Dashboard' && (rIdx === 4 || rIdx === 7)) ht = 28;
      else if (rIdx === 0) ht = 25;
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
    const biz = ((st && st.settings && st.settings.businessName) || '24buyseven').toLowerCase().replace(/[^a-z0-9]+/g, '_');
    const fn = `${biz}_workbook_${new Date().toISOString().slice(0, 10)}.xlsx`;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = fn;
    document.body.appendChild(a); a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 1000);
    if (window.showToast) window.showToast(`Downloaded ${fn} (7 styled tabs)`);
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

  async function applyGoogleSheetStyling(token, sheetId, sheetsMeta) {
    const requests = [];
    (sheetsMeta || []).forEach(sh => {
      const sid = sh.properties.sheetId;
      const title = sh.properties.title;
      const isDash = title === 'Dashboard';
      if (isDash) {
        requests.push({
          mergeCells: { range: { sheetId: sid, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: 6 }, mergeType: 'MERGE_ALL' }
        }, {
          mergeCells: { range: { sheetId: sid, startRowIndex: 1, endRowIndex: 2, startColumnIndex: 0, endColumnIndex: 6 }, mergeType: 'MERGE_ALL' }
        }, {
          repeatCell: {
            range: { sheetId: sid, startRowIndex: 0, endRowIndex: 2, startColumnIndex: 0, endColumnIndex: 6 },
            cell: { userEnteredFormat: { backgroundColor: { red: 0.06, green: 0.09, blue: 0.16 }, textFormat: { foregroundColor: { red: 1, green: 1, blue: 1 }, bold: true, fontSize: 13 } } },
            fields: 'userEnteredFormat(backgroundColor,textFormat)'
          }
        }, {
          repeatCell: {
            range: { sheetId: sid, startRowIndex: 3, endRowIndex: 4, startColumnIndex: 0, endColumnIndex: 6 },
            cell: { userEnteredFormat: { backgroundColor: { red: 0.95, green: 0.96, blue: 0.98 }, textFormat: { foregroundColor: { red: 0.28, green: 0.33, blue: 0.41 }, bold: true, fontSize: 9 }, horizontalAlignment: 'CENTER' } },
            fields: 'userEnteredFormat(backgroundColor,textFormat,horizontalAlignment)'
          }
        }, {
          repeatCell: {
            range: { sheetId: sid, startRowIndex: 6, endRowIndex: 7, startColumnIndex: 0, endColumnIndex: 6 },
            cell: { userEnteredFormat: { backgroundColor: { red: 0.95, green: 0.96, blue: 0.98 }, textFormat: { foregroundColor: { red: 0.28, green: 0.33, blue: 0.41 }, bold: true, fontSize: 9 }, horizontalAlignment: 'CENTER' } },
            fields: 'userEnteredFormat(backgroundColor,textFormat,horizontalAlignment)'
          }
        }, {
          repeatCell: {
            range: { sheetId: sid, startRowIndex: 4, endRowIndex: 5, startColumnIndex: 0, endColumnIndex: 6 },
            cell: { userEnteredFormat: { textFormat: { bold: true, fontSize: 13 }, numberFormat: { type: 'NUMBER', pattern: '#,##0.00' }, horizontalAlignment: 'CENTER' } },
            fields: 'userEnteredFormat(textFormat,numberFormat,horizontalAlignment)'
          }
        }, {
          repeatCell: {
            range: { sheetId: sid, startRowIndex: 7, endRowIndex: 8, startColumnIndex: 0, endColumnIndex: 6 },
            cell: { userEnteredFormat: { textFormat: { bold: true, fontSize: 13 }, horizontalAlignment: 'CENTER' } },
            fields: 'userEnteredFormat(textFormat,horizontalAlignment)'
          }
        });
      } else {
        requests.push({
          repeatCell: {
            range: { sheetId: sid, startRowIndex: 0, endRowIndex: 1 },
            cell: { userEnteredFormat: { backgroundColor: { red: 0.12, green: 0.16, blue: 0.23 }, textFormat: { foregroundColor: { red: 0.98, green: 0.98, blue: 0.99 }, bold: true } } },
            fields: 'userEnteredFormat(backgroundColor,textFormat)'
          }
        });
      }
      requests.push({
        autoResizeDimensions: { dimensions: { sheetId: sid, dimension: 'COLUMNS', startIndex: 0, endIndex: 17 } }
      });
    });
    if (requests.length) {
      await gsFetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}:batchUpdate`, token, {
        method: 'POST',
        body: JSON.stringify({ requests })
      }).catch(() => {});
    }
  }

  async function createWorkbookInDrive(token, state, ak) {
    const title = `24BuySeven — ${(state.settings && state.settings.businessName) || 'Business Workbook'}`;
    const created = await gsFetch('https://sheets.googleapis.com/v4/spreadsheets', token, {
      method: 'POST',
      body: JSON.stringify({
        properties: { title, locale: 'en_US', timeZone: 'Asia/Dubai' },
        sheets: SHEET_TABS.map((t, i) => ({
          properties: {
            title: t,
            tabColor: i === 0 ? { red: 0.06, green: 0.09, blue: 0.16 } : { red: 0.90, green: 0.63, blue: 0.13 },
            gridProperties: { frozenRowCount: t === 'Dashboard' || t === 'Branches & Finance' ? 0 : 1 }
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
            addSheet: { properties: { title: t, gridProperties: { frozenRowCount: t === 'Dashboard' || t === 'Branches & Finance' ? 0 : 1 } } }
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
      window.showToast(isNew ? 'Created 7-tab Google Sheets workbook & synced!' : 'Reconnected to existing Google Sheets workbook!');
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
        await ensureSheetTabsExist(token, st.settings.googleSheetId);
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
      const ranges = ['Stock & Products!A2:O1000', 'Expenses!A2:I1000', 'Customers & Suppliers!A2:I1000'].map(r => `ranges=${encodeURIComponent(r)}`).join('&');
      const res = await gsFetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(st.settings.googleSheetId)}/values:batchGet?${ranges}`, token);
      const vr = res.valueRanges || [];
      const prodRows = (vr[0] && vr[0].values) || [];
      const expRows = (vr[1] && vr[1].values) || [];
      const partyRows = (vr[2] && vr[2].values) || [];

      let added = 0, updated = 0;
      const defaultBr = (st.branches && st.branches[0] && st.branches[0].id) || 'BR-01';

      // Safe bidirectional merge for Stock & Products
      prodRows.forEach(r => {
        const sku = String(r[1] || r[0] || '').trim();
        const name = String(r[2] || '').trim();
        if (!sku || !name) return;
        const cost = Number(r[5] || 0);
        const sell = Number(r[6] || 0);
        const qty = Number(r[7] || 0);
        const existing = (st.products || []).find(p => p.sku === sku);
        if (!existing) {
          st.products.push({
            sku, name, category: r[3] || 'General', brand: r[4] || '',
            purchasePrice: cost, sellingPrice: sell, wholesalePrice: sell,
            status: r[12] || 'Active', branchStock: { [defaultBr]: qty },
            totalPurchased: qty, totalSold: Number(r[8] || 0),
            createdAt: window.nowStr ? window.nowStr() : new Date().toISOString()
          });
          added++;
        } else if (existing.name !== name || Number(existing.purchasePrice) !== cost || Number(existing.sellingPrice) !== sell) {
          existing.name = name;
          existing.purchasePrice = cost;
          existing.sellingPrice = sell;
          if (r[3]) existing.category = r[3];
          existing.updatedAt = window.nowStr ? window.nowStr() : new Date().toISOString();
          updated++;
        }
      });

      // Safe ID-deduplicated Expenses from Sheets
      expRows.forEach(r => {
        const id = String(r[0] || '').trim();
        const amt = Number(r[4] || 0);
        if (!id || amt <= 0) return;
        if (!(st.expenses || []).some(e => e.id === id)) {
          st.expenses.unshift({
            id, date: r[1] || (window.todayDate ? window.todayDate() : new Date().toISOString().slice(0, 10)),
            category: r[2] || 'Operations', description: r[3] || 'Sheet Expense',
            amount: amt, method: r[5] || 'Cash', branchId: defaultBr,
            recordedBy: r[8] || 'Google Sheets'
          });
          added++;
        }
      });

      // Safe ID-deduplicated Customers & Suppliers from Sheets
      partyRows.forEach(r => {
        const pType = String(r[0] || '').trim().toLowerCase();
        const id = String(r[1] || '').trim();
        const name = String(r[2] || '').trim();
        if (!id || !name) return;
        if (pType === 'supplier') {
          if (!(st.suppliers || []).some(s => s.id === id)) {
            st.suppliers.push({ id, name, phone: r[3] || '', email: '' });
            added++;
          }
        } else {
          if (!(st.customers || []).some(c => c.id === id)) {
            st.customers.push({ id, name, phone: r[3] || '', email: '', type: r[8] || 'Retail', minOrderQty: 1 });
            added++;
          }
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
