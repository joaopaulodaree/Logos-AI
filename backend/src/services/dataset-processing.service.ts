import { parse as parseCsv } from 'csv-parse/sync';
import ExcelJS from 'exceljs';
import type { AttachmentRecord } from './attachments.repository.js';

const MAX_DATASET_ROWS = 200_000;
const MAX_MATERIALIZED_ROWS = 5_000;
const MAX_COLUMN_COUNT = 100;
const MAX_DISTINCT_SAMPLE_VALUES = 12;
const MIN_AMBIGUOUS_SHEET_SCORE = 8;
const AMBIGUOUS_SHEET_SCORE_DELTA = 2;

const NULL_LIKE_TOKENS = new Set([
  '',
  '-',
  '--',
  'n/a',
  'na',
  'null',
  'nil',
  'none',
  'sem valor',
  'vazio',
]);

export type DatasetSourceType = 'attachment' | 'message_text';

export type DatasetColumnType = 'string' | 'number' | 'date' | 'boolean' | 'null' | 'mixed';

export type DatasetValue = string | number | boolean | null;

export type DatasetRow = Record<string, DatasetValue>;

export type DatasetWarning = {
  code:
    | 'rows_truncated'
    | 'columns_truncated'
    | 'sheet_auto_selected'
    | 'sheet_ambiguous'
    | 'tabular_snippet_extracted'
    | 'unsupported_attachment_format';
  message: string;
};

export type DatasetColumnProfile = {
  key: string;
  label: string;
  index: number;
  sourceName?: string;
  type: DatasetColumnType;
  nullCount: number;
  nonNullCount: number;
  distinctSample: DatasetValue[];
};

export type DatasetSheetCandidate = {
  name: string;
  rowCount: number;
  columnCount: number;
  score: number;
  reasons: string[];
};

export type StructuredDataset = {
  sourceType: DatasetSourceType;
  name?: string;
  attachmentId?: string;
  sheetName?: string;
  rowCount: number;
  materializedRowCount: number;
  columnCount: number;
  truncatedRows: boolean;
  truncatedColumns: boolean;
  sampled: boolean;
  columns: DatasetColumnProfile[];
  rows: DatasetRow[];
  warnings: DatasetWarning[];
};

export type DatasetProcessingReadyResult = {
  status: 'ready';
  dataset: StructuredDataset;
};

export type DatasetProcessingClarificationResult = {
  status: 'clarification_required';
  reason: string;
  candidates: DatasetSheetCandidate[];
};

export type DatasetProcessingFailureResult = {
  status: 'error' | 'unsupported';
  reason: string;
};

export type DatasetProcessingResult =
  | DatasetProcessingReadyResult
  | DatasetProcessingClarificationResult
  | DatasetProcessingFailureResult;

export type DatasetProcessingOptions = {
  sourceName?: string;
  promptText?: string;
};

type ParsedTabularSource = {
  headers: string[];
  rows: Array<Array<unknown>>;
  warnings?: DatasetWarning[];
};

type NormalizedCell = {
  value: DatasetValue;
  inferredType: Exclude<DatasetColumnType, 'mixed'>;
};

type SheetExtraction = {
  candidate: DatasetSheetCandidate;
  parsed: ParsedTabularSource;
};

export async function processAttachmentToDataset(
  attachment: AttachmentRecord,
  options: DatasetProcessingOptions = {}
): Promise<DatasetProcessingResult> {
  const sourceName = options.sourceName ?? attachment.originalName;

  try {
    switch (attachment.extension) {
      case '.csv':
        return buildReadyDatasetResult(
          parseDelimitedText(attachment.content.toString('utf8'), sourceName),
          {
            sourceType: 'attachment',
            name: attachment.originalName,
            attachmentId: attachment.id,
          }
        );
      case '.json':
      case '.txt':
      case '.md':
        return processTextToDataset(attachment.content.toString('utf8'), {
          ...options,
          sourceName: attachment.originalName,
        }, attachment.id);
      case '.xlsx':
        return processWorkbookToDataset(attachment.content, attachment, options);
      case '.xls':
      case '.xlsb':
      case '.parquet':
        return {
          status: 'unsupported',
          reason: `O formato ${attachment.extension} foi aceito no upload, mas ainda nao pode ser convertido em dataset estruturado nesta etapa.`,
        };
      default:
        return {
          status: 'unsupported',
          reason: `Formato de anexo nao suportado para dataset: ${attachment.extension}.`,
        };
    }
  } catch (error) {
    return {
      status: 'error',
      reason: toSafeDatasetError(error),
    };
  }
}

