/**
 * analysis.routes.js
 *
 * REST API for triggering AI analysis directly (useful for testing without
 * the Telegram bot).
 *
 * POST /api/analysis/overnight
 * POST /api/analysis/today
 * POST /api/analysis/weekly
 * POST /api/analysis/topics        body: { period: "today"|"weekly" }
 * POST /api/analysis/ask           body: { question: string, scope: "today"|"weekly" }
 * GET  /api/analysis/history/:type body: last N cached analyses
 */

import { Router } from 'express';
import { analyseWindow, analyseTopics, askQuestion } from '../services/analyser.js';
import { getRecentAnalyses } from '../database/analysesRepo.js';

const router = Router();

// ─── Shared error wrapper ─────────────────────────────────────────────────────

function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

// ─── Routes ───────────────────────────────────────────────────────────────────

router.post('/overnight', asyncHandler(async (_req, res) => {
  const { result, cached, messageCount } = await analyseWindow('overnight');
  res.json({ type: 'overnight', cached, messageCount, result });
}));

router.post('/today', asyncHandler(async (_req, res) => {
  const { result, cached, messageCount } = await analyseWindow('today');
  res.json({ type: 'today', cached, messageCount, result });
}));

router.post('/weekly', asyncHandler(async (_req, res) => {
  const { result, cached, messageCount } = await analyseWindow('weekly');
  res.json({ type: 'weekly', cached, messageCount, result });
}));

router.post('/topics', asyncHandler(async (req, res) => {
  const period = req.body?.period === 'weekly' ? 'weekly' : 'today';
  const { result, cached, messageCount } = await analyseTopics(period);
  res.json({ type: 'topics', period, cached, messageCount, result });
}));

router.post('/ask', asyncHandler(async (req, res) => {
  const question = req.body?.question;
  if (!question) return res.status(400).json({ error: 'question is required' });
  const scope = req.body?.scope === 'weekly' ? 'weekly' : 'today';
  const { result, cached, messageCount } = await askQuestion(question, scope);
  res.json({ type: 'ask', cached, messageCount, result });
}));

router.get('/history/:type', asyncHandler(async (req, res) => {
  const valid = ['overnight', 'today', 'weekly', 'topics', 'ask'];
  if (!valid.includes(req.params.type)) {
    return res.status(400).json({ error: `type must be one of: ${valid.join(', ')}` });
  }
  const limit = Math.min(parseInt(req.query.limit ?? '10', 10), 50);
  const analyses = getRecentAnalyses(req.params.type, limit);
  res.json({ type: req.params.type, count: analyses.length, analyses });
}));

export default router;
