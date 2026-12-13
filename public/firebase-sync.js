// Firebase Live Cloud Sync & Google Auth for 24BuySeven (Project ID: buy-seven | Number: 802573487258)

const FB_CONFIG_KEY = '24buyseven_fb_config';

const DEFAULT_FB_CONFIG = {
  apiKey: "",
  authDomain: "buy-seven.firebaseapp.com",
  projectId: "buy-seven",
  storageBucket: "buy-seven.firebasestorage.app",
  messagingSenderId: "802573487258",
  appId: ""
};

window._fbSyncState = {
  mode: 'local', // 'live' | 'syncing' | 'queued' | 'local'
  label: 'Local Live',
  lastSyncAt: null,
  lastUpdatedBy: null,
  hasCloud: false,
  error: ''
};

function setSyncStatus(label, mode = 'live') {
  window._fbSyncState.label = label;
  window._fbSyncState.mode = mode;
  const d = document.getElementById('syncTextDesktop');
  const m = document.getElementById('syncTextMobile');
  const badge = document.getElementById('syncBadge');
  if (d) d.textContent = label;
  if (m) m.textContent = label;
  if (badge) {
    badge.classList.remove('sync-warn', 'sync-local');
    if (mode === 'queued') badge.classList.add('sync-warn');
    else if (mode === 'local') badge.classList.add('sync-local');
  }
}

async function resolveFirebaseConfig() {
  try {
    const saved = localStorage.getItem(FB_CONFIG_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && parsed.apiKey && parsed.appId) return parsed;
    }
  } catch (e) {}

  // Auto-provided by Firebase Hosting on *.web.app / *.firebaseapp.com
  const isLocalHost = ['localhost', '127.0.0.1'].includes(location.hostname);
  if (!isLocalHost) {
    try {
      const res = await fetch('/__/firebase/init.json', { cache: 'no-store' });
      if (res.ok) {
        const hosted = await res.json();
        if (hosted && hosted.apiKey && hosted.appId) return hosted;
      }
    } catch (e) {}
  }

  if (DEFAULT_FB_CONFIG.apiKey && DEFAULT_FB_CONFIG.appId) return DEFAULT_FB_CONFIG;
  return null;
}

function extractSyncPayload(state, meta = {}) {
  return {
    products: state.products || [],
    sales: state.sales || [],
    expenses: state.expenses || [],
    purchases: state.purchases || [],
    branches: state.branches || [],
    stockTransfers: state.stockTransfers || [],
    stockHistory: state.stockHistory || [],
    customers: state.customers || [],
    suppliers: state.suppliers || [],
    investors: state.investors || [],
    cashLedger: state.cashLedger || [],
    users: state.users || [],
    settings: state.settings || {},
    auditLogs: (state.auditLogs || []).slice(0, 150),
    updatedAt: new Date().toISOString(),
    updatedBy: meta.updatedBy || 'system',
    updatedByRole: meta.updatedByRole || 'admin'
  };
}

let _pushTimer = null;
let _lastPushIso = '';
let _dbRef = null;
let _setDocFn = null;
let _getDocFn = null;
let _authInstance = null;

async function initFirebase() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  const config = await resolveFirebaseConfig();
  if (!config) {
    window._fbSyncState.hasCloud = false;
    setSyncStatus('Local Live', 'local');
    return;
  }

  try {
    const { initializeApp, getApps } = await import('https://www.gstatic.com/firebasejs/11.0.0/firebase-app.js');
    const { getFirestore, doc, setDoc, getDoc, onSnapshot, enableIndexedDbPersistence } = await import('https://www.gstatic.com/firebasejs/11.0.0/firebase-firestore.js');
    const { getAuth, GoogleAuthProvider, signInWithPopup } = await import('https://www.gstatic.com/firebasejs/11.0.0/firebase-auth.js');

    const app = getApps().length ? getApps()[0] : initializeApp(config);
    const db = getFirestore(app);
    await enableIndexedDbPersistence(db).catch(() => {});

    _authInstance = getAuth(app);
    _dbRef = doc(db, 'shops', 'main');
    _setDocFn = setDoc;
    _getDocFn = getDoc;
    window._fbSyncState.hasCloud = true;
    setSyncStatus('Live Cloud', 'live');

    // Real-time Google Sign-In via Firebase Auth
    window.firebaseGoogleSignIn = async () => {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const cred = await signInWithPopup(_authInstance, provider);
      return cred.user;
    };

    // Real-time listener: any live update from Main Account reflects immediately on all devices
    onSnapshot(_dbRef, (snap) => {
      if (!snap.exists()) return;
      const data = snap.data();
      if (data.updatedAt && data.updatedAt === _lastPushIso) return;
      window._fbSyncState.lastSyncAt = data.updatedAt || new Date().toISOString();
      window._fbSyncState.lastUpdatedBy = data.updatedBy || 'Main Account';
      setSyncStatus('Live Cloud', 'live');
      if (window.applyRemoteState) {
        window.applyRemoteState(data);
      }
    }, (err) => {
      window._fbSyncState.error = err && err.message ? err.message : 'Sync listener error';
      setSyncStatus('Offline Queued', 'queued');
    });

    window.pushToFirebase = (state, meta = {}) => {
      if (!_dbRef || !_setDocFn) return;
      clearTimeout(_pushTimer);
      setSyncStatus('Syncing...', 'live');
      _pushTimer = setTimeout(async () => {
        try {
          const payload = extractSyncPayload(state, meta);
          _lastPushIso = payload.updatedAt;
          await _setDocFn(_dbRef, payload, { merge: true });
          window._fbSyncState.lastSyncAt = payload.updatedAt;
          window._fbSyncState.lastUpdatedBy = payload.updatedBy;
          window._fbSyncState.error = '';
          setSyncStatus('Live Cloud', 'live');
        } catch (err) {
          window._fbSyncState.error = err && err.message ? err.message : 'Write failed';
          setSyncStatus('Offline Queued', 'queued');
        }
      }, 150);
    };

    window.pullFromFirebaseNow = async () => {
      if (!_dbRef || !_getDocFn) return false;
      const snap = await _getDocFn(_dbRef);
      if (snap.exists() && window.applyRemoteState) {
        const data = snap.data();
        window._fbSyncState.lastSyncAt = data.updatedAt || new Date().toISOString();
        window._fbSyncState.lastUpdatedBy = data.updatedBy || 'Main Account';
        window.applyRemoteState(data);
        setSyncStatus('Live Cloud', 'live');
        return true;
      }
      return false;
    };
  } catch (e) {
    window._fbSyncState.hasCloud = false;
    window._fbSyncState.error = e && e.message ? e.message : 'Init failed';
    setSyncStatus('Local Live', 'local');
  }
}

window.saveFirebaseManualConfig = function(apiKey, appId) {
  if (!apiKey || !appId) {
    localStorage.removeItem(FB_CONFIG_KEY);
  } else {
    localStorage.setItem(FB_CONFIG_KEY, JSON.stringify({
      ...DEFAULT_FB_CONFIG,
      apiKey: apiKey.trim(),
      appId: appId.trim()
    }));
  }
  location.reload();
};

initFirebase();
