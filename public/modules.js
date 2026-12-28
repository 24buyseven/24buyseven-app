// 24buy7.org ERP — Sales, Purchases, Customers, Investors, Users, Settings & Role Portals

// --- 7. Sales Management (Online & Offline) ---
window.renderSalesModule = function() {
  const brId = erp.selectedBranchId;
  const q = uiState.salesSearch.toLowerCase();
  const list = erp.sales.filter(s => {
    if (brId !== 'ALL' && s.branchId !== brId) return false;
    if (uiState.salesChannel !== 'ALL' && s.channel !== uiState.salesChannel) return false;
    if (uiState.salesStatus !== 'ALL' && s.status !== uiState.salesStatus) return false;
    if (q && !JSON.stringify(s).toLowerCase().includes(q)) return false;
    return true;
  });
  const canSeeProfit = roleMeta().canSeeProfit;

  return `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Sales &amp; Invoices (Online &amp; Offline)</h2>
          <div class="text-muted">Auto-calculates profit, branch stock deduction &amp; customer receivables</div>
        </div>
        <button class="btn-primary" onclick="openNewSaleModal()">+ New Sale / Invoice</button>
      </div>

      <div class="filter-bar">
        <input class="input" placeholder="Search invoice #, customer, SKU..." value="${uiState.salesSearch}" oninput="uiState.salesSearch=this.value; renderApp(false)" />
        <select class="select" onchange="uiState.salesChannel=this.value; renderApp(false)">
          <option value="ALL">All Channels</option>
          <option value="Online" ${uiState.salesChannel==='Online'?'selected':''}>Online (Live / Web)</option>
          <option value="Offline" ${uiState.salesChannel==='Offline'?'selected':''}>Offline (Shop / Kiosk)</option>
        </select>
        <select class="select" onchange="uiState.salesStatus=this.value; renderApp(false)">
          <option value="ALL">All Payment Status</option>
          <option value="Paid" ${uiState.salesStatus==='Paid'?'selected':''}>Paid</option>
          <option value="Partial" ${uiState.salesStatus==='Partial'?'selected':''}>Partial</option>
          <option value="Unpaid" ${uiState.salesStatus==='Unpaid'?'selected':''}>Unpaid / COD</option>
        </select>
      </div>

      <div class="table-wrap">
        <table class="erp-table">
          <thead>
            <tr>
              <th>Invoice #</th><th>Date</th><th>Customer</th><th>Branch / Channel</th>
              <th>Items</th><th>Total</th><th>Paid / Due</th>
              ${canSeeProfit ? '<th>Profit</th>' : ''}<th>Status</th><th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${list.map(s => {
              const f = getSaleFinancials(s);
              const br = erp.branches.find(b => b.id === s.branchId)?.name || s.branchId;
              const badgeCls = s.status === 'Paid' ? 'badge-green' : (s.status === 'Partial' ? 'badge-amber' : 'badge-red');
              return `
                <tr>
                  <td data-label="Invoice"><span class="badge badge-gold">${s.id}</span></td>
                  <td data-label="Date">${s.date} <span class="text-muted">${s.time}</span></td>
                  <td data-label="Customer"><strong>${s.customerName}</strong><div class="text-muted">By ${s.salesperson}</div></td>
                  <td data-label="Channel">${br}<div class="text-muted">${s.channel} • ${s.method}</div></td>
                  <td data-label="Items">${s.items.map(i => `${i.qty}× ${i.name}`).join(', ')}</td>
                  <td data-label="Total" class="tabular"><strong>${fmt(f.total)}</strong></td>
                  <td data-label="Paid / Due" class="tabular">${fmt(f.paid)} <span class="${f.balance>0?'text-red':'text-muted'}">(Due: ${fmt(f.balance)})</span></td>
                  ${canSeeProfit ? `<td data-label="Profit" class="tabular text-green">+ ${fmt(f.profit)}</td>` : ''}
                  <td data-label="Status"><span class="badge ${badgeCls}">${s.status}</span></td>
                  <td class="cell-actions">
                    <div style="display:flex;gap:6px;flex-wrap:wrap;width:100%;">
                      <button class="btn-outline" onclick="openPrintableInvoice('${s.id}')">Invoice / PDF</button>
                      ${f.balance > 0 ? `<button class="btn-primary" style="padding:6px 12px;font-size:12px;" onclick="collectSalePayment('${s.id}')">Collect</button>` : ''}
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
};

let saleCart = [{ sku: 'SKU-001', qty: 1 }];
function openNewSaleModal() {
  saleCart = [{ sku: erp.products[0].sku, qty: 1 }];
  const defaultBr = erp.selectedBranchId !== 'ALL' ? erp.selectedBranchId : erp.branches[0].id;
  renderSaleModal(defaultBr);
}

function renderSaleModal(selectedBr) {
  const canOverride = roleMeta().canOverrideStock;
  openModalHTML(`
    <div style="display:flex;justify-content:space-between;align-items:center;">
      <strong class="font-display" style="font-size:16px;">Record New Sale</strong>
      <button class="btn-outline" onclick="closeModal()">✕</button>
    </div>
    <div class="grid-2">
      <div><label class="text-muted">Branch</label><select id="nsBranch" class="select">${erp.branches.map(b => `<option value="${b.id}" ${b.id===selectedBr?'selected':''}>${b.name}</option>`).join('')}</select></div>
      <div><label class="text-muted">Sales Channel</label><select id="nsChan" class="select"><option value="Offline">Offline (Shop / Kiosk)</option><option value="Online">Online (Live / Web)</option></select></div>
      <div><label class="text-muted">Customer</label><select id="nsCust" class="select">${erp.customers.map(c => `<option value="${c.id}">${c.name} (${c.type})</option>`).join('')}</select></div>
      <div><label class="text-muted">Payment Method</label><select id="nsMethod" class="select"><option>Cash</option><option>Card</option><option>Bank Transfer</option><option>COD</option></select></div>
    </div>
    <div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
        <span class="text-muted">Line Items</span>
        <button class="btn-outline" onclick="saleCart.push({sku:erp.products[0].sku,qty:1}); renderSaleModal(document.getElementById('nsBranch').value)">+ Add Item</button>
      </div>
      <div style="display:flex;flex-direction:column;gap:8px;">
        ${saleCart.map((c, idx) => `
          <div style="display:grid;grid-template-columns:2fr 70px 34px;gap:8px;align-items:center;">
            <select class="select" onchange="saleCart[${idx}].sku=this.value">
              ${erp.products.map(p => `<option value="${p.sku}" ${p.sku===c.sku?'selected':''}>${p.sku} • ${p.name} (${fmt(p.sellingPrice)})</option>`).join('')}
            </select>
            <input class="input tabular" type="number" min="1" value="${c.qty}" onchange="saleCart[${idx}].qty=Math.max(1,parseInt(this.value,10)||1)" />
            <button class="btn-outline text-red" onclick="if(saleCart.length>1){saleCart.splice(${idx},1);renderSaleModal(document.getElementById('nsBranch').value)}">✕</button>
          </div>
        `).join('')}
      </div>
    </div>
    <div class="grid-2">
      <div><label class="text-muted">Discount (${erp.settings.currency})</label><input id="nsDisc" class="input tabular" type="number" value="0" min="0" /></div>
      <div><label class="text-muted">Amount Paid Now (${erp.settings.currency})</label><input id="nsPaid" class="input tabular" type="number" placeholder="Leave blank for Full Paid" /></div>
    </div>
    ${canOverride ? `<label style="display:flex;align-items:center;gap:8px;font-size:12px;"><input id="nsOverride" type="checkbox" /> Allow sale even if branch stock is insufficient (Authorized Override)</label>` : ''}
    <button class="btn-primary w-full" onclick="submitNewSale()">Confirm &amp; Generate Invoice</button>
  `);
}

