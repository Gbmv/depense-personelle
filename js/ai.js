import { formatMoney, formatShortMoney } from "./charts.js";

export function setupAI(getFinancialSnapshot) {
  window.analyzeWithAI = async () => {
    let apiKey = localStorage.getItem('gemini_key');
    if (!apiKey) {
      apiKey = prompt("Insira sua API Key do Google Gemini (ficará salva apenas neste navegador):");
      if (!apiKey) return;
      localStorage.setItem('gemini_key', apiKey);
    }

    const btn = document.getElementById("aiBtn");
    const resDiv = document.getElementById("aiResult");
    btn.textContent = "Analisando seus indicadores...";
    resDiv.classList.add("hidden");

    const snap = getFinancialSnapshot();

    const promptText = `Atue como meu consultor financeiro pessoal em Montréal (moeda: CAD). 
Dados do mês (${snap.activeMonth}):
- Total gasto até agora: ${formatMoney(snap.currentGrandTotal)}
- Gastos Fixos: ${formatMoney(snap.metrics.totalFixed)} (${snap.metrics.fixedPct}% do total — Aluguel ${snap.fixedExpenses.loyer}$, CEPSUM ${snap.fixedExpenses.cepsum}$, Fizz ${snap.fixedExpenses.fizz}$)
- Gastos Variáveis Pessoais: ${formatMoney(snap.metrics.personalVarTotal)}
- Minha metade (50%) no Casal: ${formatMoney(snap.metrics.gabrielCoupleMonthHalf)}
- Média diária variável: ${formatShortMoney(snap.metrics.dailyAvg)}/dia
- Projeção de fechamento do mês: ${formatMoney(snap.metrics.projectedTotal)}
- Maior categoria variável: ${snap.metrics.topVarCat}
- Dívidas pendentes com outras pessoas: ${formatMoney(snap.totalDebts)}

Faça uma análise direta, prática e motivadora em 2 parágrafos curtos em português: avalie o equilíbrio entre fixos/variáveis e a projeção do mês, e dê 2 recomendações acionáveis. Não use asteriscos ou formatação Markdown.`;

    try {
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contents: [{ parts: [{ text: promptText }] }] })
      });

      if (!response.ok) throw new Error("Erro na API");
      const data = await response.json();
      const texto = data.candidates?.[0]?.content?.parts
        ?.map(part => part.text || "")
        .join("\n")
        .trim();
      if (!texto) throw new Error("Resposta vazia da API");

      resDiv.textContent = texto;
      resDiv.classList.remove("hidden");
      btn.textContent = "Atualizar Análise";
    } catch (err) {
      alert("Erro ao conectar com a IA. Verifique sua API Key.");
      localStorage.removeItem('gemini_key');
      btn.textContent = "Analisar meus gastos agora";
    }
  };
}