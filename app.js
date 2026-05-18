// Marketing Funnel Dashboard

const STAGE_COLUMNS = [
  "Views",
  "Click Sign Up",
  "shopify_app_ad_click",
  "Shopify Register",
  "Enter dashboard",
];
const RATE_COLUMN = "Sign-up completion rate";
const FUNNEL_COLORS = ["#6366f1", "#22d3ee", "#a78bfa", "#34d399", "#f59e0b"];

let DATA = [];
let weeklyChart = null;
let monthlyChart = null;

// --- CSV parsing -----------------------------------------------------------

function parseCSV(text) {
  const rows = [];
  let cur = [], field = "", inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') { inQuotes = false; }
      else { field += ch; }
    } else {
      if (ch === '"') { inQuotes = true; }
      else if (ch === ",") { cur.push(field); field = ""; }
      else if (ch === "\n") { cur.push(field); rows.push(cur); cur = []; field = ""; }
      else if (ch === "\r") { /* skip */ }
      else { field += ch; }
    }
  }
  if (field.length || cur.length) { cur.push(field); rows.push(cur); }
  if (!rows.length) return [];

  const headers = rows[0].map(h => h.trim());
  return rows.slice(1)
    .filter(r => r.some(c => c && c.trim() !== ""))
    .map(r => {
      const obj = {};
      headers.forEach((h, i) => { obj[h] = (r[i] || "").trim(); });
      return obj;
    });
}

