(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const form = $("drForm");
  const state = { result: null };
  const moneySymbols = { USD: "$", EUR: "€", GBP: "£", USDT: "USDT " };
  const numberFmt = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });

  function currencyLabel() {
    const selected = $("currency").value;
    if (selected === "custom") return ($("customCurrency").value.trim() || "UNIT").toUpperCase() + " ";
    return moneySymbols[selected] || selected + " ";
  }
  function money(value) {
    if (!Number.isFinite(value)) return "—";
    const symbol = currencyLabel();
    return symbol + new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
  }
  function pct(value) { return Number.isFinite(value) ? numberFmt.format(value) + "%" : "—"; }
  function setError(id, message) { $("err-" + id).textContent = message || ""; }
  function clearErrors() { ["peak", "current", "reference", "drawdown", "returnRate"].forEach((id) => setError(id, "")); }
  function selectedMode() { return document.querySelector('input[name="inputMode"]:checked').value; }

  function readInputs() {
    clearErrors();
    const mode = selectedMode();
    let peak, current, dd;
    if (mode === "balances") {
      peak = Number($("peak").value);
      current = Number($("current").value);
      if (!Number.isFinite(peak) || peak <= 0) setError("peak", "Enter a peak balance greater than zero.");
      if (!Number.isFinite(current) || current < 0) setError("current", "Enter a current balance of zero or more.");
      if (Number.isFinite(peak) && Number.isFinite(current) && current > peak) setError("current", "Current balance cannot exceed the previous peak. Use the latest peak if the account made a new high.");
      if ([peak, current].some((v) => !Number.isFinite(v)) || peak <= 0 || current < 0 || current > peak) return null;
      dd = (peak - current) / peak * 100;
    } else {
      peak = Number($("reference").value);
      dd = Number($("drawdown").value);
      if (!Number.isFinite(peak) || peak <= 0) setError("reference", "Enter a reference balance greater than zero.");
      if (!Number.isFinite(dd) || dd < 0 || dd >= 100) setError("drawdown", "Drawdown must be at least 0% and less than 100%.");
      if (!Number.isFinite(peak) || peak <= 0 || !Number.isFinite(dd) || dd < 0 || dd >= 100) return null;
      current = peak * (1 - dd / 100);
    }
    const rawRate = $("returnRate").value.trim();
    const rate = rawRate === "" ? null : Number(rawRate);
    if (rate !== null && (!Number.isFinite(rate) || rate < 0 || rate > 10000)) {
      setError("returnRate", "Enter a net return from 0% to 10,000%, or leave it blank.");
      return null;
    }
    return { peak, current, dd, rate };
  }

  function compute(input) {
    const loss = input.peak - input.current;
    const recoveryGain = input.current === 0 ? Infinity : (loss / input.current) * 100;
    let trades = null;
    if (input.rate !== null && input.rate > 0 && input.current > 0 && loss > 0) {
      const perTrade = Math.log1p(input.rate / 100);
      const required = Math.log(input.peak / input.current) / perTrade;
      trades = Number.isFinite(required) ? Math.ceil(required - 1e-12) : null;
    }
    return {
      peak: input.peak, current: input.current, loss,
      dd: input.dd, recoveryGain,
      target: input.peak, profitNeeded: loss,
      multiple: input.current > 0 ? input.peak / input.current : Infinity,
      rate: input.rate, trades
    };
  }

  function render(result) {
    state.result = result;
    $("recoveryPct").textContent = result.current === 0 ? "Not possible from zero" : pct(result.recoveryGain);
    $("recoveryExplanation").textContent = result.dd === 0
      ? "Your account is at its previous peak. No recovery gain is currently required."
      : result.current === 0
        ? "A zero balance cannot recover through percentage returns alone. New capital would be required."
        : "A " + pct(result.dd) + " drawdown requires a " + pct(result.recoveryGain) + " gain on the remaining balance.";
    $("currentValue").textContent = money(result.current);
    $("targetValue").textContent = money(result.target);
    $("drawdownResult").textContent = pct(result.dd);
    $("lossAmount").textContent = money(result.loss);
    $("profitNeeded").textContent = money(result.profitNeeded);
    $("returnMultiple").textContent = Number.isFinite(result.multiple) ? numberFmt.format(result.multiple) + "×" : "∞";
    $("drawdownBar").style.width = Math.min(100, Math.max(0, result.dd)) + "%";
    if (result.dd === 0) {
      $("tradeEstimate").textContent = "0 trades";
      $("tradeEstimateSub").textContent = "The account is already at its previous peak.";
    } else if (result.current === 0) {
      $("tradeEstimate").textContent = "Unavailable";
      $("tradeEstimateSub").textContent = "A zero balance cannot compound; additional capital is needed first.";
    } else if (result.rate === null || result.rate === 0) {
      $("tradeEstimate").textContent = "—";
      $("tradeEstimateSub").textContent = "Enter a positive net return per trade to see a compounded mathematical scenario.";
    } else if (result.trades === null || result.trades > 100000000) {
      $("tradeEstimate").textContent = "Extremely high";
      $("tradeEstimateSub").textContent = "The estimate exceeds the display limit of 100 million trades.";
    } else {
      $("tradeEstimate").textContent = numberFmt.format(result.trades) + (result.trades === 1 ? " trade" : " trades");
      $("tradeEstimateSub").textContent = "At " + pct(result.rate) + " net compounded growth on every trade, with no losing trades.";
    }
    $("status").textContent = "Calculated locally. No account data is sent anywhere.";
    renderTable();
    drawChart();
  }

  function renderTable() {
    const levels = [5, 10, 15, 20, 25, 30, 40, 50, 60, 70, 80, 90];
    const body = $("scenarioTable");
    body.replaceChildren();
    levels.forEach((dd) => {
      const row = document.createElement("tr");
      const gain = dd / (100 - dd) * 100;
      const loss = 10000 * dd / 100;
      const cells = [dd + "%", pct(gain), money(loss), money(loss)];
      cells.forEach((value, index) => {
        const cell = document.createElement(index === 0 ? "th" : "td");
        if (index === 0) cell.scope = "row";
        cell.textContent = value;
        row.appendChild(cell);
      });
      body.appendChild(row);
    });
  }

  function drawChart() {
    const canvas = $("recoveryChart");
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    const ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);
    const w = rect.width, h = rect.height;
    const pad = { l: 48, r: 16, t: 16, b: 34 };
    const plotW = w - pad.l - pad.r, plotH = h - pad.t - pad.b;
    const maxX = 90, maxY = 900;
    const color = getComputedStyle(document.body).color || "#888";
    const muted = getComputedStyle(document.body).getPropertyValue("--muted").trim() || color;
    const accent = getComputedStyle(document.body).getPropertyValue("--accent").trim() || "#8888ff";
    ctx.clearRect(0, 0, w, h);
    ctx.font = "11px system-ui, sans-serif";
    ctx.lineWidth = 1;
    for (let y = 0; y <= 900; y += 150) {
      const py = pad.t + plotH - y / maxY * plotH;
      ctx.strokeStyle = "rgba(128,128,128,.2)";
      ctx.beginPath(); ctx.moveTo(pad.l, py); ctx.lineTo(w - pad.r, py); ctx.stroke();
      ctx.fillStyle = muted; ctx.textAlign = "right"; ctx.fillText(y + "%", pad.l - 7, py + 4);
    }
    [0, 20, 40, 60, 80].forEach((x) => {
      const px = pad.l + x / maxX * plotW;
      ctx.fillStyle = muted; ctx.textAlign = "center"; ctx.fillText(x + "%", px, h - 10);
    });
    ctx.strokeStyle = accent; ctx.lineWidth = 2.5; ctx.beginPath();
    for (let x = 0; x <= 90; x += 1) {
      const gain = x === 100 ? maxY : x / (100 - x) * 100;
      const px = pad.l + x / maxX * plotW;
      const py = pad.t + plotH - Math.min(maxY, gain) / maxY * plotH;
      if (x === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
    if (state.result && state.result.dd > 0 && state.result.dd < 90) {
      const x = state.result.dd;
      const y = state.result.recoveryGain;
      const px = pad.l + x / maxX * plotW;
      const py = pad.t + plotH - Math.min(maxY, y) / maxY * plotH;
      ctx.fillStyle = accent; ctx.beginPath(); ctx.arc(px, py, 5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = color; ctx.textAlign = px > w * .68 ? "right" : "left";
      ctx.fillText("Your drawdown", px + (px > w * .68 ? -8 : 8), Math.max(14, py - 10));
    }
    ctx.fillStyle = muted; ctx.textAlign = "center"; ctx.fillText("Drawdown", pad.l + plotW / 2, h - 1);
  }

  function calculate() {
    const input = readInputs();
    if (!input) {
      $("status").textContent = "Check the highlighted fields and try again.";
      return;
    }
    render(compute(input));
  }

  document.querySelectorAll('input[name="inputMode"]').forEach((radio) => {
    radio.addEventListener("change", () => {
      const balances = selectedMode() === "balances";
      $("balanceFields").hidden = !balances;
      $("percentFields").hidden = balances;
      calculate();
    });
  });
  $("currency").addEventListener("change", () => {
    $("customCurrencyField").hidden = $("currency").value !== "custom";
    if (state.result) render(state.result);
  });
  $("customCurrency").addEventListener("input", () => { if (state.result) render(state.result); });
  form.addEventListener("submit", (event) => { event.preventDefault(); calculate(); });
  ["peak", "current", "reference", "drawdown", "returnRate"].forEach((id) => $(id).addEventListener("input", () => {
    if (state.result) calculate();
  }));
  $("exampleBtn").addEventListener("click", () => {
    document.querySelector('input[name="inputMode"][value="balances"]').checked = true;
    $("balanceFields").hidden = false; $("percentFields").hidden = true;
    $("peak").value = "10000"; $("current").value = "8000";
    $("returnRate").value = "1"; $("currency").value = "USD";
    $("customCurrencyField").hidden = true; calculate();
  });
  $("resetBtn").addEventListener("click", () => {
    form.reset();
    document.querySelector('input[name="inputMode"][value="balances"]').checked = true;
    $("balanceFields").hidden = false; $("percentFields").hidden = true;
    $("customCurrencyField").hidden = true;
    clearErrors();
    $("status").textContent = "";
    calculate();
  });
  window.addEventListener("resize", drawChart);
  if (window.ResizeObserver) new ResizeObserver(drawChart).observe($("recoveryChart").parentElement);
  calculate();
})();
