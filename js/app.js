import {
  db,
  coupleRef,
  personalRef,
  debtsRef,
  historyRef,
  settingsDoc,
  addDoc,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  orderBy,
  setDoc,
  updateDoc
} from "./firebase.js";

import {
  formatMoney,
  formatShortMoney,
  formatMonthName,
  renderMonthlyChart,
  renderDonutChart
} from "./charts.js";

import { setupAI } from "./ai.js";

// Estado da Aplicação
const getCalendarMonthKey = (date = new Date()) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;

const getLocalDateKey = (date = new Date()) =>
  `${getCalendarMonthKey(date)}-${String(date.getDate()).padStart(2, "0")}`;

let activeMonth = getCalendarMonthKey();
let userNavigatedMonth = false;
let coupleExpenses = [];
let personalExpenses = [];
let debtsList = [];
let monthlyHistory = {};
let fixedExpenses = { loyer: 550.00, cepsum: 20.60, fizz: 32.83 };
let currentGrandTotal = 0;
let currentMetrics = {};

const isCarryoverDebt = (item) =>
  item?.isCarryover === true ||
  (typeof item?.category === "string" && item.category === "Report");

const shiftMonthKey = (ym, delta) => {
  let [y, m] = ym.split("-").map(Number);
  m += delta;
  while (m < 1) { m += 12; y -= 1; }
  while (m > 12) { m -= 12; y += 1; }
  return `${y}-${String(m).padStart(2, "0")}`;
};

// Extrai o mês (YYYY-MM) usando a data local, evitando deslocamentos de fuso horário.
const getExpenseMonth = (item) => {
  if (typeof item.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(item.date)) {
    const [year, month] = item.date.slice(0, 7).split("-").map(Number);
    if (year >= 1970 && month >= 1 && month <= 12) {
      return item.date.slice(0, 7);
    }
  }

  if (item.createdAt) {
    let createdAt = item.createdAt;
    if (typeof createdAt?.toMillis === "function") createdAt = createdAt.toMillis();
    else if (typeof createdAt?.seconds === "number") createdAt = createdAt.seconds * 1000;

    const date = typeof createdAt === "number" ? new Date(createdAt) : new Date(createdAt);
    if (!Number.isNaN(date.getTime())) return getCalendarMonthKey(date);
  }

  return getCalendarMonthKey();
};

// Navegação rápida entre meses (◀ ▶)
window.changeMonth = (delta) => {
  userNavigatedMonth = true;
  activeMonth = shiftMonthKey(activeMonth, delta);
  document.getElementById("activeMonthBadge").textContent = formatMonthName(activeMonth);
  renderApp();
};

// Inicializa o módulo de IA
setupAI(() => ({
  activeMonth,
  currentGrandTotal,
  fixedExpenses,
  metrics: currentMetrics,
  totalDebts: debtsList.reduce((acc, d) => acc + (Number(d.amount) || 0), 0)
}));

// --- LISTENERS DO FIRESTORE ---

onSnapshot(settingsDoc, (docSnap) => {
  if (docSnap.exists()) {
    const data = docSnap.data();
    const readFixedValue = (value, fallback) => {
      const parsed = Number(value);
      return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
    };
    fixedExpenses = {
      loyer: readFixedValue(data.loyer, 550.00),
      cepsum: readFixedValue(data.cepsum, 20.60),
      fizz: readFixedValue(data.fizz, 32.83)
    };
    if (data.activeMonth && !userNavigatedMonth) {
      activeMonth = data.activeMonth;
    }

    document.getElementById("loyerInput").value = fixedExpenses.loyer;
    document.getElementById("cepsumInput").value = fixedExpenses.cepsum;
    document.getElementById("fizzInput").value = fixedExpenses.fizz;
  }
  document.getElementById("activeMonthBadge").textContent = formatMonthName(activeMonth);
  renderApp();
});

onSnapshot(query(coupleRef, orderBy("createdAt", "desc")), (snapshot) => {
  coupleExpenses = snapshot.docs.map(d => ({ id: d.id, ...d.data(), isCouple: true }));
  document.getElementById("syncStatus").textContent = "🟢 Sincronizado em tempo real";
  renderApp();
}, () => {
  document.getElementById("syncStatus").textContent = "⚠️ Erro de conexão";
});