export function processTextToDataset(
  text: string,
  options: DatasetProcessingOptions = {},
  attachmentId?: string
): DatasetProcessingResult {
  const sourceName = options.sourceName ?? 'texto colado';
  const trimmed = stripBom(text).trim();

  if (!trimmed) {
    return {
      status: 'error',
      reason: 'Nenhum conteudo tabular foi encontrado para analise.',
    };
  }

  try {
    const jsonCandidate = tryParseJsonDataset(trimmed);
    if (jsonCandidate) {
      return buildReadyDatasetResult(jsonCandidate, {
        sourceType: attachmentId ? 'attachment' : 'message_text',
        name: sourceName,
        attachmentId,
      });
    }

    const markdownCandidate = tryParseMarkdownTable(trimmed);
    if (markdownCandidate) {
      return buildReadyDatasetResult(markdownCandidate, {
        sourceType: attachmentId ? 'attachment' : 'message_text',
        name: sourceName,
        attachmentId,
      });
    }

    const extractedBlock = extractLikelyTabularBlock(trimmed);
    if (extractedBlock) {
      const parsed = parseDelimitedOrFixedWidth(extractedBlock);
      if (parsed) {
        const warnings: DatasetWarning[] = [];
        if (extractedBlock !== trimmed) {
          warnings.push({
            code: 'tabular_snippet_extracted',
            message:
              'Um trecho tabular foi extraido do texto maior para montar o dataset.',
          });
        }
        parsed.warnings = [...(parsed.warnings ?? []), ...warnings];
        return buildReadyDatasetResult(parsed, {
          sourceType: attachmentId ? 'attachment' : 'message_text',
          name: sourceName,
          attachmentId,
        });
      }
    }
  } catch (error) {
    return {
      status: 'error',
      reason: toSafeDatasetError(error),
    };
  }

  return {
    status: 'error',
    reason:
      'Nao consegui identificar uma tabela ou estrutura tabular confiavel no conteudo enviado.',
  };
}

async function processWorkbookToDataset(
  content: Buffer,
  attachment: AttachmentRecord,
  options: DatasetProcessingOptions
): Promise<DatasetProcessingResult> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(content as any);

  const extractions: SheetExtraction[] = [];

  workbook.eachSheet((worksheet) => {
    const parsed = extractWorksheetRows(worksheet);
    if (!parsed || parsed.headers.length === 0 || parsed.rows.length === 0) {
      return;
    }

    extractions.push({
      candidate: scoreWorksheetCandidate(worksheet.name, parsed, options.promptText),
      parsed,
    });
  });

  if (extractions.length === 0) {
    return {
      status: 'error',
      reason: 'Nenhuma aba com dados tabulares legiveis foi encontrada nesta planilha.',
    };
  }

  extractions.sort((left, right) => right.candidate.score - left.candidate.score);
  const best = extractions[0];
  const second = extractions[1];

  if (
    best &&
    second &&
    best.candidate.score >= MIN_AMBIGUOUS_SHEET_SCORE &&
    second.candidate.score >= MIN_AMBIGUOUS_SHEET_SCORE &&
    best.candidate.score - second.candidate.score <= AMBIGUOUS_SHEET_SCORE_DELTA
  ) {
    return {
      status: 'clarification_required',
      reason:
        'Encontrei mais de uma aba plausivel para analise e preciso que voce escolha qual usar.',
      candidates: extractions.slice(0, 3).map((item) => item.candidate),
    };
  }

  const result = buildReadyDatasetResult(best.parsed, {
    sourceType: 'attachment',
    name: attachment.originalName,
    attachmentId: attachment.id,
    sheetName: best.candidate.name,
  });

  if (result.status === 'ready' && extractions.length > 1) {
    result.dataset.warnings.push({
      code: 'sheet_auto_selected',
      message: `A aba "${best.candidate.name}" foi selecionada automaticamente para a analise.`,
    });
  }

  return result;
}

