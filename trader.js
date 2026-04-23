// ============================================================
//  trader.js — Buy/Sell + Take Profit 3 Tahap + Stop Loss
// ============================================================
const {
  Connection, Keypair, PublicKey, VersionedTransaction,
  LAMPORTS_PER_SOL,
} = require('@solana/web3.js');
const bs58  = require('bs58');
const axios = require('axios');
const config = require('./config');
const logger = require('./logger');
const tg = require('./telegram'); //new add telegram

// ── Inisialisasi wallet & koneksi ─────────────────────────────
const connection = new Connection(config.RPC_URL, 'confirmed');
const wallet     = Keypair.fromSecretKey(bs58.decode(config.PRIVATE_KEY));

logger.info(`[Trader] Wallet: ${wallet.publicKey.toBase58()}`);

// ── State posisi terbuka ──────────────────────────────────────
const positions = new Map();
/*
  positions[mint] = {
    mint, symbol, name,
    entryPrice,       // harga beli (SOL per token)
    tokenAmount,      // jumlah token yang dipegang saat ini
    solInvested,      // SOL yang diinvestasikan awal
    tpHit: [false, false, false],  // stage TP yang sudah terpenuhi
    highestPrice,     // untuk trailing stop
    openTime: Date,
    txBuy: string,
  }
*/

// ── Statistik harian ─────────────────────────────────────────
const stats = {
  tradesTotal: 0,
  tradesWin:   0,
  tradesLoss:  0,
  pnlTotal:    0,
  dailyLoss:   0,
  startTime:   Date.now(),
};

// ════════════════════════════════════════════════════════════
//  BELI TOKEN via Jupiter Aggregator
// ════════════════════════════════════════════════════════════
async function buyToken(token) {
  // Cek batas harian
  if (stats.dailyLoss >= config.MAX_DAILY_LOSS_SOL) {
    logger.warn('[Trader] STOP — daily loss limit tercapai');
    return false;
  }

  // Cek jumlah trade terbuka
  if (positions.size >= config.MAX_OPEN_TRADES) {
    logger.warn(`[Trader] SKIP — max posisi terbuka (${config.MAX_OPEN_TRADES})`);
    return false;
  }

  // Jangan beli yang sudah punya posisi
  if (positions.has(token.mint)) {
    logger.debug(`[Trader] SKIP — sudah punya posisi $${token.symbol}`);
    return false;
  }

  const solAmount = config.POSITION_SIZE_SOL;
  const lamports  = Math.floor(solAmount * LAMPORTS_PER_SOL);
  const SOL_MINT  = 'So11111111111111111111111111111111111111112';

  try {
    logger.info(`[Trader] BUY $${token.symbol} | ${solAmount} SOL | Mint: ${token.mint}`);

    // ── 1. Ambil quote dari Jupiter ───────────────────────
    const quoteRes = await axios.get(config.JUPITER_QUOTE, {
      params: {
        inputMint:   SOL_MINT,
        outputMint:  token.mint,
        amount:      lamports,
        slippageBps: config.SLIPPAGE_BPS,
      },
      timeout: 10000,
    });
    const quote = quoteRes.data;
    const outAmount = parseInt(quote.outAmount);

    // ── 2. Ambil transaksi swap ───────────────────────────
    const swapRes = await axios.post(config.JUPITER_SWAP, {
      quoteResponse:       quote,
      userPublicKey:       wallet.publicKey.toBase58(),
      wrapAndUnwrapSol:    true,
      dynamicComputeUnitLimit: true,
      prioritizationFeeLamports: 10000,  // ~0.00001 SOL priority fee
    }, { timeout: 15000 });

    const { swapTransaction } = swapRes.data;

    // ── 3. Sign & kirim transaksi ─────────────────────────
    const txBuffer = Buffer.from(swapTransaction, 'base64');
    const tx       = VersionedTransaction.deserialize(txBuffer);
    tx.sign([wallet]);

    const txid = await connection.sendRawTransaction(tx.serialize(), {
      skipPreflight:       false,
      maxRetries:          3,
      preflightCommitment: 'confirmed',
    });

    // ── 4. Tunggu konfirmasi ──────────────────────────────
    const conf = await connection.confirmTransaction(txid, 'confirmed');
    if (conf.value.err) throw new Error('Transaksi gagal: ' + JSON.stringify(conf.value.err));

    // ── 5. Hitung harga masuk ─────────────────────────────
    const entryPrice = (solAmount * LAMPORTS_PER_SOL) / outAmount;

    // ── 6. Catat posisi ───────────────────────────────────
    positions.set(token.mint, {
      mint:          token.mint,
      symbol:        token.symbol,
      name:          token.name,
      entryPrice,
      tokenAmount:   outAmount,
      solInvested:   solAmount,
      tpHit:         [false, false, false],
      highestPrice:  entryPrice,
      openTime:      new Date(),
      txBuy:         txid,
    });

    stats.tradesTotal++;
    logger.info(`[Trader] ✓ BUY sukses $${token.symbol} | TX: ${txid} | ${outAmount} tokens`);
    // Notifikasi Telegram saat SELL
    await tg.notify(tg.fmtSell(pos.symbol, mint, reason, pnl, pnlPct));
    await notify(`🟢 BUY $${token.symbol}\n${solAmount} SOL | TX: ${txid}`);
    return true;

  } catch (err) {
    logger.error(`[Trader] BUY gagal $${token.symbol}: ${err.message}`);
    return false;
  }
}

