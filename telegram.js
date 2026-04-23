// ============================================================
//  telegram.js — Integrasi Telegram Bot untuk Trading Bot
// ============================================================
const { Telegraf, Markup } = require('telegraf');
const logger  = require('./logger');

if (!process.env.TELEGRAM_BOT_TOKEN) {
  logger.warn('[Telegram] TELEGRAM_BOT_TOKEN tidak diset — notifikasi nonaktif');
  module.exports = { start: () => {}, notify: async () => {} };
  return;
}

const bot    = new Telegraf(process.env.TELEGRAM_BOT_TOKEN);
const CHAT_ID = process.env.TELEGRAM_CHAT_ID;

// Lazy-load trader untuk hindari circular dependency
const getTrader = () => require('./trader');

// ════════════════════════════════════════════════════════════
//  KIRIM NOTIFIKASI (dipanggil dari trader.js)
// ════════════════════════════════════════════════════════════
async function notify(message, extra = {}) {
  if (!CHAT_ID) return;
  try {
    await bot.telegram.sendMessage(CHAT_ID, message, {
      parse_mode: 'HTML',
      ...extra,
    });
  } catch (err) {
    logger.error(`[Telegram] Gagal kirim pesan: ${err.message}`);
  }
}

// ════════════════════════════════════════════════════════════
//  FORMAT PESAN
// ════════════════════════════════════════════════════════════
function fmtBuy(token, solAmount) {
  return `🟢 <b>BUY</b> <code>$${token.symbol}</code>
━━━━━━━━━━━━━━━━━
💰 Modal    : <b>${solAmount} SOL</b>
💧 Liq      : <b>${token.liquiditySol?.toFixed(2)} SOL</b>
📊 MCap     : <b>${token.marketCapSol?.toFixed(0)} SOL</b>
🏷 Mint     : <code>${token.mint}</code>
🔗 <a href="https://pump.fun/${token.mint}">Lihat di Pump.fun</a>`;
}

function fmtSell(symbol, mint, reason, pnlSol, pnlPct) {
  const emoji = pnlSol >= 0 ? '✅' : '🔴';
  const sign  = pnlSol >= 0 ? '+' : '';
  return `${emoji} <b>SELL</b> <code>$${symbol}</code>  [${reason}]
━━━━━━━━━━━━━━━━━
📈 PnL      : <b>${sign}${pnlSol.toFixed(4)} SOL</b>
📊 PnL %    : <b>${sign}${pnlPct.toFixed(1)}%</b>
🔗 <a href="https://pump.fun/${mint}">Lihat di Pump.fun</a>`;
}

function fmtStats(stats, positions, balance) {
  const open    = Object.keys(positions).length;
  const pnl     = stats.pnlTotal || 0;
  const wr      = stats.tradesTotal > 0
    ? ((stats.tradesWin / stats.tradesTotal) * 100).toFixed(0) : 0;

  let posLines = '';
  for (const p of Object.values(positions)) {
    posLines += `\n  • <code>$${p.symbol}</code> — masuk ${p.solInvested?.toFixed(2)} SOL`;
  }

  return `📊 <b>STATUS BOT</b>
━━━━━━━━━━━━━━━━━
💼 Saldo    : <b>${balance?.toFixed(4) ?? '?'} SOL</b>
📈 Total PnL: <b>${pnl >= 0 ? '+' : ''}${pnl.toFixed(4)} SOL</b>
🎯 Win Rate : <b>${wr}%</b>  (${stats.tradesWin}W / ${stats.tradesLoss}L)
🔄 Trades   : <b>${stats.tradesTotal}</b> total
📂 Posisi   : <b>${open}</b> terbuka${posLines || '\n  (tidak ada)'}`;
}

// ════════════════════════════════════════════════════════════
//  PERINTAH BOT TELEGRAM
// ════════════════════════════════════════════════════════════

// Middleware: cek hanya chat yang diizinkan
bot.use((ctx, next) => {
  if (CHAT_ID && String(ctx.chat?.id) !== String(CHAT_ID)) {
    return ctx.reply('⛔ Akses ditolak.');
  }
  return next();
});

// /start — sambutan
bot.command('start', (ctx) => {
  ctx.reply(
    `🤖 <b>Solana Pump.fun Bot</b> aktif!\n\nPerintah tersedia:\n` +
    `/status — lihat statistik & posisi\n` +
    `/posisi — daftar posisi terbuka\n` +
    `/jual [mint] — jual posisi manual\n` +
    `/jualsmua — jual semua posisi\n` +
    `/pause — pause beli token baru\n` +
    `/resume — lanjutkan beli\n` +
    `/log — 10 log terakhir`,
    { parse_mode: 'HTML' }
  );
});

// /status — statistik lengkap
bot.command('status', async (ctx) => {
  try {
    const trader  = getTrader();
    const stats   = trader.getStats();
    const pos     = trader.getPositions();
    const balance = await trader.getBalance();
    await ctx.reply(fmtStats(stats, pos, balance), { parse_mode: 'HTML' });
  } catch (e) {
    ctx.reply('❌ Error: ' + e.message);
  }
});

