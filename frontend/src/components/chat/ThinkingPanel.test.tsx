import '@testing-library/jest-dom/vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ThinkingPanel } from './ThinkingPanel';
import type { ThinkingStep } from '../../services/chat.service';

// ─── Fixtures ───────────────────────────────────────────────────────────────

const runningStep: ThinkingStep = {
  toolCallId: 'tc-1',
  toolName: 'web_search',
  status: 'running',
  startedAt: Date.now(),
};

const doneStep: ThinkingStep = {
  toolCallId: 'tc-2',
  toolName: 'generate_plot',
  status: 'done',
  startedAt: Date.now() - 800,
  duration: 800,
};

const errorStep: ThinkingStep = {
  toolCallId: 'tc-3',
  toolName: 'get_weather',
  status: 'error',
  startedAt: Date.now() - 200,
  duration: 200,
};

// ─── T2: Chip colapsado ───────────────────────────────────────────────────

describe('ThinkingPanel — chip colapsado (T2)', () => {
  it('should not render anything when steps array is empty', () => {
    const { container } = render(<ThinkingPanel steps={[]} isStreaming={false} />);
    expect(container.firstChild).toBeNull();
  });

  it('should render a compact chip with tool names when collapsed and not streaming', () => {
    render(<ThinkingPanel steps={[doneStep]} isStreaming={false} />);
    // O chip deve conter o nome ou label da tool
    expect(screen.getByText(/generate_plot|Gerando gráfico/i)).toBeInTheDocument();
  });

  it('should show total duration in the chip when all steps are done', () => {
    const steps: ThinkingStep[] = [
      { ...doneStep, toolCallId: 'a', duration: 1200 },
      { ...doneStep, toolCallId: 'b', duration: 800 },
    ];
    render(<ThinkingPanel steps={steps} isStreaming={false} />);
    // Total = 2000ms = 2.0s
    expect(screen.getByText(/2\.0s/)).toBeInTheDocument();
  });

  it('should show expand indicator (arrow or chevron) in the chip', () => {
    render(<ThinkingPanel steps={[doneStep]} isStreaming={false} />);
    // Deve haver um elemento interativo que indica expansão
    const toggle = screen.getByRole('button');
    expect(toggle).toBeInTheDocument();
  });

  it('should start collapsed (not showing the step list) when isStreaming is false', () => {
    render(<ThinkingPanel steps={[doneStep]} isStreaming={false} />);
    // A lista de steps não deve estar visível por padrão
    expect(screen.queryByRole('list')).toBeNull();
  });
});

// ─── T3: Lista expandida ─────────────────────────────────────────────────

describe('ThinkingPanel — lista expandida (T3)', () => {
  it('should render step list when user clicks the toggle button', () => {
    render(<ThinkingPanel steps={[doneStep]} isStreaming={false} />);
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByRole('list')).toBeInTheDocument();
  });

  it('should collapse the list when user clicks the toggle button again', () => {
    render(<ThinkingPanel steps={[doneStep]} isStreaming={false} />);
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByRole('list')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button'));
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('should show a spinner/loading indicator for a running step', () => {
    render(<ThinkingPanel steps={[runningStep]} isStreaming={true} />);
    // Painel expandido durante streaming — spinner deve estar visível
    const spinner = screen.getByRole('status');
    expect(spinner).toBeInTheDocument();
  });

  it('should show a success indicator for a done step', () => {
    render(<ThinkingPanel steps={[doneStep]} isStreaming={false} />);
    fireEvent.click(screen.getByRole('button'));
    // Deve haver um ícone/elemento indicando sucesso para o step done
    expect(screen.getByLabelText(/concluído|done|sucesso/i)).toBeInTheDocument();
  });

  it('should show an error indicator for an error step', () => {
    render(<ThinkingPanel steps={[errorStep]} isStreaming={false} />);
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByLabelText(/erro|error/i)).toBeInTheDocument();
  });

  it('should show duration in seconds for a done step', () => {
    render(<ThinkingPanel steps={[doneStep]} isStreaming={false} />);
    fireEvent.click(screen.getByRole('button'));
    // 800ms = 0.8s
    expect(screen.getByText(/0\.8s/)).toBeInTheDocument();
  });

  it('should show the correct emoji and label for web_search', () => {
    const step: ThinkingStep = { ...doneStep, toolCallId: 'x', toolName: 'web_search' };
    render(<ThinkingPanel steps={[step]} isStreaming={false} />);
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByText(/🔍/)).toBeInTheDocument();
    expect(screen.getByText(/Pesquisando na web/i)).toBeInTheDocument();
  });

  it('should show the correct emoji and label for generate_plot', () => {
    const step: ThinkingStep = { ...doneStep, toolCallId: 'x', toolName: 'generate_plot' };
    render(<ThinkingPanel steps={[step]} isStreaming={false} />);
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByText(/📊/)).toBeInTheDocument();
    expect(screen.getByText(/Gerando gráfico/i)).toBeInTheDocument();
  });

  it('should fall back to robot emoji and generic label for an unknown tool', () => {
    const step: ThinkingStep = { ...doneStep, toolCallId: 'x', toolName: 'my_custom_tool' };
    render(<ThinkingPanel steps={[step]} isStreaming={false} />);
    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByText(/🤖/)).toBeInTheDocument();
    expect(screen.getByText(/Executando ferramenta/i)).toBeInTheDocument();
  });
});

// ─── T4: Comportamento de streaming ──────────────────────────────────────

describe('ThinkingPanel — comportamento de streaming (T4)', () => {
  it('should be expanded when isStreaming is true', () => {
    render(<ThinkingPanel steps={[runningStep]} isStreaming={true} />);
    expect(screen.getByRole('list')).toBeInTheDocument();
  });

  it('should not show a toggle button while streaming is active', () => {
    render(<ThinkingPanel steps={[runningStep]} isStreaming={true} />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('should collapse automatically when isStreaming changes from true to false', async () => {
    const { rerender } = render(
      <ThinkingPanel steps={[doneStep]} isStreaming={true} />
    );
    // Expandido durante streaming
    expect(screen.getByRole('list')).toBeInTheDocument();

    // Streaming termina
    rerender(<ThinkingPanel steps={[doneStep]} isStreaming={false} />);

    // Deve colapsar
    expect(screen.queryByRole('list')).toBeNull();
    // Botão de toggle aparece
    expect(screen.getByRole('button')).toBeInTheDocument();
  });
});
