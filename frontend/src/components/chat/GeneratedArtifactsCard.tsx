import { useState } from 'react';
import { Download, LayoutDashboard, TriangleAlert } from 'lucide-react';
import type {
  GeneratedDashboardBlock,
  GeneratedDashboardExportTarget,
  GeneratedDashboardToolResult,
} from '../../services/chat.service';
import { downloadGeneratedDashboardExport } from '../../services/chat.service';
import { GeneratedChartCard } from './GeneratedChartCard';
import { GeneratedKpiCard } from './GeneratedKpiCard';
import { GeneratedTableCard } from './GeneratedTableCard';
import './GeneratedArtifactsCard.css';

type GeneratedArtifactsCardProps = {
  artifact: GeneratedDashboardToolResult;
  chatId?: string | null;
};

type RenderableBlock = Exclude<GeneratedDashboardBlock, { kind: 'dashboard' }>;

function getExportLabel(target: GeneratedDashboardExportTarget) {
  if (target.label) return target.label;
  return target.format === 'pdf' ? 'Exportar PDF' : 'Exportar XLSX';
}

function readErrorMessage(error: unknown) {
  if (!(error instanceof Error)) return 'Nao foi possivel baixar a exportacao.';

  try {
    const parsed = JSON.parse(error.message) as { error?: unknown };
    if (typeof parsed.error === 'string') return parsed.error;
  } catch {
    return error.message;
  }

  return error.message;
}

function renderBlock(block: GeneratedDashboardBlock) {
  switch (block.kind) {
    case 'chart':
      return <GeneratedChartCard block={block} />;
    case 'table':
      return <GeneratedTableCard block={block} />;
    case 'kpi':
      return <GeneratedKpiCard block={block} />;
    case 'error':
      return (
        <article className="generated-artifacts-error">
          <div className="generated-artifacts-error-heading">
            <TriangleAlert size={16} />
            <strong>{block.title ?? 'Erro'}</strong>
          </div>
          <p>{block.render?.message ?? block.description ?? 'Falha ao renderizar bloco.'}</p>
        </article>
      );
    default:
      return null;
  }
}

