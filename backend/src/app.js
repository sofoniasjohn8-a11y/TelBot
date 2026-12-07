/**
 * app.js
 *
 * Configures and exports the Express application.
 * Server binding and bot initialisation live in server.js so that this
 * module can be imported cleanly in tests without side-effects.
 */

import express from 'express';
import cors from 'cors';
import healthRouter   from './routes/health.routes.js';
import sourcesRouter  from './routes/sources.routes.js';
import analysisRouter from './routes/analysis.routes.js';

const app = express();

// ─── Middleware ───────────────────────────────────────────────────────────────

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: false }));

// ─── Routes ───────────────────────────────────────────────────────────────────

app.use('/api/health',   healthRouter);
app.use('/api/sources',  sourcesRouter);
app.use('/api/analysis', analysisRouter);

// 404 handler – catches any route not matched above
app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Global error handler
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  console.error('[app] Unhandled error:', err.message);
  res.status(500).json({ error: 'Internal server error' });
});

export default app;
