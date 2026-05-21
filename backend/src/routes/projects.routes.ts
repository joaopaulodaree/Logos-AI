import { FastifyInstance } from 'fastify';
import {
  downloadProjectSource,
  getProjects,
  getProjectSources,
  patchProjectInstructions,
  postProject,
  removeProject,
  removeProjectSource,
  uploadProjectSources,
} from '../controllers/projects.controller.js';

export async function projectRoutes(app: FastifyInstance) {
  app.get('/projects', getProjects);
  app.post('/projects', postProject);
  app.delete('/projects/:projectId', removeProject);
  app.get('/projects/:projectId/sources', getProjectSources);
  app.post('/projects/:projectId/sources', uploadProjectSources);
  app.get('/projects/:projectId/sources/:sourceId', downloadProjectSource);
  app.delete('/projects/:projectId/sources/:sourceId', removeProjectSource);
  app.patch('/projects/:projectId/instructions', patchProjectInstructions);
}
