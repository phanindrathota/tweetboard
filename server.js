import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import express from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'trades.json');

const app = express();
app.use(express.json({ limit: '25mb' }));
app.use(express.static(path.join(__dirname, 'public')));

async function ensureStore() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    await fs.access(DATA_FILE);
  } catch {
    await fs.writeFile(DATA_FILE, JSON.stringify({ trades: [], imports: [] }, null, 2));
  }
}

async function readStore() {
  await ensureStore();
  const raw = await fs.readFile(DATA_FILE, 'utf8');
  return JSON.parse(raw);
}

async function writeStore(store) {
  await ensureStore();
  await fs.writeFile(DATA_FILE, JSON.stringify(store, null, 2));
}

function parseNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (value === null || value === undefined) return 0;
  const cleaned = String(value).replace(/[$,%(),]/g, (match) => (match === '(' ? '-' : '')).replace(/,/g, '').trim();
  const parsed = Number.parseFloat(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
}

function normalizeDate(value) {
  if (!value) return null;
  if (typeof value === 'number') {
    const excelEpoch = Date.UTC(1899, 11, 30);
    const date = new Date(excelEpoch + value * 86400000);
    return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
}

function pickValue(row, aliases) {
  const normalized = Object.fromEntries(
    Object.entries(row).map(([key, value]) => [key.toLowerCase().replace(/[^a-z0-9]/g, ''), value]),
  );
  for (const alias of aliases) {
    const key = alias.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (Object.prototype.hasOwnProperty.call(normalized, key)) return normalized[key];
  }
  return undefined;
}

function normalizeTrade(row, importId, index) {
  const symbol = pickValue(row, ['symbol', 'ticker', 'instrument', 'underlying', 'product']) || 'Unknown';
  const side = pickValue(row, ['side', 'action', 'buy/sell', 'transaction type']) || '';
  const quantity = parseNumber(pickValue(row, ['quantity', 'qty', 'shares', 'contracts', 'size']));
  const price = parseNumber(pickValue(row, ['price', 'avg price', 'average price', 'fill price', 'execution price']));
  const fees = parseNumber(pickValue(row, ['fees', 'commission', 'commissions', 'charges']));
  const realized = parseNumber(
    pickValue(row, ['p/l', 'pl', 'pnl', 'profit/loss', 'realized p/l', 'realized pnl', 'net pnl', 'net p/l']),
  );
  const openedAt = normalizeDate(pickValue(row, ['open date', 'entry date', 'trade date', 'date', 'time', 'timestamp']));
  const closedAt = normalizeDate(pickValue(row, ['close date', 'exit date', 'expiration date'])) || openedAt;

  if (!closedAt && !openedAt) return null;

  return {
    id: `${importId}-${index}`,
    importId,
    symbol: String(symbol).trim(),
    side: String(side).trim(),
    quantity,
    price,
    fees,
    pl: realized - fees,
    tradeDate: closedAt || openedAt,
    openedAt,
    closedAt,
    source: row,
  };
}

function groupByPeriod(trades, period) {
  const groups = new Map();
  for (const trade of trades) {
    const date = new Date(`${trade.tradeDate}T00:00:00Z`);
    let key = trade.tradeDate;
    if (period === 'week') {
      const day = date.getUTCDay() || 7;
      date.setUTCDate(date.getUTCDate() - day + 1);
      key = date.toISOString().slice(0, 10);
    }
    if (period === 'month') key = trade.tradeDate.slice(0, 7);
    const entry = groups.get(key) || { period: key, pl: 0, trades: 0 };
    entry.pl += trade.pl;
    entry.trades += 1;
    groups.set(key, entry);
  }
  return [...groups.values()].sort((a, b) => a.period.localeCompare(b.period));
}

function calculateMetrics(trades) {
  const sorted = [...trades].sort((a, b) => a.tradeDate.localeCompare(b.tradeDate));
  const wins = sorted.filter((trade) => trade.pl > 0);
  const losses = sorted.filter((trade) => trade.pl < 0);
  const totalPl = sorted.reduce((sum, trade) => sum + trade.pl, 0);
  const grossProfit = wins.reduce((sum, trade) => sum + trade.pl, 0);
  const grossLoss = losses.reduce((sum, trade) => sum + trade.pl, 0);
  const daily = groupByPeriod(sorted, 'day');
  const winningDays = daily.filter((day) => day.pl > 0).length;
  const losingDays = daily.filter((day) => day.pl < 0).length;

  let equity = 0;
  let peak = 0;
  let maxDrawdown = 0;
  for (const trade of sorted) {
    equity += trade.pl;
    peak = Math.max(peak, equity);
    maxDrawdown = Math.min(maxDrawdown, equity - peak);
  }

  return {
    totals: {
      trades: sorted.length,
      totalPl,
      averagePl: sorted.length ? totalPl / sorted.length : 0,
      winRate: sorted.length ? wins.length / sorted.length : 0,
      profitFactor: Math.abs(grossLoss) > 0 ? grossProfit / Math.abs(grossLoss) : null,
      bestTrade: sorted.length ? Math.max(...sorted.map((trade) => trade.pl)) : 0,
      worstTrade: sorted.length ? Math.min(...sorted.map((trade) => trade.pl)) : 0,
      winningDays,
      losingDays,
      maxDrawdown,
    },
    daily,
    weekly: groupByPeriod(sorted, 'week'),
    monthly: groupByPeriod(sorted, 'month'),
    bySymbol: [...sorted.reduce((map, trade) => {
      const entry = map.get(trade.symbol) || { symbol: trade.symbol, pl: 0, trades: 0 };
      entry.pl += trade.pl;
      entry.trades += 1;
      map.set(trade.symbol, entry);
      return map;
    }, new Map()).values()].sort((a, b) => Math.abs(b.pl) - Math.abs(a.pl)),
  };
}

app.get('/api/health', (req, res) => {
  return res.json({ ok: true, app: 'trade-metrics-dashboard' });
});

app.get('/api/trades', async (req, res) => {
  const store = await readStore();
  return res.json({ trades: store.trades, imports: store.imports, metrics: calculateMetrics(store.trades) });
});

app.post('/api/imports', async (req, res) => {
  const { rows, fileName = 'datasheet' } = req.body;
  if (!Array.isArray(rows) || rows.length === 0) {
    return res.status(400).json({ error: 'Upload must contain at least one row.' });
  }
  const store = await readStore();
  const importId = `imp_${Date.now()}`;
  const trades = rows.map((row, index) => normalizeTrade(row, importId, index)).filter(Boolean);
  store.trades.push(...trades);
  store.imports.push({ id: importId, fileName, importedAt: new Date().toISOString(), rows: rows.length, trades: trades.length });
  await writeStore(store);
  return res.status(201).json({ imported: trades.length, trades: store.trades, imports: store.imports, metrics: calculateMetrics(store.trades) });
});

app.delete('/api/trades', async (req, res) => {
  await writeStore({ trades: [], imports: [] });
  return res.json({ ok: true, trades: [], imports: [], metrics: calculateMetrics([]) });
});

const server = app.listen(PORT, () => {
  console.log(`Trade Metrics Dashboard is running at http://localhost:${PORT}`);
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} is already in use. Start with a different port, for example: PORT=3001 npm start`);
    process.exit(1);
  }

  console.error(error);
  process.exit(1);
});
