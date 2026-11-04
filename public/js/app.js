// Telas, formulários e navegação. Iniciado pelo main.js depois do login.
window.startApp = ({ user, signOut }) => {
  const $ = (s, el = document) => el.querySelector(s);
  const view = $('#view');
  const state = { month: Calc.currentMonth(), clientMonth: Calc.currentMonth(), loanFilter: 'ativos', search: '' };

  // ---------- formatação ----------
  const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const money = (v) => BRL.format(v || 0);
  const pct = (v) => `${String(Calc.round2(v)).replace('.', ',')}%`;
  const date = (s) => (s ? s.split('-').reverse().join('/') : '—');
  const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const monthLabel = (ym) => { const [y, m] = ym.split('-'); return `${MONTHS[m - 1]} de ${y}`; };
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const monthShort = (ym) => MONTHS[ym.split('-')[1] - 1].slice(0, 3);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const moneyInput = (v) => (v == null || v === '' ? '' : String(Calc.round2(v)).replace('.', ','));

  function parseNum(v) {
    if (v == null) return NaN;
    let s = String(v).replace(/[R$\s%]/g, '');
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); // "1.000" = mil
    return s === '' ? NaN : Number(s);
  }

  const STATUS = {
    pago: ['Pago', 'ok'], parcial: ['Parcial', 'warn'], atrasado: ['Atrasado', 'bad'], pendente: ['Pendente', 'muted'],
    quitado: ['Quitado', 'ok'], em_dia: ['Em dia', 'info'],
  };
  const badge = (key, extra = '') => `<span class="badge ${STATUS[key][1]}">${STATUS[key][0]}${extra}</span>`;

  function instBadge(inst) {
    const st = Calc.instStatus(inst);
    if (st === 'atrasado' && Calc.instPaid(inst) > 0) return badge('atrasado', ' · parcial');
    return badge(st);
  }

  function clientStatus(clientId) {
    const loans = Store.get().loans.filter((l) => l.clientId === clientId).map((l) => Calc.loanTotals(l));
    if (!loans.length) return '<span class="badge muted">Sem empréstimo</span>';
    if (loans.some((t) => t.status === 'atrasado')) return badge('atrasado');
    if (loans.every((t) => t.status === 'quitado')) return badge('quitado');
    return badge('em_dia');
  }

  const rateLabel = (c) =>
    c.customRate != null
      ? `<span class="rate custom" title="Taxa personalizada">${pct(c.customRate)} a.m.</span>`
      : `<span class="rate" title="Taxa padrão das configurações">${pct(Store.get().settings.defaultRate)} a.m. · padrão</span>`;

  // ---------- componentes ----------
  const kpi = (label, value, sub = '', tone = '') =>
    `<div class="kpi ${tone}"><span class="kpi-label">${label}</span><strong class="kpi-value">${value}</strong>${sub ? `<span class="kpi-sub">${sub}</span>` : ''}</div>`;

  const monthPicker = (key, value) => `
    <div class="month-picker">
      <button class="icon-btn" data-action="month-prev" data-key="${key}" aria-label="Mês anterior">‹</button>
      <label class="month-label"><span>${cap(monthLabel(value))}</span>
        <input type="month" value="${value}" data-action="month-set" data-key="${key}" aria-label="Escolher mês">
      </label>
      <button class="icon-btn" data-action="month-next" data-key="${key}" aria-label="Próximo mês">›</button>
    </div>`;

  const progress = (ratio) => `<div class="progress"><span style="width:${Math.min(100, Math.max(0, ratio * 100)).toFixed(1)}%"></span></div>`;

  function chart(db, endMonth, clientId = null) {
    const months = Array.from({ length: 6 }, (_, i) => Calc.shiftMonth(endMonth, i - 5));
    const data = months.map((ym) => ({ ym, ...Calc.monthMetrics(db, ym, clientId) }));
    const max = Math.max(1, ...data.flatMap((d) => [d.received, d.lent]));
    const W = 600, H = 200, pad = 28, gw = (W - pad) / 6, bw = Math.min(26, gw / 3.2);
    const y = (v) => H - pad - (v / max) * (H - pad - 12);
    const bars = data.map((d, i) => {
      const x = pad + i * gw + gw / 2;
      const cur = d.ym === endMonth ? ' current' : '';
      return `
        <g class="bar-group${cur}">
          <title>${monthLabel(d.ym)}: recebido ${money(d.received)}, juros ${money(d.interestReceived)}, emprestado ${money(d.lent)}</title>
          <rect class="bar lent" x="${x - bw - 2}" y="${y(d.lent)}" width="${bw}" height="${H - pad - y(d.lent)}" rx="3"/>
          <rect class="bar received" x="${x + 2}" y="${y(d.received)}" width="${bw}" height="${H - pad - y(d.received)}" rx="3"/>
          <rect class="bar interest" x="${x + 2}" y="${y(d.interestReceived)}" width="${bw}" height="${H - pad - y(d.interestReceived)}" rx="3"/>
          <text x="${x}" y="${H - 8}" text-anchor="middle">${monthShort(d.ym)}</text>
        </g>`;
    }).join('');
    return `
      <div class="card">
        <div class="card-head"><h3>Últimos 6 meses</h3>
          <div class="legend"><span><i class="lg lent"></i>Emprestado</span><span><i class="lg received"></i>Recebido</span><span><i class="lg interest"></i>Juros</span></div>
        </div>
        <svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Gráfico de emprestado, recebido e juros nos últimos 6 meses">
          <line class="axis" x1="${pad}" x2="${W}" y1="${H - pad}" y2="${H - pad}"/>
          ${bars}
        </svg>
      </div>`;
  }

  function dueRow(loan, inst, showClient = true) {
    const c = Store.client(loan.clientId);
    return `
      <li class="row">
        <a class="row-main" href="#/emprestimo/${loan.id}">
          <strong>${showClient ? esc(c?.name) : `Parcela ${inst.n}/${loan.installments.length}`}</strong>
          <span class="muted">${showClient ? `Parcela ${inst.n}/${loan.installments.length} · ` : ''}vence ${date(inst.due)}</span>
        </a>
        <div class="row-side">
          <span class="num">${money(Calc.instRemaining(inst))}</span>
          ${instBadge(inst)}
          <button class="btn sm primary" data-action="pay" data-loan="${loan.id}" data-inst="${inst.id}">Receber</button>
        </div>
      </li>`;
  }

  const emptyState = (title, text, action = '') =>
    `<div class="empty"><h3>${title}</h3><p>${text}</p>${action}</div>`;

  // ---------- telas ----------
  function renderDashboard() {
    const db = Store.get();
    if (!db.clients.length) {
      view.innerHTML = `
        <header class="page-head"><div><h1>Painel</h1></div></header>
        ${emptyState('Nenhum cliente cadastrado ainda',
          'Cadastre o primeiro cliente e lance um empréstimo. As métricas do mês aparecem aqui.',
          `<div class="actions"><button class="btn primary" data-action="new-client">Cadastrar cliente</button>
           <button class="btn" data-action="demo">Ver com dados de exemplo</button></div>`)}`;
      return;
    }
    const m = Calc.monthMetrics(db, state.month);
    const p = Calc.portfolio(db);
    const today = Calc.todayISO();
    const all = db.loans.flatMap((l) => l.installments.map((inst) => ({ l, inst })));
    const dueMonth = all
      .filter(({ inst }) => inst.due.slice(0, 7) === state.month && Calc.instRemaining(inst) > Calc.EPS && inst.due >= today)
      .sort((a, b) => a.inst.due.localeCompare(b.inst.due));
    const late = all
      .filter(({ inst }) => inst.due < today && Calc.instRemaining(inst) > Calc.EPS)
      .sort((a, b) => a.inst.due.localeCompare(b.inst.due));

    view.innerHTML = `
      <header class="page-head">
        <div><h1>Painel</h1><p class="muted">Resumo de ${monthLabel(state.month)}</p></div>
        ${monthPicker('month', state.month)}
      </header>

      <section class="kpis">
        ${kpi('Lucro (juros) no mês', money(m.interestReceived), 'parte dos pagamentos que é juros', 'accent')}
        ${kpi('Recebido no mês', money(m.received), 'todos os pagamentos lançados no mês')}
        ${kpi('Previsto no mês', money(m.expected), `${m.dueCount} parcela(s) vencendo`)}
        ${kpi('Emprestado no mês', money(m.lent), `${m.newLoans} empréstimo(s) novo(s)`)}
      </section>
      ${m.expected > 0 ? `<div class="card slim"><div class="card-head"><h3>Parcelas do mês: ${pct((m.collectionRate || 0) * 100)} recebido</h3><span class="num muted">falta ${money(m.expectedOpen)} de ${money(m.expected)}</span></div>${progress(m.expectedPaid / m.expected)}</div>` : ''}

      <h2 class="section-title">Carteira hoje</h2>
      <section class="kpis">
        ${kpi('Capital na rua', money(p.outstandingPrincipal), 'dinheiro seu que ainda não voltou')}
        ${kpi('Total a receber', money(p.remaining), `${p.activeLoans} empréstimo(s) ativo(s)`)}
        ${kpi('Em atraso', money(p.overdue), `${p.overdueLoans} empréstimo(s) atrasado(s)`, p.overdue > 0 ? 'danger' : '')}
        ${kpi('Lucro já recebido', money(p.interestReceivedTotal), `de ${money(p.expectedInterest)} em juros contratados`)}
      </section>

      ${chart(db, state.month)}

      <div class="grid-2">
        <div class="card">
          <div class="card-head"><h3>Em atraso</h3><span class="muted">${late.length}</span></div>
          ${late.length ? `<ul class="list">${late.map(({ l, inst }) => dueRow(l, inst)).join('')}</ul>` : '<p class="muted pad">Nenhuma parcela atrasada.</p>'}
        </div>
        <div class="card">
          <div class="card-head"><h3>A vencer em ${MONTHS[state.month.split('-')[1] - 1]}</h3><span class="muted">${dueMonth.length}</span></div>
          ${dueMonth.length ? `<ul class="list">${dueMonth.map(({ l, inst }) => dueRow(l, inst)).join('')}</ul>` : '<p class="muted pad">Nada a vencer neste mês.</p>'}
        </div>
      </div>`;
  }

  function renderClients() {
    const db = Store.get();
    const q = state.search.trim().toLowerCase();
    const list = db.clients
      .filter((c) => !q || c.name.toLowerCase().includes(q) || (c.phone || '').includes(q))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    view.innerHTML = `
      <header class="page-head">
        <div><h1>Clientes</h1><p class="muted">${db.clients.length} cadastrado(s)</p></div>
        <button class="btn primary" data-action="new-client">Novo cliente</button>
      </header>
      <div class="toolbar"><label class="search"><span class="sr-only">Buscar cliente</span>
        <input type="search" placeholder="Buscar por nome ou telefone" value="${esc(state.search)}" data-action="search"></label></div>
      ${!db.clients.length
        ? emptyState('Nenhum cliente ainda', 'Cadastre um cliente para lançar empréstimos e acompanhar os pagamentos.', '<button class="btn primary" data-action="new-client">Cadastrar cliente</button>')
        : !list.length ? emptyState('Nenhum cliente encontrado', `Nada com “${esc(state.search)}”.`)
        : `<div class="card"><ul class="list">${list.map((c) => {
            const p = Calc.portfolio(db, c.id);
            return `<li class="row">
              <a class="row-main" href="#/cliente/${c.id}"><strong>${esc(c.name)}</strong>
                <span class="muted">${esc(c.phone || 'sem telefone')} · ${rateLabel(c)}</span></a>
              <div class="row-side"><span class="num" title="Saldo a receber">${money(p.remaining)}</span>${clientStatus(c.id)}</div>
            </li>`;
          }).join('')}</ul></div>`}`;
  }

  function loanCard(l, showClient) {
    const t = Calc.loanTotals(l);
    const c = Store.client(l.clientId);
    return `
      <a class="loan-card" href="#/emprestimo/${l.id}">
        <div class="loan-top">
          <div><strong>${showClient ? esc(c?.name) : money(l.principal)}</strong>
            <span class="muted">${showClient ? `${money(l.principal)} · ` : ''}${pct(l.rate)} a.m. · ${l.installments.length}x ${Calc.FREQ[l.freq].label.toLowerCase()} · ${date(l.startDate)}</span></div>
          ${badge(t.status)}
        </div>
        ${progress(t.total ? t.paid / t.total : 0)}
        <div class="loan-foot"><span>Pago <b class="num">${money(t.paid)}</b></span><span>Falta <b class="num">${money(t.remaining)}</b></span>
          <span>${t.nextDue ? `Próx. ${date(t.nextDue.due)}` : `${t.paidCount}/${l.installments.length} parcelas`}</span></div>
      </a>`;
  }

  function renderClient(id) {
    const db = Store.get();
    const c = Store.client(id);
    if (!c) return notFound();
    const m = Calc.monthMetrics(db, state.clientMonth, id);
    const p = Calc.portfolio(db, id);
    const loans = db.loans.filter((l) => l.clientId === id).sort((a, b) => b.startDate.localeCompare(a.startDate));
    view.innerHTML = `
      <a class="back" href="#/clientes">‹ Clientes</a>
      <header class="page-head">
        <div><h1>${esc(c.name)}</h1>
          <p class="muted">${[c.phone, c.doc].filter(Boolean).map(esc).join(' · ') || 'Sem contato cadastrado'}</p>
          <p class="rate-line">Taxa de juros: ${rateLabel(c)} <button class="link" data-action="edit-client" data-id="${id}">alterar</button></p>
        </div>
        <div class="actions">
          <button class="btn" data-action="edit-client" data-id="${id}">Editar</button>
          <button class="btn primary" data-action="new-loan" data-client="${id}">Novo empréstimo</button>
        </div>
      </header>
      ${c.address || c.notes ? `<div class="card slim notes">${c.address ? `<p><b>Endereço:</b> ${esc(c.address)}</p>` : ''}${c.notes ? `<p>${esc(c.notes)}</p>` : ''}</div>` : ''}

      <div class="section-row"><h2 class="section-title">No mês</h2>${monthPicker('clientMonth', state.clientMonth)}</div>
      <section class="kpis">
        ${kpi('Pagou no mês', money(m.received), `${money(m.interestReceived)} de juros`, 'accent')}
        ${kpi('Previsto no mês', money(m.expected), `${m.dueCount} parcela(s)`)}
        ${kpi('Falta pagar no mês', money(m.expectedOpen), m.collectionRate == null ? '' : `${pct(m.collectionRate * 100)} pago`)}
        ${kpi('Pegou emprestado', money(m.lent), `${m.newLoans} empréstimo(s)`)}
      </section>

      <h2 class="section-title">Desde o início</h2>
      <section class="kpis">
        ${kpi('Total emprestado', money(p.lentTotal))}
        ${kpi('Total pago', money(p.receivedTotal), `${money(p.interestReceivedTotal)} de juros (lucro)`)}
        ${kpi('Saldo devedor', money(p.remaining), `capital: ${money(p.outstandingPrincipal)}`)}
        ${kpi('Em atraso', money(p.overdue), '', p.overdue > 0 ? 'danger' : '')}
      </section>

      ${chart(db, state.clientMonth, id)}

      <h2 class="section-title">Empréstimos</h2>
      ${loans.length ? `<div class="loan-grid">${loans.map((l) => loanCard(l, false)).join('')}</div>`
        : emptyState('Nenhum empréstimo', 'Lance o primeiro empréstimo deste cliente.', `<button class="btn primary" data-action="new-loan" data-client="${id}">Novo empréstimo</button>`)}

      <div class="danger-zone"><button class="btn ghost danger" data-action="delete-client" data-id="${id}">Excluir cliente</button></div>`;
  }

  function renderLoans() {
    const db = Store.get();
    const f = state.loanFilter;
    const loans = db.loans
      .map((l) => ({ l, t: Calc.loanTotals(l) }))
      .filter(({ t }) => f === 'todos' || (f === 'ativos' ? t.status !== 'quitado' : t.status === f))
      .sort((a, b) => b.l.startDate.localeCompare(a.l.startDate));
    const tab = (k, label) => `<button class="tab ${f === k ? 'on' : ''}" data-action="loan-filter" data-f="${k}">${label}</button>`;
    view.innerHTML = `
      <header class="page-head">
        <div><h1>Empréstimos</h1><p class="muted">${db.loans.length} no total</p></div>
        <button class="btn primary" data-action="new-loan">Novo empréstimo</button>
      </header>
      <div class="tabs">${tab('ativos', 'Ativos')}${tab('atrasado', 'Atrasados')}${tab('quitado', 'Quitados')}${tab('todos', 'Todos')}</div>
      ${loans.length ? `<div class="loan-grid">${loans.map(({ l }) => loanCard(l, true)).join('')}</div>`
        : emptyState('Nada por aqui', f === 'atrasado' ? 'Nenhum empréstimo atrasado.' : 'Nenhum empréstimo nesta lista.')}`;
  }

  function renderLoan(id) {
    const l = Store.loan(id);
    if (!l) return notFound();
    const c = Store.client(l.clientId);
    const t = Calc.loanTotals(l);
    view.innerHTML = `
      <a class="back" href="#/cliente/${c.id}">‹ ${esc(c.name)}</a>
      <header class="page-head">
        <div><h1>${money(l.principal)} <span class="h-sub">para ${esc(c.name)}</span></h1>
          <p class="muted">${date(l.startDate)} · ${pct(l.rate)} ao mês · ${l.installments.length} parcela(s) ${Calc.FREQ[l.freq].label.toLowerCase()}(s)</p>
          ${l.notes ? `<p class="note">${esc(l.notes)}</p>` : ''}
        </div>
        <div class="actions">${badge(t.status)}
          <button class="btn" data-action="edit-loan" data-id="${id}">Editar</button>
          ${t.nextDue ? `<button class="btn primary" data-action="pay" data-loan="${id}" data-inst="${t.nextDue.id}">Receber</button>` : ''}
        </div>
      </header>
      <section class="kpis">
        ${kpi('Total com juros', money(t.total), `${money(t.interest)} de juros`)}
        ${kpi('Pago', money(t.paid), `${money(t.interestReceived)} de juros`, 'accent')}
        ${kpi('Falta pagar', money(t.remaining), `capital: ${money(t.outstandingPrincipal)}`)}
        ${kpi('Em atraso', money(t.overdue), `${t.overdueCount} parcela(s)`, t.overdue > 0 ? 'danger' : '')}
      </section>
      <div class="card slim">${progress(t.total ? t.paid / t.total : 0)}</div>

      <div class="card">
        <div class="card-head"><h3>Parcelas</h3><button class="btn sm" data-action="add-inst" data-loan="${id}">Adicionar parcela</button></div>
        <div class="table-wrap"><table class="table">
          <thead><tr><th>#</th><th>Vencimento</th><th class="r">Valor</th><th class="r">Pago</th><th class="r">Falta</th><th>Situação</th><th></th></tr></thead>
          <tbody>${l.installments.map((inst) => `
            <tr>
              <td class="c-n">${inst.n}</td><td class="c-due" data-label="Parcela ${inst.n} · vence">${date(inst.due)}</td>
              <td class="r num c-amt" data-label="Valor">${money(inst.amount)}</td><td class="r num c-paid" data-label="Pago">${money(Calc.instPaid(inst))}</td>
              <td class="r num c-rem" data-label="Falta">${money(Calc.instRemaining(inst))}</td><td class="c-st">${instBadge(inst)}</td>
              <td class="r nowrap c-act">
                ${Calc.instRemaining(inst) > Calc.EPS ? `<button class="btn sm primary" data-action="pay" data-loan="${id}" data-inst="${inst.id}">Receber</button>` : ''}
                <button class="btn sm ghost" data-action="edit-inst" data-loan="${id}" data-inst="${inst.id}">Editar</button>
              </td>
            </tr>
            ${inst.payments.map((p) => `
            <tr class="pay-row"><td></td><td colspan="4">↳ Pagou <b class="num">${money(p.amount)}</b> em ${date(p.date)}${p.note ? ` · <span class="muted">${esc(p.note)}</span>` : ''}</td>
              <td colspan="2" class="r"><button class="btn sm ghost danger" data-action="delete-pay" data-loan="${id}" data-inst="${inst.id}" data-pay="${p.id}">Desfazer</button></td></tr>`).join('')}
          `).join('')}</tbody>
        </table></div>
      </div>
      <div class="danger-zone"><button class="btn ghost danger" data-action="delete-loan" data-id="${id}">Excluir empréstimo</button></div>`;
  }

  function renderSettings() {
    const s = Store.get().settings;
    const freqOpts = Object.entries(Calc.FREQ).map(([k, v]) => `<option value="${k}" ${s.defaultFreq === k ? 'selected' : ''}>${v.label}</option>`).join('');
    view.innerHTML = `
      <header class="page-head"><div><h1>Configurações</h1></div></header>
      <form class="card form" id="settings-form">
        <h3>Juros e padrões</h3>
        <div class="fields">
          <label class="field"><span>Taxa de juros padrão (% ao mês)</span>
            <input name="defaultRate" inputmode="decimal" value="${moneyInput(s.defaultRate)}" required>
            <small>Usada para todo cliente que não tem taxa personalizada. Empréstimos já lançados não mudam.</small></label>
          <label class="field"><span>Frequência padrão das parcelas</span><select name="defaultFreq">${freqOpts}</select></label>
          <label class="field"><span>Nome do negócio</span><input name="businessName" value="${esc(s.businessName)}" placeholder="Aparece no topo do sistema"></label>
        </div>
        <div class="actions"><button class="btn primary" type="submit">Salvar configurações</button></div>
      </form>

      <div class="card form">
        <h3>Backup dos dados</h3>
        <p class="muted">Os dados ficam salvos na nuvem e aparecem em qualquer aparelho em que você entrar com sua conta. O backup é uma cópia extra em arquivo, guarde de vez em quando.
          ${s.lastBackup ? `Último backup: <b>${date(s.lastBackup)}</b>.` : '<b>Nenhum backup feito ainda.</b>'}</p>
        <div class="actions">
          <button class="btn primary" data-action="export">Baixar backup</button>
          <label class="btn">Restaurar backup<input type="file" accept="application/json,.json" data-action="import" hidden></label>
        </div>
      </div>

      <div class="card form">
        <h3>Conta</h3>
        <p class="muted">Conectado como <b>${esc(user.email)}</b></p>
        <div class="actions"><button class="btn" data-action="logout">Sair da conta</button></div>
      </div>

      <div class="card form">
        <h3>Outros</h3>
        <div class="actions">
          <button class="btn" data-action="demo">Carregar dados de exemplo</button>
          <button class="btn ghost danger" data-action="reset">Apagar todos os dados</button>
        </div>
      </div>`;
    $('#settings-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const rate = parseNum(fd.get('defaultRate'));
      if (!(rate >= 0)) return toast('Informe uma taxa válida.', 'bad');
      Store.updateSettings({ defaultRate: rate, defaultFreq: fd.get('defaultFreq'), businessName: fd.get('businessName').trim() });
      toast('Configurações salvas.');
    });
  }

  function notFound() {
    view.innerHTML = emptyState('Não encontrado', 'Esse registro não existe mais.', '<a class="btn" href="#/painel">Voltar ao painel</a>');
  }

  // ---------- modal ----------
  const modal = $('#modal');
  function openModal(title, body, onSubmit, submitLabel = 'Salvar') {
    modal.innerHTML = `
      <form class="modal-box" novalidate>
        <header><h2>${title}</h2><button type="button" class="icon-btn" data-close aria-label="Fechar">×</button></header>
        <div class="modal-body">${body}</div>
        <p class="form-error" role="alert"></p>
        <footer><button type="button" class="btn ghost" data-close>Cancelar</button><button class="btn primary" type="submit">${submitLabel}</button></footer>
      </form>`;
    const form = modal.querySelector('form');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const err = onSubmit(new FormData(form), form);
      if (err) form.querySelector('.form-error').textContent = err;
      else closeModal();
    });
    modal.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', closeModal));
    modal.showModal();
    const first = form.querySelector('input:not([type=hidden]):not([type=radio]), select');
    first?.focus();
    return form;
  }
  function closeModal() { modal.close(); modal.innerHTML = ''; }
  modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });

  function confirmAction(title, text, label, fn) {
    openModal(title, `<p>${text}</p>`, () => { fn(); }, label);
    modal.querySelector('[type=submit]').classList.add('danger-fill');
  }

  // ---------- formulários ----------
  function clientForm(id) {
    const c = id ? Store.client(id) : { name: '', phone: '', doc: '', address: '', notes: '', customRate: null };
    const def = Store.get().settings.defaultRate;
    const custom = c.customRate != null;
    const form = openModal(id ? 'Editar cliente' : 'Novo cliente', `
      <div class="fields">
        <label class="field"><span>Nome</span><input name="name" value="${esc(c.name)}" required autocomplete="off"></label>
        <div class="field-row">
          <label class="field"><span>Telefone / WhatsApp</span><input name="phone" value="${esc(c.phone)}" inputmode="tel"></label>
          <label class="field"><span>CPF / documento</span><input name="doc" value="${esc(c.doc)}"></label>
        </div>
        <label class="field"><span>Endereço</span><input name="address" value="${esc(c.address)}"></label>
        <fieldset class="field">
          <legend>Taxa de juros deste cliente</legend>
          <div class="choice">
            <label><input type="radio" name="rateMode" value="default" ${custom ? '' : 'checked'}> Usar a padrão (${pct(def)} a.m.)</label>
            <label><input type="radio" name="rateMode" value="custom" ${custom ? 'checked' : ''}> Taxa personalizada</label>
          </div>
          <label class="field inline ${custom ? '' : 'hidden'}" data-custom><span>% ao mês</span>
            <input name="customRate" inputmode="decimal" value="${custom ? moneyInput(c.customRate) : ''}" placeholder="ex.: 15"></label>
        </fieldset>
        <label class="field"><span>Observações</span><textarea name="notes" rows="2">${esc(c.notes)}</textarea></label>
      </div>`, (fd) => {
      const name = fd.get('name').trim();
      if (!name) return 'Informe o nome do cliente.';
      let customRate = null;
      if (fd.get('rateMode') === 'custom') {
        customRate = parseNum(fd.get('customRate'));
        if (!(customRate >= 0)) return 'Informe a taxa personalizada.';
      }
      const saved = Store.saveClient({ ...(id ? { id } : {}), name, phone: fd.get('phone').trim(), doc: fd.get('doc').trim(),
        address: fd.get('address').trim(), notes: fd.get('notes').trim(), customRate });
      toast(id ? 'Cliente atualizado.' : 'Cliente cadastrado.');
      if (!id) location.hash = `#/cliente/${saved}`;
    });
    form.querySelectorAll('[name=rateMode]').forEach((r) => r.addEventListener('change', () => {
      const on = form.rateMode.value === 'custom';
      form.querySelector('[data-custom]').classList.toggle('hidden', !on);
      if (on) form.customRate.focus();
    }));
  }

  function loanForm(clientId) {
    const db = Store.get();
    if (!db.clients.length) return toast('Cadastre um cliente primeiro.', 'bad');
    const today = Calc.todayISO();
    const s = db.settings;
    const sel = clientId || '';
    const clientOpts = [...db.clients].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
      .map((c) => `<option value="${c.id}" ${c.id === sel ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
    const freqOpts = Object.entries(Calc.FREQ).map(([k, v]) => `<option value="${k}" ${s.defaultFreq === k ? 'selected' : ''}>${v.label}</option>`).join('');
    const firstDueFor = (freq, start) => (freq === 'mensal' ? Calc.addMonthsISO(start, 1) : Calc.addDaysISO(start, Calc.FREQ[freq].days));
    const form = openModal('Novo empréstimo', `
      <div class="fields">
        <label class="field"><span>Cliente</span><select name="clientId" required><option value="">Escolha…</option>${clientOpts}</select></label>
        <div class="field-row">
          <label class="field"><span>Valor emprestado (R$)</span><input name="principal" inputmode="decimal" placeholder="ex.: 1.000,00" required></label>
          <label class="field"><span>Juros (% ao mês)</span><input name="rate" inputmode="decimal" required><small data-rate-hint></small></label>
        </div>
        <div class="field-row">
          <label class="field"><span>Nº de parcelas</span><input name="count" type="number" min="1" max="360" value="1" required></label>
          <label class="field"><span>Frequência</span><select name="freq">${freqOpts}</select></label>
        </div>
        <div class="field-row">
          <label class="field"><span>Data do empréstimo</span><input name="startDate" type="date" value="${today}" required></label>
          <label class="field"><span>1º vencimento</span><input name="firstDue" type="date" value="${firstDueFor(s.defaultFreq, today)}" required></label>
        </div>
        <label class="field"><span>Observações</span><textarea name="notes" rows="2"></textarea></label>
        <div class="preview" data-preview></div>
      </div>`, (fd) => {
      const data = {
        clientId: fd.get('clientId'), principal: parseNum(fd.get('principal')), rate: parseNum(fd.get('rate')),
        count: parseInt(fd.get('count'), 10), freq: fd.get('freq'), startDate: fd.get('startDate'), firstDue: fd.get('firstDue'),
        notes: fd.get('notes').trim(),
      };
      if (!data.clientId) return 'Escolha o cliente.';
      if (!(data.principal > 0)) return 'Informe o valor emprestado.';
      if (!(data.rate >= 0)) return 'Informe a taxa de juros.';
      if (!(data.count >= 1)) return 'Informe o número de parcelas.';
      if (!data.startDate || !data.firstDue) return 'Informe as datas.';
      const newId = Store.createLoan(data);
      toast('Empréstimo lançado.');
      location.hash = `#/emprestimo/${newId}`;
    }, 'Lançar empréstimo');

    let dueTouched = false;
    const applyClientRate = () => {
      const c = Store.client(form.clientId.value);
      form.rate.value = moneyInput(Store.clientRate(c));
      form.querySelector('[data-rate-hint]').textContent = c
        ? c.customRate != null ? 'Taxa personalizada do cliente' : 'Taxa padrão — pode alterar só para este empréstimo'
        : '';
    };
    const update = () => {
      const principal = parseNum(form.principal.value), rate = parseNum(form.rate.value), count = parseInt(form.count.value, 10);
      const box = form.querySelector('[data-preview]');
      if (!(principal > 0) || !(rate >= 0) || !(count >= 1)) { box.innerHTML = '<span class="muted">Preencha valor, juros e parcelas para ver a simulação.</span>'; return; }
      const sim = Calc.simulate({ principal, rate, count, freq: form.freq.value });
      const same = sim.amounts.every((a) => a === sim.amounts[0]);
      box.innerHTML = `
        <div><span>Parcela</span><b class="num">${count}x ${money(sim.installment)}${same ? '' : '*'}</b></div>
        <div><span>Juros total</span><b class="num">${money(sim.interest)}</b></div>
        <div><span>Total a receber</span><b class="num">${money(sim.total)}</b></div>
        ${same ? '' : `<small class="muted">* última parcela de ${money(sim.amounts.at(-1))} para fechar os centavos</small>`}`;
    };
    form.clientId.addEventListener('change', () => { applyClientRate(); update(); });
    form.firstDue.addEventListener('change', () => (dueTouched = true));
    const syncDue = () => { if (!dueTouched && form.startDate.value) form.firstDue.value = firstDueFor(form.freq.value, form.startDate.value); };
    form.freq.addEventListener('change', () => { syncDue(); update(); });
    form.startDate.addEventListener('change', syncDue);
    ['principal', 'rate', 'count'].forEach((n) => form[n].addEventListener('input', update));
    applyClientRate();
    update();
    if (sel) form.principal.focus();
  }

  function editLoanForm(id) {
    const l = Store.loan(id);
    const hasPayments = l.installments.some((i) => i.payments.length);
    const form = openModal('Editar empréstimo', `
      <div class="fields">
        <div class="field-row">
          <label class="field"><span>Valor emprestado (R$)</span><input name="principal" inputmode="decimal" value="${moneyInput(l.principal)}" required></label>
          <label class="field"><span>Juros (% ao mês)</span><input name="rate" inputmode="decimal" value="${moneyInput(l.rate)}" required></label>
        </div>
        <label class="field"><span>Data do empréstimo</span><input name="startDate" type="date" value="${l.startDate}" required></label>
        <label class="check"><input type="checkbox" name="recalc" checked> Recalcular o valor das parcelas com o novo valor/juros
          ${hasPayments ? '<small class="muted">Os pagamentos já lançados são mantidos.</small>' : ''}</label>
        <label class="field"><span>Observações</span><textarea name="notes" rows="2">${esc(l.notes)}</textarea></label>
        <p class="muted small">Para mudar uma parcela específica (valor ou data), use “Editar” na linha da parcela.</p>
      </div>`, (fd) => {
      const principal = parseNum(fd.get('principal')), rate = parseNum(fd.get('rate'));
      if (!(principal > 0)) return 'Informe o valor emprestado.';
      if (!(rate >= 0)) return 'Informe a taxa de juros.';
      Store.updateLoan(id, { principal, rate, startDate: fd.get('startDate'), notes: fd.get('notes').trim(), recalc: !!fd.get('recalc') });
      toast('Empréstimo atualizado.');
    });
    return form;
  }

  function instForm(loanId, instId) {
    const l = Store.loan(loanId);
    const inst = instId ? l.installments.find((i) => i.id === instId) : null;
    const last = l.installments.at(-1);
    const due = inst ? inst.due : last ? (l.freq === 'mensal' ? Calc.addMonthsISO(last.due, 1) : Calc.addDaysISO(last.due, Calc.FREQ[l.freq].days)) : Calc.todayISO();
    const form = openModal(inst ? `Editar parcela ${inst.n}` : 'Adicionar parcela', `
      <div class="fields">
        <div class="field-row">
          <label class="field"><span>Valor da parcela (R$)</span><input name="amount" inputmode="decimal" value="${inst ? moneyInput(inst.amount) : ''}" required></label>
          <label class="field"><span>Vencimento</span><input name="due" type="date" value="${due}" required></label>
        </div>
        ${inst && inst.payments.length ? `<p class="muted small">Já pago nesta parcela: ${money(Calc.instPaid(inst))}</p>` : ''}
      </div>
      ${inst && !inst.payments.length && l.installments.length > 1 ? '<button type="button" class="btn sm ghost danger" data-del-inst>Remover esta parcela</button>' : ''}`, (fd) => {
      const amount = parseNum(fd.get('amount'));
      if (!(amount > 0)) return 'Informe o valor da parcela.';
      if (!fd.get('due')) return 'Informe o vencimento.';
      if (inst) Store.updateInstallment(loanId, instId, { amount: Calc.round2(amount), due: fd.get('due') });
      else Store.addInstallment(loanId, { amount: Calc.round2(amount), due: fd.get('due') });
      toast(inst ? 'Parcela atualizada.' : 'Parcela adicionada.');
    });
    form.querySelector('[data-del-inst]')?.addEventListener('click', () => {
      Store.deleteInstallment(loanId, instId);
      closeModal();
      toast('Parcela removida.');
    });
  }

  function payForm(loanId, instId) {
    const l = Store.loan(loanId);
    const c = Store.client(l.clientId);
    const inst = l.installments.find((i) => i.id === instId);
    const rem = Calc.instRemaining(inst);
    const totalRem = Calc.loanTotals(l).remaining;
    const form = openModal('Registrar pagamento', `
      <div class="pay-head">
        <div><strong>${esc(c.name)}</strong><span class="muted">Parcela ${inst.n}/${l.installments.length} · vence ${date(inst.due)}</span></div>
        <div class="r"><span class="muted">Falta nesta parcela</span><strong class="num">${money(rem)}</strong></div>
      </div>
      <fieldset class="field">
        <legend>Quanto a pessoa pagou?</legend>
        <div class="choice big">
          <label><input type="radio" name="mode" value="full" checked><span><b>Pagou tudo</b><small>${money(rem)} — quita a parcela</small></span></label>
          <label><input type="radio" name="mode" value="part"><span><b>Pagou só uma parte</b><small>informar o valor</small></span></label>
          ${totalRem - rem > Calc.EPS ? `<label><input type="radio" name="mode" value="all"><span><b>Quitou o empréstimo</b><small>${money(totalRem)} — todas as parcelas</small></span></label>` : ''}
        </div>
      </fieldset>
      <div class="fields">
        <div class="field-row">
          <label class="field hidden" data-part><span>Valor pago (R$)</span><input name="amount" inputmode="decimal" placeholder="ex.: 150,00">
            <small>Se passar do valor da parcela, o excedente abate as próximas.</small></label>
          <label class="field"><span>Data do pagamento</span><input name="date" type="date" value="${Calc.todayISO()}" required></label>
        </div>
        <label class="field"><span>Observação</span><input name="note" placeholder="opcional — ex.: pix, dinheiro, resto semana que vem"></label>
      </div>`, (fd) => {
      const mode = fd.get('mode');
      const amount = mode === 'full' ? rem : mode === 'all' ? totalRem : parseNum(fd.get('amount'));
      if (!(amount > 0)) return 'Informe o valor pago.';
      if (!fd.get('date')) return 'Informe a data do pagamento.';
      const left = Store.pay(loanId, instId, { amount, date: fd.get('date'), note: fd.get('note').trim() });
      toast(left > Calc.EPS ? `Pagamento lançado. Sobrou ${money(left)} além do que faltava.` : 'Pagamento lançado.', left > Calc.EPS ? 'warn' : '');
    }, 'Confirmar pagamento');
    form.querySelectorAll('[name=mode]').forEach((r) => r.addEventListener('change', () => {
      const part = form.mode.value === 'part';
      form.querySelector('[data-part]').classList.toggle('hidden', !part);
      if (part) form.amount.focus();
    }));
  }

  // ---------- toast ----------
  function toast(msg, tone = '') {
    const el = document.createElement('div');
    el.className = `toast ${tone}`;
    el.textContent = msg;
    $('#toasts').appendChild(el);
    setTimeout(() => el.remove(), 3500);
  }

  // ---------- eventos ----------
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el || el.tagName === 'INPUT') return;
    const d = el.dataset;
    switch (d.action) {
      case 'new-client': return clientForm();
      case 'edit-client': return clientForm(d.id);
      case 'new-loan': return loanForm(d.client);
      case 'edit-loan': return editLoanForm(d.id);
      case 'pay': return payForm(d.loan, d.inst);
      case 'edit-inst': return instForm(d.loan, d.inst);
      case 'add-inst': return instForm(d.loan);
      case 'month-prev': state[d.key] = Calc.shiftMonth(state[d.key], -1); return render();
      case 'month-next': state[d.key] = Calc.shiftMonth(state[d.key], 1); return render();
      case 'loan-filter': state.loanFilter = d.f; return render();
      case 'delete-pay':
        return confirmAction('Desfazer pagamento?', 'O valor volta a ficar em aberto na parcela.', 'Desfazer', () => {
          Store.deletePayment(d.loan, d.inst, d.pay); toast('Pagamento desfeito.');
        });
      case 'delete-loan':
        return confirmAction('Excluir empréstimo?', 'O empréstimo e todos os pagamentos dele serão apagados. Isso não pode ser desfeito.', 'Excluir empréstimo', () => {
          const cid = Store.loan(d.id).clientId; Store.deleteLoan(d.id); toast('Empréstimo excluído.'); location.hash = `#/cliente/${cid}`;
        });
      case 'delete-client': {
        const n = Store.get().loans.filter((l) => l.clientId === d.id).length;
        return confirmAction('Excluir cliente?', `${esc(Store.client(d.id).name)} ${n ? `e ${n} empréstimo(s) dele(a) serão apagados` : 'será apagado(a)'}. Isso não pode ser desfeito.`, 'Excluir cliente', () => {
          Store.deleteClient(d.id); toast('Cliente excluído.'); location.hash = '#/clientes';
        });
      }
      case 'export': {
        const blob = new Blob([Store.exportJSON()], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `backup-emprestimos-${Calc.todayISO()}.json`;
        a.click();
        URL.revokeObjectURL(a.href);
        return toast('Backup baixado.');
      }
      case 'demo':
        if (Store.get().clients.length && !confirm('Isso adiciona 3 clientes de exemplo aos seus dados. Continuar?')) return;
        Store.loadDemo(); toast('Dados de exemplo carregados.'); location.hash = '#/painel'; return;
      case 'logout':
        return confirmAction('Sair da conta?', 'Para voltar a usar é só entrar de novo com seu e-mail e senha.', 'Sair', () => { signOut(); });
      case 'reset':
        return confirmAction('Apagar todos os dados?', 'Todos os clientes, empréstimos e pagamentos da sua conta serão apagados, em todos os aparelhos. Baixe um backup antes se quiser guardar.', 'Apagar tudo', () => {
          Store.reset(); toast('Dados apagados.'); location.hash = '#/painel';
        });
    }
  });

  document.addEventListener('input', (e) => {
    if (e.target.dataset.action === 'search') {
      state.search = e.target.value;
      const pos = e.target.selectionStart;
      render();
      const inp = $('[data-action=search]');
      inp.focus();
      inp.setSelectionRange(pos, pos);
    }
  });

  document.addEventListener('change', (e) => {
    const d = e.target.dataset;
    if (d.action === 'month-set' && e.target.value) { state[d.key] = e.target.value; render(); }
    if (d.action === 'import' && e.target.files[0]) {
      const file = e.target.files[0];
      file.text().then((text) => {
        if (!confirm('Restaurar este backup vai substituir todos os dados atuais. Continuar?')) return;
        try { Store.importJSON(text); toast('Backup restaurado.'); location.hash = '#/painel'; }
        catch { toast('Esse arquivo não é um backup válido.', 'bad'); }
      });
      e.target.value = '';
    }
  });

  // ---------- rotas ----------
  function render() {
    const [, route, id] = (location.hash || '#/painel').split('/');
    const nav = { painel: 'painel', clientes: 'clientes', cliente: 'clientes', emprestimos: 'emprestimos', emprestimo: 'emprestimos', config: 'config' }[route];
    document.querySelectorAll('[data-nav]').forEach((a) => a.classList.toggle('on', a.dataset.nav === nav));
    const name = Store.get().settings.businessName;
    document.querySelectorAll('[data-brand]').forEach((el) => (el.textContent = name || 'Gestão de Empréstimos'));
    document.title = name ? `${name} · Gestão de Empréstimos` : 'Gestão de Empréstimos';
    ({ painel: renderDashboard, clientes: renderClients, cliente: () => renderClient(id), emprestimos: renderLoans,
      emprestimo: () => renderLoan(id), config: renderSettings }[route] || renderDashboard)();
  }

  let lastRoute = '';
  window.addEventListener('hashchange', () => {
    const r = location.hash.split('/').slice(0, 3).join('/');
    if (r !== lastRoute) window.scrollTo(0, 0);
    lastRoute = r;
    render();
  });
  Store.onChange(render);
  Store.onError((e) => {
    console.error(e);
    toast(e?.code === 'permission-denied' ? 'Sem permissão para acessar os dados. Entre de novo.' : 'Não foi possível salvar na nuvem. Verifique a internet.', 'bad');
  });
  render();
  return { toast, confirmAction };
};
