// scanner.js — Pakai PumpPortal WebSocket (pengganti frontend-api.pump.fun)
const WebSocket = require('ws');
const config    = require('./config');
const logger    = require('./logger');

const seenTokens = new Set();

function startScanner(onNewToken) {
  logger.info('[Scanner] Menghubungkan ke PumpPortal WebSocket...');

  function connect() {
    const ws = new WebSocket('wss://pumpportal.fun/api/data');

    ws.on('open', () => {
      logger.info('[Scanner] Terhubung ke PumpPortal — subscribe token baru');
      // Subscribe ke event token baru dibuat
      ws.send(JSON.stringify({ method: 'subscribeNewToken' }));
    });

    ws.on('message', async (raw) => {
      try {
        const data = JSON.parse(raw.toString());

        // Abaikan pesan konfirmasi subscribe
        if (!data.mint) return;

        // Hindari duplikat
        if (seenTokens.has(data.mint)) return;
        seenTokens.add(data.mint);

        // ── Filter dasar ──────────────────────────────────
        const name = (data.name   || '').toLowerCase();
        const symb = (data.symbol || '').toLowerCase();

        const blacklisted = config.BLACKLIST_KEYWORDS.some(
          kw => name.includes(kw) || symb.includes(kw)
        );
        if (blacklisted) {
          logger.debug(`[Scanner] SKIP $${data.symbol} — nama mencurigakan`);
          return;
        }

        // Liquidity dari bonding curve (vSolInBondingCurve dalam lamports)
        const liqSol = (data.vSolInBondingCurve || 0) / 1e9;
        if (liqSol < config.MIN_LIQUIDITY_SOL) {
          logger.debug(`[Scanner] SKIP $${data.symbol} — liq ${liqSol.toFixed(3)} SOL < min ${config.MIN_LIQUIDITY_SOL}`);
          return;
        }

        // Market cap filter
        const mcapSol = (data.marketCapSol || 0);
        if (mcapSol > config.MAX_MARKET_CAP_SOL) {
          logger.debug(`[Scanner] SKIP $${data.symbol} — mcap terlalu besar: ${mcapSol.toFixed(0)} SOL`);
          return;
        }

        logger.info(`[Scanner] ✓ Token baru: $${data.symbol} | Liq: ${liqSol.toFixed(3)} SOL | MCap: ${mcapSol.toFixed(0)} SOL`);

        // Kirim ke trader
        onNewToken({
          mint:         data.mint,
          name:         data.name,
          symbol:       data.symbol,
          liquiditySol: liqSol,
          marketCapSol: mcapSol,
          price:        data.vSolInBondingCurve / (data.vTokensInBondingCurve || 1),
          bondingCurve: data.bondingCurveKey,
          creator:      data.traderPublicKey,
          ageMinutes:   0,
          score:        70,
        });

      } catch (err) {
        logger.debug(`[Scanner] Parse error: ${err.message}`);
      }
    });

    ws.on('error', (err) => {
      logger.error(`[Scanner] WebSocket error: ${err.message}`);
    });

    ws.on('close', () => {
      logger.warn('[Scanner] Koneksi terputus — reconnect 5 detik...');
      setTimeout(connect, 5000);  // auto reconnect
    });
  }

  connect();
}

module.exports = { startScanner };