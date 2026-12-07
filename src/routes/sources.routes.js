/**
 * sources.routes.js
 *
 * REST API for inspecting and managing monitored sources and collected messages.
 *
 * GET    /api/sources                  — list all monitored sources
 * GET    /api/sources/stats            — collection statistics
 * GET    /api/sources/messages         — recent messages (all sources)
 * GET    /api/sources/:id              — one source by ID
 * DELETE /api/sources/:id              — remove a source + its messages
 * GET    /api/sources/:id/messages     — recent messages for one source
 */

import { Router } from 'express';
import { listSources, getSource, removeSource } from '../services/sourceManager.js';
import { getMessages, getCollectionStats } from '../services/messageCollector.js';

const router = Router();

// GET /api/sources
router.get('/', (_req, res) => {
  const sources = listSources();
  res.json({ count: sources.length, sources });
});

// GET /api/sources/stats  — must come before /:id to avoid shadowing
router.get('/stats', (_req, res) => {
  res.json(getCollectionStats());
});

// GET /api/sources/messages  — must come before /:id
router.get('/messages', (req, res) => {
  const limit = Math.min(parseInt(req.query.limit ?? '100', 10), 500);
  const messages = getMessages({ limit });
  res.json({ count: messages.length, messages });
});

// GET /api/sources/:id
router.get('/:id', (req, res) => {
  const source = getSource(req.params.id);
  if (!source) return res.status(404).json({ error: 'Source not found' });
  res.json(source);
});

// DELETE /api/sources/:id
router.delete('/:id', (req, res) => {
  const removed = removeSource(req.params.id);
  if (!removed) return res.status(404).json({ error: 'Source not found' });
  res.json({ message: 'Source removed successfully', id: req.params.id });
});

// GET /api/sources/:id/messages
router.get('/:id/messages', (req, res) => {
  const limit = Math.min(parseInt(req.query.limit ?? '100', 10), 500);
  const source = getSource(req.params.id);
  if (!source) return res.status(404).json({ error: 'Source not found' });
  const messages = getMessages({ sourceId: req.params.id, limit });
  res.json({ sourceId: req.params.id, sourceName: source.title, count: messages.length, messages });
});

export default router;
