import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';

import { ChatWindow } from './ChatWindow';
import type { PlanningProposal, PlanningStep } from '../../services/chat.service';

// ─── Hoisted mocks ────────────────────────────────────────────────────────────

const {
  mockClassifyIntent,
  mockSaveMessage,
  mockStreamAgUiChatReply,
  mockGetChatMessages,
  mockSuggestChatTitle,
} = vi.hoisted(() => ({
  mockClassifyIntent: vi.fn(),
  mockSaveMessage: vi.fn(),
  mockStreamAgUiChatReply: vi.fn(),
  mockGetChatMessages: vi.fn(),
  mockSuggestChatTitle: vi.fn(),
}));

// ─── Module mocks ────────────────────────────────────────────────────────────

vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({
    settings: { language: 'pt-BR', aiProvider: 'groq' },
    setSettings: vi.fn(),
  }),
}));

vi.mock('../../contexts/ChatContext', () => ({
  useChat: () => ({
    chats: [],
    currentChatId: 'chat-1',
    currentProject: null,
    currentWorkspaceTab: 'chat',
    createNewChat: vi.fn(),
    setWorkspaceTab: vi.fn(),
    syncChat: vi.fn(),
  }),
}));

vi.mock('../../hooks/usePromptTemplates', () => ({
  usePromptTemplates: () => ({ templates: [] }),
}));

vi.mock('../../services/settings.service', () => ({
  getAiProviders: () => Promise.resolve({ providers: ['groq'] }),
  patchSettings: vi.fn(),
}));

vi.mock('../../services/chat.service', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../services/chat.service')>();
  return {
    ...original,
    classifyIntent: mockClassifyIntent,
    saveMessage: mockSaveMessage,
    streamAgUiChatReply: mockStreamAgUiChatReply,
    getChatMessages: mockGetChatMessages,
    suggestChatTitle: mockSuggestChatTitle,
    uploadAttachments: vi.fn().mockResolvedValue({ attachments: [], failed: [] }),
    updateAssistantMessage: vi.fn(),
    updateUserMessage: vi.fn(),
    parsePlotImageToolResult: vi.fn().mockReturnValue(null),
    persistGeneratedDashboardArtifacts: vi.fn(),
  };
});

// ChatMessage mock renders planning buttons when planningProposal is defined
vi.mock('./ChatMessage.tsx', () => ({
  ChatMessage: (props: Record<string, unknown>) => {
    const planningProposal = props.planningProposal as PlanningProposal | undefined;
    const onPlanConfirm = props.onPlanConfirm as ((steps: PlanningStep[]) => void) | undefined;
    const onPlanDismiss = props.onPlanDismiss as (() => void) | undefined;
    return (
      <div
        data-testid={`message-${props.role as string}`}
        data-has-plan={planningProposal ? 'true' : 'false'}
      >
        {planningProposal && (
          <>
            <button
              data-testid="plan-confirm"
              onClick={() => onPlanConfirm?.(planningProposal.steps)}
            >
              Confirmar
            </button>
            <button
              data-testid="plan-dismiss"
              onClick={() => onPlanDismiss?.()}
            >
              Ignorar
            </button>
          </>
        )}
      </div>
    );
  },
}));

vi.mock('./ChatInput.tsx', () => ({
  ChatInput: ({ onSend }: { onSend: (content: string) => void }) => (
    <button
      data-testid="send-btn"
      onClick={() => onSend('Como criar um plano de estudo?')}
    >
      Send
    </button>
  ),
}));

vi.mock('./ProjectSourcesPanel.tsx', () => ({
  ProjectSourcesPanel: () => <div />,
}));

// ─── Helpers ─────────────────────────────────────────────────────────────────

const PROPOSAL: PlanningProposal = {
  isPlanning: true,
  steps: [
    { id: 's1', title: 'Passo 1', description: 'Desc 1', enabled: true },
    { id: 's2', title: 'Passo 2', description: 'Desc 2', enabled: true },
  ],
};

