# Trade Metrics Dashboard

A lightweight local web app for extracting trade rows from broker reports and building an appended performance ledger.

## Features

- Upload CSV, TSV, or JSON datasheets from a broker export.
- Append every new upload to the existing `data/trades.json` ledger.
- Normalize common trade report columns such as symbol, side, quantity, price, fees, trade date, and realized P/L.
- Recalculate useful metrics after each import:
  - Daily P/L
  - Weekly P/L
  - Monthly P/L
  - Day win/loss counts
  - Win rate, average P/L, profit factor, best/worst trade, max drawdown, and symbol performance

## Setup

```bash
npm install
npm start
```

Open `http://localhost:3000`. If port 3000 is already being used, run the app on another port:

```bash
PORT=3001 npm start
```

To verify the portal is runnable without opening a browser, use the smoke test:

```bash
npm test
```

You can use `samples/sample-trades.csv` as a known-good upload file after the portal opens.

## Supported report columns

The importer recognizes common variations including:

- Date: `date`, `trade date`, `time`, `timestamp`, `close date`, `exit date`
- Symbol: `symbol`, `ticker`, `instrument`, `underlying`, `product`
- Side: `side`, `action`, `buy/sell`, `transaction type`
- Quantity: `quantity`, `qty`, `shares`, `contracts`, `size`
- Price: `price`, `avg price`, `fill price`, `execution price`
- P/L: `p/l`, `pl`, `pnl`, `profit/loss`, `realized p/l`, `realized pnl`, `net pnl`
- Fees: `fees`, `commission`, `commissions`, `charges`

## Notes

- Uploaded data is stored locally in `data/trades.json`.
- Use the **Clear ledger** button to reset all imported trades.
