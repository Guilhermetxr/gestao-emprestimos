// Regras de cálculo: datas, juros, parcelas e métricas. Sem acesso ao DOM.
const Calc = (() => {
  const round2 = (v) => Math.round((v + Number.EPSILON) * 100) / 100;
  const EPS = 0.005;

  const toISO = (d) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const parseISO = (s) => {
    const [y, m, d] = s.split('-').map(Number);
    return new Date(y, m - 1, d);
  };
  const todayISO = () => toISO(new Date());
  const currentMonth = () => todayISO().slice(0, 7);

  function addMonthsISO(s, n) {
    const [y, m, d] = s.split('-').map(Number);
    const target = new Date(y, m - 1 + n, 1);
    const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
    target.setDate(Math.min(d, lastDay));
    return toISO(target);
  }
  function addDaysISO(s, n) {
    const d = parseISO(s);
    d.setDate(d.getDate() + n);
    return toISO(d);
  }
  function shiftMonth(ym, n) {
    const [y, m] = ym.split('-').map(Number);
    const d = new Date(y, m - 1 + n, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }

  // "months" converte o período da parcela em meses, já que a taxa é sempre ao mês.
  const FREQ = {
    mensal: { label: 'Mensal', months: 1 },
    quinzenal: { label: 'Quinzenal', days: 15, months: 0.5 },
    semanal: { label: 'Semanal', days: 7, months: 7 / 30 },
    diario: { label: 'Diária', days: 1, months: 1 / 30 },
  };

  function dueDates(firstDue, count, freq) {
    return Array.from({ length: count }, (_, i) =>
      freq === 'mensal' ? addMonthsISO(firstDue, i) : addDaysISO(firstDue, FREQ[freq].days * i)
    );
  }

  // Juros simples sobre o capital: total = capital × (1 + taxa × meses).
  function simulate({ principal, rate, count, freq }) {
    const months = count * FREQ[freq].months;
    const interest = round2(principal * (rate / 100) * months);
    const total = round2(principal + interest);
    const base = Math.floor((total / count) * 100) / 100;
    const amounts = Array.from({ length: count }, (_, i) =>
      i === count - 1 ? round2(total - base * (count - 1)) : base
    );
    return { months, interest, total, amounts, installment: base };
  }

  const instPaid = (inst) => round2(inst.payments.reduce((s, p) => s + p.amount, 0));
  const instRemaining = (inst) => Math.max(0, round2(inst.amount - instPaid(inst)));

  function instStatus(inst, today = todayISO()) {
    const paid = instPaid(inst);
    if (paid >= inst.amount - EPS) return 'pago';
    if (inst.due < today) return 'atrasado';
    if (paid > 0) return 'parcial';
    return 'pendente';
  }

  function loanTotals(loan, today = todayISO()) {
    const total = round2(loan.installments.reduce((s, i) => s + i.amount, 0));
    const paid = round2(loan.installments.reduce((s, i) => s + Math.min(instPaid(i), i.amount), 0));
    const remaining = round2(loan.installments.reduce((s, i) => s + instRemaining(i), 0));
    const interest = Math.max(0, round2(total - loan.principal));
    const interestShare = total > 0 ? interest / total : 0;
    const open = loan.installments.filter((i) => instRemaining(i) > EPS);
    const overdueList = open.filter((i) => i.due < today);
    const overdue = round2(overdueList.reduce((s, i) => s + instRemaining(i), 0));
    const outstandingPrincipal = Math.max(0, round2(loan.principal - paid * (1 - interestShare)));
    const status = remaining <= EPS ? 'quitado' : overdueList.length ? 'atrasado' : 'em_dia';
    return {
      total, paid, remaining, interest, interestShare, overdue,
      overdueCount: overdueList.length,
      outstandingPrincipal,
      interestReceived: round2(paid * interestShare),
      paidCount: loan.installments.length - open.length,
      nextDue: open[0] || null,
      status,
    };
  }

  // Métricas de um mês (YYYY-MM), gerais ou de um cliente.
  function monthMetrics(db, ym, clientId = null, today = todayISO()) {
    const loans = clientId ? db.loans.filter((l) => l.clientId === clientId) : db.loans;
    const m = {
      lent: 0, newLoans: 0, received: 0, interestReceived: 0,
      expected: 0, expectedPaid: 0, expectedOpen: 0, dueCount: 0,
    };
    for (const loan of loans) {
      const t = loanTotals(loan, today);
      if (loan.startDate.slice(0, 7) === ym) {
        m.lent += loan.principal;
        m.newLoans++;
      }
      for (const inst of loan.installments) {
        for (const p of inst.payments) {
          if (p.date.slice(0, 7) === ym) {
            m.received += p.amount;
            m.interestReceived += p.amount * t.interestShare;
          }
        }
        if (inst.due.slice(0, 7) === ym) {
          m.expected += inst.amount;
          m.expectedPaid += Math.min(instPaid(inst), inst.amount);
          m.expectedOpen += instRemaining(inst);
          m.dueCount++;
        }
      }
    }
    for (const k of Object.keys(m)) m[k] = round2(m[k]);
    m.collectionRate = m.expected > 0 ? m.expectedPaid / m.expected : null;
    return m;
  }

  // Situação atual (independe do mês escolhido).
  function portfolio(db, clientId = null, today = todayISO()) {
    const loans = clientId ? db.loans.filter((l) => l.clientId === clientId) : db.loans;
    const p = {
      lentTotal: 0, receivedTotal: 0, interestReceivedTotal: 0, remaining: 0,
      overdue: 0, outstandingPrincipal: 0, expectedInterest: 0,
      activeLoans: 0, overdueLoans: 0,
    };
    for (const loan of loans) {
      const t = loanTotals(loan, today);
      p.lentTotal += loan.principal;
      p.receivedTotal += t.paid;
      p.interestReceivedTotal += t.interestReceived;
      p.remaining += t.remaining;
      p.overdue += t.overdue;
      p.outstandingPrincipal += t.outstandingPrincipal;
      p.expectedInterest += t.interest;
      if (t.status !== 'quitado') p.activeLoans++;
      if (t.status === 'atrasado') p.overdueLoans++;
    }
    for (const k of Object.keys(p)) p[k] = round2(p[k]);
    return p;
  }

  return {
    round2, EPS, toISO, parseISO, todayISO, currentMonth, addMonthsISO, addDaysISO, shiftMonth,
    FREQ, dueDates, simulate, instPaid, instRemaining, instStatus, loanTotals, monthMetrics, portfolio,
  };
})();
