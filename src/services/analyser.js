/**
 * analyser.js
 *
 * AI analysis service. All OpenAI calls are centralised here.
 *
 * Four analysis types are supported:
 *   overnight — messages from the previous night (22:00 → 08:00)
 *   today     — messages from the current calendar day
 *   weekly    — messages from the past 7 days
 *   topics    — topic / keyword clusters from a given message window
 *   ask       — answer a free-form question about collected messages
 *
 * Results are cached in SQLite (analysesRepo) for 1 hour so the same
 * window is not re-analysed on every bot command.
 */

import OpenAI from 'openai';
import env from '../config/env.js';
import { findAllMessages, findMessagesBySource } from '../database/messagesRepo.js';
import { saveAnalysis, getCachedAnalysis } from '../database/analysesRepo.js';

// Groq is OpenAI-compatible — we use the openai SDK pointed at Groq's base URL
const openai = new OpenAI({
  apiKey:  env.groqApiKey,
  baseURL: 'https://api.groq.com/openai/v1',
});

// ─── Time-window helpers ──────────────────────────────────────────────────────

/**
 * Returns ISO strings for the start/end of the "overnight" window.
 * Overnight = previous 22:00 → today 08:00 (local server time expressed as UTC).
 */
function overnightWindow() {
  const now   = new Date();
  const today = new Date(now);
  today.setHours(8, 0, 0, 0);

  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  yesterday.setHours(22, 0, 0, 0);

  return { from: yesterday.toISOString(), to: today.toISOString() };
}

/** Returns ISO strings covering today 00:00 → now. */
function todayWindow() {
  const from = new Date();
  from.setHours(0, 0, 0, 0);
  return { from: from.toISOString(), to: new Date().toISOString() };
}

/** Returns ISO strings covering the past 7 days. */
function weeklyWindow() {
  const from = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  return { from: from.toISOString(), to: new Date().toISOString() };
}

/**
 * Filters a message array to those within [from, to].
 *
 * @param {object[]} messages
 * @param {string} from — ISO string
 * @param {string} to   — ISO string
 * @returns {object[]}
 */
function filterByWindow(messages, from, to) {
  const f = new Date(from).getTime();
  const t = new Date(to).getTime();
  return messages.filter((m) => {
    // Use receivedAt (when our server got it) so forwarded messages
    // from old dates are included in the current window
    const d = new Date(m.receivedAt ?? m.date).getTime();
    return d >= f && d <= t;
  });
}

/**
 * Formats message array into a plain-text transcript suitable for a prompt.
 * Keeps the prompt concise by truncating very long messages.
 *
 * @param {object[]} messages
 * @returns {string}
 */
function formatTranscript(messages) {
  if (messages.length === 0) return '(no messages)';
  return messages
    .slice(0, 300) // cap at 300 messages per analysis to control token cost
    .map((m) => {
      const time   = new Date(m.date).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
      const sender = m.fromName ?? 'Channel';
      const text   = m.text.length > 300 ? m.text.slice(0, 300) + '…' : m.text;
      return `[${time}] ${sender}: ${text}`;
    })
    .join('\n');
}

// ─── System prompt ────────────────────────────────────────────────────────────

const SYSTEM_PROMPT = `You are an intelligence analyst assistant. \
You receive transcripts of Telegram group and channel messages and produce \
structured, concise intelligence reports. \
Always write your response in Amharic (አማርኛ). \
Use bullet points for lists. \
Never invent information not present in the transcript. \
If the transcript contains no meaningful content, say so clearly in Amharic.`;

// ─── Core OpenAI call ─────────────────────────────────────────────────────────

/**
 * Sends a prompt to OpenAI and returns the response text.
 *
 * @param {string} userPrompt
 * @returns {Promise<string>}
 */
async function callOpenAI(userPrompt) {
  const response = await openai.chat.completions.create({
    model:    env.groqModel,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user',   content: userPrompt },
    ],
    temperature: 0.3,
    max_tokens:  1500,
  });
  return response.choices[0].message.content.trim();
}

// ─── Public analysis functions ────────────────────────────────────────────────

/**
 * Runs (or returns cached) analysis for a named time window.
 *
 * @param {'overnight'|'today'|'weekly'} type
 * @param {string} [sourceId]  — optional: restrict to one source
 * @returns {Promise<{ result: string, cached: boolean, messageCount: number }>}
 */
