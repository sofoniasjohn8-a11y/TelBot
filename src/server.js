/**
 * server.js
 *
 * Application entry point.
 * Validates environment, starts the Express server, and initialises the bot.
 */

// env.js must be imported first – it loads dotenv and validates required vars.
import env from './config/env.js';
import app from './app.js';
import { initBot, stopBot } from './bot/bot.js';
import { startScheduler } from './services/scheduler.js';
import { startUserbot, stopUserbot } from './services/userbot.js';

// ─── Start Express ────────────────────────────────────────────────────────────

const server = app.listen(env.port, () => {
  console.log(`[server] ✔ Express listening on http://localhost:${env.port}`);
  console.log(`[server]   Environment : ${env.nodeEnv}`);
  console.log(`[server]   Health      : http://localhost:${env.port}/api/health`);
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`[server] ✖ Port ${env.port} is already in use. Change PORT in .env.`);
  } else {
    console.error('[server] ✖ Server error:', err.message);
  }
  process.exit(1);
});

// ─── Start Telegram bot ───────────────────────────────────────────────────────

const bot = initBot();

// ─── Start personal-account collector (if configured) ─────────────────────────

startUserbot().catch((err) => console.error('[userbot] Start failed:', err.message));

// ─── Start scheduled report delivery ─────────────────────────────────────────

startScheduler(bot);

// ─── Graceful shutdown ────────────────────────────────────────────────────────

async function shutdown(signal) {
  console.log(`\n[server] ${signal} received – shutting down gracefully...`);

  await stopBot();
  await stopUserbot();

  server.close((err) => {
    if (err) {
      console.error('[server] Error closing HTTP server:', err.message);
      process.exit(1);
    }
    console.log('[server] HTTP server closed.');
    process.exit(0);
  });

  // Force exit if shutdown takes more than 10 seconds
  setTimeout(() => {
    console.error('[server] Forced exit after timeout.');
    process.exit(1);
  }, 10_000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT',  () => shutdown('SIGINT'));
