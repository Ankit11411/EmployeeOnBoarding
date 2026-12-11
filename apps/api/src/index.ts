import Fastify from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import { env } from './config/env.js';
import { getDb } from './db/client.js';
import { employeeRoutes } from './routes/employees.js';
import { runRoutes } from './routes/runs.js';
import { seedRoutes } from './routes/seed.js';

async function bootstrap() {
  const app = Fastify({ logger: true });

  await app.register(cors, { origin: true });
  await app.register(rateLimit, { max: 100, timeWindow: '1 minute' });

  getDb();

  app.get('/health', async () => ({ status: 'ok' }));

  await app.register(employeeRoutes);
  await app.register(runRoutes);
  await app.register(seedRoutes);

  await app.listen({ port: env.port, host: '0.0.0.0' });
}

bootstrap().catch((err) => {
  console.error(err);
  process.exit(1);
});