function submitNewSale() {
  const branchId = document.getElementById('nsBranch').value;
  const channel = document.getElementById('nsChan').value;
  const custId = document.getElementById('nsCust').value;
  const method = document.getElementById('nsMethod').value;
  const discount = parseFloat(document.getElementById('nsDisc').value) || 0;
  const override = document.getElementById('nsOverride') ? document.getElementById('nsOverride').checked : false;

  const cust = erp.customers.find(c => c.id === custId) || erp.customers[0];
  const isWholesale = cust.type === 'Wholesale';

  // Validate stock
  for (const row of saleCart) {
    const p = erp.products.find(x => x.sku === row.sku);
    const avail = Number(p.branchStock[branchId] || 0);
    if (!override && avail < row.qty) {
      showToast(`Insufficient stock for ${p.name} at selected branch (${avail} left)`);
      return;
    }
  }

  let gross = 0;
  const items = saleCart.map(row => {
    const p = erp.products.find(x => x.sku === row.sku);
    const unitPrice = isWholesale ? p.wholesalePrice : p.sellingPrice;
    gross += unitPrice * row.qty;
    const before = Number(p.branchStock[branchId] || 0);
    p.branchStock[branchId] = Math.max(0, before - row.qty);
    p.totalSold = Number(p.totalSold || 0) + row.qty;
    p.updatedAt = nowStr();
    return { sku: p.sku, name: p.name, brand: p.brand, qty: row.qty, unitPrice, unitCost: p.purchasePrice };
  });

  const totalAmount = Math.max(0, gross - discount);
  const paidRaw = document.getElementById('nsPaid').value;
  const amountPaid = paidRaw === '' ? totalAmount : Math.min(totalAmount, Math.max(0, parseFloat(paidRaw) || 0));
  const status = amountPaid >= totalAmount ? 'Paid' : (amountPaid > 0 ? 'Partial' : 'Unpaid');
  const invId = 'INV-' + String(2013 + erp.sales.length);

  erp.sales.unshift({
    id: invId, date: todayDate(), time: new Date().toTimeString().slice(0, 5),
    branchId, channel, customerId: cust.id, customerName: cust.name,
    salesperson: currentUser().name, method, totalAmount, amountPaid, discount, tax: 0, status, items
  });

  // Update branch cash & cash ledger + stock history
  if (amountPaid > 0) {
    const br = erp.branches.find(b => b.id === branchId);
    if (br) br.cashBalance = Number(br.cashBalance || 0) + amountPaid;
    erp.cashLedger.unshift({
      id: 'CSH-' + (erp.cashLedger.length + 10), date: nowStr(), type: 'Sale Inflow',
      amount: amountPaid, person: currentUser().name, holder: br ? br.name : branchId, branchId, note: `${invId} (${method})`
    });
  }
  items.forEach(i => {
    const p = erp.products.find(x => x.sku === i.sku);
    const after = Number(p.branchStock[branchId] || 0);
    erp.stockHistory.unshift({ id: 'STK-' + (erp.stockHistory.length + 101), date: nowStr(), sku: i.sku, branchId, beforeQty: after + i.qty, changeQty: -i.qty, afterQty: after, reason: `${channel} Sale ${invId}`, user: currentUser().name });
  });

  logAudit(`Recorded ${channel} sale ${invId} (${fmt(totalAmount)}, Paid: ${fmt(amountPaid)})`);
  closeModal();
  showToast(`Invoice ${invId} created`);
  renderApp(true);
}

function collectSalePayment(saleId) {
  const s = erp.sales.find(x => x.id === saleId);
  if (!s) return;
  const bal = Math.max(0, s.totalAmount - s.amountPaid);
  s.amountPaid = s.totalAmount;
  s.status = 'Paid';
  const br = erp.branches.find(b => b.id === s.branchId);
  if (br) br.cashBalance = Number(br.cashBalance || 0) + bal;
  erp.cashLedger.unshift({ id: 'CSH-' + (erp.cashLedger.length + 10), date: nowStr(), type: 'Receivable Collected', amount: bal, person: currentUser().name, holder: br ? br.name : s.branchId, branchId: s.branchId, note: `Collected balance for ${s.id}` });
  logAudit(`Collected ${fmt(bal)} for ${s.id}`);
  showToast(`Collected ${fmt(bal)} for ${s.id}`);
  renderApp(true);
}

function openPrintableInvoice(saleId) {
  const s = erp.sales.find(x => x.id === saleId);
  if (!s) return;
  const f = getSaleFinancials(s);
  const br = erp.branches.find(b => b.id === s.branchId);
  const st = erp.settings;
  openModalHTML(`
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;" class="no-print">
      <strong class="font-display">Invoice ${s.id}</strong>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        ${s.status !== 'Refunded' ? `<button class="btn-outline" onclick="confirmRefundSale('${s.id}')">Refund</button>` : `<span class="badge badge-red">Refunded</span>`}
        <button class="btn-outline btn-danger-outline" onclick="confirmDeleteSale('${s.id}')">Delete</button>
        <button class="btn-primary" onclick="window.print()">Print / Save PDF</button>
        <button class="btn-outline" onclick="closeModal()">Close</button>
      </div>
    </div>
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;border-bottom:1px solid var(--border);padding-bottom:12px;">
      <div style="display:flex;gap:10px;align-items:center;min-width:0;flex:1;">
        <img src="${st.logo || window.FALLBACK_IMG}" class="thumb-sm" style="width:42px;height:42px;" />
        <div style="min-width:0;">
          <div class="font-display" style="font-size:17px;font-weight:800;">${st.businessName}</div>
          <div class="text-muted"><span class="nowrap">${st.website}</span> • <span class="nowrap">${st.phone}</span></div>
          ${window.safeDisplayEmail(st.adminEmail) ? `<div class="text-muted" style="word-break:break-word;">${window.safeDisplayEmail(st.adminEmail)}</div>` : ''}
          <div class="text-muted">${br ? br.name + ' (' + br.address + ')' : st.address}</div>
        </div>
      </div>
      <div style="text-align:right;flex-shrink:0;">
        <div class="badge badge-gold">${s.id}</div>
        <div class="text-muted nowrap" style="margin-top:4px;display:block;">${s.date} ${s.time}</div>
        <div class="badge ${s.status==='Paid'?'badge-green':'badge-red'}" style="margin-top:4px;">${s.status}</div>
      </div>
    </div>
    <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;font-size:12px;">
      <div><strong>Bill To:</strong> ${s.customerName}</div>
      <div><strong>Channel:</strong> ${s.channel} (${s.method})</div>
    </div>
    <table class="invoice-table">
      <thead><tr><th>Item</th><th class="num">Qty</th><th class="num">Unit</th><th class="num">Total</th></tr></thead>
      <tbody>
        ${s.items.map(i => {
          const prod = erp.products.find(p => p.sku === i.sku);
          return `
            <tr>
              <td>
                <div style="display:flex;align-items:center;gap:8px;min-width:0;">
                  <img src="${prod?.image || window.FALLBACK_IMG}" class="thumb-sm" style="width:28px;height:28px;" />
                  <div style="min-width:0;">
                    <strong style="display:block;line-height:1.25;">${i.name}</strong>
                    <div class="text-muted" style="font-size:11px;">${i.sku}${i.brand ? ' • ' + i.brand : ''}</div>
                  </div>
                </div>
              </td>
              <td class="num tabular">${i.qty}</td>
              <td class="num tabular">${fmt(i.unitPrice)}</td>
              <td class="num tabular"><strong>${fmt(i.unitPrice * i.qty)}</strong></td>
            </tr>
          `;
        }).join('')}
      </tbody>
    </table>
    <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px;font-size:13px;">
      <div>Discount: <span class="tabular">${fmt(s.discount)}</span></div>
      <div><strong>Total: <span class="tabular text-gold" style="font-size:16px;">${fmt(f.total)}</span></strong></div>
      <div>Paid: <span class="tabular text-green">${fmt(f.paid)}</span> • Balance Due: <span class="tabular text-red">${fmt(f.balance)}</span></div>
    </div>
    <div class="text-muted" style="text-align:center;border-top:1px solid var(--border);padding-top:10px;">${st.invoiceFooter}</div>
  `);
}

// --- 8. Purchase & Supplier Management ---
window.renderPurchasesModule = function() {
  const brId = erp.selectedBranchId;
  const list = erp.purchases.filter(p => brId === 'ALL' || p.branchId === brId);
  return `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Purchases &amp; Supplier Stock-In</h2>
          <div class="text-muted">Auto-updates branch stock, inventory valuation, supplier payables &amp; cash</div>
        </div>
        <button class="btn-primary" onclick="openNewPurchaseModal()">+ Record Purchase</button>
      </div>
      <div class="table-wrap">
        <table class="erp-table">
          <thead><tr><th>PO #</th><th>Date</th><th>Supplier</th><th>Branch</th><th>Product</th><th>Qty</th><th>Total Cost</th><th>Paid / Due</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            ${list.map(p => {
              const due = Math.max(0, p.totalCost - p.amountPaid);
              const br = erp.branches.find(b => b.id === p.branchId)?.name || p.branchId;
              return `
                <tr>
                  <td data-label="PO #"><span class="badge badge-gold">${p.id}</span></td>
                  <td data-label="Date">${p.date}</td>
                  <td data-label="Supplier"><strong>${p.supplierName}</strong></td>
                  <td data-label="Branch">${br}</td>
                  <td data-label="Product"><div class="cell-stack"><span>${p.productName}</span><span class="text-muted nowrap">${p.sku}</span></div></td>
                  <td data-label="Qty" class="tabular">${p.qty}</td>
                  <td data-label="Total" class="tabular"><strong>${fmt(p.totalCost)}</strong></td>
                  <td data-label="Paid / Due" class="tabular"><div class="cell-stack"><span>${fmt(p.amountPaid)}</span><span class="${due>0?'text-red':'text-muted'} nowrap">Due: ${fmt(due)}</span></div></td>
                  <td data-label="Status"><span class="badge ${p.status==='Paid'?'badge-green':'badge-amber'}">${p.status}</span></td>
                  <td class="cell-actions">
                    <div style="display:flex;gap:6px;flex-wrap:wrap;">
                      <button class="btn-outline" style="padding:5px 10px;font-size:11px;" onclick="openEditPurchaseModal('${p.id}')">Edit</button>
                      ${due > 0 ? `<button class="btn-primary" style="padding:6px 12px;font-size:12px;" onclick="paySupplier('${p.id}')">Pay Balance</button>` : ''}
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
};

