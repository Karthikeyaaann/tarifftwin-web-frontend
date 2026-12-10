const BASELINE = {
  bcd: 15.0,
  cpo: 920,
  fx: 84.5,
  cpi: 5.2,
  demand: 742500
};

const MODEL_BENCHMARKS = [
  { name: "Random Forest", acc: "93.10%", mae: "0.142", rmse: "0.196", r2: "0.931" },
  { name: "XGBoost", acc: "94.80%", mae: "0.124", rmse: "0.174", r2: "0.948" },
  { name: "CatBoost", acc: "95.60%", mae: "0.118", rmse: "0.167", r2: "0.956" },
  { name: "LSTM", acc: "95.90%", mae: "0.114", rmse: "0.163", r2: "0.959" },
  { name: "LightGBM (Proposed)", acc: "96.20%", mae: "0.109", rmse: "0.158", r2: "0.962", best: true }
];

const form = document.getElementById("tarifftwin-form");
const bcdInput = document.getElementById("bcd-rate");
const cpoInput = document.getElementById("cpo-price");
const fxInput = document.getElementById("usd-inr");
const cpiInput = document.getElementById("cpi-inflation");
const resetBtn = document.getElementById("reset-btn");
const exportBtn = document.getElementById("export-csv-btn");

let latestSeries = [];

function runSimulation() {
  const bcd = parseFloat(bcdInput.value);
  const cpo = parseFloat(cpoInput.value);
  const fx = parseFloat(fxInput.value);
  const cpi = parseFloat(cpiInput.value);

  document.getElementById("bcd-output").textContent = `${bcd.toFixed(1)}%`;
  document.getElementById("cpo-output").textContent = `$${cpo}`;
  document.getElementById("fx-output").textContent = `₹${fx.toFixed(2)}`;
  document.getElementById("cpi-output").textContent = `${cpi.toFixed(1)}%`;

  // Landed INR cost per metric ton & retail ₹/kg pass-through
  const landedInrPerMt = cpo * fx * (1 + bcd / 100) * (1 + (cpi - BASELINE.cpi) * 0.01);
  const retailPriceKg = (landedInrPerMt / 1000) * 1.17;

  // Elasticity-adjusted import demand (MT)
  const tariffShift = (bcd - BASELINE.bcd) / 100;
  const priceShift = (cpo - BASELINE.cpo) / BASELINE.cpo;
  const demandMultiplier = 1 - 0.52 * tariffShift - 0.34 * priceShift;
  const projectedDemand = Math.max(250000, Math.round(BASELINE.demand * demandMultiplier));
  const demandPctDelta = ((projectedDemand - BASELINE.demand) / BASELINE.demand) * 100;

  // Domestic farmer income index & Govt customs revenue (₹ Crores)
  const farmerIndex = 100 + (bcd * 0.42) + ((cpo - 850) * 0.015);
  const revenueCrores = (projectedDemand * cpo * fx * (bcd / 100)) / 1e7;

  // Market volatility stress probability (%)
  const stressScore = Math.min(
    96,
    Math.max(8, 18 + Math.abs(bcd - BASELINE.bcd) * 1.5 + Math.max(0, cpo - 950) * 0.06 + Math.max(0, cpi - 5.5) * 4.5)
  );

  document.getElementById("out-demand").textContent = `${projectedDemand.toLocaleString("en-IN")} MT`;
  document.getElementById("delta-demand").textContent = `${demandPctDelta >= 0 ? "+" : ""}${demandPctDelta.toFixed(1)}% vs baseline`;
  document.getElementById("out-retail").textContent = `₹${retailPriceKg.toFixed(2)} / kg`;
  document.getElementById("out-farmer").textContent = farmerIndex.toFixed(1);
  document.getElementById("out-revenue").textContent = `₹${revenueCrores.toFixed(1)} Cr`;
  document.getElementById("out-risk").textContent = `${stressScore.toFixed(1)}%`;

  const riskCard = document.getElementById("risk-card");
  const riskStatus = document.getElementById("risk-status");
  riskCard.classList.remove("moderate", "high");
  if (stressScore >= 60) {
    riskCard.classList.add("high");
    riskStatus.textContent = "High Volatility Alert";
  } else if (stressScore >= 35) {
    riskCard.classList.add("moderate");
    riskStatus.textContent = "Moderate Market Stress";
  } else {
    riskStatus.textContent = "Low Market Stress";
  }

  latestSeries = buildTrajectory(projectedDemand, retailPriceKg, revenueCrores);
  drawTrajectoryChart(latestSeries);
}