// ════════════════════════════════════════════════════════════
//  JUAL TOKEN (sebagian atau semua)
// ════════════════════════════════════════════════════════════
async function sellToken(mint, pct, reason) {
  const pos = positions.get(mint);
  if (!pos) return false;

  const sellAmount = Math.floor(pos.tokenAmount * pct);
  if (sellAmount <= 0) return false;

  const SOL_MINT = 'So11111111111111111111111111111111111111112';

  try {
    // ── 1. Quote ──────────────────────────────────────────
    const quoteRes = await axios.get(config.JUPITER_QUOTE, {
      params: {
        inputMint:   mint,
        outputMint:  SOL_MINT,
        amount:      sellAmount,
        slippageBps: config.SLIPPAGE_BPS,
      },
      timeout: 10000,
    });
    const quote    = quoteRes.data;
    const solOut   = parseInt(quote.outAmount) / LAMPORTS_PER_SOL;

    // ── 2. Swap tx ────────────────────────────────────────
    const swapRes = await axios.post(config.JUPITER_SWAP, {
      quoteResponse:       quote,
      userPublicKey:       wallet.publicKey.toBase58(),
      wrapAndUnwrapSol:    true,
      dynamicComputeUnitLimit: true,
      prioritizationFeeLamports: 10000,
    }, { timeout: 15000 });

    const tx = VersionedTransaction.deserialize(
      Buffer.from(swapRes.data.swapTransaction, 'base64')
    );
    tx.sign([wallet]);

    const txid = await connection.sendRawTransaction(tx.serialize(), {
      skipPreflight: false, maxRetries: 3,
    });
    await connection.confirmTransaction(txid, 'confirmed');

    // ── 3. Update posisi ──────────────────────────────────
    const solInvested = pos.solInvested * pct;
    const pnl         = solOut - solInvested;
    const pnlPct      = (pnl / solInvested) * 100;

    pos.tokenAmount -= sellAmount;
    if (pos.tokenAmount <= 100 || pct >= 1.0) {
      positions.delete(mint);
      if (pnl >= 0) stats.tradesWin++;
      else {
        stats.tradesLoss++;
        stats.dailyLoss += Math.abs(pnl);
      }
    } else {
      pos.solInvested -= solInvested;
    }

    stats.pnlTotal += pnl;

    const emoji = pnl >= 0 ? '🟢' : '🔴';
    logger.info(`[Trader] ${emoji} SELL $${pos.symbol} ${(pct*100).toFixed(0)}% | Reason: ${reason} | PnL: ${pnl.toFixed(4)} SOL (${pnlPct.toFixed(1)}%) | TX: ${txid}`);
    await notify(`${emoji} SELL $${pos.symbol} [${reason}]\nJual: ${(pct * 100).toFixed(0)}% | PnL: ${pnl >= 0 ? '+' : ''}${pnl.toFixed(4)} SOL`);
    // Notifikasi Telegram saat SELL
    await tg.notify(tg.fmtSell(pos.symbol, mint, reason, pnl, pnlPct));

    return { txid, solOut, pnl, pnlPct };

  } catch (err) {
    logger.error(`[Trader] SELL gagal $${pos.symbol}: ${err.message}`);
    return false;
  }
}

// ════════════════════════════════════════════════════════════
//  AMBIL HARGA SAAT INI
// ════════════════════════════════════════════════════════════
async function getCurrentPrice(mint, tokenAmount) {
  const SOL_MINT = 'So11111111111111111111111111111111111111112';
  try {
    const res = await axios.get(config.JUPITER_QUOTE, {
      params: {
        inputMint:   mint,
        outputMint:  SOL_MINT,
        amount:      tokenAmount,
        slippageBps: 50,
      },
      timeout: 8000,
    });
    const solOut = parseInt(res.data.outAmount) / LAMPORTS_PER_SOL;
    return solOut / (tokenAmount / tokenAmount);  // harga per token dalam SOL
  } catch {
    return null;
  }
}

