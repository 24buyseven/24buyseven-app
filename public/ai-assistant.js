// 24BuySeven — AI Business Assistant (Text + Voice + Gemini + Real Backend Execution)
// Respects RBAC permissions, requires confirmation for write/sensitive actions, zero emojis.

(function() {
  const AI_KEY_STORAGE = '24buyseven_gemini_api_key';

  window.aiState = {
    messages: [
      {
        role: 'assistant',
        text: 'Hello. I am the 24BuySeven Business Assistant. Speak or type a command—such as adding a product, updating prices or stock, recording an expense, opening an invoice, or checking profits and low stock.',
        time: new Date().toTimeString().slice(0, 5)
      }
    ],
    listening: false,
    processing: false,
    pendingFollowUp: null, // { action, params, missing }
    pendingConfirm: null,  // { action, title, summaryLines, params }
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
    renderAIView();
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

  // --- Built-in Natural Language Intent Parser (Always available + Gemini fallback) ---
  function parseNaturalIntent(inputText) {
    const txt = String(inputText || '').trim();
    const low = txt.toLowerCase();
    const st = getErp();
    const cur = (st && st.settings && st.settings.currency) || 'AED';

    // Allow cancelling any pending flow
    if (/^(cancel|stop|nevermind|never mind|exit|quit)$/i.test(low)) {
      window.aiState.pendingFollowUp = null;
      window.aiState.pendingConfirm = null;
      return { type: 'reply', text: 'Operation cancelled. How else can I help?' };
    }

    // Escape follow-up if user starts a clearly new command
    const startsNewCmd = /^(add|create|new|change|update|set|show|give|which|how|record|open)\b/i.test(low);
    if (window.aiState.pendingFollowUp && startsNewCmd) {
      window.aiState.pendingFollowUp = null;
    }

    // Handle active follow-up slot filling
    if (window.aiState.pendingFollowUp) {
      const f = window.aiState.pendingFollowUp;
      if (f.action === 'add_product') {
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
        const amtM = txt.match(/(\d+(?:\.\d+)?)/);
        if (!f.params.amount && amtM) f.params.amount = Number(amtM[1]);
        if (!f.params.description && txt.replace(/\d+(?:\.\d+)?/g, '').trim()) {
          f.params.description = txt.trim();
        }
        return finalizeAddExpenseIntent(f.params, cur);
      }
    }

    // 1. Add Product
    if (/(add|create|new)\s+(a\s+)?(new\s+)?product/i.test(low)) {
      const nameM = txt.match(/(?:called|named)\s+([a-z0-9\s\-]+?)(?:\.|,|with|purchase|cost|sell|price|and\s+i|$)/i)
        || txt.match(/product\s+([a-z0-9\s\-]+?)(?:\.|,|with|purchase|cost|sell|price|and\s+i|$)/i);
      const costM = txt.match(/(?:purchase|cost|buy)\s*(?:price)?\s*(?:is|of|:)?\s*(?:[a-z]{3}\s*)?(\d+(?:\.\d+)?)/i);
      const sellM = txt.match(/(?:sell|selling|sale|retail)\s*(?:price)?\s*(?:is|of|:)?\s*(?:[a-z]{3}\s*)?(\d+(?:\.\d+)?)/i);
      const qtyM = txt.match(/(\d+)\s*(?:pieces|pcs|units|qty|in\s+stock|stock|items)/i);
      const params = {
        name: nameM ? nameM[1].trim() : '',
        purchasePrice: costM ? Number(costM[1]) : null,
        sellingPrice: sellM ? Number(sellM[1]) : null,
        qty: qtyM ? Number(qtyM[1]) : 0
      };
      return finalizeAddProductIntent(params, cur);
    }

    // 2. Add Expense
    if (/(add|record|log)\s+.*expense/i.test(low) || /spent\s+(?:[a-z]{3}\s*)?\d+/i.test(low)) {
      const amtM = txt.match(/(?:[a-z]{3}\s*)?(\d+(?:\.\d+)?)/i);
      const catM = txt.match(/for\s+([a-z0-9\s]+?)(?:\s+today|\s+yesterday|$|\.)/i);
      const params = {
        amount: amtM ? Number(amtM[1]) : null,
        category: catM ? catM[1].trim() : 'Operations',
        description: catM ? catM[1].trim() : 'Shop expense',
        date: new Date().toISOString().slice(0, 10)
      };
      return finalizeAddExpenseIntent(params, cur);
    }

    // 3. Update Selling Price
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

    // 4. Add / Update Stock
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

    // 5. Latest Invoice
    if (/invoice/i.test(low)) {
      return { type: 'query', action: 'latest_invoice' };
    }

    // 6. Business Insights & Reports
    if (/profit|margin|income/i.test(low)) return { type: 'query', action: 'profit_report' };
    if (/low\s*stock|out\s*of\s*stock|reorder/i.test(low)) return { type: 'query', action: 'low_stock' };
    if (/selling\s+the\s+most|top\s+product|best\s+sell/i.test(low)) return { type: 'query', action: 'top_products' };
    if (/expense|spend|spent/i.test(low)) return { type: 'query', action: 'expense_summary' };
    if (/outstanding|unpaid|due/i.test(low)) return { type: 'query', action: 'outstanding_payments' };
    if (/branch/i.test(low)) return { type: 'query', action: 'branch_summary' };
    if (/summary|today|sales|report/i.test(low)) return { type: 'query', action: 'business_summary' };

    return {
      type: 'reply',
      text: 'I can help you add products, update prices or stock, record expenses, open invoices, or check profits, low stock, and sales summaries. Try: "Add a new product called Casio Watch, purchase price AED 45, selling price AED 95, 20 pieces in stock".'
    };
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
    return {
      type: 'confirm',
      action: 'add_product',
      title: `Confirm New Product — ${params.name}`,
      summaryLines: [
        `Product Name: ${params.name}`,
        `Purchase Price: ${cur} ${params.purchasePrice}`,
        `Selling Price: ${cur} ${params.sellingPrice}`,
        `Initial Stock: ${params.qty || 0} units`
      ],
      params
    };
  }

  function finalizeAddExpenseIntent(params, cur) {
    if (!params.amount || params.amount <= 0) {
      window.aiState.pendingFollowUp = { action: 'add_expense', params };
      return { type: 'reply', text: 'What is the expense amount?' };
    }
    window.aiState.pendingFollowUp = null;
    return {
      type: 'confirm',
      action: 'add_expense',
      title: `Confirm Shop Expense`,
      summaryLines: [
        `Amount: ${cur} ${params.amount}`,
        `Category: ${params.category}`,
        `Description: ${params.description}`,
        `Date: ${params.date}`
      ],
      params
    };
  }

  // --- Optional Gemini API Intent Parsing ---
  async function parseWithGemini(userText, apiKey) {
    const st = getErp();
    const prods = (st.products || []).slice(0, 20).map(p => `${p.sku}:${p.name}(sell:${p.sellingPrice})`).join(', ');
    const sys = `You are the 24BuySeven Business Assistant. Convert the user's request into strict JSON ONLY (no markdown):
{"type":"confirm|query|reply","action":"add_product|update_price|update_stock|add_expense|latest_invoice|profit_report|low_stock|top_products|expense_summary|outstanding_payments|branch_summary|business_summary|none","params":{},"text":"..."}
Known products: ${prods || 'none'}.`;

    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: `${sys}\n\nUser request: ${userText}` }] }]
      })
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

    // Default business_summary
    const today = new Date().toISOString().slice(0, 10);
    const todaySales = (st.sales || []).filter(s => s.date === today);
    const todayRev = todaySales.reduce((s, x) => s + Number(x.totalAmount || 0), 0);
    const totProd = (st.products || []).length;
    return `Today (${today}) Summary:\n• Sales: ${todaySales.length} order(s) totaling ${cur} ${todayRev.toLocaleString()}\n• Active Products: ${totProd}\n• Branches: ${(st.branches || []).length}`;
  }

  // --- Execute Confirmed Write Operation Against Real ERP Backend ---
  window.confirmAIAction = function() {
    const c = window.aiState.pendingConfirm;
    if (!c) return;
    const st = getErp();
    const { u, role, meta } = getUserRoleMeta();
    const cur = (st.settings && st.settings.currency) || 'AED';

    if (['customer', 'wholesale_customer', 'supplier'].includes(role)) {
      window.aiState.pendingConfirm = null;
      addMessage('assistant', 'Permission denied: Your account role cannot modify store inventory or financial records.');
      renderAIView();
      return;
    }

    try {
      if (c.action === 'add_product') {
        const dup = (st.products || []).find(p => p.name.trim().toLowerCase() === c.params.name.trim().toLowerCase());
        if (dup) {
          window.aiState.pendingConfirm = null;
          addMessage('assistant', `A product named "${dup.name}" (${dup.sku}) already exists. To avoid duplicates, please update its stock or price instead.`);
          renderAIView();
          return;
        }
        const brId = (st.branches && st.branches[0] && st.branches[0].id) || 'BR-01';
        const nextNum = String((st.products || []).length + 1).padStart(3, '0');
        let sku = nextNum;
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
          image: window.FALLBACK_IMG,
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
        if (!meta.canSeeProfit && role === 'cashier') {
          throw new Error('Cashiers are not authorized to change product prices.');
        }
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
          date: c.params.date || new Date().toISOString().slice(0, 10),
          branchId: brId,
          category: c.params.category || 'Operations',
          description: c.params.description || 'Shop Expense',
          amount: Number(c.params.amount || 0),
          method: 'Cash',
          recordedBy: (u && u.name) || 'AI Assistant'
        });
        if (window.logAudit) window.logAudit(`AI Assistant recorded expense ${expId}: ${cur} ${c.params.amount}`);
        window.saveERP();
        addMessage('assistant', `Completed: Recorded expense ${expId} (${cur} ${c.params.amount} — ${c.params.description}).`);
      }
      window.showToast('AI action completed');
    } catch (err) {
      addMessage('assistant', `Action failed: ${err.message || 'Unknown error'}`);
    }
    window.aiState.pendingConfirm = null;
    renderAIView();
  };

  window.cancelAIAction = function() {
    window.aiState.pendingConfirm = null;
    window.aiState.pendingFollowUp = null;
    addMessage('assistant', 'Operation cancelled. No changes were made.');
    renderAIView();
  };

  window.submitAICommand = async function(overrideText = null) {
    const inp = document.getElementById('aiCommandInput');
    const text = String(overrideText !== null ? overrideText : (inp ? inp.value : '')).trim();
    if (!text) return;
    if (inp) inp.value = '';

    addMessage('user', text);
    window.aiState.processing = true;
    renderAIView();

    try {
      let parsed = null;
      const key = getGeminiKey();
      if (key) {
        try {
          const g = await parseWithGemini(text, key);
          if (g && g.type) parsed = g;
        } catch (e) {
          // Graceful fallback to deterministic parser
          parsed = parseNaturalIntent(text);
        }
      }
      if (!parsed) parsed = parseNaturalIntent(text);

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
      addMessage('assistant', 'Error processing command: ' + (err.message || 'Please try again.'));
    } finally {
      window.aiState.processing = false;
      renderAIView();
    }
  };

  // --- Voice Input (Web Speech API) ---
  window.toggleAIVoice = function() {
    if (window.aiState.listening) {
      if (_recognition) { try { _recognition.stop(); } catch (e) {} }
      window.aiState.listening = false;
      renderAIView();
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
      renderAIView();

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
        renderAIView();
      };
      _recognition.onend = () => {
        window.aiState.listening = false;
        renderAIView();
      };
      _recognition.start();
    } catch (e) {
      window.aiState.listening = false;
      window.showToast('Could not start microphone.');
      renderAIView();
    }
  };

  function renderAIView() {
    const st = getErp();
    if (st && st.activeNav === 'ai' && window.renderApp) {
      window.renderApp(false);
    }
  }

  window.renderAIAssistantModule = function() {
    const s = window.aiState;
    const hasKey = Boolean(getGeminiKey());

    return `
      <div class="card" style="display:flex;flex-direction:column;gap:10px;">
        <div class="card-header">
          <div style="display:flex;align-items:center;gap:8px;">
            <span style="color:var(--gold);display:inline-flex;">${safeIco('sparkles', 18)}</span>
            <div>
              <h2 class="card-title">AI Business Assistant</h2>
              <div class="text-muted">Voice &amp; text commands connected to your live business</div>
            </div>
          </div>
          <button class="btn-outline" style="min-height:30px;padding:4px 10px;font-size:11.5px;" onclick="aiState.showConfig=!aiState.showConfig; renderApp(false)">${hasKey ? 'Gemini Connected' : 'Gemini Setup'}</button>
        </div>

        ${s.showConfig ? `
          <div class="card" style="background:var(--bg-elevated);border-color:var(--gold);display:flex;flex-direction:column;gap:8px;">
            <div style="font-weight:700;font-size:12.5px;">Gemini Engine Configuration</div>
            <div class="text-muted" style="font-size:11.5px;">Google Sign-In to 24BuySeven does not automatically authorize Gemini. Enter your own Gemini API key for this session (never stored in source code), or use the built-in command engine without a key.</div>
            <div style="display:flex;gap:6px;">
              <input id="aiGeminiKeyInput" class="input" type="password" value="${getGeminiKey()}" placeholder="AIza..." />
              <button class="btn-primary" onclick="saveGeminiApiKey()">Save</button>
            </div>
          </div>
        ` : ''}

        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button class="chip" onclick="submitAICommand('Show me how much profit I made this month')">Monthly Profit</button>
          <button class="chip" onclick="submitAICommand('Which products have low stock?')">Low Stock</button>
          <button class="chip" onclick="submitAICommand('Give me a summary of today\\'s business activity')">Today Summary</button>
          <button class="chip" onclick="submitAICommand('Create an invoice for my latest sale')">Latest Invoice</button>
        </div>

        <div style="display:flex;flex-direction:column;gap:8px;max-height:340px;overflow-y:auto;padding:4px 2px;">
          ${s.messages.map(m => `
            <div class="card" style="padding:10px 12px;background:${m.role==='user'?'var(--bg-elevated)':'var(--bg-card)'};border-color:${m.role==='user'?'var(--gold)':'var(--border)'};align-self:${m.role==='user'?'flex-end':'flex-start'};max-width:92%;">
              <div style="font-size:10.5px;color:var(--text-muted);margin-bottom:3px;">${m.role === 'user' ? 'You' : '24BuySeven AI'} • ${m.time}</div>
              <div style="font-size:12.5px;line-height:1.5;white-space:pre-line;">${m.text}</div>
            </div>
          `).join('')}
          ${s.processing ? `<div class="text-muted" style="font-size:12px;">Processing command...</div>` : ''}
        </div>

        ${s.pendingConfirm ? `
          <div class="card" style="border-color:var(--gold);background:var(--bg-elevated);display:flex;flex-direction:column;gap:8px;">
            <strong class="font-display" style="color:var(--gold);">${s.pendingConfirm.title}</strong>
            <div style="font-size:12.5px;line-height:1.5;">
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

        ${s.listening ? `
          <div class="card" style="border-color:var(--green);background:var(--bg-elevated);display:flex;justify-content:space-between;align-items:center;padding:8px 12px;">
            <span class="text-green" style="font-size:12px;font-weight:600;">Listening... Speak your command</span>
            <button class="btn-outline" style="min-height:28px;padding:3px 10px;font-size:11px;" onclick="toggleAIVoice()">Stop</button>
          </div>
        ` : ''}

        <div style="display:flex;gap:6px;align-items:center;">
          <button class="btn-outline" style="min-width:44px;padding:0;display:inline-flex;align-items:center;justify-content:center;${s.listening?'border-color:var(--green);color:var(--green);':''}" onclick="toggleAIVoice()" title="Voice Input" aria-label="Voice Input">${safeIco('mic', 16)}</button>
          <input id="aiCommandInput" class="input" style="flex:1;" placeholder="Type or speak a command..." onkeydown="if(event.key==='Enter') submitAICommand()" />
          <button class="btn-primary" onclick="submitAICommand()">Send</button>
        </div>
      </div>
    `;
  };
})();