onSnapshot(query(personalRef, orderBy("createdAt", "desc")), (snapshot) => {
  personalExpenses = snapshot.docs.map(d => ({ id: d.id, ...d.data(), isCouple: false }));
  renderApp();
});

onSnapshot(query(debtsRef, orderBy("createdAt", "desc")), (snapshot) => {
  debtsList = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
  renderDebts();
});

onSnapshot(historyRef, (snapshot) => {
  monthlyHistory = {};
  snapshot.docs.forEach(d => { monthlyHistory[d.id] = d.data(); });
  renderApp();
});

// --- FORMULÁRIOS E AÇÕES ---

document.getElementById("fixedExpensesForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = e.target.querySelector('button');
  btn.textContent = "Salvando...";
  await setDoc(settingsDoc, {
    loyer: parseFloat(document.getElementById("loyerInput").value) || 0,
    cepsum: parseFloat(document.getElementById("cepsumInput").value) || 0,
    fizz: parseFloat(document.getElementById("fizzInput").value) || 0,
    activeMonth
  }, { merge: true });
  btn.textContent = "✓ Valores Salvos!";
  setTimeout(() => btn.textContent = "Salvar Valores Fixos", 1500);
});

document.getElementById("debtForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const person = document.getElementById("debtPersonInput").value.trim();
  const amount = parseFloat(document.getElementById("debtAmountInput").value);
  const reason = document.getElementById("debtReasonInput").value.trim() || "Empréstimo / Divisão";
  if (!person || isNaN(amount) || amount <= 0) return;

  await addDoc(debtsRef, { person, amount, reason, createdAt: Date.now() });

  document.getElementById("debtPersonInput").value = "";
  document.getElementById("debtAmountInput").value = "";
  document.getElementById("debtReasonInput").value = "";
});

window.payDebtPartial = async (id, currentAmount) => {
  const valStr = prompt(`Quanto você pagou agora? (Saldo atual: ${formatShortMoney(currentAmount)})`);
  if (!valStr) return;
  const paid = parseFloat(valStr.replace(",", "."));
  if (isNaN(paid) || paid <= 0) return;

  if (paid >= currentAmount - 0.01) {
    await deleteDoc(doc(db, "dividas_gabriel", id));
  } else {
    await updateDoc(doc(db, "dividas_gabriel", id), {
      amount: Number((currentAmount - paid).toFixed(2))
    });
  }
};

window.settleDebt = async (id) => {
  await deleteDoc(doc(db, "dividas_gabriel", id));
};

document.getElementById("expenseForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const desc = document.getElementById("descInput").value.trim();
  const amount = parseFloat(document.getElementById("amountInput").value);
  const category = document.getElementById("catInput").value;
  const type = document.querySelector('input[name="expenseType"]:checked').value;

  if (!desc || !Number.isFinite(amount) || amount <= 0) return;

  const expenseDate = getCalendarMonthKey() === activeMonth
    ? getLocalDateKey()
    : `${activeMonth}-01`;

  const newExp = {
    description: desc,
    amount,
    category,
    payer: "Gabriel",
    date: expenseDate,
    createdAt: Date.now()
  };

  if (type === "casal") {
    await addDoc(coupleRef, newExp);
  } else {
    await addDoc(personalRef, newExp);
  }

  document.getElementById("descInput").value = "";
  document.getElementById("amountInput").value = "";
});

window.removeExpense = async (id, isCouple) => {
  const col = isCouple ? "depenses" : "depenses_gabriel";
  await deleteDoc(doc(db, col, id));
};

// --- FECHAMENTO DE MÊS ---

window.openResetModal = () => {
  document.getElementById("modalCurrentMonthLabel").textContent = formatMonthName(activeMonth);
  document.getElementById("modalCurrentTotal").textContent = formatMoney(currentGrandTotal);
  const modal = document.getElementById("resetModal");
  modal.classList.remove("hidden");
  modal.classList.add("flex");
};

window.closeResetModal = () => {
  const modal = document.getElementById("resetModal");
  modal.classList.add("hidden");
  modal.classList.remove("flex");
};

