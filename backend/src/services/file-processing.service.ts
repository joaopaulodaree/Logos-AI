import { parse as parseCsv } from 'csv-parse/sync';
import ExcelJS from 'exceljs';
import { PDFParse } from 'pdf-parse';
import type {
  AttachmentProcessingStatus,
  AttachmentRecord,
} from './attachments.repository.js';

const MAX_EXTRACTED_TEXT_CHARS = 30_000;
const CSV_SAMPLE_ROWS = 25;
const XLSX_SAMPLE_ROWS_PER_SHEET = 20;
const MAX_COLUMNS = 50;

export const DASHBOARD_DATASET_ATTACHMENT_EXTENSIONS = new Set([
  '.csv',
  '.xlsx',
  '.xlsb',
  '.xls',
  '.json',
  '.parquet',
  '.txt',
]);

export type ProcessedAttachment = {
  extractedText?: string;
  processingStatus: AttachmentProcessingStatus;
  processingError?: string;
};

export type UploadFileForProcessing = {
  originalName: string;
  extension: string;
  mimeType: string;
  content: Buffer;
};

type TruncatedText = {
  text: string;
  truncated: boolean;
};

export function isDashboardDatasetAttachmentExtension(extension: string) {
  return DASHBOARD_DATASET_ATTACHMENT_EXTENSIONS.has(extension.toLowerCase());
}

function cleanText(value: string) {
  return value
    .replace(/\r/g, '\n')
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/\n\s+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function truncateAttachmentText(
  text: string,
  maxChars = MAX_EXTRACTED_TEXT_CHARS
): TruncatedText {
  if (text.length <= maxChars) {
    return { text, truncated: false };
  }

  return {
    text: `${text.slice(0, maxChars).trimEnd()}\n\n[Conteudo truncado por limite de tamanho.]`,
    truncated: true,
  };
}

function formatCellValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString();

  if (typeof value === 'object') {
    const candidate = value as {
      text?: unknown;
      result?: unknown;
      formula?: unknown;
      hyperlink?: unknown;
      richText?: Array<{ text?: unknown }>;
    };

    if (typeof candidate.text === 'string') return candidate.text;
    if (candidate.result !== undefined) return formatCellValue(candidate.result);
    if (typeof candidate.formula === 'string') return `=${candidate.formula}`;
    if (typeof candidate.hyperlink === 'string') return candidate.hyperlink;
    if (Array.isArray(candidate.richText)) {
      return candidate.richText
        .map((part) => (typeof part.text === 'string' ? part.text : ''))
        .join('');
    }
  }

  return String(value);
}

function formatMarkdownTable(headers: string[], rows: string[][]) {
  if (headers.length === 0) return '';

  const safeHeaders = headers.map((header, index) => header || `Coluna ${index + 1}`);
  const lines = [
    `| ${safeHeaders.join(' | ')} |`,
    `| ${safeHeaders.map(() => '---').join(' | ')} |`,
  ];

  for (const row of rows) {
    lines.push(`| ${safeHeaders.map((_, index) => row[index] ?? '').join(' | ')} |`);
  }

  return lines.join('\n');
}

function rowsToTableContext(rows: string[][]) {
  if (rows.length === 0) return 'Arquivo tabular sem linhas extraidas.';

  const headers = rows[0]?.slice(0, MAX_COLUMNS) ?? [];
  const sampleRows = rows.slice(1, CSV_SAMPLE_ROWS + 1).map((row) => row.slice(0, MAX_COLUMNS));
  const columnNotice =
    (rows[0]?.length ?? 0) > MAX_COLUMNS
      ? `\n[Mostrando primeiras ${MAX_COLUMNS} colunas.]`
      : '';
  const rowNotice =
    rows.length - 1 > CSV_SAMPLE_ROWS
      ? `\n[Mostrando primeiras ${CSV_SAMPLE_ROWS} linhas de dados.]`
      : '';

  return [
    `Colunas: ${headers.length}`,
    `Linhas de dados: ${Math.max(rows.length - 1, 0)}`,
    columnNotice.trim(),
    rowNotice.trim(),
    '',
    formatMarkdownTable(headers, sampleRows),
  ]
    .filter(Boolean)
    .join('\n');
}

function decodeUtf8(buffer: Buffer) {
  return cleanText(buffer.toString('utf8').replace(/^\uFEFF/, ''));
}

function processTextFile(file: UploadFileForProcessing): ProcessedAttachment {
  const text = decodeUtf8(file.content);
  const limited = truncateAttachmentText(text);

  return {
    extractedText: limited.text,
    processingStatus: 'ready',
  };
}

function processCsvFile(file: UploadFileForProcessing): ProcessedAttachment {
  const content = file.content.toString('utf8').replace(/^\uFEFF/, '');
  const records = parseCsv(content, {
    bom: true,
    relax_column_count: true,
    skip_empty_lines: true,
    trim: true,
  }) as unknown[][];

  const rows = records.map((row) => row.map(formatCellValue));
  const context = [
    `Arquivo CSV: ${file.originalName}`,
    rowsToTableContext(rows),
  ].join('\n\n');
  const limited = truncateAttachmentText(context);

  return {
    extractedText: limited.text,
    processingStatus: 'ready',
  };
}

