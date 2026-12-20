const fs = require('fs');
const path = require('path');
const { config } = require('./database/env');
const express = require('express');
const cors = require('cors');
const { connectDB, disconnectDB, redact } = require('./database/db');
const apiRouter = require('./route');
const { notFound, errorHandler } = require('./controller/support/errors');

function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  const origins = config.corsOrigin === '*' ? true : config.corsOrigin.split(',').map((s) => s.trim());
  app.use(cors({ origin: origins, allowedHeaders: ['Content-Type', 'x-person-id', 'x-api-key'] }));
  app.use(express.json({ limit: '2mb' })); // signature images travel as data URLs

  app.get('/health', (req, res) => res.redirect(307, '/api/health'));
  app.use('/api', apiRouter);

  // Optional single-host deployment: serve the built React app.
  const dist = path.join(__dirname, '..', 'frontend', 'dist');
  if (config.serveFrontend && fs.existsSync(dist)) {
    app.use(express.static(dist));
    app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

async function start() {
  if (config.loadedFrom) console.log(`[env] loaded ${path.relative(process.cwd(), config.loadedFrom) || config.loadedFrom}`);
  try {
    await connectDB();
  } catch (err) {
    console.error(`[db] could not connect to ${redact(config.dbUrl)}: ${err.message}`);
    process.exit(1);
  }
  const server = createApp().listen(config.port, () => {
    console.log(`[api] Asterion Nexus listening on http://localhost:${config.port}/api`);
  });
  const shutdown = async (signal) => {
    console.log(`[api] ${signal} received, shutting down`);
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

if (require.main === module) start();

module.exports = { createApp };
