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
      if (parsed && parsed.apiKey && (parsed.appId || parsed.projectId)) return parsed;
    }
  } catch (e) {}

  // Auto-provided by Firebase Hosting on *.web.app / *.firebaseapp.com
  const isLocalHost = ['localhost', '127.0.0.1'].includes(location.hostname);
  if (!isLocalHost) {
    try {
      const res = await fetch('/__/firebase/init.json', { cache: 'no-store' });
      if (res.ok) {
        const hosted = await res.json();
        if (hosted && hosted.apiKey && (hosted.appId || hosted.projectId)) return hosted;
      }
    } catch (e) {}
  }

  if (DEFAULT_FB_CONFIG.apiKey && DEFAULT_FB_CONFIG.projectId) return DEFAULT_FB_CONFIG;
  return null;
}

function extractSyncPayload(state, meta = {}) {
  const trList = state.transfers || state.stockTransfers || [];
  return {
    products: state.products || [],
    sales: state.sales || [],
    expenses: state.expenses || [],
    purchases: state.purchases || [],
    branches: state.branches || [],
    transfers: trList,
    stockTransfers: trList,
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
let _db = null;
let _dbRef = null;
let _currentAccountKey = 'main';
let _unsubSnapshot = null;
let _docFn = null;
let _setDocFn = null;
let _getDocFn = null;
let _onSnapshotFn = null;
let _authInstance = null;

function maskSyncUser(val) {
  if (!val) return 'Account';
  if (window.isMainOwnerEmail && window.isMainOwnerEmail(val)) return 'Main Account';
  return val;
}

let _resolveFirebaseReady;
window.firebaseReady = new Promise((resolve) => { _resolveFirebaseReady = resolve; });

async function initFirebase() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(reg => reg.update()).catch(() => {});
  }

  const config = await resolveFirebaseConfig();
  if (!config) {
    window._fbSyncState.hasCloud = false;
    setSyncStatus('Local Live', 'local');
    if (_resolveFirebaseReady) _resolveFirebaseReady(false);
    return;
  }

  try {
    const { initializeApp, getApps } = await import('https://www.gstatic.com/firebasejs/11.0.0/firebase-app.js');
    const { getFirestore, doc, setDoc, getDoc, getDocs, collection, onSnapshot, enableIndexedDbPersistence } = await import('https://www.gstatic.com/firebasejs/11.0.0/firebase-firestore.js');
    const { getAuth, GoogleAuthProvider, EmailAuthProvider, reauthenticateWithCredential, signInWithPopup, signInWithEmailAndPassword, createUserWithEmailAndPassword, sendPasswordResetEmail, updatePassword, signOut } = await import('https://www.gstatic.com/firebasejs/11.0.0/firebase-auth.js');

    const app = getApps().length ? getApps()[0] : initializeApp(config);
    _db = getFirestore(app);
    await enableIndexedDbPersistence(_db).catch(() => {});

    _authInstance = getAuth(app);
    _docFn = doc;
    _setDocFn = setDoc;
    _getDocFn = getDoc;
    _onSnapshotFn = onSnapshot;
    window._fbGetDocsFn = getDocs;
    window._fbCollectionFn = collection;
    window._fbSyncState.hasCloud = true;
    setSyncStatus('Live Cloud', 'live');

    window.firebaseGoogleSignIn = async () => {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const cred = await signInWithPopup(_authInstance, provider);
      return cred.user;
    };

    window.firebaseEmailSignUp = async (email, password) => {
      const cred = await createUserWithEmailAndPassword(_authInstance, email, password);
      return cred.user;
    };

    window.firebaseEmailSignIn = async (email, password) => {
      const cred = await signInWithEmailAndPassword(_authInstance, email, password);
      return cred.user;
    };

    window.firebasePasswordReset = async (email) => {
      await sendPasswordResetEmail(_authInstance, email);
    };

    window.firebaseUpdatePassword = async (newPassword, currentPassword) => {
      if (_authInstance && _authInstance.currentUser) {
        const user = _authInstance.currentUser;
        if (currentPassword && user.email) {
          const hasPasswordProvider = (user.providerData || []).some(p => p.providerId === 'password');
          if (hasPasswordProvider) {
            const cred = EmailAuthProvider.credential(user.email, currentPassword);
            await reauthenticateWithCredential(user, cred);
          }
        }
        await updatePassword(user, newPassword);
        return true;
      }
      return false;
    };

    window.firebaseSignOut = async () => {
      try { await signOut(_authInstance); } catch (e) {}
    };

    window.bindAccountFirebaseSync = (accountKey) => {
      if (!_db || !_docFn || !_onSnapshotFn) return;
      const key = (accountKey || 'main').trim() || 'main';
      if (_unsubSnapshot && _currentAccountKey === key && _dbRef) return;
      if (_unsubSnapshot) {
        try { _unsubSnapshot(); } catch (e) {}
        _unsubSnapshot = null;
      }
      _currentAccountKey = key;
      _dbRef = _docFn(_db, 'shops', key);
      _unsubSnapshot = _onSnapshotFn(_dbRef, (snap) => {
        if (!snap.exists()) return;
        const data = snap.data();
        if (data.updatedAt && data.updatedAt === _lastPushIso) return;
        window._fbSyncState.lastSyncAt = data.updatedAt || new Date().toISOString();
        window._fbSyncState.lastUpdatedBy = maskSyncUser(data.updatedBy);
        setSyncStatus('Live Cloud', 'live');
        if (window.applyRemoteState) {
          window.applyRemoteState(data, key);
        }
      }, (err) => {
        window._fbSyncState.error = err && err.message ? err.message : 'Sync listener error';
        setSyncStatus('Offline Queued', 'queued');
      });
    };

    // Bind active account if already signed in
    const initialKey = window._activeAccountKey || null;
    if (initialKey) {
      window.bindAccountFirebaseSync(initialKey);
    }

    window.pushToFirebase = (state, meta = {}) => {
      if (!_dbRef || !_setDocFn) return;
      clearTimeout(_pushTimer);
      setSyncStatus('Syncing...', 'live');
      _pushTimer = setTimeout(async () => {
        try {
          const safeMeta = {
            ...meta,
            updatedBy: maskSyncUser(meta.updatedBy)
          };
          const payload = extractSyncPayload(state, safeMeta);
          _lastPushIso = payload.updatedAt;
          await _setDocFn(_dbRef, payload, { merge: true });
          window._fbSyncState.lastSyncAt = payload.updatedAt;
          window._fbSyncState.lastUpdatedBy = maskSyncUser(payload.updatedBy);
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
        window._fbSyncState.lastUpdatedBy = maskSyncUser(data.updatedBy);
        window.applyRemoteState(data, _currentAccountKey);
        setSyncStatus('Live Cloud', 'live');
        return true;
      }
      return false;
    };

    window.recordUserActivity = async (info = {}) => {
      const rawEmail = (info.email || '').trim().toLowerCase();
      const rawPhone = (info.phone || '').trim();
      const isOwner = Boolean(rawEmail && window.isMainOwnerEmail && window.isMainOwnerEmail(rawEmail));
      const keySrc = isOwner ? 'main_owner' : (rawEmail || rawPhone || info.uid || 'unknown');
      const safeKey = keySrc.replace(/[^a-z0-9_]/gi, '_');
      const now = new Date().toISOString();

      let localReg = {};
      try { localReg = JSON.parse(localStorage.getItem('24buyseven_user_registry') || '{}'); } catch (e) {}
      const prev = localReg[safeKey] || {};
      const entry = {
        key: safeKey,
        uid: info.uid || prev.uid || '',
        name: info.name || prev.name || (isOwner ? 'Main Owner' : (rawEmail ? rawEmail.split('@')[0] : 'User')),
        email: isOwner ? '' : (rawEmail || prev.email || ''),
        phone: rawPhone || prev.phone || '',
        provider: info.provider || prev.provider || 'Email',
        isOwner,
        lastAction: info.action || 'Sign In',
        signUpAt: prev.signUpAt || now,
        lastSignInAt: now,
        signInCount: (Number(prev.signInCount || 0) + 1)
      };
      localReg[safeKey] = entry;
      try { localStorage.setItem('24buyseven_user_registry', JSON.stringify(localReg)); } catch (e) {}

      if (_db && _docFn && _setDocFn && _getDocFn) {
        try {
          const regRef = _docFn(_db, 'shops', '_user_registry');
          const snap = await _getDocFn(regRef);
          const remoteUsers = (snap.exists() && snap.data().users) ? snap.data().users : {};
          const rPrev = remoteUsers[safeKey] || {};
          const merged = {
            ...entry,
            signUpAt: rPrev.signUpAt || entry.signUpAt,
            signInCount: Math.max(entry.signInCount, Number(rPrev.signInCount || 0) + 1)
          };
          await _setDocFn(regRef, { users: { [safeKey]: merged }, updatedAt: now }, { merge: true });
        } catch (e) {}
      }
    };

    const mergeLocalAccountsInto = (targetMap) => {
      try {
        const localAccts = JSON.parse(localStorage.getItem('24buyseven_accounts') || '{}');
        Object.values(localAccts).forEach((acc) => {
          if (!acc) return;
          const rawEmail = (acc.email || '').trim().toLowerCase();
          const rawPhone = (acc.phone || '').trim();
          const isOwner = Boolean(rawEmail && window.isMainOwnerEmail && window.isMainOwnerEmail(rawEmail));
          const keySrc = isOwner ? 'main_owner' : (rawEmail || rawPhone || acc.id || 'unknown');
          const safeKey = keySrc.replace(/[^a-z0-9_]/gi, '_');
          if (!targetMap[safeKey]) {
            targetMap[safeKey] = {
              key: safeKey,
              uid: acc.id || '',
              name: acc.name || acc.businessName || (isOwner ? 'Main Owner' : (rawEmail ? rawEmail.split('@')[0] : 'User')),
              email: isOwner ? '' : rawEmail,
              phone: rawPhone,
              provider: 'Email',
              isOwner,
              lastAction: 'Existing Account',
              signUpAt: acc.createdAt || new Date().toISOString(),
              lastSignInAt: acc.lastSignInAt || acc.createdAt || new Date().toISOString(),
              signInCount: Number(acc.signInCount || 1)
            };
          }
        });
      } catch (e) {}
    };

    window.fetchRegisteredUsers = async () => {
      let merged = {};
      try { merged = JSON.parse(localStorage.getItem('24buyseven_user_registry') || '{}'); } catch (e) {}
      mergeLocalAccountsInto(merged);

      if (_db && _docFn && _getDocFn) {
        try {
          const snap = await _getDocFn(_docFn(_db, 'shops', '_user_registry'));
          if (snap.exists() && snap.data().users) {
            merged = { ...merged, ...snap.data().users };
          }
        } catch (e) {}

        // Also discover any existing user shop documents in Firestore
        if (window._fbGetDocsFn && window._fbCollectionFn) {
          try {
            const allShops = await window._fbGetDocsFn(window._fbCollectionFn(_db, 'shops'));
            allShops.forEach((docSnap) => {
              if (docSnap.id === '_user_registry') return;
              const d = docSnap.data() || {};
              const shopUsers = Array.isArray(d.users) ? d.users : [];
              const primary = shopUsers[0] || {};
              const rawEmail = (primary.email || d.settings?.adminEmail || '').trim().toLowerCase();
              const isOwner = docSnap.id === 'main' || Boolean(rawEmail && window.isMainOwnerEmail && window.isMainOwnerEmail(rawEmail));
              const keySrc = isOwner ? 'main_owner' : (rawEmail || docSnap.id);
              const safeKey = keySrc.replace(/[^a-z0-9_]/gi, '_');
              if (!merged[safeKey]) {
                merged[safeKey] = {
                  key: safeKey,
                  uid: primary.id || docSnap.id,
                  name: primary.name || d.settings?.businessName || (isOwner ? 'Main Owner' : docSnap.id),
                  email: isOwner ? '' : rawEmail,
                  phone: primary.phone || d.settings?.phone || '',
                  provider: 'Cloud Shop',
                  isOwner,
                  lastAction: 'Active Shop',
                  signUpAt: d.updatedAt || new Date().toISOString(),
                  lastSignInAt: d.updatedAt || new Date().toISOString(),
                  signInCount: 1
                };
              }
            });
          } catch (e) {}
        }

        try {
          localStorage.setItem('24buyseven_user_registry', JSON.stringify(merged));
          if (_setDocFn && Object.keys(merged).length > 0) {
            await _setDocFn(_docFn(_db, 'shops', '_user_registry'), { users: merged, updatedAt: new Date().toISOString() }, { merge: true });
          }
        } catch (e) {}
      }
      return Object.values(merged).sort((a, b) => String(b.lastSignInAt || '').localeCompare(String(a.lastSignInAt || '')));
    };

    window.syncMarketingSubscriber = async (sub = {}) => {
      const email = String(sub.email || '').trim().toLowerCase();
      if (!email || !email.includes('@')) return null;
      if (window.isMainOwnerEmail && window.isMainOwnerEmail(email)) return null;
      const safeKey = email.replace(/[^a-z0-9_]/gi, '_');
      const now = new Date().toISOString();
      let localMap = {};
      try { localMap = JSON.parse(localStorage.getItem('24buyseven_marketing_subs') || '{}'); } catch (e) {}
      const prev = localMap[safeKey] || {};
      const entry = {
        key: safeKey,
        email,
        name: sub.name || prev.name || email.split('@')[0],
        source: sub.source || prev.source || 'Subscription',
        status: sub.status || prev.status || 'Subscribed',
        subscribedAt: prev.subscribedAt || now,
        updatedAt: now
      };
      localMap[safeKey] = entry;
      try { localStorage.setItem('24buyseven_marketing_subs', JSON.stringify(localMap)); } catch (e) {}

      if (_db && _docFn && _setDocFn) {
        try {
          await _setDocFn(_docFn(_db, 'shops', '_email_marketing'), { subscribers: { [safeKey]: entry }, updatedAt: now }, { merge: true });
        } catch (e) {}
      }
      return entry;
    };

    window.fetchMarketingSubscribers = async () => {
      let merged = {};
      try { merged = JSON.parse(localStorage.getItem('24buyseven_marketing_subs') || '{}'); } catch (e) {}
      // Auto-include registered non-owner emails
      try {
        const reg = JSON.parse(localStorage.getItem('24buyseven_user_registry') || '{}');
        Object.values(reg).forEach((u) => {
          const em = String(u && u.email || '').trim().toLowerCase();
          if (em && em.includes('@') && !(window.isMainOwnerEmail && window.isMainOwnerEmail(em))) {
            const sk = em.replace(/[^a-z0-9_]/gi, '_');
            if (!merged[sk]) {
              merged[sk] = {
                key: sk,
                email: em,
                name: u.name || em.split('@')[0],
                source: 'User Registration',
                status: 'Subscribed',
                subscribedAt: u.signUpAt || new Date().toISOString(),
                updatedAt: u.lastSignInAt || new Date().toISOString()
              };
            }
          }
        });
      } catch (e) {}

      if (_db && _docFn && _getDocFn) {
        try {
          const snap = await _getDocFn(_docFn(_db, 'shops', '_email_marketing'));
          if (snap.exists() && snap.data().subscribers) {
            merged = { ...merged, ...snap.data().subscribers };
          }
          localStorage.setItem('24buyseven_marketing_subs', JSON.stringify(merged));
          if (_setDocFn && Object.keys(merged).length > 0) {
            await _setDocFn(_docFn(_db, 'shops', '_email_marketing'), { subscribers: merged, updatedAt: new Date().toISOString() }, { merge: true });
          }
        } catch (e) {}
      }
      return Object.values(merged).sort((a, b) => String(b.subscribedAt || '').localeCompare(String(a.subscribedAt || '')));
    };

    window.claimShopUsername = async (rawSlug, accountKey) => {
      const slug = String(rawSlug || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
      if (!slug || slug.length < 3 || slug.length > 32) {
        return { ok: false, error: 'Username must be 3–32 characters (letters, numbers, - or _).' };
      }
      const key = (accountKey || 'main').trim() || 'main';
      let localSlugs = {};
      try { localSlugs = JSON.parse(localStorage.getItem('24buyseven_shop_slugs') || '{}'); } catch (e) {}

      if (localSlugs[slug] && localSlugs[slug] !== key) {
        return { ok: false, error: `Username "${slug}" is already taken.` };
      }

      if (_db && _docFn && _getDocFn && _setDocFn) {
        try {
          const ref = _docFn(_db, 'shops', '_shop_slugs');
          const snap = await _getDocFn(ref);
          const remoteSlugs = (snap.exists() && snap.data().slugs) ? snap.data().slugs : {};
          const merged = { ...localSlugs, ...remoteSlugs };
          if (merged[slug] && merged[slug] !== key) {
            return { ok: false, error: `Username "${slug}" is already taken.` };
          }
          // Remove any previous slug owned by this accountKey
          Object.keys(merged).forEach(k => { if (merged[k] === key) delete merged[k]; });
          merged[slug] = key;
          await _setDocFn(ref, { slugs: merged, updatedAt: new Date().toISOString() });
          try { localStorage.setItem('24buyseven_shop_slugs', JSON.stringify(merged)); } catch (e) {}
          return { ok: true, slug };
        } catch (e) {}
      }

      Object.keys(localSlugs).forEach(k => { if (localSlugs[k] === key) delete localSlugs[k]; });
      localSlugs[slug] = key;
      try { localStorage.setItem('24buyseven_shop_slugs', JSON.stringify(localSlugs)); } catch (e) {}
      return { ok: true, slug };
    };

    // Backfill existing users to Firestore registry in background
    window.fetchRegisteredUsers().catch(() => {});

    if (_resolveFirebaseReady) _resolveFirebaseReady(true);
  } catch (e) {
    window._fbSyncState.hasCloud = false;
    window._fbSyncState.error = e && e.message ? e.message : 'Init failed';
    setSyncStatus('Local Live', 'local');
    if (_resolveFirebaseReady) _resolveFirebaseReady(false);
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
