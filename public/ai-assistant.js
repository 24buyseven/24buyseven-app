// 24BuySeven — Transparent Floating AI Business Assistant (Text, Voice, Attachments, Gemini & Real Execution)
// Opens as a semi-transparent overlay over the live app so users see changes happen in real time.
// Zero emojis: uses consistent 24BuySeven SVG icon system (window.ico).

(function() {
  const AI_KEY_STORAGE = '24buyseven_gemini_api_key';
  const MAX_ATTACH_BYTES = 10 * 1024 * 1024; // 10 MB

  window.aiState = {
    open: false,
    minimized: false,
    expanded: false,
    messages: [
      {
        role: 'assistant',
        text: 'Hello. I am the 24BuySeven Business Assistant. Speak, type, or attach a product photo, receipt, or CSV/PDF—and watch your workspace update live behind this panel.',
        time: new Date().toTimeString().slice(0, 5)
      }
    ],
    attachment: null, // { name, type, size, isImage, dataUrl, base64, textPreview }
    listening: false,
    processing: false,
    lastError: '',
    pendingFollowUp: null,
    pendingConfirm: null,
    showConfig: false
  };

  let _recognition = null;

  function safeIco(name, size = 14) {
    return typeof window.ico === 'function' ? window.ico(name, size) : '';
  }

  function getErp() {
    return typeof erp !== 'undefined' ? erp : window.erp;
  }

  function getUserRoleMeta() {
    const u = window.currentUser ? window.currentUser() : null;
    const role = (u && u.role) || 'customer';
    const meta = (window.ROLE_META && window.ROLE_META[role]) || {};
    return { u, role, meta };
  }

  function getGeminiKey() {
    try { return sessionStorage.getItem(AI_KEY_STORAGE) || ''; } catch (e) { return ''; }
  }

  window.saveGeminiApiKey = function() {
    const key = (document.getElementById('aiGeminiKeyInput')?.value || '').trim();
    try {
      if (key) sessionStorage.setItem(AI_KEY_STORAGE, key);
      else sessionStorage.removeItem(AI_KEY_STORAGE);
    } catch (e) {}
    window.aiState.showConfig = false;
    window.showToast(key ? 'Gemini API key saved for this session' : 'Gemini API key cleared');
    renderAIOverlay();
  };

  function addMessage(role, text, extra = null) {
    window.aiState.messages.push({
      role,
      text,
      extra,
      time: new Date().toTimeString().slice(0, 5)
    });
    if (window.aiState.messages.length > 40) window.aiState.messages.shift();
  }

  function findProductByText(text) {
    const st = getErp();
    const q = String(text || '').toLowerCase();
    return (st.products || []).find(p =>
      q.includes(String(p.name || '').toLowerCase()) ||
      q.includes(String(p.sku || '').toLowerCase()) ||
      (p.barcode && q.includes(String(p.barcode).toLowerCase()))
    ) || null;
  }

  // --- Overlay Controls ---
  window.toggleAIOverlay = function(forceOpen = null) {
    const s = window.aiState;
    s.open = forceOpen !== null ? Boolean(forceOpen) : !s.open;
    if (s.open) s.minimized = false;
    renderAIOverlay();
    if (s.open && !s.minimized) {
      setTimeout(() => {
        const inp = document.getElementById('aiCommandInput');
        if (inp) inp.focus({ preventScroll: true });
      }, 40);
    }
  };

  window.minimizeAIOverlay = function() {
    window.aiState.minimized = true;
    renderAIOverlay();
  };

  window.restoreAIOverlay = function() {
    window.aiState.open = true;
    window.aiState.minimized = false;
    renderAIOverlay();
  };

  window.toggleExpandAIOverlay = function() {
    window.aiState.expanded = !window.aiState.expanded;
    renderAIOverlay();
  };

  // --- Picture & File Attachments ---
  window.handleAIAttachment = async function(input) {
    const file = input && input.files && input.files[0];
    if (!file) return;
    const allowedExt = /\.(png|jpe?g|webp|gif|pdf|csv|xlsx?|json|txt)$/i;
    if (!allowedExt.test(file.name) && !file.type.startsWith('image/')) {
      window.showToast('Unsupported file type. Use image, PDF, CSV, Excel, JSON, or TXT.');
      input.value = '';
      return;
    }
    if (file.size > MAX_ATTACH_BYTES) {
      window.showToast('File too large (max 10 MB).');
      input.value = '';
      return;
    }

    try {
      const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(file.name);
      let dataUrl = '';
      let base64 = '';
      let textPreview = '';

      if (isImage) {
        dataUrl = window.compressImageFile
          ? await window.compressImageFile(file, { maxDim: 720, targetKB: 110 })
          : await new Promise((res, rej) => { const r = new FileReader(); r.onload = e => res(e.target.result); r.onerror = rej; r.readAsDataURL(file); });
        base64 = dataUrl.split(',')[1] || '';
      } else {
        dataUrl = await new Promise((res, rej) => { const r = new FileReader(); r.onload = e => res(e.target.result); r.onerror = rej; r.readAsDataURL(file); });
        base64 = dataUrl.split(',')[1] || '';
        if (/\.(csv|json|txt)$/i.test(file.name)) {
          textPreview = (await file.text()).slice(0, 1800);
        }
      }

      window.aiState.attachment = {
        name: file.name,
        type: file.type || 'application/octet-stream',
        size: file.size,
        isImage,
        dataUrl,
        base64,
        textPreview
      };
      window.showToast(`Attached ${file.name}`);
      renderAIOverlay();
    } catch (err) {
      window.showToast('Could not read attachment.');
    } finally {
      input.value = '';
    }
  };

  window.clearAIAttachment = function() {
    window.aiState.attachment = null;
    renderAIOverlay();
  };

  // --- Built-in Natural Language + Attachment Intent Parser ---
  function parseNaturalIntent(inputText, att = null) {
    const txt = String(inputText || '').trim();
    const low = txt.toLowerCase();
    const st = getErp();
    const cur = (st && st.settings && st.settings.currency) || 'AED';

    if (/^(cancel|stop|nevermind|never mind|exit|quit)$/i.test(low)) {
      window.aiState.pendingFollowUp = null;
      window.aiState.pendingConfirm = null;
      return { type: 'reply', text: 'Operation cancelled. How else can I help?' };
    }

    const startsNewCmd = /^(add|create|new|change|update|set|show|give|which|how|record|open)\b/i.test(low);
    if (window.aiState.pendingFollowUp && startsNewCmd) {
      window.aiState.pendingFollowUp = null;
    }

    // Handle active follow-up slot filling
    if (window.aiState.pendingFollowUp) {
      const f = window.aiState.pendingFollowUp;
      if (f.action === 'add_product') {
        if (att && att.isImage && !f.params.image) f.params.image = att.dataUrl;
        if (!f.params.name && !/\d/.test(txt)) {
          f.params.name = txt;
        } else {
          const nums = txt.match(/\d+(?:\.\d+)?/g) || [];
          if (!f.params.name) {
            const nameMatch = txt.match(/(?:called|named)\s+([a-z0-9\s\-]+?)(?:\.|,|with|purchase|cost|sell|price|$)/i)
              || txt.match(/product\s+([a-z0-9\s\-]+?)(?:\.|,|with|purchase|cost|sell|price|$)/i);
            if (nameMatch) f.params.name = nameMatch[1].trim();
          }
          const costM = txt.match(/(?:purchase|cost|buy)\s*(?:price)?\s*(?:is|of|:)?\s*(?:[a-z]{3}\s*)?(\d+(?:\.\d+)?)/i);
          const sellM = txt.match(/(?:sell|selling|sale|retail)\s*(?:price)?\s*(?:is|of|:)?\s*(?:[a-z]{3}\s*)?(\d+(?:\.\d+)?)/i);
          const qtyM = txt.match(/(\d+)\s*(?:pieces|pcs|units|qty|stock|items)/i);
          if (costM) f.params.purchasePrice = Number(costM[1]);
          if (sellM) f.params.sellingPrice = Number(sellM[1]);
          if (qtyM) f.params.qty = Number(qtyM[1]);
          if (!costM && !sellM && nums.length >= 2) {
            f.params.purchasePrice = Number(nums[0]);
            f.params.sellingPrice = Number(nums[1]);
            if (nums[2]) f.params.qty = Number(nums[2]);
          }
        }
        return finalizeAddProductIntent(f.params, cur);
      }
      if (f.action === 'add_expense') {
        if (att && att.isImage && !f.params.photoUrl) f.params.photoUrl = att.dataUrl;
        const amtM = txt.match(/(\d+(?:\.\d+)?)/);
        if (!f.params.amount && amtM) f.params.amount = Number(amtM[1]);
        if (!f.params.description && txt.replace(/\d+(?:\.\d+)?/g, '').trim()) {
          f.params.description = txt.trim();
        }
        return finalizeAddExpenseIntent(f.params, cur);
      }
      if (f.action === 'record_sale') {
        const amtM = txt.match(/(\d+(?:\.\d+)?)/);
        if (!f.params.totalAmount && amtM) f.params.totalAmount = Number(amtM[1]);
        return finalizeSaleIntent(f.params, cur);
      }
    }

    // 1. Add Product (supports attached product image!)
    if (/(add|create|new)\s+(a\s+|this\s+)?(new\s+)?product/i.test(low) || (att && att.isImage && /purchase|selling|price|watch|item/i.test(low) && !/receipt|invoice|sale|purchase\s+order/i.test(low))) {
      const nameM = txt.match(/(?:called|named)\s+([a-z0-9\s\-]+?)(?:\.|,|with|purchase|cost|sell|price|and\s+i|$)/i)
        || txt.match(/product\s+([a-z0-9\s\-]+?)(?:\.|,|with|purchase|cost|sell|price|and\s+i|$)/i);
      const costM = txt.match(/(?:purchase|cost|buy)\s*(?:price)?\s*(?:is|of|:)?\s*(?:[a-z]{3}\s*)?(\d+(?:\.\d+)?)/i);
      const sellM = txt.match(/(?:sell|selling|sale|retail)\s*(?:price)?\s*(?:is|of|:)?\s*(?:[a-z]{3}\s*)?(\d+(?:\.\d+)?)/i);
      const qtyM = txt.match(/(?:quantity|qty|stock)\s*(?:is|of|:)?\s*(\d+)/i)
        || txt.match(/(\d+)\s*(?:pieces|pcs|units|qty|in\s+stock|stock|items)/i);
      const params = {
        name: nameM ? nameM[1].trim() : (att && att.isImage ? fileBaseName(att.name) : ''),
        purchasePrice: costM ? Number(costM[1]) : null,
        sellingPrice: sellM ? Number(sellM[1]) : null,
        qty: qtyM ? Number(qtyM[1] || qtyM[2]) : 0,
        image: (att && att.isImage) ? att.dataUrl : ''
      };
      return finalizeAddProductIntent(params, cur);
    }

    // 2. Record Sale from Receipt / Voice / Text
    if (/record\s+(this\s+)?sale/i.test(low)) {
      const amtM = txt.match(/(?:[a-z]{3}\s*)?(\d+(?:\.\d+)?)/i);
      const prod = findProductByText(txt);
      const params = {
        product: prod,
        totalAmount: amtM ? Number(amtM[1]) : (prod ? prod.sellingPrice : null),
        attachmentName: att ? att.name : ''
      };
      return finalizeSaleIntent(params, cur);
    }

    // 3. Record Purchase from Supplier Invoice
    if (/record\s+(this\s+)?purchase/i.test(low)) {
      if (att && !getGeminiKey()) {
        return {
          type: 'reply',
          text: `Attached "${att.name}". Automated OCR extraction requires a connected Gemini API key (or please specify the product, quantity, and total cost so I can confirm and record the purchase).`
        };
      }
    }

    // 4. Add Expense (supports attached receipt photo!)
    if (/(add|record|log)\s+.*expense/i.test(low) || /spent\s+(?:[a-z]{3}\s*)?\d+/i.test(low)) {
      const amtM = txt.match(/(?:[a-z]{3}\s*)?(\d+(?:\.\d+)?)/i);
      const catM = txt.match(/for\s+([a-z0-9\s]+?)(?:\s+today|\s+yesterday|$|\.)/i);
      const params = {
        amount: amtM ? Number(amtM[1]) : null,
        category: catM ? catM[1].trim() : 'Operations',
        description: catM ? catM[1].trim() : 'Shop expense',
        date: (window.todayDate ? window.todayDate() : new Date().toLocaleDateString('en-CA')),
        photoUrl: (att && att.isImage) ? att.dataUrl : ''
      };
      return finalizeAddExpenseIntent(params, cur);
    }

    // 5. Update Selling Price
    if (/(change|update|set)\s+.*price/i.test(low)) {
      const prod = findProductByText(txt);
      const priceM = txt.match(/to\s+(?:[a-z]{3}\s*)?(\d+(?:\.\d+)?)/i) || txt.match(/(\d+(?:\.\d+)?)\s*$/);
      if (!prod) return { type: 'reply', text: 'Which product price would you like to update? Please mention the product name or SKU.' };
      if (!priceM) return { type: 'reply', text: `What new selling price would you like to set for ${prod.name}?` };
      const newPrice = Number(priceM[1]);
      return {
        type: 'confirm',
        action: 'update_price',
        title: `Update Price — ${prod.name}`,
        summaryLines: [
          `Product: ${prod.name} (${prod.sku})`,
          `Current Selling Price: ${cur} ${prod.sellingPrice}`,
          `New Selling Price: ${cur} ${newPrice}`
        ],
        params: { sku: prod.sku, newPrice }
      };
    }

    // 6. Add / Update Stock
    if (/(add|increase|restock)\s+\d+\s*(?:pieces|pcs|units|qty|stock)?/i.test(low) && /stock|pieces|pcs|units/i.test(low)) {
      const qtyM = txt.match(/(\d+)\s*(?:pieces|pcs|units|qty)?/i);
      const prod = findProductByText(txt) || (st.products && st.products.length === 1 ? st.products[0] : null);
      if (!prod) return { type: 'reply', text: 'Which product should I add stock to? Please include the product name or SKU.' };
      const addQty = qtyM ? Number(qtyM[1]) : 0;
      if (addQty <= 0) return { type: 'reply', text: `How many units of ${prod.name} would you like to add?` };
      const br = (st.branches && st.branches[0]) || { id: 'BR-01', name: 'Main Store' };
      return {
        type: 'confirm',
        action: 'update_stock',
        title: `Add Stock — ${prod.name}`,
        summaryLines: [
          `Product: ${prod.name} (${prod.sku})`,
          `Branch: ${br.name}`,
          `Quantity to Add: +${addQty} units`
        ],
        params: { sku: prod.sku, branchId: br.id, addQty }
      };
    }

    if (/invoice/i.test(low)) return { type: 'query', action: 'latest_invoice' };
    if (/profit|margin|income/i.test(low)) return { type: 'query', action: 'profit_report' };
    if (/low\s*stock|out\s*of\s*stock|reorder/i.test(low)) return { type: 'query', action: 'low_stock' };
    if (/selling\s+the\s+most|top\s+product|best\s+sell/i.test(low)) return { type: 'query', action: 'top_products' };
    if (/expense|spend|spent/i.test(low)) return { type: 'query', action: 'expense_summary' };
    if (/outstanding|unpaid|due/i.test(low)) return { type: 'query', action: 'outstanding_payments' };
    if (/branch/i.test(low)) return { type: 'query', action: 'branch_summary' };
    if (/summary|today|sales|report/i.test(low)) return { type: 'query', action: 'business_summary' };

    if (att) {
      return {
        type: 'reply',
        text: `Received attachment "${att.name}". Tell me what you want to do with it—for example: "Add this product, purchase price AED 45, selling price AED 95, quantity 20" or "Add AED 150 expense for this receipt".`
      };
    }

    return {
      type: 'reply',
      text: 'I can help you add products (with photos), update prices or stock, record expenses or sales, open invoices, or check profits and low stock.'
    };
  }

  function fileBaseName(fname) {
    return String(fname || '').replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
  }

  function finalizeAddProductIntent(params, cur) {
    if (!params.name) {
      window.aiState.pendingFollowUp = { action: 'add_product', params };
      return { type: 'reply', text: 'What is the product name?' };
    }
    if (params.purchasePrice === null || params.sellingPrice === null) {
      window.aiState.pendingFollowUp = { action: 'add_product', params };
      return { type: 'reply', text: `Got "${params.name}". What is the purchase price and selling price?` };
    }
    window.aiState.pendingFollowUp = null;
    const lines = [
      `Product Name: ${params.name}`,
      `Purchase Price: ${cur} ${params.purchasePrice}`,
      `Selling Price: ${cur} ${params.sellingPrice}`,
      `Initial Stock: ${params.qty || 0} units`
    ];
    if (params.image) lines.push('Product Picture: Attached image will be saved');
    return {
      type: 'confirm',
      action: 'add_product',
      title: `Confirm New Product — ${params.name}`,
      summaryLines: lines,
      params
    };
  }

  function finalizeAddExpenseIntent(params, cur) {
    if (!params.amount || params.amount <= 0) {
      window.aiState.pendingFollowUp = { action: 'add_expense', params };
      return { type: 'reply', text: 'What is the expense amount?' };
    }
    window.aiState.pendingFollowUp = null;
    const lines = [
      `Amount: ${cur} ${params.amount}`,
      `Category: ${params.category}`,
      `Description: ${params.description}`,
      `Date: ${params.date}`
    ];
    if (params.photoUrl) lines.push('Receipt Photo: Attached image will be saved');
    return {
      type: 'confirm',
      action: 'add_expense',
      title: 'Confirm Shop Expense',
      summaryLines: lines,
      params
    };
  }

  function finalizeSaleIntent(params, cur) {
    if (!params.totalAmount || params.totalAmount <= 0) {
      window.aiState.pendingFollowUp = { action: 'record_sale', params };
      return { type: 'reply', text: 'Could not verify the total sale amount from the attachment. What is the total sale amount?' };
    }
    window.aiState.pendingFollowUp = null;
    return {
      type: 'confirm',
      action: 'record_sale',
      title: 'Confirm Sale Record',
      summaryLines: [
        `Item: ${params.product ? params.product.name : 'Counter Sale'}`,
        `Total Amount: ${cur} ${params.totalAmount}`,
        params.attachmentName ? `Source Attachment: ${params.attachmentName}` : 'Channel: Offline'
      ],
      params
    };
  }

  // --- Multimodal Gemini API Intent Parsing ---
  async function parseWithGemini(userText, apiKey, att = null) {
    const st = getErp();
    const prods = (st.products || []).slice(0, 20).map(p => `${p.sku}:${p.name}(sell:${p.sellingPrice})`).join(', ');
    const sys = `You are the 24BuySeven Business Assistant. Convert the user's request (and any attached image/document) into strict JSON ONLY (no markdown):
{"type":"confirm|query|reply","action":"add_product|update_price|update_stock|add_expense|record_sale|latest_invoice|profit_report|low_stock|top_products|expense_summary|outstanding_payments|branch_summary|business_summary|none","params":{},"text":"..."}
Known products: ${prods || 'none'}. Never invent unreadable OCR values.`;

    const parts = [{ text: `${sys}\n\nUser request: ${userText}${att && att.textPreview ? `\nAttachment (${att.name}):\n${att.textPreview}` : ''}` }];
    if (att && att.base64 && (att.isImage || att.type === 'application/pdf')) {
      parts.push({ inline_data: { mime_type: att.isImage ? 'image/jpeg' : 'application/pdf', data: att.base64 } });
    }

    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ role: 'user', parts }] })
    });
    if (!res.ok) throw new Error('Gemini API error ' + res.status);
    const data = await res.json();
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const cleaned = raw.replace(/```json|```/g, '').trim();
    return JSON.parse(cleaned);
  }

  // --- Execute Authorized Read Queries ---
  function executeQuery(action) {
    const st = getErp();
    const { role, meta } = getUserRoleMeta();
    const cur = (st.settings && st.settings.currency) || 'AED';

    if (['customer', 'wholesale_customer', 'supplier'].includes(role)) {
      return 'Permission denied: Private business analytics and accounting are restricted to authorized store staff.';
    }

    if (action === 'profit_report') {
      if (!meta.canSeeProfit) return 'Permission denied: Profit reports are restricted to Administrators and Branch Managers.';
      const month = new Date().toISOString().slice(0, 7);
      const mSales = (st.sales || []).filter(s => String(s.date || '').startsWith(month));
      const rev = mSales.reduce((s, x) => s + Number(x.totalAmount || 0), 0);
      const cogs = mSales.reduce((s, x) => s + (x.items || []).reduce((a, i) => a + Number(i.unitCost || 0) * Number(i.qty || 0), 0), 0);
      const exp = (st.expenses || []).filter(e => String(e.date || '').startsWith(month)).reduce((s, e) => s + Number(e.amount || 0), 0);
      const gross = rev - cogs;
      const net = gross - exp;
      return `Month (${month}) Financial Summary:\n• Sales Revenue: ${cur} ${rev.toLocaleString()}\n• Gross Profit: ${cur} ${gross.toLocaleString()}\n• Expenses: ${cur} ${exp.toLocaleString()}\n• Net Profit: ${cur} ${net.toLocaleString()}`;
    }

    if (action === 'low_stock') {
      const low = (st.products || []).filter(p => {
        const q = Object.values(p.branchStock || {}).reduce((a, b) => a + Number(b || 0), 0);
        return q <= Number(p.minStock || 5);
      });
      if (!low.length) return 'All products currently have healthy stock levels.';
      return `Low Stock Products (${low.length}):\n` + low.slice(0, 8).map(p => {
        const q = Object.values(p.branchStock || {}).reduce((a, b) => a + Number(b || 0), 0);
        return `• ${p.name} (${p.sku}): ${q} left`;
      }).join('\n');
    }

    if (action === 'top_products') {
      const sorted = [...(st.products || [])].sort((a, b) => Number(b.totalSold || 0) - Number(a.totalSold || 0)).slice(0, 5);
      if (!sorted.length) return 'No products found in inventory yet.';
      return 'Top Selling Products:\n' + sorted.map(p => `• ${p.name} (${p.sku}): ${p.totalSold || 0} sold`).join('\n');
    }

    if (action === 'expense_summary') {
      const month = new Date().toISOString().slice(0, 7);
      const list = (st.expenses || []).filter(e => String(e.date || '').startsWith(month));
      const tot = list.reduce((s, e) => s + Number(e.amount || 0), 0);
      return `Expenses for ${month}: ${cur} ${tot.toLocaleString()} across ${list.length} record(s).`;
    }

    if (action === 'outstanding_payments') {
      const dueList = (st.sales || []).filter(s => Number(s.totalAmount || 0) > Number(s.amountPaid || 0));
      const totalDue = dueList.reduce((s, x) => s + Math.max(0, Number(x.totalAmount || 0) - Number(x.amountPaid || 0)), 0);
      return `Outstanding Customer Payments: ${cur} ${totalDue.toLocaleString()} across ${dueList.length} unpaid/partial invoice(s).`;
    }

    if (action === 'branch_summary') {
      const brs = st.branches || [];
      return `Branches (${brs.length}):\n` + brs.map(b => `• ${b.name} (${b.location || 'Primary'}) — Cash: ${cur} ${Number(b.cashBalance || 0).toLocaleString()}`).join('\n');
    }

    if (action === 'latest_invoice') {
      const latest = (st.sales || [])[0];
      if (!latest) return 'No sales invoices recorded yet.';
      if (window.openSaleInvoice) setTimeout(() => window.openSaleInvoice(latest.id), 50);
      return `Opened latest invoice ${latest.id} (${cur} ${Number(latest.totalAmount || 0).toLocaleString()}, ${latest.customerName || 'Customer'}).`;
    }

    const today = (window.todayDate ? window.todayDate() : new Date().toLocaleDateString('en-CA'));
    const todaySales = (st.sales || []).filter(s => s.date === today);
    const todayRev = todaySales.reduce((s, x) => s + Number(x.totalAmount || 0), 0);
    return `Today (${today}) Summary:\n• Sales: ${todaySales.length} order(s) totaling ${cur} ${todayRev.toLocaleString()}\n• Active Products: ${(st.products || []).length}\n• Branches: ${(st.branches || []).length}`;
  }

  // --- Execute Confirmed Write Operation & Live-Refresh Underlying Page ---
  window.confirmAIAction = function() {
    const c = window.aiState.pendingConfirm;
    if (!c) return;
    const st = getErp();
    const { u, role, meta } = getUserRoleMeta();
    const cur = (st.settings && st.settings.currency) || 'AED';

    if (['customer', 'wholesale_customer', 'supplier'].includes(role)) {
      window.aiState.pendingConfirm = null;
      addMessage('assistant', 'Permission denied: Your account role cannot modify store inventory or financial records.');
      renderAIOverlay();
      return;
    }

    try {
      if (c.action === 'add_product') {
        const dup = (st.products || []).find(p => p.name.trim().toLowerCase() === c.params.name.trim().toLowerCase());
        if (dup) {
          window.aiState.pendingConfirm = null;
          addMessage('assistant', `A product named "${dup.name}" (${dup.sku}) already exists. Update its stock or price instead to prevent duplicates.`);
          renderAIOverlay();
          return;
        }
        const brId = (st.branches && st.branches[0] && st.branches[0].id) || 'BR-01';
        let sku = String((st.products || []).length + 1).padStart(3, '0');
        while ((st.products || []).some(p => p.sku === sku)) sku = String(Number(sku) + 1).padStart(3, '0');
        const qty = Number(c.params.qty || 0);
        const now = window.nowStr ? window.nowStr() : new Date().toISOString().slice(0, 16).replace('T', ' ');
        const prod = {
          sku,
          barcode: 'BC-' + sku,
          name: c.params.name,
          brand: (st.settings && st.settings.businessName) || '247 Studio',
          category: 'General',
          description: '',
          purchasePrice: Number(c.params.purchasePrice || 0),
          sellingPrice: Number(c.params.sellingPrice || 0),
          wholesalePrice: Number(c.params.sellingPrice || 0),
          minStock: 5,
          status: 'Active',
          publishedToShop: true,
          image: c.params.image || window.FALLBACK_IMG,
          branchStock: { [brId]: qty },
          totalPurchased: qty,
          totalSold: 0,
          createdAt: now,
          updatedAt: now
        };
        st.products.unshift(prod);
        st.stockHistory.unshift({
          id: 'STK-' + Date.now().toString().slice(-4),
          date: now,
          sku,
          branchId: brId,
          beforeQty: 0,
          changeQty: qty,
          afterQty: qty,
          reason: 'AI Assistant: Initial Stock',
          user: (u && u.name) || 'AI Assistant'
        });
        if (window.logAudit) window.logAudit(`AI Assistant added product ${sku}: ${prod.name}`);
        window.saveERP();
        addMessage('assistant', `Completed: Added "${prod.name}" (SKU: ${sku}) — Cost ${cur} ${prod.purchasePrice}, Sell ${cur} ${prod.sellingPrice}, Stock ${qty} units.`);
      } else if (c.action === 'update_price') {
        if (!meta.canSeeProfit && role === 'cashier') throw new Error('Cashiers are not authorized to change product prices.');
        const prod = (st.products || []).find(p => p.sku === c.params.sku);
        if (!prod) throw new Error('Product not found.');
        const oldP = prod.sellingPrice;
        prod.sellingPrice = Number(c.params.newPrice);
        prod.updatedAt = window.nowStr ? window.nowStr() : new Date().toISOString();
        if (window.logAudit) window.logAudit(`AI Assistant updated ${prod.sku} selling price: ${oldP} → ${prod.sellingPrice}`);
        window.saveERP();
        addMessage('assistant', `Completed: Updated "${prod.name}" selling price from ${cur} ${oldP} to ${cur} ${prod.sellingPrice}.`);
      } else if (c.action === 'update_stock') {
        const prod = (st.products || []).find(p => p.sku === c.params.sku);
        if (!prod) throw new Error('Product not found.');
        const brId = c.params.branchId || 'BR-01';
        const before = Number((prod.branchStock && prod.branchStock[brId]) || 0);
        const after = before + Number(c.params.addQty || 0);
        if (!prod.branchStock) prod.branchStock = {};
        prod.branchStock[brId] = after;
        prod.totalPurchased = Number(prod.totalPurchased || 0) + Number(c.params.addQty || 0);
        prod.updatedAt = window.nowStr ? window.nowStr() : new Date().toISOString();
        st.stockHistory.unshift({
          id: 'STK-' + Date.now().toString().slice(-4),
          date: window.nowStr ? window.nowStr() : new Date().toISOString().slice(0, 16).replace('T', ' '),
          sku: prod.sku,
          branchId: brId,
          beforeQty: before,
          changeQty: Number(c.params.addQty),
          afterQty: after,
          reason: 'AI Assistant: Stock Addition',
          user: (u && u.name) || 'AI Assistant'
        });
        if (window.logAudit) window.logAudit(`AI Assistant added +${c.params.addQty} stock to ${prod.sku} (${before} → ${after})`);
        window.saveERP();
        addMessage('assistant', `Completed: Updated "${prod.name}" stock from ${before} to ${after} units.`);
      } else if (c.action === 'add_expense') {
        const brId = (st.branches && st.branches[0] && st.branches[0].id) || 'BR-01';
        const expId = 'EXP-' + Date.now().toString(36).toUpperCase();
        st.expenses.unshift({
          id: expId,
          date: c.params.date || (window.todayDate ? window.todayDate() : new Date().toLocaleDateString('en-CA')),
          branchId: brId,
          category: c.params.category || 'Operations',
          description: c.params.description || 'Shop Expense',
          amount: Number(c.params.amount || 0),
          method: 'Cash',
          photoUrl: c.params.photoUrl || '',
          recordedBy: (u && u.name) || 'AI Assistant'
        });
        if (window.logAudit) window.logAudit(`AI Assistant recorded expense ${expId}: ${cur} ${c.params.amount}`);
        window.saveERP();
        addMessage('assistant', `Completed: Recorded expense ${expId} (${cur} ${c.params.amount} — ${c.params.description}).`);
      } else if (c.action === 'record_sale') {
        const brId = (st.branches && st.branches[0] && st.branches[0].id) || 'BR-01';
        const invId = 'INV-' + Date.now().toString().slice(-6);
        const amt = Number(c.params.totalAmount || 0);
        const p = c.params.product;
        const items = p ? [{ sku: p.sku, name: p.name, qty: 1, unitPrice: amt, unitCost: Number(p.purchasePrice || 0) }] : [{ sku: 'MISC', name: 'Counter Sale', qty: 1, unitPrice: amt, unitCost: 0 }];
        if (p && p.branchStock) {
          p.branchStock[brId] = Math.max(0, Number(p.branchStock[brId] || 0) - 1);
          p.totalSold = Number(p.totalSold || 0) + 1;
        }
        st.sales.unshift({
          id: invId,
          date: (window.todayDate ? window.todayDate() : new Date().toLocaleDateString('en-CA')),
          time: new Date().toTimeString().slice(0, 5),
          branchId: brId,
          channel: 'Offline',
          customerId: 'CUS-01',
          customerName: 'Walk-in Customer',
          salesperson: (u && u.name) || 'AI Assistant',
          method: 'Cash',
          totalAmount: amt,
          amountPaid: amt,
          discount: 0,
          tax: 0,
          status: 'Paid',
          items
        });
        if (window.logAudit) window.logAudit(`AI Assistant recorded sale ${invId}: ${cur} ${amt}`);
        window.saveERP();
        addMessage('assistant', `Completed: Recorded sale ${invId} (${cur} ${amt}).`);
      }
      // Live refresh the underlying page behind the transparent overlay!
      if (window.renderApp) window.renderApp(false);
      window.showToast('AI action completed');
    } catch (err) {
      addMessage('assistant', `Action failed: ${err.message || 'Unknown error'}`);
    }
    window.aiState.pendingConfirm = null;
    renderAIOverlay();
  };

  window.cancelAIAction = function() {
    window.aiState.pendingConfirm = null;
    window.aiState.pendingFollowUp = null;
    addMessage('assistant', 'Operation cancelled. No changes were made.');
    renderAIOverlay();
  };

  window.submitAICommand = async function(overrideText = null) {
    const inp = document.getElementById('aiCommandInput');
    const text = String(overrideText !== null ? overrideText : (inp ? inp.value : '')).trim();
    const att = window.aiState.attachment;
    if (!text && !att) return;
    if (inp) inp.value = '';

    const displayMsg = att ? `${text || 'Analyze attachment'} [Attached: ${att.name}]` : text;
    addMessage('user', displayMsg);
    window.aiState.attachment = null;
    window.aiState.lastError = '';
    window.aiState.processing = true;
    renderAIOverlay();

    try {
      let parsed = null;
      const key = getGeminiKey();
      if (key) {
        try {
          const g = await parseWithGemini(text || `Analyze ${att ? att.name : ''}`, key, att);
          if (g && g.type) {
            if (att && att.isImage && g.params && !g.params.image) g.params.image = att.dataUrl;
            parsed = g;
          }
        } catch (e) {
          parsed = parseNaturalIntent(text, att);
        }
      }
      if (!parsed) parsed = parseNaturalIntent(text, att);

      if (parsed.type === 'confirm') {
        window.aiState.pendingConfirm = {
          action: parsed.action,
          title: parsed.title || 'Confirm AI Action',
          summaryLines: parsed.summaryLines || [JSON.stringify(parsed.params)],
          params: parsed.params
        };
        addMessage('assistant', 'Please review and confirm the action below before I save it:');
      } else if (parsed.type === 'query') {
        const answer = executeQuery(parsed.action);
        addMessage('assistant', answer);
      } else {
        addMessage('assistant', parsed.text || 'How can I help with your 24BuySeven business?');
      }
    } catch (err) {
      window.aiState.lastError = err.message || 'Please try again.';
      addMessage('assistant', 'Error processing command: ' + window.aiState.lastError);
    } finally {
      window.aiState.processing = false;
      renderAIOverlay();
    }
  };

  // --- Voice Input (Web Speech API) ---
  window.toggleAIVoice = function() {
    if (window.aiState.listening) {
      if (_recognition) { try { _recognition.stop(); } catch (e) {} }
      window.aiState.listening = false;
      renderAIOverlay();
      return;
    }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      window.showToast('Voice recognition not supported in this browser — please type your command.');
      return;
    }
    try {
      _recognition = new SR();
      _recognition.lang = 'en-US';
      _recognition.interimResults = true;
      _recognition.maxAlternatives = 1;
      window.aiState.listening = true;
      renderAIOverlay();

      _recognition.onresult = (event) => {
        let transcript = '';
        for (let i = 0; i < event.results.length; i++) {
          transcript += event.results[i][0].transcript;
        }
        const inp = document.getElementById('aiCommandInput');
        if (inp) inp.value = transcript;
      };
      _recognition.onerror = () => {
        window.aiState.listening = false;
        window.showToast('Microphone unavailable or permission denied. Use text input.');
        renderAIOverlay();
      };
      _recognition.onend = () => {
        window.aiState.listening = false;
        renderAIOverlay();
      };
      _recognition.start();
    } catch (e) {
      window.aiState.listening = false;
      window.showToast('Could not start microphone.');
      renderAIOverlay();
    }
  };

  // --- Render Floating Transparent Overlay ---
  window.renderAIOverlay = function() {
    const root = document.getElementById('aiOverlayRoot');
    if (!root) return;
    const s = window.aiState;
    if (!s.open) {
      root.innerHTML = '';
      return;
    }

    if (s.minimized) {
      root.innerHTML = `
        <button class="ai-overlay-minimized" onclick="restoreAIOverlay()" aria-label="Restore AI Assistant">
          <span style="color:var(--gold);display:inline-flex;">${safeIco('sparkles', 16)}</span>
          <span style="font-weight:700;font-size:12.5px;color:var(--text-primary);">AI Assistant</span>
        </button>
      `;
      return;
    }

    const hasKey = Boolean(getGeminiKey());
    root.innerHTML = `
      <div class="ai-overlay-backdrop" onclick="if(event.target===this) minimizeAIOverlay()">
        <div class="ai-overlay-panel ${s.expanded ? 'expanded' : ''}" role="dialog" aria-label="AI Business Assistant">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <div style="display:flex;align-items:center;gap:8px;min-width:0;">
              <span style="color:var(--gold);display:inline-flex;">${safeIco('sparkles', 17)}</span>
              <div style="min-width:0;">
                <div class="font-display" style="font-weight:700;font-size:14px;">AI Business Assistant</div>
                <div class="text-muted" style="font-size:11px;">Live overlay • changes reflect behind</div>
              </div>
            </div>
            <div style="display:flex;gap:4px;align-items:center;flex-shrink:0;">
              <button class="btn-outline" style="min-height:28px;padding:3px 8px;font-size:11px;" onclick="aiState.showConfig=!aiState.showConfig; renderAIOverlay()">${hasKey ? 'Gemini' : 'Setup'}</button>
              <button class="btn-outline" style="min-height:28px;padding:3px 8px;font-size:11px;" onclick="toggleExpandAIOverlay()" title="Resize">${s.expanded ? 'Compact' : 'Expand'}</button>
              <button class="btn-outline" style="min-height:28px;padding:3px 8px;font-size:11px;" onclick="minimizeAIOverlay()" title="Minimize">Min</button>
              <button class="btn-outline" style="min-height:28px;padding:3px 8px;" onclick="toggleAIOverlay(false)" aria-label="Close AI Assistant">${safeIco('close', 13)}</button>
            </div>
          </div>

          ${s.showConfig ? `
            <div class="card" style="background:var(--bg-elevated);border-color:var(--gold);display:flex;flex-direction:column;gap:6px;padding:10px;">
              <div style="font-weight:700;font-size:12px;">Gemini Engine Configuration</div>
              <div class="text-muted" style="font-size:11px;">Google Sign-In to 24BuySeven does not automatically authorize Gemini. Enter your Gemini API key for this session or use the built-in engine.</div>
              <div style="display:flex;gap:6px;">
                <input id="aiGeminiKeyInput" class="input" type="password" value="${getGeminiKey()}" placeholder="AIza..." />
                <button class="btn-primary" onclick="saveGeminiApiKey()">Save</button>
              </div>
            </div>
          ` : ''}

          <div class="rep-chip-row">
            <button class="chip" onclick="submitAICommand('Show me how much profit I made this month')">Monthly Profit</button>
            <button class="chip" onclick="submitAICommand('Which products have low stock?')">Low Stock</button>
            <button class="chip" onclick="submitAICommand('Give me a summary of today\\'s business activity')">Today Summary</button>
            <button class="chip" onclick="submitAICommand('Create an invoice for my latest sale')">Latest Invoice</button>
          </div>

          <div class="ai-overlay-messages" id="aiMessagesScroll">
            ${s.messages.map(m => `
              <div class="card" style="padding:9px 11px;background:${m.role==='user'?'rgba(230,161,34,0.14)':'var(--bg-card)'};border-color:${m.role==='user'?'var(--gold)':'var(--border)'};align-self:${m.role==='user'?'flex-end':'flex-start'};max-width:92%;">
                <div style="font-size:10.5px;color:var(--text-muted);margin-bottom:2px;">${m.role === 'user' ? 'You' : '24BuySeven AI'} • ${m.time}</div>
                <div style="font-size:12.5px;line-height:1.45;white-space:pre-line;">${m.text}</div>
              </div>
            `).join('')}
            ${s.processing ? `<div class="text-muted" style="font-size:12px;">Processing command...</div>` : ''}
          </div>

          ${s.pendingConfirm ? `
            <div class="card" style="border-color:var(--gold);background:var(--bg-elevated);display:flex;flex-direction:column;gap:8px;padding:10px;">
              <strong class="font-display" style="color:var(--gold);font-size:13px;">${s.pendingConfirm.title}</strong>
              <div style="font-size:12px;line-height:1.45;">
                ${s.pendingConfirm.summaryLines.map(l => `<div>${l}</div>`).join('')}
              </div>
              <div class="grid-2">
                <button class="btn-outline" onclick="cancelAIAction()">Cancel</button>
                <button class="btn-primary" onclick="confirmAIAction()">Confirm &amp; Execute</button>
              </div>
            </div>
          ` : ''}

          ${s.pendingFollowUp && !s.pendingConfirm ? `
            <div style="display:flex;justify-content:flex-end;">
              <button class="btn-outline" style="min-height:28px;padding:3px 10px;font-size:11px;" onclick="cancelAIAction()">Cancel Current Request</button>
            </div>
          ` : ''}

          ${s.attachment ? `
            <div class="ai-attach-chip">
              ${s.attachment.isImage ? `<img src="${s.attachment.dataUrl}" class="thumb-sm" style="width:28px;height:28px;border-radius:6px;" />` : safeIco('box', 14)}
              <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1;">${s.attachment.name}</span>
              <button class="btn-ghost" style="padding:0 4px;min-height:20px;" onclick="clearAIAttachment()" aria-label="Remove attachment">${safeIco('close', 12)}</button>
            </div>
          ` : ''}

          ${s.listening ? `
            <div class="card" style="border-color:var(--green);background:var(--bg-elevated);display:flex;justify-content:space-between;align-items:center;padding:7px 10px;">
              <span class="text-green" style="font-size:12px;font-weight:600;">Listening... Speak your command</span>
              <button class="btn-outline" style="min-height:26px;padding:2px 10px;font-size:11px;" onclick="toggleAIVoice()">Stop</button>
            </div>
          ` : ''}

          <div style="display:flex;gap:6px;align-items:center;">
            <label class="btn-outline" style="min-width:40px;height:40px;padding:0;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;" title="Attach Image or File" aria-label="Attach Picture or File">
              ${safeIco('gallery', 16)}
              <input id="aiFileInput" type="file" accept="image/*,.pdf,.csv,.xlsx,.xls,.json,.txt" style="display:none;" onchange="handleAIAttachment(this)" />
            </label>
            <button class="btn-outline" style="min-width:40px;height:40px;padding:0;display:inline-flex;align-items:center;justify-content:center;${s.listening?'border-color:var(--green);color:var(--green);':''}" onclick="toggleAIVoice()" title="Voice Input" aria-label="Voice Input">${safeIco('mic', 16)}</button>
            <input id="aiCommandInput" class="input" style="flex:1;min-width:0;" placeholder="Ask, attach, or speak..." onkeydown="if(event.key==='Enter') submitAICommand()" />
            <button class="btn-primary" onclick="submitAICommand()">Send</button>
          </div>
        </div>
      </div>
    `;
    const scrollEl = document.getElementById('aiMessagesScroll');
    if (scrollEl) scrollEl.scrollTop = scrollEl.scrollHeight;
  };

  window.renderAIAssistantModule = function() {
    setTimeout(() => window.toggleAIOverlay(true), 0);
    return '';
  };
})();
