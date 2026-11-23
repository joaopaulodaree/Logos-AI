import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import rehypeHighlight from 'rehype-highlight';
import rehypeKatex from 'rehype-katex';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import powershell from 'highlight.js/lib/languages/powershell';
import { common, type LanguageFn } from 'lowlight';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import 'katex/dist/katex.min.css';
import './ChatMessage.css';
import { Bot, Check, Copy, Pencil, RotateCcw, X } from 'lucide-react';
import { PlanningCard } from './PlanningCard';
import { WeatherCard } from './WeatherCard';
import { DashboardCard } from './DashboardCard';
import { GeneratedArtifactsCard } from './GeneratedArtifactsCard';
import { PlotImageCard } from './PlotImageCard';
import { MetabaseQueryCard } from './MetabaseQueryCard';
import { WebSourcesCard } from './WebSourcesCard';
import { AttachmentList } from './AttachmentList';
import { useAuth } from '../../contexts/AuthContext';
import { t } from '../../i18n';
import type {
  ChatAttachment,
  DashboardToolResult,
  GeneratedDashboardToolResult,
  MetabaseQueryToolResult,
  PlotImageToolResult,
  PlanningProposal,
  PlanningStep,
  ThinkingStep,
  WebSourcesToolResult,
  WeatherToolResult,
} from '../../services/chat.service';
import { ThinkingPanel } from './ThinkingPanel';

interface ChatMessageProps {
  role: string;
  content: string;
  chatId?: string | null;
  attachments?: ChatAttachment[];
  weather?: WeatherToolResult;
  dashboard?: DashboardToolResult;
  generatedDashboard?: GeneratedDashboardToolResult;
  plotImage?: PlotImageToolResult;
  query?: MetabaseQueryToolResult;
  webSources?: WebSourcesToolResult;
  planningProposal?: PlanningProposal;
  onPlanConfirm?: (steps: PlanningStep[]) => void;
  onPlanDismiss?: () => void;
  steps?: ThinkingStep[];
  isStreaming?: boolean;
  canRegenerate?: boolean;
  isRegenerating?: boolean;
  onRegenerate?: () => void;
  canEdit?: boolean;
  onEdit?: (content: string) => void | Promise<void>;
}

const sanitizeSchema = {
  ...defaultSchema,
  tagNames: [...(defaultSchema.tagNames ?? []), 'u', 'ins'],
  attributes: {
    ...defaultSchema.attributes,
    code: [
      ...(defaultSchema.attributes?.code ?? []),
      ['className', /^language-/, 'hljs'],
    ],
  },
};

const csvLanguage: LanguageFn = () => ({
  name: 'CSV',
  case_insensitive: true,
  contains: [
    {
      className: 'string',
      begin: /"/,
      end: /"/,
      contains: [{ begin: /""/ }],
    },
    {
      className: 'number',
      begin: /(^|,)\s*-?\d+(?:\.\d+)?(?=\s*(?:,|$))/,
    },
    {
      className: 'punctuation',
      begin: /,/,
    },
  ],
});

const highlightLanguages = {
  ...common,
  csv: csvLanguage,
  powershell,
};

function normalizeCodeFences(content: string) {
  let normalized = content.replace(
    /(^|\n)(`{3,}|~{3,})([A-Za-z0-9_+.-]+)[ \t]+([^\n]+)/g,
    (_match, prefix: string, fence: string, language: string, code: string) => {
      const trimmedCode = code.trimEnd();

      if (trimmedCode.endsWith(fence)) {
        return `${prefix}${fence}${language}\n${trimmedCode.slice(0, -fence.length).trimEnd()}\n${fence}`;
      }

      return `${prefix}${fence}${language}\n${code}`;
    }
  );

  const fenceMatches = normalized.match(/(^|\n)(`{3,}|~{3,})/g);

  if (fenceMatches && fenceMatches.length % 2 !== 0) {
    const lastFence = fenceMatches[fenceMatches.length - 1].trim();
    normalized = `${normalized}\n${lastFence}`;
  }

  return normalized;
}

