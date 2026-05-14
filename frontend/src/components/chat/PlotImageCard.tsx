import { useEffect, useMemo, useState } from 'react';
import { BarChart3, ImageOff, TriangleAlert } from 'lucide-react';
import type { PlotImageToolResult } from '../../services/chat.service';
import { getPlotArtifactImageUrl } from '../../services/chat.service';
import './PlotImageCard.css';

type PlotImageCardProps = {
  plotImage: PlotImageToolResult;
  chatId?: string | null;
};

type ImageLoadState =
  | { status: 'idle' | 'loading'; url?: undefined; error?: undefined }
  | { status: 'ready'; url: string; error?: undefined }
  | { status: 'error'; url?: undefined; error: string };

const chartTypeLabels: Record<NonNullable<PlotImageToolResult['plot']>['chartType'], string> = {
  bar: 'Barras',
  line: 'Linha',
  scatter: 'Dispersao',
  pie: 'Pizza',
  donut: 'Rosca',
  histogram: 'Histograma',
};

function formatBytes(sizeBytes: number) {
  if (sizeBytes < 1024) return `${sizeBytes} B`;
  if (sizeBytes < 1024 * 1024) return `${Math.round(sizeBytes / 102.4) / 10} KB`;
  return `${Math.round(sizeBytes / (1024 * 102.4)) / 10} MB`;
}

function buildMetadata(plotImage: PlotImageToolResult) {
  const items: string[] = [];

  if (plotImage.plot?.chartType) {
    items.push(chartTypeLabels[plotImage.plot.chartType]);
  }

  if (plotImage.plot?.x && plotImage.plot?.y) {
    items.push(`${plotImage.plot.x} x ${plotImage.plot.y}`);
  }

  if (plotImage.dataset?.attachmentName) {
    items.push(plotImage.dataset.attachmentName);
  }

  if (typeof plotImage.dataset?.rowCount === 'number') {
    items.push(`${plotImage.dataset.rowCount} linhas`);
  }

  if (typeof plotImage.dataset?.columnCount === 'number') {
    items.push(`${plotImage.dataset.columnCount} colunas`);
  }

  if (plotImage.image) {
    items.push(`${plotImage.image.width} x ${plotImage.image.height}`);
    items.push(formatBytes(plotImage.image.sizeBytes));
  }

  return items;
}

function readSafeErrorMessage(plotImage: PlotImageToolResult) {
  return plotImage.error?.cause || plotImage.message || 'Nao foi possivel gerar este grafico.';
}

export function PlotImageCard({ plotImage, chatId }: PlotImageCardProps) {
  const [imageState, setImageState] = useState<ImageLoadState>({ status: 'idle' });
  const metadata = useMemo(() => buildMetadata(plotImage), [plotImage]);
  const title = plotImage.title ?? 'Grafico gerado';
  const image = plotImage.image;
  const artifactId = plotImage.artifactId;

  useEffect(() => {
    if (plotImage.status !== 'ready' || !image || !artifactId) {
      setImageState({ status: 'idle' });
      return;
    }

    const imageEndpoint = image.endpoint;
    const plotArtifactId = artifactId;
    let cancelled = false;
    let objectUrl: string | null = null;

    async function loadImage() {
      setImageState({ status: 'loading' });

      try {
        const token = localStorage.getItem('auth_token');
        const response = await fetch(
          getPlotArtifactImageUrl(chatId ?? '', plotArtifactId, imageEndpoint),
          {
            headers: {
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
          }
        );

        if (!response.ok) {
          throw new Error('Nao foi possivel carregar a imagem do grafico.');
        }

        objectUrl = URL.createObjectURL(await response.blob());

        if (cancelled) {
          URL.revokeObjectURL(objectUrl);
          return;
        }

        setImageState({ status: 'ready', url: objectUrl });
      } catch {
        if (!cancelled) {
          setImageState({
            status: 'error',
            error: 'Nao foi possivel carregar a imagem do grafico.',
          });
        }
      }
    }

    void loadImage();

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [artifactId, chatId, image, plotImage.status]);

  if (plotImage.status === 'error') {
    return (
      <section className="plot-image-card status-error" aria-label="Erro ao gerar grafico">
        <header className="plot-image-card-header">
          <div className="plot-image-card-title">
            <TriangleAlert size={18} />
            <div>
              <h3>{title}</h3>
              <p>{readSafeErrorMessage(plotImage)}</p>
            </div>
          </div>
        </header>
        {plotImage.error?.clarificationPrompt ? (
          <p className="plot-image-clarification">{plotImage.error.clarificationPrompt}</p>
        ) : null}
      </section>
    );
  }

  const aspectRatio =
    image && image.width > 0 && image.height > 0
      ? `${image.width} / ${image.height}`
      : '16 / 9';

  return (
    <section className="plot-image-card status-ready" aria-label={title}>
      <header className="plot-image-card-header">
        <div className="plot-image-card-title">
          <BarChart3 size={18} />
          <div>
            <h3>{title}</h3>
            <p>{plotImage.message}</p>
          </div>
        </div>
      </header>

      {metadata.length > 0 ? (
        <div className="plot-image-meta">
          {metadata.map((item) => (
            <span key={item}>{item}</span>
          ))}
        </div>
      ) : null}

      <div className="plot-image-frame" style={{ aspectRatio }}>
        {imageState.status === 'ready' ? (
          <img
            src={imageState.url}
            width={image?.width}
            height={image?.height}
            alt={title}
          />
        ) : imageState.status === 'error' ? (
          <div className="plot-image-load-error" role="status">
            <ImageOff size={20} />
            <span>{imageState.error}</span>
          </div>
        ) : (
          <div className="plot-image-loading" role="status">
            Carregando grafico...
          </div>
        )}
      </div>
    </section>
  );
}
