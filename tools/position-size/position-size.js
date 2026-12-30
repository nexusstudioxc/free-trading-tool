/* Nexus Studio Position Size Calculator
 * Local-only calculation engine. No network requests or external dependencies.
 * Model: linear P&L; adverse slippage is applied to the stop execution price.
 * Fees are charged on entry notional and stop-exit notional. Conversion rate means
 * account-currency units per one quote-currency unit.
 */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var form = $("ps-form");
  if (!form) return;
  var lastResult = null;

  function n(id) { var v = $(id).value.trim(); return v === "" ? null : Number(v); }
  function val(id) { return $(id).value.trim(); }
  function checked(id) { return $(id).checked; }
  function show(id, yes) { $(id).classList.toggle("ps-hidden", !yes); }
  function setText(id, text) { $(id).textContent = text; }
  function fmt(value, max) {
    if (!Number.isFinite(value)) return "—";
    return new Intl.NumberFormat(undefined, { maximumFractionDigits: max == null ? 4 : max }).format(value);
  }
  function money(value, currency) {
    if (!Number.isFinite(value)) return "—";
    try { return new Intl.NumberFormat(undefined, { style: "currency", currency: currency, maximumFractionDigits: 2 }).format(value); }
    catch (_) { return fmt(value, 2) + " " + currency; }
  }
  function accountCurrency() {
    return val("accountCurrency") === "OTHER" ? val("accountCurrencyOther").toUpperCase() : val("accountCurrency");
  }
  function fail(message) {
    show("result-error", true); setText("result-error", message);
    show("results", false); show("result-placeholder", false); show("result-warning", false);
    lastResult = null;
  }
  function validate(s) {
    var r = window.NexusPositionSize.calculate(s.engineInput);
    return r.ok ? [] : Object.keys(r.errors || {}).map(function(k){ return r.errors[k]; });
  }
  function readState() {
    var balance=n("accountBalance"), riskMode=document.querySelector('input[name="riskMode"]:checked').value;
    var riskPercent=n("riskPercent"), fixedRisk=n("riskFixed"), instrument=val("instrument");
    var direction=val("direction"), entry=n("entryPrice"), stop=n("stopPrice");
    var target=val("takeProfit")===""?null:n("takeProfit"), account=accountCurrency();
    var quote=val("quoteCurrency").toUpperCase(), lotType=val("lotType");
    var contractSize=instrument==="forex"?(lotType==="custom"?n("contractSize"):Number(lotType)):1;
    var fees=checked("feesEnabled"), slip=checked("slippageEnabled"), feeType=val("feeType");
    var entrySlip=slip?n("entrySlippage"):0, exitSlip=slip?n("exitSlippage"):0;
    var budget=riskMode==="percent"?balance*riskPercent/100:fixedRisk;
    var engineInput={
      instrument:instrument,direction:direction,riskMode:riskMode,balance:balance,riskPct:riskPercent,riskAmount:fixedRisk,
      accountCurrency:account,quoteCurrency:quote,baseCurrency:val("baseCurrency").toUpperCase(),
      conversionRate:account===quote?1:n("conversionRate"),entry:entry,stop:stop,takeProfit:target,
      minQty:n("minQty"),qtyStep:n("qtyStep"),feesOn:fees,feeType:feeType,
      entryFee:fees?n("entryFee"):0,exitFee:fees?n("exitFee"):0,
      slippageOn:slip,entrySlippage:entrySlip,exitSlippage:exitSlip,
      pipSize:n("pipSize"),contractSize:contractSize,multiplier:instrument==="futures"?n("multiplier"):1,
      leverage:instrument==="futures"?n("leverage"):null
    };
    return {balance:balance,riskMode:riskMode,riskPercent:riskPercent,fixedRisk:fixedRisk,budget:budget,
      instrument:instrument,direction:direction,entry:entry,stop:stop,target:target,accountCurrency:account,
      quoteCurrency:quote,conversion:engineInput.conversionRate,contractSize:contractSize,pipSize:n("pipSize"),
      multiplier:engineInput.multiplier,leverage:engineInput.leverage,fees:fees,entryFee:feeType==="percent"?engineInput.entryFee/100:engineInput.entryFee,
      exitFee:feeType==="percent"?engineInput.exitFee/100:engineInput.exitFee,slippage:slip,slippagePct:0,
      minQty:n("minQty"),step:n("qtyStep"),symbol:val("symbol"),feeType:feeType,engineInput:engineInput};
  }
  function calculate(s) {
    var result=window.NexusPositionSize.calculate(s.engineInput);
    if (!result.ok) throw new Error(Object.keys(result.errors||{}).map(function(k){return result.errors[k];}).join(" "));
    if (result.status==="below-min") return {tooSmall:true,rawQty:result.rawQty,roundedQty:0,engine:result};
    return {tooSmall:false,rawQty:result.rawQty,quantity:result.quantity,
      model:{totalLoss:result.actualRisk,notional:result.notional,fees:result.entryFee+result.exitFee,
        slippageCost:result.slippageCost,entryFee:result.entryFee,exitFee:result.exitFee,margin:result.margin},
      rr:result.rewardRisk,profit:result.profitAtTarget,distance:result.stopDistance,
      distancePct:result.stopDistancePct,pips:result.stopPips,
      qtyLabel:s.instrument==="forex"?"lots":s.instrument==="stocks"?"shares":"units",engine:result};
  }
  function render(s, r) {
    show("result-placeholder", false); show("result-error", false); show("result-warning", false); show("results", true);
    var c = s.accountCurrency, maxQty = s.instrument === "forex" ? 4 : 8;
    setText("out-quantity", fmt(r.quantity, maxQty) + " " + r.qtyLabel);
    var extra = s.instrument === "forex" ? fmt(r.quantity * s.contractSize, 2) + " base-currency units" : (s.symbol ? s.symbol.toUpperCase() : s.instrument.toUpperCase());
    setText("out-quantity-sub", extra + " · Raw size before rounding: " + fmt(r.rawQty, 8));
    setText("out-budget", money(s.budget, c)); setText("out-loss", money(r.model.totalLoss, c));
    setText("out-risk-pct", fmt(r.model.totalLoss / s.balance * 100, 3) + "%");
    setText("out-distance", fmt(r.distance, 8) + " (" + fmt(r.distancePct, 3) + "%)");
    setText("out-notional", money(r.model.notional, c));
    setText("out-costs", money(r.model.fees + r.model.slippageCost, c));
    setText("out-entry-fee", money(r.model.entryFee, c));
    setText("out-exit-fee", money(r.model.exitFee, c));
    setText("out-slippage", money(r.model.slippageCost, c));
    show("metric-margin", s.instrument === "futures");
    if (s.instrument === "futures") setText("out-margin", money(r.model.margin, c));
    show("metric-rr", s.target !== null); show("metric-profit", s.target !== null);
    if (s.target !== null) {
      setText("out-rr", r.rr === null ? "—" : fmt(r.rr, 2) + "R");
      setText("out-profit", money(r.profit, c));
    }
    show("metric-pips", s.instrument === "forex");
    show("metric-pip-value", s.instrument === "forex");
    if (s.instrument === "forex") { setText("out-pips", fmt(r.pips, 2) + " pips"); setText("out-pip-value", money(r.engine.pipValuePerLot, c)); }
    var used = s.budget > 0 ? Math.min(100, r.model.totalLoss / s.budget * 100) : 0;
    $("risk-bar").classList.toggle("over", r.model.totalLoss > s.budget * (1 + 1e-9));
    $("risk-bar-fill").style.width = used + "%";
    setText("out-budget-label", money(r.model.totalLoss, c) + " / " + money(s.budget, c));
    setText("risk-bar-note", fmt(used, 2) + "% of the risk budget is used. Remaining budget: " + money(Math.max(0, s.budget - r.model.totalLoss), c) + ".");
    var warning = [];
    if (s.budget > s.balance) warning.push("Your selected risk budget is greater than the account balance. Confirm this is intentional; the calculator does not impose a broker buying-power limit.");
    if (s.instrument === "spot" && s.direction === "short") warning.push("Short selling spot assets is not supported by every venue. Confirm that your account can open this position.");
    if (s.instrument === "futures") warning.push("Margin is a simplified estimate. Funding, maintenance margin, liquidation fees and exchange rules are excluded.");
    if ((s.instrument === "spot" || s.instrument === "stocks") && s.direction === "long" && r.model.notional > s.balance) warning.push("The calculated notional is greater than your account balance. This sizing model does not enforce cash-available or broker buying-power limits.");
    if (s.accountCurrency !== s.quoteCurrency && !(s.instrument==="forex" && s.accountCurrency===val("baseCurrency").toUpperCase())) warning.push("Currency conversion uses your manually supplied rate; it is not live and may differ from the execution-time rate.");
    if (s.slippage) warning.push(s.instrument==="forex"?"Entry and stop slippage are modeled in pips.":"Entry and stop slippage are modeled in price units. Take-profit is treated as a limit fill without slippage.");
    if (warning.length) { show("result-warning", true); $("result-warning").innerHTML = "<strong>Model notes</strong><ul>" + warning.map(function (w) { return "<li>" + w + "</li>"; }).join("") + "</ul>"; }
    buildSensitivity(s, r);
    lastResult = { state: s, result: r };
  }
  function buildSensitivity(s, current) {
    var body=$("sensitivity-body"), rows=window.NexusPositionSize.sensitivity(s.engineInput), html="";
    rows.forEach(function(row){
      var rr=row.result, label=fmt(row.distance,8)+" ("+fmt(row.factor*100,0)+"%)";
      html+='<tr'+(row.factor===1?' class="is-current"':'')+'><td>'+label+'</td><td>'+
        (rr?fmt(rr.quantity,s.instrument==="forex"?4:8)+" "+(s.instrument==="forex"?"lots":s.instrument==="stocks"?"shares":"units"):"Below minimum / invalid")+
        '</td><td>'+(rr?money(rr.actualRisk,s.accountCurrency):"—")+'</td></tr>';
    });
    body.innerHTML=html;
  }
  function calculateFromForm() {
    var s = readState(), errors = validate(s);
    if (errors.length) { fail(errors.join(" ")); return; }
    try {
      var r = calculate(s);
      if (r.tooSmall) {
        show("result-error", true); show("results", false); show("result-placeholder", false);
        setText("result-error", "The risk-based position size (" + fmt(r.rawQty, 8) + ") is below the minimum tradable quantity (" + fmt(s.minQty, 8) + "). Increase the risk budget, reduce the minimum quantity if your venue allows it, or skip this trade. Do not round up because that would exceed your risk budget.");
        lastResult = null; return;
      }
      render(s, r);
    } catch (e) { fail(e.message || "Unable to calculate this position."); }
  }
  function updateConditional() {
    var instrument = val("instrument"), forex = instrument === "forex", futures = instrument === "futures";
    show("forex-section", forex); show("futures-section", futures);
    show("risk-percent-wrap", document.querySelector('input[name="riskMode"]:checked').value === "percent");
    show("risk-fixed-wrap", document.querySelector('input[name="riskMode"]:checked').value === "fixed");
    show("account-other-wrap", val("accountCurrency") === "OTHER");
    show("custom-contract-wrap", val("lotType") === "custom");
    show("fee-fields", checked("feesEnabled")); show("slippage-wrap", checked("slippageEnabled"));
    var feeType=val("feeType"), feeUnit=feeType==="percent"?" (%)":feeType==="unit"?" (per unit)":" (per order)";
    setText("entry-fee-label","Entry fee"+feeUnit); setText("exit-fee-label","Exit fee"+feeUnit);
    var forex=instrument==="forex";
    setText("entry-slip-hint",forex?"Pips; adverse entry execution.":"Price units; adverse entry execution.");
    setText("exit-slip-hint",forex?"Pips; adverse stop execution.":"Price units; adverse stop execution.");
    
    var same = accountCurrency() === val("quoteCurrency").toUpperCase();
    var baseMode = instrument==="forex" && accountCurrency()===val("baseCurrency").toUpperCase() && !!val("baseCurrency");
    $("conversionRate").disabled = same || baseMode;
    if (same) $("conversionRate").value = "1";
    setText("conversion-hint", same ? "Quote currency matches account currency; conversion is 1." :
      baseMode ? "Account currency is the Forex base currency; quote P&L is converted using the relevant execution price." :
      "Enter account-currency units per 1 quote-currency unit. This rate is used for both sides.");
    setText("qty-hint", forex ? "Quantity is expressed in lots and rounded down to the selected lot step." : instrument === "stocks" ? "Shares are rounded down to the selected share increment. Fractional shares depend on your broker." : "Quantity is rounded down to the selected contract / unit step.");
  }
  function copy(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { setText("copy-status", "Copied to clipboard."); }).catch(function () { fallbackCopy(text); });
    else fallbackCopy(text);
  }
  function fallbackCopy(text) {
    var area = document.createElement("textarea"); area.value = text; area.style.position = "fixed"; area.style.opacity = "0"; document.body.appendChild(area); area.select();
    try { document.execCommand("copy"); setText("copy-status", "Copied to clipboard."); } catch (_) { setText("copy-status", "Clipboard unavailable in this browser context."); } document.body.removeChild(area);
  }
  function summaryText() {
    if (!lastResult) return "";
    var s = lastResult.state, r = lastResult.result, c = s.accountCurrency;
    return ["Nexus Studio — Position Size Calculation", "Symbol: " + (s.symbol || "Not specified"), "Instrument: " + s.instrument, "Direction: " + s.direction,
      "Position size: " + fmt(r.quantity, 8) + " " + r.qtyLabel, "Risk budget: " + money(s.budget, c), "Estimated stop loss: " + money(r.model.totalLoss, c),
      "Position notional: " + money(r.model.notional, c), "Estimated fees: " + money(r.model.fees, c), "Stop distance: " + fmt(r.distance, 8) + " (" + fmt(r.distancePct, 3) + "%)",
      s.instrument === "futures" ? "Estimated initial margin: " + money(r.model.margin, c) : "", s.target !== null ? "Estimated target profit: " + money(r.profit, c) + " | R:R " + fmt(r.rr, 2) : "",
      "Assumptions: linear instrument model; manual currency conversion; fees and slippage are estimates. Not an execution or liquidation guarantee."].filter(Boolean).join("\n");
  }
  form.addEventListener("submit", function (e) { e.preventDefault(); calculateFromForm(); });
  $("reset-btn").addEventListener("click", function () { form.reset(); updateConditional(); show("results", false); show("result-error", false); show("result-warning", false); show("result-placeholder", true); lastResult = null; });
  $("copy-quantity").addEventListener("click", function () { if (lastResult) copy(fmt(lastResult.result.quantity, 8)); });
  $("copy-summary").addEventListener("click", function () { copy(summaryText()); });
  form.addEventListener("change", updateConditional);
  $("accountCurrency").addEventListener("change", updateConditional);
  $("quoteCurrency").addEventListener("input", updateConditional);
  $("accountCurrencyOther").addEventListener("input", updateConditional);
  $("lotType").addEventListener("change", function () { if (val("lotType") !== "custom") $("contractSize").value = val("lotType"); updateConditional(); });
  updateConditional();
})();
