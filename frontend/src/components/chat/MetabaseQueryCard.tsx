import { Table2 } from 'lucide-react';
import type { MetabaseQueryToolResult } from '../../services/chat.service';
import { useAuth } from '../../contexts/AuthContext';
import { t } from '../../i18n';
import './MetabaseQueryCard.css';

type MetabaseQueryCardProps = {
  query: MetabaseQueryToolResult;
};

function formatCell(value: unknown) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

export function MetabaseQueryCard({ query }: MetabaseQueryCardProps) {
  const { settings } = useAuth();
  const language = settings.language;
  const rows = query.rows ?? [];
  const columns = rows.length > 0 ? Object.keys(rows[0] ?? {}) : [];

  return (
    <section className="metabase-query-card" aria-label={t(language, 'metabaseQuery.ariaLabel')}>
      <header className="metabase-query-card-header">
        <div className="metabase-query-card-title">
          <Table2 size={18} />
          <div>
            <h3>{t(language, 'metabaseQuery.title')}</h3>
            <p>{query.message}</p>
          </div>
        </div>
      </header>

      {rows.length > 0 && columns.length > 0 ? (
        <div className="metabase-query-table-wrap">
          <table className="metabase-query-table">
            <thead>
              <tr>
                {columns.map((column) => (
                  <th key={column}>{column}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 25).map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {columns.map((column) => (
                    <td key={column}>{formatCell(row[column])}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="metabase-query-empty">{query.message}</div>
      )}
    </section>
  );
}