const CODE_SEGMENT = /(`{3,}[\s\S]*?`{3,}|~{3,}[\s\S]*?~{3,}|`[^`\n]*`)/;

// Converte os delimitadores \( \) e \[ \] para $$, reconhecido pelo remark-math,
// sem alterar trechos de código.
function normalizeMathDelimiters(content: string) {
  return content
    .split(CODE_SEGMENT)
    .map((segment, index) =>
      index % 2 === 1
        ? segment
        : segment
            .replace(/\\\[([\s\S]*?)\\\]/g, (_match, expression: string) =>
              `$$\n${expression.trim()}\n$$`
            )
            .replace(/\\\(([\s\S]+?)\\\)/g, (_match, expression: string) =>
              `$$${expression.trim()}$$`
            )
            .replace(/(?<!\$)\$(\\[^$\n]+?)\$(?!\$)/g, (_match, expression: string) =>
              `$$${expression.trim()}$$`
            )
    )
    .join('');
}

function normalizeMarkdown(content: string) {
  return normalizeMathDelimiters(normalizeCodeFences(content))
    .replace(
      /(^|\n)<a\s+name=["']?([^"'>\s]+)["']?\s*><\/a>\s*((?:🔴|🟢|🟡|🔵|⚫|⚪|📌|✅|❌|⚠️)?\s*[^\n]+)/gu,
      (_match, prefix: string, _anchor: string, title: string) =>
        `${prefix}## ${title.trim()}`
    )
    .replace(
      /(^|\n)\[\s*(\\begin\{(?:aligned|align|equation|gather|matrix|pmatrix|bmatrix)\}[\s\S]*?\\end\{(?:aligned|align|equation|gather|matrix|pmatrix|bmatrix)\})\s*\](?=\n|$)/g,
      (_match, prefix: string, expression: string) =>
        `${prefix}$$\n${expression}\n$$`
    );
}

