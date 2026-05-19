import { FastifyInstance } from 'fastify';
import {
  getMetabaseConnector,
  getTavilyConnector,
  listConnectors,
  removeMetabaseConnector,
  removeTavilyConnector,
  saveMetabaseConnector,
  saveTavilyConnectorHandler,
} from '../controllers/connectors.controller.js';

export async function connectorRoutes(app: FastifyInstance) {
  app.get('/connectors', listConnectors);
  app.get('/connectors/metabase', getMetabaseConnector);
  app.put('/connectors/metabase', saveMetabaseConnector);
  app.delete('/connectors/metabase', removeMetabaseConnector);
  app.get('/connectors/tavily', getTavilyConnector);
  app.put('/connectors/tavily', saveTavilyConnectorHandler);
  app.delete('/connectors/tavily', removeTavilyConnector);
}
