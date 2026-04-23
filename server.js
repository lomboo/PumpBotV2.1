// ============================================================
//  server.js — REST API + Serve UI Dashboard
// ============================================================
const express = require('express');
const path    = require('path');
const logger  = require('./logger');

const app  = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'ui')));

// Tambahkan route fallback GET / secara eksplisit: (new)
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'ui', 'dashboard.html'));
});


// Lazy-load trader (circular dep aman karena lazy)
function getTrader() { return require('./trader'); }

// ── API Endpoints ─────────────────────────────────────────────

// Status & statistik
app.get('/api/stats', (req, res) => {
  const trader = getTrader();
  res.json({
    stats:     trader.getStats(),
    positions: trader.getPositions(),
  });
});

// Log terbaru
app.get('/api/logs', (req, res) => {
  const n    = parseInt(req.query.n) || 50;
  const logs = logger.getLogs().slice(-n);
  res.json(logs);
});

// Jual manual satu posisi
app.post('/api/sell', async (req, res) => {
  const { mint, pct = 1.0 } = req.body;
  if (!mint) return res.status(400).json({ error: 'mint diperlukan' });
  const result = await getTrader().sellToken(mint, pct, 'Manual sell');
  res.json({ success: !!result, result });
});

// Saldo wallet
app.get('/api/balance', async (req, res) => {
  const balance = await getTrader().getBalance();
  res.json({ balance });
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({ ok: true, uptime: process.uptime(), ts: new Date() });
});

function start() {
  app.listen(PORT, () => {
    logger.info(`[Server] Dashboard berjalan di http://localhost:${PORT}`);
  });
}

module.exports = { start };
