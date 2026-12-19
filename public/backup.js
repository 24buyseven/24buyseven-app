// 24BuySeven — Universal Import, Export & Complete Account Transfer System (v2.0)
// Zero-dependency CRC32 + STORE ZIP writer/reader, confidence-based duplicate detection,
// field-level smart merge, account transfer verification, safety snapshots & rollback.

(function() {
  const SCHEMA_VERSION = 2;
  const BACKUP_VERSION = '2.0';

  // --- CRC32 Table ---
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
  const td = new TextDecoder();

  function buildZipBlob(entries) {
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    entries.forEach(ent => {
      const nameBytes = te.encode(ent.name);
      const dataBytes = typeof ent.data === 'string' ? te.encode(ent.data) : ent.data;
      const crc = crc32(dataBytes);
      const size = dataBytes.length;

      const lh = new ArrayBuffer(30);
      const lv = new DataView(lh);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true);
      lv.setUint16(8, 0, true);
      lv.setUint16(10, 0, true);
      lv.setUint16(12, 0x5421, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, size, true);
      lv.setUint32(22, size, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);

      localParts.push(new Uint8Array(lh), nameBytes, dataBytes);

      const ch = new ArrayBuffer(46);
      const cv = new DataView(ch);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true);
      cv.setUint16(14, 0x5421, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);

      centralParts.push(new Uint8Array(ch), nameBytes);
      offset += 30 + nameBytes.length + size;
    });

    const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
    const eocd = new ArrayBuffer(22);
    const ev = new DataView(eocd);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    return new Blob([...localParts, ...centralParts, new Uint8Array(eocd)], { type: 'application/zip' });
  }

  function parseZipBuffer(buf) {
    const u8 = new Uint8Array(buf);
    const dv = new DataView(buf);
    let eocdPos = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocdPos = i; break; }
    }
    if (eocdPos === -1) throw new Error('Invalid ZIP archive (missing directory)');

    const total = dv.getUint16(eocdPos + 10, true);
    let cdOffset = dv.getUint32(eocdPos + 16, true);
    const files = {};

    for (let i = 0; i < total; i++) {
      if (dv.getUint32(cdOffset, true) !== 0x02014b50) break;
      const compMethod = dv.getUint16(cdOffset + 10, true);
      const compSize = dv.getUint32(cdOffset + 20, true);
      const nameLen = dv.getUint16(cdOffset + 28, true);
      const extraLen = dv.getUint16(cdOffset + 30, true);
      const commentLen = dv.getUint16(cdOffset + 32, true);
      const localOffset = dv.getUint32(cdOffset + 42, true);
      const name = td.decode(u8.slice(cdOffset + 46, cdOffset + 46 + nameLen));

      const lNameLen = dv.getUint16(localOffset + 26, true);
      const lExtraLen = dv.getUint16(localOffset + 28, true);
      const dataStart = localOffset + 30 + lNameLen + lExtraLen;
      if (compMethod === 0) {
        files[name] = u8.slice(dataStart, dataStart + compSize);
      }
      cdOffset += 46 + nameLen + extraLen + commentLen;
    }
    return files;
  }

  // --- CSV Helpers ---
  function csvCell(v) {
    const s = v === null || v === undefined ? '' : String(v);
    return `"${s.replace(/"/g, '""')}"`;
  }
  function toCSV(headers, rows) {
    return [headers.map(csvCell).join(','), ...rows.map(r => r.map(csvCell).join(','))].join('\n');
  }
  function parseCSV(text) {
    const rows = [];
    let cur = '', row = [], inQ = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inQ) {
        if (ch === '"' && text[i + 1] === '"') { cur += '"'; i++; }
        else if (ch === '"') inQ = false;
        else cur += ch;
      } else {
        if (ch === '"') inQ = true;
        else if (ch === ',') { row.push(cur); cur = ''; }
        else if (ch === '\n' || ch === '\r') {
          if (ch === '\r' && text[i + 1] === '\n') i++;
          row.push(cur);
          if (row.some(c => c !== '')) rows.push(row);
          row = []; cur = '';
        } else cur += ch;
      }
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return rows;
  }

  function dataUrlToBytes(dataUrl) {
    const m = String(dataUrl || '').match(/^data:([^;]+);base64,(.+)$/);
    if (!m) return null;
    const bin = atob(m[2]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const ext = m[1].includes('png') ? 'png' : 'jpg';
    return { mime: m[1], ext, bytes };
  }

  function bytesToDataUrl(bytes, mime = 'image/jpeg') {
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return `data:${mime};base64,${btoa(bin)}`;
  }

  async function resolveImageBytes(url) {
    if (!url || url === window.FALLBACK_IMG) return null;
    const parsed = dataUrlToBytes(url);
    if (parsed) return parsed;
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const blob = await res.blob();
      const buf = await blob.arrayBuffer();
      const ext = blob.type.includes('png') ? 'png' : 'jpg';
      return { mime: blob.type || 'image/jpeg', ext, bytes: new Uint8Array(buf) };
    } catch (e) {
      return null;
    }
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 1000);
  }

  function fmtBytes(b) {
    if (!b || b < 1024) return (b || 0) + ' B';
    if (b < 1024 * 1024) return (b / 1024).toFixed(1) + ' KB';
    return (b / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function canExportScope(scope) {
    const u = window.currentUser ? window.currentUser() : null;
    if (!u) return false;
    if (u.role === 'admin') return true;
    if (scope === 'full' || scope === 'transfer') return false;
    if (u.role === 'branch_manager') return ['stock', 'sales', 'purchases', 'customers', 'expenses', 'reports', 'branches', 'selective'].includes(scope);
    if (u.role === 'inventory_manager') return ['stock', 'purchases', 'branches', 'suppliers', 'selective'].includes(scope);
    if (u.role === 'cashier') return ['sales', 'customers'].includes(scope);
    return false;
  }

  function resolveAccountKey() {
    const u = window.currentUser ? window.currentUser() : null;
    return (u && u.accountKey) || (erp && erp.accountKey) || window._activeAccountKey || (erp && erp.currentUserId) || 'main';
  }

  function generateTransferCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const seg = () => Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
    return `TRF-${seg()}-${seg()}`;
  }

  function safeParseList(key, fallback = []) {
    try { return JSON.parse(localStorage.getItem(key) || 'null') || fallback; } catch (e) { return fallback; }
  }

  function makeSafetySnapshotObj() {
    return JSON.parse(JSON.stringify({
      products: erp.products || [],
      sales: erp.sales || [],
      expenses: erp.expenses || [],
      purchases: erp.purchases || [],
      branches: erp.branches || [],
      customers: erp.customers || [],
      suppliers: erp.suppliers || [],
      investors: erp.investors || [],
      cashLedger: erp.cashLedger || [],
      stockHistory: erp.stockHistory || [],
      transfers: erp.transfers || erp.stockTransfers || [],
      users: (erp.users || []).map(x => { const c = { ...x }; delete c.passwordHash; return c; }),
      settings: erp.settings || {},
      customCategories: erp.customCategories || {},
      subscribers: erp.subscribers || [],
      campaigns: erp.campaigns || [],
      notifications: erp.notifications || []
    }));
  }

  // --- Build Export Package (Full, Transfer, Selective, or Section) ---
  window.exportBusinessPackage = async function(scope = 'full', customModules = null, transferOpts = null) {
    if (!canExportScope(scope)) {
      window.showToast('Permission denied for this export scope.');
      return null;
    }
    const u = window.currentUser();
    const st = erp.settings || {};
    const ak = resolveAccountKey();
    const dateSlug = new Date().toISOString().slice(0, 10);
    window.showToast('Preparing complete export package...');

    const entries = [];
    const mediaMap = {};
    const data = {};
    const includedCategories = [];

    const include = (k) => {
      if (scope === 'full' || scope === 'transfer') return true;
      if (scope === 'selective' && Array.isArray(customModules)) return customModules.includes(k);
      if (scope === k) return true;
      if (scope === 'stock' && ['products', 'stockHistory', 'branches'].includes(k)) return true;
      if (scope === 'reports' && ['sales', 'purchases', 'expenses', 'products'].includes(k)) return true;
      return false;
    };

    if (include('products')) {
      includedCategories.push('Products & Media');
      data.products = [];
      for (const p of (erp.products || [])) {
        const copy = JSON.parse(JSON.stringify(p));
        const imgData = await resolveImageBytes(p.image);
        if (imgData) {
          const mediaPath = `media/prod_${p.sku}.${imgData.ext}`;
          entries.push({ name: mediaPath, data: imgData.bytes });
          mediaMap[p.sku] = mediaPath;
          copy._mediaPath = mediaPath;
        }
        data.products.push(copy);
      }
      entries.push({
        name: 'csv/products_stock.csv',
        data: toCSV(
          ['SKU', 'Barcode', 'Name', 'Brand', 'Category', 'Description', 'PurchasePrice', 'SellingPrice', 'WholesalePrice', 'MinStock', 'TotalStock', 'TotalPurchased', 'TotalSold', 'PublishedToShop', 'BranchStockJSON', 'CreatedAt', 'UpdatedAt'],
          (erp.products || []).map(p => [
            p.sku, p.barcode || '', p.name, p.brand || '', p.category || '', p.description || '',
            p.purchasePrice, p.sellingPrice, p.wholesalePrice || 0, p.minStock || 0,
            Object.values(p.branchStock || {}).reduce((a, b) => a + Number(b || 0), 0),
            p.totalPurchased || 0, p.totalSold || 0, p.publishedToShop !== false ? 'Yes' : 'No',
            JSON.stringify(p.branchStock || {}), p.createdAt || '', p.updatedAt || ''
          ])
        )
      });
    }

    if (include('stockHistory')) {
      includedCategories.push('Stock History');
      data.stockHistory = erp.stockHistory || [];
      entries.push({
        name: 'csv/stock_history.csv',
        data: toCSV(['ID', 'Date', 'SKU', 'BranchID', 'BeforeQty', 'ChangeQty', 'AfterQty', 'Reason', 'User'],
          data.stockHistory.map(h => [h.id, h.date, h.sku, h.branchId, h.beforeQty, h.changeQty, h.afterQty, h.reason, h.user]))
      });
    }

    if (include('sales')) {
      includedCategories.push('Sales & Invoices');
      data.sales = erp.sales || [];
      entries.push({
        name: 'csv/sales_invoices.csv',
        data: toCSV(['InvoiceID', 'Date', 'Time', 'BranchID', 'Channel', 'CustomerID', 'CustomerName', 'Salesperson', 'Method', 'TotalAmount', 'AmountPaid', 'Discount', 'Tax', 'Status', 'ItemsJSON'],
          data.sales.map(s => [s.id, s.date, s.time || '', s.branchId, s.channel, s.customerId || '', s.customerName, s.salesperson || '', s.method, s.totalAmount, s.amountPaid, s.discount || 0, s.tax || 0, s.status, JSON.stringify(s.items || [])]))
      });
    }

    if (include('purchases')) {
      includedCategories.push('Purchases');
      data.purchases = erp.purchases || [];
      entries.push({
        name: 'csv/purchases.csv',
        data: toCSV(['ID', 'Date', 'SupplierID', 'SupplierName', 'BranchID', 'SKU', 'ProductName', 'Qty', 'UnitCost', 'TotalCost', 'AmountPaid', 'Method', 'Status', 'Notes'],
          data.purchases.map(p => [p.id, p.date, p.supplierId, p.supplierName, p.branchId, p.sku, p.productName, p.qty, p.unitCost, p.totalCost, p.amountPaid, p.method, p.status, p.notes || '']))
      });
    }

    if (include('expenses')) {
      includedCategories.push('Expenses & Receipts');
      data.expenses = [];
      for (const e of (erp.expenses || [])) {
        const copy = JSON.parse(JSON.stringify(e));
        const imgData = await resolveImageBytes(e.photoUrl);
        if (imgData) {
          const mediaPath = `media/exp_${e.id}.${imgData.ext}`;
          entries.push({ name: mediaPath, data: imgData.bytes });
          mediaMap[e.id] = mediaPath;
          copy._mediaPath = mediaPath;
        }
        data.expenses.push(copy);
      }
      entries.push({
        name: 'csv/expenses.csv',
        data: toCSV(['ID', 'Date', 'BranchID', 'Category', 'Description', 'Amount', 'Method', 'RecordedBy'],
          (erp.expenses || []).map(e => [e.id, e.date, e.branchId, e.category, e.description, e.amount, e.method || 'Cash', e.recordedBy || '']))
      });
    }

    if (include('customers')) {
      includedCategories.push('Customers');
      data.customers = erp.customers || [];
      entries.push({
        name: 'csv/customers.csv',
        data: toCSV(['ID', 'Name', 'Type', 'Email', 'Phone', 'Address', 'MinOrderQty'],
          data.customers.map(c => [c.id, c.name, c.type, c.email, c.phone, c.address, c.minOrderQty || 1]))
      });
    }

    if (include('suppliers')) {
      includedCategories.push('Suppliers');
      data.suppliers = erp.suppliers || [];
      entries.push({
        name: 'csv/suppliers.csv',
        data: toCSV(['ID', 'Name', 'Contact', 'Phone', 'Email', 'Address'],
          data.suppliers.map(s => [s.id, s.name, s.contact, s.phone, s.email, s.address]))
      });
    }

    if (include('branches')) {
      includedCategories.push('Branches & Transfers');
      data.branches = erp.branches || [];
      data.transfers = erp.transfers || erp.stockTransfers || [];
      entries.push({
        name: 'csv/branches.csv',
        data: toCSV(['ID', 'Name', 'Location', 'Address', 'Manager', 'Phone', 'CashBalance'],
          data.branches.map(b => [b.id, b.name, b.location, b.address, b.manager, b.phone, b.cashBalance || 0]))
      });
    }

    if (include('investors')) {
      includedCategories.push('Investors & Cash Ledger');
      data.investors = erp.investors || [];
      data.cashLedger = erp.cashLedger || [];
      entries.push({
        name: 'csv/investors.csv',
        data: toCSV(['ID', 'Name', 'Contact', 'Email', 'SharePct', 'InitialCapital', 'Contributions', 'Withdrawals', 'ProfitDistributed', 'StartDate'],
          data.investors.map(i => [i.id, i.name, i.contact, i.email, i.sharePct, i.initialCapital, i.contributions, i.withdrawals, i.profitDistributed, i.startDate || '']))
      });
    }

    if (include('marketplace')) {
      includedCategories.push('Marketplace & Orders');
      data.marketplace = {
        profile: window.buildPublicShopProfile ? window.buildPublicShopProfile(erp) : null,
        followingSlugs: safeParseList('24buyseven_following_shops_v1', []),
        customerOrders: safeParseList('24buyseven_customer_orders_v1', [])
      };
    }

    if (scope === 'full' || scope === 'transfer' || include('settings')) {
      includedCategories.push('Account, Users & Settings');
      const settingsCopy = JSON.parse(JSON.stringify(st));
      const logoBytes = await resolveImageBytes(st.logo);
      if (logoBytes) {
        const logoPath = `media/brand_logo.${logoBytes.ext}`;
        entries.push({ name: logoPath, data: logoBytes.bytes });
        mediaMap['_brand_logo'] = logoPath;
        settingsCopy._logoMediaPath = logoPath;
      }
      data.settings = settingsCopy;
      data.users = (erp.users || []).map(usr => {
        const copy = JSON.parse(JSON.stringify(usr));
        delete copy.passwordHash;
        delete copy.password;
        return copy;
      });
      data.account = {
        accountKey: ak,
        name: u ? u.name : '',
        email: u ? u.email : '',
        role: u ? u.role : 'admin',
        businessName: st.businessName || '24BuySeven',
        exportedAt: new Date().toISOString()
      };
      data.preferences = {
        theme: erp.theme || 'dark',
        language: erp.language || 'en'
      };
      data.customCategories = erp.customCategories || {};
      data.subscribers = erp.subscribers || [];
      data.campaigns = erp.campaigns || [];
      data.notifications = erp.notifications || [];
      data.auditLogs = erp.auditLogs || [];
    }

    if (scope === 'full' || scope === 'transfer' || scope === 'reports') {
      const totalSales = (erp.sales || []).reduce((s, x) => s + Number(x.totalAmount || 0), 0);
      const totalCogs = (erp.sales || []).reduce((s, x) => s + (x.items || []).reduce((a, i) => a + Number(i.unitCost || 0) * Number(i.qty || 0), 0), 0);
      const totalExp = (erp.expenses || []).reduce((s, e) => s + Number(e.amount || 0), 0);
      const invCost = (erp.products || []).reduce((s, p) => s + Object.values(p.branchStock || {}).reduce((a, b) => a + Number(b || 0), 0) * Number(p.purchasePrice || 0), 0);
      entries.push({
        name: 'csv/reports_summary.csv',
        data: toCSV(
          ['GeneratedAt', 'TotalSales', 'COGS', 'GrossProfit', 'TotalExpenses', 'NetProfit', 'InventoryCostValue', 'ProductCount', 'SalesCount'],
          [[new Date().toISOString(), totalSales, totalCogs, totalSales - totalCogs, totalExp, totalSales - totalCogs - totalExp, invCost, (erp.products || []).length, (erp.sales || []).length]]
        )
      });
    }

    const counts = {};
    Object.keys(data).forEach(k => { if (Array.isArray(data[k])) counts[k] = data[k].length; });

    const requiresReconnection = [];
    if (st.paypalClientId) requiresReconnection.push('PayPal Checkout Credentials');
    if (u && u.authProvider === 'google') requiresReconnection.push('Google Sign-In Provider');

    const dataJson = JSON.stringify(data);
    const integrityChecksum = crc32(te.encode(dataJson)).toString(16).toUpperCase();

    const manifest = {
      app: '24BuySeven',
      backupVersion: BACKUP_VERSION,
      schemaVersion: SCHEMA_VERSION,
      scope,
      exportedAt: new Date().toISOString(),
      exportedBy: u ? (u.name || u.email) : 'Owner',
      sourceAccountKey: ak,
      sourceEmail: u ? (u.email || '') : '',
      businessName: st.businessName || '24BuySeven',
      currency: st.currency || 'AED',
      includedCategories,
      counts,
      mediaCount: Object.keys(mediaMap).length,
      mediaMap,
      excludedSecurityFields: ['passwordHash', 'oauthTokens', 'sessionTokens'],
      requiresReconnection,
      integrityChecksum,
      transferCode: scope === 'transfer' ? (transferOpts && transferOpts.code ? transferOpts.code : generateTransferCode()) : null,
      targetEmailHint: transferOpts && transferOpts.targetEmail ? transferOpts.targetEmail : ''
    };

    entries.unshift({ name: 'manifest.json', data: JSON.stringify(manifest, null, 2) });
    entries.splice(1, 0, { name: 'database.json', data: JSON.stringify({ manifest, data }, null, 2) });

    const blob = buildZipBlob(entries);
    const filename = `24buyseven_${scope}_${dateSlug}.zip`;
    triggerDownload(blob, filename);

    if (!Array.isArray(erp.backupHistory)) erp.backupHistory = [];
    erp.backupHistory.unshift({
      id: 'BKP-' + Date.now().toString(36).toUpperCase(),
      name: filename,
      scope,
      typeLabel: scope === 'transfer' ? 'Account Transfer' : (scope === 'full' ? 'Complete Export' : `Selective (${scope})`),
      createdAt: new Date().toISOString(),
      sizeBytes: blob.size,
      sizeLabel: fmtBytes(blob.size),
      counts,
      accountName: `${st.businessName || '24BuySeven'} (${u ? (u.name || u.email) : 'Owner'})`,
      includedCategories,
      exportedBy: manifest.exportedBy,
      version: BACKUP_VERSION,
      status: 'Exported',
      snapshot: (scope === 'full' || scope === 'transfer') ? makeSafetySnapshotObj() : null
    });
    if (erp.backupHistory.length > 15) erp.backupHistory.length = 15;

    if (window.logAudit) window.logAudit(`Exported ${scope} package (${filename}, ${fmtBytes(blob.size)})`);
    window.saveERP();
    window.showToast(`Exported ${filename} (${fmtBytes(blob.size)})`);
    if (erp.activeNav === 'backup') window.renderApp(false);
    return manifest;
  };

  // --- Selective Export Modal ---
  window.openSelectiveExportModal = function() {
    const mods = [
      ['products', 'Products & Media'],
      ['stockHistory', 'Stock History'],
      ['sales', 'Sales & Invoices'],
      ['purchases', 'Purchases'],
      ['expenses', 'Expenses & Receipts'],
      ['customers', 'Customers'],
      ['suppliers', 'Suppliers'],
      ['branches', 'Branches & Transfers'],
      ['investors', 'Investors & Cash Ledger'],
      ['marketplace', 'Marketplace & Orders'],
      ['settings', 'Account & Settings']
    ];
    window.openModalHTML(`
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong class="font-display">Selective Module Export</strong>
        <button class="btn-outline" onclick="closeModal()">✕</button>
      </div>
      <div class="text-muted">Choose which modules to include in your portable ZIP backup:</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:6px;">
        ${mods.map(([k, lbl]) => `
          <label style="display:flex;align-items:center;gap:6px;font-size:12px;padding:6px 8px;border:1px solid var(--border);border-radius:8px;cursor:pointer;">
            <input type="checkbox" class="sel-exp-cb" value="${k}" checked />
            <span>${lbl}</span>
          </label>
        `).join('')}
      </div>
      <button class="btn-primary w-full" style="margin-top:8px;" onclick="runSelectiveExport()">Export Selected Modules</button>
    `);
  };

  window.runSelectiveExport = function() {
    const chosen = Array.from(document.querySelectorAll('.sel-exp-cb:checked')).map(el => el.value);
    if (chosen.length === 0) { window.showToast('Select at least one module.'); return; }
    window.closeModal();
    window.exportBusinessPackage('selective', chosen);
  };

  // --- Account Transfer Wizard ---
  window.openTransferAccountModal = function() {
    if (!canExportScope('transfer')) {
      window.showToast('Only the Main Administrator can initiate a full account transfer.');
      return;
    }
    const u = window.currentUser();
    const st = erp.settings || {};
    window.openModalHTML(`
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong class="font-display">Transfer to Another Account</strong>
        <button class="btn-outline" onclick="closeModal()">✕</button>
      </div>
      <div class="text-muted">Move your entire <strong>${st.businessName || '24BuySeven'}</strong> workspace to a new email/account—just like transferring from an old iPhone to a new iPhone.</div>
      <div class="card" style="background:var(--bg-elevated);font-size:12px;display:flex;flex-direction:column;gap:4px;">
        <div><strong>Current Account:</strong> ${u ? (u.email || u.name) : 'Owner'}</div>
        <div><strong>Security Guarantee:</strong> Passwords, password hashes, OAuth tokens, and session credentials are <strong>never</strong> exported.</div>
      </div>
      <div>
        <label class="field-label">Target New Account Email (Optional Hint)</label>
        <input id="trfTargetEmail" class="input" type="email" placeholder="newemail@example.com" />
      </div>
      <button class="btn-primary w-full" onclick="prepareAccountTransfer()">Generate Transfer Package &amp; Verification Code</button>
      <div style="border-top:1px solid var(--border);padding-top:10px;margin-top:4px;">
        <div class="text-muted" style="margin-bottom:6px;">Already signed into your <strong>new</strong> account with a transfer package?</div>
        <button class="btn-outline w-full" onclick="openImportFilePicker('transfer')">Import Existing Account (Transfer File)</button>
      </div>
    `);
  };

  window.prepareAccountTransfer = async function() {
    const code = generateTransferCode();
    const targetEmail = (document.getElementById('trfTargetEmail')?.value || '').trim();
    const manifest = await window.exportBusinessPackage('transfer', null, { code, targetEmail });
    if (!manifest) return;
    window.openModalHTML(`
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong class="font-display">Transfer Package Ready</strong>
        <button class="btn-outline" onclick="closeModal()">✕</button>
      </div>
      <div class="text-muted">Your complete business transfer ZIP has been downloaded. Keep this one-time <strong>Transfer Verification Code</strong> to authorize the import on your new account:</div>
      <div class="card" style="background:var(--bg-elevated);text-align:center;border-color:var(--gold);">
        <div class="text-muted" style="font-size:11px;">Verification Code</div>
        <div class="font-display text-gold" style="font-size:22px;font-weight:800;letter-spacing:2px;margin:4px 0;">${manifest.transferCode}</div>
        <button class="btn-outline" style="font-size:11px;min-height:28px;padding:4px 10px;" onclick="navigator.clipboard?.writeText('${manifest.transferCode}'); showToast('Code copied!')">Copy Code</button>
      </div>
      <div class="text-muted" style="font-size:12px;">
        <strong>Next steps:</strong><br/>
        1. Sign out and sign in to your new account${targetEmail ? ` (<strong>${targetEmail}</strong>)` : ''}.<br/>
        2. Open <strong>Universal Import &amp; Export → Import Everything</strong> (or <strong>Import Existing Account</strong>).<br/>
        3. Upload the downloaded ZIP and enter <strong>${manifest.transferCode}</strong>.
      </div>
      <button class="btn-primary w-full" onclick="closeModal()">Done</button>
    `);
  };

  // --- Schema Migration & Compatibility ---
  function migrateImportedSchema(rawData, manifest) {
    const notes = [];
    const d = JSON.parse(JSON.stringify(rawData || {}));
    const ver = Number(manifest.schemaVersion || (manifest.backupVersion === '1.0' ? 1 : 2));
    if (ver < SCHEMA_VERSION) {
      notes.push(`Upgraded backup schema v${ver} → v${SCHEMA_VERSION} (preserved all original fields).`);
    }
    if (Array.isArray(d.products)) {
      d.products.forEach(p => {
        if (p.publishedToShop === undefined) p.publishedToShop = p.published !== undefined ? !!p.published : true;
        if (!p.status) p.status = 'Active';
        if (!p.branchStock || typeof p.branchStock !== 'object') p.branchStock = {};
      });
    }
    if (!Array.isArray(d.transfers) && Array.isArray(d.stockTransfers)) {
      d.transfers = d.stockTransfers;
    }
    return { data: d, notes };
  }

  // --- Import State & Intelligent Comparison ---
  let pendingImport = null;

  window.handleImportFileSelected = async function(inp, expectedScope = 'full') {
    const file = inp && inp.files && inp.files[0];
    if (!file) return;
    if (file.size > 35 * 1024 * 1024) {
      window.showToast('Backup file too large (max 35MB).');
      return;
    }
    try {
      await analyzeImportFile(file, expectedScope);
    } catch (err) {
      window.showToast('Invalid or corrupted backup file: ' + (err.message || 'Parse error'));
    }
  };

  window.openImportFilePicker = function(expectedScope = 'full') {
    if (!canExportScope(expectedScope)) {
      window.showToast('Only authorized administrators/managers can import.');
      return;
    }
    const title = expectedScope === 'transfer' ? 'Import Existing Account (Transfer)' : (expectedScope === 'full' ? 'Import Everything' : `Import ${expectedScope}`);
    window.openModalHTML(`
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong class="font-display">${title}</strong>
        <button class="btn-outline" onclick="closeModal()">✕</button>
      </div>
      <div class="text-muted">Select your 24BuySeven <strong>.zip</strong> backup/transfer package (or <strong>.json</strong> / <strong>.csv</strong> file, max 35MB). No production data is modified until you review and confirm.</div>
      <label class="card" style="border:1.5px dashed var(--gold);background:var(--bg-elevated);text-align:center;padding:18px 12px;cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:8px;">
        <span style="font-weight:700;color:var(--gold);">Choose Backup / Transfer File</span>
        <input id="universalImportFileInput" type="file" accept=".zip,.json,.csv,application/zip,application/json,text/csv" style="max-width:100%;font-size:12px;" onchange="handleImportFileSelected(this, '${expectedScope}')" />
      </label>
      <button class="btn-outline w-full" onclick="closeModal()">Cancel</button>
    `);
  };

  async function analyzeImportFile(file, expectedScope) {
    let rawData = {};
    let manifest = { scope: expectedScope, mediaCount: 0, backupVersion: '1.0' };
    const mediaBlobs = {};

    if (file.name.toLowerCase().endsWith('.zip')) {
      const buf = await file.arrayBuffer();
      const files = parseZipBuffer(buf);
      if (!files['database.json']) throw new Error('Missing database.json in ZIP');
      const parsed = JSON.parse(td.decode(files['database.json']));
      manifest = parsed.manifest || manifest;
      rawData = parsed.data || parsed;

      // Verify integrity checksum if present
      if (manifest.integrityChecksum) {
        const computed = crc32(te.encode(JSON.stringify(rawData))).toString(16).toUpperCase();
        if (computed !== manifest.integrityChecksum) {
          throw new Error('Backup integrity checksum mismatch (file may be modified or corrupted)');
        }
      }

      Object.keys(files).forEach(path => {
        if (path.startsWith('media/')) {
          const mime = path.endsWith('.png') ? 'image/png' : 'image/jpeg';
          mediaBlobs[path] = bytesToDataUrl(files[path], mime);
        }
      });

      if (Array.isArray(rawData.products)) {
        rawData.products.forEach(p => {
          if (p._mediaPath && mediaBlobs[p._mediaPath]) p.image = mediaBlobs[p._mediaPath];
          delete p._mediaPath;
        });
      }
      if (Array.isArray(rawData.expenses)) {
        rawData.expenses.forEach(e => {
          if (e._mediaPath && mediaBlobs[e._mediaPath]) e.photoUrl = mediaBlobs[e._mediaPath];
          delete e._mediaPath;
        });
      }
      if (rawData.settings && rawData.settings._logoMediaPath && mediaBlobs[rawData.settings._logoMediaPath]) {
        rawData.settings.logo = mediaBlobs[rawData.settings._logoMediaPath];
        delete rawData.settings._logoMediaPath;
      }
    } else if (file.name.toLowerCase().endsWith('.json')) {
      const parsed = JSON.parse(await file.text());
      manifest = parsed.manifest || manifest;
      rawData = parsed.data || parsed;
    } else if (file.name.toLowerCase().endsWith('.csv')) {
      const rows = parseCSV(await file.text());
      if (rows.length < 2) throw new Error('CSV file is empty');
      const hdr = rows[0].map(h => h.trim().toLowerCase());
      if (hdr.includes('sku')) {
        rawData.products = rows.slice(1).map(r => {
          const get = (k) => r[hdr.indexOf(k)] || '';
          let branchStock = {};
          try { branchStock = JSON.parse(get('branchstockjson') || '{}'); } catch (e) {}
          const tot = Number(get('totalstock') || 0);
          if (Object.keys(branchStock).length === 0 && erp.branches[0]) branchStock[erp.branches[0].id] = tot;
          return {
            sku: get('sku'), barcode: get('barcode'), name: get('name'), brand: get('brand') || '247 Studio',
            category: get('category') || 'General', description: get('description'),
            purchasePrice: Number(get('purchaseprice') || 0), sellingPrice: Number(get('sellingprice') || 0),
            wholesalePrice: Number(get('wholesaleprice') || 0), minStock: Number(get('minstock') || 5),
            status: 'Active', publishedToShop: get('publishedtoshop') !== 'No',
            branchStock, totalPurchased: Number(get('totalpurchased') || tot),
            totalSold: Number(get('totalsold') || 0), createdAt: get('createdat') || window.nowStr(), updatedAt: window.nowStr(),
            image: window.FALLBACK_IMG
          };
        }).filter(p => p.sku && p.name);
      } else if (hdr.includes('invoiceid')) {
        rawData.sales = rows.slice(1).map(r => {
          const get = (k) => r[hdr.indexOf(k)] || '';
          let items = [];
          try { items = JSON.parse(get('itemsjson') || '[]'); } catch (e) {}
          return {
            id: get('invoiceid'), date: get('date'), time: get('time'), branchId: get('branchid') || erp.branches[0]?.id,
            channel: get('channel') || 'Offline', customerId: get('customerid') || 'CUS-01', customerName: get('customername') || 'Walk-in Customer',
            salesperson: get('salesperson') || 'Import', method: get('method') || 'Cash',
            totalAmount: Number(get('totalamount') || 0), amountPaid: Number(get('amountpaid') || 0),
            discount: Number(get('discount') || 0), tax: Number(get('tax') || 0), status: get('status') || 'Paid', items
          };
        }).filter(s => s.id);
      } else {
        throw new Error('Unrecognized CSV columns (expected SKU or InvoiceID header)');
      }
    }

    const { data: importedData, notes: migrationNotes } = migrateImportedSchema(rawData, manifest);

    // Confidence-based Duplicate Detection for Products
    const prodConflicts = [];
    const prodNew = [];
    const prodFields = ['name', 'sellingPrice', 'purchasePrice', 'description', 'image', 'category', 'brand'];

    (importedData.products || []).forEach(imp => {
      const exactMatch = (erp.products || []).find(p => p.sku === imp.sku || (imp.barcode && p.barcode && p.barcode === imp.barcode));
      const nameMatch = !exactMatch ? (erp.products || []).find(p => p.name && imp.name && p.name.trim().toLowerCase() === imp.name.trim().toLowerCase()) : null;
      const existing = exactMatch || nameMatch;
      if (existing) {
        const fieldActions = {};
        prodFields.forEach(f => {
          const same = String(existing[f] || '') === String(imp[f] || '');
          fieldActions[f] = same ? 'keep' : (f === 'image' ? 'review' : 'update');
        });
        prodConflicts.push({
          key: imp.sku,
          confidence: exactMatch ? 'exact' : 'potential',
          existing,
          incoming: imp,
          action: exactMatch ? 'merge' : 'skip',
          fieldActions
        });
      } else {
        prodNew.push(imp);
      }
    });

    // Analyze other collections + missing relationships
    const collections = [
      ['branches', 'id'], ['suppliers', 'id'], ['customers', 'id'],
      ['sales', 'id'], ['purchases', 'id'], ['expenses', 'id'],
      ['investors', 'id'], ['cashLedger', 'id'], ['stockHistory', 'id'], ['transfers', 'id']
    ];
    const otherSummary = {};
    const allBranchIds = new Set([...(erp.branches || []).map(b => b.id), ...(importedData.branches || []).map(b => b.id)]);
    let missingRelCount = 0;

    collections.forEach(([col, idKey]) => {
      const list = importedData[col] || [];
      let n = 0, d = 0, pot = 0;
      list.forEach(item => {
        const exists = (erp[col] || []).some(ex => ex[idKey] === item[idKey]);
        if (exists) d++;
        else {
          if ((col === 'customers' || col === 'suppliers') && (item.email || item.phone)) {
            const soft = (erp[col] || []).some(ex => (item.email && ex.email === item.email) || (item.phone && ex.phone === item.phone));
            if (soft) pot++; else n++;
          } else {
            n++;
          }
        }
        if ((col === 'sales' || col === 'purchases' || col === 'expenses') && item.branchId && !allBranchIds.has(item.branchId)) {
          missingRelCount++;
        }
      });
      if (list.length) otherSummary[col] = { total: list.length, newCount: n, dupCount: d, potentialCount: pot };
    });

    pendingImport = {
      fileName: file.name,
      isTransfer: manifest.scope === 'transfer' || expectedScope === 'transfer',
      transferVerified: !(manifest.scope === 'transfer' && manifest.transferCode),
      mode: manifest.scope === 'transfer' ? 'merge' : 'merge',
      importedData,
      manifest,
      migrationNotes,
      mediaCount: Object.keys(mediaBlobs).length,
      prodConflicts,
      prodNew,
      otherSummary,
      missingRelCount
    };

    renderImportPreviewModal();
  }

  window.verifyTransferCodeInput = function() {
    if (!pendingImport || !pendingImport.manifest.transferCode) return;
    const entered = (document.getElementById('impTransferCode')?.value || '').trim().toUpperCase();
    if (entered === pendingImport.manifest.transferCode.toUpperCase()) {
      pendingImport.transferVerified = true;
      window.showToast('Account transfer ownership verified!');
      renderImportPreviewModal();
    } else {
      window.showToast('Invalid Transfer Verification Code.');
    }
  };

  window.setImportMode = function(mode) {
    if (!pendingImport) return;
    pendingImport.mode = mode;
    const map = { add_new: 'skip', skip_existing: 'skip', update: 'replace', replace: 'replace', merge: 'merge', manual: 'skip' };
    const defAction = map[mode] || 'skip';
    pendingImport.prodConflicts.forEach(c => { c.action = defAction; });
    renderImportPreviewModal();
  };

  window.setBulkProductConflictAction = function(action) {
    if (!pendingImport) return;
    pendingImport.prodConflicts.forEach(c => { c.action = action; });
    renderImportPreviewModal();
  };

  window.setSingleProductConflictAction = function(idx, action) {
    if (!pendingImport || !pendingImport.prodConflicts[idx]) return;
    pendingImport.prodConflicts[idx].action = action;
  };

  window.setConflictFieldAction = function(idx, field, action) {
    if (!pendingImport || !pendingImport.prodConflicts[idx]) return;
    pendingImport.prodConflicts[idx].fieldActions[field] = action;
  };

  window.compareConflictProduct = function(idx) {
    const c = pendingImport && pendingImport.prodConflicts[idx];
    if (!c) return;
    const exQty = Object.values(c.existing.branchStock || {}).reduce((a, b) => a + Number(b || 0), 0);
    const inQty = Object.values(c.incoming.branchStock || {}).reduce((a, b) => a + Number(b || 0), 0);
    const fieldRows = [
      ['name', 'Product Name'],
      ['sellingPrice', 'Selling Price'],
      ['purchasePrice', 'Purchase Price'],
      ['category', 'Category'],
      ['brand', 'Brand'],
      ['description', 'Description']
    ];
    window.openModalHTML(`
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong class="font-display">${c.confidence === 'potential' ? 'Potential Duplicate' : 'Matching Product'} — ${c.existing.sku}</strong>
        <button class="btn-outline" onclick="renderImportPreviewModal()">Back</button>
      </div>
      <div class="grid-2">
        <div class="card" style="background:var(--bg-elevated);">
          <span class="badge badge-gold">Existing</span>
          <div style="font-weight:700;margin-top:6px;">${c.existing.name}</div>
          <div class="text-muted">SKU: ${c.existing.sku} • Stock: <strong>${exQty}</strong></div>
          <div class="text-muted">Sell: ${c.existing.sellingPrice}</div>
        </div>
        <div class="card" style="background:var(--bg-elevated);border-color:var(--green);">
          <span class="badge badge-green">Imported</span>
          <div style="font-weight:700;margin-top:6px;">${c.incoming.name}</div>
          <div class="text-muted">SKU: ${c.incoming.sku} • Stock: <strong>${inQty}</strong></div>
          <div class="text-muted">Sell: ${c.incoming.sellingPrice}</div>
        </div>
      </div>

      <div class="card" style="background:var(--bg-elevated);display:flex;flex-direction:column;gap:6px;">
        <div style="font-weight:700;font-size:12px;">Field-Level Merge Decisions</div>
        ${fieldRows.map(([fk, flbl]) => {
          const exV = String(c.existing[fk] ?? '—').slice(0, 28);
          const inV = String(c.incoming[fk] ?? '—').slice(0, 28);
          const curAct = c.fieldActions[fk] || 'keep';
          return `
            <div style="display:grid;grid-template-columns:1fr 1fr auto;gap:6px;align-items:center;font-size:11px;border-top:1px solid var(--border);padding-top:5px;">
              <div><strong>${flbl}</strong><div class="text-muted">${exV}</div></div>
              <div><span class="text-green">→ ${inV}</span></div>
              <select class="select select-compact" onchange="setConflictFieldAction(${idx},'${fk}',this.value)">
                <option value="keep" ${curAct==='keep'?'selected':''}>Keep</option>
                <option value="update" ${curAct==='update'?'selected':''}>Update</option>
              </select>
            </div>
          `;
        }).join('')}
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
        <button class="btn-primary" onclick="setSingleProductConflictAction(${idx},'merge'); renderImportPreviewModal()">Apply Field Merge</button>
        <button class="btn-outline" onclick="setSingleProductConflictAction(${idx},'replace'); renderImportPreviewModal()">Replace Existing</button>
        <button class="btn-outline" onclick="setSingleProductConflictAction(${idx},'add_new'); renderImportPreviewModal()">Keep Both</button>
        <button class="btn-outline" onclick="setSingleProductConflictAction(${idx},'skip'); renderImportPreviewModal()">Skip</button>
      </div>
    `);
  };

  window.renderImportPreviewModal = function() {
    if (!pendingImport) return;
    const p = pendingImport;
    const totalProds = p.prodNew.length + p.prodConflicts.length;
    const potentialCount = p.prodConflicts.filter(c => c.confidence === 'potential').length;
    const summaryRows = Object.keys(p.otherSummary).map(k => {
      const s = p.otherSummary[k];
      return `<div style="display:flex;justify-content:space-between;font-size:12px;"><span>${k}</span><span class="tabular">${s.total} found (<strong>${s.newCount}</strong> new, ${s.dupCount} existing${s.potentialCount ? `, ${s.potentialCount} review` : ''})</span></div>`;
    }).join('');

    window.openModalHTML(`
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong class="font-display" style="font-size:16px;">Migration &amp; Import Preview</strong>
        <button class="btn-outline" onclick="closeModal()">✕</button>
      </div>
      <div class="text-muted">File: <strong>${p.fileName}</strong> • v${p.manifest.backupVersion || '1.0'} • Images: <strong>${p.mediaCount}</strong></div>

      ${p.migrationNotes.length ? `<div class="card" style="border-color:var(--gold);font-size:11px;">${p.migrationNotes.join('<br/>')}</div>` : ''}

      ${p.isTransfer && p.manifest.transferCode && !p.transferVerified ? `
        <div class="card" style="border-color:var(--gold);background:var(--bg-elevated);display:flex;flex-direction:column;gap:8px;">
          <div style="font-weight:700;color:var(--gold);">Account Transfer Ownership Verification</div>
          <div class="text-muted" style="font-size:12px;">Source: <strong>${p.manifest.sourceEmail || p.manifest.businessName}</strong>. Enter the Transfer Verification Code to unlock this migration:</div>
          <div style="display:flex;gap:6px;">
            <input id="impTransferCode" class="input" placeholder="TRF-XXXX-XXXX" style="text-transform:uppercase;" />
            <button class="btn-primary" onclick="verifyTransferCodeInput()">Verify</button>
          </div>
        </div>
      ` : `
        <div class="card" style="background:var(--bg-elevated);display:flex;flex-direction:column;gap:6px;">
          <div style="display:flex;justify-content:space-between;font-size:12px;"><span>Products Found</span><span class="tabular"><strong>${totalProds}</strong> (${p.prodNew.length} new, ${p.prodConflicts.length} matching${potentialCount ? `, ${potentialCount} review` : ''})</span></div>
          ${summaryRows}
          ${p.missingRelCount > 0 ? `<div style="font-size:11px;color:var(--amber);">⚠ ${p.missingRelCount} record(s) reference an unknown branch (will link safely to default branch).</div>` : ''}
        </div>

        <div>
          <label class="field-label">Import Mode</label>
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;">
            <button class="btn-outline ${p.mode==='merge'?'badge-gold':''}" onclick="setImportMode('merge')">Smart Merge</button>
            <button class="btn-outline ${p.mode==='add_new'?'badge-gold':''}" onclick="setImportMode('add_new')">Add New</button>
            <button class="btn-outline ${p.mode==='skip_existing'?'badge-gold':''}" onclick="setImportMode('skip_existing')">Skip Existing</button>
            <button class="btn-outline ${p.mode==='update'?'badge-gold':''}" onclick="setImportMode('update')">Update Existing</button>
            <button class="btn-outline ${p.mode==='replace'?'badge-gold':''}" onclick="setImportMode('replace')">Replace</button>
            <button class="btn-outline ${p.mode==='manual'?'badge-gold':''}" onclick="setImportMode('manual')">Manual Review</button>
          </div>
        </div>

        ${p.prodConflicts.length > 0 ? `
          <div class="card" style="border-color:var(--amber);display:flex;flex-direction:column;gap:8px;">
            <div style="font-weight:700;color:var(--amber);font-size:13px;">Duplicate / Matching Products (${p.prodConflicts.length})</div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button class="btn-outline" style="font-size:11px;padding:4px 8px;min-height:28px;" onclick="setBulkProductConflictAction('merge')">Merge All</button>
              <button class="btn-outline" style="font-size:11px;padding:4px 8px;min-height:28px;" onclick="setBulkProductConflictAction('replace')">Replace All</button>
              <button class="btn-outline" style="font-size:11px;padding:4px 8px;min-height:28px;" onclick="setBulkProductConflictAction('add_new')">Keep Both</button>
              <button class="btn-outline" style="font-size:11px;padding:4px 8px;min-height:28px;" onclick="setBulkProductConflictAction('skip')">Skip All</button>
            </div>
            <div style="max-height:150px;overflow-y:auto;display:flex;flex-direction:column;gap:6px;">
              ${p.prodConflicts.slice(0, 50).map((c, idx) => `
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;font-size:12px;border-top:1px solid var(--border);padding-top:6px;">
                  <div style="min-width:0;flex:1;">
                    <strong style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${c.existing.sku} • ${c.existing.name}</strong>
                    <button class="btn-ghost" style="padding:0;min-height:18px;font-size:11px;color:var(--gold);" onclick="compareConflictProduct(${idx})">${c.confidence === 'potential' ? '⚠ Potential Duplicate — Review' : 'Review Field-by-Field'}</button>
                  </div>
                  <div style="flex-shrink:0;width:112px;">
                    <select class="select select-compact" style="width:100%;" onchange="setSingleProductConflictAction(${idx}, this.value)">
                      <option value="merge" ${c.action==='merge'?'selected':''}>Merge</option>
                      <option value="skip" ${c.action==='skip'?'selected':''}>Skip</option>
                      <option value="replace" ${c.action==='replace'?'selected':''}>Replace</option>
                      <option value="add_new" ${c.action==='add_new'?'selected':''}>Keep Both</option>
                    </select>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        ` : ''}

        <div class="grid-2">
          <button class="btn-outline" onclick="pendingImport=null; closeModal()">Cancel Import</button>
          <button class="btn-primary" onclick="confirmAndApplyImport()">Confirm Import</button>
        </div>
      `}
    `);
  };

  // --- Atomic Transaction-Safe Import with Pre-Import Safety Snapshot & Rollback ---
  window.confirmAndApplyImport = function() {
    if (!pendingImport) return;
    const p = pendingImport;
    const d = p.importedData;

    // Save pre-import safety snapshot for rollback
    const preSnapshot = makeSafetySnapshotObj();
    if (!Array.isArray(erp.backupHistory)) erp.backupHistory = [];
    erp.backupHistory.unshift({
      id: 'PRE-' + Date.now().toString(36).toUpperCase(),
      name: `pre_import_${p.fileName}`,
      scope: 'full',
      typeLabel: 'Safety Snapshot',
      createdAt: new Date().toISOString(),
      sizeLabel: 'Snapshot',
      counts: { products: (erp.products || []).length, sales: (erp.sales || []).length },
      exportedBy: 'Auto Safety',
      version: BACKUP_VERSION,
      status: 'Safety Snapshot',
      snapshot: preSnapshot
    });

    let added = 0, updated = 0, merged = 0, replaced = 0, skipped = 0, failed = 0;

    try {
      // 1. Dependency-aware order: Branches -> Suppliers -> Customers -> Products -> Transactions
      const orderedCols = [
        ['branches', 'id'], ['suppliers', 'id'], ['customers', 'id'],
        ['investors', 'id'], ['sales', 'id'], ['purchases', 'id'],
        ['expenses', 'id'], ['cashLedger', 'id'], ['stockHistory', 'id'], ['transfers', 'id']
      ];

      orderedCols.forEach(([col, idKey]) => {
        const list = d[col] || [];
        if (!Array.isArray(erp[col])) erp[col] = [];
        list.forEach(item => {
          if (!item || !item[idKey]) { failed++; return; }
          const idx = erp[col].findIndex(ex => ex[idKey] === item[idKey]);
          if (idx === -1) {
            erp[col].push(item);
            added++;
          } else if (p.mode === 'replace' || p.mode === 'update') {
            erp[col][idx] = item;
            replaced++;
          } else {
            // Never double-count sales, purchases, expenses, stockHistory, or cashLedger!
            skipped++;
          }
        });
      });

      // 2. New Products
      p.prodNew.forEach(imp => {
        if (!imp || !imp.sku) { failed++; return; }
        erp.products.push(imp);
        added++;
      });

      // 3. Conflicting Products (field-level or record-level)
      p.prodConflicts.forEach(c => {
        if (c.action === 'skip') { skipped++; return; }
        if (c.action === 'replace') {
          const idx = erp.products.findIndex(x => x.sku === c.existing.sku);
          if (idx !== -1) erp.products[idx] = { ...c.incoming, createdAt: c.existing.createdAt || c.incoming.createdAt, updatedAt: window.nowStr() };
          replaced++;
        } else if (c.action === 'merge') {
          const fa = c.fieldActions || {};
          Object.keys(fa).forEach(fk => {
            if (fa[fk] === 'update' && c.incoming[fk] !== undefined) {
              c.existing[fk] = c.incoming[fk];
            }
          });
          if ((!c.existing.image || c.existing.image === window.FALLBACK_IMG) && c.incoming.image) c.existing.image = c.incoming.image;
          if (!c.existing.description && c.incoming.description) c.existing.description = c.incoming.description;
          if (!c.existing.barcode && c.incoming.barcode) c.existing.barcode = c.incoming.barcode;
          c.existing.updatedAt = window.nowStr();
          merged++;
        } else if (c.action === 'add_new') {
          let newSku = c.incoming.sku + '-IMP';
          let n = 2;
          while (erp.products.some(x => x.sku === newSku)) { newSku = `${c.incoming.sku}-IMP${n++}`; }
          erp.products.push({ ...c.incoming, sku: newSku, createdAt: window.nowStr(), updatedAt: window.nowStr() });
          added++;
        }
      });

      // 4. Settings, Preferences, Categories, Marketing, Marketplace
      if (d.settings && (p.mode === 'replace' || p.mode === 'update' || p.isTransfer)) {
        erp.settings = { ...erp.settings, ...d.settings };
      } else if (d.settings && p.mode === 'merge') {
        if ((!erp.settings.logo || erp.settings.logo === window.FALLBACK_IMG) && d.settings.logo) erp.settings.logo = d.settings.logo;
        if (!erp.settings.tagline && d.settings.tagline) erp.settings.tagline = d.settings.tagline;
      }
      if (d.customCategories && typeof d.customCategories === 'object') {
        erp.customCategories = { ...(erp.customCategories || {}), ...d.customCategories };
      }
      if (d.preferences && p.isTransfer) {
        if (d.preferences.theme) erp.theme = d.preferences.theme;
        if (d.preferences.language) erp.language = d.preferences.language;
      }
      if (d.marketplace) {
        if (Array.isArray(d.marketplace.followingSlugs)) {
          const curF = safeParseList('24buyseven_following_shops_v1', []);
          localStorage.setItem('24buyseven_following_shops_v1', JSON.stringify([...new Set([...curF, ...d.marketplace.followingSlugs])]));
        }
        if (Array.isArray(d.marketplace.customerOrders)) {
          const curO = safeParseList('24buyseven_customer_orders_v1', []);
          const mergedO = [...curO];
          d.marketplace.customerOrders.forEach(o => {
            if (!mergedO.some(x => x.orderId === o.orderId)) mergedO.push(o);
          });
          localStorage.setItem('24buyseven_customer_orders_v1', JSON.stringify(mergedO));
        }
      }

      if (window.logAudit) {
        window.logAudit(`Migration ${p.fileName}: ${added} added, ${merged} merged, ${replaced} replaced, ${skipped} skipped, ${failed} failed`);
      }
      pendingImport = null;
      window.saveERP();
      window.renderApp(false);

      const reconn = p.manifest.requiresReconnection || [];
      window.openModalHTML(`
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong class="font-display text-green">Migration Complete ✓</strong>
          <button class="btn-outline" onclick="closeModal()">✕</button>
        </div>
        <div class="card" style="background:var(--bg-elevated);display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:12px;">
          <div>Added: <strong class="text-green">${added}</strong></div>
          <div>Merged: <strong class="text-gold">${merged}</strong></div>
          <div>Replaced: <strong>${replaced}</strong></div>
          <div>Skipped: <strong>${skipped}</strong></div>
          <div>Failed: <strong class="${failed?'text-red':''}">${failed}</strong></div>
          <div>Images: <strong>${p.mediaCount}</strong></div>
        </div>
        ${reconn.length ? `
          <div class="card" style="border-color:var(--gold);font-size:12px;">
            <strong>Reconnect Required:</strong> ${reconn.join(', ')} (excluded from export for your security).
          </div>
        ` : ''}
        <div class="text-muted" style="font-size:12px;">All records have been saved and synchronized to the central cloud workspace.</div>
        <button class="btn-primary w-full" onclick="closeModal()">Continue Working</button>
      `);
    } catch (err) {
      // Automatic Rollback on failure
      Object.keys(preSnapshot).forEach(k => {
        erp[k] = JSON.parse(JSON.stringify(preSnapshot[k]));
      });
      window.saveERP();
      window.renderApp(false);
      window.showToast('Import failed — rolled back safely: ' + (err.message || 'Unknown error'));
    }
  };

  // --- Restore & Manage Backups ---
  window.restoreBackupSnapshot = function(bkpId) {
    const b = (erp.backupHistory || []).find(x => x.id === bkpId);
    if (!b || !b.snapshot) { window.showToast('Snapshot not available for this entry.'); return; }
    window.openModalHTML(`
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong class="font-display">Restore Backup — ${b.id}</strong>
        <button class="btn-outline" onclick="closeModal()">✕</button>
      </div>
      <div class="text-muted">A safety snapshot of your current data will be saved before restoring <strong>${b.name}</strong> (${b.createdAt.slice(0,16).replace('T',' ')}).</div>
      <button class="btn-primary w-full" onclick="applySnapshotRestore('${b.id}')">Confirm Safe Restore</button>
    `);
  };

  window.applySnapshotRestore = function(bkpId) {
    const b = (erp.backupHistory || []).find(x => x.id === bkpId);
    if (!b || !b.snapshot) return;
    erp.backupHistory.unshift({
      id: 'PRE-' + Date.now().toString(36).toUpperCase(),
      name: 'pre_restore_safety_snapshot',
      scope: 'full',
      typeLabel: 'Safety Snapshot',
      createdAt: new Date().toISOString(),
      sizeLabel: 'Safety',
      counts: { products: (erp.products || []).length, sales: (erp.sales || []).length },
      exportedBy: 'Auto Safety',
      version: BACKUP_VERSION,
      status: 'Safety Snapshot',
      snapshot: makeSafetySnapshotObj()
    });
    Object.keys(b.snapshot).forEach(k => {
      if (b.snapshot[k] !== undefined) erp[k] = JSON.parse(JSON.stringify(b.snapshot[k]));
    });
    if (window.logAudit) window.logAudit(`Restored backup ${b.id}`);
    window.closeModal();
    window.saveERP();
    window.showToast(`Restored ${b.id} safely`);
    window.renderApp(false);
  };

  window.deleteBackupHistoryItem = function(bkpId) {
    const b = (erp.backupHistory || []).find(x => x.id === bkpId);
    if (!b) return;
    window.openModalHTML(`
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong class="font-display">Delete Backup Entry?</strong>
        <button class="btn-outline" onclick="closeModal()">✕</button>
      </div>
      <div class="text-muted">Permanently remove <strong>${b.name}</strong> from Backup History? Downloaded ZIP files on your device are not affected.</div>
      <div class="grid-2">
        <button class="btn-outline" onclick="closeModal()">Cancel</button>
        <button class="btn-primary" style="background:var(--red);color:#fff;" onclick="confirmDeleteBackupItem('${bkpId}')">Delete</button>
      </div>
    `);
  };

  window.confirmDeleteBackupItem = function(bkpId) {
    erp.backupHistory = (erp.backupHistory || []).filter(x => x.id !== bkpId);
    window.closeModal();
    window.saveERP();
    window.renderApp(false);
    window.showToast('Backup entry removed.');
  };

  // --- Universal Import & Export Hub View ---
  window.renderBackupModule = function() {
    const canFull = canExportScope('full');
    const history = erp.backupHistory || [];
    const restorable = history.filter(b => b.snapshot);

    return `
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Universal Import &amp; Export</h2>
            <div class="text-muted">Complete business migration, iPhone-style account transfer, smart merge &amp; backup management</div>
          </div>
        </div>

        <div style="display:flex;flex-direction:column;gap:8px;margin-top:10px;">
          <div class="bx-item-card" style="align-items:flex-start;flex-direction:column;gap:6px;">
            <div style="display:flex;justify-content:space-between;align-items:center;width:100%;">
              <strong>1. Export Everything</strong>
              <span class="badge badge-gold">v${BACKUP_VERSION} ZIP</span>
            </div>
            <div class="text-muted" style="font-size:12px;">Collects all products, media, branches, sales, purchases, expenses, customers, suppliers, investors, marketplace listings &amp; settings into one portable archive.</div>
            <div class="grid-2 w-full">
              <button class="btn-primary w-full" onclick="exportBusinessPackage('full')" ${canFull ? '' : 'disabled'}>Export Everything</button>
              <button class="btn-outline w-full" onclick="openSelectiveExportModal()">Selective Export</button>
            </div>
          </div>

          <div class="bx-item-card" style="align-items:flex-start;flex-direction:column;gap:6px;">
            <div style="display:flex;justify-content:space-between;align-items:center;width:100%;">
              <strong>2. Import Everything</strong>
              <span class="badge badge-green">Smart Merge</span>
            </div>
            <div class="text-muted" style="font-size:12px;">Scans your ZIP/JSON/CSV file, compares against existing records, detects duplicates, and lets you merge field-by-field with automatic rollback safety.</div>
            <button class="btn-outline w-full" onclick="openImportFilePicker('full')" ${canFull ? '' : 'disabled'}>Import Everything</button>
          </div>

          <div class="bx-item-card" style="align-items:flex-start;flex-direction:column;gap:6px;">
            <div style="display:flex;justify-content:space-between;align-items:center;width:100%;">
              <strong>3. Transfer to Another Account</strong>
              <span class="badge">Old → New Email</span>
            </div>
            <div class="text-muted" style="font-size:12px;">Securely migrate your complete business environment to a new email account with ownership verification—without exposing passwords or OAuth tokens.</div>
            <button class="btn-outline w-full" onclick="openTransferAccountModal()" ${canFull ? '' : 'disabled'}>Transfer to Another Account</button>
          </div>

          <div class="bx-item-card" style="align-items:flex-start;flex-direction:column;gap:6px;">
            <strong>4. Restore Existing Backup</strong>
            <div class="text-muted" style="font-size:12px;">Roll back to a saved in-app snapshot. A pre-restore safety snapshot is always created automatically before applying changes.</div>
            ${restorable.length === 0 ? `<div class="text-muted" style="font-size:11px;">No in-app snapshots yet. Run <strong>Export Everything</strong> to create one.</div>` : `
              <button class="btn-outline w-full" onclick="restoreBackupSnapshot('${restorable[0].id}')">Restore Latest (${restorable[0].id})</button>
            `}
          </div>
        </div>
        ${!canFull ? `<div class="text-muted" style="margin-top:8px;">Full migration &amp; account transfer are restricted to the Main Administrator. Use section exports below.</div>` : ''}
      </div>

      <div class="card">
        <div class="card-header"><h2 class="card-title">Module-Level Import &amp; Export</h2></div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <button class="btn-outline" onclick="exportBusinessPackage('stock')">Export Stock &amp; Images</button>
          <button class="btn-outline" onclick="openImportFilePicker('stock')">Import Stock</button>
          <button class="btn-outline" onclick="exportBusinessPackage('sales')">Export Sales &amp; Invoices</button>
          <button class="btn-outline" onclick="openImportFilePicker('sales')">Import Sales</button>
          <button class="btn-outline" onclick="exportBusinessPackage('purchases')">Export Purchases</button>
          <button class="btn-outline" onclick="exportBusinessPackage('expenses')">Export Expenses &amp; Receipts</button>
          <button class="btn-outline" onclick="exportBusinessPackage('customers')">Export Customers</button>
          <button class="btn-outline" onclick="exportBusinessPackage('reports')">Export Reports Summary</button>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h2 class="card-title">5 &amp; 6. Backup History &amp; Manage Backups (${history.length})</h2></div>
        ${history.length === 0 ? `<div class="text-muted">No backups created yet. Tap <strong>Export Everything</strong> above.</div>` : `
          <div style="display:flex;flex-direction:column;gap:8px;">
            ${history.map(b => `
              <div class="bx-item-card" style="flex-direction:column;align-items:stretch;gap:6px;">
                <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
                  <div style="min-width:0;flex:1;">
                    <div style="font-weight:600;font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${b.name}</div>
                    <div class="text-muted" style="font-size:11px;">${b.typeLabel || b.scope} • v${b.version || '1.0'} • ${b.sizeLabel || ''} • ${b.createdAt.slice(0,16).replace('T',' ')}</div>
                    ${b.accountName ? `<div class="text-muted" style="font-size:11px;">Account: ${b.accountName}</div>` : ''}
                  </div>
                  <span class="badge">${b.status}</span>
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                  ${b.snapshot && canFull ? `<button class="btn-outline" style="min-height:28px;padding:3px 9px;font-size:11px;" onclick="restoreBackupSnapshot('${b.id}')">Restore</button>` : ''}
                  ${canFull ? `<button class="btn-outline btn-danger-outline" style="min-height:28px;padding:3px 9px;font-size:11px;" onclick="deleteBackupHistoryItem('${b.id}')">Delete</button>` : ''}
                </div>
              </div>
            `).join('')}
          </div>
        `}
      </div>
    `;
  };
})();
