// Firebase Live Cloud Sync & Google Auth for 24BuySeven
// Configuration is loaded strictly from Firebase Hosting (/__/firebase/init.json) or runtime env.

window._fbSyncState = {
  mode: 'local', // 'live' | 'syncing' | 'queued' | 'local'
  label: 'Local Live',
  lastSyncAt: null,
  lastUpdatedBy: null,
  hasCloud: false,
  error: ''
};
window._activeSessions = [];

function getClientSessionId() {
  try {
    let sid = sessionStorage.getItem('24buyseven_session_id');
    if (!sid) {
      sid = 'SES-' + Math.random().toString(36).slice(2, 8) + '-' + Date.now().toString(36);
      sessionStorage.setItem('24buyseven_session_id', sid);
    }
    return sid;
  } catch (e) {
    return 'SES-' + Date.now().toString(36);
  }
}

function getClientDeviceLabel() {
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'Mobile • iOS';
  if (/Android/i.test(ua)) return 'Mobile • Android';
  if (/Mobile/i.test(ua)) return 'Mobile Browser';
  if (/Mac/i.test(ua)) return 'Desktop • Mac';
  if (/Win/i.test(ua)) return 'Desktop • Windows';
  return 'Desktop • Web';
}

function notifySyncUI() {
  if (typeof window.onSyncStateChange === 'function') {
    try { window.onSyncStateChange(window._fbSyncState, window._activeSessions || []); } catch (e) {}
  }
}

function setSyncStatus(label, mode = 'live') {
  window._fbSyncState.label = label;
  window._fbSyncState.mode = mode;
  notifySyncUI();
}

async function resolveFirebaseConfig() {
  // Optional runtime-injected hosting config (no keys stored in source or localStorage)
  if (window.__FIREBASE_CONFIG__ && window.__FIREBASE_CONFIG__.apiKey && window.__FIREBASE_CONFIG__.projectId) {
    return window.__FIREBASE_CONFIG__;
  }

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

  return null;
}

