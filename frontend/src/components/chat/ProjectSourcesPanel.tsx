import { useEffect, useRef, useState } from 'react';
import { Download, FileStack, Loader2, Trash2, Upload } from 'lucide-react';
import { useChat } from '../../contexts/ChatContext';
import { useAuth } from '../../contexts/AuthContext';
import { t } from '../../i18n';
import {
  deleteProjectSource,
  downloadProjectSource,
  getProjectSources,
  updateProjectInstructions,
  uploadProjectSources,
  type ProjectSource,
} from '../../services/projects.service';
import './ProjectSourcesPanel.css';

function formatBytes(sizeBytes: number) {
  if (sizeBytes < 1024) return `${sizeBytes} B`;
  if (sizeBytes < 1024 * 1024) return `${(sizeBytes / 1024).toFixed(1)} KB`;
  return `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatStatusLabel(
  source: ProjectSource,
  language: ReturnType<typeof useAuth>['settings']['language']
) {
  if (source.status === 'ready') return t(language, 'projectSources.ready');
  if (source.status === 'unsupported') return t(language, 'projectSources.unsupported');
  return t(language, 'projectSources.error');
}

export function ProjectSourcesPanel() {
  const { settings } = useAuth();
  const language = settings.language;
  const { currentProject, refreshWorkspace } = useChat();
  const [sources, setSources] = useState<ProjectSource[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [instructions, setInstructions] = useState('');
  const [instructionsSaving, setInstructionsSaving] = useState(false);
  const [instructionsFeedback, setInstructionsFeedback] = useState('');

  useEffect(() => {
    let active = true;

    async function loadSources() {
      if (!currentProject) {
        setSources([]);
        return;
      }

      setInstructions(currentProject.sourceInstructions ?? '');

      try {
        setIsLoading(true);
        setError('');
        const res = await getProjectSources(currentProject.id);
        if (active) {
          setSources(res.sources);
        }
      } catch (loadError) {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : t(language, 'projectSources.loadFailed'));
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }

    void loadSources();

    return () => {
      active = false;
    };
  }, [currentProject, refreshWorkspace]);

  async function handleUpload(files: FileList | null) {
    if (!currentProject || !files || files.length === 0) return;

    try {
      setIsUploading(true);
      setError('');
      setFeedback('');
      const res = await uploadProjectSources(currentProject.id, Array.from(files));
      const failedCount = res.failed.length;
      setSources(prev => [...prev, ...res.sources]);
      setFeedback(
        failedCount > 0
          ? t(language, 'projectSources.uploadSummaryPartial', {
              successCount: res.sources.length,
              failedCount,
            })
          : t(language, 'projectSources.uploadSummary', { count: res.sources.length })
      );
      if (failedCount > 0) {
        setError(res.failed.map(item => `${item.originalName}: ${item.reason}`).join(' | '));
      }
      await refreshWorkspace();
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : t(language, 'projectSources.uploadFailed'));
    } finally {
      if (inputRef.current) {
        inputRef.current.value = '';
      }
      setIsUploading(false);
    }
  }

  async function handleDownload(source: ProjectSource) {
    if (!currentProject) return;

    try {
      const blob = await downloadProjectSource(currentProject.id, source.id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = source.originalName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (downloadError) {
      setError(downloadError instanceof Error ? downloadError.message : t(language, 'projectSources.downloadFailed'));
    }
  }

  async function handleDelete(sourceId: string) {
    if (!currentProject) return;

    try {
      setError('');
      setFeedback('');
      await deleteProjectSource(currentProject.id, sourceId);
      setSources(prev => prev.filter(source => source.id !== sourceId));
      setFeedback(t(language, 'projectSources.removed'));
      await refreshWorkspace();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : t(language, 'projectSources.removeFailed'));
    }
  }

  async function handleSaveInstructions() {
    if (!currentProject) return;
    try {
      setInstructionsSaving(true);
      setInstructionsFeedback('');
      await updateProjectInstructions(currentProject.id, instructions);
      setInstructionsFeedback(t(language, 'projectSources.instructionsSaved'));
    } catch (saveError) {
      setInstructionsFeedback(
        saveError instanceof Error ? saveError.message : t(language, 'projectSources.saveFailed')
      );
    } finally {
      setInstructionsSaving(false);
    }
  }

  function renderUploadButton() {
    return (
      <button
        type="button"
        className="project-sources-upload-btn"
        onClick={() => inputRef.current?.click()}
        disabled={isUploading}
      >
        <Upload size={16} />
        {isUploading ? t(language, 'projectSources.uploading') : t(language, 'projectSources.addSources')}
      </button>
    );
  }

  if (!currentProject) {
    return (
      <div className="project-sources-empty">
        <FileStack size={28} />
        <h2>{t(language, 'projectSources.noActiveProject')}</h2>
        <p>{t(language, 'projectSources.noActiveProjectDesc')}</p>
      </div>
    );
  }

  return (
    <section className="project-sources-panel">
      <input
        ref={inputRef}
        type="file"
        multiple
        hidden
        onChange={(event) => {
          void handleUpload(event.target.files);
        }}
      />

      <div className="project-sources-header">
        <div>
          <span className="project-sources-eyebrow">{t(language, 'projectSources.title')}</span>
          <h2>{currentProject.name}</h2>
          <p>{t(language, 'projectSources.description')}</p>
        </div>
      </div>

      {feedback ? <p className="project-sources-feedback success">{feedback}</p> : null}
      {error ? <p className="project-sources-feedback error">{error}</p> : null}

      {isLoading ? (
        <div className="project-sources-loading">
          <Loader2 className="animate-spin" size={24} />
          <span>{t(language, 'projectSources.loading')}</span>
        </div>
      ) : sources.length === 0 ? (
        <div className="project-sources-empty">
          <FileStack size={28} />
          <h2>{t(language, 'projectSources.emptyTitle')}</h2>
          <p>{t(language, 'projectSources.emptyDescription')}</p>
          {renderUploadButton()}
        </div>
      ) : (
        <>
          <div className="project-sources-actions">{renderUploadButton()}</div>
          <div className="project-sources-list">
            {sources.map((source) => (
              <article key={source.id} className="project-source-card">
                <div className="project-source-main">
                  <div>
                    <h3>{source.originalName}</h3>
                    <p>
                      {source.mimeType} · {formatBytes(source.sizeBytes)} ·{' '}
                      {new Date(source.createdAt).toLocaleString(language)}
                    </p>
                  </div>
                  <span className={`project-source-status ${source.status}`}>
                    {formatStatusLabel(source, language)}
                  </span>
                </div>

                {source.processingError ? (
                  <p className="project-source-error">{source.processingError}</p>
                ) : null}

                <div className="project-source-actions">
                  <button type="button" onClick={() => void handleDownload(source)}>
                    <Download size={15} />
                    {t(language, 'projectSources.download')}
                  </button>
                  <button
                    type="button"
                    className="danger"
                    onClick={() => void handleDelete(source.id)}
                  >
                    <Trash2 size={15} />
                    {t(language, 'projectSources.remove')}
                  </button>
                </div>
              </article>
            ))}
          </div>
          <div className="project-sources-instructions">
            <h3>{t(language, 'projectSources.instructionsTitle')}</h3>
            <textarea
              className="project-sources-instructions-textarea"
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder={t(language, 'projectSources.instructionsPlaceholder')}
              rows={4}
            />
            <div className="project-sources-instructions-footer">
              {instructionsFeedback ? (
                <span className="project-sources-feedback success">{instructionsFeedback}</span>
              ) : (
                <span />
              )}
              <button
                type="button"
                className="project-sources-save-btn"
                onClick={() => void handleSaveInstructions()}
                disabled={instructionsSaving}
              >
                {instructionsSaving
                  ? t(language, 'projectSources.saving')
                  : t(language, 'projectSources.save')}
              </button>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
