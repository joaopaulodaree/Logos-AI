import { useEffect, useState } from 'react';
import type { ThinkingStep } from '../../services/chat.service';
import './ThinkingPanel.css';

// ─── Mapeamento de tools ───────────────────────────────────────────────────

const TOOL_CONFIG: Record<string, { emoji: string; label: string }> = {
  // Lifecycle steps (synthetic)
  __thinking__:         { emoji: '🧠', label: 'Pensando...' },
  __writing__:          { emoji: '✍️', label: 'Montando a resposta' },
  // Tool steps
  web_search:           { emoji: '🔍', label: 'Pesquisando na web' },
  web_extract:          { emoji: '🌐', label: 'Acessando página' },
  generate_plot:        { emoji: '📊', label: 'Gerando gráfico' },
  get_weather:          { emoji: '🌤️', label: 'Consultando clima' },
  image_search:         { emoji: '🖼️', label: 'Analisando imagem' },
  analyze_plot:         { emoji: '🔬', label: 'Analisando gráfico' },
  analyze_stock_chart:  { emoji: '📈', label: 'Analisando mercado' },
  open_browser:         { emoji: '🌐', label: 'Abrindo página' },
  generate_dashboard:   { emoji: '📋', label: 'Gerando dashboard' },
  search_metabase:      { emoji: '🗄️', label: 'Consultando Metabase' },
  list_dashboards:      { emoji: '🗄️', label: 'Consultando Metabase' },
  list_cards:           { emoji: '🗄️', label: 'Consultando Metabase' },
  preview_metabase_query: { emoji: '🗄️', label: 'Consultando Metabase' },
  analyze_spreadsheet:  { emoji: '📑', label: 'Analisando planilha' },
};

const FALLBACK_CONFIG = { emoji: '🤖', label: 'Executando ferramenta' };

function isLifecycleStep(step: ThinkingStep): boolean {
  return step.toolName.startsWith('__');
}

function getToolConfig(toolName: string) {
  return TOOL_CONFIG[toolName] ?? FALLBACK_CONFIG;
}

// ─── Helpers ──────────────────────────────────────────────────────────────

function formatDuration(ms: number): string {
  if (ms < 100) return '< 0.1s';
  return `${(ms / 1000).toFixed(1)}s`;
}

function totalDuration(steps: ThinkingStep[]): number {
  return steps.reduce((sum, s) => sum + (s.duration ?? 0), 0);
}

// ─── Sub-componentes ──────────────────────────────────────────────────────

function StepStatusIcon({ status }: { status: ThinkingStep['status'] }) {
  if (status === 'running') {
    return (
      <span
        role="status"
        aria-label="em execução"
        className="thinking-panel__spinner"
      >
        ⏳
      </span>
    );
  }
  if (status === 'done') {
    return (
      <span aria-label="concluído" className="thinking-panel__status-icon">
        ✅
      </span>
    );
  }
  return (
    <span aria-label="erro" className="thinking-panel__status-icon">
      ❌
    </span>
  );
}

function StepRow({ step }: { step: ThinkingStep }) {
  const { emoji, label } = getToolConfig(step.toolName);
  return (
    <li className="thinking-panel__step">
      <span className="thinking-panel__step-emoji">{emoji}</span>
      <span className="thinking-panel__step-label">{label}</span>
      <span className="thinking-panel__step-right">
        {step.duration !== undefined && (
          <span className="thinking-panel__step-duration">
            {formatDuration(step.duration)}
          </span>
        )}
        <StepStatusIcon status={step.status} />
      </span>
    </li>
  );
}

// ─── Componente principal ─────────────────────────────────────────────────

interface ThinkingPanelProps {
  steps: ThinkingStep[];
  isStreaming: boolean;
}

export function ThinkingPanel({ steps, isStreaming }: ThinkingPanelProps) {
  const [expanded, setExpanded] = useState(false);

  // Colapsa automaticamente quando o streaming termina
  useEffect(() => {
    if (!isStreaming) {
      setExpanded(false);
    }
  }, [isStreaming]);

  if (steps.length === 0) return null;

  const toolSteps = steps.filter(s => !isLifecycleStep(s));

  // Após o streaming, só mostra o painel se houve tool calls de verdade
  if (!isStreaming && toolSteps.length === 0) return null;

  const showList = isStreaming || expanded;

  // Chip compacto: apenas tool steps (lifecycle já está implícito em "Logos pensou")
  const uniqueTools = Array.from(
    new Map(toolSteps.map(s => [s.toolName, s])).values()
  );
  const total = totalDuration(toolSteps);

  // Lista expandida: todos os steps ordenados por startedAt
  const sortedSteps = [...steps].sort((a, b) => a.startedAt - b.startedAt);

  return (
    <div className="thinking-panel">
      {/* Cabeçalho: chip compacto + botão toggle (só quando não está streamando) */}
      {!isStreaming && (
        <button
          type="button"
          className="thinking-panel__chip"
          onClick={() => setExpanded(prev => !prev)}
          aria-expanded={expanded}
        >
          <span className="thinking-panel__chip-brain">🧠 Logos pensou</span>
          {!expanded && (
            <>
              <span className="thinking-panel__chip-tools">
                {uniqueTools.map(s => {
                  const { emoji } = getToolConfig(s.toolName);
                  return (
                    <span key={s.toolName} className="thinking-panel__chip-tool">
                      {emoji} {s.toolName}
                    </span>
                  );
                })}
              </span>
              {total > 0 && (
                <span className="thinking-panel__chip-total">
                  {formatDuration(total)}
                </span>
              )}
            </>
          )}
          <span className="thinking-panel__chip-arrow">›</span>
        </button>
      )}

      {/* Header durante streaming: sem botão */}
      {isStreaming && (
        <div className="thinking-panel__streaming-header">
          🧠 O que o Logos está fazendo
        </div>
      )}

      {/* Lista de steps */}
      {showList && (
        <ul className="thinking-panel__list" role="list">
          {sortedSteps.map(step => (
            <StepRow key={step.toolCallId} step={step} />
          ))}
        </ul>
      )}
    </div>
  );
}
