import { FastifyInstance } from 'fastify';
import { getSettings, patchSettings } from '../controllers/settings.controller.js';

export async function settingsRoutes(app: FastifyInstance) {
  app.get('/settings', getSettings);
  app.patch('/settings', patchSettings);
}