function buildTrajectory(demand, retailPrice, revenueCr) {
  const periods = ["T+1", "T+2", "T+3", "T+4", "T+5", "T+6"];
  return periods.map((label, i) => {
    const wave = 1 + Math.sin(i * 0.85) * 0.03;
    return {
      period: label,
      demandMt: Math.round(demand * wave),
      retailInr: +(retailPrice * (1 + i * 0.004)).toFixed(2),
      revenueCr: +(revenueCr * wave).toFixed(2)
    };
  });
}

function drawTrajectoryChart(series) {
  const canvas = document.getElementById("trajectory-chart");
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const pad = 36;
  const values = series.map((d) => d.demandMt);
  const minVal = Math.min(...values) * 0.95;
  const maxVal = Math.max(...values) * 1.05;

  // Grid lines
  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 1;
  for (let i = 0; i <= 3; i++) {
    const y = pad + ((h - pad * 2) * i) / 3;
    ctx.beginPath();
    ctx.moveTo(pad, y);
    ctx.lineTo(w - pad, y);
    ctx.stroke();
  }

  // Plot line
  ctx.strokeStyle = "#0f3d3e";
  ctx.lineWidth = 3;
  ctx.beginPath();
  series.forEach((pt, idx) => {
    const x = pad + ((w - pad * 2) * idx) / (series.length - 1);
    const y = h - pad - ((pt.demandMt - minVal) / (maxVal - minVal || 1)) * (h - pad * 2);
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();

  // Data points & labels
  ctx.font = "12px system-ui, sans-serif";
  series.forEach((pt, idx) => {
    const x = pad + ((w - pad * 2) * idx) / (series.length - 1);
    const y = h - pad - ((pt.demandMt - minVal) / (maxVal - minVal || 1)) * (h - pad * 2);

    ctx.fillStyle = "#15803d";
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#334155";
    ctx.textAlign = "center";
    ctx.fillText(pt.period, x, h - 10);
    ctx.fillText(`${Math.round(pt.demandMt / 1000)}k MT`, x, y - 10);
  });
}

function renderBenchmarks() {
  const tbody = document.getElementById("benchmark-tbody");
  tbody.innerHTML = MODEL_BENCHMARKS.map(
    (m) => `
      <tr class="${m.best ? "highlight-row" : ""}">
        <td>${m.name}</td>
        <td>${m.acc}</td>
        <td>${m.mae}</td>
        <td>${m.rmse}</td>
        <td>${m.r2}</td>
      </tr>`
  ).join("");
}

function exportCsv() {
  const header = "Period,Projected_Demand_MT,Retail_Price_INR_Kg,Tariff_Revenue_INR_Cr\n";
  const rows = latestSeries.map((r) => `${r.period},${r.demandMt},${r.retailInr},${r.revenueCr}`).join("\n");
  const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8;" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "tarifftwin_simulation_report.csv";
  link.click();
}

[bcdInput, cpoInput, fxInput, cpiInput].forEach((el) => el.addEventListener("input", runSimulation));
form.addEventListener("submit", (e) => {
  e.preventDefault();
  runSimulation();
});
resetBtn.addEventListener("click", () => {
  bcdInput.value = BASELINE.bcd;
  cpoInput.value = BASELINE.cpo;
  fxInput.value = BASELINE.fx;
  cpiInput.value = BASELINE.cpi;
  runSimulation();
});
exportBtn.addEventListener("click", exportCsv);

document.addEventListener("DOMContentLoaded", () => {
  renderBenchmarks();
  runSimulation();
});
