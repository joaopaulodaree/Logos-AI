import Fastify from 'fastify';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import multipart from '@fastify/multipart';
import dotenv from 'dotenv';
import path from 'path';
import { initializeDatabase } from './database/db.js';
import { authRoutes } from './routes/auth.routes.js';
import { connectorRoutes } from './routes/connectors.routes.js';
import { chatRoutes } from './routes/chat.routes.js';
import { projectRoutes } from './routes/projects.routes.js';
import { settingsRoutes } from './routes/settings.routes.js';
import { accountRoutes } from './routes/account.routes.js';
import { templatesRoutes } from './routes/templates.routes.js';
import { MAX_ATTACHMENT_SIZE_BYTES } from './utils/file-validation.js';

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const app = Fastify({ logger: false });

// Register CORS
app.register(cors, {
  origin: process.env.CORS_ORIGIN?.trim() || true,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']
});

// Register JWT
app.register(jwt, {
  secret: process.env.JWT_SECRET ?? 'fallback-secret-change-in-production',
});

// Register multipart uploads
app.register(multipart, {
  limits: {
    fileSize: MAX_ATTACHMENT_SIZE_BYTES,
  },
});

// Register routes
app.register(authRoutes);
app.register(connectorRoutes);
app.register(chatRoutes);
app.register(projectRoutes);
app.register(settingsRoutes);
app.register(accountRoutes);
app.register(templatesRoutes);

// Health check
app.get('/health', async () => {
  return { status: 'ok' };
});

const start = async () => {
  try {
    // Initialize database before starting server
    await initializeDatabase();

    await app.listen({ port: Number(process.env.PORT) || 3001, host: '0.0.0.0' });
    console.log(`🚀 Backend running on http://localhost:${process.env.PORT || 3001}`);
  } catch (error) {
    app.log.error(error);
    process.exit(1);
  }
};

start();