function openNewPurchaseModal() {
  openModalHTML(`
    <div style="display:flex;justify-content:space-between;"><strong class="font-display">Record Supplier Purchase</strong><button class="btn-outline" onclick="closeModal()">✕</button></div>
    <div class="grid-2">
      <select id="npSup" class="select">${erp.suppliers.map(s => `<option value="${s.id}">${s.name}</option>`).join('')}</select>
      <select id="npBranch" class="select">${erp.branches.map(b => `<option value="${b.id}">${b.name}</option>`).join('')}</select>
      <select id="npSku" class="select">${erp.products.map(p => `<option value="${p.sku}">${p.sku} • ${p.name}</option>`).join('')}</select>
      <input id="npQty" class="input" type="number" value="10" min="1" placeholder="Quantity Purchased" />
      <input id="npCost" class="input" type="number" value="45" placeholder="Unit Purchase Cost (AED)" />
      <input id="npPaid" class="input" type="number" placeholder="Amount Paid Now (blank = full)" />
    </div>
    <select id="npMethod" class="select"><option>Bank Transfer</option><option>Cash</option><option>Card</option></select>
    <button class="btn-primary w-full" onclick="submitPurchase()">Confirm Purchase &amp; Add Stock</button>
  `);
}

function submitPurchase() {
  const supId = document.getElementById('npSup').value;
  const branchId = document.getElementById('npBranch').value;
  const sku = document.getElementById('npSku').value;
  const qty = parseInt(document.getElementById('npQty').value, 10) || 0;
  const unitCost = parseFloat(document.getElementById('npCost').value) || 0;
  const method = document.getElementById('npMethod').value;
  if (qty <= 0 || unitCost <= 0) { showToast('Enter valid qty and cost'); return; }

  const sup = erp.suppliers.find(s => s.id === supId);
  const p = erp.products.find(x => x.sku === sku);
  const totalCost = qty * unitCost;
  const paidRaw = document.getElementById('npPaid').value;
  const amountPaid = paidRaw === '' ? totalCost : Math.min(totalCost, Math.max(0, parseFloat(paidRaw) || 0));
  const status = amountPaid >= totalCost ? 'Paid' : (amountPaid > 0 ? 'Partial' : 'Unpaid');
  const id = 'PUR-' + String(1001 + erp.purchases.length);

  erp.purchases.unshift({ id, date: nowStr(), supplierId: sup.id, supplierName: sup.name, branchId, sku, productName: p.name, qty, unitCost, totalCost, amountPaid, method, status, notes: 'Confirmed PO' });
  const before = Number(p.branchStock[branchId] || 0);
  p.branchStock[branchId] = before + qty;
  p.purchasePrice = unitCost;
  p.totalPurchased = Number(p.totalPurchased || 0) + qty;
  p.updatedAt = nowStr();
  if (window.reconcileZeroPriceSales) window.reconcileZeroPriceSales(sku, true);

  if (amountPaid > 0) {
    const br = erp.branches.find(b => b.id === branchId);
    if (br) br.cashBalance = Number(br.cashBalance || 0) - amountPaid;
    erp.cashLedger.unshift({ id: 'CSH-' + (erp.cashLedger.length + 10), date: nowStr(), type: 'Supplier Payment', amount: -amountPaid, person: currentUser().name, holder: sup.name, branchId, note: `${id} (${qty}× ${sku})` });
  }
  erp.stockHistory.unshift({ id: 'STK-' + (erp.stockHistory.length + 101), date: nowStr(), sku, branchId, beforeQty: before, changeQty: qty, afterQty: before + qty, reason: `Supplier Purchase ${id}`, user: currentUser().name });
  logAudit(`Recorded purchase ${id}: ${qty}× ${sku} (${fmt(totalCost)})`);
  closeModal();
  showToast(`Purchase ${id} added to inventory`);
  renderApp(true);
}

function paySupplier(purId) {
  const po = erp.purchases.find(p => p.id === purId);
  if (!po) return;
  const due = Math.max(0, po.totalCost - po.amountPaid);
  po.amountPaid = po.totalCost;
  po.status = 'Paid';
  const br = erp.branches.find(b => b.id === po.branchId);
  if (br) br.cashBalance = Number(br.cashBalance || 0) - due;
  erp.cashLedger.unshift({ id: 'CSH-' + (erp.cashLedger.length + 10), date: nowStr(), type: 'Supplier Payment', amount: -due, person: currentUser().name, holder: po.supplierName, branchId: po.branchId, note: `Balance settled for ${po.id}` });
  logAudit(`Paid supplier balance ${fmt(due)} for ${po.id}`);
  showToast(`Settled ${po.id}`);
  renderApp(true);
}

function openEditPurchaseModal(purId) {
  const po = erp.purchases.find(p => p.id === purId);
  if (!po) return;
  openModalHTML(`
    <div style="display:flex;justify-content:space-between;"><strong class="font-display">Edit Purchase — ${po.id}</strong><button class="btn-outline" onclick="closeModal()">✕</button></div>
    <div><label class="field-label">Supplier</label><select id="epSup" class="select">${erp.suppliers.map(s => `<option value="${s.id}" ${s.id===po.supplierId?'selected':''}>${s.name}</option>`).join('')}</select></div>
    <div class="grid-2">
      <div><label class="field-label">Qty Purchased</label><input id="epQty" class="input tabular" type="number" min="1" value="${po.qty}" /></div>
      <div><label class="field-label">Unit Cost (${erp.settings.currency})</label><input id="epCost" class="input tabular" type="number" value="${po.unitCost}" /></div>
      <div><label class="field-label">Amount Paid (${erp.settings.currency})</label><input id="epPaid" class="input tabular" type="number" value="${po.amountPaid}" /></div>
      <div><label class="field-label">Method</label><select id="epMethod" class="select">${['Bank Transfer','Cash','Card'].map(m=>`<option ${po.method===m?'selected':''}>${m}</option>`).join('')}</select></div>
    </div>
    <div><label class="field-label">Notes</label><input id="epNotes" class="input" value="${po.notes || ''}" /></div>
    <div style="display:flex;gap:8px;">
      <button class="btn-outline text-red" onclick="deletePurchase('${po.id}')">Delete</button>
      <button class="btn-primary" style="flex:1;" onclick="savePurchaseEdit('${po.id}')">Save Purchase</button>
    </div>
  `);
}
function savePurchaseEdit(purId) {
  const po = erp.purchases.find(p => p.id === purId);
  if (!po) return;
  const sup = erp.suppliers.find(s => s.id === document.getElementById('epSup').value);
  const qty = Math.max(1, parseInt(document.getElementById('epQty').value, 10) || 1);
  const unitCost = parseFloat(document.getElementById('epCost').value) || 0;
  const totalCost = qty * unitCost;
  const amountPaid = Math.min(totalCost, Math.max(0, parseFloat(document.getElementById('epPaid').value) || 0));
  po.supplierId = sup ? sup.id : po.supplierId;
  po.supplierName = sup ? sup.name : po.supplierName;
  po.qty = qty;
  po.unitCost = unitCost;
  po.totalCost = totalCost;
  po.amountPaid = amountPaid;
  po.method = document.getElementById('epMethod').value;
  po.notes = document.getElementById('epNotes').value.trim();
  po.status = amountPaid >= totalCost ? 'Paid' : (amountPaid > 0 ? 'Partial' : 'Unpaid');
  logAudit(`Updated purchase ${po.id}`);
  closeModal();
  showToast(`Updated ${po.id}`);
  renderApp(true);
}
function deletePurchase(purId) {
  erp.purchases = erp.purchases.filter(p => p.id !== purId);
  logAudit(`Deleted purchase ${purId}`);
  closeModal();
  showToast(`Deleted ${purId}`);
  renderApp(true);
}

// --- 9. Customers & Wholesale ---
window.renderCustomersModule = function() {
  const list = erp.customers.filter(c => uiState.custType === 'ALL' || c.type === uiState.custType);
  return `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Customers &amp; Wholesale Accounts</h2>
          <div class="text-muted">Retail &amp; Wholesale bulk buyers, order history &amp; outstanding balances</div>
        </div>
        <div style="display:flex;gap:8px;">
          <select class="select select-compact" onchange="uiState.custType=this.value; renderApp(false)">
            <option value="ALL">All Types</option>
            <option value="Retail" ${uiState.custType==='Retail'?'selected':''}>Retail</option>
            <option value="Wholesale" ${uiState.custType==='Wholesale'?'selected':''}>Wholesale</option>
          </select>
          <button class="btn-primary" onclick="openAddCustomerModal()">+ Add Customer</button>
        </div>
      </div>
      <div class="table-wrap">
        <table class="erp-table">
          <thead><tr><th>Customer</th><th>Type</th><th>Contact</th><th>MOQ</th><th>Total Purchases</th><th>Outstanding</th><th>Actions</th></tr></thead>
          <tbody>
            ${list.map(c => {
              const orders = erp.sales.filter(s => s.customerId === c.id);
              const total = orders.reduce((sum, s) => sum + Number(s.totalAmount || 0), 0);
              const due = orders.reduce((sum, s) => sum + Math.max(0, Number(s.totalAmount || 0) - Number(s.amountPaid || 0)), 0);
              return `
                <tr>
                  <td class="cell-main"><strong>${c.name}</strong><div class="text-muted">${c.address}</div></td>
                  <td data-label="Type"><span class="badge ${c.type==='Wholesale'?'badge-gold':''}">${c.type}</span></td>
                  <td data-label="Contact"><div class="cell-stack"><span>${c.email}</span><span class="text-muted nowrap">${c.phone}</span></div></td>
                  <td data-label="MOQ" class="tabular">${c.minOrderQty || 1}</td>
                  <td data-label="Purchases" class="tabular"><div class="cell-stack"><strong>${fmt(total)}</strong><span class="text-muted">${orders.length} order${orders.length===1?'':'s'}</span></div></td>
                  <td data-label="Balance" class="tabular ${due>0?'text-red':'text-green'}"><strong>${fmt(due)}</strong></td>
                  <td class="cell-actions"><button class="btn-outline" style="padding:5px 10px;font-size:11px;" onclick="openEditCustomerModal('${c.id}')">Edit</button></td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
};

