import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { HTTPException } from 'hono/http-exception';
import { config } from './config.js';
import { startGraceCron } from './cron/grace.js';
import { apiRoutes } from './routes/api.js';

const app = new Hono();

app.use(
  '*',
  cors({
    origin: config.corsOrigin.split(',').map((s) => s.trim()),
    allowHeaders: ['Content-Type', 'Authorization'],
    allowMethods: ['GET', 'POST', 'PATCH', 'OPTIONS'],
  }),
);

app.route('/', apiRoutes);

app.onError((err, c) => {
  if (err instanceof HTTPException) {
    return c.json({ error: err.message }, err.status);
  }
  console.error(err);
  return c.json({ error: 'Internal server error' }, 500);
});

console.log(`Don Trust API listening on :${config.port} (mock=${config.mockBlockchain})`);
startGraceCron();

serve({ fetch: app.fetch, port: config.port });
