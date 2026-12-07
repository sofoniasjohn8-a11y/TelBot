/**
 * health.routes.js
 *
 * GET /api/health
 * Returns basic application health information.
 * The Telegram token is deliberately excluded from the response.
 */

import { Router } from 'express';

const router = Router();

router.get('/', (_req, res) => {
  res.json({
    application: 'Telegram Intelligence Agent',
    status: 'ok',
    timestamp: new Date().toISOString(),
  });
});

export default router;