function openAddCustomerModal() {
  openModalHTML(`
    <div style="display:flex;justify-content:space-between;"><strong class="font-display">Add Customer</strong><button class="btn-outline" onclick="closeModal()">✕</button></div>
    <div><label class="field-label">Customer / Company Name</label><input id="ncName" class="input" placeholder="Customer / Company Name" /></div>
    <div><label class="field-label">Type</label><select id="ncType" class="select"><option value="Retail">Retail Customer</option><option value="Wholesale">Wholesale / Bulk Customer</option></select></div>
    <div><label class="field-label">Email</label><input id="ncEmail" class="input" placeholder="Email" /></div>
    <div><label class="field-label">Phone</label><input id="ncPhone" class="input" placeholder="Phone" /></div>
    <div><label class="field-label">Address</label><input id="ncAddr" class="input" placeholder="Address" /></div>
    <button class="btn-primary w-full" onclick="createCustomer()">Save Customer</button>
  `);
}
function createCustomer() {
  const name = document.getElementById('ncName').value.trim();
  if (!name) return;
  const type = document.getElementById('ncType').value;
  erp.customers.push({
    id: 'CUS-' + String(erp.customers.length + 10), name, type,
    email: document.getElementById('ncEmail').value.trim() || '-',
    phone: document.getElementById('ncPhone').value.trim() || '-',
    address: document.getElementById('ncAddr').value.trim() || '-',
    minOrderQty: type === 'Wholesale' ? 5 : 1
  });
  logAudit(`Added ${type} customer: ${name}`);
  closeModal();
  showToast('Customer added');
  renderApp(true);
}
function openEditCustomerModal(id) {
  const c = erp.customers.find(x => x.id === id);
  if (!c) return;
  openModalHTML(`
    <div style="display:flex;justify-content:space-between;"><strong class="font-display">Edit Customer — ${c.id}</strong><button class="btn-outline" onclick="closeModal()">✕</button></div>
    <div><label class="field-label">Customer / Company Name</label><input id="ecName" class="input" value="${c.name}" /></div>
    <div class="grid-2">
      <div><label class="field-label">Type</label><select id="ecType" class="select"><option value="Retail" ${c.type==='Retail'?'selected':''}>Retail</option><option value="Wholesale" ${c.type==='Wholesale'?'selected':''}>Wholesale</option></select></div>
      <div><label class="field-label">Min Order Qty</label><input id="ecMoq" class="input tabular" type="number" value="${c.minOrderQty || 1}" /></div>
      <div><label class="field-label">Email</label><input id="ecEmail" class="input" value="${c.email}" /></div>
      <div><label class="field-label">Phone</label><input id="ecPhone" class="input" value="${c.phone}" /></div>
    </div>
    <div><label class="field-label">Address</label><input id="ecAddr" class="input" value="${c.address}" /></div>
    <div style="display:flex;gap:8px;">
      ${erp.customers.length > 1 ? `<button class="btn-outline text-red" onclick="deleteCustomer('${c.id}')">Delete</button>` : ''}
      <button class="btn-primary" style="flex:1;" onclick="saveCustomerEdit('${c.id}')">Save Customer</button>
    </div>
  `);
}
function saveCustomerEdit(id) {
  const c = erp.customers.find(x => x.id === id);
  if (!c) return;
  const name = document.getElementById('ecName').value.trim();
  if (!name) { showToast('Name required'); return; }
  c.name = name;
  c.type = document.getElementById('ecType').value;
  c.minOrderQty = Math.max(1, parseInt(document.getElementById('ecMoq').value, 10) || 1);
  c.email = document.getElementById('ecEmail').value.trim() || '-';
  c.phone = document.getElementById('ecPhone').value.trim() || '-';
  c.address = document.getElementById('ecAddr').value.trim() || '-';
  logAudit(`Updated customer ${id}: ${name}`);
  closeModal();
  showToast('Customer updated');
  renderApp(true);
}
function deleteCustomer(id) {
  if (erp.customers.length <= 1) return;
  erp.customers = erp.customers.filter(x => x.id !== id);
  logAudit(`Deleted customer ${id}`);
  closeModal();
  showToast('Customer removed');
  renderApp(true);
}

