import {
  useState,
  useRef,
  useEffect,
  useCallback,
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
  type ChangeEvent,
} from 'react';
import { AlertCircle, ArrowUp, ChevronDown, FileText, Mic, MicOff, Paperclip, Square, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { t } from '../../i18n';
import './ChatInput.css';
import type { AiProvider } from '../../types/settings';
import { useVoiceInput, formatDuration } from '../../hooks/useVoiceInput';
import type { PromptTemplate } from '../../hooks/usePromptTemplates';
import { TemplateDropdown } from './TemplateDropdown';
import { useFilePreview } from '../../hooks/useFilePreview';
import type { PreviewData } from '../../hooks/useFilePreview';

export type PendingAttachment = {
  localId: string;
  file: File;
  status: 'selected' | 'error';
  error?: string;
};

interface ChatInputProps {
  onSend: (message: string, files: PendingAttachment[]) => void;
  onStop?: () => void;
  isStreaming?: boolean;
  selectedProvider: AiProvider;
  providerOptions: AiProvider[];
  onProviderChange: (provider: AiProvider) => void;
  templates?: PromptTemplate[];
}

type SlashTrigger = { filter: string; start: number; end: number };

const MAX_FILES = 5;
const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;
const ACCEPTED_EXTENSIONS = ['.txt', '.md', '.pdf', '.png', '.jpg', '.jpeg', '.csv', '.xlsx'];
const DANGEROUS_EXTENSIONS = new Set(['.exe', '.bat', '.sh', '.js', '.msi', '.dll', '.zip']);
const ACCEPT_ATTRIBUTE = ACCEPTED_EXTENSIONS.join(',');

const PROVIDER_LABELS: Record<AiProvider, string> = {
  groq: 'Groq',
  openrouter: 'OpenRouter',
  ollama: 'Ollama',
};

function getFileExtension(filename: string) {
  const dotIndex = filename.lastIndexOf('.');
  return dotIndex >= 0 ? filename.slice(dotIndex).toLowerCase() : '';
}

function formatFileSize(bytes: number) {
  const megabytes = bytes / (1024 * 1024);
  return `${megabytes.toFixed(megabytes >= 10 ? 0 : 1)} MB`;
}

function findSlashTrigger(value: string, cursor: number): SlashTrigger | null {
  const beforeCursor = value.slice(0, cursor);
  const match = /(^|\s)\/([a-z0-9-]*)$/i.exec(beforeCursor);
  if (!match) return null;

  return {
    filter: match[2],
    start: cursor - match[2].length - 1,
    end: cursor,
  };
}

function validateFile(file: File, language: ReturnType<typeof useAuth>['settings']['language']) {
  const extension = getFileExtension(file.name);

  if (DANGEROUS_EXTENSIONS.has(extension)) {
    return t(language, 'chatinput.fileBlocked');
  }

  if (!ACCEPTED_EXTENSIONS.includes(extension)) {
    return t(language, 'chatinput.fileTypeNotAllowed', {
      extension: extension || 'no extension',
    });
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    return t(language, 'chatinput.fileTooLarge', { size: formatFileSize(file.size) });
  }

  if (file.size === 0) {
    return t(language, 'chatinput.emptyFile');
  }

  return undefined;
}

function AttachmentPreview({ preview, name }: { preview: PreviewData | undefined; name: string }) {
  if (!preview || preview.type === 'none' || preview.type === 'error') return null;

  if (preview.type === 'image') {
    return (
      <img
        className="attachment-preview-image"
        src={preview.objectUrl}
        alt={`preview ${name}`}
      />
    );
  }

  if (preview.type === 'csv') {
    return (
      <div className="attachment-preview-table-wrapper">
        <table className="attachment-preview-table">
          <thead>
            <tr>
              {preview.headers.map((h, i) => (
                <th key={i}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {preview.rows.map((row, i) => (
              <tr key={i}>
                {row.map((cell, j) => (
                  <td key={j}>{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return null;
}

export function ChatInput({
  onSend,
  onStop,
  isStreaming = false,
  selectedProvider,
  providerOptions,
  onProviderChange,
  templates = [],
}: ChatInputProps) {
  const { settings } = useAuth();
  const language = settings.language;
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<PendingAttachment[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [isProviderMenuOpen, setIsProviderMenuOpen] = useState(false);
  const [templateFilter, setTemplateFilter] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const providerMenuRef = useRef<HTMLDivElement>(null);
  const pendingVariableFocusRef = useRef(false);
  const templateTriggerRef = useRef<SlashTrigger | null>(null);

  const handleTranscript = useCallback(
    (text: string) => {
      setInput((prev) => (prev ? `${prev} ${text}` : text));
      setTimeout(() => textareaRef.current?.focus(), 50);
    },
    [],
  );

  const voice = useVoiceInput({ onTranscript: handleTranscript, language });

  useEffect(() => {
    if (!pendingVariableFocusRef.current) return;
    pendingVariableFocusRef.current = false;
    const textarea = textareaRef.current;
    if (!textarea) return;
    const match = /\{(\w+)\}/.exec(textarea.value);
    if (match) {
      textarea.focus();
      textarea.setSelectionRange(match.index, match.index + match[0].length);
    }
  }, [input]);

  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      if (!providerMenuRef.current) return;
      if (!providerMenuRef.current.contains(event.target as Node)) {
        setIsProviderMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, []);

  const handleSend = () => {
    if (isStreaming) {
      onStop?.();
      return;
    }

    const validAttachments = attachments.filter((attachment) => attachment.status !== 'error');

    if (input.trim() || validAttachments.length > 0) {
      onSend(input, attachments);
      setInput('');
      setAttachments([]);
      setIsProviderMenuOpen(false);
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto';
      }
    }
  };

  const addFiles = (files: File[]) => {
    if (files.length === 0 || isStreaming) return;

    setAttachments((current) => {
      const next = [...current];

      for (const file of files) {
        if (next.length >= MAX_FILES) {
          next.push({
            localId: `${file.name}-${file.lastModified}-${crypto.randomUUID()}`,
            file,
            status: 'error',
            error: t(language, 'chatinput.fileLimitExceeded', { maxFiles: MAX_FILES }),
          });
          continue;
        }

        const error = validateFile(file, language);
        next.push({
          localId: `${file.name}-${file.lastModified}-${crypto.randomUUID()}`,
          file,
          status: error ? 'error' : 'selected',
          error,
        });
      }

      return next.slice(0, MAX_FILES + files.length);
    });
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (templateFilter !== null) {
      if (e.key === 'Escape') {
        e.preventDefault();
        setTemplateFilter(null);
        setInput('');
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        const filtered = templateFilter
          ? templates.filter((t) => t.name.toLowerCase().includes(templateFilter.toLowerCase()))
          : templates;
        if (filtered.length > 0) handleTemplateSelect(filtered[0]);
        return;
      }
    }

    if (e.key === 'Tab') {
      const textarea = textareaRef.current;
      if (!textarea) return;
      const value = textarea.value;
      const cursorEnd = textarea.selectionEnd ?? 0;
      const pattern = /\{(\w+)\}/g;
      let match: RegExpExecArray | null;
      let firstMatch: RegExpExecArray | null = null;
      let nextMatch: RegExpExecArray | null = null;
      while ((match = pattern.exec(value)) !== null) {
        if (!firstMatch) firstMatch = match;
        if (match.index >= cursorEnd) {
          nextMatch = match;
          break;
        }
      }
      const target = nextMatch ?? firstMatch;
      if (target) {
        e.preventDefault();
        textarea.setSelectionRange(target.index, target.index + target[0].length);
      }
      return;
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (isStreaming) return;
      handleSend();
    }
  };

  const handleInput = (e: ChangeEvent<HTMLTextAreaElement>) => {
    const value = e.target.value;
    setInput(value);

    const trigger = findSlashTrigger(value, e.target.selectionStart ?? value.length);
    templateTriggerRef.current = trigger;
    setTemplateFilter(trigger ? trigger.filter : null);

    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 200)}px`;
    }
  };

  const handleTemplateSelect = (template: PromptTemplate) => {
    pendingVariableFocusRef.current = true;
    const trigger = templateTriggerRef.current;
    setInput((current) => {
      if (!trigger) return template.content;
      return `${current.slice(0, trigger.start)}${template.content}${current.slice(trigger.end)}`;
    });
    templateTriggerRef.current = null;
    setTemplateFilter(null);
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    addFiles(Array.from(e.target.files ?? []));
    e.target.value = '';
    textareaRef.current?.focus();
  };

  const handlePaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = Array.from(e.clipboardData.files ?? []);
    if (files.length > 0) {
      addFiles(files);
      textareaRef.current?.focus();
    }
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (isStreaming) return;
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setIsDragging(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    addFiles(Array.from(e.dataTransfer.files ?? []));
    textareaRef.current?.focus();
  };

  const removeAttachment = (localId: string) => {
    setAttachments((current) => current.filter((attachment) => attachment.localId !== localId));
  };

  const hasValidAttachment = attachments.some((attachment) => attachment.status !== 'error');
  const previews = useFilePreview(attachments);

  return (
    <div
      className={`chat-input-container ${isDragging ? 'dragging' : ''}`}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {attachments.length > 0 && (
        <div className="attachment-staging-box" aria-label={t(language, 'chatinput.attachedFiles')}>
          <div className="attachment-chip-list">
            {attachments.map((attachment) => {
              const preview = previews.get(attachment.localId);
              const hasPreview = preview && preview.type !== 'none' && preview.type !== 'error';
              return (
                <div
                  key={attachment.localId}
                  className={`attachment-chip ${attachment.status === 'error' ? 'error' : ''} ${hasPreview ? 'with-preview' : ''}`}
                  title={attachment.error ?? attachment.file.name}
                >
                  <div className="attachment-chip-header">
                    {attachment.status === 'error' ? (
                      <AlertCircle size={15} />
                    ) : (
                      <FileText size={15} />
                    )}
                    <span className="attachment-chip-name">{attachment.file.name}</span>
                    <span className="attachment-chip-size">{formatFileSize(attachment.file.size)}</span>
                    <button
                      type="button"
                      className="attachment-remove-button"
                      onClick={() => removeAttachment(attachment.localId)}
                      disabled={isStreaming}
                      title={t(language, 'chatinput.removeFile')}
                      aria-label={`${t(language, 'chatinput.removeFile')} ${attachment.file.name}`}
                    >
                      <X size={14} />
                    </button>
                  </div>
                  <AttachmentPreview preview={preview} name={attachment.file.name} />
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="input-wrapper" style={{ position: 'relative' }}>
        {templateFilter !== null && (
          <TemplateDropdown
            templates={templates}
            filter={templateFilter}
            onSelect={handleTemplateSelect}
            onClose={() => setTemplateFilter(null)}
          />
        )}
        {voice.isRecording ? (
          <div className="voice-recording-area" aria-live="polite" aria-label="Gravando áudio">
            <div className="voice-waveform">
              {Array.from({ length: 5 }).map((_, i) => (
                <span key={i} className="voice-waveform-bar" style={{ '--bar-i': i } as React.CSSProperties} />
              ))}
            </div>
            <span className="voice-duration">{formatDuration(voice.duration)}</span>
          </div>
        ) : (
          <textarea
            ref={textareaRef}
            className="chat-textarea"
            value={input}
            onChange={handleInput}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            placeholder={
              isStreaming ? t(language, 'chatinput.waitingResponse') : t(language, 'chatinput.typeMessage')
            }
            disabled={isStreaming}
            rows={1}
          />
        )}

        <div className="input-footer">
          <div className="input-actions-left">
            <input
              ref={fileInputRef}
              className="file-input"
              type="file"
              multiple
              accept={ACCEPT_ATTRIBUTE}
              onChange={handleFileInputChange}
              disabled={isStreaming}
            />
            <button
              type="button"
              className="attach-button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isStreaming}
              aria-label={t(language, 'chatinput.addFiles')}
              title={t(language, 'chatinput.addFiles')}
            >
              <Paperclip size={19} />
            </button>

            <div className="provider-menu" ref={providerMenuRef}>
              <button
                type="button"
                className="provider-button"
                disabled={isStreaming}
                aria-haspopup="menu"
                aria-expanded={isProviderMenuOpen}
                onClick={() => setIsProviderMenuOpen((current) => !current)}
              >
                <span className="provider-button-label">{PROVIDER_LABELS[selectedProvider]}</span>
                <ChevronDown size={14} className={isProviderMenuOpen ? 'open' : ''} />
              </button>
              {isProviderMenuOpen ? (
                <div className="provider-options" role="menu" aria-label="Selecionar provedor de IA">
                  {providerOptions.map((provider) => {
                    const active = provider === selectedProvider;
                    return (
                      <button
                        key={provider}
                        type="button"
                        role="menuitemradio"
                        aria-checked={active}
                        className={`provider-option ${active ? 'active' : ''}`}
                        onClick={() => {
                          onProviderChange(provider);
                          setIsProviderMenuOpen(false);
                        }}
                      >
                        {PROVIDER_LABELS[provider]}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
          </div>

          <div className="input-actions-right">
            {voice.isSupported && (
              <button
                type="button"
                className={`mic-button ${voice.isRecording ? 'recording' : ''}`}
                onClick={voice.isRecording ? voice.stop : voice.start}
                disabled={isStreaming}
                aria-label={voice.isRecording ? 'Parar gravação' : 'Gravar áudio'}
                title={voice.isRecording ? 'Parar gravação' : 'Gravar áudio'}
              >
                {voice.isRecording ? <MicOff size={18} /> : <Mic size={18} />}
              </button>
            )}

            <button
              className={`send-button ${isStreaming ? 'stop-button' : ''}`}
              onClick={handleSend}
              disabled={!isStreaming && !input.trim() && !hasValidAttachment && !voice.isRecording}
              aria-label={isStreaming ? t(language, 'chatinput.stopResponse') : t(language, 'chatinput.sendMessage')}
              title={isStreaming ? t(language, 'chatinput.stopResponse') : t(language, 'chatinput.sendMessage')}
            >
              {isStreaming ? <Square size={16} fill="currentColor" /> : <ArrowUp size={20} />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