function buildReadyDatasetResult(
  parsed: ParsedTabularSource,
  context: {
    sourceType: DatasetSourceType;
    name?: string;
    attachmentId?: string;
    sheetName?: string;
  }
): DatasetProcessingReadyResult {
  if (parsed.headers.length === 0 || parsed.rows.length === 0) {
    throw new Error('Nenhuma estrutura tabular valida foi encontrada no conteudo informado.');
  }

  const normalizedHeaders = normalizeHeaders(parsed.headers);
  const boundedRows =
    parsed.rows.length > MAX_DATASET_ROWS
      ? parsed.rows.slice(0, MAX_DATASET_ROWS)
      : parsed.rows;
  const normalizedRows = boundedRows.map((row) =>
    normalizeRowLength(row, normalizedHeaders.length)
  );
  const columnProfiles = buildColumnProfiles(normalizedHeaders, normalizedRows);
  const warnings = [...(parsed.warnings ?? [])];
  const exceededDatasetLimit = parsed.rows.length > MAX_DATASET_ROWS;

  if (exceededDatasetLimit) {
    warnings.push({
      code: 'rows_truncated',
      message: `O dataset excedeu o limite inicial de ${MAX_DATASET_ROWS} linhas; o restante foi truncado para manter o processamento seguro.`,
    });
  }

  const totalRows = normalizedRows.length;
  const totalColumns = normalizedHeaders.length;
  const materializedRows =
    totalRows > MAX_MATERIALIZED_ROWS
      ? normalizedRows.slice(0, MAX_MATERIALIZED_ROWS)
      : normalizedRows;
  const visibleHeaders =
    totalColumns > MAX_COLUMN_COUNT
      ? normalizedHeaders.slice(0, MAX_COLUMN_COUNT)
      : normalizedHeaders;

  if (totalRows > MAX_MATERIALIZED_ROWS) {
    warnings.push({
      code: 'rows_truncated',
      message: `O dataset possui ${totalRows} linhas; apenas ${MAX_MATERIALIZED_ROWS} foram materializadas para manter o processamento seguro.`,
    });
  }

  if (totalColumns > MAX_COLUMN_COUNT) {
    warnings.push({
      code: 'columns_truncated',
      message: `O dataset possui ${totalColumns} colunas; apenas ${MAX_COLUMN_COUNT} foram mantidas para a etapa inicial de analise.`,
    });
  }

  return {
    status: 'ready',
    dataset: {
      sourceType: context.sourceType,
      name: context.name,
      attachmentId: context.attachmentId,
      sheetName: context.sheetName,
      rowCount: totalRows,
      materializedRowCount: materializedRows.length,
      columnCount: visibleHeaders.length,
      truncatedRows: totalRows > MAX_MATERIALIZED_ROWS,
      truncatedColumns: totalColumns > MAX_COLUMN_COUNT,
      sampled: totalRows > MAX_MATERIALIZED_ROWS,
      columns: columnProfiles.slice(0, MAX_COLUMN_COUNT),
      rows: materializedRows.map((row) => toDatasetRow(visibleHeaders, row)),
      warnings,
    },
  };
}

