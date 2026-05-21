import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

import { SettingsPage } from './SettingsPage';
import type { PromptTemplate } from '../hooks/usePromptTemplates';

// ─── Mocks ──────────────────────────────────────────────────────────────────

const mockNavigate = vi.fn();
let mockSearchParams = new URLSearchParams('tab=templates');
const mockSetSearchParams = vi.fn((params: URLSearchParams | Record<string, string>) => {
  mockSearchParams = new URLSearchParams(params as Record<string, string>);
});

vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
  useSearchParams: () => [mockSearchParams, mockSetSearchParams],
}));

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: { id: '1', email: 'test@example.com', name: 'Test' },
    settings: { language: 'pt', theme: 'system', aiProvider: 'groq', instructions: '' },
    setSettings: vi.fn(),
    logout: vi.fn(),
  }),
}));

vi.mock('../components/layout/MainLayout', () => ({
  MainLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('../services/settings.service', () => ({
  getAiConfigs: () => Promise.resolve({ configs: [] }),
  patchSettings: vi.fn(),
  putAiConfig: vi.fn(),
}));

vi.mock('../services/connectors.service', () => ({
  getMetabaseConnector: () => Promise.resolve({ connector: null }),
  getTavilyConnector: () => Promise.resolve({ connector: null }),
  saveMetabaseConnector: vi.fn(),
  saveTavilyConnector: vi.fn(),
  removeMetabaseConnector: vi.fn(),
  removeTavilyConnector: vi.fn(),
}));

vi.mock('../services/account.service', () => ({
  changePassword: vi.fn(),
  deleteAccount: vi.fn(),
}));

vi.mock('../hooks/usePromptTemplates', () => ({
  usePromptTemplates: () => ({
    templates: [],
    loading: false,
    error: null,
    createTemplate: vi.fn(),
    updateTemplate: vi.fn(),
    deleteTemplate: vi.fn(),
    refetch: vi.fn(),
  }),
}));

const TEMPLATES: PromptTemplate[] = [
  { id: '1', name: 'analisar-csv', title: 'Analisar CSV', content: 'Analise {arquivo}.', variables: ['arquivo'], is_default: true },
  { id: '2', name: 'resumir-pdf', title: 'Resumir PDF', content: 'Resuma {documento}.', variables: ['documento'], is_default: false },
];

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('SettingsPage — templates tab', () => {
  beforeEach(() => {
    mockSearchParams = new URLSearchParams('tab=templates');
    vi.clearAllMocks();
  });

  it('renders Templates nav item in the sidebar', async () => {
    render(<SettingsPage templates={TEMPLATES} onTemplateCreate={vi.fn()} onTemplateUpdate={vi.fn()} onTemplateDelete={vi.fn()} />);

    await waitFor(() => expect(screen.queryByText(/carregando/i)).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: /templates/i })).toBeInTheDocument();
  });

  it('shows templates panel when tab=templates is active', async () => {
    render(<SettingsPage templates={TEMPLATES} onTemplateCreate={vi.fn()} onTemplateUpdate={vi.fn()} onTemplateDelete={vi.fn()} />);

    await waitFor(() => expect(screen.getByText('Analisar CSV')).toBeInTheDocument());
    expect(screen.getByText('Resumir PDF')).toBeInTheDocument();
  });

  it('shows template name slugs in the list', async () => {
    render(<SettingsPage templates={TEMPLATES} onTemplateCreate={vi.fn()} onTemplateUpdate={vi.fn()} onTemplateDelete={vi.fn()} />);

    await waitFor(() => expect(screen.getByText('/analisar-csv')).toBeInTheDocument());
    expect(screen.getByText('/resumir-pdf')).toBeInTheDocument();
  });

  it('calls onTemplateDelete when delete button is clicked', async () => {
    const onDelete = vi.fn();
    render(<SettingsPage templates={TEMPLATES} onTemplateCreate={vi.fn()} onTemplateUpdate={vi.fn()} onTemplateDelete={onDelete} />);

    await waitFor(() => expect(screen.getAllByRole('button', { name: /excluir/i }).length).toBeGreaterThan(0));
    const deleteButtons = screen.getAllByRole('button', { name: /excluir/i });
    fireEvent.click(deleteButtons[0]);

    expect(onDelete).toHaveBeenCalledWith(TEMPLATES[0].id);
  });

  it('shows a form to create a new template', async () => {
    render(<SettingsPage templates={TEMPLATES} onTemplateCreate={vi.fn()} onTemplateUpdate={vi.fn()} onTemplateDelete={vi.fn()} />);

    await waitFor(() => expect(screen.getByPlaceholderText(/nome do template/i)).toBeInTheDocument());
  });

  it('calls onTemplateCreate when new template form is submitted', async () => {
    const onCreate = vi.fn();
    render(<SettingsPage templates={[]} onTemplateCreate={onCreate} onTemplateUpdate={vi.fn()} onTemplateDelete={vi.fn()} />);

    await waitFor(() => expect(screen.getByPlaceholderText(/nome do template/i)).toBeInTheDocument());
    fireEvent.change(screen.getByPlaceholderText(/nome do template/i), { target: { value: 'meu-template' } });
    fireEvent.change(screen.getByPlaceholderText(/título/i), { target: { value: 'Meu Template' } });
    fireEvent.change(screen.getByPlaceholderText(/conteúdo/i), { target: { value: 'Olá {nome}.' } });
    fireEvent.click(screen.getByRole('button', { name: /criar template/i }));

    expect(onCreate).toHaveBeenCalledWith({ name: 'meu-template', title: 'Meu Template', content: 'Olá {nome}.' });
  });

  it('shows an edit button for each template', async () => {
    render(<SettingsPage templates={TEMPLATES} onTemplateCreate={vi.fn()} onTemplateUpdate={vi.fn()} onTemplateDelete={vi.fn()} />);

    await waitFor(() => expect(screen.getAllByRole('button', { name: /editar/i }).length).toBe(TEMPLATES.length));
  });

  it('reveals inline edit form when edit button is clicked', async () => {
    render(<SettingsPage templates={TEMPLATES} onTemplateCreate={vi.fn()} onTemplateUpdate={vi.fn()} onTemplateDelete={vi.fn()} />);

    await waitFor(() => screen.getAllByRole('button', { name: /editar/i }));
    fireEvent.click(screen.getAllByRole('button', { name: /editar/i })[0]);

    expect(screen.getByDisplayValue('Analisar CSV')).toBeInTheDocument();
  });

  it('calls onTemplateUpdate when edit form is saved', async () => {
    const onUpdate = vi.fn();
    render(<SettingsPage templates={TEMPLATES} onTemplateCreate={vi.fn()} onTemplateUpdate={onUpdate} onTemplateDelete={vi.fn()} />);

    await waitFor(() => screen.getAllByRole('button', { name: /editar/i }));
    fireEvent.click(screen.getAllByRole('button', { name: /editar/i })[0]);

    const titleInput = screen.getByDisplayValue('Analisar CSV');
    fireEvent.change(titleInput, { target: { value: 'Novo Título' } });
    fireEvent.click(screen.getByRole('button', { name: /salvar/i }));

    expect(onUpdate).toHaveBeenCalledWith(TEMPLATES[0].id, expect.objectContaining({ title: 'Novo Título' }));
  });
});