export function GeneratedArtifactsCard({ artifact, chatId }: GeneratedArtifactsCardProps) {
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const dashboardBlock = artifact.blocks.find((block) => block.kind === 'dashboard');
  const orderedBlockIds = dashboardBlock?.render?.blockIds ?? [];
  const layoutColumns = artifact.layout?.columns ?? dashboardBlock?.render?.layout?.columns ?? 12;
  const blockExportKeys = new Set(
    artifact.blocks.flatMap((block) =>
      (block.exports ?? []).map(
        (target) => `${target.format}:${target.scope ?? 'block'}:${target.artifactId ?? block.id}`
      )
    )
  );
  const dashboardExports = (artifact.exports ?? dashboardBlock?.exports ?? []).filter((target) => {
    const exportKey = `${target.format}:${target.scope ?? 'block'}:${target.artifactId ?? 'dashboard-root'}`;
    return !blockExportKeys.has(exportKey);
  });
  const nonContainerBlocks = artifact.blocks.filter(
    (block): block is RenderableBlock => block.kind !== 'dashboard'
  );
  const orderedBlocks =
    orderedBlockIds.length > 0
      ? orderedBlockIds
          .map((id) => nonContainerBlocks.find((block) => block.id === id))
          .filter((block): block is RenderableBlock => Boolean(block))
      : nonContainerBlocks;
  const kpiBlocks = orderedBlocks.filter((block) => block.kind === 'kpi');
  const contentBlocks = orderedBlocks.filter((block) => block.kind !== 'kpi');

  const handleExport = async (
    target: GeneratedDashboardExportTarget,
    fallbackLabel: string,
    event?: React.MouseEvent<HTMLButtonElement>
  ) => {
    if (!target.endpoint && (!chatId || !target.artifactId)) return;

    // Capture the target DOM element BEFORE any await, 
    // because React resets event.currentTarget after the synchronous event cycle.
    let captureEl: Element | null = null;
    if (event && target.format === 'pdf') {
      captureEl =
        target.scope === 'dashboard' || !target.artifactId || target.artifactId === 'dashboard-root'
          ? event.currentTarget.closest('.generated-artifacts-card')
          : event.currentTarget.closest('.generated-artifacts-grid-item') || event.currentTarget.closest('.generated-artifacts-card');
    }

    const key = `${target.artifactId ?? 'dashboard'}:${target.format}`;
    setDownloadingKey(key);
    setDownloadError(null);

    try {
      if (target.format === 'pdf' && captureEl) {
        const { default: html2canvas } = await import('html2canvas');
        const { default: jsPDF } = await import('jspdf');

        const el = captureEl;

        if (el) {
          const htmlEl = el as HTMLElement;
          htmlEl.classList.add('pdf-capture');
          const canvas = await html2canvas(htmlEl, {
            scale: 2,
            useCORS: true,
            backgroundColor: getComputedStyle(document.body).backgroundColor || '#212121',
          });
          htmlEl.classList.remove('pdf-capture');

          const imgData = canvas.toDataURL('image/png');
          const isLandscape = canvas.width > canvas.height;
          
          const pdf = new jsPDF({
            orientation: isLandscape ? 'landscape' : 'portrait',
            unit: 'px',
            format: [canvas.width, canvas.height],
          });

          pdf.addImage(imgData, 'PNG', 0, 0, canvas.width, canvas.height);
          pdf.save(target.fileName ?? fallbackLabel);

          setDownloadingKey(null);
          return;
        }
      }

      const blob = await downloadGeneratedDashboardExport(
        chatId ?? '',
        target.artifactId ?? 'replay-static',
        target.format,
        target.endpoint
      );
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = target.fileName ?? fallbackLabel;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (error) {
      setDownloadError(readErrorMessage(error));
    } finally {
      setDownloadingKey(null);
    }
  };

  return (
    <section 
      id={`artifact-card-${artifact.title ?? 'dashboard'}`}
      className={`generated-artifacts-card status-${artifact.status}`}
    >
      <header className="generated-artifacts-card-header">
        <div className="generated-artifacts-card-title">
          <LayoutDashboard size={18} />
          <div>
            <h3>{artifact.title ?? 'Dashboard gerado'}</h3>
            <p>{artifact.summary ?? artifact.message}</p>
          </div>
        </div>

        {dashboardExports.length > 0 ? (
          <div className="generated-artifacts-actions">
            {dashboardExports.map((target, index) => {
              const exportKey = `${target.artifactId ?? 'dashboard'}:${target.format}:${index}`;
              const isDownloading =
                downloadingKey === `${target.artifactId ?? 'dashboard'}:${target.format}`;

              return (
                <button
                  key={exportKey}
                  type="button"
                  className="generated-artifacts-export-btn primary"
                  onClick={(e) =>
                    void handleExport(
                      target,
                      target.fileName ?? `dashboard.${target.format}`,
                      e
                    )
                  }
                  disabled={(!target.endpoint && (!chatId || !target.artifactId)) || isDownloading}
                  title="Exporta um relatório de dados (formato texto)"
                >
                  <Download size={14} />
                  <span>{isDownloading ? 'Baixando...' : getExportLabel(target)}</span>
                </button>
              );
            })}
          </div>
        ) : null}
      </header>

      {artifact.dataset ? (
        <div className="generated-artifacts-meta">
          <span>{artifact.dataset.attachmentName ?? 'Dados do chat'}</span>
          {typeof artifact.dataset.rowCount === 'number' ? (
            <span>{artifact.dataset.rowCount} linhas</span>
          ) : null}
          {typeof artifact.dataset.columnCount === 'number' ? (
            <span>{artifact.dataset.columnCount} colunas</span>
          ) : null}
        </div>
      ) : null}

      {dashboardBlock?.render?.narrative ? (
        <p className="generated-artifacts-narrative">{dashboardBlock.render.narrative}</p>
      ) : null}

      {downloadError ? (
        <div className="generated-artifacts-download-error">{downloadError}</div>
      ) : null}

      {kpiBlocks.length > 0 ? (
        <div className="generated-artifacts-kpis">
          {kpiBlocks.map((block) => (
            <div
              id={`artifact-block-${block.id}`}
              key={block.id}
              className="generated-artifacts-grid-item"
              style={{
                ['--generated-col-span' as string]: String(
                  Math.min(block.layout?.w ?? 3, layoutColumns)
                ),
              }}
            >
              {renderBlock(block)}
            </div>
          ))}
        </div>
      ) : null}

      <div
        className="generated-artifacts-blocks"
        style={{ ['--generated-grid-columns' as string]: String(layoutColumns) }}
      >
        {contentBlocks.map((block) => (
          <div
            id={`artifact-block-${block.id}`}
            key={block.id}
            className={`generated-artifacts-grid-item kind-${block.kind}`}
            style={{
              ['--generated-col-span' as string]: String(
                Math.min(block.layout?.w ?? layoutColumns, layoutColumns)
              ),
            }}
          >
            {block.exports && block.exports.length > 0 ? (
              <div className="generated-artifacts-block-actions">
                {block.exports.map((target, index) => {
                  const exportKey = `${target.artifactId ?? block.id}:${target.format}:${index}`;
                  const isDownloading =
                    downloadingKey === `${target.artifactId ?? block.id}:${target.format}`;

                  return (
                    <button
                      key={exportKey}
                      type="button"
                      className="generated-artifacts-export-btn secondary"
                      onClick={(e) =>
                        void handleExport(
                          target,
                          target.fileName ?? `${block.id}.${target.format}`,
                          e
                        )
                      }
                      disabled={(!target.endpoint && (!chatId || !target.artifactId)) || isDownloading}
                    >
                      <Download size={14} />
                      <span>{isDownloading ? 'Baixando...' : getExportLabel(target)}</span>
                    </button>
                  );
                })}
              </div>
            ) : null}
            {renderBlock(block)}
          </div>
        ))}
      </div>
    </section>
  );
}
