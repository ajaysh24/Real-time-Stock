// Simple mock WebSocket-like server using Server-Sent Events (SSE) for dev/demo.
// Run with: node mock-stock-ws-server.js

const http = require('http');

const PORT = 4000;

const stocks = [
  { symbol: 'AAPL', name: 'Apple', price: 190, dayHigh: 192, dayLow: 188, wk52High: 210, wk52Low: 140 },
  { symbol: 'GOOGL', name: 'Alphabet', price: 140, dayHigh: 142, dayLow: 138, wk52High: 160, wk52Low: 100 },
  { symbol: 'MSFT', name: 'Microsoft', price: 330, dayHigh: 333, dayLow: 325, wk52High: 360, wk52Low: 260 },
  { symbol: 'TSLA', name: 'Tesla', price: 230, dayHigh: 235, dayLow: 220, wk52High: 300, wk52Low: 150 },
];

/** Randomly nudge a value a bit */
function jitter(value, maxDelta) {
  const delta = (Math.random() * 2 - 1) * maxDelta;
  return Math.max(0, value + delta);
}

const clients = new Set();

const server = http.createServer((req, res) => {
  if (req.url === '/events') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });

    clients.add(res);
    console.log('Client connected, total:', clients.size);

    // Send initial snapshot
    res.write(`data: ${JSON.stringify({ type: 'snapshot', stocks })}\n\n`);

    req.on('close', () => {
      clients.delete(res);
      console.log('Client disconnected, total:', clients.size);
    });
  } else if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
    });
    res.end();
  } else {
    res.writeHead(200, { 'Content-Type': 'text/plain', 'Access-Control-Allow-Origin': '*' });
    res.end('Mock stock SSE server running.\n');
  }
});

// Broadcast price updates periodically
setInterval(() => {
  stocks.forEach((s) => {
    const oldPrice = s.price;
    s.price = Number(jitter(s.price, 1.5).toFixed(2));
    if (s.price > s.dayHigh) s.dayHigh = s.price;
    if (s.price < s.dayLow) s.dayLow = s.price;
  });

  const payload = `data: ${JSON.stringify({ type: 'update', stocks })}\n\n`;
  for (const client of clients) {
    client.write(payload);
  }
}, 2000);

server.listen(PORT, () => {
  console.log(`Mock stock SSE server listening on http://localhost:${PORT}`);
});

