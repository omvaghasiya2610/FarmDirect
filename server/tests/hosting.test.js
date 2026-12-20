import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import app from '../app.js';
import { validateIntegrationConfig } from '../config/validateEnv.js';

let server;
let baseUrl;
let port;

const sendRawRequest = (path, headers = {}) =>
  new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path,
        method: 'GET',
        headers,
      },
      (res) => {
        let body = '';
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => {
          resolve({
            status: res.statusCode,
            headers: res.headers,
            data: JSON.parse(body),
          });
        });
      }
    );
    req.on('error', reject);
    req.end();
  });

before(async () => {
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  port = server.address().port;
  baseUrl = `http://127.0.0.1:${port}`;
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
});

describe('Hosting Readiness: Proxy, CORS, Health & Production Env Validation', () => {
  it('enables trust proxy for reverse-proxy deployments like Render', () => {
    assert.equal(app.get('trust proxy'), 1);
  });

  it('reports health status, environment, and database readiness on /api/health', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    const payload = await res.json();
    assert.equal(res.status, 200);
    assert.equal(payload.success, true);
    assert.equal(payload.data.status, 'ok');
    assert.equal(payload.data.service, 'FarmDirect API');
    assert.ok(['connected', 'disconnected', 'connecting', 'disconnecting'].includes(payload.data.database));
  });

  it('allows comma-separated CLIENT_URL origins, RENDER_EXTERNAL_URL, and same-host requests while blocking unknown origins', async () => {
    const prevClientUrl = process.env.CLIENT_URL;
    const prevRenderUrl = process.env.RENDER_EXTERNAL_URL;

    try {
      process.env.CLIENT_URL = 'https://farmdirect.vercel.app/, https://staging.farmdirect.in ';
      process.env.RENDER_EXTERNAL_URL = 'https://farmdirect-app.onrender.com';

      const vercelRes = await sendRawRequest('/api/health', {
        Origin: 'https://farmdirect.vercel.app',
      });
      assert.equal(
        vercelRes.headers['access-control-allow-origin'],
        'https://farmdirect.vercel.app'
      );

      const renderRes = await sendRawRequest('/api/health', {
        Origin: 'https://farmdirect-app.onrender.com',
      });
      assert.equal(
        renderRes.headers['access-control-allow-origin'],
        'https://farmdirect-app.onrender.com'
      );

      const sameHostRes = await sendRawRequest('/api/health', {
        Host: 'custom.farmdirect.in',
        Origin: 'https://custom.farmdirect.in',
      });
      assert.equal(
        sameHostRes.headers['access-control-allow-origin'],
        'https://custom.farmdirect.in'
      );

      const blockedRes = await sendRawRequest('/api/health', {
        Origin: 'https://untrusted-site.example.com',
      });
      assert.equal(blockedRes.headers['access-control-allow-origin'], undefined);
    } finally {
      if (prevClientUrl === undefined) delete process.env.CLIENT_URL;
      else process.env.CLIENT_URL = prevClientUrl;

      if (prevRenderUrl === undefined) delete process.env.RENDER_EXTERNAL_URL;
      else process.env.RENDER_EXTERNAL_URL = prevRenderUrl;
    }
  });

  it('requires non-placeholder JWT_SECRET and MONGO_URI when NODE_ENV=production', () => {
    const prevEnv = {
      NODE_ENV: process.env.NODE_ENV,
      MONGO_URI: process.env.MONGO_URI,
      JWT_SECRET: process.env.JWT_SECRET,
      RAZORPAY_KEY_ID: process.env.RAZORPAY_KEY_ID,
      RAZORPAY_KEY_SECRET: process.env.RAZORPAY_KEY_SECRET,
      ENABLE_WHATSAPP_NOTIFICATIONS: process.env.ENABLE_WHATSAPP_NOTIFICATIONS,
    };

    try {
      process.env.NODE_ENV = 'production';
      process.env.MONGO_URI = '';
      process.env.JWT_SECRET = 'farmdirect-dev-secret';
      process.env.ENABLE_WHATSAPP_NOTIFICATIONS = 'false';

      const invalidResult = validateIntegrationConfig({ log: false });
      assert.equal(invalidResult.valid, false);
      assert.ok(invalidResult.errors.some((e) => e.includes('MONGO_URI')));
      assert.ok(invalidResult.errors.some((e) => e.includes('JWT_SECRET')));

      process.env.MONGO_URI = 'mongodb+srv://user:pass@cluster.mongodb.net/farmdirect';
      process.env.JWT_SECRET = '9f4a2e8c1d7b5a039e6c4d8f2a1b7c9e';
      const validResult = validateIntegrationConfig({ log: false });
      assert.equal(validResult.valid, true);
    } finally {
      for (const [key, val] of Object.entries(prevEnv)) {
        if (val === undefined) delete process.env[key];
        else process.env[key] = val;
      }
    }
  });
});
