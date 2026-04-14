import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { fetchBer, fetchFloodRisk, fetchWalkability, fetchTransport, fetchAirQuality } from './fetchers.js';
import { computeScore } from './scoring.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PORT = parseInt(process.env.PORT ?? '3333', 10);
const MOCK_MODE = process.env.MOCK_MODE === 'true';

const app = new Hono();

// Serve UI
app.get('/', (c) => {
  const html = readFileSync(join(__dirname, '..', 'public', 'index.html'), 'utf-8');
  return c.html(html);
});

// Score endpoint
app.get('/api/score/:address', async (c) => {
  const address = decodeURIComponent(c.req.param('address'));
  if (!address) {
    return c.json({ error: 'Address required' }, 400);
  }

  try {
    const [ber, flood, walk, transport, air] = await Promise.all([
      fetchBer(address),
      fetchFloodRisk(address),
      fetchWalkability(address),
      fetchTransport(address),
      fetchAirQuality(address),
    ]);

    const result = computeScore(address, ber, flood, walk, transport, air);
    return c.json(result);
  } catch (err) {
    console.error('Score error:', err);
    return c.json({ error: 'Failed to compute score', detail: String(err) }, 500);
  }
});

console.log(`🌿 GreenScore running on http://localhost:${PORT} [MOCK_MODE=${MOCK_MODE}]`);
serve({ fetch: app.fetch, port: PORT });
