import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { PlanningCard } from './PlanningCard';
import type { PlanningStep } from '../../services/chat.service';

const makeSteps = (n = 3): PlanningStep[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `step-${i + 1}`,
    title: `Etapa ${i + 1}`,
    description: `Descrição da etapa ${i + 1}`,
    enabled: true,
  }));

describe('PlanningCard', () => {
  it('renders list of steps with checkboxes checked by default', () => {
    render(<PlanningCard steps={makeSteps(3)} onConfirm={vi.fn()} onDismiss={vi.fn()} />);

    const checkboxes = screen.getAllByRole('checkbox');
    expect(checkboxes).toHaveLength(3);
    checkboxes.forEach(cb => expect(cb).toBeChecked());
    expect(screen.getByText('Etapa 1')).toBeInTheDocument();
    expect(screen.getByText('Etapa 2')).toBeInTheDocument();
    expect(screen.getByText('Etapa 3')).toBeInTheDocument();
  });

  it('unchecking a step marks it as disabled visually', () => {
    render(<PlanningCard steps={makeSteps(2)} onConfirm={vi.fn()} onDismiss={vi.fn()} />);

    const checkboxes = screen.getAllByRole('checkbox');
    fireEvent.click(checkboxes[0]);

    expect(checkboxes[0]).not.toBeChecked();
    // step row should carry disabled class
    const stepRow = checkboxes[0].closest('.planning-step');
    expect(stepRow).toHaveClass('disabled');
  });

  it('clicking pencil icon shows inline input with current title', () => {
    render(<PlanningCard steps={makeSteps(1)} onConfirm={vi.fn()} onDismiss={vi.fn()} />);

    const pencilBtn = screen.getByRole('button', { name: /editar etapa 1/i });
    fireEvent.click(pencilBtn);

    const input = screen.getByDisplayValue('Etapa 1');
    expect(input).toBeInTheDocument();
    expect(input.tagName).toBe('INPUT');
  });

  it('pressing Enter on inline input saves the new title', () => {
    render(<PlanningCard steps={makeSteps(1)} onConfirm={vi.fn()} onDismiss={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: /editar etapa 1/i }));
    const input = screen.getByDisplayValue('Etapa 1');
    fireEvent.change(input, { target: { value: 'Novo título' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(screen.getByText('Novo título')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('pressing Escape reverts inline edit to previous title', () => {
    render(<PlanningCard steps={makeSteps(1)} onConfirm={vi.fn()} onDismiss={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: /editar etapa 1/i }));
    const input = screen.getByDisplayValue('Etapa 1');
    fireEvent.change(input, { target: { value: 'Título cancelado' } });
    fireEvent.keyDown(input, { key: 'Escape' });

    expect(screen.getByText('Etapa 1')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('blurring with empty title reverts to previous value', () => {
    render(<PlanningCard steps={makeSteps(1)} onConfirm={vi.fn()} onDismiss={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: /editar etapa 1/i }));
    const input = screen.getByDisplayValue('Etapa 1');
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.blur(input);

    expect(screen.getByText('Etapa 1')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('clicking confirm calls onConfirm with current step state', () => {
    const onConfirm = vi.fn();
    render(<PlanningCard steps={makeSteps(2)} onConfirm={onConfirm} onDismiss={vi.fn()} />);

    // uncheck the first step
    fireEvent.click(screen.getAllByRole('checkbox')[0]);
    fireEvent.click(screen.getByRole('button', { name: /confirmar plano/i }));

    expect(onConfirm).toHaveBeenCalledOnce();
    const called: PlanningStep[] = onConfirm.mock.calls[0][0];
    expect(called[0].enabled).toBe(false);
    expect(called[1].enabled).toBe(true);
  });

  it('clicking dismiss calls onDismiss', () => {
    const onDismiss = vi.fn();
    render(<PlanningCard steps={makeSteps(1)} onConfirm={vi.fn()} onDismiss={onDismiss} />);

    fireEvent.click(screen.getByRole('button', { name: /ignorar/i }));

    expect(onDismiss).toHaveBeenCalledOnce();
  });
});
