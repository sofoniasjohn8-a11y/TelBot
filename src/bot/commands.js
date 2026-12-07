/**
 * commands.js
 *
 * Defines Telegram bot command handlers and registers the command list
 * with Telegram so it appears in the client's command menu.
 *
 * Each handler receives the full TelegramBot instance so that this module
 * remains independently testable and free of side-effects on import.
 */

import { addSource, removeSource, listSources, isMonitored } from '../services/sourceManager.js';
import { analyseWindow, analyseTopics, askQuestion } from '../services/analyser.js';
import { subscribe, unsubscribe } from '../database/subscribersRepo.js';
import { listMyChats, joinChat, isUserbotRunning } from '../services/userbot.js';
import { insertMessage } from '../database/messagesRepo.js';
import { clearAllAnalyses } from '../database/analysesRepo.js';

/** Remembers the last /sources mychats listing per requesting chat */
const chatListings = new Map();

// ─── Command metadata ────────────────────────────────────────────────────────

/**
 * Command list registered with Telegram via setMyCommands.
 * Keep this in sync with the handlers below.
 */
export const COMMAND_LIST = [
  { command: 'start',     description: 'Welcome message and introduction' },
  { command: 'help',      description: 'Show available commands' },
  { command: 'overnight', description: 'Overnight intelligence report' },
  { command: 'today',     description: 'Daily intelligence report' },
  { command: 'weekly',    description: 'Weekly intelligence report' },
  { command: 'sources',   description: 'Manage monitored Telegram sources' },
  { command: 'topics',    description: 'Explore identified topics' },
  { command: 'ask',       description: 'Ask a question about collected messages' },
  { command: 'subscribe',   description: 'Receive scheduled reports automatically' },
  { command: 'unsubscribe', description: 'Stop receiving scheduled reports' },
  { command: 'clearcache',  description: 'Clear analysis cache to force fresh reports' },
];

// ─── Response text ────────────────────────────────────────────────────────────

const RESPONSES = {
  start: (firstName) =>
    `👋 *Welcome, ${firstName}!*\n\n` +
    `I'm your *Personal Intelligence Assistant*, powered by the Telegram Intelligence Agent.\n\n` +
    `I monitor selected Telegram channels and groups, analyse the discussions, and deliver structured intelligence reports — overnight, daily, and weekly.\n\n` +
    `Use /help to see everything I can do for you.`,

  help:
    `📋 *Available Commands*\n\n` +
    `🔹 /start — Introduction and welcome message\n` +
    `🔹 /help — This command list\n\n` +
    `📊 *Intelligence Reports*\n` +
    `🔹 /overnight — Overnight summary (last night's activity)\n` +
    `🔹 /today — Today's intelligence digest\n` +
    `🔹 /weekly — Weekly trend report\n\n` +
    `⚙️ *Configuration & Exploration*\n` +
    `🔹 /sources — Manage the Telegram sources I monitor\n` +
    `🔹 /topics — Browse topics identified in collected messages\n` +
    `🔹 /ask <question> — Ask a question about collected messages\n\n` +
    `📬 *Scheduled Delivery*\n` +
    `🔹 /subscribe — Receive overnight, daily and weekly reports automatically\n` +
    `🔹 /unsubscribe — Stop automatic reports\n\n` +
    `_Reports are powered by AI analysis of your monitored sources._`,

  sourcesHelp:
    `📡 *Source Management*\n\n` +
    `🔹 /sources list — Show all monitored sources\n\n` +
    `*From this private chat:*\n` +
    `🔹 /sources mychats — List groups & channels your personal account is in\n` +
    `🔹 /sources add <number> — Add one of those chats to monitoring\n` +
    `🔹 /sources join <link> — Join a new group or channel via invite link\n\n` +
    `*From inside a group:*\n` +
    `🔹 /sources add — Add that group (bot must be a member)\n` +
    `🔹 /sources remove — Stop monitoring that group\n` +
    `🔹 /sources status — Monitoring status of that group`,

  unknown:
    `🤖 The intelligence engine is still being built.\n\n` +
    `I can't process free-form messages yet, but that capability is coming in a future milestone.\n\n` +
    `In the meantime, use /help to see the commands that are already available.`,
};

