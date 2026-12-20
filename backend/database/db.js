const mongoose = require('mongoose');
const { config } = require('./env');

function redact(url) {
  return String(url).replace(/\/\/([^:@/]+):([^@/]+)@/, '//$1:****@');
}

async function connectDB(url = config.dbUrl) {
  mongoose.set('strictQuery', true);
  await mongoose.connect(url, { serverSelectionTimeoutMS: 8000 });
  console.log(`[db] connected to ${redact(url)}`);
  return mongoose.connection;
}

async function disconnectDB() {
  await mongoose.disconnect();
}

module.exports = { connectDB, disconnectDB, redact };
