# Nexus Free Trading Tools

Local-first trading tools by Nexus Studio. Plain HTML, CSS and JavaScript: no backend, build step, account or external libraries.

## Tools
| Tool | Status |
|---|---|
| Monte Carlo Risk & Drawdown Simulator | Active |
| Position Size Calculator | Active |
| Trading Expectancy Calculator | Coming Soon |
| Drawdown Recovery Calculator | Coming Soon |

## Run locally
Open `index.html` in a browser, or serve the folder: `python3 -m http.server 8000` then visit `http://localhost:8000`.

## Publish with GitHub Pages
1. Create a repository named `nexus-free-trading-tools`.
2. Upload the *contents* of this folder to the root of the `main` branch (`index.html` must be at the top level). Include the empty `.nojekyll` file if your upload method allows it.
3. In **Settings → Pages**, choose **Deploy from a branch**, then `main` and `/ (root)`.
4. The site appears at `https://<username>.github.io/nexus-free-trading-tools/`.
5. Set `REPO_URL` in `assets/js/app.js` to the real repository URL (it is a placeholder).

## Privacy
Calculations run in your browser and inputs are never sent anywhere. The only stored values are the theme and UI style (localStorage). External links open only when clicked. GitHub Pages, as the host, may keep ordinary server access logs.

## Monte Carlo model
- **Expectancy:** `E = W × AvgWinR − (1 − W) × AvgLossR`. Net expectancy subtracts `fee ÷ risk`.
- **Fixed fractional (default):** win `equity × (1 + f × WinR − fee)`, loss `equity × (1 − f × LossR − fee)`.
- **Fixed dollar:** the amount at risk is `min(risk, balance)`; the fee is a constant `fee × starting balance`.
- **Floor:** equity cannot be negative. If a loss plus fee is 100% or more of equity, the run ends at $0.
- **Max drawdown:** per path, `(running peak − equity) ÷ running peak`, on closed trades.
- **Risk of ruin:** share of paths that ever touch or fall below the chosen % of starting balance, within the chosen number of trades.
- **Probability of profit:** share of paths ending strictly above the starting balance.
- **Percentiles:** linear interpolation between closest ranks (Hyndman–Fan type 7). The losing-streak 95th percentile uses nearest rank.
- **Drawdown limit:** static floor `start − limit`; trailing floor `peak − limit`, where limit is a % of the starting balance. Prop firms differ (end-of-day trailing, daily limits), so check your firm's rules.
- **Randomness:** mulberry32 seeded with a 32-bit integer. A blank seed gets a random one, which is shown after the run. Not cryptographic.

## Limitations
- Independent trades with constant win rate and win/loss size; no streak clustering, variable R, position limits or changing markets.
- Results carry sampling error: with 1,000 runs a probability can be off by about ±3 percentage points (95% confidence).
- Up to 10,000 trades, 10,000 runs and 50,000,000 trade-steps.
- Values are capped at 1e300. Money is shown in USD.
- The chart plots at most 401 points per line; statistics use every trade.

Educational tool, not financial advice. Past or simulated results do not predict future performance.


## Position size model
- **Engine / UI:** `tools/position-size/calculator.js` holds the calculations (no DOM); `ui.js` renders them.
- **Risk budget:** `balance × risk% / 100`, or the fixed amount (not above the balance).
- **Fills:** slippage is always adverse. Long: entry `E + s_in`, stop `S − s_out` (reversed for short). Forex slippage is in pips.
- **Loss per unit:** `(|E − S| + s_in + s_out) × multiplier × rate` + per-unit entry and exit fees. Multiplier is 1 (spot), the contract multiplier (futures) or the units per lot (forex).
- **Size:** `(budget − flat per-order fees) ÷ loss per unit`, rounded **down** to the quantity step. Below the minimum quantity, no size is recommended.
- **Fees:** % of each side's filled value, an account-currency amount per unit/contract/lot per side, or a flat amount per order.
- **Conversion:** rate = account-currency value of 1 quote unit. Same currency: 1. Forex with the account in the base currency: `1 / price` at each fill. Otherwise you must enter it, and it is held constant.
- **Take-profit:** limit order (no exit slippage). Risk-to-reward = net profit ÷ estimated loss.
- **Margin (futures):** `notional ÷ leverage`, an estimate only. Liquidation prices are not calculated.

### Position size limitations
Inverse futures and options are not supported. Gaps, funding, swaps, borrow fees, taxes, spread (unless entered as slippage), tiered fees, minimum commissions, minimum order value and exchange liquidation rules are not modeled. Numbers use double-precision floating point. A real loss can exceed the estimate.

## Appearance

The shared appearance menu provides four color themes (Black Glass, White Glass, Pure White and Pure Black) and three independent UI styles (Minimal, Compact and High Contrast). Preferences are saved in the browser using `localStorage`.

## Updating a deployed site
HTML files load CSS and JavaScript with a `?v=3` tag. When you change those files again, raise the number so browsers do not keep using cached copies. GitHub Pages can take a few minutes to publish a new upload.

## Tests
`node tests/position-size.test.js` checks the position size engine (no dependencies).

Coming Soon pages are independent routes. They do not redirect to the Monte Carlo simulator; use **Back to all tools** to return to the landing page.
