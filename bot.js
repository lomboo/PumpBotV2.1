// ============================================================
//  bot.js — Entry Point Bot Trading Solana Pump.fun
// ============================================================
const config    = require('./config');
const logger    = require('./logger');
const { startScanner }  = require('./scanner');
const { buyToken, startMonitor, getBalance, getStats } = require('./trader');
const server = require('./server');  // UI dashboard
const tg = require('./telegram'); //telegram

// ── Banner ────────────────────────────────────────────────────
console.log(`
╔═══════════════════════════════════════════╗
║   SOLANA PUMP.FUN TRADING BOT v1.0        ║
║   TP1: +100% | TP2: +50% | TP3: +30%     ║
║   SL: -30%  | Scan: 60s                  ║
╚═══════════════════════════════════════════╝
`);

// ── Cek konfigurasi ───────────────────────────────────────────
if (!config.PRIVATE_KEY) {
  logger.error('PRIVATE_KEY tidak ditemukan di .env! Bot berhenti.');
  process.exit(1);
}

// ── Main ──────────────────────────────────────────────────────
async function main() {
  // Tampilkan saldo awal
  const balance = await getBalance();
  logger.info(`[Bot] Saldo wallet: ${balance.toFixed(4)} SOL`);

  if (balance < config.POSITION_SIZE_SOL * 2) {
    logger.warn(`[Bot] Peringatan: Saldo rendah! Butuh minimal ${config.POSITION_SIZE_SOL * 2} SOL`);
  }

  // Mulai monitor harga posisi
  startMonitor();

  // Mulai scanner — callback dipanggil tiap ada token baru
  startScanner(async (token) => {
    logger.info(`[Bot] Token baru: $${token.symbol} | Age: ${token.ageMinutes}m | Liq: ${token.liquiditySol.toFixed(2)} SOL`);
    await buyToken(token);
  });

  startScanner(async (token) => {
    // Cek apakah bot sedang di-pause via Telegram
    if (process.env.BOT_PAUSED === 'true') {
      logger.debug('[Bot] Paused — skip token ' + token.symbol);
      return;
    }
    logger.info(`[Bot] Token baru: $${token.symbol}`);
    await buyToken(token);
  });

  // Print statistik setiap 5 menit
  setInterval(() => {
    const s = getStats();
    logger.info(`[Stats] Trades: ${s.tradesTotal} | Win: ${s.tradesWin} | Loss: ${s.tradesLoss} | PnL: ${s.pnlTotal >= 0 ? '+' : ''}${s.pnlTotal.toFixed(4)} SOL`);
  }, 5 * 60 * 1000);

  // Mulai bot Telegram
  tg.start();

  // Kirim pesan saat bot nyala
  setTimeout(() => {
    tg.notify(`🚀 <b>Bot Trading Aktif!</b>\nSaldo: ${balance.toFixed(4)} SOL\nPosition size: ${config.POSITION_SIZE_SOL} SOL`);
  }, 3000);

    // Mulai UI server
    server.start();
  }

// ── Handle exit ───────────────────────────────────────────────
process.on('SIGINT',  () => { logger.info('[Bot] Dihentikan (CTRL+C)'); process.exit(0); });
process.on('SIGTERM', () => { logger.info('[Bot] Dihentikan (SIGTERM)'); process.exit(0); });
process.on('uncaughtException', (err) => {
  logger.error(`[Bot] Uncaught exception: ${err.message}`);
  logger.error(err.stack);
});

main().catch(err => {
  logger.error(`[Bot] Fatal: ${err.message}`);
  process.exit(1);
});