// --- 11. Investors & Cash Flow Ledger ---
window.renderInvestorsModule = function() {
  return `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Investors &amp; Shareholders</h2>
          <div class="text-muted">Capital contributions, ownership %, profit distributions &amp; withdrawals</div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button class="btn-outline" onclick="openAddInvestorModal()">+ Add Investor</button>
          <button class="btn-primary" onclick="openCashTxModal()">+ Capital / Cash Tx</button>
        </div>
      </div>
      <div class="table-wrap">
        <table class="erp-table">
          <thead><tr><th>Investor</th><th>Share %</th><th>Initial Capital</th><th>Added</th><th>Withdrawn</th><th>Profit Dist.</th><th>Current Balance</th><th>Actions</th></tr></thead>
          <tbody>
            ${erp.investors.map(inv => {
              const bal = inv.initialCapital + inv.contributions - inv.withdrawals + inv.profitDistributed;
              return `
                <tr>
                  <td class="cell-main"><strong>${inv.name}</strong><div class="text-muted">${inv.email}</div><div class="text-muted nowrap">${inv.contact}</div></td>
                  <td data-label="Share" class="tabular"><span class="badge badge-gold">${inv.sharePct}%</span></td>
                  <td data-label="Initial" class="tabular">${fmt(inv.initialCapital)}</td>
                  <td data-label="Added" class="tabular text-green">+ ${fmt(inv.contributions)}</td>
                  <td data-label="Withdrawn" class="tabular text-red">- ${fmt(inv.withdrawals)}</td>
                  <td data-label="Profit" class="tabular text-gold">+ ${fmt(inv.profitDistributed)}</td>
                  <td data-label="Balance" class="tabular"><strong>${fmt(bal)}</strong></td>
                  <td class="cell-actions"><button class="btn-outline" style="padding:5px 10px;font-size:11px;" onclick="openEditInvestorModal('${inv.id}')">Edit</button></td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <div class="card-header"><h2 class="card-title">Cash Flow &amp; Custody Ledger</h2><span class="text-muted">Tracks who added, holds, received, or spent money</span></div>
      <div class="table-wrap">
        <table class="erp-table">
          <thead><tr><th>Date</th><th>Type</th><th>Person Responsible</th><th>Currently Held By</th><th>Amount</th><th>Note</th><th>Actions</th></tr></thead>
          <tbody>
            ${erp.cashLedger.map(c => `
              <tr>
                <td data-label="Date">${c.date}</td>
                <td data-label="Type"><span class="badge">${c.type}</span></td>
                <td data-label="Person"><strong>${c.person}</strong></td>
                <td data-label="Held By">${c.holder}</td>
                <td data-label="Amount" class="tabular ${c.amount>=0?'text-green':'text-red'}"><strong>${c.amount>=0?'+ ':''}${fmt(c.amount)}</strong></td>
                <td data-label="Note" class="text-muted">${c.note}</td>
                <td class="cell-actions"><button class="btn-outline" style="padding:5px 10px;font-size:11px;" onclick="openEditCashModal('${c.id}')">Edit</button></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
};

function openAddInvestorModal() {
  openModalHTML(`
    <div style="display:flex;justify-content:space-between;"><strong class="font-display">Add Investor / Shareholder</strong><button class="btn-outline" onclick="closeModal()">✕</button></div>
    <div><label class="field-label">Investor Name</label><input id="niName" class="input" placeholder="Full Name" /></div>
    <div class="grid-2">
      <div><label class="field-label">Email</label><input id="niEmail" class="input" placeholder="Email" /></div>
      <div><label class="field-label">Phone</label><input id="niPhone" class="input" placeholder="+971..." /></div>
      <div><label class="field-label">Share %</label><input id="niShare" class="input tabular" type="number" placeholder="10" /></div>
      <div><label class="field-label">Initial Capital (${erp.settings.currency})</label><input id="niCap" class="input tabular" type="number" placeholder="5000" /></div>
    </div>
    <button class="btn-primary w-full" onclick="createInvestor()">Save Investor</button>
  `);
}
function createInvestor() {
  const name = document.getElementById('niName').value.trim();
  if (!name) return;
  erp.investors.push({
    id: 'INVST-' + String(erp.investors.length + 10),
    name,
    email: document.getElementById('niEmail').value.trim() || '-',
    contact: document.getElementById('niPhone').value.trim() || '-',
    sharePct: parseFloat(document.getElementById('niShare').value) || 0,
    initialCapital: parseFloat(document.getElementById('niCap').value) || 0,
    contributions: 0, withdrawals: 0, profitDistributed: 0, startDate: todayDate()
  });
  logAudit(`Added investor: ${name}`);
  closeModal();
  showToast('Investor added');
  renderApp(true);
}
function openEditInvestorModal(id) {
  const inv = erp.investors.find(x => x.id === id);
  if (!inv) return;
  openModalHTML(`
    <div style="display:flex;justify-content:space-between;"><strong class="font-display">Edit Investor — ${inv.id}</strong><button class="btn-outline" onclick="closeModal()">✕</button></div>
    <div><label class="field-label">Investor Name</label><input id="eiName" class="input" value="${inv.name}" /></div>
    <div class="grid-2">
      <div><label class="field-label">Email</label><input id="eiEmail" class="input" value="${inv.email}" /></div>
      <div><label class="field-label">Phone</label><input id="eiPhone" class="input" value="${inv.contact}" /></div>
      <div><label class="field-label">Share %</label><input id="eiShare" class="input tabular" type="number" value="${inv.sharePct}" /></div>
      <div><label class="field-label">Initial Capital</label><input id="eiCap" class="input tabular" type="number" value="${inv.initialCapital}" /></div>
      <div><label class="field-label">Contributions</label><input id="eiContrib" class="input tabular" type="number" value="${inv.contributions}" /></div>
      <div><label class="field-label">Withdrawals</label><input id="eiWith" class="input tabular" type="number" value="${inv.withdrawals}" /></div>
    </div>
    <div style="display:flex;gap:8px;">
      ${erp.investors.length > 1 ? `<button class="btn-outline text-red" onclick="deleteInvestor('${inv.id}')">Delete</button>` : ''}
      <button class="btn-primary" style="flex:1;" onclick="saveInvestorEdit('${inv.id}')">Save Investor</button>
    </div>
  `);
}
function saveInvestorEdit(id) {
  const inv = erp.investors.find(x => x.id === id);
  if (!inv) return;
  inv.name = document.getElementById('eiName').value.trim() || inv.name;
  inv.email = document.getElementById('eiEmail').value.trim() || '-';
  inv.contact = document.getElementById('eiPhone').value.trim() || '-';
  inv.sharePct = parseFloat(document.getElementById('eiShare').value) || 0;
  inv.initialCapital = parseFloat(document.getElementById('eiCap').value) || 0;
  inv.contributions = parseFloat(document.getElementById('eiContrib').value) || 0;
  inv.withdrawals = parseFloat(document.getElementById('eiWith').value) || 0;
  logAudit(`Updated investor ${id}: ${inv.name}`);
  closeModal();
  showToast('Investor updated');
  renderApp(true);
}
function deleteInvestor(id) {
  if (erp.investors.length <= 1) return;
  erp.investors = erp.investors.filter(x => x.id !== id);
  logAudit(`Deleted investor ${id}`);
  closeModal();
  showToast('Investor removed');
  renderApp(true);
}

function openEditCashModal(id) {
  const c = erp.cashLedger.find(x => x.id === id);
  if (!c) return;
  openModalHTML(`
    <div style="display:flex;justify-content:space-between;"><strong class="font-display">Edit Cash Entry — ${c.id}</strong><button class="btn-outline" onclick="closeModal()">✕</button></div>
    <div><label class="field-label">Person Responsible</label><input id="ecPerson" class="input" value="${c.person}" /></div>
    <div><label class="field-label">Currently Held By</label><input id="ecHolder" class="input" value="${c.holder}" /></div>
    <div><label class="field-label">Signed Amount (${erp.settings.currency})</label><input id="ecAmt" class="input tabular" type="number" value="${c.amount}" /></div>
    <div><label class="field-label">Note</label><input id="ecNote" class="input" value="${c.note}" /></div>
    <div style="display:flex;gap:8px;">
      <button class="btn-outline text-red" onclick="deleteCashEntry('${c.id}')">Delete</button>
      <button class="btn-primary" style="flex:1;" onclick="saveCashEdit('${c.id}')">Save Entry</button>
    </div>
  `);
}
function saveCashEdit(id) {
  const c = erp.cashLedger.find(x => x.id === id);
  if (!c) return;
  c.person = document.getElementById('ecPerson').value.trim() || c.person;
  c.holder = document.getElementById('ecHolder').value.trim() || c.holder;
  c.amount = parseFloat(document.getElementById('ecAmt').value) || 0;
  c.note = document.getElementById('ecNote').value.trim() || c.note;
  logAudit(`Edited cash entry ${id}`);
  closeModal();
  showToast('Cash entry updated');
  renderApp(true);
}
function deleteCashEntry(id) {
  erp.cashLedger = erp.cashLedger.filter(x => x.id !== id);
  logAudit(`Deleted cash entry ${id}`);
  closeModal();
  showToast('Cash entry deleted');
  renderApp(true);
}

function openCashTxModal() {
  openModalHTML(`
    <div style="display:flex;justify-content:space-between;"><strong class="font-display">Record Cash / Investor Transaction</strong><button class="btn-outline" onclick="closeModal()">✕</button></div>
    <div><label class="field-label">Transaction Type</label><select id="ctType" class="select">
      <option value="Contribution">Additional Investment / Cash Added</option>
      <option value="Withdrawal">Investor Withdrawal</option>
      <option value="Profit Distribution">Profit Distribution</option>
      <option value="Expense">Business Expense</option>
      <option value="Cash Transfer">Cash Transfer</option>
    </select></div>
    <div><label class="field-label">Investor</label><select id="ctInv" class="select">${erp.investors.map(i => `<option value="${i.id}">${i.name} (${i.sharePct}%)</option>`).join('')}</select></div>
    <div><label class="field-label">Amount (${erp.settings.currency})</label><input id="ctAmt" class="input tabular" type="number" placeholder="0.0" /></div>
    <div><label class="field-label">Held By / Recipient</label><input id="ctHolder" class="input" placeholder="Who holds / receives the money?" value="Main Owner (Bank)" /></div>
    <div><label class="field-label">Note</label><input id="ctNote" class="input" placeholder="Description / Reason" /></div>
    <button class="btn-primary w-full" onclick="submitCashTx()">Record Transaction</button>
  `);
}

function submitCashTx() {
  const type = document.getElementById('ctType').value;
  const invId = document.getElementById('ctInv').value;
  const amt = parseFloat(document.getElementById('ctAmt').value) || 0;
  const holder = document.getElementById('ctHolder').value.trim() || currentUser().name;
  const note = document.getElementById('ctNote').value.trim() || type;
  if (amt <= 0) return;
  const inv = erp.investors.find(i => i.id === invId);
  if (inv) {
    if (type === 'Contribution') inv.contributions += amt;
    else if (type === 'Withdrawal') inv.withdrawals += amt;
    else if (type === 'Profit Distribution') inv.profitDistributed += amt;
  }
  const signed = (type === 'Withdrawal' || type === 'Expense') ? -amt : amt;
  erp.cashLedger.unshift({ id: 'CSH-' + (erp.cashLedger.length + 10), date: nowStr(), type, amount: signed, person: currentUser().name, holder, branchId: 'BR-02', note });
  logAudit(`Cash Ledger ${type}: ${fmt(amt)} (${note})`);
  closeModal();
  showToast('Cash transaction recorded');
  renderApp(true);
}

// --- 3. User Management & Audit Log ---
window.renderUsersModule = function() {
  return `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">User Accounts &amp; Role Permissions</h2>
          <div class="text-muted">Main Administrator (Owner Account) is protected</div>
        </div>
        <button class="btn-primary" onclick="openAddUserModal()">+ Create User</button>
      </div>
      <div class="table-wrap">
        <table class="erp-table">
          <thead><tr><th>Name</th><th>Email / Phone</th><th>Role</th><th>Assigned Branch</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            ${erp.users.map(u => `
              <tr>
                <td class="cell-main"><strong>${u.name}</strong></td>
                <td data-label="Contact"><div class="cell-stack"><span>${window.safeDisplayEmail(u.email) || 'Owner Account'}</span><span class="text-muted nowrap">${u.phone}</span></div></td>
                <td data-label="Role"><span class="badge badge-gold">${window.ROLE_META[u.role]?.label || u.role}</span></td>
                <td data-label="Branch">${u.branchId === 'ALL' ? 'All Branches' : (erp.branches.find(b => b.id === u.branchId)?.name || u.branchId)}</td>
                <td data-label="Status"><span class="badge ${u.status==='Active'?'badge-green':'badge-red'}">${u.status}</span></td>
                <td class="cell-actions">
                  <div style="display:flex;gap:6px;flex-wrap:wrap;">
                    <button class="btn-outline" style="padding:5px 10px;font-size:11px;" onclick="openEditUserModal('${u.id}')">Edit</button>
                    ${u.email.toLowerCase() === window.MAIN_ADMIN_EMAIL.toLowerCase() ? '<span class="badge badge-gold">Protected Owner</span>' : `<button class="btn-outline" style="padding:5px 10px;font-size:11px;" onclick="toggleUserStatus('${u.id}')">${u.status==='Active'?'Disable':'Reactivate'}</button>`}
                  </div>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <div class="card-header"><h2 class="card-title">System Activity &amp; Audit Log</h2></div>
      <div class="table-wrap">
        <table class="erp-table">
          <thead><tr><th>Time</th><th>User</th><th>Role</th><th>Action</th></tr></thead>
          <tbody>
            ${erp.auditLogs.slice(0, 25).map(l => `<tr><td data-label="Time">${l.time}</td><td data-label="User"><strong>${l.user}</strong></td><td data-label="Role"><span class="badge">${l.role}</span></td><td data-label="Action">${l.action}</td></tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
};

function openAddUserModal() {
  openModalHTML(`
    <div style="display:flex;justify-content:space-between;"><strong class="font-display">Create Staff / Partner Account</strong><button class="btn-outline" onclick="closeModal()">✕</button></div>
    <div><label class="field-label">Full Name</label><input id="nuName" class="input" placeholder="Full Name" /></div>
    <div class="grid-2">
      <div><label class="field-label">Email</label><input id="nuEmail" class="input" placeholder="Email" /></div>
      <div><label class="field-label">Phone</label><input id="nuPhone" class="input" placeholder="Phone" /></div>
      <div><label class="field-label">Role</label><select id="nuRole" class="select">
        <option value="branch_manager">Branch Manager</option>
        <option value="cashier">Shop Employee / Cashier</option>
        <option value="inventory_manager">Inventory Manager</option>
        <option value="wholesale_customer">Wholesale Customer</option>
        <option value="supplier">Supplier</option>
        <option value="investor">Investor / Shareholder</option>
      </select></div>
      <div><label class="field-label">Assigned Branch</label><select id="nuBranch" class="select"><option value="ALL">All Branches</option>${erp.branches.map(b => `<option value="${b.id}">${b.name}</option>`).join('')}</select></div>
    </div>
    <div><label class="field-label">Initial Password</label>${pwFieldHTML('nuPass', 'Min 6 characters', 'autocomplete="new-password"')}</div>
    <button class="btn-primary w-full" onclick="createUser()">Create Account</button>
  `);
}

async function createUser() {
  const name = document.getElementById('nuName').value.trim();
  const email = document.getElementById('nuEmail').value.trim().toLowerCase();
  const pass = document.getElementById('nuPass').value || '';
  if (!name || !email || email === window.MAIN_ADMIN_EMAIL.toLowerCase()) { showToast('Invalid name or reserved email'); return; }
  if (pass && pass.length < 6) { showToast('Password must be at least 6 characters'); return; }
  const member = {
    id: 'USR-' + String(erp.users.length + 10), name, email,
    phone: document.getElementById('nuPhone').value.trim() || '-',
    role: document.getElementById('nuRole').value,
    branchId: document.getElementById('nuBranch').value,
    businessKey: window._activeAccountKey || 'main',
    status: 'Active', verified: true
  };
  erp.users.push(member);
  if (window.registerTeamMemberInCloud) {
    window.registerTeamMemberInCloud(member, pass).catch(() => {});
  }
  logAudit(`Created user account ${name} (${email})`);
  closeModal();
  showToast('User created & synced');
  renderApp(true);
}

function openEditUserModal(uid) {
  const u = erp.users.find(x => x.id === uid);
  if (!u) return;
  const isOwner = u.email.toLowerCase() === window.MAIN_ADMIN_EMAIL.toLowerCase();
  openModalHTML(`
    <div style="display:flex;justify-content:space-between;"><strong class="font-display">Edit User — ${u.id}</strong><button class="btn-outline" onclick="closeModal()">✕</button></div>
    <div><label class="field-label">Full Name</label><input id="euName" class="input" value="${u.name}" /></div>
    <div class="grid-2">
      <div><label class="field-label">Email</label><input id="euEmail" class="input" value="${u.email}" ${isOwner ? 'readonly' : ''} /></div>
      <div><label class="field-label">Phone</label><input id="euPhone" class="input" value="${u.phone}" /></div>
      <div><label class="field-label">Role</label><select id="euRole" class="select" ${isOwner ? 'disabled' : ''}>
        ${Object.keys(window.ROLE_META).map(r => `<option value="${r}" ${u.role===r?'selected':''}>${window.ROLE_META[r].label}</option>`).join('')}
      </select></div>
      <div><label class="field-label">Assigned Branch</label><select id="euBranch" class="select"><option value="ALL" ${u.branchId==='ALL'?'selected':''}>All Branches</option>${erp.branches.map(b => `<option value="${b.id}" ${u.branchId===b.id?'selected':''}>${b.name}</option>`).join('')}</select></div>
    </div>
    <div><label class="field-label">Password (leave blank to keep current)</label>${pwFieldHTML('euPass', '••••••••', 'autocomplete="new-password"')}</div>
    <div style="display:flex;gap:8px;">
      ${!isOwner ? `<button class="btn-outline text-red" onclick="deleteUser('${u.id}')">Delete</button>` : ''}
      <button class="btn-primary" style="flex:1;" onclick="saveUserEdit('${u.id}')">Save User</button>
    </div>
  `);
}

function saveUserEdit(uid) {
  const u = erp.users.find(x => x.id === uid);
  if (!u) return;
  const isOwner = u.email.toLowerCase() === window.MAIN_ADMIN_EMAIL.toLowerCase();
  u.name = document.getElementById('euName').value.trim() || u.name;
  u.phone = document.getElementById('euPhone').value.trim() || '-';
  if (!isOwner) {
    const newEmail = document.getElementById('euEmail').value.trim().toLowerCase();
    if (newEmail && newEmail !== window.MAIN_ADMIN_EMAIL.toLowerCase()) u.email = newEmail;
    u.role = document.getElementById('euRole').value;
  }
  u.branchId = document.getElementById('euBranch').value;
  delete u.passwordHash;
  const newPass = document.getElementById('euPass').value;
  if (newPass && newPass.length < 6) { showToast('Password must be at least 6 characters'); return; }
  if (window.registerTeamMemberInCloud && !isOwner) {
    window.registerTeamMemberInCloud({ ...u, businessKey: window._activeAccountKey || 'main' }, newPass).catch(() => {});
  }
  logAudit(`Updated user ${u.name}`);
  closeModal();
  showToast(`Updated ${u.name}`);
  renderApp(true);
}

function deleteUser(uid) {
  const u = erp.users.find(x => x.id === uid);
  if (!u || u.email.toLowerCase() === window.MAIN_ADMIN_EMAIL.toLowerCase()) return;
  erp.users = erp.users.filter(x => x.id !== uid);
  logAudit(`Deleted user ${u.name}`);
  closeModal();
  showToast(`Deleted ${u.name}`);
  renderApp(true);
}

function toggleUserStatus(uid) {
  const u = erp.users.find(x => x.id === uid);
  if (!u || u.email.toLowerCase() === window.MAIN_ADMIN_EMAIL.toLowerCase()) return;
  u.status = u.status === 'Active' ? 'Disabled' : 'Active';
  logAudit(`${u.status} account: ${u.name}`);
  showToast(`${u.name} is now ${u.status}`);
  renderApp(true);
}

// --- 2. Brand & Business Settings ---
window.renderSettingsModule = function() {
  const s = erp.settings;
  return `
    <div class="card" style="max-width:720px;">
      <div class="card-header"><h2 class="card-title">Business Branding &amp; System Settings</h2></div>
      <div style="display:flex;flex-direction:column;gap:12px;">
        <div style="display:flex;gap:14px;align-items:center;">
          <img id="setLogoPrev" src="${s.logo || window.FALLBACK_IMG}" class="thumb-lg" />
          <div style="flex:1;display:flex;flex-direction:column;gap:6px;">
            <label class="btn-outline" style="text-align:center;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;">${ico('camera', 14)} Upload New Business Logo<input type="file" accept="image/*" onchange="handleSettingsLogo(this)" style="display:none;" /></label>
            <input id="setLogoUrl" class="input" value="${s.logo}" placeholder="Logo path or URL" />
          </div>
        </div>
        <div class="grid-2">
          <div><label class="text-muted">Business Name</label><input id="setName" class="input" value="${s.businessName}" /></div>
          <div><label class="text-muted">Currency</label><input id="setCur" class="input" value="${s.currency}" /></div>
          <div><label class="text-muted">Contact Email</label><input id="setEmail" class="input" value="${window.safeDisplayEmail(s.adminEmail)}" /></div>
          <div><label class="text-muted">Phone</label><input id="setPhone" class="input" value="${s.phone}" /></div>
          <div><label class="text-muted">Website</label><input id="setWeb" class="input" value="${s.website}" /></div>
          <div><label class="text-muted">Address</label><input id="setAddr" class="input" value="${s.address}" /></div>
        </div>
        <div><label class="text-muted">Invoice Footer Note</label><input id="setFoot" class="input" value="${s.invoiceFooter}" /></div>
        <button class="btn-primary" onclick="saveSettings()">Save Brand Settings</button>
      </div>
    </div>

    ${(() => {
      const u = window.currentUser ? window.currentUser() : null;
      const ppConnected = Boolean(s.paypalConnected && s.paypalEmail);
      const ppStatus = ppConnected ? 'Connected' : (s.paypalStatus || 'Not Connected');
      const ppBadge = ppConnected ? 'badge-green' : (ppStatus === 'Verification Required' ? 'badge-gold' : '');
      const isGoogle = u && (u.authProvider === 'google' || String(u.email || '').toLowerCase().endsWith('@gmail.com'));
      return `
        <div class="card" style="max-width:720px;">
          <div class="card-header">
            <div>
              <h2 class="card-title">Marketplace Payment Settings</h2>
              <div class="text-muted">Connect PayPal to accept PayPal &amp; eligible Debit/Credit Card payments in your Public Shop</div>
            </div>
            <span class="badge ${ppBadge}">${ppStatus}</span>
          </div>
          <div style="display:flex;flex-direction:column;gap:10px;">
            ${isGoogle && !ppConnected && u.email ? `
              <div class="card" style="background:var(--bg-elevated);border-color:var(--gold);display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
                <div style="font-size:12px;flex:1;min-width:180px;">Would you like to connect the PayPal account associated with your Google sign-in email (<strong>${window.safeDisplayEmail(u.email) || u.email}</strong>)?</div>
                <button class="btn-outline" style="min-height:30px;padding:4px 10px;font-size:12px;" onclick="document.getElementById('setPaypalEmail').value='${u.email}'; showToast('Google email filled — click Connect PayPal to authorize');">Use Google Email</button>
              </div>
            ` : ''}
            <div class="grid-2">
              <div><label class="text-muted">PayPal Merchant Email</label><input id="setPaypalEmail" class="input" type="email" value="${s.paypalEmail || ''}" placeholder="merchant@paypal-email.com" /></div>
              <div>
                <label class="text-muted">PayPal Environment</label>
                <select id="setPaypalEnv" class="select">
                  <option value="sandbox" ${(s.paypalEnv||'sandbox')==='sandbox'?'selected':''}>Sandbox (Test Mode)</option>
                  <option value="live" ${s.paypalEnv==='live'?'selected':''}>Live Production</option>
                </select>
              </div>
            </div>
            <div><label class="text-muted">PayPal Client ID (Public SDK Key, optional for Sandbox testing)</label><input id="setPaypalClientId" class="input" value="${s.paypalClientId || ''}" placeholder="A..." /></div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button class="btn-primary" style="flex:1;" onclick="connectSellerPayPal()">${ppConnected ? 'Update / Re-verify PayPal' : 'Connect PayPal Account'}</button>
              ${ppConnected ? `<button class="btn-outline btn-danger-outline" onclick="disconnectSellerPayPal()">Disconnect</button>` : ''}
            </div>
            <div class="card" style="background:var(--bg-elevated);padding:10px 12px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
              <div>
                <div style="font-weight:600;font-size:12.5px;">Direct Bank Card Settlement (Future Provider)</div>
                <div class="text-muted" style="font-size:11px;">Modular payment slot ready — requires merchant verification &amp; bank settlement credentials.</div>
              </div>
              <span class="badge">Not Configured</span>
            </div>
          </div>
        </div>
      `;
    })()}

    <div class="card" style="max-width:720px;">
      <div class="card-header">
        <div>
          <h2 class="card-title">WhatsApp Contact Settings</h2>
          <div class="text-muted">Configure your public WhatsApp number for shop &amp; product enquiries</div>
        </div>
        <span class="badge ${s.publicWhatsApp && s.whatsappShopEnabled !== false ? 'badge-green' : ''}">${s.publicWhatsApp && s.whatsappShopEnabled !== false ? 'Enabled' : 'Not Configured'}</span>
      </div>
      <div style="display:flex;flex-direction:column;gap:10px;">
        <div class="grid-2">
          <div>
            <label class="text-muted">Country Code</label>
            <select id="setWaCode" class="select">
              ${['+971', '+966', '+965', '+974', '+973', '+968', '+91', '+92', '+44', '+1', '+63', '+20'].map(c => `<option value="${c}" ${(s.whatsappCountryCode || '+971') === c ? 'selected' : ''}>${c}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="text-muted">WhatsApp Number</label>
            <input id="setWaNum" class="input" type="tel" value="${s.whatsappLocalNumber || ''}" placeholder="501234567" />
          </div>
        </div>
        <label style="display:flex;align-items:center;gap:8px;font-size:12.5px;cursor:pointer;">
          <input id="setWaShopEnabled" type="checkbox" ${s.whatsappShopEnabled !== false ? 'checked' : ''} />
          <span>Show WhatsApp Contact on Public Shop Profile</span>
        </label>
        <label style="display:flex;align-items:center;gap:8px;font-size:12.5px;cursor:pointer;">
          <input id="setWaProdEnabled" type="checkbox" ${s.whatsappProductEnabled !== false ? 'checked' : ''} />
          <span>Enable Product-Specific WhatsApp Enquiries</span>
        </label>
        <button class="btn-primary" onclick="saveWhatsAppSettings()">Save WhatsApp Settings</button>
      </div>
    </div>

    ${(() => {
      const gsId = s.googleSheetId || '';
      const hasBridge = Boolean((s.sheetsWebhookUrl || '').trim());
      const gsStatus = (gsId || hasBridge) ? (s.googleSheetStatus || 'Connected') : 'Not Connected';
      const gsBadge = gsStatus === 'Up to Date' || gsStatus.startsWith('Connected') ? 'badge-green' : (gsStatus === 'Error' || gsStatus === 'Authorization Required' ? 'badge-red' : 'badge-gold');
      return `
        <div class="card" style="max-width:720px;">
          <div class="card-header">
            <div>
              <h2 class="card-title">Google Sheets &amp; Excel Integration</h2>
              <div class="text-muted">Bidirectional 7-tab workbook with embedded product &amp; receipt pictures</div>
            </div>
            <span class="badge ${gsBadge}">${gsStatus}</span>
          </div>
          <div style="display:flex;flex-direction:column;gap:8px;">
            <div class="card" style="background:var(--bg-elevated);font-size:12px;display:flex;flex-direction:column;gap:4px;">
              <div><strong>Sync Mode:</strong> ${hasBridge ? '<span class="text-green">Permanent Direct Bridge (No Popup • 24/7 Auto-Sync)</span>' : (s.googleSheetEmail ? `Google OAuth (${s.googleSheetEmail})` : (gsId ? 'Read-Only Link Sync (Add Direct Bridge for 2-Way Auto Push)' : 'Not connected yet'))}</div>
              <div><strong>Workbook:</strong> ${s.googleSheetName || 'None created yet'}</div>
              <div><strong>Last Sync:</strong> ${s.googleSheetLastSync ? s.googleSheetLastSync.slice(0, 16).replace('T', ' ') : 'Never'} ${s.googleSheetPending ? `• Pending: ${s.googleSheetPending}` : ''} ${s.googleSheetFailedCount ? `• Failed: ${s.googleSheetFailedCount}` : ''}</div>
              ${s.googleSheetError ? `<div class="text-red">${s.googleSheetError}</div>` : ''}
            </div>
            <button class="btn-primary w-full" onclick="openSheetsBridgeSetupModal()">${hasBridge ? 'Manage Permanent Direct Bridge (2-Way • No Warning)' : 'Connect Permanently (No Google Warning Popup)'}</button>
            <div class="grid-2">
              <button class="btn-outline" onclick="connectAndProvisionGoogleSheets()">${gsId ? 'OAuth Reconnect' : 'OAuth Connect'}</button>
              <button class="btn-outline" onclick="downloadExcelWorkbook()">Download .xlsx Workbook</button>
            </div>
            <label class="btn-outline w-full" style="text-align:center;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:6px;">
              Import Updated .xlsx (Sync Excel → App)
              <input type="file" accept=".xlsx" onchange="importExcelWorkbook(this)" style="display:none;" />
            </label>
            ${(gsId || hasBridge) ? `
              <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;">
                <button class="btn-outline" onclick="pushToGoogleSheets(true)">Push to Sheets</button>
                <button class="btn-outline" onclick="pullFromGoogleSheets()">Pull from Sheets</button>
                <a class="btn-outline" style="text-align:center;text-decoration:none;display:inline-flex;align-items:center;justify-content:center;" href="${s.googleSheetUrl || '#'}" target="_blank" rel="noopener">Open Sheet</a>
              </div>
              <button class="btn-outline w-full" style="border-color:var(--gold);color:var(--gold);" onclick="exactSyncFromGoogleSheet()">Exact Match from Google Sheet (Fix Duplicates)</button>
            ` : ''}
            <button class="btn-ghost w-full" style="color:var(--gold);font-size:12px;" onclick="linkExistingGoogleSheetPrompt()">Link Existing Workbook by URL / File ID →</button>
          </div>
        </div>
      `;
    })()}

    <div class="card" style="max-width:720px;">
      <div class="card-header">
        <div>
          <h2 class="card-title">Universal Backup, Import &amp; Export</h2>
          <div class="text-muted">Export complete business data (ZIP/JSON/CSV + images) or restore on another device</div>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
        <button class="btn-primary" onclick="exportBusinessPackage('full')">Export Complete Data</button>
        <button class="btn-outline" onclick="openImportFilePicker('full')">Import Business Data</button>
      </div>
      <button class="btn-ghost w-full" style="margin-top:6px;color:var(--gold);" onclick="navigate('backup')">Open Universal Import &amp; Export →</button>
    </div>
  `;
};

window.connectSellerPayPal = function() {
  const email = (document.getElementById('setPaypalEmail')?.value || '').trim();
  const env = document.getElementById('setPaypalEnv')?.value || 'sandbox';
  const clientId = (document.getElementById('setPaypalClientId')?.value || '').trim();
  if (!email || !email.includes('@')) {
    erp.settings.paypalStatus = 'Connection Error';
    showToast('Enter a valid PayPal merchant email');
    renderApp(false);
    return;
  }
  openModalHTML(`
    <div style="display:flex;justify-content:space-between;align-items:center;">
      <strong class="font-display">Authorize PayPal Account</strong>
      <button class="btn-outline" onclick="closeModal()">${ico('close', 14)}</button>
    </div>
    <div class="text-muted">Confirm you authorize <strong>24buy7.org</strong> to route marketplace orders (${env.toUpperCase()}) to:</div>
    <div class="card" style="background:var(--bg-elevated);font-size:13px;">
      <div><strong>PayPal Email:</strong> ${email}</div>
      <div><strong>Mode:</strong> ${env === 'live' ? 'Live Production' : 'Sandbox Test'}</div>
    </div>
    <div class="grid-2">
      <button class="btn-outline" onclick="closeModal()">Cancel</button>
      <button class="btn-primary" onclick="confirmSellerPayPal('${email.replace(/'/g, '')}', '${env}', '${clientId.replace(/'/g, '')}')">Confirm &amp; Connect</button>
    </div>
  `);
};

window.confirmSellerPayPal = function(email, env, clientId) {
  erp.settings.paypalEmail = email;
  erp.settings.paypalEnv = env;
  erp.settings.paypalClientId = clientId;
  erp.settings.paypalConnected = true;
  erp.settings.paypalStatus = 'Connected';
  erp.settings.paypalConnectedAt = new Date().toISOString();
  logAudit(`Connected PayPal account (${email}, ${env})`);
  closeModal();
  showToast('PayPal account connected!');
  renderApp(true);
};

window.disconnectSellerPayPal = function() {
  erp.settings.paypalConnected = false;
  erp.settings.paypalStatus = 'Not Connected';
  erp.settings.paypalEmail = '';
  erp.settings.paypalClientId = '';
  logAudit('Disconnected PayPal account');
  showToast('PayPal account disconnected');
  renderApp(true);
};

window.saveWhatsAppSettings = function() {
  const code = (document.getElementById('setWaCode')?.value || '+971').trim();
  const raw = (document.getElementById('setWaNum')?.value || '').replace(/[^0-9]/g, '');
  const shopEnabled = Boolean(document.getElementById('setWaShopEnabled')?.checked);
  const prodEnabled = Boolean(document.getElementById('setWaProdEnabled')?.checked);
  if (raw && (raw.length < 6 || raw.length > 14)) {
    showToast('Enter a valid WhatsApp phone number (6-14 digits)');
    return;
  }
  const full = raw ? `${code}${raw}` : '';
  erp.settings.whatsappCountryCode = code;
  erp.settings.whatsappLocalNumber = raw;
  erp.settings.publicWhatsApp = full;
  erp.settings.whatsappShopEnabled = shopEnabled;
  erp.settings.whatsappProductEnabled = prodEnabled;
  logAudit(`Updated WhatsApp settings (${full || 'cleared'})`);
  showToast('WhatsApp settings saved');
  renderApp(true);
};

async function handleSettingsLogo(input) {
  const f = input.files && input.files[0];
  if (!f) return;
  try {
    const out = window.compressImageFile
      ? await window.compressImageFile(f, { maxDim: 256, targetKB: 30 })
      : await new Promise((res, rej) => { const r = new FileReader(); r.onload = e => res(e.target.result); r.onerror = rej; r.readAsDataURL(f); });
    const urlEl = document.getElementById('setLogoUrl');
    const prevEl = document.getElementById('setLogoPrev');
    if (urlEl) urlEl.value = out;
    if (prevEl) prevEl.src = out;
    if (window.showToast) showToast('Logo optimized');
  } catch (e) {
    if (window.showToast) showToast('Could not process logo image');
  } finally {
    input.value = '';
  }
}

function saveSettings() {
  erp.settings.businessName = document.getElementById('setName').value.trim() || '24buy7.org';
  erp.settings.currency = document.getElementById('setCur').value.trim() || 'AED';
  erp.settings.adminEmail = document.getElementById('setEmail').value.trim();
  erp.settings.phone = document.getElementById('setPhone').value.trim();
  erp.settings.website = document.getElementById('setWeb').value.trim();
  erp.settings.address = document.getElementById('setAddr').value.trim();
  erp.settings.invoiceFooter = document.getElementById('setFoot').value.trim();
  erp.settings.logo = document.getElementById('setLogoUrl').value.trim() || window.FALLBACK_IMG;
  logAudit('Updated business brand settings');
  showToast('Settings saved');
  renderApp(true);
}

// --- Role-Specific Restricted Portals ---
window.renderCustomerPortal = function() {
  const u = currentUser();
  const cus = erp.customers.find(c => c.id === u.linkedEntityId || c.email.toLowerCase() === u.email.toLowerCase()) || erp.customers[0];
  const orders = erp.sales.filter(s => s.customerId === cus.id);
  const due = orders.reduce((sum, s) => sum + Math.max(0, s.totalAmount - s.amountPaid), 0);
  return `
    <div class="card">
      <div class="card-header">
        <div><h2 class="card-title">Welcome, ${cus.name}</h2><div class="text-muted">${cus.type} Account • ${cus.email}</div></div>
        <span class="badge ${due>0?'badge-red':'badge-green'}">Outstanding Balance: ${fmt(due)}</span>
      </div>
      <div class="table-wrap">
        <table class="erp-table">
          <thead><tr><th>Invoice #</th><th>Date</th><th>Items</th><th>Total</th><th>Paid</th><th>Status</th><th>Invoice</th></tr></thead>
          <tbody>
            ${orders.map(o => `<tr><td><span class="badge badge-gold">${o.id}</span></td><td>${o.date}</td><td>${o.items.map(i=>`${i.qty}× ${i.name}`).join(', ')}</td><td class="tabular">${fmt(o.totalAmount)}</td><td class="tabular">${fmt(o.amountPaid)}</td><td><span class="badge">${o.status}</span></td><td><button class="btn-outline" onclick="openPrintableInvoice('${o.id}')">View PDF</button></td></tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
};

window.renderSupplierPortal = function() {
  const u = currentUser();
  const sup = erp.suppliers.find(s => s.id === u.linkedEntityId || s.email.toLowerCase() === u.email.toLowerCase()) || erp.suppliers[0];
  const pos = erp.purchases.filter(p => p.supplierId === sup.id);
  const prods = erp.products.filter(p => p.supplierId === sup.id);
  const owed = pos.reduce((sum, p) => sum + Math.max(0, p.totalCost - p.amountPaid), 0);
  return `
    <div class="card">
      <div class="card-header">
        <div><h2 class="card-title">Supplier Portal — ${sup.name}</h2><div class="text-muted">${sup.contact} • ${sup.email}</div></div>
        <span class="badge badge-amber">Receivable from 24buy7.org: ${fmt(owed)}</span>
      </div>
      <h3 class="font-display" style="font-size:15px;">Your Supplied Products (${prods.length})</h3>
      <div class="kpi-grid-4" style="margin-bottom:16px;">
        ${prods.map(p => `<div class="card" style="background:var(--bg-elevated);"><strong>${p.name}</strong><div class="text-muted">${p.sku} • Unit Cost: ${fmt(p.purchasePrice)}</div></div>`).join('')}
      </div>
      <h3 class="font-display" style="font-size:15px;">Purchase Orders &amp; Payment History</h3>
      <div class="table-wrap">
        <table class="erp-table">
          <thead><tr><th>PO #</th><th>Date</th><th>Product</th><th>Qty</th><th>Total</th><th>Paid</th><th>Status</th></tr></thead>
          <tbody>
            ${pos.map(p => `<tr><td><span class="badge badge-gold">${p.id}</span></td><td>${p.date}</td><td>${p.productName}</td><td>${p.qty}</td><td class="tabular">${fmt(p.totalCost)}</td><td class="tabular">${fmt(p.amountPaid)}</td><td><span class="badge">${p.status}</span></td></tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
};

window.renderInvestorPortal = function() {
  const u = currentUser();
  const inv = erp.investors.find(i => i.id === u.linkedEntityId || i.email.toLowerCase() === u.email.toLowerCase()) || erp.investors[0];
  const bal = inv.initialCapital + inv.contributions - inv.withdrawals + inv.profitDistributed;
  return `
    <div class="card">
      <div class="card-header">
        <div><h2 class="card-title">Investor Portfolio — ${inv.name}</h2><div class="text-muted">Since ${inv.startDate} • Ownership Share: ${inv.sharePct}%</div></div>
        <span class="badge badge-gold">Current Balance: ${fmt(bal)}</span>
      </div>
      <div class="kpi-grid-4">
        <div class="card"><div class="kpi-label">Initial Capital</div><div class="kpi-value tabular">${fmt(inv.initialCapital)}</div></div>
        <div class="card"><div class="kpi-label">Added Contributions</div><div class="kpi-value tabular text-green">+ ${fmt(inv.contributions)}</div></div>
        <div class="card"><div class="kpi-label">Withdrawals</div><div class="kpi-value tabular text-red">- ${fmt(inv.withdrawals)}</div></div>
        <div class="card"><div class="kpi-label">Profit Distributed</div><div class="kpi-value tabular text-gold">+ ${fmt(inv.profitDistributed)}</div></div>
      </div>
    </div>
  `;
};