function tryParseJsonDataset(text: string): ParsedTabularSource | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    return null;
  }

  if (Array.isArray(parsed)) {
    if (parsed.length === 0) {
      return { headers: [], rows: [] };
    }

    if (parsed.every((item) => item && typeof item === 'object' && !Array.isArray(item))) {
      const objectRows = parsed as Array<Record<string, unknown>>;
      const headers = uniqueInOrder(objectRows.flatMap((row) => Object.keys(row)));
      const rows = objectRows.map((row) => headers.map((header) => row[header]));
      return { headers, rows };
    }

    if (parsed.every(Array.isArray)) {
      const matrix = parsed as Array<Array<unknown>>;
      const headerRow = matrix[0] ?? [];
      const headers = headerRow.map((value, index) =>
        typeof value === 'string' && value.trim() ? value : `coluna_${index + 1}`
      );
      return {
        headers,
        rows: matrix.slice(1),
      };
    }
  }

  if (parsed && typeof parsed === 'object') {
    const entries = Object.entries(parsed as Record<string, unknown>);
    const tabularEntry = entries.find(([, value]) => Array.isArray(value));
    if (!tabularEntry) return null;

    return tryParseJsonDataset(JSON.stringify(tabularEntry[1]));
  }

  return null;
}

function tryParseMarkdownTable(text: string): ParsedTabularSource | null {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  for (let index = 0; index < lines.length - 1; index += 1) {
    const headerLine = lines[index];
    const separatorLine = lines[index + 1];

    if (!looksLikeMarkdownTableSeparator(separatorLine) || !headerLine.includes('|')) {
      continue;
    }

    const tableLines = [headerLine, separatorLine];
    for (let cursor = index + 2; cursor < lines.length; cursor += 1) {
      if (!lines[cursor].includes('|')) break;
      tableLines.push(lines[cursor]);
    }

    const headers = splitMarkdownRow(tableLines[0]);
    const rows = tableLines.slice(2).map(splitMarkdownRow);
    if (headers.length > 0 && rows.length > 0) {
      return { headers, rows };
    }
  }

  return null;
}

function extractLikelyTabularBlock(text: string) {
  const normalized = text.replace(/\r\n/g, '\n');
  const blocks = normalized
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean);
  const lineRuns = extractTabularLineRuns(normalized);
  const candidates = [normalized, ...blocks, ...lineRuns]
    .filter(Boolean)
    .map((candidate) => ({
      candidate,
      score: getTabularScore(candidate),
    }))
    .filter((entry) => entry.score > 0)
    .sort((left, right) => right.score - left.score);

  return candidates[0]?.candidate;
}

function looksLikeTabularText(text: string) {
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length < 2) return false;

  const delimiterMatches = lines.filter(
    (line) =>
      countOccurrences(line, ',') >= 1 ||
      countOccurrences(line, ';') >= 1 ||
      countOccurrences(line, '\t') >= 1 ||
      countOccurrences(line, '|') >= 2 ||
      /\S+\s{2,}\S+/.test(line)
  );

  return delimiterMatches.length >= 2;
}

function extractTabularLineRuns(text: string) {
  const lines = text
    .split('\n')
    .map((line) => line.trimEnd());
  const runs: string[] = [];
  let currentRun: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (currentRun.length >= 2) {
        runs.push(currentRun.join('\n').trim());
      }
      currentRun = [];
      continue;
    }

    if (isLikelyTabularLine(trimmed)) {
      currentRun.push(trimmed);
      continue;
    }

    if (currentRun.length >= 2) {
      runs.push(currentRun.join('\n').trim());
    }
    currentRun = [];
  }

  if (currentRun.length >= 2) {
    runs.push(currentRun.join('\n').trim());
  }

  return runs;
}

function isLikelyTabularLine(line: string) {
  return (
    countOccurrences(line, ',') >= 1 ||
    countOccurrences(line, ';') >= 1 ||
    countOccurrences(line, '\t') >= 1 ||
    countOccurrences(line, '|') >= 2 ||
    /\S+\s{2,}\S+/.test(line)
  );
}

