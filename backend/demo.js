Object.assign(process.env, {
  DB_URL: 'mongodb://127.0.0.1:27017/nexus_demo',
  SERVE_FRONTEND: 'true',
  CORS_ORIGIN: 'http://127.0.0.1:5000',
  PORT: '5000',
  API_KEY: ''
});

const { connectDB, disconnectDB } = require('./database/db');
const { createApp } = require('./server');
const { populate } = require('./database/seed');

async function launch() {
  const db = await connectDB();
  const models = Object.values(require('./model'));
  const existing = await Promise.all(models.map(model => model.exists({})));
  if (!existing.some(Boolean)) await populate();
  const server = createApp().listen(5000, '127.0.0.1', () => {
    console.log('Open Asterion Nexus at http://127.0.0.1:5000');
  });
  server.on('error', fail);
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => server.close(() => disconnectDB()));
  }
}

async function fail(error) {
  console.error(error.code === 'EADDRINUSE' ? 'Port 5000 is busy. Stop the other server first.' : error.message);
  process.exitCode = 1;
  await disconnectDB();
}

launch().catch(fail);
