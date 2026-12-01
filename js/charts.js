let donutChart = null;
let barChart = null;

export const formatMoney = (val) => Number(val || 0).toFixed(2).replace(".", ",") + " $ CAD";
export const formatShortMoney = (val) => Number(val || 0).toFixed(2).replace(".", ",") + " $";

export const formatMonthName = (ym) => {
  if (!ym || !ym.includes("-")) return ym;
  const [y, m] = ym.split("-");
  const months = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
  const monthIndex = parseInt(m, 10) - 1;
  return monthIndex >= 0 && monthIndex < 12 ? `${months[monthIndex]}/${y.slice(2)}` : ym;
};

const barValuePlugin = {
  id: 'barValuePlugin',
  afterDatasetsDraw(chart) {
    if (chart.config.type !== 'bar') return;
    const { ctx } = chart;
    ctx.save();
    ctx.font = '700 10px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = '#1e293b';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';

    const meta = chart.getDatasetMeta(0);
    meta.data.forEach((bar, index) => {
      const val = chart.data.datasets[0].data[index];
      if (val > 0) ctx.fillText(Math.round(val) + '$', bar.x, bar.y - 4);
    });
    ctx.restore();
  }
};

Chart.register(barValuePlugin);

export function renderMonthlyChart(monthlyHistory, activeMonth, currentGrandTotal) {
  const combined = { ...monthlyHistory };
  combined[activeMonth] = {
    month: activeMonth,
    total: Number(currentGrandTotal.toFixed(2)),
    isCurrent: true
  };

  const sortedKeys = Object.keys(combined).sort().slice(-6);
  const labels = sortedKeys.map(k =>
    k === activeMonth ? `${formatMonthName(k)} (Atual)` : formatMonthName(k)
  );
  const values = sortedKeys.map(k => Number(combined[k]?.total) || 0);
  const colors = sortedKeys.map(k => k === activeMonth ? "#4f46e5" : "#94a3b8");
  const ctx = document.getElementById('monthlyChart').getContext('2d');

  if (barChart) {
    barChart.data.labels = labels;
    barChart.data.datasets[0].data = values;
    barChart.data.datasets[0].backgroundColor = colors;
    barChart.update();
  } else {
    barChart = new Chart(ctx, {
      type: 'bar',
      data: {
        labels,
        datasets: [{
          label: 'Total ($ CAD)',
          data: values,
          backgroundColor: colors,
          borderRadius: 8,
          maxBarThickness: 38
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: { top: 22 } },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (ctx) => ` Total: ${formatMoney(ctx.raw)}`
            }
          }
        },
        scales: {
          y: {
            beginAtZero: true,
            grid: { color: '#f1f5f9' },
            ticks: { font: { size: 10 }, callback: (v) => v + '$' }
          },
          x: {
            grid: { display: false },
            ticks: { font: { size: 10, weight: 'bold' } }
          }
        }
      }
    });
  }
}

export function renderDonutChart(dataObj, total) {
  const palette = ["#1e293b", "#0ea5e9", "#10b981", "#6366f1", "#f59e0b", "#ec4899", "#8b5cf6", "#14b8a6"];
  const entries = Object.entries(dataObj).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const labels = entries.map(e => e[0]);
  const data = entries.map(e => e[1]);
  const bgColors = labels.map((_, i) => palette[i % palette.length]);

  const ctx = document.getElementById('catChart').getContext('2d');
  if (donutChart) {
    donutChart.data.labels = labels;
    donutChart.data.datasets[0].data = data;
    donutChart.data.datasets[0].backgroundColor = bgColors;
    donutChart.update();
  } else {
    donutChart = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels,
        datasets: [{ data, backgroundColor: bgColors, borderWidth: 2, borderColor: '#ffffff' }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '66%',
        plugins: { legend: { display: false } }
      }
    });
  }

  const legendEl = document.getElementById("categoryLegend");
  legendEl.innerHTML = entries.map(([cat, amt], i) => {
    const pct = total > 0 ? ((amt / total) * 100).toFixed(1) : 0;
    return `
      <div class="flex justify-between items-center text-[11px] font-bold text-slate-700 bg-slate-50 px-2.5 py-1.5 rounded-lg">
        <div class="flex items-center gap-2 truncate">
          <span class="w-2.5 h-2.5 rounded-full shrink-0" style="background-color: ${bgColors[i]}"></span>
          <span class="truncate">${cat}</span>
        </div>
        <div class="shrink-0 ml-2">
          <span>${formatShortMoney(amt)}</span>
          <span class="text-slate-400 font-normal">(${pct}%)</span>
        </div>
      </div>
    `;
  }).join("");
}
