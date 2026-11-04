// Configuração do projeto Firebase (Console > Configurações do projeto > Seus apps > Web).
// Não é segredo: vai junto com o site. Quem protege os dados é o firestore.rules.
export const firebaseConfig = {
  apiKey: "AIzaSyBWKK8ZBCLuTNFnLrYLxFm4CdeybbZYGCo",
  authDomain: "agiota-5aa03.firebaseapp.com",
  projectId: "agiota-5aa03",
  storageBucket: "agiota-5aa03.firebasestorage.app",
  messagingSenderId: "100828768960",
  appId: "1:100828768960:web:5c48ca731243a09e935b25",
};

// Rodando em localhost (npm run dev) o app usa os emuladores, com dados de teste
// separados do projeto real. Pra apontar o localhost pro projeto real: ?prod
export const useEmulators =
  ["localhost", "127.0.0.1"].includes(location.hostname) && !new URLSearchParams(location.search).has("prod");
