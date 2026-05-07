import { FastifyInstance } from 'fastify';
import { streamAgUiChatReply } from '../controllers/chat.controller.js';
import {
  listChats,
  createChat,
  updateChatTitle,
  suggestChatTitle,
  deleteChat,
  uploadChatAttachments,
  downloadChatAttachment,
  getChatMessages,
  saveMessage,
  updateAssistantMessage,
} from '../controllers/chat.controller.js';

export async function chatRoutes(app: FastifyInstance) {
  app.get('/chats', listChats);
  app.post('/chats', createChat);
  app.patch('/chats/:chatId', updateChatTitle);
  app.post('/chats/:chatId/title/suggest', suggestChatTitle);
  app.delete('/chats/:chatId', deleteChat);
  app.post('/chats/:chatId/attachments', uploadChatAttachments);
  app.get('/chats/:chatId/attachments/:attachmentId', downloadChatAttachment);
  app.get('/chats/:chatId/messages', getChatMessages);
  app.post('/chats/:chatId/messages', saveMessage);
  app.patch('/chats/:chatId/messages/:messageId', updateAssistantMessage);
  app.post('/chats/:chatId/ag-ui', streamAgUiChatReply);
}
