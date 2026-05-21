import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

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

  it('inserts the template command when template is selected', () => {
    render(<ChatInput {...DEFAULT_PROPS} />);
    const textarea = screen.getByRole('textbox');

    fireEvent.change(textarea, { target: { value: '/' } });
    fireEvent.click(screen.getByText('Analisar CSV'));

    expect(textarea).toHaveValue('/analisar-csv');
  });

  it('replaces only the slash token with the command when selecting a template in the middle of the message', () => {
    render(<ChatInput {...DEFAULT_PROPS} />);
    const textarea = screen.getByRole('textbox');

    fireEvent.change(textarea, { target: { value: 'Use /anal aqui', selectionStart: 9, selectionEnd: 9 } });
    fireEvent.click(screen.getByText('Analisar CSV'));

    expect(textarea).toHaveValue('Use /analisar-csv aqui');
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

    expect(textarea).toHaveValue('/analisar-csv');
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

describe('ChatInput — variable cursor positioning', () => {
  it('does not interfere with normal Tab behavior when no variables in input', () => {
    render(<ChatInput {...DEFAULT_PROPS} />);
    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement;

    fireEvent.change(textarea, { target: { value: 'sem variaveis' } });

    const event = fireEvent.keyDown(textarea, { key: 'Tab' });
    expect(event).toBe(true);
  });
});