export function ChatMessage({
  role,
  content,
  chatId,
  attachments = [],
  steps,
  isStreaming = false,
  weather,
  dashboard,
  generatedDashboard,
  plotImage,
  query,
  webSources,
  planningProposal,
  onPlanConfirm,
  onPlanDismiss,
  canRegenerate = false,
  isRegenerating = false,
  onRegenerate,
  canEdit = false,
  onEdit,
}: ChatMessageProps) {
  const { settings } = useAuth();
  const language = settings.language;
  const [copied, setCopied] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [draftContent, setDraftContent] = useState(content);
  const isUser = role === 'user';
  const isWaitingForAssistant =
    !isUser &&
    content.length === 0 &&
    !planningProposal &&
    !weather &&
    !dashboard &&
    !generatedDashboard &&
    !plotImage &&
    !query &&
    !webSources;
  const markdownContent = normalizeMarkdown(content);

  const handleCopy = async () => {
    if (!content) return;

    try {
      await navigator.clipboard.writeText(content);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = content;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }

    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  const startEditing = () => {
    setDraftContent(content);
    setIsEditing(true);
  };

  const cancelEditing = () => {
    setDraftContent(content);
    setIsEditing(false);
  };

  const saveEdit = async () => {
    const trimmed = draftContent.trim();
    if (!trimmed || trimmed === content.trim()) {
      setIsEditing(false);
      return;
    }

    await onEdit?.(trimmed);
    setIsEditing(false);
  };
  
  return (
    <div className={`chat-message-row ${isUser ? 'user' : 'assistant'}`}>
      <div className="chat-message-content">
        {!isUser && (
          <div className="avatar assistant-avatar">
            <Bot />
          </div>
        )}
        {isUser ? (
          <div className="user-message-stack">
            <div className={`message-bubble ${isEditing ? 'user-edit-bubble' : 'user-bubble'}`}>
              {isEditing ? (
                <div className="user-edit-form">
                  <textarea
                    className="user-edit-textarea"
                    value={draftContent}
                    onChange={event => setDraftContent(event.target.value)}
                    rows={Math.min(8, Math.max(2, draftContent.split('\n').length))}
                    autoFocus
                  />
                  <div className="user-edit-actions" aria-label={t(language, 'message.editActions')}>
                    <button
                      type="button"
                      className="user-edit-icon-btn"
                      onClick={cancelEditing}
                      title={t(language, 'message.cancelEdit')}
                    >
                      <X size={16} />
                    </button>
                    <button
                      type="button"
                      className="user-edit-icon-btn primary"
                      onClick={saveEdit}
                      disabled={!draftContent.trim()}
                      title={t(language, 'message.saveAndResend')}
                    >
                      <Check size={16} />
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <AttachmentList chatId={chatId} attachments={attachments} />
                  {content.trim() ? <div className="plain-message">{content}</div> : null}
                </>
              )}
            </div>
            {!isEditing && canEdit && (
              <div className="message-actions user-message-actions" aria-label={t(language, 'message.messageActions')}>
                <button
                  type="button"
                  className="message-action-btn user-hover-action"
                  onClick={startEditing}
                  title={t(language, 'message.editMessage')}
                >
                  <Pencil size={16} />
                  <span>{t(language, 'message.edit')}</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="message-bubble assistant-bubble">
            {isWaitingForAssistant ? (
            <div className="typing-dots">
              <span></span>
              <span></span>
              <span></span>
            </div>
          ) : (
            <>
              {planningProposal && (
                <PlanningCard
                  steps={planningProposal.steps}
                  onConfirm={onPlanConfirm ?? (() => {})}
                  onDismiss={onPlanDismiss ?? (() => {})}
                />
              )}
              <ThinkingPanel steps={steps ?? []} isStreaming={isStreaming} />
              {weather && <WeatherCard weather={weather} />}
              {dashboard && <DashboardCard dashboard={dashboard} />}
              {generatedDashboard && (
                <GeneratedArtifactsCard
                  artifact={generatedDashboard}
                  chatId={chatId}
                />
              )}
              {plotImage && <PlotImageCard plotImage={plotImage} chatId={chatId} />}
              {query && <MetabaseQueryCard query={query} />}

              <div className="markdown-body">
                <ReactMarkdown
                  components={{
                    table: ({ children }) => (
                      <div className="markdown-table-scroll">
                        <table>{children}</table>
                      </div>
                    ),
                  }}
                  rehypePlugins={[
                    rehypeRaw,
                    [rehypeSanitize, sanitizeSchema],
                    [rehypeKatex, { strict: false, throwOnError: false }],
                    [
                      rehypeHighlight,
                      {
                        aliases: {
                          csv: ['tsv'],
                          powershell: ['ps1', 'pwsh', 'posh'],
                        },
                        languages: highlightLanguages,
                      },
                    ],
                  ]}
                  remarkPlugins={[remarkGfm, [remarkMath, { singleDollarTextMath: false }]]}
                >
                  {markdownContent}
                </ReactMarkdown>
              </div>

              {webSources && <WebSourcesCard webSources={webSources} />}

              <div className="message-actions" aria-label={t(language, 'message.messageActions')}>
                <button
                  type="button"
                  className="message-action-btn"
                  onClick={handleCopy}
                  disabled={!content}
                  title={copied ? t(language, 'message.copied') : t(language, 'message.copyResponse')}
                >
                  {copied ? <Check size={16} /> : <Copy size={16} />}
                  <span>{copied ? t(language, 'message.copied') : t(language, 'message.copy')}</span>
                </button>

                <button
                  type="button"
                  className="message-action-btn"
                  onClick={onRegenerate}
                  disabled={!canRegenerate || isRegenerating}
                  title={t(language, 'message.redoResponse')}
                >
                  <RotateCcw size={16} />
                  <span>{isRegenerating ? t(language, 'message.redoing') : t(language, 'message.redo')}</span>
                </button>
              </div>
            </>
          )}
          </div>
        )}
      </div>
    </div>
  );
}
