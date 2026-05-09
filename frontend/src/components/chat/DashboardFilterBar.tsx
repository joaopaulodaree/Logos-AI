import type { GeneratedDashboardFilter, GeneratedDashboardValue } from '../../services/chat.service';
import './DashboardFilterBar.css';

export type DashboardFilterState = Record<string, string[]>;

type DashboardFilterBarProps = {
  filters: GeneratedDashboardFilter[];
  value: DashboardFilterState;
  onChange: (next: DashboardFilterState) => void;
};

function toOptionValue(value: GeneratedDashboardValue) {
  return Array.isArray(value) ? value.join(',') : String(value ?? '');
}

export function DashboardFilterBar({
  filters,
  value,
  onChange,
}: DashboardFilterBarProps) {
  if (filters.length === 0) return null;

  return (
    <div className="dashboard-filter-bar">
      {filters.map((filter) => {
        const selected = value[filter.id] ?? [];
        const options = filter.options ?? [];

        return (
          <label key={filter.id} className="dashboard-filter-field">
            <span>{filter.label}</span>
            <select
              value={selected[0] ?? ''}
              onChange={(event) => {
                const nextValue = event.target.value;
                onChange({
                  ...value,
                  [filter.id]: nextValue ? [nextValue] : [],
                });
              }}
            >
              <option value="">Todos</option>
              {options.map((option) => {
                const optionValue = toOptionValue(option.value);
                return (
                  <option key={`${filter.id}-${optionValue}`} value={optionValue}>
                    {option.label}
                  </option>
                );
              })}
            </select>
          </label>
        );
      })}
    </div>
  );
}