// /posisi — daftar posisi aktif dengan tombol jual
bot.command('posisi', async (ctx) => {
  const positions = getTrader().getPositions();
  const list      = Object.values(positions);

  if (list.length === 0) {
    return ctx.reply('📂 Tidak ada posisi terbuka saat ini.');
  }

  for (const p of list) {
    const tpStatus = p.tpHit?.map((hit, i) =>
      hit ? `TP${i+1}✅` : `TP${i+1}⬜`
    ).join(' ') || '';

    await ctx.reply(
      `📌 <b>$${p.symbol}</b>\n` +
      `Mint: <code>${p.mint}</code>\n` +
      `Modal: ${p.solInvested?.toFixed(3)} SOL\n` +
      `${tpStatus}`,
      {
        parse_mode: 'HTML',
        ...Markup.inlineKeyboard([
          Markup.button.callback(`🔴 Jual Semua $${p.symbol}`, `sell_${p.mint}`),
          Markup.button.callback(`50% Jual`, `sell50_${p.mint}`),
        ])
      }
    );
  }
});

// /jual [mint] — jual 100% posisi
bot.command('jual', async (ctx) => {
  const args = ctx.message.text.split(' ');
  const mint = args[1];
  if (!mint) return ctx.reply('❌ Format: /jual [mint_address]');

  await ctx.reply(`⏳ Menjual posisi <code>${mint.slice(0,8)}...</code>`, { parse_mode: 'HTML' });
  const result = await getTrader().sellToken(mint, 1.0, 'Manual via Telegram');
  if (result) {
    ctx.reply('✅ Berhasil dijual!');
  } else {
    ctx.reply('❌ Gagal menjual. Cek log untuk detail.');
  }
});

// /jualsmua — jual semua posisi sekarang
bot.command('jualsmua', async (ctx) => {
  const positions = getTrader().getPositions();
  const list      = Object.keys(positions);
  if (list.length === 0) return ctx.reply('📂 Tidak ada posisi untuk dijual.');

  await ctx.reply(`⏳ Menjual ${list.length} posisi...`);
  for (const mint of list) {
    await getTrader().sellToken(mint, 1.0, 'Jual semua via Telegram');
  }
  ctx.reply('✅ Semua posisi sudah dijual.');
});

// /pause — hentikan beli token baru
bot.command('pause', (ctx) => {
  process.env.BOT_PAUSED = 'true';
  ctx.reply('⏸ Bot di-<b>pause</b> — tidak akan beli token baru.\nGunakan /resume untuk lanjutkan.', { parse_mode: 'HTML' });
  logger.warn('[Telegram] Bot di-pause via Telegram');
});

// /resume — lanjutkan beli
bot.command('resume', (ctx) => {
  process.env.BOT_PAUSED = '';
  ctx.reply('▶️ Bot di-<b>resume</b> — kembali aktif mencari token.', { parse_mode: 'HTML' });
  logger.info('[Telegram] Bot di-resume via Telegram');
});

// /log — tampilkan log terakhir
bot.command('log', (ctx) => {
  const logs  = logger.getLogs().slice(-10);
  if (!logs.length) return ctx.reply('📋 Log kosong.');
  const text = logs.map(l => {
    const icon = l.level === 'error' ? '❌'
               : l.level === 'warn'  ? '⚠️'
               : l.message.includes('BUY')  ? '🟢'
               : l.message.includes('SELL') ? '🔴'
               : 'ℹ️';
    return `${icon} <code>[${l.ts.slice(11,19)}]</code> ${l.message}`;
  }).join('\n');
  ctx.reply(text, { parse_mode: 'HTML' });
});

// Callback tombol inline (dari /posisi)
bot.on('callback_query', async (ctx) => {
  const data = ctx.callbackQuery?.data || '';
  await ctx.answerCbQuery();

  if (data.startsWith('sell_')) {
    const mint = data.replace('sell_', '');
    await ctx.reply(`⏳ Menjual 100%...`);
    const r = await getTrader().sellToken(mint, 1.0, 'Manual via Telegram');
    ctx.reply(r ? '✅ Terjual!' : '❌ Gagal jual.');
  }

  if (data.startsWith('sell50_')) {
    const mint = data.replace('sell50_', '');
    await ctx.reply(`⏳ Menjual 50%...`);
    const r = await getTrader().sellToken(mint, 0.5, 'Jual 50% via Telegram');
    ctx.reply(r ? '✅ 50% terjual!' : '❌ Gagal jual.');
  }
});

// ════════════════════════════════════════════════════════════
//  START BOT
// ════════════════════════════════════════════════════════════
function start() {
  bot.launch()
    .then(() => logger.info('[Telegram] Bot Telegram aktif'))
    .catch(err => logger.error('[Telegram] Gagal start: ' + err.message));

  process.once('SIGINT',  () => bot.stop('SIGINT'));
  process.once('SIGTERM', () => bot.stop('SIGTERM'));
}

module.exports = { start, notify, fmtBuy, fmtSell };