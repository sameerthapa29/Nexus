/**
 * Environment loader.
 * Reads backend/.env first; falls back to backend/route/.env (where the original
 * project kept its .env). Strips accidental outer quotes such as DB_URL='mongodb://...'.
 */
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

const candidates = [
  path.join(__dirname, '..', '.env'),
  path.join(__dirname, '..', 'route', '.env'),
];

let loadedFrom = null;
for (const file of candidates) {
  if (fs.existsSync(file)) {
    dotenv.config({ path: file });
    loadedFrom = file;
    break;
  }
}

function clean(value) {
  if (value === undefined || value === null) return undefined;
  let s = String(value).trim();
  // Remove any number of matching outer quote pairs: "'mongodb://...'" -> mongodb://...
  while (s.length >= 2 && ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'")))) {
    s = s.slice(1, -1).trim();
  }
  return s === '' ? undefined : s;
}

const config = {
  port: Number(clean(process.env.PORT)) || 5000,
  dbUrl: clean(process.env.DB_URL) || 'mongodb://localhost:27017/nexus',
  corsOrigin: clean(process.env.CORS_ORIGIN) || '*',
  apiKey: clean(process.env.API_KEY) || null,
  serveFrontend: clean(process.env.SERVE_FRONTEND) === 'true',
  loadedFrom,
};

module.exports = { config, clean };
