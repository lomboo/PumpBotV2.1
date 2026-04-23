// ============================================================
//  logger.js — Logger dengan file output dan console
// ============================================================
const fs   = require('fs');
const path = require('path');

const logDir  = path.dirname('./logs/bot.log');
if (!fs.existsSync('./logs')) fs.mkdirSync('./logs', { recursive: true });

const LEVELS = { debug: 0, info: 1, warn: 2, error: 3 };
const currentLevel = LEVELS[process.env.LOG_LEVEL || 'info'] ?? 1;

const colors = {
  debug: '\x1b[90m',
  info:  '\x1b[36m',
  warn:  '\x1b[33m',
  error: '\x1b[31m',
  reset: '\x1b[0m',
};

// Store log dalam memory untuk API
const logBuffer = [];
const MAX_LOGS  = 500;

function log(level, message) {
  if (LEVELS[level] < currentLevel) return;

  const ts   = new Date().toISOString().replace('T', ' ').slice(0, 19);
  const line = `[${ts}] [${level.toUpperCase().padEnd(5)}] ${message}`;

  // Console dengan warna
  console.log(`${colors[level] || ''}${line}${colors.reset}`);

  // File log
  fs.appendFileSync('./logs/bot.log', line + '\n');

  // Memory buffer untuk API
  logBuffer.push({ ts, level, message });
  if (logBuffer.length > MAX_LOGS) logBuffer.shift();
}

module.exports = {
  debug:  (m) => log('debug', m),
  info:   (m) => log('info',  m),
  warn:   (m) => log('warn',  m),
  error:  (m) => log('error', m),
  getLogs: () => [...logBuffer],
};
