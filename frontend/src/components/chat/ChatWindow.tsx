import { useState, useEffect, useRef } from 'react';
import { Loader2 } from 'lucide-react';
import { ChatMessage } from './ChatMessage.tsx';
import { ChatInput } from './ChatInput.tsx';
import { useChat } from '../../contexts/ChatContext';
import {
  getChatMessages,
  saveMessage,
  suggestChatTitle,
  streamAgUiChatReply,
  updateAssistantMessage,
  type Message,
  type WeatherToolResult,
} from '../../services/chat.service';
import './ChatWindow.css';

type WeatherCardsByMessageId = Record<string, WeatherToolResult | undefined>;

function parseWeatherToolResult(content: string): WeatherToolResult | null {
  try {
    const value = JSON.parse(content) as Partial<WeatherToolResult>;

    if (
      typeof value.location === 'string' &&
      typeof value.conditions === 'string' &&
      typeof value.temperature === 'number' &&
      typeof value.feelsLike === 'number' &&
      typeof value.humidity === 'number' &&
      typeof value.windSpeed === 'number' &&
      typeof value.windGust === 'number'
    ) {
      return {
        location: value.location,
        conditions: value.conditions,
        temperature: value.temperature,
        feelsLike: value.feelsLike,
        humidity: value.humidity,
        windSpeed: value.windSpeed,
        windGust: value.windGust,
      };
    }
  } catch {
    return null;
  }

  return null;
}

