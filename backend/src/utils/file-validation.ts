import path from 'node:path';

export const MAX_ATTACHMENTS_PER_MESSAGE = 5;
export const MAX_ATTACHMENT_SIZE_BYTES = 10 * 1024 * 1024;

export const dangerousAttachmentExtensions = new Set([
  '.bat',
  '.cmd',
  '.com',
  '.dll',
  '.exe',
  '.js',
  '.msi',
  '.ps1',
  '.scr',
  '.sh',
  '.vbs',
  '.zip',
]);

export const allowedAttachmentMimeTypesByExtension: Record<string, Set<string>> = {
  '.txt': new Set(['text/plain', 'application/octet-stream']),
  '.md': new Set(['text/markdown', 'text/plain', 'application/octet-stream']),
  '.pdf': new Set(['application/pdf']),
  '.png': new Set(['image/png']),
  '.jpg': new Set(['image/jpeg']),
  '.jpeg': new Set(['image/jpeg']),
  '.csv': new Set(['text/csv', 'application/csv', 'text/plain', 'application/vnd.ms-excel']),
  '.xlsx': new Set([
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/octet-stream',
  ]),
  '.xlsb': new Set([
    'application/vnd.ms-excel.sheet.binary.macroenabled.12',
    'application/octet-stream',
  ]),
  '.xls': new Set(['application/vnd.ms-excel', 'application/octet-stream']),
  '.json': new Set(['application/json', 'text/json', 'text/plain', 'application/octet-stream']),
  '.parquet': new Set([
    'application/vnd.apache.parquet',
    'application/x-parquet',
    'application/octet-stream',
  ]),
};

export const allowedAttachmentExtensions = new Set(
  Object.keys(allowedAttachmentMimeTypesByExtension)
);

export type UploadCandidate = {
  filename: string;
  mimeType?: string;
  sizeBytes: number;
};

export type AttachmentValidationResult =
  | {
      ok: true;
      extension: string;
      mimeType: string;
    }
  | {
      ok: false;
      reason: string;
    };

export type AttachmentCountValidationResult =
  | { ok: true }
  | { ok: false; reason: string };

function normalizeExtension(filename: string) {
  return path.extname(filename).trim().toLowerCase();
}

function normalizeMimeType(mimeType: string | undefined) {
  return (
    (mimeType || 'application/octet-stream').split(';')[0]?.trim().toLowerCase() ||
    'application/octet-stream'
  );
}

export function formatAttachmentSize(bytes: number) {
  const megabytes = bytes / (1024 * 1024);
  return `${megabytes.toFixed(megabytes >= 10 ? 0 : 1)} MB`;
}

export function formatFileSizeLimitError(sizeBytes: number) {
  return `Arquivo excede o limite de ${formatAttachmentSize(MAX_ATTACHMENT_SIZE_BYTES)} (${formatAttachmentSize(sizeBytes)}).`;
}

export function isAllowedAttachmentType(filename: string, mimeType?: string) {
  const extension = normalizeExtension(filename);
  const normalizedMime = normalizeMimeType(mimeType);
  const allowedMimeTypes = allowedAttachmentMimeTypesByExtension[extension];

  return Boolean(allowedMimeTypes?.has(normalizedMime));
}

export function validateUploadFile(candidate: UploadCandidate): AttachmentValidationResult {
  const extension = normalizeExtension(candidate.filename);
  const mimeType = normalizeMimeType(candidate.mimeType);

  if (!candidate.filename.trim()) {
    return { ok: false, reason: 'Nome do arquivo ausente.' };
  }

  if (!extension) {
    return { ok: false, reason: 'Arquivo sem extensao nao e permitido.' };
  }

  if (dangerousAttachmentExtensions.has(extension)) {
    return { ok: false, reason: 'Tipo de arquivo bloqueado por seguranca.' };
  }

  if (!allowedAttachmentExtensions.has(extension)) {
    return { ok: false, reason: `Tipo de arquivo nao permitido: ${extension}.` };
  }

  if (candidate.sizeBytes <= 0) {
    return { ok: false, reason: 'Arquivo vazio nao e permitido.' };
  }

  if (candidate.sizeBytes > MAX_ATTACHMENT_SIZE_BYTES) {
    return { ok: false, reason: formatFileSizeLimitError(candidate.sizeBytes) };
  }

  const allowedMimeTypes = allowedAttachmentMimeTypesByExtension[extension];
  if (!allowedMimeTypes?.has(mimeType)) {
    return {
      ok: false,
      reason: `Tipo MIME nao permitido para ${extension}: ${mimeType}.`,
    };
  }

  return { ok: true, extension, mimeType };
}

export function validateAttachmentCount(count: number): AttachmentCountValidationResult {
  if (count <= MAX_ATTACHMENTS_PER_MESSAGE) {
    return { ok: true };
  }

  return {
    ok: false,
    reason: `Limite de ${MAX_ATTACHMENTS_PER_MESSAGE} arquivos por mensagem excedido.`,
  };
}
