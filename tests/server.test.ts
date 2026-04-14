import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/server.js';

const originalMockMode = process.env.MOCK_MODE;

afterEach(() => {
  if (originalMockMode === undefined) {
    delete process.env.MOCK_MODE;
  } else {
    process.env.MOCK_MODE = originalMockMode;
  }
});

describe('server routes', () => {
  it('serves the web UI', async () => {
    const app = createApp();
    const response = await app.request('http://localhost/');
    const html = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/html');
    expect(html).toContain('GreenScore');
    expect(html).toContain('script type="module" src="/app.js"');
  });

  it('serves the client script', async () => {
    const app = createApp();
    const response = await app.request('http://localhost/app.js');
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('application/javascript');
    expect(body).toContain('mountApp');
    expect(body).toContain('requestScore');
  });

  it('returns the acceptance score payload in mock mode', async () => {
    process.env.MOCK_MODE = 'true';

    const app = createApp();
    const response = await app.request('http://localhost/api/score/Blackrock%20Dublin');
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.total).toBe(80);
    expect(body.grade).toBe('A');
    expect(body.address).toBe('Blackrock Dublin');
    expect(body.factors).toHaveLength(5);
  });

  it('rejects blank addresses', async () => {
    const app = createApp();
    const response = await app.request('http://localhost/api/score/%20');
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body.error).toBe('Address required');
  });
});
