import { FastifyInstance } from 'fastify';
import { changePassword, deleteAccount } from '../controllers/account.controller.js';

export async function accountRoutes(app: FastifyInstance) {
  app.patch('/account/password', changePassword);
  app.delete('/account', deleteAccount);
}
