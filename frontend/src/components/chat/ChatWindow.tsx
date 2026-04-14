import { useState, useEffect, useRef } from 'react';
import { Loader2 } from 'lucide-react';
import { ChatMessage } from './ChatMessage.tsx';
import { ChatInput } from './ChatInput.tsx';
import { useChat } from '../../contexts/ChatContext';
import {
  getChatMessages,
  saveMessage,
  streamChatReply,
  type Message,
} from '../../services/chat.service';
import './ChatWindow.css';

export function ChatWindow() {
  const { currentChatId, createNewChat } = useChat();

  const [messages, setMessages] = useState<Message[]>([]);
  const [isTyping, setIsTyping] = useState(false);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    async function loadMessages() {
      if (!currentChatId) {
        setMessages([]);
        return;
      }

      try {
        setIsLoadingMessages(true);
        const res = await getChatMessages(currentChatId);
        setMessages(res.messages);
      } catch (err) {
        console.error('Failed to load messages', err);
      } finally {
        setIsLoadingMessages(false);
      }
    }

    loadMessages();
  }, [currentChatId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isTyping]);

  const handleSendMessage = async (content: string) => {
    const trimmed = content.trim();
    if (!trimmed || isTyping) return;

    const tempUserId = `temp-user-${Date.now()}`;
    const tempAssistantId = `temp-assistant-${Date.now()}`;

    const optimisticUser: Message = {
      id: tempUserId,
      role: 'user',
      content: trimmed,
      created_at: new Date().toISOString(),
    };

    const optimisticAssistant: Message = {
      id: tempAssistantId,
      role: 'assistant',
      content: '',
      created_at: new Date().toISOString(),
    };

    setMessages(prev => [...prev, optimisticUser, optimisticAssistant]);
    setIsTyping(true);

    let activeChatId = currentChatId;

    try {
      if (!activeChatId) {
        const title =
          trimmed.slice(0, 30) + (trimmed.length > 30 ? '...' : '');

        const newChat = await createNewChat(title);
        activeChatId = newChat.id;
      }

      const { message: savedUserMsg } = await saveMessage(
        activeChatId,
        'user',
        trimmed
      );

      setMessages(prev =>
        prev.map(m => (m.id === tempUserId ? savedUserMsg : m))
      );

      const payload = messages
        .filter(m => m.id !== tempAssistantId)
        .concat(savedUserMsg)
        .map(m => ({
          role: m.role,
          content: m.content,
        }));

      let finalAssistantText = '';

      await streamChatReply(activeChatId, payload, {
        onChunk: chunk => {
          finalAssistantText += chunk;

          setMessages(prev =>
            prev.map(m =>
              m.id === tempAssistantId
                ? { ...m, content: finalAssistantText }
                : m
            )
          );
        },

        onDone: async () => {
          try {
            const { message: savedAssistant } = await saveMessage(
              activeChatId!,
              'assistant',
              finalAssistantText
            );

            setMessages(prev =>
              prev.map(m =>
                m.id === tempAssistantId ? savedAssistant : m
              )
            );
          } catch (err) {
            console.error('Erro ao salvar resposta do bot', err);
          } finally {
            setIsTyping(false);
          }
        },

        onError: message => {
          setMessages(prev =>
            prev.map(m =>
              m.id === tempAssistantId
                ? { ...m, content: `Erro: ${message}` }
                : m
            )
          );
          setIsTyping(false);
        },
      });
    } catch (err) {
      console.error('Failed to send message', err);

      setMessages(prev =>
        prev.filter(m => m.id !== tempUserId && m.id !== tempAssistantId)
      );

      setIsTyping(false);
    }
  };

  return (
    <div className="chat-window">
      <header className="chat-header">
        <div className="model-selector">
          <span className="model-name"> AI (Streaming)</span>
        </div>
      </header>

      <div className="chat-messages-container">
        {isLoadingMessages ? (
          <div className="empty-chat">
            <Loader2
              className="animate-spin"
              size={32}
              color="var(--accent-color)"
              style={{ animation: 'spin 1.5s linear infinite' }}
            />
            <p style={{ marginTop: 12, color: 'var(--text-secondary)' }}>
              Carregando mensagens...
            </p>
          </div>
        ) : messages.length === 0 ? (
          <div className="empty-chat">
            <h2>Como posso ajudar você hoje?</h2>
          </div>
        ) : (
          <div className="messages-list">
            {messages.map(msg => (
              <ChatMessage
                key={msg.id}
                role={msg.role}
                content={msg.content}
              />
            ))}

            <div ref={messagesEndRef} style={{ height: 1, padding: 10 }} />
          </div>
        )}
      </div>

      <div className="chat-input-wrapper">
        <ChatInput onSend={handleSendMessage} />

        <div className="disclaimer">
          TCC Chat pode produzir informações imprecisas sobre pessoas, lugares
          ou fatos.
        </div>
      </div>
    </div>
  );
}
