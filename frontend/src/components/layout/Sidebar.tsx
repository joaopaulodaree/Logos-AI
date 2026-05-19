import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FolderOpen,
  FolderPlus,
  LogOut,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Settings,
  Trash2,
  User,
} from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useChat } from '../../contexts/ChatContext';
import { t } from '../../i18n';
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
    return (
      <div key={chat.id} className={`history-item-wrapper ${currentChatId === chat.id ? 'active' : ''}`}>
        <button type="button" className="history-item" onClick={() => openChat(chat.id)}>
          <MessageSquare size={16} style={{ flexShrink: 0, pointerEvents: 'none' }} />
          <span className="history-text">{chat.title}</span>
        </button>
        <button
          type="button"
          className="delete-chat-btn"
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            void removeChat(chat.id);
          }}
          title={t(language, 'sidebar.deleteChat')}
          aria-label={t(language, 'sidebar.deleteChat')}
        >
          <Trash2 size={14} style={{ pointerEvents: 'none' }} />
        </button>
      </div>
    );
  }

  return (
    <>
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

                return (
                  <div key={project.id} className="project-group">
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
                  </div>
                );
              })}
            </div>
          ) : null}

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
    </>
  );
}
