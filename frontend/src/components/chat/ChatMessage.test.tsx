import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ChatMessage } from './ChatMessage';
import type { PlanningProposal } from '../../services/chat.service';

vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ settings: { language: 'pt-BR' } }),
}));

const PROPOSAL: PlanningProposal = {
  isPlanning: true,
  steps: [
    { id: 's1', title: 'Etapa 1', description: 'Desc 1', enabled: true },
    { id: 's2', title: 'Etapa 2', description: 'Desc 2', enabled: true },
  ],
};

describe('ChatMessage — planning card visibility', () => {
  it('shows planning card when content is empty and planningProposal is set', () => {
    // Regression: isWaitingForAssistant was true when content="" even with a planningProposal,
    // causing the typing-dots spinner to render instead of the PlanningCard.
    render(
      <ChatMessage
        role="assistant"
        content=""
        planningProposal={PROPOSAL}
        onPlanConfirm={vi.fn()}
        onPlanDismiss={vi.fn()}
      />
    );

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByText('Etapa 1')).toBeInTheDocument();
    expect(screen.getByText('Etapa 2')).toBeInTheDocument();
  });

  it('shows typing-dots when content is empty and no special props are set', () => {
    const { container } = render(
      <ChatMessage role="assistant" content="" />
    );

    expect(container.querySelector('.typing-dots')).toBeInTheDocument();
    expect(screen.queryByText('Etapa 1')).not.toBeInTheDocument();
  });

  it('shows content when content is non-empty (no typing-dots)', () => {
    const { container } = render(
      <ChatMessage role="assistant" content="Olá, posso ajudar!" />
    );

    expect(container.querySelector('.typing-dots')).not.toBeInTheDocument();
    expect(screen.getByText('Olá, posso ajudar!')).toBeInTheDocument();
  });
});

describe('ChatMessage — fórmulas', () => {
  it('renders parenthesis and bracket delimited formulas with KaTeX', () => {
    const { container } = render(
      <ChatMessage role="assistant" content={'Tempo: \\(O(\\log_2 n)\\).\n\n\\[ a^2 + b^2 \\]'} />
    );

    expect(container.querySelectorAll('.katex')).toHaveLength(2);
    expect(container.querySelectorAll('.katex-display')).toHaveLength(1);
  });

  it('keeps math delimiters untouched inside code', () => {
    const { container } = render(
      <ChatMessage role="assistant" content={'Use `\\(x\\)` assim:\n\n```text\n\\(y\\)\n```'} />
    );

    expect(container.querySelector('.katex')).not.toBeInTheDocument();
    expect(container.textContent).toContain('\\(x\\)');
    expect(container.textContent).toContain('\\(y\\)');
  });
});