window.confirmNewMonth = async () => {
  const btn = document.getElementById("confirmResetBtn");
  btn.textContent = "Processando...";
  btn.disabled = true;

  try {
    await setDoc(doc(db, "historico_mensal_gabriel", activeMonth), {
      month: activeMonth,
      total: Number(currentGrandTotal.toFixed(2)),
      fixos: Number(currentMetrics.totalFixed.toFixed(2)),
      pessoal: Number(currentMetrics.personalVarTotal.toFixed(2)),
      casal50: Number(currentMetrics.gabrielCoupleMonthHalf.toFixed(2)),
      closedAt: Date.now()
    });

    const nextMonth = shiftMonthKey(activeMonth, 1);
    activeMonth = nextMonth;
    userNavigatedMonth = false;
    await setDoc(settingsDoc, { activeMonth: nextMonth }, { merge: true });

    closeResetModal();
  } catch (err) {
    console.error(err);
    alert("Erro ao fechar o mês. Tente novamente.");
  } finally {
    btn.textContent = "Confirmar";
    btn.disabled = false;
  }
};

window.togglePastMonthForm = () => {
  document.getElementById("pastMonthForm").classList.toggle("hidden");
};

document.getElementById("pastMonthForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const monthKey = document.getElementById("pastMonthKey").value;
  const totalVal = parseFloat(document.getElementById("pastMonthTotal").value);
  if (!/^\d{4}-\d{2}$/.test(monthKey) || !Number.isFinite(totalVal) || totalVal < 0) return;

  await setDoc(doc(db, "historico_mensal_gabriel", monthKey), {
    month: monthKey,
    total: Number(totalVal.toFixed(2)),
    manual: true,
    closedAt: Date.now()
  }, { merge: true });

  document.getElementById("pastMonthForm").classList.add("hidden");
  document.getElementById("pastMonthTotal").value = "";
});

// --- RENDERIZAÇÃO DA INTERFACE ---

function renderDebts() {
  const listEl = document.getElementById("debtsList");
  const totalDebts = debtsList.reduce((acc, d) => acc + (Number(d.amount) || 0), 0);
  document.getElementById("totalDebtsBadge").textContent = formatMoney(totalDebts);

  if (debtsList.length === 0) {
    listEl.innerHTML = `<p class="text-xs text-slate-400 text-center py-2">Nenhuma dívida registrada 🎉</p>`;
    return;
  }

  const escapeHtml = (value) => String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");

  listEl.innerHTML = debtsList.map(d => `
    <div class="flex items-center justify-between p-2.5 rounded-xl bg-rose-50/50 border border-rose-100">
      <div>
        <div class="font-extrabold text-slate-800 text-xs flex items-center gap-1.5">
          <span>👤 ${escapeHtml(d.person)}</span>
        </div>
        <div class="text-[11px] text-slate-500">${escapeHtml(d.reason)}</div>
      </div>
      <div class="flex items-center gap-1.5">
        <strong class="text-xs font-extrabold text-rose-600 mr-1">${formatShortMoney(d.amount)}</strong>
        <button onclick="payDebtPartial('${d.id}', ${d.amount})" class="text-[10px] font-bold bg-white border border-slate-200 text-slate-700 px-2 py-1 rounded-lg hover:bg-slate-100">Abater</button>
        <button onclick="settleDebt('${d.id}')" class="text-[10px] font-bold bg-emerald-600 text-white px-2 py-1 rounded-lg hover:bg-emerald-700">Quitar</button>
      </div>
    </div>
  `).join("");
}

