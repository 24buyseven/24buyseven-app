// 24BuySeven — Universal Import, Export, Backup & Restore Engine (ZIP, JSON, CSV)
// Zero-dependency CRC32 + STORE ZIP writer/reader, duplicate detection, smart merge, & backup history.

(function() {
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
    // entries: [{ name: string, data: Uint8Array | string }]
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    entries.forEach(ent => {
      const nameBytes = te.encode(ent.name);
      const dataBytes = typeof ent.data === 'string' ? te.encode(ent.data) : ent.data;
      const crc = crc32(dataBytes);
      const size = dataBytes.length;

      // Local file header (30 bytes + name)
      const lh = new ArrayBuffer(30);
      const lv = new DataView(lh);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true); // UTF-8
      lv.setUint16(8, 0, true);      // STORE
      lv.setUint16(10, 0, true);
      lv.setUint16(12, 0x5421, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, size, true);
      lv.setUint32(22, size, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);

      localParts.push(new Uint8Array(lh), nameBytes, dataBytes);

      // Central directory header (46 bytes + name)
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
    // Find EOCD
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
    if (b < 1024) return b + ' B';
    if (b < 1024 * 1024) return (b / 1024).toFixed(1) + ' KB';
    return (b / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function canExportScope(scope) {
    const u = window.currentUser ? window.currentUser() : null;
    if (!u) return false;
    if (u.role === 'admin') return true;
    if (scope === 'full') return false;
    if (u.role === 'branch_manager') return ['stock', 'sales', 'purchases', 'customers', 'expenses', 'reports', 'branches'].includes(scope);
    if (u.role === 'inventory_manager') return ['stock', 'purchases', 'branches', 'suppliers'].includes(scope);
    if (u.role === 'cashier') return ['sales', 'customers'].includes(scope);
    return false;
  }

  // --- Build Export Package (Full or Section) ---
  window.exportBusinessPackage = async function(scope = 'full') {
    if (!canExportScope(scope)) {
      window.showToast('Permission denied for this export scope.');
      return;
    }
    const u = window.currentUser();
    const st = erp.settings || {};
    const dateSlug = new Date().toISOString().slice(0, 10);
    window.showToast('Preparing backup package...');

    const entries = [];
    const mediaMap = {};
    const data = {};

    const include = (k) => scope === 'full' || scope === k || (scope === 'stock' && (k === 'products' || k === 'stockHistory' || k === 'branches')) || (scope === 'reports' && (k === 'sales' || k === 'purchases' || k === 'expenses' || k === 'products'));

    if (include('products')) {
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
          ['SKU', 'Barcode', 'Name', 'Brand', 'Category', 'Description', 'PurchasePrice', 'SellingPrice', 'WholesalePrice', 'MinStock', 'TotalStock', 'TotalPurchased', 'TotalSold', 'BranchStockJSON', 'CreatedAt', 'UpdatedAt'],
          (erp.products || []).map(p => [
            p.sku, p.barcode || '', p.name, p.brand || '', p.category || '', p.description || '',
            p.purchasePrice, p.sellingPrice, p.wholesalePrice || 0, p.minStock || 0,
            Object.values(p.branchStock || {}).reduce((a, b) => a + Number(b || 0), 0),
            p.totalPurchased || 0, p.totalSold || 0, JSON.stringify(p.branchStock || {}),
            p.createdAt || '', p.updatedAt || ''
          ])
        )
      });
    }

    if (include('stockHistory')) {
      data.stockHistory = erp.stockHistory || [];
      entries.push({
        name: 'csv/stock_history.csv',
        data: toCSV(['ID', 'Date', 'SKU', 'BranchID', 'BeforeQty', 'ChangeQty', 'AfterQty', 'Reason', 'User'],
          data.stockHistory.map(h => [h.id, h.date, h.sku, h.branchId, h.beforeQty, h.changeQty, h.afterQty, h.reason, h.user]))
      });
    }

    if (include('sales')) {
      data.sales = erp.sales || [];
      entries.push({
        name: 'csv/sales_invoices.csv',
        data: toCSV(['InvoiceID', 'Date', 'Time', 'BranchID', 'Channel', 'CustomerID', 'CustomerName', 'Salesperson', 'Method', 'TotalAmount', 'AmountPaid', 'Discount', 'Tax', 'Status', 'ItemsJSON'],
          data.sales.map(s => [s.id, s.date, s.time || '', s.branchId, s.channel, s.customerId || '', s.customerName, s.salesperson || '', s.method, s.totalAmount, s.amountPaid, s.discount || 0, s.tax || 0, s.status, JSON.stringify(s.items || [])]))
      });
    }

    if (include('purchases')) {
      data.purchases = erp.purchases || [];
      entries.push({
        name: 'csv/purchases.csv',
        data: toCSV(['ID', 'Date', 'SupplierID', 'SupplierName', 'BranchID', 'SKU', 'ProductName', 'Qty', 'UnitCost', 'TotalCost', 'AmountPaid', 'Method', 'Status', 'Notes'],
          data.purchases.map(p => [p.id, p.date, p.supplierId, p.supplierName, p.branchId, p.sku, p.productName, p.qty, p.unitCost, p.totalCost, p.amountPaid, p.method, p.status, p.notes || '']))
      });
    }

    if (include('expenses')) {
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
      data.customers = erp.customers || [];
      entries.push({
        name: 'csv/customers.csv',
        data: toCSV(['ID', 'Name', 'Type', 'Email', 'Phone', 'Address', 'MinOrderQty'],
          data.customers.map(c => [c.id, c.name, c.type, c.email, c.phone, c.address, c.minOrderQty || 1]))
      });
    }

    if (include('suppliers')) {
      data.suppliers = erp.suppliers || [];
      entries.push({
        name: 'csv/suppliers.csv',
        data: toCSV(['ID', 'Name', 'Contact', 'Phone', 'Email', 'Address'],
          data.suppliers.map(s => [s.id, s.name, s.contact, s.phone, s.email, s.address]))
      });
    }

    if (include('branches')) {
      data.branches = erp.branches || [];
      data.transfers = erp.transfers || erp.stockTransfers || [];
      entries.push({
        name: 'csv/branches.csv',
        data: toCSV(['ID', 'Name', 'Location', 'Address', 'Manager', 'Phone', 'CashBalance'],
          data.branches.map(b => [b.id, b.name, b.location, b.address, b.manager, b.phone, b.cashBalance || 0]))
      });
    }

    if (include('investors')) {
      data.investors = erp.investors || [];
      data.cashLedger = erp.cashLedger || [];
      entries.push({
        name: 'csv/investors.csv',
        data: toCSV(['ID', 'Name', 'Contact', 'Email', 'SharePct', 'InitialCapital', 'Contributions', 'Withdrawals', 'ProfitDistributed', 'StartDate'],
          data.investors.map(i => [i.id, i.name, i.contact, i.email, i.sharePct, i.initialCapital, i.contributions, i.withdrawals, i.profitDistributed, i.startDate || '']))
      });
    }

    if (scope === 'full') {
      data.settings = erp.settings || {};
      data.auditLogs = erp.auditLogs || [];
      data.customCategories = erp.customCategories || {};
    }

    // Reports Summary CSV
    if (scope === 'full' || scope === 'reports') {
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

    const manifest = {
      app: '24BuySeven',
      backupVersion: '1.0',
      scope,
      exportedAt: new Date().toISOString(),
      exportedBy: u ? (u.name || u.email) : 'Owner',
      businessName: st.businessName || '24BuySeven',
      currency: st.currency || 'AED',
      counts,
      mediaCount: Object.keys(mediaMap).length,
      mediaMap
    };

    entries.unshift({ name: 'manifest.json', data: JSON.stringify(manifest, null, 2) });
    entries.splice(1, 0, { name: 'database.json', data: JSON.stringify({ manifest, data }, null, 2) });

    const blob = buildZipBlob(entries);
    const filename = `24buyseven_${scope}_backup_${dateSlug}.zip`;
    triggerDownload(blob, filename);

    // Record in Backup History (keep last 10 snapshots)
    if (!Array.isArray(erp.backupHistory)) erp.backupHistory = [];
    erp.backupHistory.unshift({
      id: 'BKP-' + Date.now().toString(36).toUpperCase(),
      name: filename,
      scope,
      createdAt: new Date().toISOString(),
      sizeBytes: blob.size,
      sizeLabel: fmtBytes(blob.size),
      counts,
      exportedBy: manifest.exportedBy,
      version: manifest.backupVersion,
      status: 'Completed',
      snapshot: scope === 'full' ? JSON.parse(JSON.stringify({
        products: erp.products, sales: erp.sales, expenses: erp.expenses, purchases: erp.purchases,
        branches: erp.branches, customers: erp.customers, suppliers: erp.suppliers, investors: erp.investors,
        cashLedger: erp.cashLedger, stockHistory: erp.stockHistory, transfers: erp.transfers
      })) : null
    });
    if (erp.backupHistory.length > 10) erp.backupHistory.length = 10;

    if (window.logAudit) window.logAudit(`Exported ${scope} backup (${filename}, ${fmtBytes(blob.size)})`);
    window.saveERP();
    window.showToast(`Exported ${filename} (${fmtBytes(blob.size)})`);
    if (erp.activeNav === 'backup') window.renderApp(false);
  };

  // --- Import State & Duplicate / Conflict Analysis ---
  let pendingImport = null;

  window.openImportFilePicker = function(expectedScope = 'full') {
    if (!canExportScope(expectedScope)) {
      window.showToast('Only authorized administrators/managers can import.');
      return;
    }
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.zip,.json,.csv,application/zip,application/json,text/csv';
    inp.onchange = async () => {
      const file = inp.files && inp.files[0];
      if (!file) return;
      if (file.size > 25 * 1024 * 1024) {
        window.showToast('Backup file too large (max 25MB).');
        return;
      }
      try {
        await analyzeImportFile(file, expectedScope);
      } catch (err) {
        window.showToast('Invalid or corrupted backup file: ' + (err.message || 'Parse error'));
      }
    };
    inp.click();
  };

  async function analyzeImportFile(file, expectedScope) {
    let importedData = {};
    let manifest = { scope: expectedScope, mediaCount: 0 };
    const mediaBlobs = {};

    if (file.name.toLowerCase().endsWith('.zip')) {
      const buf = await file.arrayBuffer();
      const files = parseZipBuffer(buf);
      if (!files['database.json']) throw new Error('Missing database.json in ZIP');
      const parsed = JSON.parse(td.decode(files['database.json']));
      manifest = parsed.manifest || manifest;
      importedData = parsed.data || parsed;
      Object.keys(files).forEach(path => {
        if (path.startsWith('media/')) {
          const mime = path.endsWith('.png') ? 'image/png' : 'image/jpeg';
          mediaBlobs[path] = bytesToDataUrl(files[path], mime);
        }
      });
      // Reattach restored media to products & expenses
      if (Array.isArray(importedData.products)) {
        importedData.products.forEach(p => {
          if (p._mediaPath && mediaBlobs[p._mediaPath]) p.image = mediaBlobs[p._mediaPath];
          delete p._mediaPath;
        });
      }
      if (Array.isArray(importedData.expenses)) {
        importedData.expenses.forEach(e => {
          if (e._mediaPath && mediaBlobs[e._mediaPath]) e.photoUrl = mediaBlobs[e._mediaPath];
          delete e._mediaPath;
        });
      }
    } else if (file.name.toLowerCase().endsWith('.json')) {
      const parsed = JSON.parse(await file.text());
      manifest = parsed.manifest || manifest;
      importedData = parsed.data || parsed;
    } else if (file.name.toLowerCase().endsWith('.csv')) {
      const rows = parseCSV(await file.text());
      if (rows.length < 2) throw new Error('CSV file is empty');
      const hdr = rows[0].map(h => h.trim().toLowerCase());
      if (hdr.includes('sku')) {
        importedData.products = rows.slice(1).map(r => {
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
            status: 'Active', branchStock, totalPurchased: Number(get('totalpurchased') || tot),
            totalSold: Number(get('totalsold') || 0), createdAt: get('createdat') || window.nowStr(), updatedAt: window.nowStr(),
            image: window.FALLBACK_IMG
          };
        }).filter(p => p.sku && p.name);
      } else if (hdr.includes('invoiceid')) {
        importedData.sales = rows.slice(1).map(r => {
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

    // Analyze conflicts across collections
    const prodConflicts = [];
    const prodNew = [];
    (importedData.products || []).forEach(imp => {
      const existing = (erp.products || []).find(p => p.sku === imp.sku || (imp.barcode && p.barcode && p.barcode === imp.barcode));
      if (existing) prodConflicts.push({ key: imp.sku, existing, incoming: imp, action: 'skip' });
      else prodNew.push(imp);
    });

    const collections = [
      ['sales', 'id'], ['purchases', 'id'], ['expenses', 'id'],
      ['customers', 'id'], ['suppliers', 'id'], ['branches', 'id'],
      ['investors', 'id'], ['cashLedger', 'id'], ['stockHistory', 'id'], ['transfers', 'id']
    ];
    const otherSummary = {};
    collections.forEach(([col, idKey]) => {
      const list = importedData[col] || [];
      let n = 0, d = 0;
      list.forEach(item => {
        const exists = (erp[col] || []).some(ex => ex[idKey] === item[idKey]);
        if (exists) d++; else n++;
      });
      if (list.length) otherSummary[col] = { total: list.length, newCount: n, dupCount: d };
    });

    pendingImport = {
      fileName: file.name,
      mode: 'merge', // 'add_new' | 'update' | 'merge'
      importedData,
      manifest,
      mediaCount: Object.keys(mediaBlobs).length,
      prodConflicts,
      prodNew,
      otherSummary
    };

    renderImportPreviewModal();
  }

  window.setImportMode = function(mode) {
    if (!pendingImport) return;
    pendingImport.mode = mode;
    const defAction = mode === 'update' ? 'replace' : (mode === 'merge' ? 'merge' : 'skip');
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

  window.compareConflictProduct = function(idx) {
    const c = pendingImport && pendingImport.prodConflicts[idx];
    if (!c) return;
    const exQty = Object.values(c.existing.branchStock || {}).reduce((a, b) => a + Number(b || 0), 0);
    const inQty = Object.values(c.incoming.branchStock || {}).reduce((a, b) => a + Number(b || 0), 0);
    window.openModalHTML(`
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong class="font-display">Duplicate Product Detected — ${c.existing.sku}</strong>
        <button class="btn-outline" onclick="renderImportPreviewModal()">Back</button>
      </div>
      <div class="text-muted">Compare existing database record vs. imported record:</div>
      <div class="grid-2">
        <div class="card" style="background:var(--bg-elevated);">
          <span class="badge badge-gold">Existing</span>
          <div style="font-weight:700;margin-top:6px;">${c.existing.name}</div>
          <div class="text-muted">SKU: ${c.existing.sku}</div>
          <div class="text-muted">Stock: <strong>${exQty}</strong></div>
          <div class="text-muted">Cost: ${c.existing.purchasePrice} • Sell: ${c.existing.sellingPrice}</div>
        </div>
        <div class="card" style="background:var(--bg-elevated);border-color:var(--gold);">
          <span class="badge badge-green">Imported</span>
          <div style="font-weight:700;margin-top:6px;">${c.incoming.name}</div>
          <div class="text-muted">SKU: ${c.incoming.sku}</div>
          <div class="text-muted">Stock: <strong>${inQty}</strong></div>
          <div class="text-muted">Cost: ${c.incoming.purchasePrice} • Sell: ${c.incoming.sellingPrice}</div>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;">
        <button class="btn-primary" onclick="setSingleProductConflictAction(${idx},'replace'); renderImportPreviewModal()">Replace Existing</button>
        <button class="btn-outline" onclick="setSingleProductConflictAction(${idx},'add_new'); renderImportPreviewModal()">Add as New</button>
        <button class="btn-outline" onclick="setSingleProductConflictAction(${idx},'skip'); renderImportPreviewModal()">Skip</button>
      </div>
    `);
  };

  window.renderImportPreviewModal = function() {
    if (!pendingImport) return;
    const p = pendingImport;
    const totalProds = p.prodNew.length + p.prodConflicts.length;
    const summaryRows = Object.keys(p.otherSummary).map(k => {
      const s = p.otherSummary[k];
      return `<div style="display:flex;justify-content:space-between;font-size:12px;"><span>${k}</span><span class="tabular">${s.total} found (<strong>${s.newCount}</strong> new, ${s.dupCount} existing)</span></div>`;
    }).join('');

    window.openModalHTML(`
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong class="font-display" style="font-size:16px;">Import Preview</strong>
        <button class="btn-outline" onclick="closeModal()">✕</button>
      </div>
      <div class="text-muted">File: <strong>${p.fileName}</strong> • Scope: <strong>${p.manifest.scope || 'full'}</strong> • Images: <strong>${p.mediaCount}</strong></div>

      <div class="card" style="background:var(--bg-elevated);display:flex;flex-direction:column;gap:6px;">
        <div style="display:flex;justify-content:space-between;font-size:12px;"><span>Products Found</span><span class="tabular"><strong>${totalProds}</strong> (${p.prodNew.length} new, ${p.prodConflicts.length} duplicate)</span></div>
        ${summaryRows}
      </div>

      <div>
        <label class="field-label">Import Mode</label>
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;">
          <button class="btn-outline ${p.mode==='merge'?'badge-gold':''}" onclick="setImportMode('merge')">Smart Merge</button>
          <button class="btn-outline ${p.mode==='add_new'?'badge-gold':''}" onclick="setImportMode('add_new')">Add New Only</button>
          <button class="btn-outline ${p.mode==='update'?'badge-gold':''}" onclick="setImportMode('update')">Update Existing</button>
        </div>
      </div>

      ${p.prodConflicts.length > 0 ? `
        <div class="card" style="border-color:var(--amber);display:flex;flex-direction:column;gap:8px;">
          <div style="font-weight:700;color:var(--amber);font-size:13px;">Duplicate Product Detected (${p.prodConflicts.length})</div>
          <div class="text-muted" style="font-size:11px;">These products already exist in your database. How would you like to proceed?</div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button class="btn-outline" style="font-size:11px;padding:4px 8px;min-height:28px;" onclick="setBulkProductConflictAction('replace')">Replace All</button>
            <button class="btn-outline" style="font-size:11px;padding:4px 8px;min-height:28px;" onclick="setBulkProductConflictAction('add_new')">Add All as New</button>
            <button class="btn-outline" style="font-size:11px;padding:4px 8px;min-height:28px;" onclick="setBulkProductConflictAction('skip')">Skip All</button>
          </div>
          <div style="max-height:160px;overflow-y:auto;display:flex;flex-direction:column;gap:6px;">
            ${p.prodConflicts.slice(0, 50).map((c, idx) => `
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;font-size:12px;border-top:1px solid var(--border);padding-top:6px;">
                <div style="min-width:0;flex:1;">
                  <strong style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${c.existing.sku} • ${c.existing.name}</strong>
                  <button class="btn-ghost" style="padding:0;min-height:18px;font-size:11px;color:var(--gold);" onclick="compareConflictProduct(${idx})">Review Details</button>
                </div>
                <select class="select select-compact" onchange="setSingleProductConflictAction(${idx}, this.value)">
                  <option value="skip" ${c.action==='skip'?'selected':''}>Skip</option>
                  <option value="merge" ${c.action==='merge'?'selected':''}>Smart Merge</option>
                  <option value="replace" ${c.action==='replace'?'selected':''}>Replace</option>
                  <option value="add_new" ${c.action==='add_new'?'selected':''}>Add as New</option>
                </select>
              </div>
            `).join('')}
          </div>
        </div>
      ` : ''}

      <button class="btn-primary w-full" onclick="confirmAndApplyImport()">Confirm &amp; Import Data</button>
    `);
  };

  window.confirmAndApplyImport = function() {
    if (!pendingImport) return;
    const p = pendingImport;
    const d = p.importedData;
    let added = 0, updated = 0, skipped = 0;

    // 1. New Products
    p.prodNew.forEach(imp => {
      erp.products.push(imp);
      added++;
    });

    // 2. Conflicting Products
    p.prodConflicts.forEach(c => {
      if (c.action === 'skip') { skipped++; return; }
      if (c.action === 'replace') {
        const idx = erp.products.findIndex(x => x.sku === c.existing.sku);
        if (idx !== -1) erp.products[idx] = { ...c.incoming, createdAt: c.existing.createdAt || c.incoming.createdAt, updatedAt: window.nowStr() };
        updated++;
      } else if (c.action === 'merge') {
        if ((!c.existing.image || c.existing.image === window.FALLBACK_IMG) && c.incoming.image) c.existing.image = c.incoming.image;
        if (!c.existing.description && c.incoming.description) c.existing.description = c.incoming.description;
        if (!c.existing.barcode && c.incoming.barcode) c.existing.barcode = c.incoming.barcode;
        c.existing.updatedAt = window.nowStr();
        updated++;
      } else if (c.action === 'add_new') {
        let newSku = c.incoming.sku + '-IMP';
        let n = 2;
        while (erp.products.some(x => x.sku === newSku)) { newSku = `${c.incoming.sku}-IMP${n++}`; }
        erp.products.push({ ...c.incoming, sku: newSku, createdAt: window.nowStr(), updatedAt: window.nowStr() });
        added++;
      }
    });

    // 3. Other Collections (ID-based duplicate prevention)
    const collections = [
      ['branches', 'id'], ['suppliers', 'id'], ['customers', 'id'],
      ['sales', 'id'], ['purchases', 'id'], ['expenses', 'id'],
      ['investors', 'id'], ['cashLedger', 'id'], ['stockHistory', 'id'], ['transfers', 'id']
    ];
    collections.forEach(([col, idKey]) => {
      const list = d[col] || [];
      if (!Array.isArray(erp[col])) erp[col] = [];
      list.forEach(item => {
        const idx = erp[col].findIndex(ex => ex[idKey] === item[idKey]);
        if (idx === -1) {
          erp[col].push(item);
          added++;
        } else if (p.mode === 'update') {
          erp[col][idx] = item;
          updated++;
        } else {
          skipped++;
        }
      });
    });

    if (d.settings && p.mode === 'update') {
      erp.settings = { ...erp.settings, ...d.settings };
    }
    if (d.customCategories && typeof d.customCategories === 'object') {
      erp.customCategories = { ...(erp.customCategories || {}), ...d.customCategories };
    }

    if (window.logAudit) window.logAudit(`Imported ${p.fileName}: ${added} added, ${updated} updated, ${skipped} skipped`);
    pendingImport = null;
    window.closeModal();
    window.saveERP();
    window.showToast(`Import complete: ${added} added, ${updated} updated, ${skipped} skipped`);
    window.renderApp(false);
  };

  window.restoreBackupSnapshot = function(bkpId) {
    const b = (erp.backupHistory || []).find(x => x.id === bkpId);
    if (!b || !b.snapshot) { window.showToast('Snapshot not available for this entry.'); return; }
    window.openModalHTML(`
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong class="font-display">Restore Backup — ${b.id}</strong>
        <button class="btn-outline" onclick="closeModal()">✕</button>
      </div>
      <div class="text-muted">A safety backup of your current data will be saved before restoring <strong>${b.name}</strong> (${b.createdAt.slice(0,16).replace('T',' ')}).</div>
      <button class="btn-primary w-full" onclick="applySnapshotRestore('${b.id}')">Confirm Safe Restore</button>
    `);
  };

  window.applySnapshotRestore = function(bkpId) {
    const b = (erp.backupHistory || []).find(x => x.id === bkpId);
    if (!b || !b.snapshot) return;
    // Save pre-restore safety snapshot
    erp.backupHistory.unshift({
      id: 'PRE-' + Date.now().toString(36).toUpperCase(),
      name: 'pre_restore_safety_snapshot',
      scope: 'full',
      createdAt: new Date().toISOString(),
      sizeLabel: 'Safety',
      counts: { products: (erp.products || []).length, sales: (erp.sales || []).length },
      exportedBy: 'Auto Safety',
      version: '1.0',
      status: 'Safety Snapshot',
      snapshot: JSON.parse(JSON.stringify({
        products: erp.products, sales: erp.sales, expenses: erp.expenses, purchases: erp.purchases,
        branches: erp.branches, customers: erp.customers, suppliers: erp.suppliers, investors: erp.investors,
        cashLedger: erp.cashLedger, stockHistory: erp.stockHistory, transfers: erp.transfers
      }))
    });
    Object.keys(b.snapshot).forEach(k => {
      if (Array.isArray(b.snapshot[k])) erp[k] = JSON.parse(JSON.stringify(b.snapshot[k]));
    });
    if (window.logAudit) window.logAudit(`Restored backup ${b.id}`);
    window.closeModal();
    window.saveERP();
    window.showToast(`Restored ${b.id} safely`);
    window.renderApp(false);
  };

  // --- Central Backup & Restore Hub View ---
  window.renderBackupModule = function() {
    const canFull = canExportScope('full');
    const history = erp.backupHistory || [];
    return `
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Universal Backup, Import &amp; Export</h2>
            <div class="text-muted">Transfer complete business data, product images, sales, expenses &amp; reports across devices</div>
          </div>
        </div>
        <div class="grid-2" style="margin-top:8px;">
          <button class="btn-primary w-full" onclick="exportBusinessPackage('full')" ${canFull ? '' : 'disabled'}>Export Complete Business Data</button>
          <button class="btn-outline w-full" onclick="openImportFilePicker('full')" ${canFull ? '' : 'disabled'}>Import Business Data</button>
        </div>
        ${!canFull ? `<div class="text-muted" style="margin-top:8px;">Full business backup/restore is restricted to the Main Administrator. Use section-level Stock/Sales exports.</div>` : ''}
      </div>

      <div class="card">
        <div class="card-header"><h2 class="card-title">Section-Specific Import &amp; Export</h2></div>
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
        <div class="card-header"><h2 class="card-title">Backup History (${history.length})</h2></div>
        ${history.length === 0 ? `<div class="text-muted">No backups created yet. Tap <strong>Export Complete Business Data</strong> above.</div>` : `
          <div style="display:flex;flex-direction:column;gap:8px;">
            ${history.map(b => `
              <div class="bx-item-card">
                <div style="min-width:0;flex:1;">
                  <div style="font-weight:600;font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${b.name}</div>
                  <div class="text-muted">${b.createdAt.slice(0,16).replace('T',' ')} • ${b.sizeLabel || ''} • ${b.exportedBy}</div>
                </div>
                ${b.snapshot && canFull ? `<button class="btn-outline" style="min-height:28px;padding:3px 9px;font-size:11px;" onclick="restoreBackupSnapshot('${b.id}')">Restore</button>` : `<span class="badge">${b.status}</span>`}
              </div>
            `).join('')}
          </div>
        `}
      </div>
    `;
  };
})();