function getTabularScore(text: string) {
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length < 2) return 0;

  const tabularLines = lines.filter(isLikelyTabularLine).length;
  const nonTabularLines = lines.length - tabularLines;

  if (tabularLines < 2) return 0;

  return tabularLines * 10 - nonTabularLines * 5;
}

function parseDelimitedOrFixedWidth(text: string): ParsedTabularSource | null {
  return (
    tryParseDelimited(text, detectDelimiter(text)) ??
    tryParseDelimited(text, ';') ??
    tryParseDelimited(text, '\t') ??
    tryParseDelimited(text, '|') ??
    tryParseFixedWidth(text)
  );
}

function parseDelimitedText(text: string, _sourceName?: string): ParsedTabularSource {
  return parseDelimitedOrFixedWidth(stripBom(text)) ?? {
    headers: [],
    rows: [],
  };
}

function tryParseDelimited(text: string, delimiter: string | null): ParsedTabularSource | null {
  if (!delimiter) return null;

  const records = parseCsv(stripBom(text), {
    bom: true,
    columns: false,
    delimiter,
    relax_column_count: true,
    skip_empty_lines: true,
    trim: true,
  }) as Array<Array<unknown>>;

  if (records.length < 2) return null;
  const headerRow = records[0] ?? [];
  if (headerRow.length < 2) return null;

  return {
    headers: headerRow.map((value, index) =>
      typeof value === 'string' && value.trim() ? value : `coluna_${index + 1}`
    ),
    rows: records.slice(1),
  };
}

function tryParseFixedWidth(text: string): ParsedTabularSource | null {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter(Boolean);

  if (lines.length < 2) return null;

  const splitRows = lines.map((line) => line.split(/\s{2,}/).map((part) => part.trim()));
  const columnCount = splitRows[0]?.length ?? 0;

  if (columnCount < 2 || splitRows.some((row) => row.length !== columnCount)) {
    return null;
  }

  return {
    headers: splitRows[0].map((value, index) => value || `coluna_${index + 1}`),
    rows: splitRows.slice(1),
  };
}

function detectDelimiter(text: string) {
  const sample = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 5);

  const delimiters = [',', ';', '\t', '|'];
  let best: { delimiter: string; score: number } | null = null;

  for (const delimiter of delimiters) {
    const counts = sample.map((line) => countOccurrences(line, delimiter)).filter((count) => count > 0);
    if (counts.length < 2) continue;
    const first = counts[0] ?? 0;
    const consistent = counts.every((count) => count === first);
    const score = consistent ? first + counts.length : counts.length;

    if (!best || score > best.score) {
      best = { delimiter, score };
    }
  }

  return best?.delimiter ?? null;
}

function extractWorksheetRows(worksheet: ExcelJS.Worksheet): ParsedTabularSource | null {
  const rows: Array<Array<unknown>> = [];

  worksheet.eachRow({ includeEmpty: false }, (row) => {
    if (rows.length >= MAX_DATASET_ROWS + 1) return;

    const values = Array.isArray(row.values) ? row.values.slice(1) : [];
    const cleaned = values.map(formatExcelCellValue);
    if (cleaned.every((value) => isNullLike(value))) {
      return;
    }
    rows.push(cleaned);
  });

  if (rows.length < 2) {
    return null;
  }

  const headerRow = rows[0] ?? [];
  const headers = headerRow.map((value, index) =>
    typeof value === 'string' && value.trim() ? value : `coluna_${index + 1}`
  );

  return {
    headers,
    rows: rows.slice(1),
  };
}

