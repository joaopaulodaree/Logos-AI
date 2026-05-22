import { FastifyInstance } from 'fastify';
import { listTemplates, createTemplate, updateTemplate, deleteTemplate } from '../controllers/templates.controller.js';

export async function templatesRoutes(app: FastifyInstance) {
  app.get('/api/templates', listTemplates);
  app.post('/api/templates', createTemplate);
  app.put('/api/templates/:id', updateTemplate);
  app.delete('/api/templates/:id', deleteTemplate);
}
