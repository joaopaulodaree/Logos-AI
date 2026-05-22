import { FastifyInstance } from 'fastify';
import {
  classifyIntent,
  createChat,
  deleteChat,
  displayPlotArtifactImage,
  downloadGeneratedDashboardArtifactExport,
  downloadChatAttachment,
  getChatMessages,
  listChats,
  persistChatGeneratedDashboardArtifacts,
  saveMessage,
  searchMessages,
  streamAgUiChatReply,
  suggestChatTitle,
  updateChatTitle,
  updateAssistantMessage,
  uploadChatAttachments,
} from '../controllers/chat.controller.js';

export async function chatRoutes(app: FastifyInstance) {
  app.post('/chats/classify-intent', classifyIntent);
  app.get('/chats', listChats);
  app.get('/chats/search', searchMessages);
  app.post('/chats', createChat);
  app.patch('/chats/:chatId', updateChatTitle);
  app.post('/chats/:chatId/title/suggest', suggestChatTitle);
  app.delete('/chats/:chatId', deleteChat);
  app.post('/chats/:chatId/attachments', uploadChatAttachments);
  app.get('/chats/:chatId/attachments/:attachmentId', downloadChatAttachment);
  app.post('/chats/:chatId/generated-dashboard-artifacts', persistChatGeneratedDashboardArtifacts);
  app.get(
    '/chats/:chatId/generated-dashboard-artifacts/:artifactId/exports/:format',
    downloadGeneratedDashboardArtifactExport
  );
  app.get('/chats/:chatId/plot-artifacts/:artifactId/image', displayPlotArtifactImage);
  app.get('/chats/:chatId/messages', getChatMessages);
  app.post('/chats/:chatId/messages', saveMessage);
  app.patch('/chats/:chatId/messages/:messageId', updateAssistantMessage);
  app.post('/chats/:chatId/ag-ui', streamAgUiChatReply);
}