function scoreWorksheetCandidate(
  sheetName: string,
  parsed: ParsedTabularSource,
  promptText?: string
): DatasetSheetCandidate {
  const reasons: string[] = [];
  let score = 0;

  const rowCount = parsed.rows.length;
  const columnCount = parsed.headers.length;

  if (rowCount >= 3) {
    score += 4;
    reasons.push('possui varias linhas de dados');
  }

  if (columnCount >= 2) {
    score += 2;
    reasons.push('possui multiplas colunas');
  }

  const uniqueHeaderCount = new Set(parsed.headers.map((header) => header.trim().toLowerCase())).size;
  if (uniqueHeaderCount === parsed.headers.length) {
    score += 2;
    reasons.push('cabecalhos parecem distintos');
  }

  const headerTokens = tokenize(`${sheetName} ${parsed.headers.join(' ')}`);
  const likelyBusinessHeaders = ['data', 'date', 'valor', 'value', 'receita', 'venda', 'categoria', 'regiao'];
  const headerMatches = likelyBusinessHeaders.filter((token) => headerTokens.has(token));
  if (headerMatches.length > 0) {
    score += Math.min(headerMatches.length, 3);
    reasons.push('cabecalhos parecem analiticos');
  }

  const promptTokens = tokenize(promptText ?? '');
  if (promptTokens.size > 0) {
    const overlap = [...promptTokens].filter((token) => headerTokens.has(token));
    if (overlap.length > 0) {
      score += Math.min(overlap.length, 4);
      reasons.push('combina com o pedido do usuario');
    }
  }

  return {
    name: sheetName,
    rowCount,
    columnCount,
    score,
    reasons,
  };
}

function normalizeHeaders(headers: string[]) {
  const used = new Set<string>();

  return headers.map((header, index) => {
    const label = normalizeWhitespace(header) || `Coluna ${index + 1}`;
    let key = toSnakeCase(label) || `coluna_${index + 1}`;

    if (used.has(key)) {
      let suffix = 2;
      while (used.has(`${key}_${suffix}`)) {
        suffix += 1;
      }
      key = `${key}_${suffix}`;
    }

    used.add(key);
    return {
      key,
      label,
      sourceName: header,
    };
  });
}

function normalizeRowLength(row: Array<unknown>, headerCount: number) {
  const normalized = Array.from({ length: headerCount }, (_, index) => row[index] ?? null);
  return normalized;
}

function buildColumnProfiles(
  headers: Array<{ key: string; label: string; sourceName: string }>,
  rows: Array<Array<unknown>>
): DatasetColumnProfile[] {
  return headers.map((header, columnIndex) => {
    const normalizedCells = rows.map((row) => normalizeCell(row[columnIndex]));
    const nullCount = normalizedCells.filter((cell) => cell.value === null).length;
    const nonNullCells = normalizedCells.filter((cell) => cell.value !== null);
    const inferredTypes = new Set(nonNullCells.map((cell) => cell.inferredType));

    let type: DatasetColumnType = 'null';
    if (inferredTypes.size === 1) {
      type = inferredTypes.values().next().value as DatasetColumnType;
    } else if (inferredTypes.size > 1) {
      type = 'mixed';
    }

    const distinctSample = uniqueInOrder(
      nonNullCells.map((cell) => cell.value).filter((value): value is DatasetValue => value !== undefined)
    ).slice(0, MAX_DISTINCT_SAMPLE_VALUES);

    return {
      key: header.key,
      label: header.label,
      index: columnIndex,
      sourceName: header.sourceName,
      type,
      nullCount,
      nonNullCount: nonNullCells.length,
      distinctSample,
    };
  });
}

function toDatasetRow(
  headers: Array<{ key: string }>,
  row: Array<unknown>
): DatasetRow {
  return headers.reduce<DatasetRow>((record, header, index) => {
    record[header.key] = normalizeCell(row[index]).value;
    return record;
  }, {});
}

