import { ExternalLink, Globe2 } from 'lucide-react';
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
  if (webSources.sources.length === 0) return null;

  return (
    <section className="web-sources-card" aria-label={t(language, 'webSources.ariaLabel')}>
      <header className="web-sources-card-header">
        <div className="web-sources-card-title">
          <Globe2 size={18} />
          <div>
            <h3>{t(language, 'webSources.title')}</h3>
            <p>{webSources.message}</p>
          </div>
        </div>
      </header>

      <ol className="web-sources-list">
        {webSources.sources.slice(0, 5).map((source, index) => (
          <li key={`${source.url}-${index}`} className="web-source-item">
            <a href={source.url} target="_blank" rel="noreferrer">
              <span>{source.title}</span>
              <ExternalLink size={14} />
            </a>
            <div className="web-source-meta">
              {getDisplayHost(source)}
              {source.publishedAt && <span>{source.publishedAt}</span>}
            </div>
            {source.snippet && <p>{source.snippet}</p>}
          </li>
        ))}
      </ol>
    </section>
  );
}
