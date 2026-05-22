import { useEffect, type KeyboardEvent } from 'react';
import { Plus } from 'lucide-react';
import type { PromptTemplate } from '../../hooks/usePromptTemplates';
import './TemplateDropdown.css';

interface TemplateDropdownProps {
  templates: PromptTemplate[];
  filter: string;
  onSelect: (template: PromptTemplate) => void;
  onClose: () => void;
}

export function TemplateDropdown({ templates, filter, onSelect, onClose }: TemplateDropdownProps) {
  const filtered = filter
    ? templates.filter((t) => t.name.toLowerCase().includes(filter.toLowerCase()))
    : templates;

  useEffect(() => {
    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') onClose();
  };

  return (
    <div className="template-dropdown" role="listbox" onKeyDown={handleKeyDown} tabIndex={-1}>
      {filtered.length > 0 ? (
        filtered.map((tpl) => (
          <button
            key={tpl.id}
            type="button"
            role="option"
            className="template-dropdown-item"
            onClick={() => onSelect(tpl)}
          >
            <span className="template-dropdown-name">/{tpl.name}</span>
            <span className="template-dropdown-title">{tpl.title}</span>
            {tpl.is_default && <span className="template-dropdown-badge">padrão</span>}
          </button>
        ))
      ) : (
        <div className="template-dropdown-empty">Nenhum template encontrado</div>
      )}

      <button
        type="button"
        className="template-dropdown-new"
        onClick={() => window.open('/settings?tab=templates', '_blank')}
      >
        <Plus size={14} />
        Novo template
      </button>
    </div>
  );
}
