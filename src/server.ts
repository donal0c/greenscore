import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  fetchAirQuality,
  fetchBer,
  fetchFloodRisk,
  fetchTransport,
  fetchWalkability,
} from './fetchers.js';
import { computeScore } from './scoring.js';

const modulePath = fileURLToPath(import.meta.url);
const __dirname = dirname(modulePath);
const projectRoot = join(__dirname, '..');
const PORT = parseInt(process.env.PORT ?? '3333', 10);

function readPublicFile(filename: string): string {
  return readFileSync(join(projectRoot, 'public', filename), 'utf-8');
}

export function createApp(): Hono {
  const app = new Hono();

  app.get('/', (c) => c.html(readPublicFile('index.html')));

  app.get('/app.js', (c) => {
    c.header('Content-Type', 'application/javascript; charset=utf-8');
    return c.body(readPublicFile('app.js'));
  });

  app.get('/api/score/:address', async (c) => {
    const address = decodeURIComponent(c.req.param('address')).trim();
    if (!address) {
      return c.json({ error: 'Address required' }, 400);
    }

    try {
      const [ber, flood, walkability, transport, airQuality] = await Promise.all([
        fetchBer(address),
        fetchFloodRisk(address),
        fetchWalkability(address),
        fetchTransport(address),
        fetchAirQuality(address),
      ]);

      const result = computeScore(address, ber, flood, walkability, transport, airQuality);
      return c.json(result);
    } catch (error) {
      console.error('Score error:', error);
      return c.json({ error: 'Failed to compute score', detail: String(error) }, 500);
    }
  });

  return app;
}

export function startServer(port = PORT) {
  const app = createApp();
  console.log(
    `GreenScore running on http://localhost:${port} [MOCK_MODE=${process.env.MOCK_MODE === 'true'}]`,
  );
  return serve({ fetch: app.fetch, port });
}

const isDirectRun =
  typeof process.argv[1] === 'string' && resolve(process.argv[1]) === resolve(modulePath);

if (isDirectRun) {
  startServer();
}
