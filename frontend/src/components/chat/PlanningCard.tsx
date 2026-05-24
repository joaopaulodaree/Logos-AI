import { useState } from 'react';
import { Pencil } from 'lucide-react';
import './PlanningCard.css';
import type { PlanningStep } from '../../services/chat.service';

interface PlanningCardProps {
  steps: PlanningStep[];
  onConfirm: (confirmedSteps: PlanningStep[]) => void;
  onDismiss: () => void;
}

export function PlanningCard({ steps: initialSteps, onConfirm, onDismiss }: PlanningCardProps) {
  const [localSteps, setLocalSteps] = useState<PlanningStep[]>(initialSteps);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');

  const toggleStep = (id: string) => {
    setLocalSteps(prev =>
      prev.map(s => (s.id === id ? { ...s, enabled: !s.enabled } : s)),
    );
  };

  const startEditing = (step: PlanningStep) => {
    setEditingId(step.id);
    setEditingTitle(step.title);
  };

  const commitEdit = (id: string) => {
    const trimmed = editingTitle.trim();
    if (trimmed) {
      setLocalSteps(prev => prev.map(s => (s.id === id ? { ...s, title: trimmed } : s)));
    }
    setEditingId(null);
    setEditingTitle('');
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditingTitle('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, id: string) => {
    if (e.key === 'Enter') commitEdit(id);
    if (e.key === 'Escape') cancelEdit();
  };

  const handleBlur = (id: string) => {
    commitEdit(id);
  };

  return (
    <div className="planning-card">
      <p className="planning-card-title">Etapas propostas</p>
      <ul className="planning-steps">
        {localSteps.map(step => (
          <li
            key={step.id}
            className={`planning-step${step.enabled ? '' : ' disabled'}`}
          >
            <input
              type="checkbox"
              className="planning-step-checkbox"
              checked={step.enabled}
              onChange={() => toggleStep(step.id)}
              aria-label={step.title}
            />
            {editingId === step.id ? (
              <input
                className="planning-step-edit-input"
                value={editingTitle}
                onChange={e => setEditingTitle(e.target.value)}
                onKeyDown={e => handleKeyDown(e, step.id)}
                onBlur={() => handleBlur(step.id)}
                autoFocus
              />
            ) : (
              <span className="planning-step-title">{step.title}</span>
            )}
            {editingId !== step.id && (
              <button
                type="button"
                className="planning-step-edit-btn"
                aria-label={`Editar ${step.title}`}
                onClick={() => startEditing(step)}
              >
                <Pencil size={14} />
              </button>
            )}
          </li>
        ))}
      </ul>
      <div className="planning-card-actions">
        <button
          type="button"
          className="planning-card-confirm-btn"
          aria-label="Confirmar plano"
          onClick={() => onConfirm(localSteps)}
        >
          Confirmar plano
        </button>
        <button
          type="button"
          className="planning-card-dismiss-btn"
          aria-label="Ignorar"
          onClick={onDismiss}
        >
          Ignorar
        </button>
      </div>
    </div>
  );
}
