import { FastifyInstance } from 'fastify';
import {
  getMetabaseConnector,
  listConnectors,
  removeMetabaseConnector,
  saveMetabaseConnector,
} from '../controllers/connectors.controller.js';

export async function connectorRoutes(app: FastifyInstance) {
  app.get('/connectors', listConnectors);
  app.get('/connectors/metabase', getMetabaseConnector);
  app.put('/connectors/metabase', saveMetabaseConnector);
  app.delete('/connectors/metabase', removeMetabaseConnector);
}