const SAVED_USER_MSG = {
  id: 'msg-user-1',
  role: 'user',
  content: 'Como criar um plano de estudo?',
  created_at: new Date().toISOString(),
};

function setupMocks() {
  vi.clearAllMocks();
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
  mockClassifyIntent.mockResolvedValue(null);
  mockSaveMessage.mockResolvedValue({ message: SAVED_USER_MSG });
  mockGetChatMessages.mockResolvedValue({ messages: [] });
  mockSuggestChatTitle.mockResolvedValue({ chat: { id: 'chat-1', title: 'Chat' } });
  mockStreamAgUiChatReply.mockImplementation(
    (_chatId: string, _payload: unknown, handlers: { onDone?: () => Promise<void> }) => {
      void handlers.onDone?.();
      return Promise.resolve();
    }
  );
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('ChatWindow planning intercept', () => {
  beforeEach(setupMocks);

  it('does NOT call stream when classifyIntent returns a proposal', async () => {
    mockClassifyIntent.mockResolvedValue(PROPOSAL);

    render(<ChatWindow />);
    await act(async () => {
      fireEvent.click(screen.getByTestId('send-btn'));
    });

    await waitFor(() => {
      expect(mockClassifyIntent).toHaveBeenCalled();
    });

    expect(mockStreamAgUiChatReply).not.toHaveBeenCalled();
  });

  it('passes planningProposal to the assistant ChatMessage', async () => {
    mockClassifyIntent.mockResolvedValue(PROPOSAL);

    render(<ChatWindow />);
    await act(async () => {
      fireEvent.click(screen.getByTestId('send-btn'));
    });

    await waitFor(() => {
      const el = screen.getByTestId('message-assistant');
      expect(el).toHaveAttribute('data-has-plan', 'true');
    });
  });

  it('calls stream with planningContext when plan is confirmed', async () => {
    mockClassifyIntent.mockResolvedValue(PROPOSAL);

    render(<ChatWindow />);
    await act(async () => {
      fireEvent.click(screen.getByTestId('send-btn'));
    });

    await waitFor(() => {
      expect(screen.getByTestId('plan-confirm')).toBeInTheDocument();
    });

    await act(async () => {
      fireEvent.click(screen.getByTestId('plan-confirm'));
    });

    await waitFor(() => {
      expect(mockStreamAgUiChatReply).toHaveBeenCalledOnce();
    });

    // planningContext should be the last argument and contain step titles
    const callArgs = mockStreamAgUiChatReply.mock.calls[0] as unknown[];
    const planningContextArg = callArgs.find(
      (arg) => typeof arg === 'string' && (arg as string).includes('Passo 1')
    );
    expect(planningContextArg).toBeTruthy();
  });

  it('calls stream without planningContext when plan is dismissed', async () => {
    mockClassifyIntent.mockResolvedValue(PROPOSAL);

    render(<ChatWindow />);
    await act(async () => {
      fireEvent.click(screen.getByTestId('send-btn'));
    });

    await waitFor(() => {
      expect(screen.getByTestId('plan-dismiss')).toBeInTheDocument();
    });

    await act(async () => {
      fireEvent.click(screen.getByTestId('plan-dismiss'));
    });

    await waitFor(() => {
      expect(mockStreamAgUiChatReply).toHaveBeenCalledOnce();
    });

    // No arg should contain step titles when dismissed (no planningContext)
    const callArgs = mockStreamAgUiChatReply.mock.calls[0] as unknown[];
    const planningContextArg = callArgs.find(
      (arg) => typeof arg === 'string' && (arg as string).includes('Passo')
    );
    expect(planningContextArg).toBeUndefined();
  });

  it('calls stream directly when classifyIntent returns null', async () => {
    mockClassifyIntent.mockResolvedValue(null);

    render(<ChatWindow />);
    await act(async () => {
      fireEvent.click(screen.getByTestId('send-btn'));
    });

    await waitFor(() => {
      expect(mockStreamAgUiChatReply).toHaveBeenCalledOnce();
    });
  });
});
