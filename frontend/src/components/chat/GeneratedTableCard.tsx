import { useState } from 'react';
import type {
  GeneratedDashboardTableBlock,
  GeneratedDashboardValue,
} from '../../services/chat.service';
import { DashboardFilterBar, type DashboardFilterState } from './DashboardFilterBar';
import { formatGeneratedValue } from './GeneratedVisualization.shared';
import './GeneratedTableCard.css';

type GeneratedTableCardProps = {
  block: GeneratedDashboardTableBlock;
};

function valueKey(value: GeneratedDashboardValue) {
  return Array.isArray(value) ? value.join('|') : String(value ?? '');
}

function compareValues(left: GeneratedDashboardValue, right: GeneratedDashboardValue) {
  if (typeof left === 'number' && typeof right === 'number') {
    return left - right;
  }

  return String(left ?? '').localeCompare(String(right ?? ''), 'pt-BR');
}

export function GeneratedTableCard({ block }: GeneratedTableCardProps) {
  const render = block.render;
  const [filters, setFilters] = useState<DashboardFilterState>({});
  const [sort, setSort] = useState(
    render?.defaultSort ?? {
      column: render?.columns[0]?.key ?? '',
      direction: 'asc' as const,
    }
  );

  if (!render) return null;

  const filteredRows = render.rows.filter((row) =>
    (render.filters ?? []).every((filter) => {
      const selected = filters[filter.id];
      if (!selected || selected.length === 0) return true;
      return selected.includes(valueKey(row[filter.column] ?? null));
    })
  );

  const sortedRows = [...filteredRows].sort((left, right) => {
    const result = compareValues(left[sort.column] ?? null, right[sort.column] ?? null);
    return sort.direction === 'asc' ? result : -result;
  });

  return (
    <section className="generated-table-card">
      <header className="generated-table-card-header">
        <div>
          <h4>{block.title ?? 'Tabela'}</h4>
          {block.description ? <p>{block.description}</p> : null}
        </div>
      </header>

      <DashboardFilterBar
        filters={render.filters ?? []}
        value={filters}
        onChange={setFilters}
      />

      {sortedRows.length > 0 ? (
        <div className="generated-table-wrap">
          <table className="generated-table">
            <thead>
              <tr>
                {render.columns.map((column) => (
                  <th key={column.key}>
                    <button
                      type="button"
                      className="generated-table-sort"
                      onClick={() =>
                        setSort((current) => ({
                          column: column.key,
                          direction:
                            current.column === column.key && current.direction === 'asc'
                              ? 'desc'
                              : 'asc',
                        }))
                      }
                    >
                      <span>{column.label}</span>
                      {sort.column === column.key ? (
                        <span>{sort.direction === 'asc' ? '↑' : '↓'}</span>
                      ) : null}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sortedRows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {render.columns.map((column) => (
                    <td key={column.key}>
                      {formatGeneratedValue(row[column.key] ?? null, column.format)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="generated-table-empty">
          {render.emptyState ?? 'Nenhuma linha encontrada com os filtros atuais.'}
        </div>
      )}

      {render.summary ? <footer className="generated-table-summary">{render.summary}</footer> : null}
    </section>
  );
}