function toNumber(v) {
  if (v == null) return 0;
  const s = String(v).replace(/[, %]/g, "").trim();
  if (s === "") return 0;
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

function toPercent(v) {
  if (v == null || v === "") return 0;
  const s = String(v).trim();
  if (s.endsWith("%")) return Number(s.slice(0, -1)) || 0;
  const n = Number(s);
  if (!Number.isFinite(n)) return 0;
  return n <= 1 ? n * 100 : n;
}

// --- Date helpers ----------------------------------------------------------

function parseSingleDate(str, fallbackYear) {
  const s = String(str).trim();
  // M/D or M/D/YYYY
  const m = s.match(/^(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?$/);
  if (m) {
    const month = parseInt(m[1], 10);
    const day = parseInt(m[2], 10);
    let year = m[3] ? parseInt(m[3], 10) : (fallbackYear || new Date().getFullYear());
    if (year < 100) year += 2000;
    return new Date(year, month - 1, day);
  }
  // YYYY-MM-DD
  const m2 = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m2) return new Date(+m2[1], +m2[2] - 1, +m2[3]);
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

function parseDateRange(value) {
  if (!value) return { start: null, end: null };
  const parts = String(value).split(/\s*[-–to]\s*/i).filter(Boolean);
  // split on common separators
  let pieces = String(value).split(/\s*-\s*|\s+to\s+|\s*–\s*/i).filter(Boolean);
  if (pieces.length === 1) {
    const d = parseSingleDate(pieces[0]);
    return { start: d, end: d };
  }
  const year = new Date().getFullYear();
  const start = parseSingleDate(pieces[0], year);
  const end = parseSingleDate(pieces[1], year);
  return { start, end };
}

function monthKeyFromDate(d) {
  if (!d) return "Unknown";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function monthLabelFromKey(key) {
  if (!key || key === "Unknown") return "Unknown";
  const [y, m] = key.split("-");
  const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  return `${months[parseInt(m, 10) - 1]} ${y}`;
}

// --- Data transforms -------------------------------------------------------

function normalizeRows(rawRows) {
  // header may not match exactly; do case-insensitive map
  return rawRows.map(r => {
    const get = (name) => {
      if (r[name] != null) return r[name];
      const lower = name.toLowerCase();
      const key = Object.keys(r).find(k => k.toLowerCase() === lower);
      return key ? r[key] : "";
    };
    const dateRaw = get("Date") || get("Week") || "";
    const { start, end } = parseDateRange(dateRaw);
    return {
      label: dateRaw || "—",
      start, end,
      "Views": toNumber(get("Views")),
      "Click Sign Up": toNumber(get("Click Sign Up")),
      "shopify_app_ad_click": toNumber(get("shopify_app_ad_click")),
      "Shopify Register": toNumber(get("Shopify Register")),
      "Enter dashboard": toNumber(get("Enter dashboard")),
      "Sign-up completion rate": toPercent(get("Sign-up completion rate")),
    };
  }).sort((a, b) => {
    if (!a.start && !b.start) return 0;
    if (!a.start) return 1;
    if (!b.start) return -1;
    return a.start - b.start;
  });
}

function aggregateByMonth(rows) {
  const map = new Map();
  for (const r of rows) {
    const key = monthKeyFromDate(r.start || r.end);
    if (!map.has(key)) {
      map.set(key, {
        key,
        label: monthLabelFromKey(key),
        "Views": 0, "Click Sign Up": 0, "shopify_app_ad_click": 0,
        "Shopify Register": 0, "Enter dashboard": 0,
        _rateSum: 0, _rateCount: 0,
      });
    }
    const acc = map.get(key);
    for (const col of STAGE_COLUMNS) acc[col] += r[col];
    acc._rateSum += r[RATE_COLUMN];
    acc._rateCount += 1;
  }
  const out = [...map.values()].map(m => ({
    ...m,
    [RATE_COLUMN]: m._rateCount ? m._rateSum / m._rateCount : 0,
  }));
  out.sort((a, b) => a.key.localeCompare(b.key));
  return out;
}

// --- Rendering -------------------------------------------------------------

function fmt(n) {
  if (typeof n !== "number") return n;
  return n.toLocaleString(undefined, { maximumFractionDigits: 2 });
}
function fmtPct(n) {
  return `${(n || 0).toFixed(2)}%`;
}

function renderKPIs(rows) {
  const totals = STAGE_COLUMNS.reduce((acc, c) => {
    acc[c] = rows.reduce((s, r) => s + r[c], 0);
    return acc;
  }, {});
  const rates = rows.map(r => r[RATE_COLUMN]).filter(v => v > 0);
  const avgRate = rates.length ? rates.reduce((s, v) => s + v, 0) / rates.length : 0;

  document.getElementById("kpi-views").textContent = fmt(totals["Views"]);
  document.getElementById("kpi-clicks").textContent = fmt(totals["Click Sign Up"]);
  document.getElementById("kpi-register").textContent = fmt(totals["Shopify Register"]);
  document.getElementById("kpi-dashboard").textContent = fmt(totals["Enter dashboard"]);
  document.getElementById("kpi-rate").textContent = fmtPct(avgRate);
}

function renderFunnelPeriodOptions(rows) {
  const sel = document.getElementById("funnel-period");
  sel.innerHTML = "";
  const totalOpt = document.createElement("option");
  totalOpt.value = "__total__";
  totalOpt.textContent = "All weeks (total)";
  sel.appendChild(totalOpt);
  rows.forEach((r, i) => {
    const o = document.createElement("option");
    o.value = String(i);
    o.textContent = r.label;
    sel.appendChild(o);
  });
}

function renderFunnel(rows) {
  const container = document.getElementById("funnel");
  container.innerHTML = "";
  const sel = document.getElementById("funnel-period");
  const val = sel.value || "__total__";

  let stageValues;
  if (val === "__total__") {
    stageValues = STAGE_COLUMNS.map(c => rows.reduce((s, r) => s + r[c], 0));
  } else {
    const r = rows[Number(val)];
    stageValues = STAGE_COLUMNS.map(c => r[c]);
  }

  const max = Math.max(...stageValues, 1);
  STAGE_COLUMNS.forEach((stage, i) => {
    const value = stageValues[i];
    const widthPct = Math.max((value / max) * 100, 4);
    const prev = i > 0 ? stageValues[i - 1] : null;
    const convPct = prev && prev > 0 ? (value / prev) * 100 : null;
    const isDrop = convPct !== null && convPct < 50;

    const row = document.createElement("div");
    row.className = "funnel-row";
    const color = FUNNEL_COLORS[i];
    const convHTML = i === 0
      ? `<span class="label">Top of funnel</span>`
      : `<span class="rate ${isDrop ? "drop" : ""}">${convPct.toFixed(1)}%</span><span class="label">vs prev</span>`;
    row.innerHTML = `
      <div class="stage" title="${stage}">${stage}</div>
      <div class="bar-track">
        <div class="bar-fill" style="width:${widthPct}%; background: linear-gradient(90deg, ${color} 0%, ${color}cc 100%);">
          ${fmt(value)}
        </div>
      </div>
      <div class="conv">${convHTML}</div>
    `;
    container.appendChild(row);
  });
}

function buildChartDatasets(rows, metric) {
  if (metric === "Sign-up completion rate") {
    return [{
      label: "Sign-up completion rate (%)",
      data: rows.map(r => r[RATE_COLUMN]),
      backgroundColor: "#22d3ee",
      borderColor: "#22d3ee",
      borderWidth: 2,
      type: "line",
      tension: 0.3,
      pointRadius: 4,
      yAxisID: "y",
    }];
  }
  if (metric === "all") {
    return STAGE_COLUMNS.map((col, i) => ({
      label: col,
      data: rows.map(r => r[col]),
      backgroundColor: FUNNEL_COLORS[i],
      borderColor: FUNNEL_COLORS[i],
      borderWidth: 1,
    }));
  }
  const idx = STAGE_COLUMNS.indexOf(metric);
  return [{
    label: metric,
    data: rows.map(r => r[metric]),
    backgroundColor: FUNNEL_COLORS[idx >= 0 ? idx : 0],
    borderColor: FUNNEL_COLORS[idx >= 0 ? idx : 0],
    borderWidth: 1,
  }];
}

function chartOptions(metric) {
  const isRate = metric === "Sign-up completion rate";
  return {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { labels: { color: "#e2e8f0" } },
      tooltip: {
        callbacks: isRate ? {
          label: ctx => `${ctx.dataset.label}: ${ctx.parsed.y.toFixed(2)}%`,
        } : {},
      },
    },
    scales: {
      x: { ticks: { color: "#94a3b8" }, grid: { color: "#1e293b" } },
      y: {
        beginAtZero: true,
        ticks: {
          color: "#94a3b8",
          callback: v => isRate ? `${v}%` : v,
        },
        grid: { color: "#1e293b" },
      },
    },
  };
}

function renderWeeklyChart(rows) {
  const metric = document.getElementById("weekly-metric").value;
  const ctx = document.getElementById("weekly-chart").getContext("2d");
  if (weeklyChart) weeklyChart.destroy();
  weeklyChart = new Chart(ctx, {
    type: "bar",
    data: {
      labels: rows.map(r => r.label),
      datasets: buildChartDatasets(rows, metric),
    },
    options: chartOptions(metric),
  });
}

function renderMonthlyChart(rows) {
  const metric = document.getElementById("monthly-metric").value;
  const monthly = aggregateByMonth(rows);
  const ctx = document.getElementById("monthly-chart").getContext("2d");
  if (monthlyChart) monthlyChart.destroy();
  monthlyChart = new Chart(ctx, {
    type: "bar",
    data: {
      labels: monthly.map(m => m.label),
      datasets: buildChartDatasets(monthly, metric),
    },
    options: chartOptions(metric),
  });
}

function renderTable(rows) {
  const table = document.getElementById("data-table");
  const cols = ["Date", ...STAGE_COLUMNS, RATE_COLUMN];
  const thead = `<thead><tr>${cols.map(c => `<th>${c}</th>`).join("")}</tr></thead>`;
  const tbody = "<tbody>" + rows.map(r => {
    const cells = [
      `<td>${r.label}</td>`,
      ...STAGE_COLUMNS.map(c => `<td>${fmt(r[c])}</td>`),
      `<td>${fmtPct(r[RATE_COLUMN])}</td>`,
    ].join("");
    return `<tr>${cells}</tr>`;
  }).join("") + "</tbody>";
  table.innerHTML = thead + tbody;
}

function renderAll() {
  document.getElementById("empty-state").classList.add("hidden");
  document.getElementById("dashboard").classList.remove("hidden");
  renderKPIs(DATA);
  renderFunnelPeriodOptions(DATA);
  renderFunnel(DATA);
  renderWeeklyChart(DATA);
  renderMonthlyChart(DATA);
  renderTable(DATA);
}

// --- Event wiring ----------------------------------------------------------

function handleCSVText(text) {
  const parsed = parseCSV(text);
  if (!parsed.length) {
    alert("CSV appears empty or could not be parsed.");
    return;
  }
  DATA = normalizeRows(parsed);
  renderAll();
}

function loadSample() {
  const sample =
`Date,Views,Click Sign Up,shopify_app_ad_click,Shopify Register,Sign-up completion rate,Enter dashboard
4/6 - 4/12,482,60,20,12,41.67%,5
4/13 - 4/19,498,56,17,20,75.00%,15
4/20 - 4/26,1370,225,16,19,47.37%,9
4/27 - 5/3,755,184,16,16,68.75%,11
5/4 - 5/10,426,143,12,9,40%,4
5/11 - 5/17,612,158,11,12,41.67%,5`;
  handleCSVText(sample);
}

document.getElementById("csv-input").addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = ev => handleCSVText(ev.target.result);
  reader.readAsText(file);
});

document.getElementById("load-sample").addEventListener("click", loadSample);
document.getElementById("load-sample-2").addEventListener("click", loadSample);

document.getElementById("funnel-period").addEventListener("change", () => renderFunnel(DATA));
document.getElementById("weekly-metric").addEventListener("change", () => renderWeeklyChart(DATA));
document.getElementById("monthly-metric").addEventListener("change", () => renderMonthlyChart(DATA));
