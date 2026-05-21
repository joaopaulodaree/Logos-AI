import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

import { TemplateDropdown } from './TemplateDropdown';
import type { PromptTemplate } from '../../hooks/usePromptTemplates';

const TEMPLATES: PromptTemplate[] = [
  { id: '1', name: 'analisar-csv', title: 'Analisar CSV', content: 'Analise {arquivo}.', variables: ['arquivo'], is_default: true },
  { id: '2', name: 'resumir-pdf', title: 'Resumir PDF', content: 'Resuma {documento}.', variables: ['documento'], is_default: true },
  { id: '3', name: 'traduzir', title: 'Traduzir texto', content: 'Traduza para {idioma}.', variables: ['idioma'], is_default: true },
];

describe('TemplateDropdown', () => {
  it('renders all templates when filter is empty', () => {
    render(<TemplateDropdown templates={TEMPLATES} filter="" onSelect={vi.fn()} onClose={vi.fn()} />);

    expect(screen.getByText('Analisar CSV')).toBeInTheDocument();
    expect(screen.getByText('Resumir PDF')).toBeInTheDocument();
    expect(screen.getByText('Traduzir texto')).toBeInTheDocument();
  });

  it('filters templates by name slug when filter is provided', () => {
    render(<TemplateDropdown templates={TEMPLATES} filter="anal" onSelect={vi.fn()} onClose={vi.fn()} />);

    expect(screen.getByText('Analisar CSV')).toBeInTheDocument();
    expect(screen.queryByText('Resumir PDF')).not.toBeInTheDocument();
    expect(screen.queryByText('Traduzir texto')).not.toBeInTheDocument();
  });

  it('is case-insensitive when filtering', () => {
    render(<TemplateDropdown templates={TEMPLATES} filter="ANAL" onSelect={vi.fn()} onClose={vi.fn()} />);

    expect(screen.getByText('Analisar CSV')).toBeInTheDocument();
  });

  it('shows no-match message and "new template" link when filter matches nothing', () => {
    render(<TemplateDropdown templates={TEMPLATES} filter="xyz" onSelect={vi.fn()} onClose={vi.fn()} />);

    expect(screen.queryByText('Analisar CSV')).not.toBeInTheDocument();
    expect(screen.getByText('Nenhum template encontrado')).toBeInTheDocument();
    expect(screen.getByText(/novo template/i)).toBeInTheDocument();
  });

  it('shows empty-state message and settings link when there are no templates', () => {
    render(<TemplateDropdown templates={[]} filter="" onSelect={vi.fn()} onClose={vi.fn()} />);

    expect(screen.getByText('Nenhum template encontrado')).toBeInTheDocument();
    expect(screen.getByText(/novo template/i)).toBeInTheDocument();
  });

  it('calls onSelect with template content when item is clicked', () => {
    const onSelect = vi.fn();
    render(<TemplateDropdown templates={TEMPLATES} filter="" onSelect={onSelect} onClose={vi.fn()} />);

    fireEvent.click(screen.getByText('Analisar CSV'));

    expect(onSelect).toHaveBeenCalledWith(TEMPLATES[0]);
  });

  it('calls onClose when Escape is pressed', () => {
    const onClose = vi.fn();
    const { container } = render(
      <TemplateDropdown templates={TEMPLATES} filter="" onSelect={vi.fn()} onClose={onClose} />
    );

    fireEvent.keyDown(container.firstChild as Element, { key: 'Escape' });

    expect(onClose).toHaveBeenCalled();
  });

  it('always shows "new template" link', () => {
    render(<TemplateDropdown templates={TEMPLATES} filter="" onSelect={vi.fn()} onClose={vi.fn()} />);

    expect(screen.getByText(/novo template/i)).toBeInTheDocument();
  });
});
