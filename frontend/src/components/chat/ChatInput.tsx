import { useState, useRef, type KeyboardEvent, type ChangeEvent } from 'react';
import { ArrowUp, Square } from 'lucide-react';
import './ChatInput.css';

interface ChatInputProps {
  onSend: (message: string) => void;
  onStop?: () => void;
  isStreaming?: boolean;
}

export function ChatInput({ onSend, onStop, isStreaming = false }: ChatInputProps) {
  const [input, setInput] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const handleSend = () => {
    if (isStreaming) {
      onStop?.();
      return;
    }

    if (input.trim()) {
      onSend(input);
      setInput('');
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto';
      }
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (isStreaming) return;
      handleSend();
    }
  };

  const handleInput = (e: ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value);
    
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 200)}px`;
    }
  };

  return (
    <div className="chat-input-container">
      <div className="input-wrapper">
        <textarea
          ref={textareaRef}
          className="chat-textarea"
          value={input}
          onChange={handleInput}
          onKeyDown={handleKeyDown}
          placeholder={isStreaming ? 'Aguardando resposta...' : 'Digite sua mensagem...'}
          disabled={isStreaming}
          rows={1}
        />
        <button 
          className={`send-button ${isStreaming ? 'stop-button' : ''}`}
          onClick={handleSend}
          disabled={!isStreaming && !input.trim()}
          aria-label={isStreaming ? 'Parar resposta' : 'Enviar mensagem'}
          title={isStreaming ? 'Parar resposta' : 'Enviar mensagem'}
        >
          {isStreaming ? <Square size={15} fill="currentColor" /> : <ArrowUp size={20} />}
        </button>
      </div>
    </div>
  );
}
