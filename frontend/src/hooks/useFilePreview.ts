import { useState, useEffect } from 'react';
import type { PendingAttachment } from '../components/chat/ChatInput';

const CSV_EXTENSIONS = new Set(['.csv']);
const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg']);
const CSV_MAX_BYTES = 2 * 1024 * 1024;
const CSV_MAX_DATA_ROWS = 5;

export type PreviewData =
  | { type: 'csv'; headers: string[]; rows: string[][] }
  | { type: 'image'; objectUrl: string }
  | { type: 'error'; message: string }
  | { type: 'none' };

function getExtension(filename: string): string {
  const i = filename.lastIndexOf('.');
  return i >= 0 ? filename.slice(i).toLowerCase() : '';
}

async function buildPreview(file: File): Promise<PreviewData> {
  const ext = getExtension(file.name);

  if (CSV_EXTENSIONS.has(ext)) {
    if (file.size === 0 || file.size > CSV_MAX_BYTES) return { type: 'none' };
    const text = await file.text();
    const lines = text.split(/\r?\n/).filter((l) => l.trim() !== '');
    if (lines.length === 0) return { type: 'none' };
    const headers = lines[0].split(',').map((c) => c.trim());
    const rows = lines
      .slice(1, 1 + CSV_MAX_DATA_ROWS)
      .map((l) => l.split(',').map((c) => c.trim()));
    return { type: 'csv', headers, rows };
  }

  if (IMAGE_EXTENSIONS.has(ext)) {
    const objectUrl = URL.createObjectURL(file);
    return { type: 'image', objectUrl };
  }

  return { type: 'none' };
}

export function useFilePreview(attachments: PendingAttachment[]): Map<string, PreviewData> {
  const [previews, setPreviews] = useState<Map<string, PreviewData>>(new Map());

  useEffect(() => {
    if (attachments.length === 0) {
      setPreviews(new Map());
      return;
    }

    const ids = new Set(attachments.map((a) => a.localId));
    const objectUrls: string[] = [];

    let cancelled = false;

    const run = async () => {
      const entries = await Promise.all(
        attachments.map(async (a) => {
          const preview = await buildPreview(a.file);
          if (preview.type === 'image') objectUrls.push(preview.objectUrl);
          return [a.localId, preview] as const;
        }),
      );

      // Stale-closure guard: discard results if effect was cleaned up before async resolved
      if (!cancelled) {
        setPreviews(new Map(entries.filter(([id]) => ids.has(id))));
      }
    };

    void run();

    return () => {
      cancelled = true;
      for (const url of objectUrls) {
        URL.revokeObjectURL(url);
      }
    };
  }, [attachments]);

  return previews;
}
