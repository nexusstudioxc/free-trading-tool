/* Nexus Position Size Engine — pure calculation module (no DOM).
 * CommonJS + browser global: NexusPositionSize.calculate(input), .sensitivity(input)
 */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.NexusPositionSize = api;
}(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  var EPS = 1e-12;
  function finite(x) { return typeof x === "number" && Number.isFinite(x); }
  function num(x) { return x === null || x === "" || typeof x === "undefined" ? NaN : Number(x); }
  function floorStep(q, step) {
    var v = Math.floor(q / step + 1e-10) * step;
    return v < EPS * step ? 0 : Number(v.toPrecision(14));
  }
  function calculate(input) {
    var s = Object.assign({}, input || {}), errors = {}, missing = [], warnings = [];
    function bad(k, msg) { errors[k] = msg; }
    function required(k, positive) {
      var v = num(s[k]);
      if (!finite(v) || Math.abs(v) > 1e250 || (positive ? v <= 0 : v < 0) || (positive && v < 1e-250)) bad(k, k + (positive ? " must be a finite value greater than zero." : " must be zero or greater."));
      s[k] = v;
    }
    ["balance","entry","stop","minQty","qtyStep"].forEach(function (k) { required(k, true); });
    if (!finite(num(s.riskPct)) || num(s.riskPct) < 1e-250 || num(s.riskPct) > 100) {
      if (s.riskMode !== "fixed") bad("riskPct", "Risk percentage must be greater than 0 and no more than 100.");
    }
    if (s.riskMode === "fixed") required("riskAmount", true);
    if (!["spot","stocks","forex","futures"].includes(s.instrument)) bad("instrument","Unsupported instrument.");
    if (!["long","short"].includes(s.direction)) bad("direction","Direction must be long or short.");
    if (!(s.entry > 0) || !(s.stop > 0)) { /* detailed field errors already set */ }
    if (s.direction === "long" && finite(s.entry) && finite(s.stop) && s.stop >= s.entry) bad("stop","Long stop must be below entry.");
    if (s.direction === "short" && finite(s.entry) && finite(s.stop) && s.stop <= s.entry) bad("stop","Short stop must be above entry.");
    if (s.takeProfit !== null && typeof s.takeProfit !== "undefined" && s.takeProfit !== "") {
      s.takeProfit = num(s.takeProfit);
      if (!finite(s.takeProfit) || s.takeProfit <= 0 ||
          (s.direction === "long" ? s.takeProfit <= s.entry : s.takeProfit >= s.entry)) bad("takeProfit","Take-profit must be on the profitable side of entry.");
    } else s.takeProfit = null;
    s.feesOn = !!s.feesOn; s.slippageOn = !!s.slippageOn;
    s.feeType = s.feeType || "percent";
    if (!["percent","unit","order"].includes(s.feeType)) bad("feeType","Unsupported fee type.");
    ["entryFee","exitFee"].forEach(function(k) {
      if (s.feesOn && (!finite(num(s[k])) || num(s[k]) < 0 || (s.feeType === "percent" && num(s[k]) > 100))) bad(k,"Invalid " + k + ".");
      s[k] = s.feesOn ? num(s[k]) : 0;
    });
    ["entrySlippage","exitSlippage"].forEach(function(k) {
      if (s.slippageOn && (!finite(num(s[k])) || num(s[k]) < 0)) bad(k,"Invalid " + k + ".");
      s[k] = s.slippageOn ? num(s[k]) : 0;
    });
    s.multiplier = s.instrument === "futures" ? (typeof s.multiplier === "undefined" ? 1 : num(s.multiplier)) : 1;
    s.leverage = (s.leverage === null || typeof s.leverage === "undefined" || s.leverage === "") ? null : num(s.leverage);
    s.pipSize = num(s.pipSize);
    s.contractSize = s.instrument === "forex" ? num(s.contractSize || (s.lotType === "mini" ? 10000 : s.lotType === "micro" ? 1000 : 100000)) : 1;
    if (s.instrument === "forex" && (!finite(s.pipSize) || s.pipSize <= 0)) bad("pipSize","Pip size must be greater than zero.");
    if (s.instrument === "forex" && (!finite(s.contractSize) || s.contractSize <= 0)) bad("contractSize","Contract size must be greater than zero.");
    if (s.instrument === "futures" && (!finite(s.multiplier) || s.multiplier <= 0)) bad("multiplier","Multiplier must be greater than zero.");
    if (s.instrument === "futures" && s.leverage != null && s.leverage !== "" && (!finite(s.leverage) || s.leverage <= 0.5)) bad("leverage","Leverage must be greater than 0.5.");
    s.accountCurrency = String(s.accountCurrency || "").toUpperCase();
    s.quoteCurrency = String(s.quoteCurrency || "").toUpperCase();
    if (!/^[A-Z0-9]{2,8}$/.test(s.accountCurrency)) bad("accountCurrency","Enter a valid account currency.");
    if (!/^[A-Z0-9]{2,8}$/.test(s.quoteCurrency)) bad("quoteCurrency","Enter a valid quote currency.");
    s.baseCurrency = String(s.baseCurrency || "").toUpperCase();
    s.conversionRate = num(s.conversionRate);
    var forexBaseMode = s.instrument === "forex" && s.accountCurrency === s.baseCurrency && !!s.baseCurrency;
    var same = s.accountCurrency && s.accountCurrency === s.quoteCurrency;
    if (s.accountCurrency !== s.quoteCurrency && !forexBaseMode &&
        (!finite(s.conversionRate) || s.conversionRate <= 0)) bad("conversionRate","A positive account-currency-per-quote-currency conversion rate is required.");
    if (s.riskMode !== "fixed" && s.riskMode !== "percent") bad("riskMode","Invalid risk mode.");
    if (Object.keys(errors).length) return {ok:false,status:"invalid",errors:errors,missing:missing,warnings:warnings};

    var riskBudget = s.riskMode === "fixed" ? num(s.riskAmount) : s.balance * num(s.riskPct) / 100;
    if (!finite(riskBudget) || riskBudget <= 0 || riskBudget > s.balance) {
      errors[s.riskMode === "fixed" ? "riskAmount" : "riskPct"] = "Risk budget must be positive and cannot exceed account balance.";
      return {ok:false,status:"invalid",errors:errors,missing:missing,warnings:warnings};
    }
    var dir = s.direction === "long" ? 1 : -1;
    var entrySlipPrice = s.instrument === "forex" ? s.entrySlippage * s.pipSize : s.entrySlippage;
    var exitSlipPrice = s.instrument === "forex" ? s.exitSlippage * s.pipSize : s.exitSlippage;
    var entryFill = s.entry + dir * entrySlipPrice;
    var stopFill = s.stop - dir * exitSlipPrice;
    if (!(entryFill > 0)) return {ok:false,status:"invalid",errors:{entrySlippage:"Entry slippage produces a non-positive execution price."},missing:[],warnings:warnings};
    if (!(stopFill > 0)) return {ok:false,status:"invalid",errors:{exitSlippage:"Exit slippage produces a non-positive stop execution price."},missing:[],warnings:warnings};
    var baseRate = forexBaseMode ? function(price){ return 1 / price; } :
      (same ? function(){return 1;} : function(){return s.conversionRate;});
    // Forex conversion into base account currency uses the actual fill price:
    // quote P&L is divided by the pair price at each relevant fill.
    function rateAt(price) { return baseRate(price); }
    var unitMultiplier = s.contractSize * s.multiplier;
    function model(qty) {
      var entryNotionalQuote = qty * unitMultiplier * entryFill;
      var exitNotionalQuote = qty * unitMultiplier * stopFill;
      var entryRate = rateAt(entryFill), exitRate = rateAt(stopFill);
      var grossPriceLossQuote = qty * unitMultiplier * Math.max(0, (entryFill - stopFill) * dir);
      var baseGrossLossQuote = qty * unitMultiplier * Math.max(0, (s.entry - s.stop) * dir);
      var priceLoss = baseGrossLossQuote * rateAt(stopFill);
      var entryFee = 0, exitFee = 0;
      if (s.feesOn) {
        if (s.feeType === "percent") {
          entryFee = entryNotionalQuote * s.entryFee / 100 * entryRate;
          exitFee = exitNotionalQuote * s.exitFee / 100 * exitRate;
        } else if (s.feeType === "unit") {
          entryFee = qty * s.entryFee; exitFee = qty * s.exitFee;
        } else {
          entryFee = s.entryFee; exitFee = s.exitFee;
        }
      }
      var entrySlipCost = qty * unitMultiplier * Math.abs(entryFill-s.entry) * entryRate;
      var exitSlipCost = qty * unitMultiplier * Math.abs(stopFill-s.stop) * exitRate;
      var slippageCost = entrySlipCost + exitSlipCost;
      var fees = entryFee + exitFee, actualRisk = priceLoss + slippageCost + fees;
      var notional = qty * unitMultiplier * entryFill * entryRate;
      return {quantity:qty,entryFill:entryFill,stopFill:stopFill,priceLoss:priceLoss,
        entryFee:entryFee,exitFee:exitFee,fees:fees,slippageCost:slippageCost,
        totalCosts:fees+slippageCost,actualRisk:actualRisk,notional:notional,
        margin:s.instrument==="futures" && finite(s.leverage) && s.leverage>0 ? notional/s.leverage : null};
    }
    var one = model(1), flatFees = s.feesOn && s.feeType === "order" ? s.entryFee+s.exitFee : 0;
    var lossPerUnit = one.actualRisk - flatFees;
    if (!(lossPerUnit > 0) || !finite(lossPerUnit)) {
      return {ok:false,status:"invalid",errors:{entry:"Could not calculate a positive loss per unit."},missing:[],warnings:warnings};
    }
    if (flatFees >= riskBudget) return {ok:true,status:"below-min",quantity:0,riskBudget:riskBudget,riskBudgetPct:riskBudget/s.balance*100,minQuantityRisk:flatFees,lossPerUnit:lossPerUnit,rawQuantity:0,rawQty:0,warnings:warnings,conversionMode:forexBaseMode?"base":same?"same":"manual"};
    var rawQty = Math.max(0,(riskBudget-flatFees)/lossPerUnit);
    if (!finite(rawQty) || rawQty <= 0 || rawQty > 1e18) return {ok:false,status:"invalid",errors:{riskAmount:"Risk budget is insufficient or produces an unsupported position size."},missing:[],warnings:warnings};
    var quantity = floorStep(rawQty,num(s.qtyStep));
    var r = model(quantity);
    while (quantity > 0 && r.actualRisk > riskBudget + Math.max(1e-10,riskBudget*1e-12)) {
      quantity = floorStep(Math.max(0,quantity-num(s.qtyStep)),num(s.qtyStep)); r=model(quantity);
    }
    var minQty = num(s.minQty);
    if (quantity + EPS < minQty) {
      var minModel = model(minQty);
      return {ok:true,status:"below-min",quantity:0,riskBudget:riskBudget,riskBudgetPct:riskBudget/s.balance*100,
        minQuantityRisk:minModel.actualRisk,lossPerUnit:lossPerUnit,rawQuantity:rawQty,rawQty:rawQty,
        warnings:warnings,conversionMode:forexBaseMode?"base":same?"same":"manual"};
    }
    var priceLoss = r.priceLoss;
    var profitAtTarget, rewardRisk, priceRewardRisk;
    if (s.takeProfit !== null) {
      var targetFill = s.takeProfit; // limit order: no exit slippage
      var rewardQuote = quantity*unitMultiplier*Math.max(0,(targetFill-entryFill)*dir);
      var rewardRate = rateAt(targetFill);
      var targetGross = rewardQuote*rewardRate;
      var targetEntryFee = 0, targetExitFee = 0;
      if (s.feesOn) {
        if (s.feeType==="percent") {
          targetEntryFee = quantity*unitMultiplier*entryFill*s.entryFee/100*rateAt(entryFill);
          targetExitFee = quantity*unitMultiplier*targetFill*s.exitFee/100*rewardRate;
        } else if (s.feeType==="unit") {
          targetEntryFee=quantity*s.entryFee; targetExitFee=quantity*s.exitFee;
        } else { targetEntryFee=s.entryFee; targetExitFee=s.exitFee; }
      }
      profitAtTarget=targetGross-targetEntryFee-targetExitFee;
      rewardRisk = r.actualRisk>0 ? profitAtTarget/r.actualRisk : null;
      var grossPriceReward=quantity*unitMultiplier*Math.abs(s.takeProfit-s.entry)*rateAt(s.takeProfit);
      priceRewardRisk=priceLoss>0?grossPriceReward/priceLoss:null;
    }
    if (s.instrument==="futures" && s.leverage>0 && s.leverage<=0.5) warnings.push("Leverage is unusually low; verify the venue's margin rules.");
    if (s.instrument==="spot" && s.direction==="short") warnings.push("Spot short selling depends on venue support.");
    if (s.instrument==="futures") warnings.push("Margin excludes funding, maintenance margin, liquidation fees and venue-specific rules.");
    if (r.notional>s.balance) warnings.push("Position notional is larger than your account balance.");
    if (s.instrument==="futures" && s.leverage>200) warnings.push("Very high leverage increases the chance of being liquidated after a small adverse move.");
    var out = {ok:true,status:"ok",errors:{},missing:[],warnings:warnings,riskBudget:riskBudget,riskBudgetPct:riskBudget/s.balance*100,
      quantity:quantity,units:s.instrument==="forex"?quantity*s.contractSize:undefined,
      rawQuantity:rawQty,rawQty:rawQty,lossPerUnit:lossPerUnit,actualRisk:r.actualRisk,
      priceLoss:priceLoss,slippageCost:r.slippageCost,entryFee:r.entryFee,exitFee:r.exitFee,totalCosts:r.totalCosts,
      fees:r.fees,notional:r.notional,margin:s.instrument==="futures" ? r.margin : null,entryFill:entryFill,stopFill:stopFill,
      stopDistance:Math.abs(s.entry-s.stop),stopDistancePct:Math.abs(s.entry-s.stop)/s.entry*100,
      stopPips:s.instrument==="forex"?Math.abs(s.entry-s.stop)/s.pipSize:undefined,
      pipValuePerLot:s.instrument==="forex"?s.pipSize*s.contractSize*rateAt(s.entry):undefined,
      conversionMode:forexBaseMode?"base":same?"same":"manual"};
    if (s.takeProfit !== null) { out.profitAtTarget=profitAtTarget; out.rewardRisk=rewardRisk; out.priceRewardRisk=priceRewardRisk; }
    return out;
  }
  function sensitivity(input) {
    var base = Object.assign({},input||{}), factors=[0.5,0.75,1,1.25,1.5,2], rows=[];
    factors.forEach(function(f){
      var s=Object.assign({},base);
      var d=Math.abs(num(base.entry)-num(base.stop))*f;
      s.stop=base.direction==="short"?num(base.entry)+d:num(base.entry)-d;
      var result=calculate(s);
      rows.push({factor:f,distance:d,result:result.ok&&result.status==="ok"?result:null});
    });
    return rows;
  }
  return {calculate:calculate,sensitivity:sensitivity};
}));
