import { FastifyInstance } from 'fastify';
import {
  getAiProviders,
  getSettings,
  patchSettings,
  getAiConfigs,
  putAiConfig,
  deleteAiConfig,
} from '../controllers/settings.controller.js';

export async function settingsRoutes(app: FastifyInstance) {
  app.get('/settings', getSettings);
  app.get('/settings/ai/providers', getAiProviders);
  app.patch('/settings', patchSettings);
  app.get('/settings/ai/configs', getAiConfigs);
  app.put('/settings/ai/configs/:provider', putAiConfig);
  app.delete('/settings/ai/configs/:provider', deleteAiConfig);
}
