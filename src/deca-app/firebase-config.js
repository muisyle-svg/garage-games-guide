// Firebase project for the DECA³THLON sign-ups, scorekeeper and standings.
// Paste the values from Firebase console → Project settings → Your apps → Web app → "SDK setup
// and configuration" → Config. They are public by design: the Firestore rules
// (firebase/firestore.rules) decide who can save.
// Leave apiKey empty to try the pages without Firebase: everything is then kept in this browser only.
export const firebaseConfig = {
  apiKey: 'AIzaSyDQW6qjKO3Xqly1UwD4yZL27lrNU-wqAr8',
  authDomain: 'ggdecathlon.firebaseapp.com',
  projectId: 'ggdecathlon',
  storageBucket: 'ggdecathlon.firebasestorage.app',
  messagingSenderId: '345644522798',
  appId: '1:345644522798:web:62f47224ca4cfe77f7aebf',
};

// The one Firebase sign-in the scorekeeper uses (Authentication → Users → Add user, with the
// scorekeeper password). It doesn't need to be a real mailbox; only the password is typed.
export const keeperEmail = 'scorekeeper@garagegames.org';
