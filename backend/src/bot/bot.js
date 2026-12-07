/**
 * bot.js
 *
 * Creates and configures the Telegram bot instance.
 * Polling is started here; the bot token is read exclusively from env.js.
 */

import TelegramBot from 'node-telegram-bot-api';
import env from '../config/env.js';
import { registerCommands, registerCommandMenu } from './commands.js';
import { startCollecting } from '../services/messageCollector.js';

let bot = null;

/**
 * Initialises the bot with polling and registers all handlers.
 * Safe to call once; subsequent calls return the existing instance.
 *
 * @returns {TelegramBot}
 */
export function initBot() {
  if (bot) return bot;

  bot = new TelegramBot(env.telegramBotToken, {
    polling: {
      interval: 1000,      // ms between polling requests
      autoStart: true,
      params: { timeout: 10 },
    },
  });

  // Register command handlers and the fallback message handler
  registerCommands(bot);

  // Start collecting messages from monitored sources
  startCollecting(bot);

  // Register command menu with Telegram (async, non-blocking)
  registerCommandMenu(bot);

  // Surface polling errors without crashing the process
  bot.on('polling_error', (err) => {
    // 401 means an invalid token – log clearly and exit so the developer
    // sees the problem immediately instead of a silent failure loop.
    if (err.code === 'ETELEGRAM' && err.message.includes('401')) {
      console.error(
        '[bot] ✖ Polling error 401 – Unauthorized.\n' +
          '       Your TELEGRAM_BOT_TOKEN is invalid or has been revoked.\n' +
          '       Update the token in backend/.env and restart.'
      );
      process.exit(1);
    }
    console.error('[bot] Polling error:', err.message);
  });

  bot.on('error', (err) => {
    console.error('[bot] Error:', err.message);
  });

  console.log('[bot] ✔ Telegram bot started (polling).');
  return bot;
}

/**
 * Stops polling gracefully.  Called during application shutdown.
 */
export async function stopBot() {
  if (!bot) return;
  try {
    await bot.stopPolling({ cancel: true });
    console.log('[bot] Polling stopped.');
  } catch (err) {
    console.error('[bot] Error while stopping polling:', err.message);
  }
}
