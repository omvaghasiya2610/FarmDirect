import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import apiRoutes from './routes/index.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CLIENT_DIST_DIR = path.resolve(__dirname, '../client/dist');
const CLIENT_INDEX_HTML = path.join(CLIENT_DIST_DIR, 'index.html');

const app = express();

// Security & HTTP headers configured for FarmDirect fonts, Unsplash images, and Razorpay
app.use(
  helmet({
    crossOriginEmbedderPolicy: false,
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: [
          "'self'",
          "'unsafe-inline'",
          'https://checkout.razorpay.com',
        ],
        styleSrc: [
          "'self'",
          "'unsafe-inline'",
          'https://fonts.googleapis.com',
          'https://checkout.razorpay.com',
        ],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'blob:', 'https://images.unsplash.com', 'https:'],
        connectSrc: [
          "'self'",
          'https://api.razorpay.com',
          'https://checkout.razorpay.com',
          'https://lumberjack.razorpay.com',
          'https://lumberjack-cx.razorpay.com',
        ],
        frameSrc: [
          "'self'",
          'https://api.razorpay.com',
          'https://checkout.razorpay.com',
        ],
        upgradeInsecureRequests: null,
      },
    },
  })
);

// Trust reverse proxy headers (Render, Nginx, Cloudflare) so req.ip and rate limiting use the real client IP
app.set('trust proxy', process.env.TRUST_PROXY === 'false' ? false : 1);

const normalizeOrigin = (value) => String(value || '').trim().replace(/\/+$/, '');

const getAllowedOrigins = () => {
  const configured = [
    process.env.CLIENT_URL,
    process.env.ALLOWED_ORIGINS,
    process.env.RENDER_EXTERNAL_URL,
  ]
    .filter(Boolean)
    .flatMap((entry) => String(entry).split(','))
    .map(normalizeOrigin)
    .filter(Boolean);

  const devFallbacks =
    process.env.NODE_ENV === 'production' ? [] : ['http://localhost:5173'];

  return new Set([
    ...(configured.length > 0 ? configured : devFallbacks),
    `http://localhost:${process.env.PORT || 5001}`,
    `http://127.0.0.1:${process.env.PORT || 5001}`,
  ]);
};

const isOriginAllowed = (origin, req) => {
  if (!origin) return true;
  const normalized = normalizeOrigin(origin);
  if (getAllowedOrigins().has(normalized)) return true;

  // Allow same-origin requests on custom domains or preview URLs automatically
  const requestHost = req.get('host');
  if (requestHost) {
    try {
      return new URL(normalized).host === requestHost;
    } catch {
      return false;
    }
  }
  return false;
};

// CORS configured for Vite dev client, comma-separated CLIENT_URL/ALLOWED_ORIGINS, and same-origin serving
app.use(
  cors((req, callback) => {
    const allowed = isOriginAllowed(req.header('Origin'), req);
    callback(null, {
      origin: allowed,
      credentials: true,
    });
  })
);

// Request logging in non-test environments
if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('dev'));
}

// Raw body parsing for Razorpay webhook HMAC verification (must run before express.json)
app.use('/api/payments/webhook', express.raw({ type: 'application/json', limit: '2mb' }));

// Body parsers
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true }));

// API routes & API 404 handler
app.use('/api', apiRoutes);
app.use('/api', notFoundHandler);

// Serve built React frontend so FarmDirect runs as a single self-contained app on PORT
if (process.env.NODE_ENV !== 'test' && fs.existsSync(CLIENT_INDEX_HTML)) {
  app.use(express.static(CLIENT_DIST_DIR));
  app.get('*', (req, res) => {
    res.sendFile(CLIENT_INDEX_HTML);
  });
}

// Fallback 404 and global error handler
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
