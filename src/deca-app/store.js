// Where a DECA³THLON edition's data is kept: Firestore (deca/<edition> for the competition,
// deca/<edition>/signups/* for sign-ups), or this browser's localStorage until Firebase is set up.
// Changes are sent as small patches ({ 'scores.game-01.ab12cd': 7 }) so a phone and an iPad
// entering scores at the same time don't overwrite each other.
import { firebaseConfig, keeperEmail } from './firebase-config.js';

const SDK = 'https://www.gstatic.com/firebasejs/13.4.0/';
export const usingFirebase = Boolean(firebaseConfig?.apiKey && firebaseConfig?.projectId);

// Applies a patch to a plain object. A value of null removes the field.
export function applyPatch(obj, patch) {
  const out = structuredClone(obj || {});
  for (const [key, value] of Object.entries(patch)) {
    const parts = key.split('.');
    let o = out;
    for (const p of parts.slice(0, -1)) o = (o[p] && typeof o[p] === 'object') ? o[p] : (o[p] = {});
    const last = parts[parts.length - 1];
    if (value === null) delete o[last]; else o[last] = value;
  }
  return out;
}

export async function openStore(edition, { auth = false } = {}) {
  return usingFirebase ? firebaseStore(edition, auth) : localStore(edition);
}

// ---- Without Firebase: this browser only (for trying the pages out) ----
function localStore(edition) {
  const key = `deca:${edition}`, signKey = `deca:${edition}:signups`, authKey = `deca:${edition}:keeper`;
  const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const write = (k, v) => { localStorage.setItem(k, JSON.stringify(v)); fire(); };
  const listeners = new Set();
  const fire = () => listeners.forEach(f => f());
  addEventListener('storage', e => { if (e.key?.startsWith(`deca:${edition}`)) fire(); });
  const watch = f => { listeners.add(f); f(); return () => listeners.delete(f); };
  let authCb = () => {};
  const signups = () => read(signKey) || [];
  return {
    mode: 'local',
    subscribe: cb => watch(() => cb(read(key), { pending: false, fromCache: false })),
    create: async comp => write(key, comp),
    update: async patch => write(key, applyPatch(read(key), patch)),
    addSignup: async s => write(signKey, [...signups(), { ...s, id: Math.random().toString(36).slice(2, 10), createdAt: Date.now() }]),
    subscribeSignups: cb => watch(() => cb(signups())),
    updateSignup: async (id, patch) => write(signKey, signups().map(s => s.id === id ? { ...s, ...patch } : s)),
    deleteSignup: async id => write(signKey, signups().filter(s => s.id !== id)),
    onAuth(cb) { authCb = cb; cb(localStorage.getItem(authKey) ? { local: true } : null); },
    async signIn() { localStorage.setItem(authKey, '1'); authCb({ local: true }); },
    async signOut() { localStorage.removeItem(authKey); authCb(null); },
  };
}

// ---- Firebase ----
async function firebaseStore(edition, withAuth) {
  const [{ initializeApp }, fs] = await Promise.all([
    import(`${SDK}firebase-app.js`),
    import(`${SDK}firebase-firestore.js`),
  ]);
  const app = initializeApp(firebaseConfig);
  // The scorekeeper keeps a copy on the device, so it works through patchy garage Wi-Fi: changes
  // made offline are sent when the connection comes back.
  let db;
  if (withAuth) {
    try { db = fs.initializeFirestore(app, { localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) }); }
    catch { db = fs.getFirestore(app); }
  } else db = fs.getFirestore(app);
  const ref = fs.doc(db, 'deca', edition);
  const signupsRef = fs.collection(db, 'deca', edition, 'signups');
  const a = withAuth ? await import(`${SDK}firebase-auth.js`) : null;
  const auth = a ? a.getAuth(app) : null;
  const toFirestore = patch => Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, v === null ? fs.deleteField() : v]));
  return {
    mode: 'firebase',
    subscribe: (cb, onError) => fs.onSnapshot(ref, { includeMetadataChanges: true },
      snap => cb(snap.exists() ? snap.data() : null, { pending: snap.metadata.hasPendingWrites, fromCache: snap.metadata.fromCache }),
      err => onError?.(err)),
    create: comp => fs.setDoc(ref, { ...comp, updatedAt: fs.serverTimestamp() }),
    update: patch => fs.updateDoc(ref, { ...toFirestore(patch), updatedAt: fs.serverTimestamp() }),
    addSignup: s => fs.addDoc(signupsRef, { ...s, createdAt: fs.serverTimestamp() }),
    subscribeSignups: (cb, onError) => fs.onSnapshot(fs.query(signupsRef, fs.orderBy('createdAt')),
      snap => cb(snap.docs.map(d => ({ id: d.id, ...d.data(), createdAt: d.data().createdAt?.toMillis?.() ?? Date.now() }))),
      err => onError?.(err)),
    updateSignup: (id, patch) => fs.updateDoc(fs.doc(signupsRef, id), patch),
    deleteSignup: id => fs.deleteDoc(fs.doc(signupsRef, id)),
    onAuth: cb => (auth ? a.onAuthStateChanged(auth, u => cb(u ? { email: u.email } : null)) : cb(null)),
    signIn: password => a.signInWithEmailAndPassword(auth, keeperEmail, password),
    signOut: () => a.signOut(auth),
  };
}
