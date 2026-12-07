/**
 * scheduler.js
 *
 * Scheduled intelligence report delivery using node-cron.
 *
 * Schedule (all times are server local time):
 *   Overnight report — 08:00 every day   (covers 22:00 yesterday → 08:00 today)
 *   Daily report     — 20:00 every day   (covers 00:00 → 20:00 today)
 *   Weekly report    — 09:00 every Monday
 *   Cache prune      — 03:00 every day   (removes stale analysis cache entries)
 *
 * Times are configurable via .env:
 *   SCHEDULE_OVERNIGHT=0 8 * * *
 *   SCHEDULE_DAILY=0 20 * * *
 *   SCHEDULE_WEEKLY=0 9 * * 1
 */

import cron from 'node-cron';
import env from '../config/env.js';
import { analyseWindow } from './analyser.js';
import { pruneOldAnalyses } from '../database/analysesRepo.js';
import { getSubscribersForReport } from '../database/subscribersRepo.js';

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Sends a report to all subscribers of a given type.
 * Errors for individual subscribers are caught so one bad send
 * does not block the rest.
 *
 * @param {import('node-telegram-bot-api')} bot
 * @param {'overnight'|'daily'|'weekly'} type
 * @param {string} emoji
 * @param {string} title
 */
async function deliverReport(bot, type, emoji, title) {
  console.log(`[scheduler] Running ${type} report delivery…`);

  const subscribers = getSubscribersForReport(type === 'daily' ? 'daily' : type);
  if (subscribers.length === 0) {
    console.log(`[scheduler] No subscribers for ${type} report.`);
    return;
  }

  let result;
  try {
    const analysis = await analyseWindow(
      type === 'daily' ? 'today' : type
    );
    result = analysis.result;
    console.log(`[scheduler] ${type} analysis ready (cached: ${analysis.cached}, messages: ${analysis.messageCount})`);
  } catch (err) {
    console.error(`[scheduler] Failed to generate ${type} report:`, err.message);
    return;
  }

  const header  = `${emoji} *${title}*\n\n`;
  const footer  = `\n\n_Delivered automatically by your Intelligence Assistant_`;
  const message = header + result + footer;

  let sent = 0;
  for (const sub of subscribers) {
    try {
      await bot.sendMessage(sub.chatId, message, { parse_mode: 'Markdown' });
      sent++;
    } catch (err) {
      console.error(`[scheduler] Failed to send to ${sub.chatId}:`, err.message);
    }
  }

  console.log(`[scheduler] ${type} report sent to ${sent}/${subscribers.length} subscribers.`);
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Starts all scheduled jobs. Call once from server.js after the bot is ready.
 *
 * @param {import('node-telegram-bot-api')} bot
 */
export function startScheduler(bot) {
  // ── Overnight report ──────────────────────────────────────────────────────
  cron.schedule(env.scheduleOvernight, () => {
    deliverReport(bot, 'overnight', '🌙', 'Overnight Intelligence Report');
  }, { timezone: env.timezone });

  // ── Daily report ──────────────────────────────────────────────────────────
  cron.schedule(env.scheduleDaily, () => {
    deliverReport(bot, 'daily', '📅', 'Daily Intelligence Report');
  }, { timezone: env.timezone });

  // ── Weekly report ─────────────────────────────────────────────────────────
  cron.schedule(env.scheduleWeekly, () => {
    deliverReport(bot, 'weekly', '📆', 'Weekly Intelligence Report');
  }, { timezone: env.timezone });

  // ── Cache prune ───────────────────────────────────────────────────────────
  cron.schedule('0 3 * * *', () => {
    const removed = pruneOldAnalyses();
    if (removed > 0) console.log(`[scheduler] Pruned ${removed} stale cache entries.`);
  }, { timezone: env.timezone });

  console.log(`[scheduler] ✔ Scheduled jobs started.`);
  console.log(`[scheduler]   Overnight : ${env.scheduleOvernight}`);
  console.log(`[scheduler]   Daily     : ${env.scheduleDaily}`);
  console.log(`[scheduler]   Weekly    : ${env.scheduleWeekly}`);
  console.log(`[scheduler]   Timezone  : ${env.timezone}`);
}
