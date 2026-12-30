# Nexus Free Trading Tools

A collection of free, local-first trading tools by **Nexus Studio**.

Built with plain HTML, CSS, and JavaScript. No backend, build process, account, or external libraries required.

All calculations run directly in your browser. Your trading inputs stay on your device.

## Tools

| Tool | Status |
|---|---|
| Monte Carlo Risk & Drawdown Simulator | Active |
| Position Size Calculator | Active |
| Trading Expectancy Calculator | Active |
| Drawdown Recovery Calculator | Active |

## Run Locally

Open `index.html` in your browser, or start a local server:

```bash
python3 -m http.server 8000
```

Then visit:

`http://localhost:8000`

## Publish with GitHub Pages

1. Create a repository named `nexus-free-trading-tools`.
2. Upload the contents of this folder to the root of the `main` branch. Make sure `index.html` is at the repository root.
3. Include the empty `.nojekyll` file if your upload method allows it.
4. Open **Settings → Pages**.
5. Select **Deploy from a branch**, choose `main`, and select `/ (root)`.
6. Your website will be available at:

   `https://<username>.github.io/nexus-free-trading-tools/`

7. Update `REPO_URL` in `assets/js/app.js` to your actual repository URL.

## Privacy

- All calculations run locally in your browser.
- No account or backend is required.
- Trading inputs are not sent to any server.
- Theme and UI style preferences are stored using `localStorage`.
- External links are opened only when clicked.
- GitHub Pages may retain ordinary server access logs.

---

## Position Size Calculator

The Position Size Calculator uses a separate calculation engine:

- `tools/position-size/calculator.js` — calculation engine, independent of the DOM.
- `tools/position-size/ui.js` — user interface and rendering.
- `tools/position-size/index.html` — tool page.

### Supported Markets

- Spot and stocks
- Forex
- Linear USDT-margined futures

Inverse futures and options are not supported.

### Risk Budget

Risk can be specified as:

- A percentage of account balance.
- A fixed monetary amount.

The fixed risk amount cannot exceed the account balance.

### Execution and Slippage

Slippage is modeled separately for entry and stop execution and is always adverse.

For a long position:

- Entry fill = `E + s_in`
- Stop fill = `S - s_out`

For a short position, the direction is reversed.

Forex slippage is specified in pips, not as a percentage of the entry price.

Take-profit orders are modeled as limit orders and do not include exit slippage.

### Position Size Calculation

The engine calculates estimated loss per unit using:

`(|Entry fill − Stop fill| × Contract multiplier × Conversion rate) + Entry fees + Exit fees`

Position size is calculated from the available risk budget after flat per-order fees.

The recommended quantity is rounded down to the configured quantity step.

If the resulting quantity is below the minimum allowed quantity, no position size is recommended.

### Fee Models

Three fee models are supported:

- Percentage-based fees on filled entry and exit values.
- Per-unit fees for each side.
- Flat per-order fees.

### Forex Currency Conversion

The conversion rate represents the account-currency value of one quote-currency unit.

- If account and quote currencies match, the conversion rate is `1`.
- If the account currency is the base currency, conversion uses the inverse execution price at each fill.
- Otherwise, the user must provide the conversion rate manually.

Manual conversion rates are held constant during the calculation.

### Take-Profit and Risk-to-Reward

Take-profit is modeled as a limit order without exit slippage.

Risk-to-reward is calculated using estimated net profit relative to estimated stop-loss risk.

### Futures Margin

Estimated initial margin:

`Notional value ÷ Leverage`

This is an estimate only. It does not calculate liquidation prices or exchange-specific maintenance margin.

### Position Size Limitations

The calculator does not model:

- Inverse futures or options.
- Market gaps and unexpected execution differences.
- Funding payments, swaps, or borrow fees.
- Taxes and tiered fee structures.
- Minimum commissions and minimum order values.
- Exchange-specific liquidation rules.
- Variable currency conversion rates during execution.

Calculations use JavaScript double-precision floating-point numbers. Actual losses may exceed estimates.

---

## Monte Carlo Risk & Drawdown Simulator

The Monte Carlo simulator estimates possible account outcomes using randomized trade sequences.

### Model

- **Expectancy:** `E = W × AvgWinR − (1 − W) × AvgLossR`. Net expectancy subtracts `fee ÷ risk`.
- **Fixed fractional (default):** win `equity × (1 + f × WinR − fee)`, loss `equity × (1 − f × LossR − fee)`.
- **Fixed dollar:** the amount at risk is `min(risk, balance)`; the fee is a constant `fee × starting balance`.
- **Floor:** equity cannot be negative. If a loss plus fee is 100% or more of equity, the run ends at `$0`.
- **Max drawdown:** per path, `(running peak − equity) ÷ running peak`, on closed trades.
- **Risk of ruin:** share of paths that ever touch or fall below the chosen percentage of starting balance, within the selected number of trades.
- **Probability of profit:** share of paths ending strictly above starting balance.
- **Percentiles:** linear interpolation between closest ranks (Hyndman–Fan type 7). The losing-streak 95th percentile uses nearest rank.
- **Drawdown limit:** static floor `start − limit`; trailing floor `peak − limit`, where limit is a percentage of starting balance.
- **Randomness:** mulberry32 seeded with a 32-bit integer. A blank seed gets a random one, which is shown after the run. Not cryptographic.

### Monte Carlo Limitations

- Assumes independent trades with constant win rate and win/loss size.
- Does not model streak clustering, variable R, position limits, or changing market conditions.
- Results carry sampling error. With 1,000 runs, a probability can be off by approximately ±3 percentage points at 95% confidence.
- Supports up to 10,000 trades, 10,000 runs, and 50,000,000 trade-steps.
- Values are capped at `1e300`.
- Money is displayed in USD.
- Charts plot at most 401 points per line; statistics use every trade.

---

## Appearance

The shared appearance system provides four color themes:

1. Midnight Graphite
2. Warm Light
3. Slate Blue
4. Crystal Glass

Three independent UI styles are also available:

- Minimal
- Compact
- High Contrast

Theme and UI style preferences are saved in the browser using `localStorage`.

Crystal Glass uses translucent surfaces, visible transparency, rounded corners, and subtle blur effects. The other themes use solid, matte surfaces.

---

## Tests

Run the Position Size calculation engine tests with Node.js:

```bash
node tests/position-size.test.js
```

The tests run without external dependencies.

---

## Updating a Deployed Site

HTML files may load CSS and JavaScript with version query parameters such as `?v=3`.

When updating shared CSS or JavaScript files, increase the version number where necessary to prevent browsers from serving cached copies.

GitHub Pages may take a few minutes to publish changes.

---

## Disclaimer

These tools are provided for educational and informational purposes only.

They do not constitute financial or investment advice. Simulated results and estimated calculations do not guarantee future performance or actual execution outcomes.

Always verify position sizes, fees, margin requirements, and risk independently before placing a trade.

**Built by Nexus Studio.**
