import { FastifyInstance } from 'fastify';
import { getAiProviders, getSettings, patchSettings } from '../controllers/settings.controller.js';

export async function settingsRoutes(app: FastifyInstance) {
  app.get('/settings', getSettings);
  app.get('/settings/ai/providers', getAiProviders);
  app.patch('/settings', patchSettings);
}
