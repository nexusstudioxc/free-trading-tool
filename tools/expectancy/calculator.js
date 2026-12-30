/* Nexus Studio — Trading Expectancy Calculator
 * Pure calculation engine is exposed as window.NexusExpectancyCore for testing.
 * No network requests; all calculations stay in the browser.
 */
(function () {
  "use strict";

  function calculate(input) {
    var p = input.winRate / 100;
    var q = 1 - p;
    var win = input.avgWin;
    var loss = input.avgLoss;
    var cost = input.cost;
    var gross = (p * win) - (q * loss);
    var net = gross - cost;
    var breakEven = (win + loss) > 0 ? ((loss + cost) / (win + loss)) * 100 : null;
    var grossProfit = p * win;
    var grossLoss = q * loss;
    var netWinningOutcome = win - cost;
    var netLosingOutcome = loss + cost;
    var netProfit = p * Math.max(netWinningOutcome, 0);
    var netLoss = q * netLosingOutcome;
    var grossPF = grossLoss > 0 ? grossProfit / grossLoss : (grossProfit > 0 ? Infinity : null);
    var netPF = netLoss > 0 ? netProfit / netLoss : (netProfit > 0 ? Infinity : null);
    var expR = loss > 0 ? net / loss : null;
    return {
      winProbability: p, lossProbability: q,
      grossExpectancy: gross, netExpectancy: net,
      breakEvenWinRate: breakEven,
      grossProfitFactor: grossPF, netProfitFactor: netPF,
      netWinningOutcome: netWinningOutcome,
      netLosingOutcome: netLosingOutcome,
      expectancyR: expR,
      estimatedTotal: net * input.trades,
      grossProfitPerTrade: grossProfit,
      grossLossPerTrade: grossLoss,
      netProfitPerTrade: netProfit,
      netLossPerTrade: netLoss
    };
  }

  window.NexusExpectancyCore = { calculate: calculate };

  var $ = function (id) { return document.getElementById(id); };
  var form = $("expectancyForm");
  if (!form) return;

  var latest = null;
  var lastInput = null;
  var defaults = { unitMode: "currency", currency: "USD", winRate: 45, trades: 100, avgWin: 200, avgLoss: 100, cost: 5, rValue: 100 };
  var currencySymbols = { USD: "$", EUR: "€", GBP: "£", CAD: "CA$", AUD: "A$", CHF: "CHF ", JPY: "¥", USDT: "USDT " };

  function readNumber(id) {
    var raw = $(id).value.trim();
    if (raw === "") return NaN;
    return Number(raw);
  }
  function unitLabel() { return $("unitMode").value === "r" ? "R" : $("currency").value; }
  function symbol() { return $("unitMode").value === "r" ? "R " : (currencySymbols[$("currency").value] || ($("currency").value + " ")); }
  function format(value, digits) {
    if (value === Infinity) return "∞";
    if (value === -Infinity) return "−∞";
    if (value === null || !Number.isFinite(value)) return "—";
    var abs = Math.abs(value);
    var maximum = digits == null ? (abs !== 0 && abs < 0.01 ? 6 : 2) : digits;
    return new Intl.NumberFormat(undefined, { minimumFractionDigits: 0, maximumFractionDigits: maximum }).format(value);
  }
  function amount(value, digits) {
    if (value === Infinity) return "∞";
    if (value === -Infinity) return "−∞";
    if (value === null || !Number.isFinite(value)) return "—";
    return (value < 0 ? "−" : "") + symbol() + format(Math.abs(value), digits);
  }
  function pct(value) { return Number.isFinite(value) ? format(value, 2) + "%" : "—"; }
  function pf(value) { return value === Infinity ? "∞" : (value == null || !Number.isFinite(value) ? "—" : format(value, 2)); }
  function setText(id, value) { $(id).textContent = value; }
  function setClass(id, cls) { $(id).className = cls; }

  function clearErrors() {
    ["winRate", "trades", "avgWin", "avgLoss", "cost", "rValue"].forEach(function (id) {
      var field = $(id);
      field.removeAttribute("aria-invalid");
      $("err-" + id).textContent = "";
    });
  }
  function error(id, message) {
    $(id).setAttribute("aria-invalid", "true");
    $("err-" + id).textContent = message;
  }
  function readAndValidate() {
    clearErrors();
    var mode = $("unitMode").value;
    var input = {
      unitMode: mode,
      currency: $("currency").value,
      winRate: readNumber("winRate"),
      trades: readNumber("trades"),
      avgWin: readNumber("avgWin"),
      avgLoss: readNumber("avgLoss"),
      cost: readNumber("cost"),
      rValue: mode === "r" ? readNumber("rValue") : null
    };
    var valid = true;
    if (!Number.isFinite(input.winRate) || input.winRate < 0 || input.winRate > 100) { error("winRate", "Enter a win rate from 0 to 100%."); valid = false; }
    if (!Number.isInteger(input.trades) || input.trades < 1 || input.trades > 100000000) { error("trades", "Enter a whole number from 1 to 100,000,000."); valid = false; }
    if (!Number.isFinite(input.avgWin) || input.avgWin <= 0) { error("avgWin", "Average win must be greater than zero."); valid = false; }
    if (!Number.isFinite(input.avgLoss) || input.avgLoss <= 0) { error("avgLoss", "Average loss must be greater than zero."); valid = false; }
    if (!Number.isFinite(input.cost) || input.cost < 0) { error("cost", "Cost must be zero or greater."); valid = false; }
    if (mode === "r" && (!Number.isFinite(input.rValue) || input.rValue <= 0)) { error("rValue", "Enter a value greater than zero, or switch to currency mode."); valid = false; }
    if (input.cost >= input.avgWin && input.winRate > 0) {
      // This is a valid but important case, not an input error.
    }
    return valid ? input : null;
  }

  function updateMode() {
    var isR = $("unitMode").value === "r";
    $("currencyField").hidden = false;
    $("currencyLabel").textContent = isR ? "Currency for 1R estimate" : "Currency";
    $("riskUnitField").hidden = !isR;
    $("avgWinLabel").textContent = isR ? "Average winning trade (R)" : "Average winning trade";
    $("avgLossLabel").textContent = isR ? "Average losing trade (R)" : "Average losing trade";
    $("costUnit").textContent = isR ? "(R)" : "(" + $("currency").value + ")";
    $("costHint").textContent = isR ? "Enter average fees, spread and slippage per completed trade in R. Enter zero if already included in your average results." : "Include the combined average fees, spread and slippage for one completed trade. Enter zero if already included in your average results.";
  }

  function render(input, result) {
    var isR = input.unitMode === "r";
    var displayAmount = function (v) { return amount(v); };
    var netDisplay = displayAmount(result.netExpectancy);
    setText("netExpectancy", netDisplay + (isR ? " / trade" : ""));
    setText("grossExpectancy", displayAmount(result.grossExpectancy));
    setText("breakEven", pct(result.breakEvenWinRate));
    setText("profitFactor", pf(result.netProfitFactor));
    setText("expectancyR", format(result.expectancyR, 3) + "R");
    setText("totalResult", displayAmount(result.estimatedTotal));
    setText("netExpectancySub", result.netExpectancy > 0 ? "Positive average edge after costs" : (result.netExpectancy < 0 ? "Negative average edge after costs" : "Break-even on average after costs"));
    setText("totalResultSub", format(input.trades, 0) + " trades · arithmetic estimate, not compounded" + (isR ? " · ≈ " + amount(result.estimatedTotal * input.rValue, 2) : ""));

    $("winMeter").style.width = input.winRate + "%";
    $("lossMeter").style.flex = String(100 - input.winRate);
    setText("winCaption", "Wins " + pct(input.winRate));
    setText("lossCaption", "Losses " + pct(100 - input.winRate));
    setText("metricAvgWin", displayAmount(input.avgWin));
    setText("metricAvgLoss", displayAmount(input.avgLoss));
    setText("metricCost", displayAmount(input.cost));
    setText("netWin", displayAmount(result.netWinningOutcome));
    setText("netLoss", displayAmount(result.netLosingOutcome));

    var edge = $("edgeNote");
    edge.className = "edge-note";
    if (result.netExpectancy > 0) {
      edge.innerHTML = "<strong class=\"positive\">Positive expectancy under these assumptions.</strong> The average trade is estimated to make " + netDisplay + " after costs. This is not a guarantee that future trades will be profitable.";
    } else if (result.netExpectancy < 0) {
      edge.innerHTML = "<strong class=\"negative\">Negative expectancy under these assumptions.</strong> The average trade is estimated to lose " + amount(Math.abs(result.netExpectancy)) + " after costs. Review win rate, average outcomes and execution costs.";
    } else {
      edge.innerHTML = "<strong>Break-even expectancy.</strong> The estimated average result is zero after costs. Small changes in execution or trade outcomes can move the result either way.";
    }

    var status = $("status");
    status.className = "status";
    status.textContent = "Calculated from " + format(input.trades, 0) + " assumed trades. Change any input to update the results.";
    if (input.winRate === 0) status.textContent += " With a 0% win rate, all trades are modeled as losses.";
    if (input.winRate === 100) status.textContent += " With a 100% win rate, no losing trades are modeled.";
    if (result.netWinningOutcome <= 0 && input.winRate > 0) {
      status.className = "status alert";
      status.textContent += " Warning: average cost is equal to or greater than the average winning trade, so a winning trade has no positive net outcome.";
    }

    var rows = [-10, -5, 0, 5, 10].map(function (offset) {
      var rate = Math.max(0, Math.min(100, input.winRate + offset));
      var p = rate / 100, q = 1 - p;
      var exp = p * input.avgWin - q * input.avgLoss - input.cost;
      var wins = p * Math.max(input.avgWin - input.cost, 0);
      var losses = q * (input.avgLoss + input.cost);
      var factor = losses > 0 ? wins / losses : (wins > 0 ? Infinity : null);
      return { rate: rate, exp: exp, pf: factor, offset: offset };
    });
    $("scenarioBody").innerHTML = rows.map(function (row) {
      var current = row.offset === 0;
      var edgeLabel = row.exp > 0 ? "Positive" : (row.exp < 0 ? "Negative" : "Break-even");
      var cls = row.exp > 0 ? "positive" : (row.exp < 0 ? "negative" : "");
      return "<tr" + (current ? " class=\"current\"" : "") + "><th scope=\"row\">" + pct(row.rate) + (current ? " · current" : "") + "</th><td class=\"" + cls + "\">" + displayAmount(row.exp) + "</td><td>" + pf(row.pf) + "</td><td class=\"" + cls + "\">" + edgeLabel + "</td></tr>";
    }).join("");

    lastInput = input;
    latest = result;
  }

  function calculateAndRender() {
    updateMode();
    var input = readAndValidate();
    if (!input) {
      latest = null;
      $("status").className = "status alert";
      $("status").textContent = "Check the highlighted fields to calculate expectancy.";
      return false;
    }
    render(input, window.NexusExpectancyCore.calculate(input));
    return true;
  }

  function setValues(values) {
    Object.keys(values).forEach(function (key) { if ($(key)) $(key).value = String(values[key]); });
    calculateAndRender();
  }
  function copyResults() {
    if (!latest || !lastInput) return;
    var i = lastInput, r = latest, u = unitLabel();
    var text = [
      "Nexus Studio — Trading Expectancy Results",
      "Input format: " + u,
      "Win rate: " + i.winRate + "%",
      "Average win: " + i.avgWin + " " + u,
      "Average loss: " + i.avgLoss + " " + u,
      "Average cost per trade: " + i.cost + " " + u,
      "Net expectancy per trade: " + r.netExpectancy + " " + u,
      "Gross expectancy per trade: " + r.grossExpectancy + " " + u,
      "Break-even win rate: " + r.breakEvenWinRate + "%",
      "Net profit factor: " + pf(r.netProfitFactor),
      "Expectancy in R: " + r.expectancyR,
      "Estimated net result over " + i.trades + " trades: " + r.estimatedTotal + " " + u,
      (i.unitMode === "r" ? "Value of 1R: " + i.rValue + " " + i.currency + " (currency equivalent is an estimate)" : ""),
      (i.unitMode === "r" ? "Estimated net result in currency: " + (r.estimatedTotal * i.rValue) + " " + i.currency : ""),
      "Assumption: average cost is deducted once from every trade. Educational estimate, not a forecast."
    ].join("\n");
    var status = $("copyStatus");
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { status.textContent = "Results copied."; }).catch(function () { status.textContent = "Copy was blocked by the browser. Use Export CSV instead."; });
    } else {
      status.textContent = "Clipboard is unavailable in this browser context. Use Export CSV instead.";
    }
  }
  function exportCSV() {
    if (!latest || !lastInput) return;
    var i = lastInput, r = latest;
    var rows = [
      ["Metric", "Value", "Unit"],
      ["Input format", i.unitMode === "r" ? "R-multiples" : "Account currency", ""],
      ["Currency", i.unitMode === "r" ? "" : i.currency, ""],
      ["Win rate", i.winRate, "%"], ["Number of trades", i.trades, "trades"],
      ["Average winning trade", i.avgWin, unitLabel()], ["Average losing trade", i.avgLoss, unitLabel()],
      ["Average cost per trade", i.cost, unitLabel()], ["Gross expectancy per trade", r.grossExpectancy, unitLabel()],
      ["Net expectancy per trade", r.netExpectancy, unitLabel()], ["Break-even win rate", r.breakEvenWinRate, "%"],
      ["Gross profit factor", r.grossProfitFactor, "x"], ["Net profit factor", r.netProfitFactor === Infinity ? "Infinity" : r.netProfitFactor, "x"],
      ["Expectancy in R", r.expectancyR, "R"], ["Estimated net result", r.estimatedTotal, unitLabel()]
    ];
    var csv = rows.map(function (row) { return row.map(function (cell) { var s = String(cell == null ? "" : cell); return '"' + s.replace(/"/g, '""') + '"'; }).join(","); }).join("\r\n");
    var blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a"); a.href = url; a.download = "nexus-expectancy-results.csv"; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
  }

  form.addEventListener("submit", function (e) { e.preventDefault(); calculateAndRender(); });
  form.addEventListener("input", function (e) { if (e.target && e.target.matches("input")) calculateAndRender(); });
  form.addEventListener("change", function () { calculateAndRender(); });
  $("unitMode").addEventListener("change", function () { updateMode(); calculateAndRender(); });
  $("currency").addEventListener("change", function () { updateMode(); calculateAndRender(); });
  $("exampleBtn").addEventListener("click", function () {
    setValues({ unitMode: "currency", currency: "USD", winRate: 45, trades: 100, avgWin: 200, avgLoss: 100, cost: 5, rValue: 100 });
  });
  $("resetBtn").addEventListener("click", function () { setValues(defaults); });
  $("copyBtn").addEventListener("click", copyResults);
  $("csvBtn").addEventListener("click", exportCSV);

  updateMode();
  calculateAndRender();
})();
