/**
 * env.js
 *
 * Loads and validates all required environment variables at startup.
 * The application exits immediately if a required variable is missing,
 * which prevents subtle runtime failures.
 */

import { config } from 'dotenv';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

// Load .env from the backend root (two levels up from src/config/)
config({ path: resolve(__dirname, '..', '..', '.env') });

const REQUIRED = ['TELEGRAM_BOT_TOKEN', 'GROQ_API_KEY'];

for (const key of REQUIRED) {
  if (!process.env[key] || process.env[key].trim() === '') {
    console.error(
      `[config] ✖ Missing required environment variable: ${key}\n` +
        `         Add it to backend/.env  (see .env.example for reference).`
    );
    process.exit(1);
  }
}

const env = {
  telegramBotToken:  process.env.TELEGRAM_BOT_TOKEN,
  groqApiKey:        process.env.GROQ_API_KEY,
  groqModel:         process.env.GROQ_MODEL ?? 'openai/gpt-oss-20b',
  // Userbot (personal account) — optional, enables collection from any chat
  // your account belongs to. Get api_id/api_hash at https://my.telegram.org
  telegramApiId:         parseInt(process.env.TELEGRAM_API_ID ?? '', 10) || null,
  telegramApiHash:       process.env.TELEGRAM_API_HASH || null,
  telegramSessionString: process.env.TELEGRAM_SESSION_STRING || null,
  port:              parseInt(process.env.PORT ?? '3000', 10),
  nodeEnv:           process.env.NODE_ENV ?? 'development',
  isDev:             (process.env.NODE_ENV ?? 'development') === 'development',
  // Scheduled delivery — cron expressions (default: 08:00, 20:00, Monday 09:00)
  scheduleOvernight: process.env.SCHEDULE_OVERNIGHT ?? '0 8 * * *',
  scheduleDaily:     process.env.SCHEDULE_DAILY     ?? '0 20 * * *',
  scheduleWeekly:    process.env.SCHEDULE_WEEKLY    ?? '0 9 * * 1',
  timezone:          process.env.TIMEZONE           ?? 'UTC',
};

export default env;
