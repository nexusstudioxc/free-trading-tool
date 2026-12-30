/*
 * Monte Carlo simulator: engine (pure functions) first, then the page UI.
 * All rates passed to the engine are fractions (0.01 = 1%).
 */
(function (global) {
  "use strict";

  var SAMPLE_CURVES = 30;
  var MAX_POINTS = 401;          // x positions plotted; statistics use every trade
  var CEILING = 1e300;           // stops extreme compounding from overflowing to Infinity
  var TOLERANCE = 1e-9;          // relative to starting capital, for threshold comparisons
  var PERCENTILES = [0.10, 0.25, 0.50, 0.75, 0.90];

  /* ---------- Engine ---------- */

  /** mulberry32: deterministic floats in [0, 1) from a 32-bit unsigned seed. */
  function seededRng(seed) {
    var state = seed >>> 0;
    return function () {
      state = (state + 0x6D2B79F5) >>> 0;
      var t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function snapZero(x) { return Math.abs(x) < 1e-12 ? 0 : x; }

  /** E = W * avgWinR - (1 - W) * avgLossR */
  function expectancy(winRate, winR, lossR) {
    return snapZero(winRate * winR - (1 - winRate) * lossR);
  }

  /** Per-trade cost in R. In fixed mode this is at the full risk size. */
  function feeInR(p) {
    var risk = p.mode === "compound" ? p.riskPct : p.riskDollar;
    if (!(risk > 0)) return 0;
    return p.mode === "compound" ? p.feePct / risk : p.feePct * p.capital / risk;
  }

  /** One trade. Result is always within [0, CEILING]. */
  function stepBalance(balance, isWin, p) {
    var next;
    if (p.mode === "compound") {
      next = balance * (1 + (isWin ? p.riskPct * p.winR : -p.riskPct * p.lossR) - p.feePct);
    } else {
      var risk = Math.min(p.riskDollar, balance); // cannot risk more than the account holds
      next = balance + (isWin ? risk * p.winR : -risk * p.lossR) - p.feePct * p.capital;
    }
    if (next <= p.capital * 1e-12) return 0;     // rounding dust is an empty account
    return Math.min(next, CEILING);
  }

  function chartSteps(trades) {
    var count = Math.min(trades + 1, MAX_POINTS);
    var steps = [];
    for (var i = 0; i < count; i++) steps.push(Math.round(i * trades / (count - 1)));
    return steps;
  }

  /** One equity path. onPoint(index, balance, peak) fires at each trade listed in steps. */
  function simulateRun(p, steps, rng, onPoint) {
    var tol = p.capital * TOLERANCE;
    var ruinLevel = p.capital * p.ruinFraction;
    var limit = p.ddLimit === null ? null : p.capital * p.ddLimit;
    var balance = p.capital, peak = p.capital, maxDD = 0, streak = 0, longest = 0;
    var ruined = false, staticBreach = false, trailingBreach = false, next = 0;

    if (onPoint) onPoint(next, balance, peak);
    next = 1;
    for (var t = 1; t <= p.trades; t++) {
      if (balance > 0) {                        // an empty account stops trading
        var isWin = rng() < p.winRate;
        balance = stepBalance(balance, isWin, p);
        streak = isWin ? 0 : streak + 1;
        if (streak > longest) longest = streak;
        if (balance > peak) peak = balance;
        var dd = (peak - balance) / peak;       // peak >= capital > 0
        if (dd > maxDD) maxDD = dd;
        if (balance <= ruinLevel + tol) ruined = true;
        if (limit !== null) {
          if (balance <= p.capital - limit + tol) staticBreach = true;
          if (balance <= peak - limit + tol) trailingBreach = true;
        }
      }
      if (t === steps[next]) { if (onPoint) onPoint(next, balance, peak); next++; }
    }
    return { final: balance, maxDD: maxDD, streak: longest, ruined: ruined, staticBreach: staticBreach, trailingBreach: trailingBreach };
  }

  /** Linear interpolation between closest ranks (Hyndman-Fan type 7, as Excel PERCENTILE.INC). */
  function percentile(sorted, q) {
    var pos = (sorted.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
  }

  /**
   * Resumable simulation. work(budgetMs) does a slice and returns progress in [0, 1];
   * when it returns 1, job.result is ready. Results do not depend on slice size.
   */
  function createJob(p) {
    var rng = seededRng(p.seed);
    var steps = chartSteps(p.trades);
    var column = function () { return new Float64Array(p.runs); };
    var columns = steps.map(column);
    var peaks = steps.map(column);
    var finals = column(), dds = column(), streaks = column();
    var ruins = 0, staticB = 0, trailingB = 0, profits = 0, zeroed = 0;
    var r = 0, c = 0, samples = null;
    var curves = PERCENTILES.map(function () { return []; });
    var peakMedian = [];
    var job = { result: null, work: work };

    function oneRun() {
      var i = r;
      var run = simulateRun(p, steps, rng, function (k, bal, peak) { columns[k][i] = bal; peaks[k][i] = peak; });
      finals[i] = run.final; dds[i] = run.maxDD; streaks[i] = run.streak;
      if (run.ruined) ruins++;
      if (run.staticBreach) staticB++;
      if (run.trailingBreach) trailingB++;
      if (run.final > p.capital * (1 + TOLERANCE)) profits++;
      if (run.final === 0) zeroed++;
      r++;
    }

    function takeSamples() {        // must happen before the columns are sorted
      var pool = [], i, j, tmp, n = Math.min(SAMPLE_CURVES, p.runs);
      for (i = 0; i < p.runs; i++) pool.push(i);
      for (i = 0; i < n; i++) {
        j = i + Math.floor(rng() * (p.runs - i));
        tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
      }
      samples = pool.slice(0, n).map(function (run) { return columns.map(function (col) { return col[run]; }); });
    }

    function oneColumn() {
      var col = columns[c].sort();
      PERCENTILES.forEach(function (q, k) { curves[k].push(percentile(col, q)); });
      peakMedian.push(percentile(peaks[c].sort(), 0.5));
      c++;
    }

    function finish() {
      finals.sort(); dds.sort(); streaks.sort();
      var sum = function (a) { return a.reduce(function (s, v) { return s + v; }, 0); };
      var gross = expectancy(p.winRate, p.winR, p.lossR);
      var factor = function (x) { return Math.max(1 + x - p.feePct, 0); };
      var growth = null;          // mean log growth per trade (compounding only)
      if (p.mode === "compound") {
        growth = 0;
        if (p.winRate > 0) growth += p.winRate * Math.log(factor(p.riskPct * p.winR));
        if (p.winRate < 1) growth += (1 - p.winRate) * Math.log(factor(-p.riskPct * p.lossR));
      }
      job.result = {
        steps: steps, samples: samples, curves: curves, peakMedian: peakMedian,
        gross: gross, net: snapZero(gross - feeInR(p)), growth: growth,
        finals: PERCENTILES.map(function (q) { return percentile(finals, q); }),
        dds: PERCENTILES.map(function (q) { return percentile(dds, q); }),
        avgDD: sum(dds) / p.runs, worstDD: dds[p.runs - 1],
        ruinProb: ruins / p.runs,
        staticBreachProb: staticB / p.runs, trailingBreachProb: trailingB / p.runs,
        profitProb: profits / p.runs, zeroProb: zeroed / p.runs,
        streak95: streaks[Math.max(0, Math.ceil(p.runs * 95 / 100) - 1)], // nearest rank
        avgStreak: sum(streaks) / p.runs, worstStreak: streaks[p.runs - 1]
      };
    }

    function work(budgetMs) {
      var start = Date.now();
      do {
        if (r < p.runs) oneRun();
        else if (!samples) takeSamples();
        else if (c < steps.length) oneColumn();
        else { if (!job.result) finish(); return 1; }
      } while (Date.now() - start < budgetMs);
      return Math.min(0.999, 0.9 * r / p.runs + 0.1 * c / steps.length);
    }
    return job;
  }

  function runSync(p) {
    var job = createJob(p);
    while (job.work(1000) < 1) { /* finish */ }
    return job.result;
  }

  var engine = {
    seededRng: seededRng, expectancy: expectancy, feeInR: feeInR, stepBalance: stepBalance,
    chartSteps: chartSteps, simulateRun: simulateRun, percentile: percentile,
    createJob: createJob, runSync: runSync, PERCENTILES: PERCENTILES
  };
  global.NexusMC = engine;
  if (typeof document === "undefined" || !document.getElementById("form")) return;

  /* ---------- Validation ---------- */

  var $ = function (id) { return document.getElementById(id); };
  var NUMBERS = ["capital", "riskPct", "riskDollar", "winRate", "winR", "lossR", "fee", "trades", "runs", "ruin", "ddLimit", "seed"];
  var RULES = {
    capital: [1, 1e12, "Enter an amount from 1 to 1 trillion."],
    riskPct: [0.01, 100, "Enter a risk from 0.01 to 100%."],
    riskDollar: [0.01, 1e12, "Enter an amount of at least 0.01."],
    winRate: [0, 100, "Enter a win rate from 0 to 100."],
    winR: [0, 100, "Enter a value from 0 to 100 R."],
    lossR: [0, 100, "Enter a value from 0 to 100 R."],
    fee: [0, 10, "Enter a fee from 0 to 10%."],
    trades: [1, 10000, "Enter a whole number from 1 to 10,000.", true],
    runs: [10, 10000, "Enter a whole number from 10 to 10,000.", true],
    ruin: [0, 99, "Enter a threshold from 0 to 99%."],
    ddLimit: [0.1, 100, "Enter a limit from 0.1 to 100%."],
    seed: [0, 4294967295, "Enter a whole number from 0 to 4294967295.", true]
  };
  var OPTIONAL = { fee: true, ddLimit: true, seed: true };
  var MAX_WORK = 5e7;
  var EXAMPLE = { capital: 10000, riskPct: 1, riskDollar: 100, winRate: 45, winR: 2, lossR: 1, fee: 0.05, trades: 100, runs: 1000, ruin: 50, ddLimit: 10, seed: "" };

  function setError(id, message) {
    $("err-" + id).textContent = message;
    $(id).setAttribute("aria-invalid", String(!!message));
  }

  /** Returns engine parameters, or null after painting every error. */
  function readParams() {
    var mode = $("mode").value, v = {}, errors = {};
    NUMBERS.forEach(function (id) {
      var input = $(id), raw = input.value.trim(), rule = RULES[id];
      var inactive = (id === "riskPct" && mode !== "compound") || (id === "riskDollar" && mode !== "fixed");
      v[id] = raw === "" ? null : Number(raw);
      if (inactive) return;
      if (input.validity.badInput) errors[id] = "Not a valid number.";
      else if (raw === "") { if (!OPTIONAL[id]) errors[id] = "Required."; }
      else if (!isFinite(v[id]) || v[id] < rule[0] || v[id] > rule[1] || (rule[3] && !Number.isInteger(v[id]))) errors[id] = rule[2];
    });
    if (mode === "fixed" && !errors.riskDollar && !errors.capital && v.riskDollar > v.capital) errors.riskDollar = "Risk cannot exceed the starting balance.";
    if (!errors.trades && !errors.runs && v.trades * v.runs > MAX_WORK) errors.trades = "Trades × runs cannot exceed 50,000,000.";
    NUMBERS.forEach(function (id) { setError(id, errors[id] || ""); });
    var first = NUMBERS.filter(function (id) { return errors[id]; })[0];
    if (first) { $(first).focus(); return null; }
    return {
      mode: mode, ddMode: $("ddMode").value, capital: v.capital,
      riskPct: mode === "compound" ? v.riskPct / 100 : 0,
      riskDollar: mode === "fixed" ? v.riskDollar : 0,
      winRate: v.winRate / 100, winR: v.winR, lossR: v.lossR, feePct: (v.fee || 0) / 100,
      trades: v.trades, runs: v.runs, ruinFraction: v.ruin / 100,
      ddLimit: v.ddLimit === null ? null : v.ddLimit / 100,
      seed: v.seed === null ? randomSeed() : v.seed
    };
  }

  function randomSeed() {
    if (global.crypto && global.crypto.getRandomValues) return global.crypto.getRandomValues(new Uint32Array(1))[0];
    return Date.now() >>> 0;
  }

  /* ---------- Formatting ---------- */

  function money(v) {
    if (Math.abs(v) >= 1e15) return "$" + v.toExponential(2);
    var big = Math.abs(v) >= 1e6, small = Math.abs(v) < 100 && v !== 0;
    return new Intl.NumberFormat("en-US", {
      style: "currency", currency: "USD", notation: big ? "compact" : "standard",
      minimumFractionDigits: small ? 2 : 0, maximumFractionDigits: big || small ? 2 : 0
    }).format(v);
  }
  function pct(x) {
    var v = x * 100;
    if (v > 0 && v < 0.05) return "<0.1%";
    if (v < 100 && v >= 99.95) return ">99.9%";
    if (Math.abs(v) >= 1e6) return v.toExponential(2) + "%";
    return v.toFixed(1) + "%";
  }
  function signed(text, x) { return (x > 0 ? "+" : "") + text; }
  function rText(x) { return signed(x.toFixed(3) + "R", x); }
  function level(x) { return x < 0.05 ? ["good", "Low"] : x < 0.25 ? ["warn", "Moderate"] : ["bad", "High"]; }

  function kpi(id, value, sub, className) {
    $(id).textContent = value;
    $(id).className = "kpi-value " + (className || "");
    $(id + "Sub").textContent = sub || "";
  }

  /* ---------- Results ---------- */

  var last = null;   // { p, r }

  function renderResults(p, r) {
    var risk = p.mode === "compound" ? p.riskPct * p.capital : p.riskDollar;
    var sign = r.net > 0 ? ["good", "Positive"] : r.net < 0 ? ["bad", "Negative"] : ["", "Zero"];
    var expSub = sign[1] + " edge after fees. Gross " + rText(r.gross) + ". About " + money(r.net * risk) + " per trade at the starting risk.";
    if (r.growth !== null && r.net > 0 && r.growth < 0) expSub += " Warning: at this risk size the typical account still shrinks over time.";
    kpi("kExp", rText(r.net), expSub, sign[0]);

    var median = r.finals[2], change = median / p.capital - 1;
    kpi("kMedian", money(median), signed(pct(change), change) + " vs. start");
    kpi("kDD", pct(r.dds[2]), "Average " + pct(r.avgDD) + " · worst " + pct(r.worstDD));
    var ruin = level(r.ruinProb);
    kpi("kRuin", pct(r.ruinProb), ruin[1] + ". Runs that touched " + money(p.capital * p.ruinFraction) + " (" + +(p.ruinFraction * 100).toFixed(2) + "%) or less.", ruin[0]);
    kpi("kProfit", pct(r.profitProb), "Runs ending above " + money(p.capital) + (r.zeroProb ? " · " + pct(r.zeroProb) + " ended at $0" : ""));
    kpi("kRange", money(r.finals[0]) + " – " + money(r.finals[4]), "The middle 80% of final balances");

    if (p.ddLimit === null) {
      kpi("kBreach", "Off", "Enter a drawdown limit to measure this.");
    } else {
      var isStatic = p.ddMode === "static";
      var prob = isStatic ? r.staticBreachProb : r.trailingBreachProb;
      kpi("kBreach", pct(prob), level(prob)[1] + ". " + (isStatic ? "Static" : "Trailing") + " method. " +
        (isStatic ? "Trailing" : "Static") + ": " + pct(isStatic ? r.trailingBreachProb : r.staticBreachProb), level(prob)[0]);
    }
    kpi("kStreak", r.streak95 + " losses", "Average longest " + r.avgStreak.toFixed(1) + " · worst " + r.worstStreak);

    $("table").innerHTML = PERCENTILES.map(function (q, i) {
      var ret = r.finals[i] / p.capital - 1;
      return '<tr><th scope="row">' + (q === 0.5 ? "Median" : q * 100 + "th") + "</th><td>" + money(r.finals[i]) +
        "</td><td>" + signed(pct(ret), ret) + "</td><td>" + pct(r.dds[i]) + "</td></tr>";
    }).join("");
  }

  function clearResults() {
    last = null;
    ["kExp", "kMedian", "kDD", "kRuin", "kProfit", "kRange", "kBreach", "kStreak"].forEach(function (id) { kpi(id, "-"); });
    $("table").innerHTML = '<tr><th scope="row">No results yet</th><td>-</td><td>-</td><td>-</td></tr>';
    drawChart();
  }

  /* ---------- Canvas chart ---------- */

  var geometry = null;

  function css(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }

  /** Lines in legend order: label, values per step, colour, width, dash pattern. */
  function chartLines(p, r) {
    var names = ["10th percentile", "25th percentile", "Median", "75th percentile", "90th percentile"];
    var lines = [2, 4, 3, 1, 0].map(function (i) {
      var outer = i === 0 || i === 4;
      return {
        label: names[i], values: r.curves[i],
        color: css(i === 2 ? "--chart-median" : outer ? "--chart-outer" : "--chart-inner"),
        width: i === 2 ? 3 : 1.8, dash: i === 2 ? [] : outer ? [9, 5] : [2, 3]
      };
    });
    if ($("showLimit").checked) {
      var flat = function (y) { return r.steps.map(function () { return y; }); };
      lines.push({ label: "Ruin level", values: flat(p.capital * p.ruinFraction), color: css("--chart-limit"), width: 1.8, dash: [12, 4, 2, 4] });
      if (p.ddLimit !== null) {
        var amount = p.capital * p.ddLimit, isStatic = p.ddMode === "static";
        lines.push({
          label: isStatic ? "Static drawdown floor" : "Trailing floor (median of runs)",
          values: isStatic ? flat(p.capital - amount) : r.peakMedian.map(function (v) { return v - amount; }),
          color: css("--chart-limit"), width: 1.8, dash: [5, 5]
        });
      }
    }
    return lines;
  }

  function niceTicks(min, max, count) {
    var raw = (max - min) / count, mag = Math.pow(10, Math.floor(Math.log10(raw)));
    var step = [1, 2, 2.5, 5, 10].map(function (m) { return m * mag; }).filter(function (s) { return s >= raw; })[0];
    var ticks = [];
    for (var v = Math.ceil(min / step) * step; v <= max + step * 1e-6; v += step) ticks.push(v);
    return ticks;
  }

  function drawChart(cursor) {
    var canvas = $("chart"), ctx = canvas.getContext("2d");
    var width = canvas.clientWidth, height = canvas.clientHeight, ratio = global.devicePixelRatio || 1;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.font = "12px system-ui, sans-serif";
    ctx.fillStyle = css("--muted");
    $("saveBtn").disabled = !last;
    if (!last) {
      geometry = null;
      $("legend").innerHTML = "";
      $("tip").hidden = true;
      ctx.textAlign = "center";
      ctx.fillText("Run a simulation to see equity paths.", width / 2, height / 2);
      return;
    }
    var p = last.p, r = last.r, log = $("logScale").checked;
    var lines = chartLines(p, r);
    var floor = p.capital * 1e-4;                       // lowest value shown on a log axis
    var t = log ? function (v) { return Math.log10(Math.max(v, floor)); } : function (v) { return v; };
    var min = Infinity, max = -Infinity;
    lines.map(function (l) { return l.values; }).concat(r.samples).forEach(function (values) {
      values.forEach(function (v) { var y = t(v); if (y < min) min = y; if (y > max) max = y; });
    });
    if (!(max > min)) { min -= Math.abs(min) * 0.05 || 1; max += Math.abs(max) * 0.05 || 1; }
    else { var room = (max - min) * 0.05; min -= room; max += room; }

    var box = { left: 76, top: 10, right: width - 12, bottom: height - 40 };
    var x = function (trade) { return box.left + (box.right - box.left) * trade / p.trades; };
    var y = function (v) { return box.bottom - (box.bottom - box.top) * (v - min) / (max - min); };
    ctx.strokeStyle = css("--chart-grid");
    ctx.lineWidth = 1;

    function gridLine(x1, y1, x2, y2) { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }
    var yTicks = niceTicks(min, max, 6);
    if (log && yTicks.length < 3) yTicks = [0, 1, 2, 3, 4].map(function (i) { return min + (max - min) * i / 4; });
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    yTicks.forEach(function (tick) {
      gridLine(box.left, y(tick), box.right, y(tick));
      ctx.fillText(money(log ? Math.pow(10, tick) : tick), box.left - 6, y(tick));
    });
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    niceTicks(0, p.trades, width < 500 ? 4 : 8).forEach(function (tick) {
      if (tick % 1) return;
      gridLine(x(tick), box.top, x(tick), box.bottom);
      ctx.fillText(String(tick), x(tick), box.bottom + 6);
    });
    ctx.fillText("Trade number", (box.left + box.right) / 2, height - 16);

    function path(values, color, lineWidth, dash) {
      ctx.strokeStyle = color; ctx.lineWidth = lineWidth; ctx.setLineDash(dash);
      ctx.beginPath();
      values.forEach(function (v, i) {
        if (i) ctx.lineTo(x(r.steps[i]), y(t(v))); else ctx.moveTo(x(r.steps[i]), y(t(v)));
      });
      ctx.stroke();
      ctx.setLineDash([]);
    }
    r.samples.forEach(function (values) { path(values, css("--chart-sample"), 1, []); });
    lines.slice().reverse().forEach(function (l) { path(l.values, l.color, l.width, l.dash); });
    if (cursor !== undefined) { ctx.strokeStyle = css("--muted"); ctx.lineWidth = 1; gridLine(x(r.steps[cursor]), box.top, x(r.steps[cursor]), box.bottom); }

    geometry = { box: box, lines: lines };
    $("legend").innerHTML = lines.map(function (l) {
      var style = l.dash.length === 0 ? "solid" : l.dash[0] < 4 ? "dotted" : l.dash.length > 2 ? "double" : "dashed";
      return '<li><i style="border-top-style:' + style + ";border-top-color:" + l.color + '"></i>' + l.label + "</li>";
    }).join("") + '<li><i style="border-top-width:1px;border-top-color:' + css("--muted") + '"></i>Sample runs</li>';
  }

  function hover(event) {
    if (!geometry) return;
    var rect = $("chart").getBoundingClientRect(), px = event.clientX - rect.left, box = geometry.box;
    var trade = (px - box.left) / (box.right - box.left) * last.p.trades;
    var best = 0;
    last.r.steps.forEach(function (s, i) { if (Math.abs(s - trade) < Math.abs(last.r.steps[best] - trade)) best = i; });
    drawChart(best);
    var tip = $("tip");
    tip.textContent = "Trade " + last.r.steps[best] + "\n" + geometry.lines.map(function (l) { return l.label + ": " + money(l.values[best]); }).join("\n");
    tip.hidden = false;
    tip.style.left = px > rect.width / 2 ? "84px" : "auto";
    tip.style.right = px > rect.width / 2 ? "auto" : "12px";
  }

  function savePng() {
    if (!last) return;
    drawChart();
    var source = $("chart"), ratio = source.width / source.clientWidth, width = source.clientWidth;
    var out = document.createElement("canvas"), ctx = out.getContext("2d");
    var items = geometry.lines, perRow = width < 600 ? 2 : 3;
    var legendHeight = Math.ceil(items.length / perRow) * 20;
    var height = source.clientHeight + legendHeight + 56;
    out.width = (width + 32) * ratio;
    out.height = height * ratio;
    ctx.scale(ratio, ratio);
    ctx.fillStyle = css("--bg");              // opaque base: glass cards are translucent
    ctx.fillRect(0, 0, width + 32, height);
    ctx.fillStyle = css("--card");
    ctx.fillRect(0, 0, width + 32, height);
    ctx.drawImage(source, 16, 16, width, source.clientHeight);
    ctx.font = "12px system-ui, sans-serif";
    ctx.textBaseline = "middle";
    items.forEach(function (l, i) {
      var x = 16 + (i % perRow) * width / perRow, y = source.clientHeight + 28 + Math.floor(i / perRow) * 20;
      ctx.strokeStyle = l.color; ctx.lineWidth = l.width; ctx.setLineDash(l.dash);
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 28, y); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = css("--text");
      ctx.fillText(l.label, x + 34, y);
    });
    ctx.fillStyle = css("--muted");
    ctx.textAlign = "right";
    ctx.fillText("Seed " + last.p.seed + " · nexus-studio-1ld.pages.dev", width + 16, height - 14);
    out.toBlob(function (blob) {
      if (!blob) return;
      var url = URL.createObjectURL(blob), a = document.createElement("a");
      a.href = url;
      a.download = "monte-carlo-equity-paths.png";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    }, "image/png");
  }

  /* ---------- Running, progress, cancel ---------- */

  var active = null;                        // the one running job, or null
  var channel = new MessageChannel();       // yields to the UI without background-tab timer delays
  channel.port1.onmessage = tick;

  function status(text, alert) {
    $("status").textContent = text;
    $("status").className = "status" + (alert ? " alert" : "");
  }
  function busy(on) {
    $("inputs").disabled = on;
    ["runBtn", "exampleBtn", "resetBtn"].forEach(function (id) { $(id).disabled = on; });
    $("progressRow").hidden = !on;
  }
  function progress(value) {
    $("progress").value = value;
    $("progressText").textContent = Math.floor(value * 100) + "%";
  }

  function start() {
    if (active) return;
    var p = readParams();
    if (!p) { status("Fix the highlighted inputs to run the simulation.", true); return; }
    try { active = { p: p, job: createJob(p), started: performance.now() }; }
    catch (error) { status("Not enough memory. Reduce trades or runs.", true); return; }
    clearResults();                         // never show old numbers beside new inputs
    busy(true);
    progress(0);
    status("Simulating…");
    $("cancelBtn").focus();
    channel.port2.postMessage(0);
  }

  function tick() {
    if (!active) return;
    var done;
    try { done = active.job.work(20); }
    catch (error) { console.error(error); active = null; busy(false); status("Simulation failed: " + error.message, true); return; }
    progress(done);
    if (done < 1) { setTimeout(function () { channel.port2.postMessage(0); }, 0); return; }
    last = { p: active.p, r: active.job.result };
    var ms = Math.round(performance.now() - active.started);
    active = null;
    busy(false);
    renderResults(last.p, last.r);
    drawChart();
    status(last.p.runs.toLocaleString("en-US") + " runs × " + last.p.trades.toLocaleString("en-US") + " trades in " + ms + " ms. Seed used: " + last.p.seed);
  }

  function cancel() {
    if (!active) return;
    active = null;
    busy(false);
    status("Simulation cancelled.", true);
    $("runBtn").focus();
  }

  /* ---------- Form ---------- */

  function syncMode() {
    var fixed = $("mode").value === "fixed";
    $("field-riskPct").hidden = fixed;
    $("field-riskDollar").hidden = !fixed;
    $("fee-hint").textContent = fixed
      ? "Extra cost per trade, as a % of the starting balance."
      : "Extra cost per trade, as a % of current equity. 0.05 = $5 per $10,000.";
  }

  function fill(values, message) {
    $("form").reset();
    NUMBERS.forEach(function (id) { $(id).value = values ? values[id] : ""; setError(id, ""); });
    syncMode();
    clearResults();
    status(message);
  }

  $("form").addEventListener("submit", function (e) { e.preventDefault(); start(); });
  $("form").addEventListener("input", function (e) {
    var id = e.target.id;
    if (id === "logScale" || id === "showLimit") { drawChart(); return; }
    if (RULES[id]) setError(id, "");
    if (id === "mode") syncMode();
    if (last) status("Inputs changed. Run the simulation to update the results.", true);
  });
  $("cancelBtn").addEventListener("click", cancel);
  $("resetBtn").addEventListener("click", function () { fill(null, "Enter your parameters, then run the simulation."); });
  $("exampleBtn").addEventListener("click", function () { fill(EXAMPLE, "Example loaded. Run the simulation when ready."); });
  $("saveBtn").addEventListener("click", savePng);
  $("chart").addEventListener("pointermove", hover);
  $("chart").addEventListener("pointerleave", function () { $("tip").hidden = true; drawChart(); });
  document.addEventListener("nexus:appearance", function () { drawChart(); });
  if (global.ResizeObserver) new ResizeObserver(function () { drawChart(); }).observe($("chart").parentNode);
  else global.addEventListener("resize", function () { drawChart(); });

  fill(null, "Enter your parameters, then run the simulation.");
})(typeof window !== "undefined" ? window : globalThis);
