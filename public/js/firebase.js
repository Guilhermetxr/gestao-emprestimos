// Inicialização do Firebase (SDK modular via CDN, sem build).
const V = "12.3.0";
const base = `https://www.gstatic.com/firebasejs/${V}`;

const appMod = await import(`${base}/firebase-app.js`);
const authMod = await import(`${base}/firebase-auth.js`);
const fsMod = await import(`${base}/firebase-firestore.js`);

import { firebaseConfig as realConfig, useEmulators } from "./firebase-config.js";

// Nos emuladores o projeto é "demo-agiota" (dados locais, nunca toca o projeto real)
const firebaseConfig = useEmulators
  ? { ...realConfig, apiKey: "demo-key", projectId: "demo-agiota", authDomain: "demo-agiota.firebaseapp.com" }
  : realConfig;
export const isEmulator = useEmulators;

export const app = appMod.initializeApp(firebaseConfig);
export const auth = authMod.getAuth(app);

// Cache offline persistente: funciona sem internet e sincroniza quando a conexão volta.
let db;
try {
  db = fsMod.initializeFirestore(app, {
    ignoreUndefinedProperties: true,
    localCache: fsMod.persistentLocalCache({ tabManager: fsMod.persistentMultipleTabManager() }),
  });
} catch {
  db = fsMod.getFirestore(app);
}
export { db };

if (isEmulator) {
  const host = location.hostname || "127.0.0.1";
  authMod.connectAuthEmulator(auth, `http://${host}:9099`, { disableWarnings: true });
  fsMod.connectFirestoreEmulator(db, host, 8080);
}

export const fb = { ...authMod, ...fsMod };
