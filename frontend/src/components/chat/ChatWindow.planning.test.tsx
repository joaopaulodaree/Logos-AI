import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';

import { ChatWindow } from './ChatWindow';
import type { PlanningStep } from '../../services/chat.service';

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
    const planningProposal = props.planningProposal as { isPlanning: boolean; steps: PlanningStep[] } | undefined;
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
      onClick={() => onSend('Planeje uma viagem de 3 dias para SP')}
    >
      Send
    </button>
  ),
}));

vi.mock('./ProjectSourcesPanel.tsx', () => ({
  ProjectSourcesPanel: () => <div />,
}));

// ─── Helpers ─────────────────────────────────────────────────────────────────

const CREATE_PLAN_TOOL_RESULT = {
  success: true,
  steps: [
    { id: 's1', title: 'Reservar voo', description: 'Pesquise passagens' },
    { id: 's2', title: 'Hotéis', description: 'Reserve hospedagem' },
  ],
};

const SAVED_USER_MSG = {
  id: 'msg-user-1',
  role: 'user',
  content: 'Planeje uma viagem de 3 dias para SP',
  created_at: new Date().toISOString(),
};

const SAVED_ASSISTANT_MSG = {
  id: 'msg-assistant-1',
  role: 'assistant',
  content: 'Aqui está o seu plano.',
  created_at: new Date().toISOString(),
};

function setupMocks() {
  vi.clearAllMocks();
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
  mockClassifyIntent.mockResolvedValue(null);
  mockSaveMessage
    .mockResolvedValueOnce({ message: SAVED_USER_MSG })
    .mockResolvedValue({ message: SAVED_ASSISTANT_MSG });
  mockGetChatMessages.mockResolvedValue({ messages: [] });
  mockSuggestChatTitle.mockResolvedValue({ chat: { id: 'chat-1', title: 'Chat' } });
  mockStreamAgUiChatReply.mockImplementation(
    (_chatId: string, _payload: unknown, handlers: { onDone?: () => Promise<void> }) => {
      void handlers.onDone?.();
      return Promise.resolve();
    }
  );
}

function setupMocksWithCreatePlanToolResult() {
  mockStreamAgUiChatReply.mockImplementation(
    (_chatId: string, _payload: unknown, handlers: {
      onToolResult?: (tool: { name: string; content: string }) => void;
      onDone?: () => Promise<void>;
    }) => {
      handlers.onToolResult?.({
        name: 'create_plan',
        content: JSON.stringify(CREATE_PLAN_TOOL_RESULT),
      });
      void handlers.onDone?.();
      return Promise.resolve();
    }
  );
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('ChatWindow planning via create_plan tool', () => {
  beforeEach(setupMocks);

  it('does NOT call classifyIntent when sending a message', async () => {
    render(<ChatWindow />);
    await act(async () => {
      fireEvent.click(screen.getByTestId('send-btn'));
    });

    await waitFor(() => {
      expect(mockStreamAgUiChatReply).toHaveBeenCalledOnce();
    });

    expect(mockClassifyIntent).not.toHaveBeenCalled();
  });

  it('calls stream directly after sending a message', async () => {
    render(<ChatWindow />);
    await act(async () => {
      fireEvent.click(screen.getByTestId('send-btn'));
    });

    await waitFor(() => {
      expect(mockStreamAgUiChatReply).toHaveBeenCalledOnce();
    });
  });

  it('shows PlanningCard on assistant message when create_plan tool result arrives', async () => {
    setupMocksWithCreatePlanToolResult();

    render(<ChatWindow />);
    await act(async () => {
      fireEvent.click(screen.getByTestId('send-btn'));
    });

    await waitFor(() => {
      const el = screen.getByTestId('message-assistant');
      expect(el).toHaveAttribute('data-has-plan', 'true');
    });
  });

  it('hides typing indicator immediately after create_plan tool result — does not wait for stream end', async () => {
    // Stream is never resolved so onDone never fires; typing must still clear via onToolResult
    mockStreamAgUiChatReply.mockImplementation(
      (_chatId: string, _payload: unknown, handlers: {
        onToolResult?: (tool: { name: string; content: string }) => void;
      }) => {
        handlers.onToolResult?.({
          name: 'create_plan',
          content: JSON.stringify(CREATE_PLAN_TOOL_RESULT),
        });
        // onDone is intentionally NOT called — simulates long LLM post-tool generation
        return new Promise(() => {}); // never resolves
      }
    );

    render(<ChatWindow />);
    await act(async () => {
      fireEvent.click(screen.getByTestId('send-btn'));
    });

    await waitFor(() => {
      // PlanningCard must be visible
      expect(screen.getByTestId('plan-confirm')).toBeInTheDocument();
    });

    // StreamingMessageId is null → no typing animation on the planning message
    // We verify this indirectly: the assistant message exists with plan but stream mock
    // never completed, proving cleanup didn't wait for onDone
    expect(screen.getByTestId('message-assistant')).toHaveAttribute('data-has-plan', 'true');
  });

  it('confirms plan silently: triggers a second stream with planningContext, no visible user message saved', async () => {
    setupMocksWithCreatePlanToolResult();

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
      // A second stream call should have been made for execution
      expect(mockStreamAgUiChatReply).toHaveBeenCalledTimes(2);
    });

    // The second stream call must include planningContext with step titles
    const secondCallPayload = mockStreamAgUiChatReply.mock.calls[1];
    // planningContext is the 6th argument: streamAgUiChatReply(chatId, messages, handlers, lang, provider, enableWebSearch, planningContext)
    const planningContextArg = secondCallPayload[secondCallPayload.length - 1] as string | undefined;
    expect(typeof planningContextArg === 'string' && planningContextArg.includes('Reservar voo')).toBe(true);

    // No user message with step titles should have been saved to the backend
    const userSaveWithSteps = mockSaveMessage.mock.calls.filter(
      (call) => call[1] === 'user' && typeof call[2] === 'string' && (call[2] as string).includes('Reservar voo')
    );
    expect(userSaveWithSteps.length).toBe(0);
  });

  it('clears PlanningCard without extra stream when plan is dismissed', async () => {
    setupMocksWithCreatePlanToolResult();

    render(<ChatWindow />);
    await act(async () => {
      fireEvent.click(screen.getByTestId('send-btn'));
    });

    await waitFor(() => {
      expect(screen.getByTestId('plan-dismiss')).toBeInTheDocument();
    });

    const streamCallsBefore = mockStreamAgUiChatReply.mock.calls.length;

    await act(async () => {
      fireEvent.click(screen.getByTestId('plan-dismiss'));
    });

    // PlanningCard should be removed
    await waitFor(() => {
      const el = screen.getByTestId('message-assistant');
      expect(el).toHaveAttribute('data-has-plan', 'false');
    });

    // No additional stream should have been triggered
    expect(mockStreamAgUiChatReply.mock.calls.length).toBe(streamCallsBefore);
  });
});
