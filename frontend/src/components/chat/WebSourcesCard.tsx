import { useState } from 'react';
import { ChevronDown, ExternalLink, Globe2 } from 'lucide-react';
import type { WebSourcesToolResult } from '../../services/chat.service';
import { useAuth } from '../../contexts/AuthContext';
import { t } from '../../i18n';
import './WebSourcesCard.css';

type WebSourcesCardProps = {
  webSources: WebSourcesToolResult;
};

function getDisplayHost(source: { source?: string; url: string }) {
  if (source.source) return source.source;
  try {
    return new URL(source.url).hostname.replace(/^www\./, '');
  } catch {
    return source.url;
  }
}

export function WebSourcesCard({ webSources }: WebSourcesCardProps) {
  const { settings } = useAuth();
  const language = settings.language;
  const [open, setOpen] = useState(false);

  const sources = webSources.sources.slice(0, 5);
  if (sources.length === 0) return null;

  return (
    <section className={`web-sources-card${open ? ' open' : ''}`}>
      <button
        className="web-sources-toggle"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
      >
        <div className="web-sources-toggle-left">
          <Globe2 size={14} className="web-sources-globe" />
          <span className="web-sources-label">{t(language, 'webSources.title')}</span>
          <span className="web-sources-count">{sources.length}</span>
        </div>
        <ChevronDown size={14} className="web-sources-chevron" />
      </button>

      {open && (
        <ol className="web-sources-list" aria-label={t(language, 'webSources.ariaLabel')}>
          {sources.map((source, index) => (
            <li key={`${source.url}-${index}`} className="web-source-item">
              <a href={source.url} target="_blank" rel="noreferrer">
                <span className="web-source-title">{source.title}</span>
                <ExternalLink size={12} className="web-source-ext" />
              </a>
              <div className="web-source-meta">
                <span className="web-source-host">{getDisplayHost(source)}</span>
                {source.publishedAt && <span>{source.publishedAt}</span>}
              </div>
              {source.snippet && <p className="web-source-snippet">{source.snippet}</p>}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
