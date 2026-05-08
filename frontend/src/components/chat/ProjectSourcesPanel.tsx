import { useEffect, useRef, useState } from 'react';
import { Download, FileStack, Loader2, Trash2, Upload } from 'lucide-react';
import { useChat } from '../../contexts/ChatContext';
import {
  deleteProjectSource,
  downloadProjectSource,
  getProjectSources,
  uploadProjectSources,
  type ProjectSource,
} from '../../services/projects.service';
import './ProjectSourcesPanel.css';

function formatBytes(sizeBytes: number) {
  if (sizeBytes < 1024) return `${sizeBytes} B`;
  if (sizeBytes < 1024 * 1024) return `${(sizeBytes / 1024).toFixed(1)} KB`;
  return `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatStatusLabel(source: ProjectSource) {
  if (source.status === 'ready') return 'Pronto';
  if (source.status === 'unsupported') return 'Nao suportado';
  return 'Erro';
}

export function ProjectSourcesPanel() {
  const { currentProject, refreshWorkspace } = useChat();
  const [sources, setSources] = useState<ProjectSource[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;

    async function loadSources() {
      if (!currentProject) {
        setSources([]);
        return;
      }

      try {
        setIsLoading(true);
        setError('');
        const res = await getProjectSources(currentProject.id);
        if (active) {
          setSources(res.sources);
        }
      } catch (loadError) {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : 'Falha ao carregar fontes.');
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
          ? `${res.sources.length} fonte(s) enviada(s), ${failedCount} falharam.`
          : `${res.sources.length} fonte(s) enviada(s).`
      );
      if (failedCount > 0) {
        setError(res.failed.map(item => `${item.originalName}: ${item.reason}`).join(' | '));
      }
      await refreshWorkspace();
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'Falha no upload.');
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
      setError(downloadError instanceof Error ? downloadError.message : 'Falha ao baixar fonte.');
    }
  }

  async function handleDelete(sourceId: string) {
    if (!currentProject) return;

    try {
      setError('');
      setFeedback('');
      await deleteProjectSource(currentProject.id, sourceId);
      setSources(prev => prev.filter(source => source.id !== sourceId));
      setFeedback('Fonte removida.');
      await refreshWorkspace();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Falha ao remover fonte.');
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
        {isUploading ? 'Enviando...' : 'Adicionar fontes'}
      </button>
    );
  }

  if (!currentProject) {
    return (
      <div className="project-sources-empty">
        <FileStack size={28} />
        <h2>Sem projeto ativo</h2>
        <p>Selecione ou crie projeto para gerenciar fontes permanentes.</p>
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
          <span className="project-sources-eyebrow">Sources</span>
          <h2>{currentProject.name}</h2>
          <p>Arquivos daqui entram como contexto base em todos chats deste projeto.</p>
        </div>
      </div>

      {feedback ? <p className="project-sources-feedback success">{feedback}</p> : null}
      {error ? <p className="project-sources-feedback error">{error}</p> : null}

      {isLoading ? (
        <div className="project-sources-loading">
          <Loader2 className="animate-spin" size={24} />
          <span>Carregando fontes...</span>
        </div>
      ) : sources.length === 0 ? (
        <div className="project-sources-empty">
          <FileStack size={28} />
          <h2>Nenhuma fonte ainda</h2>
          <p>Envie documentos, planilhas, PDFs ou imagens para virar contexto persistente.</p>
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
                      {new Date(source.createdAt).toLocaleString('pt-BR')}
                    </p>
                  </div>
                  <span className={`project-source-status ${source.status}`}>
                    {formatStatusLabel(source)}
                  </span>
                </div>

                {source.processingError ? (
                  <p className="project-source-error">{source.processingError}</p>
                ) : null}

                <div className="project-source-actions">
                  <button type="button" onClick={() => void handleDownload(source)}>
                    <Download size={15} />
                    Baixar
                  </button>
                  <button
                    type="button"
                    className="danger"
                    onClick={() => void handleDelete(source.id)}
                  >
                    <Trash2 size={15} />
                    Remover
                  </button>
                </div>
              </article>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
