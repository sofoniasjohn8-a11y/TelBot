/**
 * login-userbot.js
 *
 * One-time login for the personal-account collector.
 * Uses phone number + code (sent to your active Telegram app).
 *
 * Usage:
 *   1. Set TELEGRAM_API_ID and TELEGRAM_API_HASH in backend/.env
 *   2. Run: node scripts/login-userbot.js
 *   3. Enter your phone number
 *   4. Check Unigram on your PC for the login code
 *   5. Enter the code
 *   6. Copy the TELEGRAM_SESSION_STRING line into backend/.env
 */

import readline from 'readline/promises';
import { TelegramClient } from 'teleproto';
import { StringSession } from 'teleproto/sessions';
import { config } from 'dotenv';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
config({ path: resolve(__dirname, '..', '.env') });

const API_ID   = parseInt(process.env.TELEGRAM_API_ID ?? '', 10);
const API_HASH = process.env.TELEGRAM_API_HASH ?? '';

if (!API_ID || !API_HASH) {
  console.error('✖ TELEGRAM_API_ID and TELEGRAM_API_HASH must be set in backend/.env first.');
  process.exit(1);
}

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

console.log('\n────────────────────────────────────────────');
console.log(' Telegram Intelligence Agent — Userbot Login');
console.log('────────────────────────────────────────────\n');
console.log('IMPORTANT: When asked for the code, check UNIGRAM on your PC.');
console.log('The code arrives as a message from "Telegram" in Unigram.\n');

const client = new TelegramClient(new StringSession(''), API_ID, API_HASH, {
  connectionRetries: 5,
});

await client.start({
  phoneNumber: () => rl.question('📱 Phone number (e.g. +2519xxxxxxx): '),

  phoneCode: async () => {
    console.log('\n⚡ CODE SENT — open Unigram on your PC RIGHT NOW');
    console.log('   Look for a message from "Telegram" with a 5-digit code.\n');
    return rl.question('🔢 Enter the 5-digit code: ');
  },

  password: () => rl.question('🔑 2FA password (press Enter if none): '),

  onError: (err) => {
    console.error('Error:', err.message);
    return false;
  },
});

// Save session
const sessionString = client.session.save();
const me = await client.getMe();

console.log('\n────────────────────────────────────────────');
console.log(`✔ Logged in as: ${me.firstName ?? ''} @${me.username ?? 'no-username'}`);
console.log('\nAdd this line to backend/.env :\n');
console.log(`TELEGRAM_SESSION_STRING=${sessionString}`);
console.log('\n────────────────────────────────────────────\n');

rl.close();
await client.disconnect();
process.exit(0);