export function ChatWindow() {
  const { currentChatId, createNewChat, syncChat } = useChat();

  const [messages, setMessages] = useState<Message[]>([]);
  const [weatherCards, setWeatherCards] = useState<WeatherCardsByMessageId>({});
  const [isTyping, setIsTyping] = useState(false);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [regeneratingMessageId, setRegeneratingMessageId] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const activeSendChatIdRef = useRef<string | null>(null);

  useEffect(() => {
    let isCurrent = true;

    async function loadMessages() {
      if (!currentChatId) {
        setMessages([]);
        setIsLoadingMessages(false);
        return;
      }

      if (activeSendChatIdRef.current === currentChatId) {
        setIsLoadingMessages(false);
        return;
      }

      try {
        setIsLoadingMessages(true);
        const res = await getChatMessages(currentChatId);
        if (isCurrent) {
          setMessages(res.messages);
        }
      } catch (err) {
        if (isCurrent) {
          console.error('Failed to load messages', err);
        }
      } finally {
        if (isCurrent) {
          setIsLoadingMessages(false);
        }
      }
    }

    loadMessages();

    return () => {
      isCurrent = false;
    };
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
        const newChat = await createNewChat('Novo chat', {
          beforeSelect: chat => {
            activeSendChatIdRef.current = chat.id;
          },
        });
        activeChatId = newChat.id;
      }

      activeSendChatIdRef.current = activeChatId;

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

      void suggestChatTitle(activeChatId, payload)
        .then(({ chat }) => {
          syncChat(chat);
        })
        .catch(err => {
          console.error('Failed to suggest chat title', err);
        });

      let finalAssistantText = '';
      let weatherForAssistant: WeatherToolResult | undefined;

      await streamAgUiChatReply(activeChatId, payload, {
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

        onToolResult: tool => {
          if (tool.name !== 'get_weather') return;

          const weather = parseWeatherToolResult(tool.content);
          if (!weather) return;

          weatherForAssistant = weather;
          setWeatherCards(prev => ({
            ...prev,
            [tempAssistantId]: weather,
          }));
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

            if (weatherForAssistant) {
              setWeatherCards(prev => {
                const next = { ...prev };
                delete next[tempAssistantId];
                next[savedAssistant.id] = weatherForAssistant;
                return next;
              });
            }
          } catch (err) {
            console.error('Erro ao salvar resposta do bot', err);
          } finally {
            activeSendChatIdRef.current = null;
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
          activeSendChatIdRef.current = null;
          setIsTyping(false);
        },
      });
    } catch (err) {
      console.error('Failed to send message', err);

      setMessages(prev =>
        prev.filter(m => m.id !== tempUserId && m.id !== tempAssistantId)
      );

      activeSendChatIdRef.current = null;
      setIsTyping(false);
    }
  };

  const handleRegenerateResponse = async (messageId: string) => {
    if (!currentChatId || isTyping || regeneratingMessageId) return;

    const messageIndex = messages.findIndex(message => message.id === messageId);
    const targetMessage = messages[messageIndex];

    if (!targetMessage || targetMessage.role !== 'assistant') return;

    const payload = messages
      .slice(0, messageIndex)
      .filter(message => message.content.trim().length > 0)
      .map(message => ({
        role: message.role,
        content: message.content,
      }));

    if (payload.length === 0) return;

    const previousContent = targetMessage.content;
    const previousWeather = weatherCards[messageId];
    let finalAssistantText = '';
    let weatherForAssistant: WeatherToolResult | undefined;

    setRegeneratingMessageId(messageId);
    setIsTyping(true);
    setMessages(prev =>
      prev.map(message =>
        message.id === messageId ? { ...message, content: '' } : message
      )
    );
    setWeatherCards(prev => {
      const next = { ...prev };
      delete next[messageId];
      return next;
    });

    try {
      await streamAgUiChatReply(currentChatId, payload, {
        onChunk: chunk => {
          finalAssistantText += chunk;

          setMessages(prev =>
            prev.map(message =>
              message.id === messageId
                ? { ...message, content: finalAssistantText }
                : message
            )
          );
        },

        onToolResult: tool => {
          if (tool.name !== 'get_weather') return;

          const weather = parseWeatherToolResult(tool.content);
          if (!weather) return;

          weatherForAssistant = weather;
          setWeatherCards(prev => ({
            ...prev,
            [messageId]: weather,
          }));
        },

        onDone: async () => {
          try {
            const content = finalAssistantText || previousContent;
            const { message: updatedAssistant } = messageId.startsWith('temp-')
              ? await saveMessage(currentChatId, 'assistant', content)
              : await updateAssistantMessage(currentChatId, messageId, content);

            setMessages(prev =>
              prev.map(message =>
                message.id === messageId ? updatedAssistant : message
              )
            );

            if (updatedAssistant.id !== messageId && weatherForAssistant) {
              setWeatherCards(prev => {
                const next = { ...prev };
                delete next[messageId];
                next[updatedAssistant.id] = weatherForAssistant;
                return next;
              });
            }
          } catch (err) {
            console.error('Erro ao atualizar resposta do bot', err);
            setMessages(prev =>
              prev.map(message =>
                message.id === messageId
                  ? { ...message, content: finalAssistantText || previousContent }
                  : message
              )
            );
          } finally {
            setRegeneratingMessageId(null);
            setIsTyping(false);
          }
        },

        onError: message => {
          setMessages(prev =>
            prev.map(item =>
              item.id === messageId
                ? { ...item, content: `Erro: ${message}` }
                : item
            )
          );
          setRegeneratingMessageId(null);
          setIsTyping(false);
        },
      });
    } catch (err) {
      console.error('Failed to regenerate message', err);
      setMessages(prev =>
        prev.map(message =>
          message.id === messageId
            ? { ...message, content: previousContent }
            : message
        )
      );
      setWeatherCards(prev => ({
        ...prev,
        [messageId]: previousWeather,
      }));
      setRegeneratingMessageId(null);
      setIsTyping(false);
    }
  };

  const lastAssistantMessageId = [...messages]
    .reverse()
    .find(message => message.role === 'assistant' && message.content.trim().length > 0)
    ?.id;

  return (
    <div className="chat-window">
      <header className="chat-header">
        <div className="model-selector">
          <span className="model-name">Logos</span>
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
                weather={weatherCards[msg.id]}
                canRegenerate={
                  msg.id === lastAssistantMessageId &&
                  !isTyping &&
                  !isLoadingMessages &&
                  Boolean(currentChatId)
                }
                isRegenerating={regeneratingMessageId === msg.id}
                onRegenerate={() => handleRegenerateResponse(msg.id)}
              />
            ))}

            <div ref={messagesEndRef} style={{ height: 1, padding: 10 }} />
          </div>
        )}
      </div>

      <div className="chat-input-wrapper">
        <ChatInput onSend={handleSendMessage} />

        <div className="disclaimer">
          Logos pode produzir informações imprecisas sobre pessoas, lugares
          ou fatos.
        </div>
      </div>
    </div>
  );
}
