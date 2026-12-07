// Tests firebase/firestore.rules in the Firestore emulator (needs Java). From this folder:
//   npm i --no-save firebase-tools firebase @firebase/rules-unit-testing --legacy-peer-deps
//   npx firebase emulators:exec --only firestore --project demo-deca "node rules.test.mjs"
// (with a firebase.json that names firestore.rules and port 8085)
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, getDocs, collection, writeBatch, serverTimestamp, updateDoc, deleteDoc } from 'firebase/firestore';
import fs from 'node:fs';
const env = await initializeTestEnvironment({ projectId: 'demo-deca', firestore: { rules: fs.readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8085 } });
const anon = env.unauthenticatedContext().firestore();
const keeper = env.authenticatedContext('k', { email: 'scorekeeper@garagegames.org' }).firestore();
const other = env.authenticatedContext('o', { email: 'someone@example.com' }).firestore();
const E = 'deca/deca-2027';
const signup = (db, id, s, entrantName = s.name, extra = {}) => {
  const b = writeBatch(db);
  b.set(doc(db, `${E}/signups/${id}`), { ...s, createdAt: serverTimestamp() });
  if (entrantName !== null) b.set(doc(db, `${E}/entrants/${id}`), { name: entrantName, createdAt: serverTimestamp(), ...extra });
  return b.commit();
};
const t = async (label, p) => { try { await p; console.log('ok  ', label); } catch (e) { console.log('FAIL', label, e.message.split('\n')[0]); process.exitCode = 1; } };
const S = { name: 'Ann', contact: 'a@x', note: '' };
await t('sign-up + entrant together', assertSucceeds(signup(anon, 'a1', S)));
await t('sign-up without entrant denied', assertFails(signup(anon, 'a2', S, null)));
await t('entrant with a different name denied', assertFails(signup(anon, 'a3', S, 'Bob')));
await t('entrant with extra field denied', assertFails(signup(anon, 'a4', S, 'Ann', { confirmed: true })));
await t('entrant alone denied', assertFails(setDoc(doc(anon, `${E}/entrants/a5`), { name: 'Zed', createdAt: serverTimestamp() })));
await t('public reads entrants', assertSucceeds(getDocs(collection(anon, `${E}/entrants`))));
await t('public cannot read sign-ups', assertFails(getDocs(collection(anon, `${E}/signups`))));
await t('other account cannot read sign-ups', assertFails(getDocs(collection(other, `${E}/signups`))));
await t('public cannot change an entrant', assertFails(updateDoc(doc(anon, `${E}/entrants/a1`), { name: 'X' })));
await t('public reads competition', assertSucceeds(getDoc(doc(anon, E))));
await t('public cannot write competition', assertFails(setDoc(doc(anon, E), { x: 1 })));
await t('keeper writes competition', assertSucceeds(setDoc(doc(keeper, E), { competitors: [] })));
await t('keeper reads sign-ups', assertSucceeds(getDocs(collection(keeper, `${E}/signups`))));
const add = writeBatch(keeper); add.update(doc(keeper, `${E}/signups/a1`), { added: true }); add.set(doc(keeper, `${E}/entrants/a1`), { confirmed: true }, { merge: true });
await t('keeper marks added + confirmed', assertSucceeds(add.commit()));
const add2 = writeBatch(keeper); add2.set(doc(keeper, `${E}/entrants/old`), { confirmed: true }, { merge: true });
await t('keeper confirm on old sign-up without entrant', assertSucceeds(add2.commit()));
const del = writeBatch(keeper); del.delete(doc(keeper, `${E}/signups/a1`)); del.delete(doc(keeper, `${E}/entrants/a1`));
await t('keeper deletes both', assertSucceeds(del.commit()));
await env.cleanup();