function renderApp() {
  // 1. Acerto Casal 50/50 (Geral acumulado)
  let coupleAllTotal = 0, paidGAll = 0;
  let carryoverDiff = 0;
  coupleExpenses.forEach(e => {
    if (isCarryoverDebt(e)) {
      const amount = Number(e.amount) || 0;
      if (e.debtor === "Gabriel" && e.creditor === "Yaya") carryoverDiff -= amount;
      else if (e.debtor === "Yaya" && e.creditor === "Gabriel") carryoverDiff += amount;
      return;
    }

    coupleAllTotal += Number(e.amount) || 0;
    if (e.payer === "Gabriel") paidGAll += Number(e.amount) || 0;
  });
  const diff = paidGAll - (coupleAllTotal / 2) + carryoverDiff;
  const whoEl = document.getElementById("whoOwesWho");
  const amtEl = document.getElementById("amountToTransfer");

  if (Math.abs(diff) < 0.01) {
    whoEl.textContent = "Contas equilibradas!"; amtEl.textContent = "0,00 $";
  } else if (diff > 0) {
    whoEl.textContent = "Yaya deve a você"; amtEl.textContent = formatShortMoney(diff);
  } else {
    whoEl.textContent = "Você deve a Yaya"; amtEl.textContent = formatShortMoney(Math.abs(diff));
  }

  // 2. Filtra despesas pelo mês selecionado (activeMonth)
  const personalMonthExpenses = personalExpenses.filter(e => getExpenseMonth(e) === activeMonth);
  const coupleMonthExpenses = coupleExpenses.filter(e =>
    getExpenseMonth(e) === activeMonth && !isCarryoverDebt(e)
  );

  let coupleMonthTotal = 0;
  coupleMonthExpenses.forEach(e => coupleMonthTotal += Number(e.amount) || 0);
  const gabrielCoupleMonthHalf = coupleMonthTotal / 2;

  const totalFixed = fixedExpenses.loyer + fixedExpenses.cepsum + fixedExpenses.fizz;
  document.getElementById("totalFixedBadge").textContent = formatMoney(totalFixed);

  let personalVarTotal = 0;
  let varCategoriesOnly = {};
  let chartData = {
    "Aluguel (Fixo)": fixedExpenses.loyer,
    "CEPSUM (Fixo)": fixedExpenses.cepsum,
    "Fizz (Fixo)": fixedExpenses.fizz
  };

  personalMonthExpenses.forEach(e => {
    const amt = Number(e.amount) || 0;
    personalVarTotal += amt;
    chartData[e.category] = (chartData[e.category] || 0) + amt;
    varCategoriesOnly[e.category] = (varCategoriesOnly[e.category] || 0) + amt;
  });

  coupleMonthExpenses.forEach(e => {
    const half = (Number(e.amount) || 0) / 2;
    const catLabel = `Casal: ${e.category}`;
    chartData[catLabel] = (chartData[catLabel] || 0) + half;
    varCategoriesOnly[catLabel] = (varCategoriesOnly[catLabel] || 0) + half;
  });

  const totalVariable = personalVarTotal + gabrielCoupleMonthHalf;
  currentGrandTotal = totalFixed + totalVariable;

  document.getElementById("grandTotal").textContent = formatMoney(currentGrandTotal);
  document.getElementById("headerFixed").textContent = formatShortMoney(totalFixed);
  document.getElementById("headerPersonal").textContent = formatShortMoney(personalVarTotal);
  document.getElementById("headerCouple").textContent = formatShortMoney(gabrielCoupleMonthHalf);

  // 3. KPIs
  const fixedPct = currentGrandTotal > 0 ? ((totalFixed / currentGrandTotal) * 100).toFixed(0) : 0;
  document.getElementById("kpiFixedPct").textContent = `${fixedPct}%`;

  const now = new Date();
  const isCurrentCalMonth = getCalendarMonthKey() === activeMonth;
  const daysInMonth = new Date(Number(activeMonth.split("-")[0]), Number(activeMonth.split("-")[1]), 0).getDate();
  const daysElapsed = isCurrentCalMonth ? Math.max(1, now.getDate()) : daysInMonth;

  const dailyAvg = totalVariable / daysElapsed;
  const projectedTotal = totalFixed + (dailyAvg * daysInMonth);

  document.getElementById("kpiDailyAvg").textContent = formatShortMoney(dailyAvg) + "/dia";
  document.getElementById("kpiProjection").textContent = formatShortMoney(projectedTotal);

  const sortedVarCats = Object.entries(varCategoriesOnly).sort((a, b) => b[1] - a[1]);
  if (sortedVarCats.length > 0 && sortedVarCats[0][1] > 0) {
    document.getElementById("kpiTopCat").textContent = sortedVarCats[0][0];
    document.getElementById("kpiTopCatVal").textContent = formatMoney(sortedVarCats[0][1]);
  } else {
    document.getElementById("kpiTopCat").textContent = "Sem variáveis";
    document.getElementById("kpiTopCatVal").textContent = "0,00 $ CAD";
  }

  currentMetrics = {
    totalFixed,
    personalVarTotal,
    gabrielCoupleMonthHalf,
    fixedPct,
    dailyAvg,
    projectedTotal,
    topVarCat: sortedVarCats[0] ? `${sortedVarCats[0][0]} (${formatShortMoney(sortedVarCats[0][1])})` : "Nenhuma"
  };

  // 4. Reconstrói automaticamente meses anteriores existentes no banco para o Gráfico Mensal
  const enrichedHistory = { ...monthlyHistory };
  const allMonths = new Set([
    ...personalExpenses.map(getExpenseMonth),
    ...coupleExpenses.filter(e => !isCarryoverDebt(e)).map(getExpenseMonth)
  ]);

  allMonths.forEach(m => {
    if (m !== activeMonth && !enrichedHistory[m]) {
      const pSum = personalExpenses
        .filter(e => getExpenseMonth(e) === m)
        .reduce((acc, e) => acc + (Number(e.amount) || 0), 0);
      const cSum = coupleExpenses
        .filter(e => !isCarryoverDebt(e))
        .filter(e => getExpenseMonth(e) === m)
        .reduce((acc, e) => acc + (Number(e.amount) || 0), 0);
      enrichedHistory[m] = {
        month: m,
        total: Number((totalFixed + pSum + cSum / 2).toFixed(2)),
        autoRecovered: true
      };
    }
  });

  renderDonutChart(chartData, currentGrandTotal);
  renderMonthlyChart(enrichedHistory, activeMonth, currentGrandTotal);
  renderExpenseList(personalMonthExpenses, coupleMonthExpenses);
}