export async function analyseWindow(type, sourceId = null) {
  // Determine time window
  const window =
    type === 'overnight' ? overnightWindow() :
    type === 'today'     ? todayWindow()     :
                           weeklyWindow();

  // Build a cache key that encodes the window boundary (rounded to the hour)
  const windowKey = sourceId
    ? `${type}:${sourceId}:${window.from.slice(0, 13)}`
    : `${type}:${window.from.slice(0, 13)}`;

  // Return cached result if fresh
  const cached = getCachedAnalysis(type, windowKey);
  if (cached) return { result: cached.result, cached: true, messageCount: null };

  // Fetch and filter messages
  // Use all messages without time filter — this ensures manually forwarded
  // messages (which may have old original dates) are always included
  const all = sourceId ? findMessagesBySource(sourceId, 2000) : findAllMessages(2000);

  if (all.length === 0) {
    return {
      result: `No messages have been collected yet.\n\nForward messages from any Telegram group to me, or add a group source using /sources add.`,
      cached: false,
      messageCount: 0,
    };
  }

  const filtered = all;

  const transcript = formatTranscript(filtered);
  const windowLabel =
    type === 'overnight' ? 'overnight period (last night)'  :
    type === 'today'     ? 'today (since midnight)'          :
                           'past 7 days';

  const prompt =
    `Analyse the following Telegram messages from the ${windowLabel} and produce an intelligence report.\n\n` +
    `Include:\n` +
    `1. Executive summary (2–4 sentences)\n` +
    `2. Key topics discussed\n` +
    `3. Notable events or announcements\n` +
    `4. Sentiment overview (positive / neutral / negative)\n` +
    `5. Anything requiring attention or follow-up\n\n` +
    `TRANSCRIPT (${filtered.length} messages):\n${transcript}`;

  const result = await callOpenAI(prompt);

  saveAnalysis({ type, windowKey, prompt, result, model: env.groqModel });

  return { result, cached: false, messageCount: filtered.length };
}

/**
 * Extracts topics and keyword clusters from a message window.
 *
 * @param {'today'|'weekly'} period
 * @returns {Promise<{ result: string, cached: boolean, messageCount: number }>}
 */
export async function analyseTopics(period = 'today') {
  const window    = period === 'weekly' ? weeklyWindow() : todayWindow();
  const windowKey = `topics:${period}:${window.from.slice(0, 13)}`;

  const cached = getCachedAnalysis('topics', windowKey);
  if (cached) return { result: cached.result, cached: true, messageCount: null };

  const all      = findAllMessages(2000);

  if (all.length === 0) {
    return { result: 'No messages found for topic analysis. Forward some messages first.', cached: false, messageCount: 0 };
  }

  const filtered = all;

  const transcript = formatTranscript(filtered);

  const prompt =
    `Analyse the following Telegram messages and identify the main topics and keyword clusters.\n\n` +
    `For each topic provide:\n` +
    `- Topic name\n` +
    `- Brief description (1–2 sentences)\n` +
    `- Approximate message count related to it\n` +
    `- Key terms / keywords\n\n` +
    `TRANSCRIPT (${filtered.length} messages):\n${transcript}`;

  const result = await callOpenAI(prompt);
  saveAnalysis({ type: 'topics', windowKey, prompt, result, model: env.groqModel });

  return { result, cached: false, messageCount: filtered.length };
}

/**
 * Answers a free-form question about collected messages.
 *
 * @param {string} question
 * @param {'today'|'weekly'} [scope='today']
 * @returns {Promise<{ result: string, cached: boolean, messageCount: number }>}
 */
export async function askQuestion(question, scope = 'today') {
  if (!question || question.trim().length < 3) {
    return { result: 'Please provide a question of at least 3 characters.', cached: false, messageCount: 0 };
  }

  const window    = scope === 'weekly' ? weeklyWindow() : todayWindow();

  // Cache key: hash the question text (simple, no crypto needed)
  const qHash     = Buffer.from(question.trim().toLowerCase()).toString('base64').slice(0, 20);
  const windowKey = `ask:${scope}:${window.from.slice(0, 10)}:${qHash}`;

  const cached = getCachedAnalysis('ask', windowKey);
  if (cached) return { result: cached.result, cached: true, messageCount: null };

  const all      = findAllMessages(2000);

  if (all.length === 0) {
    return { result: 'No messages are available to answer your question. Forward some messages first.', cached: false, messageCount: 0 };
  }

  const filtered = all;

  const transcript = formatTranscript(filtered);

  const prompt =
    `You are answering a question about Telegram messages collected ${scope === 'weekly' ? 'over the past 7 days' : 'today'}.\n\n` +
    `QUESTION: ${question.trim()}\n\n` +
    `Answer based only on the messages below. ` +
    `If the messages do not contain enough information to answer, say so clearly.\n\n` +
    `TRANSCRIPT (${filtered.length} messages):\n${transcript}`;

  const result = await callOpenAI(prompt);
  saveAnalysis({ type: 'ask', windowKey, prompt, result, model: env.groqModel });

  return { result, cached: false, messageCount: filtered.length };
}
