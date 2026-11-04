// Dados em memória sincronizados com o Firestore (users/{uid}/clients, loans e meta/settings),
// e todas as operações que alteram os dados.
const Store = (() => {
  const LEGACY_KEY = 'gestao-emprestimos.db.v1';
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  const empty = () => ({
    version: 1,
    settings: { businessName: '', defaultRate: 10, defaultFreq: 'mensal', lastBackup: null },
    clients: [],
    loans: [],
  });

  let db = empty();
  const listeners = [];
  const errorListeners = [];
  let cloud = null; // { fb, fs, uid }
  let unsubs = [];
  const synced = new Map(); // "clients/id" | "loans/id" | "settings" -> JSON do que está no servidor

  // JSON com chaves ordenadas, para comparar com o que veio do Firestore.
  const stable = (v) =>
    Array.isArray(v) ? `[${v.map(stable).join(',')}]`
      : v && typeof v === 'object' ? `{${Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`
      : JSON.stringify(v ?? null);

  const notify = () => listeners.forEach((fn) => fn());

  // Conecta ao Firestore do usuário logado. Resolve quando os dados iniciais chegam.
  function connect(fb, fs, userId) {
    disconnect();
    cloud = { fb, fs, uid: userId };
    const root = `users/${userId}`;
    return new Promise((resolve) => {
      const pending = new Set(['clients', 'loans', 'settings']);
      const ready = (k) => { if (pending.delete(k) && !pending.size) resolve(); };
      const onErr = (e) => { errorListeners.forEach((fn) => fn(e)); ready('clients'); ready('loans'); ready('settings'); };

      for (const coll of ['clients', 'loans']) {
        unsubs.push(fb.onSnapshot(fb.collection(fs, `${root}/${coll}`), (snap) => {
          let changed = false;
          for (const ch of snap.docChanges()) {
            const key = `${coll}/${ch.doc.id}`;
            if (ch.type === 'removed') {
              synced.delete(key);
              db[coll] = db[coll].filter((x) => x.id !== ch.doc.id);
              changed = true;
              continue;
            }
            const data = { ...ch.doc.data(), id: ch.doc.id };
            const json = stable(data);
            synced.set(key, json);
            const i = db[coll].findIndex((x) => x.id === data.id);
            if (i < 0) { db[coll].push(data); changed = true; }
            else if (stable(db[coll][i]) !== json) { db[coll][i] = data; changed = true; }
          }
          ready(coll);
          if (changed) notify();
        }, onErr));
      }
      unsubs.push(fb.onSnapshot(fb.doc(fs, `${root}/meta/settings`), (snap) => {
        if (snap.exists()) {
          const data = { ...empty().settings, ...snap.data() };
          synced.set('settings', stable(snap.data()));
          if (stable(data) !== stable(db.settings)) { db.settings = data; notify(); }
        }
        ready('settings');
      }, onErr));
    });
  }

  function disconnect() {
    unsubs.forEach((u) => u());
    unsubs = [];
    synced.clear();
    cloud = null;
    db = empty();
  }

  // Grava no Firestore só o que mudou desde a última sincronização.
  function save() {
    notify();
    if (!cloud) return;
    const { fb, fs, uid: userId } = cloud;
    const root = `users/${userId}`;
    const ops = [];
    const seen = new Set();
    for (const coll of ['clients', 'loans']) {
      for (const item of db[coll]) {
        const key = `${coll}/${item.id}`;
        seen.add(key);
        const json = stable(item);
        if (synced.get(key) !== json) { ops.push(['set', key, item]); synced.set(key, json); }
      }
    }
    for (const key of [...synced.keys()]) {
      if (key !== 'settings' && !seen.has(key)) { ops.push(['delete', key]); synced.delete(key); }
    }
    const sjson = stable(db.settings);
    if (synced.get('settings') !== sjson) { ops.push(['set', 'meta/settings', db.settings]); synced.set('settings', sjson); }

    for (let i = 0; i < ops.length; i += 450) {
      const batch = fb.writeBatch(fs);
      for (const [op, path, data] of ops.slice(i, i + 450)) {
        const ref = fb.doc(fs, `${root}/${path}`);
        if (op === 'set') batch.set(ref, JSON.parse(JSON.stringify(data)));
        else batch.delete(ref);
      }
      batch.commit().catch((e) => errorListeners.forEach((fn) => fn(e)));
    }
  }

  // Dados do sistema antigo (salvos só no navegador), para enviar à nuvem no primeiro acesso.
  function legacyData() {
    try {
      const data = JSON.parse(localStorage.getItem(LEGACY_KEY) || 'null');
      return data && (data.clients?.length || data.loans?.length) ? data : null;
    } catch {
      return null;
    }
  }
  function clearLegacy() {
    try { localStorage.removeItem(LEGACY_KEY); } catch {}
  }

  const get = () => db;
  const onChange = (fn) => listeners.push(fn);
  const onError = (fn) => errorListeners.push(fn);
  const isEmpty = () => !db.clients.length && !db.loans.length;
  const client = (id) => db.clients.find((c) => c.id === id);
  const loan = (id) => db.loans.find((l) => l.id === id);
  const clientRate = (c) => (c && c.customRate != null ? c.customRate : db.settings.defaultRate);

  function updateSettings(patch) {
    Object.assign(db.settings, patch);
    save();
  }

  function saveClient(data) {
    if (data.id) {
      Object.assign(client(data.id), data);
    } else {
      data.id = uid();
      data.createdAt = Calc.todayISO();
      db.clients.push(data);
    }
    save();
    return data.id;
  }

  function deleteClient(id) {
    db.loans = db.loans.filter((l) => l.clientId !== id);
    db.clients = db.clients.filter((c) => c.id !== id);
    save();
  }

  function createLoan({ clientId, principal, rate, count, freq, startDate, firstDue, notes }) {
    const sim = Calc.simulate({ principal, rate, count, freq });
    const dates = Calc.dueDates(firstDue, count, freq);
    const l = {
      id: uid(), clientId, principal, rate, freq, startDate, notes,
      createdAt: Calc.todayISO(),
      installments: dates.map((due, i) => ({ id: uid(), n: i + 1, due, amount: sim.amounts[i], payments: [] })),
    };
    db.loans.push(l);
    save();
    return l.id;
  }

  // Edita o empréstimo. Se "recalc", refaz os valores das parcelas mantendo os pagamentos já lançados.
  function updateLoan(id, { principal, rate, notes, startDate, recalc }) {
    const l = loan(id);
    Object.assign(l, { principal, rate, notes, startDate });
    if (recalc) {
      const sim = Calc.simulate({ principal, rate, count: l.installments.length, freq: l.freq });
      l.installments.forEach((inst, i) => (inst.amount = sim.amounts[i]));
    }
    save();
  }

  function deleteLoan(id) {
    db.loans = db.loans.filter((l) => l.id !== id);
    save();
  }

  function updateInstallment(loanId, instId, { amount, due }) {
    const inst = loan(loanId).installments.find((i) => i.id === instId);
    Object.assign(inst, { amount, due });
    save();
  }

  function addInstallment(loanId, { amount, due }) {
    const l = loan(loanId);
    l.installments.push({ id: uid(), n: l.installments.length + 1, due, amount, payments: [] });
    l.installments.sort((a, b) => a.due.localeCompare(b.due)).forEach((i, k) => (i.n = k + 1));
    save();
  }

  function deleteInstallment(loanId, instId) {
    const l = loan(loanId);
    l.installments = l.installments.filter((i) => i.id !== instId);
    l.installments.forEach((i, k) => (i.n = k + 1));
    save();
  }

  // Lança o pagamento na parcela escolhida; o que sobrar vai para as próximas parcelas em aberto.
  // Retorna o valor que sobrou sem parcela para receber (troco/excedente).
  function pay(loanId, instId, { amount, date, note }) {
    const l = loan(loanId);
    const start = l.installments.findIndex((i) => i.id === instId);
    let left = Calc.round2(amount);
    const ordered = [...l.installments.slice(start), ...l.installments.slice(0, start)];
    for (const inst of ordered) {
      if (left <= Calc.EPS) break;
      const rem = Calc.instRemaining(inst);
      if (rem <= Calc.EPS) continue;
      const part = Math.min(rem, left);
      inst.payments.push({ id: uid(), date, amount: Calc.round2(part), note });
      left = Calc.round2(left - part);
    }
    save();
    return left;
  }

  function deletePayment(loanId, instId, payId) {
    const inst = loan(loanId).installments.find((i) => i.id === instId);
    inst.payments = inst.payments.filter((p) => p.id !== payId);
    save();
  }

  function exportJSON() {
    db.settings.lastBackup = Calc.todayISO();
    save();
    return JSON.stringify(db, null, 2);
  }

  function importJSON(text) {
    const data = JSON.parse(text);
    if (!Array.isArray(data.clients) || !Array.isArray(data.loans)) throw new Error('Arquivo inválido');
    db.clients = data.clients;
    db.loans = data.loans;
    db.settings = { ...empty().settings, ...data.settings };
    save();
  }

  function reset() {
    db.clients = [];
    db.loans = [];
    db.settings = empty().settings;
    save();
  }

  function loadDemo() {
    const t = Calc.todayISO();
    const mk = (name, phone, customRate) => saveClient({ name, phone, doc: '', address: '', notes: '', customRate });
    const ana = mk('Ana Paula Souza', '(81) 99876-1234', null);
    const joao = mk('João Batista Lima', '(81) 98765-4321', 15);
    const carla = mk('Carla Mendes', '(81) 99123-5566', 8);
    const l1 = createLoan({ clientId: ana, principal: 2000, rate: 10, count: 4, freq: 'mensal',
      startDate: Calc.addMonthsISO(t, -3), firstDue: Calc.addMonthsISO(t, -2), notes: '' });
    const l2 = createLoan({ clientId: joao, principal: 1000, rate: 15, count: 2, freq: 'mensal',
      startDate: Calc.addMonthsISO(t, -2), firstDue: Calc.addMonthsISO(t, -1), notes: 'Combinado pagar no dia 10' });
    createLoan({ clientId: carla, principal: 5000, rate: 8, count: 6, freq: 'mensal',
      startDate: t, firstDue: Calc.addMonthsISO(t, 1), notes: '' });
    const L1 = loan(l1);
    pay(l1, L1.installments[0].id, { amount: L1.installments[0].amount, date: L1.installments[0].due, note: '' });
    pay(l1, L1.installments[1].id, { amount: 300, date: L1.installments[1].due, note: 'Pagou parte, resto semana que vem' });
    const L2 = loan(l2);
    pay(l2, L2.installments[0].id, { amount: L2.installments[0].amount, date: Calc.addDaysISO(L2.installments[0].due, 3), note: '' });
  }

  return {
    connect, disconnect, legacyData, clearLegacy, onError, isEmpty,
    get, onChange, client, loan, clientRate, updateSettings, saveClient, deleteClient,
    createLoan, updateLoan, deleteLoan, updateInstallment, addInstallment, deleteInstallment,
    pay, deletePayment, exportJSON, importJSON, reset, loadDemo,
  };
})();
