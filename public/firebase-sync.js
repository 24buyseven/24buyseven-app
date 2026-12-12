// Firebase Cloud Sync for 24 Buy Seven (Project ID: buy-seven | Number: 802573487258)
// Paste your Web App apiKey & appId from Firebase Console > Project Settings > General > Your apps

const firebaseConfig = {
  apiKey: "", // TODO: Paste Firebase Web API Key
  authDomain: "buy-seven.firebaseapp.com",
  projectId: "buy-seven",
  storageBucket: "buy-seven.firebasestorage.app",
  messagingSenderId: "802573487258",
  appId: ""   // TODO: Paste Firebase Web App ID
};

function setSyncStatus(label) {
  const d = document.getElementById('syncTextDesktop');
  const m = document.getElementById('syncTextMobile');
  if (d) d.textContent = label;
  if (m) m.textContent = label;
}

async function initFirebase() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  if (!firebaseConfig.apiKey || !firebaseConfig.appId) {
    setSyncStatus('Offline-Ready');
    return;
  }

  try {
    const { initializeApp } = await import('https://www.gstatic.com/firebasejs/11.0.0/firebase-app.js');
    const { getFirestore, doc, setDoc, onSnapshot, enableIndexedDbPersistence } = await import('https://www.gstatic.com/firebasejs/11.0.0/firebase-firestore.js');

    const app = initializeApp(firebaseConfig);
    const db = getFirestore(app);
    await enableIndexedDbPersistence(db).catch(() => {});

    const shopDoc = doc(db, 'shops', 'main');
    setSyncStatus('Cloud Synced');

    onSnapshot(shopDoc, (snap) => {
      if (snap.exists() && window.applyRemoteState) {
        window.applyRemoteState(snap.data());
      }
    });

    window.pushToFirebase = async (state) => {
      try {
        await setDoc(shopDoc, {
          products: state.products,
          transactions: state.transactions,
          updatedAt: new Date().toISOString()
        }, { merge: true });
      } catch (err) {
        setSyncStatus('Offline Queued');
      }
    };
  } catch (e) {
    setSyncStatus('Offline-Ready');
  }
}

initFirebase();