// ════════════════════════════════════════════════════════════
//  MONITOR POSISI — Take Profit 3 Tahap + Stop Loss
// ════════════════════════════════════════════════════════════
async function monitorPositions() {
  if (positions.size === 0) return;

  for (const [mint, pos] of positions.entries()) {
    try {
      // ── Ambil harga sekarang ──────────────────────────
      const quoteRes = await axios.get(config.JUPITER_QUOTE, {
        params: {
          inputMint:   mint,
          outputMint:  'So11111111111111111111111111111111111111112',
          amount:      pos.tokenAmount,
          slippageBps: 50,
        },
        timeout: 8000,
      });
      const currentSolValue = parseInt(quoteRes.data.outAmount) / LAMPORTS_PER_SOL;
      const currentPrice    = currentSolValue / (pos.tokenAmount / 1e6); // normalisasi
      const pnlPct          = (currentSolValue - pos.solInvested) / pos.solInvested;

      // Update harga tertinggi (untuk trailing stop)
      if (currentPrice > pos.highestPrice) pos.highestPrice = currentPrice;

      logger.debug(`[Monitor] $${pos.symbol} | PnL: ${(pnlPct*100).toFixed(1)}% | Nilai: ${currentSolValue.toFixed(4)} SOL`);

      // ════════════════════════════════════════════════
      //  STOP LOSS — -30%
      // ════════════════════════════════════════════════
      let slTriggered = false;

      if (pnlPct <= config.STOP_LOSS_PCT) {
        logger.warn(`[SL] STOP LOSS! $${pos.symbol} | PnL: ${(pnlPct*100).toFixed(1)}%`);
        await sellToken(mint, 1.0, `SL ${(pnlPct*100).toFixed(1)}%`);
        slTriggered = true;
      }

      // Trailing stop
      if (!slTriggered && config.TRAILING_STOP && pos.highestPrice > pos.entryPrice) {
        const trailDrop = (pos.highestPrice - currentPrice) / pos.highestPrice;
        if (trailDrop >= config.TRAILING_PCT) {
          logger.warn(`[SL] TRAILING STOP! $${pos.symbol} | Drop dari peak: ${(trailDrop*100).toFixed(1)}%`);
          await sellToken(mint, 1.0, `Trailing SL`);
          slTriggered = true;
        }
      }

      if (slTriggered) continue;

      // ════════════════════════════════════════════════
      //  TAKE PROFIT 3 TAHAP
      // ════════════════════════════════════════════════
      // TP1: +100% → jual 50%
      if (!pos.tpHit[0] && pnlPct >= config.TP_STAGES[0].trigger) {
        logger.info(`[TP1] $${pos.symbol} HIT +${(pnlPct*100).toFixed(0)}% → jual 50%`);
        const result = await sellToken(mint, config.TP_STAGES[0].sellPct, `TP1 +${(pnlPct*100).toFixed(0)}%`);
        if (result) pos.tpHit[0] = true;
      }

      // TP2: +50% → jual 30% dari sisa
      else if (pos.tpHit[0] && !pos.tpHit[1] && pnlPct >= config.TP_STAGES[1].trigger) {
        logger.info(`[TP2] $${pos.symbol} HIT +${(pnlPct*100).toFixed(0)}% → jual 30%`);
        const result = await sellToken(mint, config.TP_STAGES[1].sellPct, `TP2 +${(pnlPct*100).toFixed(0)}%`);
        if (result) pos.tpHit[1] = true;
      }

      // TP3: +30% → jual semua sisa
      else if (pos.tpHit[1] && !pos.tpHit[2] && pnlPct >= config.TP_STAGES[2].trigger) {
        logger.info(`[TP3] $${pos.symbol} HIT +${(pnlPct*100).toFixed(0)}% → jual semua sisa`);
        const result = await sellToken(mint, 1.0, `TP3 +${(pnlPct*100).toFixed(0)}%`);
        if (result) pos.tpHit[2] = true;
      }

    } catch (err) {
      logger.error(`[Monitor] Error $${pos.symbol}: ${err.message}`);
    }
  }
}

// ════════════════════════════════════════════════════════════
//  MULAI MONITOR LOOP
// ════════════════════════════════════════════════════════════
function startMonitor() {
  logger.info(`[Monitor] Price monitor dimulai — interval: ${config.PRICE_CHECK_INTERVAL/1000}s`);
  return setInterval(monitorPositions, config.PRICE_CHECK_INTERVAL);
}

// ════════════════════════════════════════════════════════════
//  NOTIFIKASI TELEGRAM)
// ════════════════════════════════════════════════════════════

async function notify(message) {
  // Discord (opsional)
  if (config.DISCORD_WEBHOOK) {
    try {
      await axios.post(config.DISCORD_WEBHOOK, { content: '```\n' + message + '\n```' });
    } catch {}
  }
}
// ════════════════════════════════════════════════════════════
//  CEK SALDO
// ════════════════════════════════════════════════════════════
async function getBalance() {
  const bal = await connection.getBalance(wallet.publicKey);
  return bal / LAMPORTS_PER_SOL;
}

module.exports = {
  buyToken,
  sellToken,
  startMonitor,
  getBalance,
  getPositions: () => Object.fromEntries(positions),
  getStats:     () => ({ ...stats }),
};
