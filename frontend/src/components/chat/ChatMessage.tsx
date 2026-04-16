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
import { Bot } from 'lucide-react';

interface ChatMessageProps {
  role: string;
  content: string;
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

function normalizeMarkdown(content: string) {
  return normalizeCodeFences(content)
    .replace(
      /(^|\n)<a\s+name=["']?([^"'>\s]+)["']?\s*><\/a>\s*((?:🔴|🟢|🟡|🔵|⚫|⚪|📌|✅|❌|⚠️)?\s*[^\n]+)/gu,
      (_match, prefix: string, _anchor: string, title: string) =>
        `${prefix}## ${title.trim()}`
    )
    .replace(/\\\[([\s\S]*?)\\\]/g, (_match, expression: string) =>
      `$$\n${expression.trim()}\n$$`
    )
    .replace(/\\\(([\s\S]*?)\\\)/g, (_match, expression: string) =>
      `$${expression.trim()}$`
    )
    .replace(
      /(^|\n)\[\s*(\\begin\{(?:aligned|align|equation|gather|matrix|pmatrix|bmatrix)\}[\s\S]*?\\end\{(?:aligned|align|equation|gather|matrix|pmatrix|bmatrix)\})\s*\](?=\n|$)/g,
      (_match, prefix: string, expression: string) =>
        `${prefix}$$\n${expression}\n$$`
    );
}

export function ChatMessage({ role, content }: ChatMessageProps) {
  const isUser = role === 'user';
  const isWaitingForAssistant = !isUser && content.length === 0;
  const markdownContent = normalizeMarkdown(content);
  
  return (
    <div className={`chat-message-row ${isUser ? 'user' : 'assistant'}`}>
      <div className="chat-message-content">
        {!isUser && (
          <div className="avatar assistant-avatar">
            <Bot />
          </div>
        )}
        <div className={`message-bubble ${isUser ? 'user-bubble' : 'assistant-bubble'}`}>
          {isWaitingForAssistant ? (
            <div className="typing-dots">
              <span></span>
              <span></span>
              <span></span>
            </div>
          ) : isUser ? (
            <div className="plain-message">{content}</div>
          ) : (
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
                remarkPlugins={[remarkGfm, remarkMath]}
              >
                {markdownContent}
              </ReactMarkdown>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