function extractSyncPayload(state, meta = {}) {
  const trList = state.transfers || state.stockTransfers || [];
  const safeUsers = (state.users || []).map(u => {
    const copy = { ...u };
    delete copy.passwordHash;
    return copy;
  });
  return {
    version: Number(state.version || 0) + 1,
    syncEpoch: meta.forceReplace ? Number(state.syncEpoch || Date.now()) : Number(state.syncEpoch || 0),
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
    users: safeUsers,
    settings: state.settings || {},
    auditLogs: (state.auditLogs || []).slice(0, 150),
    backupHistory: (state.backupHistory || []).slice(0, 10),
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
let _unsubPresence = null;
let _unsubRegistry = null;
let _presenceTimer = null;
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
    const { initializeApp, getApps, deleteApp } = await import('https://www.gstatic.com/firebasejs/11.0.0/firebase-app.js');
    const { getFirestore, doc, setDoc, getDoc, getDocs, deleteDoc, collection, onSnapshot, runTransaction, enableIndexedDbPersistence } = await import('https://www.gstatic.com/firebasejs/11.0.0/firebase-firestore.js');
    const { getAuth, GoogleAuthProvider, EmailAuthProvider, reauthenticateWithCredential, reauthenticateWithPopup, setPersistence, browserLocalPersistence, signInWithPopup, signInWithRedirect, getRedirectResult, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, sendPasswordResetEmail, updatePassword, verifyBeforeUpdateEmail, updateEmail, signOut } = await import('https://www.gstatic.com/firebasejs/11.0.0/firebase-auth.js');
    const { getStorage, ref, uploadBytes, getDownloadURL, deleteObject } = await import('https://www.gstatic.com/firebasejs/11.0.0/firebase-storage.js');

    const app = getApps().length ? getApps()[0] : initializeApp(config);
    _db = getFirestore(app);
    const _storage = getStorage(app);
    await enableIndexedDbPersistence(_db).catch(() => {});

    _authInstance = getAuth(app);
    await setPersistence(_authInstance, browserLocalPersistence).catch(() => {});
    _docFn = doc;
    _setDocFn = setDoc;
    _getDocFn = getDoc;
    _onSnapshotFn = onSnapshot;
    window._fbGetDocsFn = getDocs;
    window._fbCollectionFn = collection;
    window._fbSyncState.hasCloud = true;
    setSyncStatus('Live Cloud', 'live');

    function saveGoogleSheetsToken(res) {
      try {
        const cred = GoogleAuthProvider.credentialFromResult(res);
        const token = cred && cred.accessToken;
        if (token) {
          sessionStorage.setItem('24buyseven_gs_token', token);
          sessionStorage.setItem('24buyseven_gs_exp', String(Date.now() + 50 * 60 * 1000));
        }
      } catch (e) {}
    }

    getRedirectResult(_authInstance).then((res) => {
      if (res && res.user) {
        saveGoogleSheetsToken(res);
        if (window.onFirebaseRedirectUser) window.onFirebaseRedirectUser(res.user);
        else window._pendingRedirectUser = res.user;
      }
    }).catch((err) => {
      if (err) {
        if (window.onFirebaseRedirectError) window.onFirebaseRedirectError(err);
        else window._pendingRedirectError = err;
      }
    });

    let _boundAuthUid = '';

    onAuthStateChanged(_authInstance, (fbUser) => {
      if (fbUser && fbUser.email) {
        const normEmail = fbUser.email.trim().toLowerCase();
        if (window.onFirebaseAuthRestored) {
          window.onFirebaseAuthRestored({ ...fbUser, email: normEmail });
        }
        if (window._activeAccountKey && _boundAuthUid !== fbUser.uid && window.bindAccountFirebaseSync) {
          window.bindAccountFirebaseSync(window._activeAccountKey, true);
          if (window.pullFromFirebaseNow) window.pullFromFirebaseNow().catch(() => {});
        }
      } else {
        _boundAuthUid = '';
        if (window._activeAccountKey) {
          window._fbSyncState.error = 'Sign in required for cloud sync';
          setSyncStatus('Auth Required • Sign In', 'queued');
        }
      }
    });

    window.firebaseGoogleSignIn = async () => {
      await setPersistence(_authInstance, browserLocalPersistence);
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      try {
        const res = await signInWithPopup(_authInstance, provider);
        saveGoogleSheetsToken(res);
        return res.user;
      } catch (err) {
        if (
          err && (
            err.code === 'auth/popup-blocked' ||
            err.code === 'auth/operation-not-supported-in-this-environment' ||
            err.code === 'auth/cancelled-popup-request'
          )
        ) {
          await signInWithRedirect(_authInstance, provider);
          return null;
        }
        throw err;
      }
    };

    window.getGoogleSheetsAccessToken = () => {
      try {
        const tok = sessionStorage.getItem('24buyseven_gs_token') || '';
        const exp = Number(sessionStorage.getItem('24buyseven_gs_exp') || 0);
        if (!tok || (exp && Date.now() > exp)) return '';
        return tok;
      } catch (e) { return ''; }
    };

    window.authorizeGoogleSheets = async () => {
      await setPersistence(_authInstance, browserLocalPersistence);
      const provider = new GoogleAuthProvider();
      provider.addScope('https://www.googleapis.com/auth/drive.file');
      provider.addScope('https://www.googleapis.com/auth/spreadsheets');
      provider.setCustomParameters({ prompt: 'consent', access_type: 'online' });
      try {
        const res = await signInWithPopup(_authInstance, provider);
        const cred = GoogleAuthProvider.credentialFromResult(res);
        const token = cred && cred.accessToken;
        if (!token) throw new Error('Google did not return a Sheets access token');
        try {
          sessionStorage.setItem('24buyseven_gs_token', token);
          sessionStorage.setItem('24buyseven_gs_exp', String(Date.now() + 50 * 60 * 1000));
        } catch (e) {}
        return {
          accessToken: token,
          email: (res.user && res.user.email ? res.user.email.trim().toLowerCase() : ''),
          name: (res.user && res.user.displayName) || ''
        };
      } catch (err) {
        if (err && (err.code === 'auth/popup-blocked' || err.code === 'auth/operation-not-supported-in-this-environment')) {
          await signInWithRedirect(_authInstance, provider);
          throw new Error('Redirecting to Google for authorization...');
        }
        throw err;
      }
    };

    window.firebaseEmailSignUp = async (email, password) => {
      await setPersistence(_authInstance, browserLocalPersistence);
      const cred = await createUserWithEmailAndPassword(_authInstance, email, password);
      return cred.user;
    };

    window.firebaseEmailSignIn = async (email, password) => {
      await setPersistence(_authInstance, browserLocalPersistence);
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

    window.firebaseUpdateEmail = async (newEmailRaw, currentPassword) => {
      const newEmail = String(newEmailRaw || '').trim().toLowerCase();
      if (!newEmail || !newEmail.includes('@')) throw new Error('Enter a valid email address');
      if (!_authInstance || !_authInstance.currentUser) {
        return { mode: 'local', email: newEmail };
      }
      const user = _authInstance.currentUser;
      const hasPasswordProvider = (user.providerData || []).some(p => p.providerId === 'password');
      if (hasPasswordProvider && currentPassword && user.email) {
        const cred = EmailAuthProvider.credential(user.email, currentPassword);
        await reauthenticateWithCredential(user, cred);
      }
      try {
        await verifyBeforeUpdateEmail(user, newEmail);
        return { mode: 'verification_sent', email: newEmail };
      } catch (err) {
        if (err && err.code === 'auth/requires-recent-login') {
          if (!hasPasswordProvider) {
            await reauthenticateWithPopup(user, new GoogleAuthProvider());
            await verifyBeforeUpdateEmail(user, newEmail);
            return { mode: 'verification_sent', email: newEmail };
          }
          throw err;
        }
        if (err && err.code === 'auth/operation-not-allowed') {
          await updateEmail(user, newEmail);
          return { mode: 'updated', email: newEmail };
        }
        throw err;
      }
    };

    window.disableTeamMemberInCloud = async (emailRaw, businessKey) => {
      const email = String(emailRaw || '').trim().toLowerCase();
      if (!email || !_db || !_docFn || !_setDocFn) return false;
      const safeKey = email.replace(/[^a-z0-9]/g, '_');
      await _setDocFn(_docFn(_db, 'shops', `_team_${safeKey}`), {
        email,
        businessKey: businessKey || _currentAccountKey || 'main',
        status: 'Disabled',
        updatedAt: new Date().toISOString()
      }, { merge: true });
      return true;
    };

    window.uploadExpensePhoto = async (uidOrKey, expenseId, blob) => {
      const uid = (_authInstance && _authInstance.currentUser && _authInstance.currentUser.uid) || uidOrKey;
      if (!_storage || !uid || !blob) return null;
      const photoPath = `users/${uid}/expenses/${expenseId}.jpg`;
      const storageRef = ref(_storage, photoPath);
      await uploadBytes(storageRef, blob, { contentType: 'image/jpeg' });
      const photoUrl = await getDownloadURL(storageRef);
      return { photoUrl, photoPath };
    };

    window.deleteExpensePhoto = async (photoPath) => {
      if (!_storage || !photoPath) return;
      try {
        await deleteObject(ref(_storage, photoPath));
      } catch (err) {
        if (!err || err.code !== 'storage/object-not-found') {
          console.warn('Storage delete failed:', err);
        }
      }
    };

    window.unbindAccountFirebaseSync = () => {
      clearTimeout(_pushTimer);
      clearInterval(_presenceTimer);
      _presenceTimer = null;
      if (_unsubSnapshot) { try { _unsubSnapshot(); } catch (e) {} _unsubSnapshot = null; }
      if (_unsubPresence) { try { _unsubPresence(); } catch (e) {} _unsubPresence = null; }
      if (_unsubRegistry) { try { _unsubRegistry(); } catch (e) {} _unsubRegistry = null; }
      _dbRef = null;
      _currentAccountKey = '';
      _boundAuthUid = '';
      _lastPushIso = '';
      window._pendingPushState = null;
    };

    window.firebaseSignOut = async () => {
      window.unbindAccountFirebaseSync();
      try { await signOut(_authInstance); } catch (e) {}
    };

    window.updateSessionPresence = async (status = 'online') => {
      if (!_db || !_docFn || !_setDocFn || !_currentAccountKey) return;
      if (!_authInstance || !_authInstance.currentUser) return;
      const sid = getClientSessionId();
      const u = (typeof window.currentUser === 'function') ? window.currentUser() : null;
      if (!u && status === 'online') return;
      const presRef = _docFn(_db, 'shops', `_presence_${_currentAccountKey}`);
      const now = new Date().toISOString();
      const entry = {
        sessionId: sid,
        userName: u ? (u.name || 'User') : 'Session',
        userRole: u ? (u.role || 'admin') : 'admin',
        deviceLabel: getClientDeviceLabel(),
        status,
        lastSeenAt: now
      };
      try {
        await _setDocFn(presRef, { sessions: { [sid]: entry }, updatedAt: now }, { merge: true });
      } catch (e) {}
    };

    window.clearSessionPresence = async () => {
      clearInterval(_presenceTimer);
      _presenceTimer = null;
      if (_unsubPresence) { try { _unsubPresence(); } catch (e) {} _unsubPresence = null; }
      if (_unsubRegistry) { try { _unsubRegistry(); } catch (e) {} _unsubRegistry = null; }
      await window.updateSessionPresence('offline');
      window._activeSessions = [];
      notifySyncUI();
    };

    window.bindAccountFirebaseSync = (accountKey, forceRebind = false) => {
      if (!_db || !_docFn || !_onSnapshotFn) return;
      const fbCur = _authInstance && _authInstance.currentUser;
      if (!fbCur) {
        setSyncStatus('Auth Required • Sign In', 'queued');
        return;
      }
      const key = (accountKey || 'main').trim() || 'main';
      if (!forceRebind && _unsubSnapshot && _currentAccountKey === key && _boundAuthUid === fbCur.uid && _dbRef) return;
      if (_unsubSnapshot) {
        try { _unsubSnapshot(); } catch (e) {}
        _unsubSnapshot = null;
      }
      if (_unsubPresence) {
        try { _unsubPresence(); } catch (e) {}
        _unsubPresence = null;
      }
      if (_unsubRegistry) {
        try { _unsubRegistry(); } catch (e) {}
        _unsubRegistry = null;
      }
      clearInterval(_presenceTimer);

      _currentAccountKey = key;
      _boundAuthUid = fbCur.uid;
      _dbRef = _docFn(_db, 'shops', key);
      _unsubSnapshot = _onSnapshotFn(_dbRef, (snap) => {
        if (!snap.exists()) return;
        if (snap.metadata && snap.metadata.hasPendingWrites) return;
        const data = snap.data();
        if (data.updatedAt && data.updatedAt === _lastPushIso) return;
        window._fbSyncState.lastSyncAt = data.updatedAt || new Date().toISOString();
        window._fbSyncState.lastUpdatedBy = maskSyncUser(data.updatedBy);
        window._fbSyncState.error = '';
        setSyncStatus('Live Cloud', 'live');
        if (window.applyRemoteState) {
          window.applyRemoteState(data, key);
        }
      }, (err) => {
        console.error('[24BuySeven Sync Listener Error]', err);
        window._fbSyncState.error = err && (err.code || err.message) ? `${err.code || ''} ${err.message || ''}`.trim() : 'Sync listener error';
        setSyncStatus(err && err.code === 'permission-denied' ? 'Permission Denied • Sign In' : 'Offline Queued', 'queued');
      });

      // Live concurrent session presence listener
      const sid = getClientSessionId();
      const presRef = _docFn(_db, 'shops', `_presence_${key}`);
      _unsubPresence = _onSnapshotFn(presRef, (snap) => {
        const sessionsObj = (snap.exists() && snap.data().sessions) ? snap.data().sessions : {};
        const cutoff = Date.now() - 90000;
        const active = Object.values(sessionsObj).filter(s => {
          if (!s || s.status === 'offline') return false;
          const ts = Date.parse(s.lastSeenAt || '');
          return !Number.isNaN(ts) && ts >= cutoff;
        }).map(s => ({
          ...s,
          isCurrent: s.sessionId === sid
        })).sort((a, b) => (b.isCurrent ? 1 : 0) - (a.isCurrent ? 1 : 0) || String(b.lastSeenAt || '').localeCompare(String(a.lastSeenAt || '')));
        window._activeSessions = active;
        notifySyncUI();
      }, () => {});

      window.updateSessionPresence('online');
      _presenceTimer = setInterval(() => {
        if (document.visibilityState === 'visible') {
          window.updateSessionPresence('online');
        }
      }, 25000);

      // Live user registry listener for owner real-time tracking
      if (typeof window.isCurrentAccountOwner === 'function' && window.isCurrentAccountOwner()) {
        const regRef = _docFn(_db, 'shops', '_user_registry');
        _unsubRegistry = _onSnapshotFn(regRef, (snap) => {
          if (!snap.exists() || !snap.data().users) return;
          try {
            const localReg = JSON.parse(localStorage.getItem('24buyseven_user_registry') || '{}');
            const merged = { ...localReg, ...snap.data().users };
            localStorage.setItem('24buyseven_user_registry', JSON.stringify(merged));
            const listEl = document.getElementById('ownerRegUsersList');
            if (listEl && typeof window.renderRegisteredUsersRows === 'function') {
              const sorted = Object.values(merged).sort((a, b) => String(b.lastSignInAt || '').localeCompare(String(a.lastSignInAt || '')));
              listEl.innerHTML = window.renderRegisteredUsersRows(sorted);
            }
          } catch (e) {}
        }, () => {});
      }
    };

    if (!window._fbLifecycleBound) {
      window._fbLifecycleBound = true;
      window.addEventListener('online', () => {
        if (window._pendingPushState && window.pushToFirebase) {
          const pending = window._pendingPushState;
          window._pendingPushState = null;
          window.pushToFirebase(pending.state, pending.meta);
        } else if (window.pullFromFirebaseNow) {
          window.pullFromFirebaseNow().catch(() => {});
        }
        if (window.updateSessionPresence) window.updateSessionPresence('online');
      });
      window.addEventListener('offline', () => {
        setSyncStatus('Offline • Unsaved', 'queued');
      });
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && window.updateSessionPresence) {
          window.updateSessionPresence('online');
        }
      });
      window.addEventListener('pagehide', () => {
        if (window.updateSessionPresence) window.updateSessionPresence('offline');
      });
    }

    // Bind active account if already signed in
    const initialKey = window._activeAccountKey || null;
    if (initialKey) {
      window.bindAccountFirebaseSync(initialKey);
    }

    window.resolveBusinessAccountForEmail = async (emailRaw) => {
      const email = String(emailRaw || '').trim().toLowerCase();
      if (!email || !_db || !_docFn || !_getDocFn) return null;
      try {
        const safeKey = email.replace(/[^a-z0-9]/g, '_');
        const snap = await _getDocFn(_docFn(_db, 'shops', `_team_${safeKey}`));
        if (snap.exists()) {
          const d = snap.data();
          if (d && d.status !== 'Disabled' && d.businessKey) return d;
        }
      } catch (e) {}
      return null;
    };

    window.registerTeamMemberInCloud = async (member, password) => {
      const email = String(member.email || '').trim().toLowerCase();
      if (!email || !_db || !_docFn || !_setDocFn) return false;
      const safeKey = email.replace(/[^a-z0-9]/g, '_');
      await _setDocFn(_docFn(_db, 'shops', `_team_${safeKey}`), {
        email,
        name: member.name || '',
        role: member.role || 'cashier',
        branchId: member.branchId || 'ALL',
        businessKey: member.businessKey || _currentAccountKey || 'main',
        status: member.status || 'Active',
        updatedAt: new Date().toISOString()
      }, { merge: true });

      if (password && password.length >= 6) {
        let secApp = null;
        try {
          secApp = initializeApp(config, 'staff-provision-' + Date.now());
          const secAuth = getAuth(secApp);
          await createUserWithEmailAndPassword(secAuth, email, password);
          await signOut(secAuth).catch(() => {});
        } catch (err) {
          if (!err || err.code !== 'auth/email-already-in-use') {
            console.warn('Staff Auth provision note:', err && err.code);
          }
        } finally {
          if (secApp) deleteApp(secApp).catch(() => {});
        }
      }
      return true;
    };

    const mergeArraysByKey = (primary, secondary, keyField, preferNewer = false) => {
      const map = new Map();
      (Array.isArray(primary) ? primary : []).forEach(item => {
        if (item && item[keyField] !== undefined) map.set(String(item[keyField]), item);
      });
      (Array.isArray(secondary) ? secondary : []).forEach(item => {
        if (item && item[keyField] !== undefined) {
          const k = String(item[keyField]);
          if (!map.has(k)) {
            map.set(k, item);
          } else if (preferNewer) {
            const cur = map.get(k);
            const t1 = String((cur && (cur.updatedAt || cur.createdAt)) || '');
            const t2 = String((item && (item.updatedAt || item.createdAt)) || '');
            if (t2 > t1) map.set(k, item);
          }
        }
      });
      return Array.from(map.values());
    };

    const guardPayloadSize = (payload) => {
      try {
        if (JSON.stringify(payload).length <= 820000) return payload;
        payload.auditLogs = (payload.auditLogs || []).slice(0, 40);
        payload.backupHistory = (payload.backupHistory || []).slice(0, 2);
        if (JSON.stringify(payload).length <= 850000) return payload;
        payload.stockHistory = (payload.stockHistory || []).slice(0, 120);
        if (JSON.stringify(payload).length <= 880000) return payload;
        // Strip oversized inline base64 images from cloud payload copy if doc nears 1MB limit
        payload.products = (payload.products || []).map(p => {
          if (p && typeof p.image === 'string' && p.image.startsWith('data:') && p.image.length > 28000) {
            return { ...p, image: '' };
          }
          return p;
        });
        payload.expenses = (payload.expenses || []).map(e => {
          if (e && typeof e.photoUrl === 'string' && e.photoUrl.startsWith('data:') && e.photoUrl.length > 28000) {
            return { ...e, photoUrl: '' };
          }
          return e;
        });
      } catch (e) {}
      return payload;
    };

    window.pushToFirebase = (state, meta = {}) => {
      if (!_db || !_setDocFn) return;
      if (!_dbRef || !_authInstance || !_authInstance.currentUser) {
        window._pendingPushState = { state, meta };
        setSyncStatus('Auth Required • Sign In', 'queued');
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        window._pendingPushState = { state, meta };
        setSyncStatus('Offline • Pending', 'queued');
        return;
      }
      clearTimeout(_pushTimer);
      setSyncStatus('Syncing...', 'live');
      _pushTimer = setTimeout(async () => {
        try {
          const safeMeta = {
            ...meta,
            updatedBy: maskSyncUser(meta.updatedBy)
          };
          const payload = guardPayloadSize(extractSyncPayload(state, safeMeta));
          _lastPushIso = payload.updatedAt;
          let mergedCloudData = null;
          await runTransaction(_db, async (tx) => {
            const cur = await tx.get(_dbRef);
            const curData = cur.exists() ? cur.data() : null;
            const curVer = curData ? Number(curData.version || 0) : 0;
            const localVer = Number(state.version || 0);
            if (!meta.forceReplace && curData && curVer > localVer) {
              // Merge newer cloud records so concurrent device edits are never lost
              payload.sales = mergeArraysByKey(payload.sales, curData.sales, 'id');
              payload.expenses = mergeArraysByKey(payload.expenses, curData.expenses, 'id');
              payload.purchases = mergeArraysByKey(payload.purchases, curData.purchases, 'id');
              payload.customers = mergeArraysByKey(payload.customers, curData.customers, 'id');
              payload.suppliers = mergeArraysByKey(payload.suppliers, curData.suppliers, 'id');
              payload.branches = mergeArraysByKey(payload.branches, curData.branches, 'id');
              payload.stockHistory = mergeArraysByKey(payload.stockHistory, curData.stockHistory, 'id');
              payload.cashLedger = mergeArraysByKey(payload.cashLedger, curData.cashLedger, 'id');
              payload.products = mergeArraysByKey(payload.products, curData.products, 'sku', true);
              mergedCloudData = payload;
            }
            payload.version = curVer + 1;
            tx.set(_dbRef, guardPayloadSize(payload), { merge: true });
          });
          state.version = payload.version;
          if (payload.syncEpoch) state.syncEpoch = payload.syncEpoch;
          if (mergedCloudData && window.applyRemoteState) {
            window.applyRemoteState(mergedCloudData, _currentAccountKey);
          }
          window._pendingPushState = null;
          window._fbSyncState.lastSyncAt = payload.updatedAt;
          window._fbSyncState.lastUpdatedBy = maskSyncUser(payload.updatedBy);
          window._fbSyncState.error = '';
          setSyncStatus('Live Cloud', 'live');
        } catch (err) {
          console.error('[24BuySeven Push Error]', err);
          window._pendingPushState = { state, meta };
          window._fbSyncState.error = err && (err.code || err.message) ? `${err.code || ''} ${err.message || ''}`.trim() : 'Write failed';
          setSyncStatus('Sync Failed • Retry', 'queued');
          if (window.showToast) {
            if (err && err.code === 'permission-denied') {
              window.showToast('Cloud sync permission denied. Please sign in again.');
            } else {
              window.showToast(`Cloud sync error (${err && err.code ? err.code : 'retry'}): Tap Sync badge to retry`);
            }
          }
        }
      }, 150);
    };

    window.pullFromFirebaseNow = async () => {
      if (!_dbRef || !_getDocFn) return false;
      if (!_authInstance || !_authInstance.currentUser) return false;
      const snap = await _getDocFn(_dbRef);
      if (snap.exists() && window.applyRemoteState) {
        const data = snap.data();
        window._fbSyncState.lastSyncAt = data.updatedAt || new Date().toISOString();
        window._fbSyncState.lastUpdatedBy = maskSyncUser(data.updatedBy);
        window._fbSyncState.error = '';
        window.applyRemoteState(data, _currentAccountKey);
        setSyncStatus('Live Cloud', 'live');
        return true;
      }
      return false;
    };

    window.retryFirebaseSync = async () => {
      if (!_authInstance || !_authInstance.currentUser) {
        if (window.showToast) window.showToast('Please sign in to sync with cloud.');
        return false;
      }
      if (window._activeAccountKey) {
        window.bindAccountFirebaseSync(window._activeAccountKey, true);
      }
      if (window._pendingPushState && window.pushToFirebase) {
        const pending = window._pendingPushState;
        window._pendingPushState = null;
        window.pushToFirebase(pending.state, pending.meta);
        return true;
      }
      return window.pullFromFirebaseNow ? window.pullFromFirebaseNow() : false;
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

    // --- Public Marketplace Cloud Sync (Strictly separated public fields only) ---
    window.syncPublicShopAndProducts = async (shopProfile, publishedProducts, unpublishedSkus = []) => {
      if (!_db || !_docFn || !_setDocFn || !shopProfile || !shopProfile.slug) return;
      try {
        const ops = [_setDocFn(_docFn(_db, 'public_shops', shopProfile.slug), shopProfile, { merge: true })];
        for (const pub of (publishedProducts || [])) {
          ops.push(_setDocFn(_docFn(_db, 'public_products', pub.pubId), pub, { merge: true }));
        }
        for (const sku of (unpublishedSkus || [])) {
          const pubId = `${shopProfile.accountKey}_${sku}`;
          ops.push(deleteDoc(_docFn(_db, 'public_products', pubId)).catch(() => {}));
        }
        await Promise.all(ops);
      } catch (e) {}
    };

    window.deletePublicProductInCloud = async (accountKey, sku) => {
      if (!_db || !_docFn) return;
      try { await deleteDoc(_docFn(_db, 'public_products', `${accountKey}_${sku}`)); } catch (e) {}
    };

    window.subscribeMarketplaceCloud = (onShops, onProducts) => {
      if (!_db || !_onSnapshotFn) return () => {};
      const u1 = _onSnapshotFn(collection(_db, 'public_shops'), (snap) => {
        if (snap.metadata && snap.metadata.hasPendingWrites) return;
        const list = [];
        snap.forEach(d => list.push(d.data()));
        if (onShops) onShops(list);
      }, () => {});
      const u2 = _onSnapshotFn(collection(_db, 'public_products'), (snap) => {
        if (snap.metadata && snap.metadata.hasPendingWrites) return;
        const list = [];
        snap.forEach(d => list.push(d.data()));
        if (onProducts) onProducts(list);
      }, () => {});
      return () => { try { u1(); } catch (e) {} try { u2(); } catch (e) {} };
    };

    window.toggleFollowCloud = async (slug, uid, follow) => {
      if (!_db || !_docFn || !slug || !uid) return;
      const fid = `${uid}_${slug}`;
      try {
        if (follow) {
          await _setDocFn(_docFn(_db, 'public_follows', fid), { uid, slug, createdAt: new Date().toISOString() });
        } else {
          await deleteDoc(_docFn(_db, 'public_follows', fid));
        }
        await runTransaction(_db, async (tx) => {
          const ref = _docFn(_db, 'public_shops', slug);
          const s = await tx.get(ref);
          if (!s.exists()) return;
          const cur = Number(s.data().followersCount || 0);
          tx.set(ref, { followersCount: Math.max(0, cur + (follow ? 1 : -1)), updatedAt: new Date().toISOString() }, { merge: true });
        });
      } catch (e) {}
    };

    window.commitMarketplaceOrderCloud = async (order, sellerAccountKey, items) => {
      if (!_db || !_docFn) return { ok: false, error: 'Offline' };
      try {
        await runTransaction(_db, async (tx) => {
          const sellerRef = _docFn(_db, 'shops', sellerAccountKey);
          const sellerSnap = await tx.get(sellerRef);
          if (!sellerSnap.exists()) throw new Error('Seller store unavailable');
          const sellerData = sellerSnap.data();
          const prods = Array.isArray(sellerData.products) ? [...sellerData.products] : [];
          const sales = Array.isArray(sellerData.sales) ? [...sellerData.sales] : [];
          const branches = Array.isArray(sellerData.branches) ? [...sellerData.branches] : [];

          for (const item of items) {
            const p = prods.find(x => x.sku === item.sku);
            if (!p) throw new Error(`${item.name} is no longer available`);
            const totalAvail = Object.values(p.branchStock || {}).reduce((a, b) => a + Number(b || 0), 0);
            if (totalAvail < item.qty) throw new Error(`Only ${totalAvail} left for ${p.name}`);
            // Deduct from first available branch(es)
            let rem = item.qty;
            Object.keys(p.branchStock || {}).forEach(brId => {
              if (rem <= 0) return;
              const avail = Number(p.branchStock[brId] || 0);
              const take = Math.min(avail, rem);
              p.branchStock[brId] = avail - take;
              rem -= take;
            });
            p.totalSold = Number(p.totalSold || 0) + item.qty;
            p.updatedAt = new Date().toISOString();
          }

          const saleRecord = {
            id: order.invoiceId,
            date: order.date.slice(0, 10),
            time: new Date().toTimeString().slice(0, 5),
            branchId: branches[0]?.id || 'BR-01',
            channel: 'Online',
            customerId: order.buyerUid || 'CUS-MKT',
            customerName: order.buyerName || 'Marketplace Customer',
            salesperson: '24BuySeven Shop',
            method: order.paymentMethod || 'PayPal',
            totalAmount: order.totalAmount,
            amountPaid: order.paymentStatus === 'Paid' ? order.totalAmount : 0,
            discount: 0,
            tax: 0,
            status: order.paymentStatus || 'Paid',
            orderId: order.id,
            items: items.map(i => ({ sku: i.sku, name: i.name, brand: i.brand || '', qty: i.qty, unitPrice: i.unitPrice, unitCost: i.unitCost || 0 }))
          };
          sales.unshift(saleRecord);

          const curVer = Number(sellerData.version || 0);
          tx.set(sellerRef, { products: prods, sales, version: curVer + 1, updatedAt: new Date().toISOString(), updatedBy: 'Marketplace Order' }, { merge: true });

          // Update public availability flags
          for (const item of items) {
            const p = prods.find(x => x.sku === item.sku);
            const newAvail = Object.values((p && p.branchStock) || {}).reduce((a, b) => a + Number(b || 0), 0);
            tx.set(_docFn(_db, 'public_products', `${sellerAccountKey}_${item.sku}`), {
              inStock: newAvail > 0,
              updatedAt: new Date().toISOString()
            }, { merge: true });
          }

          tx.set(_docFn(_db, 'marketplace_orders', order.id), order);
        });
        return { ok: true };
      } catch (err) {
        return { ok: false, error: (err && err.message) || 'Checkout conflict' };
      }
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

initFirebase();
