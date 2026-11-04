// Boot: login com e-mail e senha, conexão com o Firestore e início do app.
const $ = (s) => document.querySelector(s);
const authBox = $('#auth');
const form = $('#auth-form');
const errorEl = $('#auth-error');
let mode = 'login'; // login | signup | reset

const ERRORS = {
  'auth/invalid-credential': 'E-mail ou senha incorretos.',
  'auth/wrong-password': 'E-mail ou senha incorretos.',
  'auth/user-not-found': 'E-mail ou senha incorretos.',
  'auth/invalid-email': 'Esse e-mail não parece válido.',
  'auth/email-already-in-use': 'Já existe uma conta com esse e-mail. Use “Entrar”.',
  'auth/weak-password': 'A senha precisa ter pelo menos 6 caracteres.',
  'auth/too-many-requests': 'Muitas tentativas. Espere alguns minutos e tente de novo.',
  'auth/network-request-failed': 'Sem conexão com a internet.',
  'auth/operation-not-allowed': 'Login por e-mail e senha não está ativado no Firebase.',
};
const message = (e) => ERRORS[e?.code] || 'Não foi possível concluir. Tente de novo.';

function setMode(m) {
  mode = m;
  errorEl.textContent = '';
  $('#auth-title').textContent = { login: 'Entrar', signup: 'Criar conta', reset: 'Recuperar senha' }[m];
  $('#auth-submit').textContent = { login: 'Entrar', signup: 'Criar conta', reset: 'Enviar link de recuperação' }[m];
  form.password.closest('.field').classList.toggle('hidden', m === 'reset');
  form.password.autocomplete = m === 'signup' ? 'new-password' : 'current-password';
  $('#auth-to-signup').classList.toggle('hidden', m !== 'login');
  $('#auth-to-reset').classList.toggle('hidden', m !== 'login');
  $('#auth-to-login').classList.toggle('hidden', m === 'login');
}

function showAuth(text = '') {
  document.body.classList.add('locked');
  authBox.classList.remove('loading');
  errorEl.textContent = text;
  form.email.focus();
}

try {
  const { auth, db, fb, isEmulator } = await import('./firebase.js');
  if (isEmulator) $('#auth-env').textContent = 'Modo de teste (emuladores locais)';

  $('#auth-to-signup').addEventListener('click', () => setMode('signup'));
  $('#auth-to-reset').addEventListener('click', () => setMode('reset'));
  $('#auth-to-login').addEventListener('click', () => setMode('login'));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = form.email.value.trim();
    const password = form.password.value;
    if (!email) return (errorEl.textContent = 'Informe o e-mail.');
    if (mode !== 'reset' && !password) return (errorEl.textContent = 'Informe a senha.');
    const btn = $('#auth-submit');
    btn.disabled = true;
    errorEl.textContent = '';
    try {
      if (mode === 'login') await fb.signInWithEmailAndPassword(auth, email, password);
      else if (mode === 'signup') await fb.createUserWithEmailAndPassword(auth, email, password);
      else {
        await fb.sendPasswordResetEmail(auth, email);
        setMode('login');
        errorEl.textContent = 'Se o e-mail estiver cadastrado, enviamos um link para criar uma nova senha.';
      }
    } catch (err) {
      errorEl.textContent = message(err);
    } finally {
      btn.disabled = false;
    }
  });

  let started = false;
  fb.onAuthStateChanged(auth, async (user) => {
    if (!user) {
      if (started) location.reload();
      return showAuth();
    }
    if (started) return;
    started = true;
    authBox.classList.add('loading');
    await Store.connect(fb, db, user.uid);
    document.body.classList.remove('locked');
    form.reset();

    const ui = window.startApp({
      user,
      signOut: () => fb.signOut(auth),
    });

    // Primeiro acesso: leva para a nuvem o que estava salvo só neste navegador.
    const legacy = Store.legacyData();
    if (legacy && Store.isEmpty()) {
      ui.confirmAction('Enviar dados para a nuvem?',
        `Encontramos ${legacy.clients.length} cliente(s) e ${legacy.loans.length} empréstimo(s) salvos neste aparelho. Enviar para a sua conta?`,
        'Enviar para a nuvem', () => {
          Store.importJSON(JSON.stringify(legacy));
          Store.clearLegacy();
          ui.toast('Dados enviados para a nuvem.');
        });
    }
  });
} catch (e) {
  console.error(e);
  showAuth('Não foi possível conectar. Verifique a internet e recarregue a página.');
}
