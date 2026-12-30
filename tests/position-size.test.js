/* Run with: node tests/position-size.test.js   (no dependencies) */
"use strict";
var assert = require("assert");
require("../tools/position-size/calculator.js");
var engine = globalThis.NexusPositionSize;

var BASE = {
  instrument: "spot", direction: "long", riskMode: "percent", balance: 10000, riskPct: 1,
  accountCurrency: "USD", quoteCurrency: "USD", entry: 100, stop: 95, minQty: 1, qtyStep: 1,
  feesOn: false, slippageOn: false, feeType: "percent"
};
function run(extra) { return engine.calculate(Object.assign({}, BASE, extra)); }
function near(actual, expected, label) {
  assert.ok(Math.abs(actual - expected) <= 1e-7 * Math.max(1, Math.abs(expected)), (label || "") + " expected " + expected + ", got " + actual);
}
function invalid(extra, field) {
  var r = run(extra);
  assert.strictEqual(r.ok, false, "expected rejection of " + JSON.stringify(extra));
  assert.ok(r.errors[field] || r.missing.indexOf(field) !== -1, "no problem on " + field + ": " + JSON.stringify(r));
}
var tests = [];
function test(name, fn) { tests.push([name, fn]); }

test("spot long, percentage risk, no costs: 100 / 5 = 20 units", function () {
  var r = run({});
  near(r.riskBudget, 100); near(r.quantity, 20); near(r.actualRisk, 100); near(r.notional, 2000); near(r.stopDistancePct, 5);
});
test("spot short mirrors long", function () {
  var r = run({ direction: "short", stop: 105, takeProfit: 90 });
  near(r.quantity, 20); near(r.profitAtTarget, 200); near(r.rewardRisk, 2);
});
test("fixed risk mode", function () {
  var r = run({ riskMode: "fixed", riskAmount: 250, riskPct: null });
  near(r.quantity, 50); near(r.riskBudget, 250); near(r.riskBudgetPct, 2.5);
});
test("percent fees and slippage: per unit 5.295, 18 units, 95.31", function () {
  var r = run({ feesOn: true, entryFee: 0.1, exitFee: 0.1, slippageOn: true, entrySlippage: 0.05, exitSlippage: 0.05 });
  near(r.lossPerUnit, 5.295); near(r.quantity, 18); near(r.actualRisk, 95.31);
  near(r.priceLoss, 90); near(r.slippageCost, 1.8); near(r.entryFee, 1.8009); near(r.exitFee, 1.7091);
  near(r.totalCosts, 5.31); near(r.notional, 1800.9);
});
test("zero fees and zero slippage equal costs disabled", function () {
  var r = run({ feesOn: true, entryFee: 0, exitFee: 0, slippageOn: true, entrySlippage: 0, exitSlippage: 0 });
  near(r.quantity, 20); near(r.totalCosts, 0);
});
test("flat per-order fees come out of the budget", function () {
  var r = run({ feesOn: true, feeType: "order", entryFee: 2, exitFee: 3 });
  near(r.quantity, 19); near(r.actualRisk, 100);
  var none = run({ feesOn: true, feeType: "order", entryFee: 60, exitFee: 60 });
  assert.strictEqual(none.status, "below-min"); near(none.quantity, 0);
});
test("per-unit fees", function () {
  var r = run({ feesOn: true, feeType: "unit", entryFee: 0.5, exitFee: 0.5 });
  near(r.quantity, 16); near(r.actualRisk, 96);
});
test("take-profit net of costs", function () {
  var r = run({ takeProfit: 110, feesOn: true, entryFee: 0.1, exitFee: 0.1 });
  near(r.quantity, 19); near(r.profitAtTarget, 19 * 10 - 1.9 - 2.09); near(r.priceRewardRisk, 2);
});
test("missing take-profit gives no reward metrics", function () {
  var r = run({ takeProfit: null });
  assert.strictEqual(r.rewardRisk, undefined); assert.strictEqual(r.profitAtTarget, undefined);
});
test("quantity steps always round down", function () {
  near(run({ stop: 93 }).quantity, 14);                              // 14.2857
  near(run({ stop: 93, qtyStep: 0.001, minQty: 0.001 }).quantity, 14.285);
  near(run({ stop: 93, qtyStep: 5 }).quantity, 10);
  near(run({ riskMode: "fixed", riskAmount: 0.3, entry: 2, stop: 1, qtyStep: 0.1, minQty: 0.1 }).quantity, 0.3);
  near(run({ stop: 99.9, qtyStep: 1 }).quantity, 1000);
});
test("minimum quantity restriction", function () {
  var r = run({ minQty: 25 });
  assert.strictEqual(r.status, "below-min"); near(r.quantity, 0); near(r.minQuantityRisk, 125);
  assert.strictEqual(r.actualRisk, undefined);
});
var FX = { instrument: "forex", baseCurrency: "EUR", entry: 1.1, stop: 1.095, pipSize: 0.0001, lotType: "standard", minQty: 0.01, qtyStep: 0.01 };
test("EURUSD, USD account: 0.20 lots, $10 per pip", function () {
  var r = run(FX);
  near(r.quantity, 0.2); near(r.units, 20000); near(r.stopPips, 50); near(r.pipValuePerLot, 10); near(r.actualRisk, 100);
});
test("forex mini, micro and custom lots give the same exposure", function () {
  near(run(Object.assign({}, FX, { lotType: "mini" })).units, 20000);
  near(run(Object.assign({}, FX, { lotType: "micro" })).units, 20000);
  near(run(Object.assign({}, FX, { lotType: "custom", contractSize: 5000 })).units, 20000);
});
test("forex slippage is in pips", function () {
  var r = run(Object.assign({}, FX, { slippageOn: true, entrySlippage: 0, exitSlippage: 5 }));
  near(r.quantity, 0.18); near(r.slippageCost, 9);
});
test("USDJPY, USD account is base: converted at the stop price", function () {
  var r = run(Object.assign({}, FX, { baseCurrency: "USD", quoteCurrency: "JPY", entry: 150, stop: 149, pipSize: 0.01 }));
  assert.strictEqual(r.conversionMode, "base");
  near(r.quantity, 0.14); near(r.actualRisk, 0.14 * 100000 / 149); near(r.notional, 0.14 * 100000 * 150 / 150);
});
test("cross pair needs a rate", function () {
  var cross = Object.assign({}, FX, { baseCurrency: "EUR", quoteCurrency: "GBP", entry: 0.85, stop: 0.845 });
  invalid(cross, "conversionRate");
  var r = run(Object.assign({ conversionRate: 1.25 }, cross));
  near(r.quantity, 0.16); near(r.actualRisk, 100);
});
test("spot in a foreign currency needs a rate; USDT is not USD", function () {
  invalid({ quoteCurrency: "USDT" }, "conversionRate");
  invalid({ quoteCurrency: "EUR", conversionRate: 0 }, "conversionRate");
  near(run({ quoteCurrency: "EUR", conversionRate: 2 }).quantity, 10);
});
var FUT = { instrument: "futures", entry: 5000, stop: 4980, multiplier: 5, riskMode: "fixed", riskAmount: 500 };
test("linear futures: multiplier, notional and margin", function () {
  var r = run(Object.assign({ leverage: 10 }, FUT));
  near(r.quantity, 5); near(r.notional, 125000); near(r.margin, 12500);
  assert.ok(r.warnings.some(function (w) { return /larger than your account/.test(w); }));
  near(run(Object.assign({}, FUT, { multiplier: 50, minQty: 0.1, qtyStep: 0.1 })).quantity, 0.5);
});
test("leverage changes margin only, never size; optional", function () {
  var a = run(Object.assign({ leverage: 2 }, FUT)), b = run(Object.assign({ leverage: 100 }, FUT)), c = run(FUT);
  near(a.quantity, b.quantity); near(a.actualRisk, b.actualRisk); near(a.margin / b.margin, 50);
  assert.strictEqual(c.margin, null);
  assert.ok(run(Object.assign({ leverage: 250 }, FUT)).warnings.some(function (w) { return /liquidated/.test(w); }));
  assert.ok(!a.warnings.some(function (w) { return /liquidated/.test(w); }));
  invalid(Object.assign({ leverage: 0.5 }, FUT), "leverage");
  invalid(Object.assign({}, FUT, { multiplier: null }), "multiplier");
});
test("stop equal to entry or on the wrong side", function () {
  invalid({ stop: 100 }, "stop");
  invalid({ stop: 105 }, "stop");
  invalid({ direction: "short", stop: 95 }, "stop");
  invalid({ takeProfit: 90 }, "takeProfit");
  invalid({ direction: "short", stop: 105, takeProfit: 110 }, "takeProfit");
});
test("zero, negative, NaN, Infinity and out-of-range inputs are rejected", function () {
  ["balance", "riskPct", "entry", "stop", "minQty", "qtyStep"].forEach(function (id) {
    [0, -1, NaN, Infinity, -Infinity, 1e300, 1e-300, "abc"].forEach(function (value) {
      var extra = {}; extra[id] = value; invalid(extra, id);
    });
    var blank = {}; blank[id] = null; invalid(blank, id);
  });
  invalid({ riskPct: 101 }, "riskPct");
  invalid({ riskMode: "fixed", riskAmount: 20000 }, "riskAmount");
  invalid({ feesOn: true, entryFee: -1, exitFee: 0 }, "entryFee");
  invalid({ feesOn: true, entryFee: null, exitFee: 0 }, "entryFee");
  invalid({ slippageOn: true, entrySlippage: 0, exitSlippage: null }, "exitSlippage");
  invalid({ slippageOn: true, entrySlippage: 0, exitSlippage: 95 }, "exitSlippage");
  invalid({ accountCurrency: "" }, "accountCurrency");
  invalid({ instrument: "inverse" }, "instrument");
});
test("very small and very large values stay finite", function () {
  var small = run({ entry: 0.00001, stop: 0.000009, qtyStep: 1, minQty: 1 });
  near(small.quantity, 100000000);
  var large = run({ balance: 1e12, entry: 1e9, stop: 9e8, qtyStep: 1e-8, minQty: 1e-8 });
  near(large.quantity, 100);
  var extreme = run({ balance: 1e15, riskPct: 100, entry: 1, stop: 1 - 1e-9, qtyStep: 1e-12, minQty: 1e-12 });
  assert.strictEqual(extreme.ok, false);
});
test("sensitivity: wider stop, smaller size; impossible stops are flagged", function () {
  var rows = engine.sensitivity(Object.assign({}, BASE));
  assert.deepStrictEqual(rows.map(function (x) { return x.result.quantity; }), [40, 26, 20, 16, 13, 10]);
  var wide = engine.sensitivity(Object.assign({}, BASE, { stop: 40 }));
  assert.strictEqual(wide[5].result, null);
});

test("tiny quantity steps never push the loss over budget", function () {
  var r = run({ balance: 250000, riskPct: 5, direction: "short", entry: 164.9568, stop: 171.2115, qtyStep: 1e-8, minQty: 1e-8 });
  assert.ok(r.actualRisk <= r.riskBudget * (1 + 1e-11), r.actualRisk + " > " + r.riskBudget);
});

var failed = 0;
tests.forEach(function (t) {
  try { t[1](); console.log("PASS  " + t[0]); }
  catch (e) { failed++; console.log("FAIL  " + t[0] + "\n      " + e.message); }
});
console.log("\n" + (tests.length - failed) + "/" + tests.length + " tests passed");
process.exitCode = failed ? 1 : 0;