function renderExpenseList(personalMonthExpenses, coupleMonthExpenses) {
  const listEl = document.getElementById("expenseList");
  const allMyInteractions = [...personalMonthExpenses, ...coupleMonthExpenses]
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  if (allMyInteractions.length === 0) {
    listEl.innerHTML = `<p class="text-xs text-slate-400 text-center py-4">Nenhum lançamento variável em ${formatMonthName(activeMonth)}.</p>`;
    return;
  }

  listEl.innerHTML = allMyInteractions.map(item => `
    <div class="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-100">
      <div>
        <div class="font-bold text-slate-800 text-xs">${item.description}</div>
        <div class="text-[10px] text-slate-500 mt-0.5 flex items-center gap-1.5">
          <span class="px-1.5 py-0.5 rounded font-bold ${item.isCouple ? 'bg-amber-100 text-amber-800' : 'bg-indigo-100 text-indigo-700'}">
            ${item.isCouple ? `👩‍❤️‍👨 Casal (${item.payer})` : '👤 Pessoal'}
          </span>
          <span>• ${item.category}</span>
        </div>
      </div>
      <div class="flex items-center gap-2">
        <div class="text-right">
          <span class="font-extrabold text-slate-900 text-xs block">${formatShortMoney(item.isCouple ? item.amount / 2 : item.amount)}</span>
          ${item.isCouple ? `<span class="text-[9px] text-slate-400">Total: ${formatShortMoney(item.amount)}</span>` : ''}
        </div>
        <button onclick="removeExpense('${item.id}', ${item.isCouple})" class="text-slate-300 hover:text-rose-500 p-1 text-sm font-bold">✕</button>
      </div>
    </div>
  `).join("");
}

window.exportCSV = () => {
  const headers = ["Mes,Tipo,Descricao,Categoria,Valor_Minha_Parte_CAD"];
  const rows = [
    `${activeMonth},Fixo,Aluguel,Moradia,${fixedExpenses.loyer}`,
    `${activeMonth},Fixo,CEPSUM,Academia,${fixedExpenses.cepsum}`,
    `${activeMonth},Fixo,Fizz,Telefonia,${fixedExpenses.fizz}`,
    ...personalExpenses.filter(e => getExpenseMonth(e) === activeMonth).map(e => `${activeMonth},Pessoal,"${e.description}","${e.category}",${e.amount}`),
    ...coupleExpenses.filter(e => getExpenseMonth(e) === activeMonth).map(e => `${activeMonth},Casal_50pct,"${e.description}","${e.category}",${(e.amount / 2).toFixed(2)}`)
  ];
  const blob = new Blob([headers.concat(rows).join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `gastos-gabriel-${activeMonth}.csv`;
  a.click();
};