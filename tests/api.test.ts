import assert from 'node:assert/strict';
import type http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { createProofCraftServer } from '../server.ts';

let server: http.Server;
let baseUrl = '';

describe('Express API Auth Boundaries & Health Endpoint', () => {
  before(async () => {
    const created = await createProofCraftServer({ attachVite: false, serveStatic: false });
    server = created.server;
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr !== 'string') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it('serves /api/health with status ok and zero secret leakage', async () => {
    const resp = await fetch(`${baseUrl}/api/health`);
    assert.equal(resp.status, 200);
    const body = (await resp.json()) as Record<string, unknown>;
    assert.equal(body.status, 'ok');
    assert.equal(body.service, 'proofcraft-api');
    assert.equal(typeof body.geminiConfigured, 'boolean');
    assert.equal(typeof body.smtpConfigured, 'boolean');

    const serialized = JSON.stringify(body);
    assert.ok(!serialized.includes('AIza'), 'Must never serialize API keys in health response');
  });

  it('serves 204 No Content on /favicon.ico', async () => {
    const resp = await fetch(`${baseUrl}/favicon.ico`);
    assert.equal(resp.status, 204);
  });

  const protectedRoutes = [
    '/api/study-proof/generate',
    '/api/study-proof/extract-concepts',
    '/api/study-proof/grade',
    '/api/study-proof/oral-grade',
    '/api/achievements/mint-badge',
    '/api/safety/check',
    '/api/discover/fork',
    '/api/constellation/embed',
    '/api/circles/moderate',
    '/api/parent/conversation-starters',
    '/api/stats/reconcile',
    '/api/stats/sync-portfolio',
    '/api/stats/coop-sprint-complete',
    '/api/stats/parent-verified',
    '/api/links/send-code',
    '/api/links/verify-code',
    '/api/links/respond',
  ];

  for (const route of protectedRoutes) {
    it(`rejects unauthenticated requests to ${route} with 401`, async () => {
      const resp = await fetch(`${baseUrl}${route}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.equal(resp.status, 401);
    });
  }

  it('initializes static SPA fallback mode cleanly (Express 5 compatible)', async () => {
    const staticCreated = await createProofCraftServer({ attachVite: false, serveStatic: true });
    assert.ok(staticCreated.app);
    staticCreated.wss.close();
  });
});
