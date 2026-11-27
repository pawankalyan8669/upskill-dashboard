import 'dotenv/config';
import { createStore } from './store.js';
import { createApp } from './app.js';
import { now } from './clock.js';

// No database: data is loaded from server/data/*.json into memory on every start.
const store = createStore();

const port = Number(process.env.PORT ?? 4000);
createApp(store).listen(port, () => {
  console.log(`Upskill API on http://localhost:${port}  (evaluating "now" as ${now().toISOString()})`);
});