async function processXlsxFile(file: UploadFileForProcessing): Promise<ProcessedAttachment> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(file.content as any);

  const sheetSummaries: string[] = [];

  workbook.eachSheet((worksheet) => {
    const rows: string[][] = [];

    worksheet.eachRow({ includeEmpty: false }, (row) => {
      if (rows.length > XLSX_SAMPLE_ROWS_PER_SHEET) return;

      const values = Array.isArray(row.values) ? row.values.slice(1) : [];
      rows.push(values.slice(0, MAX_COLUMNS).map(formatCellValue));
    });

    const rowCount = worksheet.actualRowCount || worksheet.rowCount;
    const columnCount = worksheet.actualColumnCount || worksheet.columnCount;
    const rowNotice =
      rowCount > XLSX_SAMPLE_ROWS_PER_SHEET
        ? `\n[Mostrando primeiras ${XLSX_SAMPLE_ROWS_PER_SHEET} linhas nao vazias.]`
        : '';
    const columnNotice =
      columnCount > MAX_COLUMNS
        ? `\n[Mostrando primeiras ${MAX_COLUMNS} colunas.]`
        : '';

    sheetSummaries.push(
      [
        `Planilha: ${worksheet.name}`,
        `Linhas: ${rowCount}`,
        `Colunas: ${columnCount}`,
        columnNotice.trim(),
        rowNotice.trim(),
        '',
        formatMarkdownTable(rows[0] ?? [], rows.slice(1)),
      ]
        .filter(Boolean)
        .join('\n')
    );
  });

  const context = [
    `Arquivo XLSX: ${file.originalName}`,
    `Abas: ${workbook.worksheets.length}`,
    '',
    sheetSummaries.join('\n\n---\n\n') || 'Nenhuma aba com dados foi extraida.',
  ].join('\n');
  const limited = truncateAttachmentText(context);

  return {
    extractedText: limited.text,
    processingStatus: 'ready',
  };
}

async function processPdfFile(file: UploadFileForProcessing): Promise<ProcessedAttachment> {
  const parser = new PDFParse({ data: file.content });

  try {
    const result = await parser.getText();
    const text = cleanText(result.text ?? '');

    if (!text) {
      return {
        processingStatus: 'error',
        processingError:
          'Nao foi possivel extrair texto selecionavel deste PDF. O arquivo pode ser escaneado ou conter apenas imagens.',
      };
    }

    const limited = truncateAttachmentText(
      [`Arquivo PDF: ${file.originalName}`, '', text].join('\n')
    );

    return {
      extractedText: limited.text,
      processingStatus: 'ready',
    };
  } finally {
    await parser.destroy();
  }
}

function processImageFile(file: UploadFileForProcessing): ProcessedAttachment {
  return {
    extractedText: [
      `Imagem anexada: ${file.originalName}`,
      `Tipo: ${file.mimeType}`,
      'Conteudo visual sera enviado ao modelo multimodal.',
    ].join('\n'),
    processingStatus: 'ready',
  };
}

function toSafeProcessingError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return `Falha ao processar arquivo: ${message.slice(0, 300)}`;
}

export async function processUploadBuffer(
  file: UploadFileForProcessing
): Promise<ProcessedAttachment> {
  try {
    switch (file.extension) {
      case '.txt':
      case '.md':
      case '.json':
        return processTextFile(file);
      case '.csv':
        return processCsvFile(file);
      case '.xlsx':
        return await processXlsxFile(file);
      case '.xls':
      case '.xlsb':
      case '.parquet':
        return {
          processingStatus: 'unsupported',
          processingError:
            `O formato ${file.extension} foi aceito no upload, mas o parser estruturado ainda nao esta habilitado.`,
        };
      case '.pdf':
        return await processPdfFile(file);
      case '.png':
      case '.jpg':
      case '.jpeg':
        return processImageFile(file);
      default:
        return {
          processingStatus: 'unsupported',
          processingError: `Tipo de arquivo ainda nao suportado: ${file.extension}.`,
        };
    }
  } catch (error) {
    return {
      processingStatus: 'error',
      processingError: toSafeProcessingError(error),
    };
  }
}

export async function processAttachment(
  attachment: AttachmentRecord
): Promise<ProcessedAttachment> {
  return processUploadBuffer({
    originalName: attachment.originalName,
    extension: attachment.extension,
    mimeType: attachment.mimeType,
    content: attachment.content,
  });
}

export function buildAttachmentTextContext(attachment: AttachmentRecord) {
  const header = [
    `[Arquivo]`,
    `id: ${attachment.id}`,
    `nome: ${attachment.originalName}`,
    `tipo: ${attachment.mimeType}`,
    `tamanho_bytes: ${attachment.sizeBytes}`,
    `status: ${attachment.processingStatus}`,
  ];

  if (attachment.processingError) {
    header.push(`erro: ${attachment.processingError}`);
  }

  if (!attachment.extractedText) {
    return header.join('\n');
  }

  return `${header.join('\n')}\nconteudo_extraido:\n${attachment.extractedText}`;
}

export function isImageAttachment(attachment: Pick<AttachmentRecord, 'extension' | 'mimeType'>) {
  return (
    ['.png', '.jpg', '.jpeg'].includes(attachment.extension) &&
    ['image/png', 'image/jpeg'].includes(attachment.mimeType)
  );
}
