import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

import { ChatInput } from './ChatInput';
import type { PromptTemplate } from '../../hooks/usePromptTemplates';

vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({
    settings: { language: 'pt' },
  }),
}));

vi.mock('../../hooks/useVoiceInput', () => ({
  useVoiceInput: () => ({
    isSupported: false,
    isRecording: false,
    duration: 0,
    start: vi.fn(),
    stop: vi.fn(),
  }),
  formatDuration: () => '0:00',
}));

const TEMPLATES: PromptTemplate[] = [
  { id: '1', name: 'analisar-csv', title: 'Analisar CSV', content: 'Analise {arquivo}.', variables: ['arquivo'], is_default: true },
  { id: '2', name: 'resumir-pdf', title: 'Resumir PDF', content: 'Resuma {documento}.', variables: ['documento'], is_default: true },
];

const DEFAULT_PROPS = {
  onSend: vi.fn(),
  onStop: vi.fn(),
  isStreaming: false,
  selectedProvider: 'groq' as const,
  providerOptions: ['groq' as const],
  onProviderChange: vi.fn(),
  templates: TEMPLATES,
};

describe('ChatInput — slash template trigger', () => {
  it('shows TemplateDropdown when input is "/"', () => {
    render(<ChatInput {...DEFAULT_PROPS} />);
    const textarea = screen.getByRole('textbox');

    fireEvent.change(textarea, { target: { value: '/' } });

    expect(screen.getByRole('listbox')).toBeInTheDocument();
  });

  it('passes empty filter to TemplateDropdown when input is "/"', () => {
    render(<ChatInput {...DEFAULT_PROPS} />);
    const textarea = screen.getByRole('textbox');

    fireEvent.change(textarea, { target: { value: '/' } });

    expect(screen.getByText('Analisar CSV')).toBeInTheDocument();
    expect(screen.getByText('Resumir PDF')).toBeInTheDocument();
  });

  it('passes filter text to TemplateDropdown when input is "/anal"', () => {
    render(<ChatInput {...DEFAULT_PROPS} />);
    const textarea = screen.getByRole('textbox');

    fireEvent.change(textarea, { target: { value: '/anal' } });

    expect(screen.getByRole('listbox')).toBeInTheDocument();
    expect(screen.getByText('Analisar CSV')).toBeInTheDocument();
    expect(screen.queryByText('Resumir PDF')).not.toBeInTheDocument();
  });

  it('does not show TemplateDropdown for regular text input', () => {
    render(<ChatInput {...DEFAULT_PROPS} />);
    const textarea = screen.getByRole('textbox');

    fireEvent.change(textarea, { target: { value: 'hello world' } });

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('shows TemplateDropdown when "/" is typed after existing text', () => {
    render(<ChatInput {...DEFAULT_PROPS} />);
    const textarea = screen.getByRole('textbox');

    fireEvent.change(textarea, { target: { value: 'hello /test' } });

    expect(screen.getByRole('listbox')).toBeInTheDocument();
  });

  it('shows empty-state dropdown when no templates are registered', () => {
    render(<ChatInput {...DEFAULT_PROPS} templates={[]} />);
    const textarea = screen.getByRole('textbox');

    fireEvent.change(textarea, { target: { value: '/' } });

    expect(screen.getByRole('listbox')).toBeInTheDocument();
    expect(screen.getByText('Nenhum template encontrado')).toBeInTheDocument();
  });

  it('fills textarea with template content when template is selected', () => {
    render(<ChatInput {...DEFAULT_PROPS} />);
    const textarea = screen.getByRole('textbox');

    fireEvent.change(textarea, { target: { value: '/' } });
    fireEvent.click(screen.getByText('Analisar CSV'));

    expect(textarea).toHaveValue('Analise {arquivo}.');
  });

  it('replaces only the slash token when selecting a template in the middle of the message', () => {
    render(<ChatInput {...DEFAULT_PROPS} />);
    const textarea = screen.getByRole('textbox');

    fireEvent.change(textarea, { target: { value: 'Use /anal aqui', selectionStart: 9, selectionEnd: 9 } });
    fireEvent.click(screen.getByText('Analisar CSV'));

    expect(textarea).toHaveValue('Use Analise {arquivo}. aqui');
  });

  it('closes TemplateDropdown after template selection', () => {
    render(<ChatInput {...DEFAULT_PROPS} />);
    const textarea = screen.getByRole('textbox');

    fireEvent.change(textarea, { target: { value: '/' } });
    fireEvent.click(screen.getByText('Analisar CSV'));

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('closes TemplateDropdown when input is cleared', () => {
    render(<ChatInput {...DEFAULT_PROPS} />);
    const textarea = screen.getByRole('textbox');

    fireEvent.change(textarea, { target: { value: '/' } });
    expect(screen.getByRole('listbox')).toBeInTheDocument();

    fireEvent.change(textarea, { target: { value: '' } });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });
});

describe('ChatInput — keyboard navigation in dropdown', () => {
  it('does not send message when Enter is pressed while dropdown is open', () => {
    const onSend = vi.fn();
    render(<ChatInput {...DEFAULT_PROPS} onSend={onSend} />);
    const textarea = screen.getByRole('textbox');

    fireEvent.change(textarea, { target: { value: '/' } });
    fireEvent.keyDown(textarea, { key: 'Enter' });

    expect(onSend).not.toHaveBeenCalled();
  });

  it('selects first matching template when Enter is pressed', () => {
    const onSend = vi.fn();
    render(<ChatInput {...DEFAULT_PROPS} onSend={onSend} />);
    const textarea = screen.getByRole('textbox');

    fireEvent.change(textarea, { target: { value: '/' } });
    fireEvent.keyDown(textarea, { key: 'Enter' });

    expect(textarea).toHaveValue('Analise {arquivo}.');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('closes dropdown with Escape key and restores empty input', () => {
    render(<ChatInput {...DEFAULT_PROPS} />);
    const textarea = screen.getByRole('textbox');

    fireEvent.change(textarea, { target: { value: '/' } });
    fireEvent.keyDown(textarea, { key: 'Escape' });

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(textarea).toHaveValue('');
  });
});

const MULTI_VAR: PromptTemplate = {
  id: '3',
  name: 'multi',
  title: 'Multi',
  content: 'Olá {nome}, você tem {idade} anos.',
  variables: ['nome', 'idade'],
  is_default: false,
};

describe('ChatInput — variable cursor positioning', () => {
  it('selects the first {variable} token after template selection via click', async () => {
    render(<ChatInput {...DEFAULT_PROPS} />);
    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement;

    fireEvent.change(textarea, { target: { value: '/' } });
    fireEvent.click(screen.getByText('Analisar CSV'));

    await waitFor(() => {
      const start = textarea.selectionStart ?? 0;
      const end = textarea.selectionEnd ?? 0;
      expect(textarea.value.slice(start, end)).toBe('{arquivo}');
    });
  });

  it('selects the first {variable} token after template selection via Enter', async () => {
    render(<ChatInput {...DEFAULT_PROPS} />);
    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement;

    fireEvent.change(textarea, { target: { value: '/' } });
    fireEvent.keyDown(textarea, { key: 'Enter' });

    await waitFor(() => {
      const selected = textarea.value.slice(textarea.selectionStart ?? 0, textarea.selectionEnd ?? 0);
      expect(selected).toBe('{arquivo}');
    });
  });

  it('Tab advances selection to the next {variable} token', async () => {
    const props = { ...DEFAULT_PROPS, templates: [MULTI_VAR] };
    render(<ChatInput {...props} />);
    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement;

    fireEvent.change(textarea, { target: { value: '/multi' } });
    fireEvent.keyDown(textarea, { key: 'Enter' });

    await waitFor(() => {
      const selected = textarea.value.slice(textarea.selectionStart ?? 0, textarea.selectionEnd ?? 0);
      expect(selected).toBe('{nome}');
    });

    fireEvent.keyDown(textarea, { key: 'Tab' });

    const selected = textarea.value.slice(textarea.selectionStart ?? 0, textarea.selectionEnd ?? 0);
    expect(selected).toBe('{idade}');
  });

  it('Tab wraps back to first {variable} when at the last one', async () => {
    render(<ChatInput {...DEFAULT_PROPS} />);
    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement;

    fireEvent.change(textarea, { target: { value: '/' } });
    fireEvent.click(screen.getByText('Analisar CSV'));

    await waitFor(() => {
      const selected = textarea.value.slice(textarea.selectionStart ?? 0, textarea.selectionEnd ?? 0);
      expect(selected).toBe('{arquivo}');
    });

    fireEvent.keyDown(textarea, { key: 'Tab' });

    const selected = textarea.value.slice(textarea.selectionStart ?? 0, textarea.selectionEnd ?? 0);
    expect(selected).toBe('{arquivo}');
  });

  it('does not interfere with normal Tab behavior when no variables in input', () => {
    render(<ChatInput {...DEFAULT_PROPS} />);
    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement;

    fireEvent.change(textarea, { target: { value: 'sem variaveis' } });

    const event = fireEvent.keyDown(textarea, { key: 'Tab' });
    expect(event).toBe(true);
  });
});
