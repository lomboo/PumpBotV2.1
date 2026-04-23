// ============================================================
//  config.js — Konfigurasi Bot Trading Solana Pump.fun
// ============================================================
require('dotenv').config();

module.exports = {
  // ── Wallet ──────────────────────────────────────────────
  PRIVATE_KEY: process.env.PRIVATE_KEY,           // Base58 private key

  // ── RPC ─────────────────────────────────────────────────
  RPC_URL: process.env.RPC_URL || 'https://api.mainnet-beta.solana.com',
  // Rekomendasi: Helius / QuickNode / Triton untuk kecepatan lebih baik
  // RPC_URL: 'https://mainnet.helius-rpc.com/?api-key=YOUR_KEY'

  // ── Pump.fun API ─────────────────────────────────────────
  PUMPFUN_API:    'https://frontend-api.pump.fun/coins',
  PUMPFUN_WS:     'wss://frontend-api.pump.fun/socket.io/?EIO=4&transport=websocket',
  SCAN_INTERVAL:  60 * 1000,  // 60 detik

  // ── Jupiter (untuk swap) ─────────────────────────────────
  JUPITER_QUOTE:  'https://quote-api.jup.ag/v6/quote',
  JUPITER_SWAP:   'https://quote-api.jup.ag/v6/swap',

  // ── Ukuran Posisi ────────────────────────────────────────
  POSITION_SIZE_SOL: parseFloat(process.env.POSITION_SIZE || '0.1'), // SOL per trade
  MAX_OPEN_TRADES:   parseInt(process.env.MAX_TRADES || '5'),
  MAX_DAILY_LOSS_SOL: parseFloat(process.env.MAX_DAILY_LOSS || '1.0'),

  // ── Take Profit (3 Tahap) ────────────────────────────────
  TP_STAGES: [
    { trigger: 1.00, sellPct: 0.50 },  // TP1: +100% → jual 50%
    { trigger: 0.50, sellPct: 0.30 },  // TP2: +50%  → jual 30% (sisa)
    { trigger: 0.30, sellPct: 1.00 },  // TP3: +30%  → jual 100% (sisa terakhir)
  ],
  // Catatan: TP3 sellPct=1.0 berarti jual semua sisa posisi
  // Urutan eksekusi: TP1 dulu, lalu TP2, lalu TP3

  // ── Stop Loss ────────────────────────────────────────────
  STOP_LOSS_PCT:   -0.30,    // -30% → jual semua
  TRAILING_STOP:   false,    // aktifkan trailing stop
  TRAILING_PCT:    0.15,     // trailing 15% dari harga tertinggi

  // ── Filter Token Baru ────────────────────────────────────
  MIN_LIQUIDITY_SOL:   2,     // minimum liquidity pool (SOL)
  MIN_MARKET_CAP_SOL:  10,    // minimum market cap (SOL)
  MAX_MARKET_CAP_SOL:  500,  // jangan beli yang sudah terlalu besar
  MIN_HOLDERS:         10,    // minimum jumlah holder
  MAX_TOP_HOLDER_PCT:  0.20,  // max 20% dipegang 1 wallet
  BLACKLIST_KEYWORDS: ['test', 'scam', 'rug', 'fake'], // skip token ini

  // ── Timing ──────────────────────────────────────────────
  MAX_TOKEN_AGE_MINUTES: 10,  // hanya beli token < 10 menit
  PRICE_CHECK_INTERVAL:  5000,  // cek harga setiap 5 detik
  SLIPPAGE_BPS:          1000,  // 10% slippage tolerance (pump.fun volatile)

  // ── Log ─────────────────────────────────────────────────
  LOG_LEVEL: process.env.LOG_LEVEL || 'info',  // debug | info | warn | error
  LOG_FILE:  './logs/bot.log',
  DISCORD_WEBHOOK: process.env.DISCORD_WEBHOOK || '',  // opsional notifikasi Discord
};
