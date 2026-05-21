import { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from 'react';
import {
  getChats,
  createChat as apiCreateChat,
  deleteChat as apiDeleteChat,
  moveChatToProject as apiMoveChatToProject,
  type Chat,
} from '../services/chat.service';
import {
  createProject as apiCreateProject,
  deleteProject as apiDeleteProject,
  getProjects,
  type Project,
} from '../services/projects.service';
import { useAuth } from './AuthContext';
import { t } from '../i18n';

type WorkspaceTab = 'chat' | 'sources';

interface ChatContextType {
  chats: Chat[];
  projects: Project[];
  currentChatId: string | null;
  currentProjectId: string | null;
  currentProject: Project | null;
  currentWorkspaceTab: WorkspaceTab;
  isLoadingChats: boolean;
  isLoadingProjects: boolean;
  selectChat: (id: string | null) => void;
  selectProject: (id: string | null, options?: { tab?: WorkspaceTab }) => void;
  setWorkspaceTab: (tab: WorkspaceTab) => void;
  loadChats: () => Promise<void>;
  loadProjects: () => Promise<void>;
  refreshWorkspace: () => Promise<void>;
  createProject: (name: string) => Promise<Project>;
  removeProject: (id: string) => Promise<void>;
  createNewChat: (
    title: string,
    options?: { beforeSelect?: (chat: Chat) => void; projectId?: string | null }
  ) => Promise<Chat>;
  syncChat: (chat: Chat) => void;
  removeChat: (id: string) => Promise<void>;
  moveChat: (chatId: string, projectId: string | null) => Promise<void>;
}

const ChatContext = createContext<ChatContextType | null>(null);

export function ChatProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated, settings } = useAuth();
  const language = settings.language;
  const [chats, setChats] = useState<Chat[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [currentChatId, setCurrentChatId] = useState<string | null>(null);
  const [currentProjectId, setCurrentProjectId] = useState<string | null>(null);
  const [currentWorkspaceTab, setCurrentWorkspaceTab] = useState<WorkspaceTab>('chat');
  const [isLoadingChats, setIsLoadingChats] = useState(false);
  const [isLoadingProjects, setIsLoadingProjects] = useState(false);

  const loadChats = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      setIsLoadingChats(true);
      const res = await getChats();
      setChats(res.chats);
    } catch (err) {
      console.error('Failed to load chats:', err);
    } finally {
      setIsLoadingChats(false);
    }
  }, [isAuthenticated]);

  const loadProjects = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      setIsLoadingProjects(true);
      const res = await getProjects();
      setProjects(res.projects);
    } catch (err) {
      console.error('Failed to load projects:', err);
    } finally {
      setIsLoadingProjects(false);
    }
  }, [isAuthenticated]);

  const refreshWorkspace = useCallback(async () => {
    await Promise.all([loadChats(), loadProjects()]);
  }, [loadChats, loadProjects]);

  useEffect(() => {
    if (isAuthenticated) {
      void refreshWorkspace();
    } else {
      setChats([]);
      setProjects([]);
      setCurrentChatId(null);
      setCurrentProjectId(null);
      setCurrentWorkspaceTab('chat');
    }
  }, [isAuthenticated, refreshWorkspace]);

  const selectChat = useCallback((id: string | null) => {
    setCurrentChatId(id);
    setCurrentWorkspaceTab('chat');

    if (!id) return;

    setCurrentProjectId((prevProjectId) => {
      const chat = chats.find((item) => item.id === id);
      if (!chat) return prevProjectId ?? null;
      return chat.project_id ?? null;
    });
  }, [chats]);

  const selectProject = useCallback((id: string | null, options?: { tab?: WorkspaceTab }) => {
    setCurrentProjectId(id);
    setCurrentChatId(null);
    setCurrentWorkspaceTab(options?.tab ?? 'chat');
  }, []);

  const setWorkspaceTab = useCallback((tab: WorkspaceTab) => {
    setCurrentWorkspaceTab(tab);
  }, []);

  const createProject = useCallback(async (name: string) => {
    const res = await apiCreateProject(name);
    setProjects(prev => [res.project, ...prev]);
    setCurrentProjectId(res.project.id);
    setCurrentChatId(null);
    setCurrentWorkspaceTab('chat');
    return res.project;
  }, []);

  const removeProject = useCallback(async (id: string) => {
    await apiDeleteProject(id);
    setProjects(prev => prev.filter(project => project.id !== id));
    setChats(prev => prev.filter(chat => chat.project_id !== id));

    if (currentProjectId === id) {
      setCurrentProjectId(null);
      setCurrentChatId(null);
      setCurrentWorkspaceTab('chat');
    } else if (currentChatId) {
      const currentChat = chats.find(chat => chat.id === currentChatId);
      if (currentChat?.project_id === id) {
        setCurrentChatId(null);
      }
    }
  }, [chats, currentChatId, currentProjectId]);

  const createNewChat = useCallback(async (
    title: string,
    options?: { beforeSelect?: (chat: Chat) => void; projectId?: string | null }
  ) => {
    const projectId = options?.projectId ?? currentProjectId ?? null;
    const res = await apiCreateChat(title, { projectId });
    setChats(prev => [res.chat, ...prev]);
    options?.beforeSelect?.(res.chat);
    setCurrentChatId(res.chat.id);
    setCurrentProjectId(res.chat.project_id ?? null);
    setCurrentWorkspaceTab('chat');
    void loadProjects();
    return res.chat;
  }, [currentProjectId, loadProjects]);

  const syncChat = useCallback((chat: Chat) => {
    setChats(prev => {
      const existingChat = prev.find(item => item.id === chat.id);
      const otherChats = prev.filter(item => item.id !== chat.id);
      return [
        {
          ...existingChat,
          ...chat,
          project_id: chat.project_id ?? existingChat?.project_id ?? null,
        },
        ...otherChats,
      ];
    });
  }, []);

  const moveChat = useCallback(async (chatId: string, projectId: string | null) => {
    await apiMoveChatToProject(chatId, projectId);
    setChats(prev =>
      prev.map(chat => chat.id === chatId ? { ...chat, project_id: projectId } : chat)
    );
    void loadProjects();
  }, [loadProjects]);

  const removeChat = useCallback(async (id: string) => {
    try {
      await apiDeleteChat(id);
      const removedChat = chats.find(chat => chat.id === id);
      setChats(prev => prev.filter(c => c.id !== id));
      if (currentChatId === id) {
        setCurrentChatId(null);
        setCurrentProjectId(removedChat?.project_id ?? currentProjectId);
      }
      void loadProjects();
    } catch (err) {
      alert(t(language, 'chat.deleteChatFailed', { message: (err as Error).message }));
      console.error('Failed to delete chat:', err);
    }
  }, [chats, currentChatId, currentProjectId, loadProjects, language]);

  const currentProject = projects.find(project => project.id === currentProjectId) ?? null;

  return (
    <ChatContext.Provider
      value={{
        chats,
        projects,
        currentChatId,
        currentProjectId,
        currentProject,
        currentWorkspaceTab,
        isLoadingChats,
        isLoadingProjects,
        selectChat,
        selectProject,
        setWorkspaceTab,
        loadChats,
        loadProjects,
        refreshWorkspace,
        createProject,
        removeProject,
        createNewChat,
        syncChat,
        removeChat,
        moveChat,
      }}
    >
      {children}
    </ChatContext.Provider>
  );
}

export function useChat(): ChatContextType {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error('useChat must be used within ChatProvider');
  return ctx;
}
