import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { api } from './routes/api.js';
import { startScheduler } from './jobs/scheduler.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.join(__dirname, '..', '..', 'web');

const app = express();
app.use(express.json());

app.use('/api', api);
app.use(express.static(webDir));

// SPA fallback so refreshing on a client-side route still loads the app shell.
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api')) return next();
  res.sendFile(path.join(webDir, 'index.html'));
});

app.listen(config.port, () => {
  console.log(`[server] listening on http://localhost:${config.port}`);
  startScheduler();
});
