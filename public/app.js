const uploadForm = document.getElementById('uploadForm');
const datasheet = document.getElementById('datasheet');
const statusEl = document.getElementById('status');
const resetBtn = document.getElementById('resetBtn');
const metricCards = document.getElementById('metricCards');

const tables = {
  daily: document.getElementById('dailyTable'),
  weekly: document.getElementById('weeklyTable'),
  monthly: document.getElementById('monthlyTable'),
  symbols: document.getElementById('symbolTable'),
  trades: document.getElementById('tradesTable'),
};

async function fetchJSON(url, options = {}) {
  const response = await fetch(url, options);
  if (!response.ok) throw new Error(await response.text());
  return response.json();
}

function money(value) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value || 0);
}

function percent(value) {
  return value === null || value === undefined ? '—' : `${(value * 100).toFixed(1)}%`;
}

function parseDelimited(text, delimiter) {
  const rows = [];
  let cell = '';
  let row = [];
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];
    if (char === '"' && quoted && next === '"') {
      cell += '"';
      index += 1;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === delimiter && !quoted) {
      row.push(cell.trim());
      cell = '';
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && next === '\n') index += 1;
      row.push(cell.trim());
      if (row.some(Boolean)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += char;
    }
  }

  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  const [headers = [], ...dataRows] = rows;
  return dataRows.map((values) => Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ''])));
}

async function readRows(file) {
  const text = await file.text();
  if (file.name.toLowerCase().endsWith('.json')) {
    const parsed = JSON.parse(text);
    return Array.isArray(parsed) ? parsed : parsed.trades || parsed.rows || [];
  }
  const delimiter = file.name.toLowerCase().endsWith('.tsv') ? '\t' : ',';
  return parseDelimited(text, delimiter);
}

function renderMetricCards(metrics) {
  const { totals } = metrics;
  const cards = [
    ['Total P/L', money(totals.totalPl)],
    ['Trades', totals.trades],
    ['Average P/L', money(totals.averagePl)],
    ['Win rate', percent(totals.winRate)],
    ['Profit factor', totals.profitFactor === null ? '—' : totals.profitFactor.toFixed(2)],
    ['Max drawdown', money(totals.maxDrawdown)],
    ['Best trade', money(totals.bestTrade)],
    ['Worst trade', money(totals.worstTrade)],
    ['Winning / losing days', `${totals.winningDays} / ${totals.losingDays}`],
  ];

  metricCards.innerHTML = cards.map(([label, value]) => `<article class="metric"><span>${label}</span><strong>${value}</strong></article>`).join('');
}

function renderTable(target, rows, columns, emptyMessage = 'No data yet.') {
  if (!rows.length) {
    target.innerHTML = `<p class="empty">${emptyMessage}</p>`;
    return;
  }
  target.innerHTML = `
    <div class="table-wrap"><table><thead><tr>${columns.map((column) => `<th>${column.label}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((row) => `<tr>${columns.map((column) => `<td>${column.format ? column.format(row[column.key], row) : row[column.key]}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

function render(data) {
  renderMetricCards(data.metrics);
  const periodColumns = [
    { key: 'period', label: 'Period' },
    { key: 'trades', label: 'Trades' },
    { key: 'pl', label: 'P/L', format: money },
  ];
  renderTable(tables.daily, data.metrics.daily, periodColumns);
  renderTable(tables.weekly, data.metrics.weekly, periodColumns);
  renderTable(tables.monthly, data.metrics.monthly, periodColumns);
  renderTable(tables.symbols, data.metrics.bySymbol, [
    { key: 'symbol', label: 'Symbol' },
    { key: 'trades', label: 'Trades' },
    { key: 'pl', label: 'P/L', format: money },
  ]);
  renderTable(tables.trades, data.trades.slice().reverse(), [
    { key: 'tradeDate', label: 'Date' },
    { key: 'symbol', label: 'Symbol' },
    { key: 'side', label: 'Side' },
    { key: 'quantity', label: 'Qty' },
    { key: 'price', label: 'Price', format: money },
    { key: 'fees', label: 'Fees', format: money },
    { key: 'pl', label: 'P/L', format: money },
  ]);
}

async function refresh() {
  render(await fetchJSON('/api/trades'));
}

uploadForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const [file] = datasheet.files;
  if (!file) return;
  try {
    statusEl.textContent = 'Reading datasheet…';
    const rows = await readRows(file);
    const data = await fetchJSON('/api/imports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileName: file.name, rows }),
    });
    statusEl.textContent = `Imported ${data.imported} trades from ${file.name}.`;
    uploadForm.reset();
    render(data);
  } catch (error) {
    statusEl.textContent = `Import failed: ${error.message}`;
  }
});

resetBtn.addEventListener('click', async () => {
  const data = await fetchJSON('/api/trades', { method: 'DELETE' });
  statusEl.textContent = 'Ledger cleared.';
  render(data);
});

refresh().catch((error) => {
  statusEl.textContent = `Could not load saved trades: ${error.message}`;
});
