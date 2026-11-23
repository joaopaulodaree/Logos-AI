import React, { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FolderOpen,
  FolderPlus,
  GripVertical,
  LogOut,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Settings,
  Trash2,
  User,
} from 'lucide-react';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { useDraggable, useDroppable } from '@dnd-kit/core';
import { useLocation, useNavigate } from 'react-router-dom';
import DOMPurify from 'dompurify';
import { useAuth } from '../../contexts/AuthContext';
import { useChat } from '../../contexts/ChatContext';
import { t } from '../../i18n';
import { searchMessages, type MessageSearchResult } from '../../services/chat.service';
import type { UserLanguage } from '../../types/settings';
import './Sidebar.css';

interface SidebarProps {
  isOpen: boolean;
  toggleSidebar: () => void;
}

export function Sidebar({ isOpen, toggleSidebar }: SidebarProps) {
  const { user, logout, settings } = useAuth();
  const language = settings.language;
  const {
    chats,
    projects,
    currentChatId,
    currentProjectId,
    selectChat,
    selectProject,
    createProject,
    removeProject,
    removeChat,
    moveChat,
  } = useChat();
  const navigate = useNavigate();
  const location = useLocation();
  const isSettingsPage = location.pathname.startsWith('/settings');
  const [isCreatingProject, setIsCreatingProject] = useState(false);
  const [projectName, setProjectName] = useState('');
  const [projectError, setProjectError] = useState('');
  const [isSavingProject, setIsSavingProject] = useState(false);
  const [expandedProjectIds, setExpandedProjectIds] = useState<string[]>([]);
  const [projectPendingDelete, setProjectPendingDelete] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [isDeletingProject, setIsDeletingProject] = useState(false);
  const [deleteProjectError, setDeleteProjectError] = useState('');
  const [activeDragChatId, setActiveDragChatId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<MessageSearchResult[]>([]);
  const [searchStatus, setSearchStatus] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const debounceRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    return () => clearTimeout(debounceRef.current);
  }, []);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } })
  );

  function handleDragStart(event: DragStartEvent) {
    setActiveDragChatId(event.active.id as string);
  }

  async function handleDragEnd(event: DragEndEvent) {
    setActiveDragChatId(null);
    const { active, over } = event;
    if (!over) return;

    const chatId = active.id as string;
    const targetId = over.id as string;

    const chat = chats.find(c => c.id === chatId);
    if (!chat) return;

    if (targetId === 'loose-chats-drop') {
      if (chat.project_id !== null) {
        await moveChat(chatId, null);
      }
    } else {
      const project = projects.find(p => p.id === targetId);
      if (project && chat.project_id !== project.id) {
        await moveChat(chatId, project.id);
        setExpandedProjectIds(prev =>
          prev.includes(project.id) ? prev : [...prev, project.id]
        );
      }
    }
  }

  const chatsByProject = useMemo(() => {
    const grouped = new Map<string, typeof chats>();
    const looseChats: typeof chats = [];

    for (const chat of chats) {
      if (!chat.project_id) {
        looseChats.push(chat);
        continue;
      }

      const bucket = grouped.get(chat.project_id) ?? [];
      bucket.push(chat);
      grouped.set(chat.project_id, bucket);
    }

    const sorted = [...looseChats].sort(
      (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
    );

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfYesterday = new Date(startOfToday.getTime() - 86400000);
    const startOf7DaysAgo = new Date(startOfToday.getTime() - 6 * 86400000);

    const groupedByDate: { key: 'today' | 'yesterday' | 'last7days' | 'older'; chats: typeof chats }[] = [
      { key: 'today', chats: [] },
      { key: 'yesterday', chats: [] },
      { key: 'last7days', chats: [] },
      { key: 'older', chats: [] },
    ];

    for (const chat of sorted) {
      const updatedAt = new Date(chat.updated_at);
      if (updatedAt >= startOfToday) {
        groupedByDate[0].chats.push(chat);
      } else if (updatedAt >= startOfYesterday) {
        groupedByDate[1].chats.push(chat);
      } else if (updatedAt >= startOf7DaysAgo) {
        groupedByDate[2].chats.push(chat);
      } else {
        groupedByDate[3].chats.push(chat);
      }
    }

    return { grouped, looseChats: sorted, groupedByDate };
  }, [chats]);

  useEffect(() => {
    setExpandedProjectIds((prev) => {
      const next = new Set(prev);

      for (const project of projects) {
        const projectChats = chatsByProject.grouped.get(project.id) ?? [];
        const isActive =
          currentProjectId === project.id || projectChats.some((chat) => chat.id === currentChatId);

        if (isActive) {
          next.add(project.id);
        }
      }

      return Array.from(next).filter((projectId) => projects.some((project) => project.id === projectId));
    });
  }, [projects, chatsByProject, currentProjectId, currentChatId]);

  useEffect(() => {
    if (!projectPendingDelete) return;

    const exists = projects.some((project) => project.id === projectPendingDelete.id);
    if (!exists) {
      setProjectPendingDelete(null);
      setDeleteProjectError('');
      setIsDeletingProject(false);
    }
  }, [projects, projectPendingDelete]);

  async function handleCreateProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const trimmedName = projectName.trim();
    if (!trimmedName) {
      setProjectError(t(language, 'sidebar.projectNameRequired'));
      return;
    }

    try {
      setIsSavingProject(true);
      setProjectError('');
      await createProject(trimmedName);
      setProjectName('');
      setIsCreatingProject(false);
    } catch (error) {
      setProjectError(error instanceof Error ? error.message : t(language, 'sidebar.createProjectFailed'));
    } finally {
      setIsSavingProject(false);
    }
  }

  async function handleConfirmDeleteProject() {
    if (!projectPendingDelete) return;

    try {
      setIsDeletingProject(true);
      setDeleteProjectError('');
      await removeProject(projectPendingDelete.id);
      setExpandedProjectIds((prev) => prev.filter((id) => id !== projectPendingDelete.id));
      setProjectPendingDelete(null);
    } catch (error) {
      setDeleteProjectError(error instanceof Error ? error.message : t(language, 'sidebar.removeProjectFailed'));
    } finally {
      setIsDeletingProject(false);
    }
  }

  function toggleProjectExpanded(projectId: string) {
    setExpandedProjectIds((prev) =>
      prev.includes(projectId) ? prev.filter((id) => id !== projectId) : [...prev, projectId]
    );
  }

  function handleSearchChange(event: React.ChangeEvent<HTMLInputElement>) {
    const value = event.target.value;
    setSearchQuery(value);
    clearTimeout(debounceRef.current);

    if (value.trim().length < 2) {
      setSearchResults([]);
      setSearchStatus('idle');
      return;
    }

    setSearchStatus('loading');
    debounceRef.current = setTimeout(() => {
      void searchMessages(value.trim()).then((results) => {
        setSearchResults(results);
        setSearchStatus('done');
      }).catch(() => {
        setSearchResults([]);
        setSearchStatus('error');
      });
    }, 300);
  }

  function openChat(chatId: string | null) {
    selectChat(chatId);

    if (location.pathname !== '/chat') {
      navigate('/chat');
    }
  }

  function openProject(projectId: string) {
    selectProject(projectId);

    if (location.pathname !== '/chat') {
      navigate('/chat');
    }
  }

  function renderChatItem(chat: (typeof chats)[number]) {
    return <DraggableChatItem key={chat.id} chat={chat} isActive={currentChatId === chat.id} onOpen={openChat} onRemove={removeChat} language={language} />;
  }

  const activeDragChat = activeDragChatId ? chats.find(c => c.id === activeDragChatId) : null;

  return (
    <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={event => void handleDragEnd(event)}>
      <div className={`sidebar ${isOpen ? 'open' : 'closed'}`}>
        <div className="sidebar-header">
          <button className="new-chat-btn" onClick={() => openChat(null)}>
            <div className="new-chat-icon">
              <Plus size={16} />
            </div>
            <span className="new-chat-text">{t(language, 'sidebar.newChat')}</span>
          </button>
          <button className="close-sidebar-btn" onClick={toggleSidebar}>
            {isOpen ? <PanelLeftClose size={20} /> : <PanelLeftOpen size={20} />}
          </button>
        </div>

        <div className="sidebar-search">
          <input
            type="search"
            className="sidebar-search-input"
            placeholder={t(language, 'sidebar.searchPlaceholder')}
            value={searchQuery}
            onChange={handleSearchChange}
            aria-label={t(language, 'sidebar.searchPlaceholder')}
          />
        </div>

        {searchQuery.trim().length >= 2 ? (
          <div className="sidebar-search-results">
            {searchStatus === 'loading' ? (
              <p className="search-status-msg">…</p>
            ) : searchStatus === 'error' ? (
              <p className="search-status-msg search-status-error">{t(language, 'sidebar.searchError')}</p>
            ) : searchResults.length === 0 ? (
              <p className="search-status-msg">{t(language, 'sidebar.searchNoResults')}</p>
            ) : (
              searchResults.map((result) => (
                <button
                  key={result.message_id}
                  type="button"
                  className="search-result-item"
                  onClick={() => {
                    setSearchQuery('');
                    setSearchResults([]);
                    setSearchStatus('idle');
                    openChat(result.chat_id);
                  }}
                >
                  <span className="search-result-title">{result.chat_title}</span>
                  <span
                    className="search-result-snippet"
                    // eslint-disable-next-line react/no-danger
                    dangerouslySetInnerHTML={{
                      __html: DOMPurify.sanitize(result.snippet, { ALLOWED_TAGS: ['mark'] }),
                    }}
                  />
                </button>
              ))
            )}
          </div>
        ) : null}

        <div className="sidebar-content">
          <div className="sidebar-actions">
            <button
              type="button"
              className="new-project-btn"
              onClick={() => {
                setIsCreatingProject((prev) => !prev);
                setProjectError('');
              }}
            >
              <FolderPlus size={16} />
              <span>{t(language, 'sidebar.newProject')}</span>
            </button>

            {isCreatingProject ? (
              <form className="project-form" onSubmit={handleCreateProject}>
                <input
                  type="text"
                  value={projectName}
                  onChange={(event) => setProjectName(event.target.value)}
                  placeholder={t(language, 'sidebar.projectName')}
                  maxLength={120}
                />
                <div className="project-form-actions">
                  <button type="submit" disabled={isSavingProject}>
                    {isSavingProject ? t(language, 'settings.saving') : t(language, 'sidebar.create')}
                  </button>
                  <button
                    type="button"
                    className="ghost-btn"
                    onClick={() => {
                      setIsCreatingProject(false);
                      setProjectName('');
                      setProjectError('');
                    }}
                  >
                    {t(language, 'sidebar.cancel')}
                  </button>
                </div>
                {projectError ? <p className="project-form-error">{projectError}</p> : null}
              </form>
            ) : null}
          </div>

          {projects.length > 0 ? (
            <div className="history-group">
              <p className="history-title">{t(language, 'sidebar.projects')}</p>
              {projects.map((project) => {
                const projectChats = chatsByProject.grouped.get(project.id) ?? [];
                const isProjectActive =
                  currentProjectId === project.id || projectChats.some((chat) => chat.id === currentChatId);
                const isExpanded = expandedProjectIds.includes(project.id);
                const isDragOver = activeDragChatId !== null;

                return (
                  <DroppableProjectGroup key={project.id} projectId={project.id} isDragActive={isDragOver}>
                    <div className={`project-item ${isProjectActive ? 'active' : ''}`}>
                      <button
                        type="button"
                        className="project-expand-btn"
                        onClick={() => toggleProjectExpanded(project.id)}
                        aria-label={
                          isExpanded
                            ? t(language, 'sidebar.hideProjectChats')
                            : t(language, 'sidebar.showProjectChats')
                        }
                        aria-expanded={isExpanded}
                      >
                        {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                      </button>

                      <button type="button" className="project-select-btn" onClick={() => openProject(project.id)}>
                        <div className="project-item-main">
                          <FolderOpen size={16} />
                          <span className="project-name">{project.name}</span>
                        </div>
                        <span className="project-meta">
                          {t(language, 'sidebar.projectMeta', {
                            chats: project.chatCount ?? projectChats.length,
                            sources: project.sourceCount ?? 0,
                          })}
                        </span>
                      </button>

                      <button
                        type="button"
                        className="delete-project-btn"
                        onClick={() => {
                          setDeleteProjectError('');
                          setProjectPendingDelete({ id: project.id, name: project.name });
                        }}
                        title={t(language, 'sidebar.deleteProject')}
                        aria-label={t(language, 'sidebar.deleteProject')}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>

                    {isExpanded ? (
                      projectChats.length > 0 ? (
                        <div className="project-chat-list">{projectChats.map(renderChatItem)}</div>
                      ) : (
                        <div className="project-empty">{t(language, 'sidebar.noProjectChats')}</div>
                      )
                    ) : null}
                  </DroppableProjectGroup>
                );
              })}
            </div>
          ) : null}

          <DroppableLooseChats isDragActive={activeDragChatId !== null}>
            {chatsByProject.looseChats.length > 0 ? (
              <>
                {chatsByProject.groupedByDate.map(({ key, chats: groupChats }) =>
                  groupChats.length > 0 ? (
                    <div key={key} className="history-group">
                      <p className="history-title">{t(language, `sidebar.${key}`)}</p>
                      {groupChats.map(renderChatItem)}
                    </div>
                  ) : null
                )}
              </>
            ) : null}
          </DroppableLooseChats>
        </div>

        <div className="sidebar-footer">
          {user ? (
            <div className="user-profile">
              <div className="user-avatar">
                <User size={18} />
              </div>
              <div className="user-info">
                <span className="user-name">{user.name}</span>
              </div>
            </div>
          ) : null}
          <button className="footer-item" onClick={logout}>
            <LogOut size={18} />
            <span className="footer-text">{t(language, 'sidebar.logout')}</span>
          </button>
          <button
            type="button"
            className={`footer-item ${isSettingsPage ? 'active' : ''}`}
            onClick={() => navigate('/settings?tab=general')}
          >
            <Settings size={18} />
            <span className="footer-text">{t(language, 'sidebar.settings')}</span>
          </button>
        </div>
      </div>

      {projectPendingDelete ? (
        <div
          className="confirm-delete-backdrop"
          role="presentation"
          onClick={() => {
            if (isDeletingProject) return;
            setProjectPendingDelete(null);
            setDeleteProjectError('');
          }}
        >
          <div
            className="confirm-delete-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-project-title"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="delete-project-title">{t(language, 'sidebar.deleteProjectTitle')}</h2>
            <p>{t(language, 'sidebar.deleteProjectBody', { name: projectPendingDelete.name })}</p>
            {deleteProjectError ? <p className="confirm-delete-error">{deleteProjectError}</p> : null}
            <div className="confirm-delete-actions">
              <button
                type="button"
                className="confirm-delete-cancel-btn"
                onClick={() => {
                  setProjectPendingDelete(null);
                  setDeleteProjectError('');
                }}
                disabled={isDeletingProject}
              >
                {t(language, 'sidebar.cancel')}
              </button>
              <button
                type="button"
                className="confirm-delete-confirm-btn"
                onClick={() => void handleConfirmDeleteProject()}
                disabled={isDeletingProject}
              >
                {isDeletingProject ? t(language, 'sidebar.deletingProject') : t(language, 'sidebar.deleteProject')}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <DragOverlay>
        {activeDragChat ? (
          <div className="drag-overlay-chat">
            <GripVertical size={14} />
            <MessageSquare size={14} />
            <span>{activeDragChat.title}</span>
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

type Chat = ReturnType<typeof useChat>['chats'][number];

interface DraggableChatItemProps {
  chat: Chat;
  isActive: boolean;
  onOpen: (id: string) => void;
  onRemove: (id: string) => void;
  language: UserLanguage;
}

function DraggableChatItem({ chat, isActive, onOpen, onRemove, language }: DraggableChatItemProps) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: chat.id });

  return (
    <div
      ref={setNodeRef}
      className={`history-item-wrapper ${isActive ? 'active' : ''} ${isDragging ? 'dragging' : ''}`}
    >
      <button
        type="button"
        className="drag-handle"
        aria-label="Arrastar chat"
        {...listeners}
        {...attributes}
        tabIndex={-1}
      >
        <GripVertical size={13} />
      </button>
      <button type="button" className="history-item" onClick={() => onOpen(chat.id)}>
        <MessageSquare size={16} style={{ flexShrink: 0, pointerEvents: 'none' }} />
        <span className="history-text">{chat.title}</span>
      </button>
      <button
        type="button"
        className="delete-chat-btn"
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          void onRemove(chat.id);
        }}
        title={t(language, 'sidebar.deleteChat')}
        aria-label={t(language, 'sidebar.deleteChat')}
      >
        <Trash2 size={14} style={{ pointerEvents: 'none' }} />
      </button>
    </div>
  );
}

interface DroppableProjectGroupProps {
  projectId: string;
  isDragActive: boolean;
  children: React.ReactNode;
}

function DroppableProjectGroup({ projectId, isDragActive, children }: DroppableProjectGroupProps) {
  const { setNodeRef, isOver } = useDroppable({ id: projectId });

  return (
    <div
      ref={setNodeRef}
      className={`project-group ${isDragActive ? 'drop-target' : ''} ${isOver ? 'drop-over' : ''}`}
    >
      {children}
    </div>
  );
}

interface DroppableLooseChatsProps {
  isDragActive: boolean;
  children: React.ReactNode;
}

function DroppableLooseChats({ isDragActive, children }: DroppableLooseChatsProps) {
  const { setNodeRef, isOver } = useDroppable({ id: 'loose-chats-drop' });

  return (
    <div
      ref={setNodeRef}
      className={`loose-chats-drop-zone ${isDragActive ? 'drop-target' : ''} ${isOver ? 'drop-over' : ''}`}
    >
      {children}
    </div>
  );
}
