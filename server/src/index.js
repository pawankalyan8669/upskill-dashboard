import 'dotenv/config';
import fs from 'node:fs';
import { openDb, DB_PATH } from './db.js';
import { seed } from './seed.js';
import { createApp } from './app.js';
import { now } from './clock.js';

const fresh = !fs.existsSync(DB_PATH);
const db = openDb();
if (fresh) {
  seed(db);
  console.log(`No database found, seeded ${DB_PATH}`);
}

const port = Number(process.env.PORT ?? 4000);
createApp(db).listen(port, () => {
  console.log(`Upskill API on http://localhost:${port}  (evaluating "now" as ${now().toISOString()})`);
});