function normalizeCell(value: unknown): NormalizedCell {
  if (value instanceof Date) {
    return {
      value: value.toISOString(),
      inferredType: 'date',
    };
  }

  if (typeof value === 'number') {
    return { value, inferredType: 'number' };
  }

  if (typeof value === 'boolean') {
    return { value, inferredType: 'boolean' };
  }

  const text = normalizeWhitespace(String(value ?? ''));
  if (isNullLike(text)) {
    return { value: null, inferredType: 'null' };
  }

  const booleanValue = parseBoolean(text);
  if (booleanValue !== null) {
    return { value: booleanValue, inferredType: 'boolean' };
  }

  const numberValue = parseNumber(text);
  if (numberValue !== null) {
    return { value: numberValue, inferredType: 'number' };
  }

  const dateValue = parseDate(text);
  if (dateValue !== null) {
    return { value: dateValue, inferredType: 'date' };
  }

  return { value: text, inferredType: 'string' };
}

function parseBoolean(value: string) {
  const normalized = value.trim().toLowerCase();
  if (['true', 'yes', 'sim', 'y', '1'].includes(normalized)) return true;
  if (['false', 'no', 'nao', 'não', 'n', '0'].includes(normalized)) return false;
  return null;
}

function parseNumber(value: string) {
  const compact = value.replace(/\s+/g, '');

  if (/^-?\d+(?:\.\d+)?$/.test(compact)) {
    return Number(compact);
  }

  if (/^-?\d{1,3}(?:\.\d{3})*,\d+$/.test(compact)) {
    return Number(compact.replace(/\./g, '').replace(',', '.'));
  }

  if (/^-?\d{1,3}(?:,\d{3})*(?:\.\d+)?$/.test(compact)) {
    return Number(compact.replace(/,/g, ''));
  }

  return null;
}

function parseDate(value: string) {
  const trimmed = value.trim();

  if (/^\d{4}-\d{2}-\d{2}(?:[tT ].*)?$/.test(trimmed)) {
    const parsed = new Date(trimmed);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }

  const dateParts = trimmed.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{2,4})$/);
  if (dateParts) {
    const day = Number(dateParts[1]);
    const month = Number(dateParts[2]);
    const year = Number(dateParts[3].length === 2 ? `20${dateParts[3]}` : dateParts[3]);
    const parsed = new Date(Date.UTC(year, month - 1, day));
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }

  return null;
}

function formatExcelCellValue(value: unknown) {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value;

  if (typeof value === 'object') {
    const candidate = value as {
      text?: unknown;
      result?: unknown;
      formula?: unknown;
      hyperlink?: unknown;
      richText?: Array<{ text?: unknown }>;
    };

    if (typeof candidate.text === 'string') return candidate.text;
    if (candidate.result !== undefined) return candidate.result;
    if (typeof candidate.hyperlink === 'string') return candidate.hyperlink;
    if (Array.isArray(candidate.richText)) {
      return candidate.richText
        .map((part) => (typeof part.text === 'string' ? part.text : ''))
        .join('');
    }
    if (typeof candidate.formula === 'string') return `=${candidate.formula}`;
  }

  return value;
}

function looksLikeMarkdownTableSeparator(line: string) {
  return /^\|?(?:\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?$/.test(line);
}

function splitMarkdownRow(line: string) {
  return line
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((part) => part.trim());
}

function stripBom(text: string) {
  return text.replace(/^\uFEFF/, '');
}

function normalizeWhitespace(value: string) {
  return value.replace(/\s+/g, ' ').trim();
}

function toSnakeCase(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function uniqueInOrder<T>(items: T[]) {
  const seen = new Set<string>();
  const result: T[] = [];

  for (const item of items) {
    const key = JSON.stringify(item);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }

  return result;
}

function isNullLike(value: unknown) {
  if (value === null || value === undefined) return true;
  return NULL_LIKE_TOKENS.has(String(value).trim().toLowerCase());
}

function countOccurrences(text: string, search: string) {
  return text.split(search).length - 1;
}

function tokenize(text: string) {
  const normalized = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  return new Set(normalized.split(/[^a-z0-9]+/).filter(Boolean));
}

function toSafeDatasetError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return `Falha ao interpretar dataset: ${message.slice(0, 300)}`;
}