// ─── Handler registration ─────────────────────────────────────────────────────

/**
 * Registers all command handlers and the fallback message handler on the
 * provided bot instance.
 *
 * @param {import('node-telegram-bot-api')} bot
 */
export function registerCommands(bot) {
  // /start
  bot.onText(/^\/start(@\w+)?$/, (msg) => {
    const firstName = msg.from?.first_name ?? 'there';
    bot.sendMessage(msg.chat.id, RESPONSES.start(firstName), { parse_mode: 'Markdown' });
  });

  // /help
  bot.onText(/^\/help(@\w+)?$/, (msg) => {
    bot.sendMessage(msg.chat.id, RESPONSES.help, { parse_mode: 'Markdown' });
  });

  // /overnight
  bot.onText(/^\/overnight(@\w+)?$/, async (msg) => {
    const chatId = msg.chat.id;
    const thinking = await bot.sendMessage(chatId, '🌙 Analysing overnight messages…');
    try {
      const { result, cached, messageCount } = await analyseWindow('overnight');
      const footer = cached
        ? '\n\n_⚡ Cached result_'
        : `\n\n_Analysed ${messageCount} message${messageCount !== 1 ? 's' : ''}_`;
      await bot.editMessageText(
        `🌙 *Overnight Intelligence Report*\n\n${result}${footer}`,
        { chat_id: chatId, message_id: thinking.message_id, parse_mode: 'Markdown' }
      );
    } catch (err) {
      console.error('[commands] /overnight error:', err.message, err.status ?? '');
      bot.editMessageText('⚠️ Analysis failed. Please try again later.', {
        chat_id: chatId, message_id: thinking.message_id,
      });
    }
  });

  // /today
  bot.onText(/^\/today(@\w+)?$/, async (msg) => {
    const chatId = msg.chat.id;
    const thinking = await bot.sendMessage(chatId, '📅 Analysing today\'s messages…');
    try {
      const { result, cached, messageCount } = await analyseWindow('today');
      const footer = cached
        ? '\n\n_⚡ Cached result_'
        : `\n\n_Analysed ${messageCount} message${messageCount !== 1 ? 's' : ''}_`;
      await bot.editMessageText(
        `📅 *Daily Intelligence Report*\n\n${result}${footer}`,
        { chat_id: chatId, message_id: thinking.message_id, parse_mode: 'Markdown' }
      );
    } catch (err) {
      console.error('[commands] /today error:', err.message, err.status ?? '');
      bot.editMessageText('⚠️ Analysis failed. Please try again later.', {
        chat_id: chatId, message_id: thinking.message_id,
      });
    }
  });

  // /weekly
  bot.onText(/^\/weekly(@\w+)?$/, async (msg) => {
    const chatId = msg.chat.id;
    const thinking = await bot.sendMessage(chatId, '📆 Analysing the past 7 days…');
    try {
      const { result, cached, messageCount } = await analyseWindow('weekly');
      const footer = cached
        ? '\n\n_⚡ Cached result_'
        : `\n\n_Analysed ${messageCount} message${messageCount !== 1 ? 's' : ''}_`;
      await bot.editMessageText(
        `📆 *Weekly Intelligence Report*\n\n${result}${footer}`,
        { chat_id: chatId, message_id: thinking.message_id, parse_mode: 'Markdown' }
      );
    } catch (err) {
      console.error('[commands] /weekly error:', err.message, err.status ?? '');
      bot.editMessageText('⚠️ Analysis failed. Please try again later.', {
        chat_id: chatId, message_id: thinking.message_id,
      });
    }
  });

  // /sources — subcommand router
  // Accepts: /sources | /sources list | /sources add | /sources remove | /sources status
  bot.onText(/^\/sources(@\w+)?(.*)$/i, async (msg, match) => {
    const chatId   = msg.chat.id;
    const chatType = msg.chat.type;                     // 'private'|'group'|'supergroup'|'channel'
    const rawArgs  = (match[2] ?? '').trim();
    const parts    = rawArgs.split(/\s+/).filter(Boolean);
    const sub      = (parts[0] ?? '').toLowerCase();
    const arg      = parts.slice(1).join(' ');

    // /sources or /sources help — show subcommand list
    if (!sub || sub === 'help') {
      return bot.sendMessage(chatId, RESPONSES.sourcesHelp, { parse_mode: 'Markdown' });
    }

    // /sources list — works from any chat
    if (sub === 'list') {
      const all = listSources();
      if (all.length === 0) {
        return bot.sendMessage(chatId, '📡 No sources are being monitored yet.\n\nUse /sources add from inside a group or channel to start.');
      }
      const lines = all.map((s, i) =>
        `${i + 1}. *${s.title}* (${s.type})\n   ID: \`${s.id}\`  |  Messages: ${s.messageCount}\n   Added: ${new Date(s.addedAt).toLocaleString()}`
      );
      return bot.sendMessage(
        chatId,
        `📡 *Monitored Sources (${all.length})*\n\n${lines.join('\n\n')}`,
        { parse_mode: 'Markdown' }
      );
    }

    // /sources mychats — list groups/channels your personal account belongs to
    if (sub === 'mychats' || sub === 'listmy') {
      if (!isUserbotRunning()) {
        return bot.sendMessage(
          chatId,
          '⚠️ Personal-account collection is not active.\n\n' +
          'Set TELEGRAM_API_ID, TELEGRAM_API_HASH and TELEGRAM_SESSION_STRING in backend/.env, ' +
          'then restart the server. Run `node scripts/login-userbot.js` once to create the session.'
        );
      }

      const thinking = await bot.sendMessage(chatId, '📡 Reading your chats…');
      try {
        const chats = await listMyChats();
        chatListings.set(String(chatId), chats);

        if (chats.length === 0) {
          return bot.editMessageText('📡 Your account has no groups or channels yet.', {
            chat_id: chatId, message_id: thinking.message_id,
          });
        }

        const lines = chats.slice(0, 50).map((c, i) =>
          `${i + 1}. ${c.title} (${c.type})`
        );
        await bot.editMessageText(
          `📡 *Your chats (${chats.length})*\n\n${lines.join('\n')}\n\n` +
          `_Add one with:_ /sources add <number>`,
          { chat_id: chatId, message_id: thinking.message_id, parse_mode: 'Markdown' }
        );
      } catch (err) {
        console.error('[commands] /sources mychats error:', err.message);
        bot.editMessageText('⚠️ Could not read your chats. Try again later.', {
          chat_id: chatId, message_id: thinking.message_id,
        });
      }
      return;
    }

    // /sources join <link> — join a new group/channel via invite link
    if (sub === 'join') {
      if (!arg) {
        return bot.sendMessage(
          chatId,
          '📡 *Join a new source*\n\nSend the link after the command:\n' +
          '`/sources join https://t.me/+AbCdEf123`\n' +
          '`/sources join https://t.me/somechannel`\n\n' +
          'Public links and private invite links both work.',
          { parse_mode: 'Markdown' }
        );
      }
      if (!isUserbotRunning()) {
        return bot.sendMessage(
          chatId,
          '⚠️ Personal-account collection is not active.\n\n' +
          'Set TELEGRAM_API_ID, TELEGRAM_API_HASH and TELEGRAM_SESSION_STRING in backend/.env, ' +
          'then restart the server.'
        );
      }

      const thinking = await bot.sendMessage(chatId, '📡 Joining…');
      try {
        const info = await joinChat(arg);
        console.log(`[sources] ✔ Joined and monitoring: "${info.title}" (${info.id})`);
        await bot.editMessageText(
          `✅ *Joined and monitoring: ${info.title}*\n\nType: ${info.type}\nID: \`${info.id}\``,
          { chat_id: chatId, message_id: thinking.message_id, parse_mode: 'Markdown' }
        );
      } catch (err) {
        console.error('[commands] /sources join error:', err.message);
        bot.editMessageText(`⚠️ Could not join that chat: ${err.message}`, {
          chat_id: chatId, message_id: thinking.message_id,
        });
      }
      return;
    }

    // /sources add <number> — add a chat from the /sources mychats listing
    if (sub === 'add' && /^\d+$/.test(arg)) {
      const listing = chatListings.get(String(chatId));
      if (!listing) {
        return bot.sendMessage(chatId, '⚠️ Run /sources mychats first, then /sources add <number>.');
      }
      const idx = parseInt(arg, 10) - 1;
      const chat = listing[idx];
      if (!chat) {
        return bot.sendMessage(chatId, `⚠️ There is no chat number ${arg} in the last listing. Run /sources mychats again.`);
      }

      const { isNew } = addSource({ id: chat.id, title: chat.title, type: chat.type });
      console.log(`[sources] ✔ Added from mychats: "${chat.title}" (${chat.id})`);
      return bot.sendMessage(
        chatId,
        isNew
          ? `✅ *${chat.title}* added as a monitored source (${chat.type}).`
          : `ℹ️ *${chat.title}* is already being monitored.`,
        { parse_mode: 'Markdown' }
      );
    }

    // The remaining subcommands operate on the current chat
    if (chatType === 'private') {
      return bot.sendMessage(chatId, '⚠️ Run /sources add (no number) from inside a group, or use /sources mychats and /sources join from here.');
    }

    // /sources add (no number) — register the group where the command is sent
    if (sub === 'add') {
      const title = msg.chat.title ?? `Chat ${chatId}`;
      const type  = chatType;

      // Resolve the chat info via getChat for the most accurate title
      let resolvedTitle = title;
      try {
        const chatInfo = await bot.getChat(chatId);
        resolvedTitle = chatInfo.title ?? title;
      } catch (_) { /* use fallback title */ }

      const { isNew } = addSource({ id: chatId, title: resolvedTitle, type });

      if (isNew) {
        console.log(`[sources] ✔ Added source: "${resolvedTitle}" (${chatId})`);
        return bot.sendMessage(
          chatId,
          `✅ *${resolvedTitle}* has been added as a monitored source.\n\nI will now collect messages from this ${type}.`,
          { parse_mode: 'Markdown' }
        );
      } else {
        return bot.sendMessage(
          chatId,
          `ℹ️ *${resolvedTitle}* is already being monitored.`,
          { parse_mode: 'Markdown' }
        );
      }
    }

    // /sources remove
    if (sub === 'remove') {
      const title   = msg.chat.title ?? `Chat ${chatId}`;
      const removed = removeSource(chatId);

      if (removed) {
        console.log(`[sources] Removed source: "${title}" (${chatId})`);
        return bot.sendMessage(
          chatId,
          `🗑️ *${title}* has been removed from monitored sources.\n\nMessages from this chat will no longer be collected.`,
          { parse_mode: 'Markdown' }
        );
      } else {
        return bot.sendMessage(
          chatId,
          `ℹ️ *${title}* was not in the monitored sources list.`,
          { parse_mode: 'Markdown' }
        );
      }
    }

    // /sources status
    if (sub === 'status') {
      const title    = msg.chat.title ?? `Chat ${chatId}`;
      const monitored = isMonitored(chatId);

      if (monitored) {
        const source = listSources().find(s => s.id === String(chatId));
        return bot.sendMessage(
          chatId,
          `✅ *${title}* is currently monitored.\n\nMessages collected: ${source?.messageCount ?? 0}`,
          { parse_mode: 'Markdown' }
        );
      } else {
        return bot.sendMessage(
          chatId,
          `❌ *${title}* is not being monitored.\n\nUse /sources add to start collecting messages here.`,
          { parse_mode: 'Markdown' }
        );
      }
    }

    // Unknown subcommand
    bot.sendMessage(chatId, `⚠️ Unknown subcommand. Use /sources to see available options.`);
  });

  // /topics
  bot.onText(/^\/topics(@\w+)?$/, async (msg) => {
    const chatId   = msg.chat.id;
    const thinking = await bot.sendMessage(chatId, '🗂️ Identifying topics…');
    try {
      const { result, cached, messageCount } = await analyseTopics('today');
      const footer = cached
        ? '\n\n_⚡ Cached result_'
        : `\n\n_Analysed ${messageCount} message${messageCount !== 1 ? 's' : ''}_`;
      await bot.editMessageText(
        `🗂️ *Topic Explorer*\n\n${result}${footer}`,
        { chat_id: chatId, message_id: thinking.message_id, parse_mode: 'Markdown' }
      );
    } catch (err) {
      console.error('[commands] /topics error:', err.message);
      bot.editMessageText('⚠️ Topic analysis failed. Please try again later.', {
        chat_id: chatId, message_id: thinking.message_id,
      });
    }
  });

  // /ask <question>
  bot.onText(/^\/ask(@\w+)?(.*)$/i, async (msg, match) => {
    const chatId   = msg.chat.id;
    const question = (match[2] ?? '').trim();

    if (!question) {
      return bot.sendMessage(
        chatId,
        `💬 *Ask the Intelligence Engine*\n\n` +
        `Send your question after the command, for example:\n` +
        `\`/ask What were people saying about crypto today?\``,
        { parse_mode: 'Markdown' }
      );
    }

    const thinking = await bot.sendMessage(chatId, '💬 Searching collected messages…');
    try {
      const { result, cached, messageCount } = await askQuestion(question);
      const footer = cached
        ? '\n\n_⚡ Cached result_'
        : `\n\n_Searched ${messageCount} message${messageCount !== 1 ? 's' : ''}_`;
      await bot.editMessageText(
        `💬 *Q: ${question}*\n\n${result}${footer}`,
        { chat_id: chatId, message_id: thinking.message_id, parse_mode: 'Markdown' }
      );
    } catch (err) {
      console.error('[commands] /ask error:', err.message);
      bot.editMessageText('⚠️ Could not answer your question. Please try again later.', {
        chat_id: chatId, message_id: thinking.message_id,
      });
    }
  });

  // /clearcache
  bot.onText(/^\/clearcache(@\w+)?$/, (msg) => {
    const removed = clearAllAnalyses();
    console.log(`[cache] Cleared ${removed} cached analyses.`);
    bot.sendMessage(
      msg.chat.id,
      `🗑️ Cache cleared (${removed} entries removed).\n\nThe next report command will generate a fresh analysis.`
    );
  });

  // /subscribe
  bot.onText(/^\/subscribe(@\w+)?$/, (msg) => {
    const chatId = msg.chat.id;
    const { isNew } = subscribe({
      chatId,
      firstName: msg.from?.first_name ?? null,
      username:  msg.from?.username  ?? null,
    });

    if (isNew) {
      console.log(`[subscribe] ✔ ${chatId} (${msg.from?.first_name}) subscribed.`);
      return bot.sendMessage(
        chatId,
        `📬 *You're subscribed!*\n\n` +
        `You will now receive intelligence reports automatically:\n` +
        `🌙 Overnight report — every morning at 8:00\n` +
        `📅 Daily report — every evening at 20:00\n` +
        `📆 Weekly report — every Monday at 9:00\n\n` +
        `Use /unsubscribe at any time to stop.`,
        { parse_mode: 'Markdown' }
      );
    } else {
      return bot.sendMessage(chatId, `ℹ️ You are already subscribed.\n\nUse /unsubscribe to stop receiving reports.`);
    }
  });

  // /unsubscribe
  bot.onText(/^\/unsubscribe(@\w+)?$/, (msg) => {
    const chatId = msg.chat.id;
    const removed = unsubscribe(chatId);

    if (removed) {
      console.log(`[subscribe] ${chatId} unsubscribed.`);
      return bot.sendMessage(
        chatId,
        `🔕 *Unsubscribed.*\n\nYou will no longer receive scheduled reports.\n\nUse /subscribe to start again at any time.`,
        { parse_mode: 'Markdown' }
      );
    } else {
      return bot.sendMessage(chatId, `ℹ️ You were not subscribed.\n\nUse /subscribe to receive scheduled reports.`);
    }
  });

  // Plain text messages and forwarded messages — private chats only
  bot.on('message', async (msg) => {
    // Only handle private chats
    if (msg.chat?.type !== 'private') return;
    // Ignore commands
    if (msg.text && msg.text.startsWith('/')) return;

    // ── Forward collector ────────────────────────────────────────────────
    const isForward = !!(msg.forward_origin || msg.forward_from_chat || msg.forward_from);

    if (isForward) {
      const origin = msg.forward_origin;
      const text   = msg.text ?? msg.caption ?? null;

      // Determine source chat from forward metadata
      let sourceId    = null;
      let sourceTitle = null;
      let sourceType  = 'unknown';

      if (origin?.chat) {
        // Forwarded from a channel or group (best case)
        sourceId    = String(origin.chat.id);
        sourceTitle = origin.chat.title ?? `Chat ${origin.chat.id}`;
        sourceType  = origin.chat.type ?? 'unknown';
      } else if (msg.forward_from_chat) {
        // Legacy field
        sourceId    = String(msg.forward_from_chat.id);
        sourceTitle = msg.forward_from_chat.title ?? `Chat ${msg.forward_from_chat.id}`;
        sourceType  = msg.forward_from_chat.type ?? 'unknown';
      } else if (origin?.type === 'channel') {
        sourceId    = String(origin.chat?.id ?? 'unknown');
        sourceTitle = origin.chat?.title ?? 'Unknown Channel';
        sourceType  = 'channel';
      } else {
        // Forwarded from a user — save under a manual inbox source
        sourceId    = 'manual_inbox';
        sourceTitle = 'Manual Inbox (forwarded messages)';
        sourceType  = 'manual';
      }

      console.log(`[forward] DEBUG origin=${JSON.stringify(origin)} sourceId=${sourceId} sourceTitle=${sourceTitle}`);

      // Register source if new
      const { isNew } = addSource({ id: sourceId, title: sourceTitle, type: sourceType });
      if (isNew) {
        console.log(`[forward] ✔ New source: "${sourceTitle}" (${sourceId})`);
      }

      // Save the message
      if (text) {
        const fromName = origin?.sender_user
          ? [origin.sender_user.first_name, origin.sender_user.last_name].filter(Boolean).join(' ') || null
          : (origin?.sender_name ?? msg.forward_from?.first_name ?? null);

        const record = {
          id:         `${sourceId}:${msg.forward_from_message_id ?? msg.message_id}`,
          sourceId,
          sourceName: sourceTitle,
          fromId:     origin?.sender_user?.id ? String(origin.sender_user.id) : null,
          fromName,
          text,
          date:       origin?.date
            ? new Date(origin.date * 1000).toISOString()
            : new Date(msg.date * 1000).toISOString(),
          receivedAt: new Date().toISOString(),
        };
        insertMessage(record);
        console.log(`[forward] ✔ Saved message from "${sourceTitle}"`);
      }

      return bot.sendMessage(
        msg.chat.id,
        isNew
          ? `✅ *New source added: ${sourceTitle}*\n\nKeep forwarding messages — I will collect them all for analysis.\n\n_Tip: Select multiple messages in Telegram and forward them all at once._`
          : `📥 *Collected from ${sourceTitle}*\n\n_Keep forwarding to add more messages._`,
        { parse_mode: 'Markdown' }
      );
    }

    // ── Plain text (not a forward) ────────────────────────────────────────
    if (!msg.text) return;
    bot.sendMessage(msg.chat.id, RESPONSES.unknown);
  });
}

// ─── Command registration with Telegram ──────────────────────────────────────

/**
 * Calls the Telegram Bot API to register the command list so it appears
 * in the client's "/" menu.
 *
 * @param {import('node-telegram-bot-api')} bot
 */
export async function registerCommandMenu(bot) {
  try {
    await bot.setMyCommands(COMMAND_LIST);
    console.log('[bot] ✔ Command menu registered with Telegram.');
  } catch (err) {
    // Non-fatal: the bot still works; the client menu just won't update.
    console.error('[bot] ✖ Failed to register command menu:', err.message);
  }
}
