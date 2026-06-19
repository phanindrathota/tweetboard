import { spawn } from 'node:child_process';

const port = process.env.PORT || '3456';
const server = spawn(process.execPath, ['server.js'], {
  env: { ...process.env, PORT: port },
  stdio: ['ignore', 'pipe', 'pipe'],
});

let output = '';
server.stdout.on('data', (chunk) => {
  output += chunk.toString();
});
server.stderr.on('data', (chunk) => {
  output += chunk.toString();
});

function stop(code) {
  server.kill('SIGTERM');
  setTimeout(() => process.exit(code), 100);
}

const timeout = setTimeout(() => {
  console.error(`Server did not become healthy in time. Output:\n${output}`);
  stop(1);
}, 8000);

server.on('exit', (code) => {
  if (code !== null && code !== 0) {
    clearTimeout(timeout);
    console.error(`Server exited early with code ${code}. Output:\n${output}`);
    process.exit(1);
  }
});

try {
  let healthy = false;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/health`);
      const body = await response.json();
      healthy = response.ok && body.ok === true;
      if (healthy) break;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
  }

  if (!healthy) {
    throw new Error(`Health check failed. Output:\n${output}`);
  }

  const importResponse = await fetch(`http://127.0.0.1:${port}/api/imports`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fileName: 'smoke-test.csv',
      rows: [
        { Date: '2026-06-17', Symbol: 'AAPL', Side: 'Sell', Qty: '1', Price: '200', 'Realized P/L': '125.50', Fees: '1.50' },
        { Date: '2026-06-18', Symbol: 'MSFT', Side: 'Sell', Qty: '2', Price: '300', 'Realized P/L': '-50', Fees: '0' },
      ],
    }),
  });
  const imported = await importResponse.json();
  if (!importResponse.ok || imported.imported !== 2 || imported.metrics.totals.totalPl !== 74) {
    throw new Error(`Import check failed: ${JSON.stringify(imported)}`);
  }

  await fetch(`http://127.0.0.1:${port}/api/trades`, { method: 'DELETE' });
  clearTimeout(timeout);
  console.log('Smoke test passed: server health, import, metrics, and reset all worked.');
  stop(0);
} catch (error) {
  clearTimeout(timeout);
  console.error(error.message);
  stop(1);
}
