import ExcelJS from 'exceljs';

import type {
  GeneratedDashboardBlock,
  GeneratedDashboardExportFormat,
  GeneratedDashboardToolResult,
} from './generated-dashboard.types.js';
import type { PersistedGeneratedDashboardArtifactRecord } from './generated-dashboard-persistence.service.js';

type ExportedFile = {
  content: Buffer;
  mimeType: string;
  fileName: string;
};

export async function buildGeneratedDashboardExport(
  artifact: PersistedGeneratedDashboardArtifactRecord
): Promise<ExportedFile> {
  if (artifact.format === 'pdf') {
    return {
      content: buildPdfExportBuffer(artifact),
      mimeType: 'application/pdf',
      fileName: ensureFileExtension(artifact.fileName, 'pdf'),
    };
  }

  if (artifact.format === 'xlsx') {
    return {
      content: await buildXlsxExportBuffer(artifact),
      mimeType:
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      fileName: ensureFileExtension(artifact.fileName, 'xlsx'),
    };
  }

  throw new Error(`Formato de exportacao nao suportado: ${artifact.format}`);
}

function buildPdfExportBuffer(artifact: PersistedGeneratedDashboardArtifactRecord) {
  const lines = buildPdfLines(artifact);
  return buildSimplePdf(lines);
}

function buildPdfLines(artifact: PersistedGeneratedDashboardArtifactRecord) {
  const blocks = resolveTargetBlocks(artifact);
  const dataset = artifact.payload.dataset;
  const lines: string[] = [];

  lines.push(artifact.payload.title ?? 'Dashboard exportado');
  lines.push('');

  if (artifact.payload.summary) {
    lines.push(artifact.payload.summary);
    lines.push('');
  }

  lines.push(`Escopo: ${artifact.scope}`);
  lines.push(`Formato: ${artifact.format.toUpperCase()}`);
  lines.push(`Chat: ${artifact.chatId}`);
  lines.push(`Expira em: ${new Date(artifact.expiresAt).toLocaleString('pt-BR')}`);

  if (dataset) {
    lines.push('');
    lines.push('Dataset');
    lines.push(`Fonte: ${dataset.attachmentName ?? dataset.id ?? 'dados do chat'}`);
    lines.push(`Linhas: ${dataset.rowCount ?? 'n/d'}`);
    lines.push(`Colunas: ${dataset.columnCount ?? 'n/d'}`);
    if (dataset.sheetName) {
      lines.push(`Aba: ${dataset.sheetName}`);
    }
  }

  for (const block of blocks) {
    lines.push('');
    lines.push(`${block.kind.toUpperCase()}: ${block.title ?? block.id}`);
    if (block.description) {
      lines.push(block.description);
    }
    appendBlockSummaryLines(lines, block);
  }

  return wrapLines(lines, 92);
}

function appendBlockSummaryLines(lines: string[], block: GeneratedDashboardBlock) {
  if (block.kind === 'dashboard') {
    lines.push(`Widgets: ${block.render.blockIds.length}`);
    if (block.render.narrative) {
      lines.push(block.render.narrative);
    }
    return;
  }

  if (block.kind === 'chart') {
    lines.push(`Tipo: ${block.render.chartType}`);
    lines.push(`Eixo X: ${block.render.xAxis.label}`);
    if (block.render.yAxis) {
      lines.push(`Eixo Y: ${block.render.yAxis.label}`);
    }
    lines.push(`Pontos: ${block.render.data.length}`);
    const previewRows = block.render.data.slice(0, 12);
    if (previewRows.length > 0) {
      lines.push('Dados:');
      for (const row of previewRows) {
        const entry = Object.entries(row)
          .filter(([key]) => !key.startsWith('__'))
          .map(([key, value]) => `${key}=${String(value ?? '')}`)
          .join(' | ');
        lines.push(entry);
      }
    }
    return;
  }

  if (block.kind === 'table') {
    lines.push(`Colunas: ${block.render.columns.length}`);
    lines.push(`Linhas exportadas: ${block.render.rows.length}`);
    if (block.render.summary) {
      lines.push(block.render.summary);
    }
    const header = block.render.columns.map((column) => column.label).join(' | ');
    lines.push(header);
    for (const row of block.render.rows.slice(0, 20)) {
      lines.push(
        block.render.columns
          .map((column) => String(row[column.key] ?? ''))
          .join(' | ')
      );
    }
    return;
  }

  if (block.kind === 'kpi') {
    lines.push(`${block.render.metric.label}: ${String(block.render.value ?? '')}`);
    if (block.render.comparisonLabel) {
      lines.push(block.render.comparisonLabel);
    }
    return;
  }

  if (block.kind === 'error') {
    lines.push(block.render.message);
  }
}

async function buildXlsxExportBuffer(artifact: PersistedGeneratedDashboardArtifactRecord) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'LogosAI';
  workbook.created = new Date();

  const targetBlocks = resolveTargetBlocks(artifact);

  let addedDataSheet = false;

  for (const block of targetBlocks) {
    if (block.kind === 'table') {
      const sheet = workbook.addWorksheet(sanitizeSheetName(block.title ?? block.id));
      populateTableSheet(sheet, block);
      addedDataSheet = true;
      continue;
    }

    if (block.kind === 'chart') {
      const sheet = workbook.addWorksheet(
        sanitizeSheetName(`${block.title ?? block.id}-dados`)
      );
      populateChartSheet(sheet, block);
      addedDataSheet = true;
      continue;
    }

    if (block.kind === 'kpi') {
      const sheet = workbook.addWorksheet(
        sanitizeSheetName(`${block.title ?? block.id}-kpi`)
      );
      populateKpiSheet(sheet, block);
      addedDataSheet = true;
    }
  }

  if (!addedDataSheet) {
    throw new Error('Nao ha dados tabulares disponiveis para exportacao XLSX.');
  }

  const summarySheet = workbook.addWorksheet('Resumo');
  populateSummarySheet(summarySheet, artifact);

  const content = await workbook.xlsx.writeBuffer();
  return Buffer.from(content);
}

function populateSummarySheet(
  sheet: ExcelJS.Worksheet,
  artifact: PersistedGeneratedDashboardArtifactRecord
) {
  const dataset = artifact.payload.dataset;

  sheet.columns = [
    { header: 'Campo', key: 'field', width: 28 },
    { header: 'Valor', key: 'value', width: 80 },
  ];

  sheet.addRows([
    { field: 'Titulo', value: artifact.payload.title ?? 'Dashboard exportado' },
    { field: 'Resumo', value: artifact.payload.summary ?? artifact.payload.message },
    { field: 'Escopo', value: artifact.scope },
    { field: 'Formato', value: artifact.format.toUpperCase() },
    { field: 'Expira em', value: artifact.expiresAt },
    { field: 'Dataset', value: dataset?.attachmentName ?? dataset?.id ?? 'dados do chat' },
    { field: 'Linhas', value: dataset?.rowCount ?? '' },
    { field: 'Colunas', value: dataset?.columnCount ?? '' },
    { field: 'Aba', value: dataset?.sheetName ?? '' },
  ]);
}

function populateTableSheet(
  sheet: ExcelJS.Worksheet,
  block: Extract<GeneratedDashboardBlock, { kind: 'table' }>
) {
  sheet.columns = block.render.columns.map((column) => ({
    header: column.label,
    key: column.key,
    width: Math.max(14, Math.min(36, column.label.length + 4)),
  }));

  for (const row of block.render.rows) {
    sheet.addRow(row);
  }

  sheet.autoFilter = {
    from: 'A1',
    to: `${columnNumberToName(block.render.columns.length)}${Math.max(block.render.rows.length + 1, 1)}`,
  };
}

function populateChartSheet(
  sheet: ExcelJS.Worksheet,
  block: Extract<GeneratedDashboardBlock, { kind: 'chart' }>
) {
  const keys = collectObjectKeys(block.render.data);
  sheet.columns = keys.map((key) => ({
    header: key,
    key,
    width: Math.max(14, Math.min(36, key.length + 4)),
  }));

  for (const row of block.render.data) {
    sheet.addRow(row);
  }
}

function populateKpiSheet(
  sheet: ExcelJS.Worksheet,
  block: Extract<GeneratedDashboardBlock, { kind: 'kpi' }>
) {
  sheet.columns = [
    { header: 'Metrica', key: 'metric', width: 32 },
    { header: 'Valor', key: 'value', width: 18 },
    { header: 'Valor anterior', key: 'previousValue', width: 18 },
    { header: 'Comparacao', key: 'comparisonLabel', width: 28 },
  ];

  sheet.addRow({
    metric: block.render.metric.label,
    value: block.render.value ?? '',
    previousValue: block.render.previousValue ?? '',
    comparisonLabel: block.render.comparisonLabel ?? '',
  });
}

function resolveTargetBlocks(artifact: PersistedGeneratedDashboardArtifactRecord) {
  const byId = new Map(artifact.payload.blocks.map((block) => [block.id, block]));
  const selected = artifact.targetBlockIds
    .map((blockId) => byId.get(blockId))
    .filter((block): block is GeneratedDashboardBlock => Boolean(block));

  if (selected.length > 0) {
    return selected;
  }

  if (artifact.sourceArtifactId) {
    const block = byId.get(artifact.sourceArtifactId);
    if (block) {
      return [block];
    }
  }

  return artifact.payload.blocks.filter((block) => block.kind !== 'dashboard');
}

function ensureFileExtension(fileName: string, format: GeneratedDashboardExportFormat) {
  const normalized = fileName.trim() || `dashboard-export.${format}`;
  const lower = normalized.toLowerCase();

  if (lower.endsWith(`.${format}`)) {
    return normalized;
  }

  return `${normalized}.${format}`;
}

function sanitizeSheetName(name: string) {
  const cleaned = name.replace(/[\\/*?:[\]]/g, ' ').trim();
  return (cleaned || 'Dados').slice(0, 31);
}

function collectObjectKeys(rows: Array<Record<string, unknown>>) {
  const keys = new Set<string>();

  for (const row of rows) {
    for (const key of Object.keys(row)) {
      keys.add(key);
    }
  }

  return [...keys];
}

function columnNumberToName(columnNumber: number) {
  let result = '';
  let current = columnNumber;

  while (current > 0) {
    const remainder = (current - 1) % 26;
    result = String.fromCharCode(65 + remainder) + result;
    current = Math.floor((current - 1) / 26);
  }

  return result || 'A';
}

function wrapLines(lines: string[], maxLength: number) {
  const wrapped: string[] = [];

  for (const rawLine of lines) {
    const line = sanitizePdfText(rawLine);
    if (!line) {
      wrapped.push('');
      continue;
    }

    let remaining = line;
    while (remaining.length > maxLength) {
      const slice = remaining.slice(0, maxLength);
      const splitIndex = Math.max(slice.lastIndexOf(' '), Math.floor(maxLength * 0.65));
      wrapped.push(slice.slice(0, splitIndex).trimEnd());
      remaining = remaining.slice(splitIndex).trimStart();
    }

    wrapped.push(remaining);
  }

  return wrapped;
}

function sanitizePdfText(value: string) {
  return value.replace(/[\u0000-\u001f]+/g, ' ').trim();
}

/**
 * Transliterate accented/special characters to their ASCII base equivalents.
 * Helvetica (Type1) only supports PDFDocEncoding — no full Unicode.
 */
function transliterateToPdfAscii(value: string): string {
  const map: Record<string, string> = {
    a: 'a', á: 'a', à: 'a', â: 'a', ã: 'a', ä: 'a', å: 'a',
    A: 'A', Á: 'A', À: 'A', Â: 'A', Ã: 'A', Ä: 'A', Å: 'A',
    e: 'e', é: 'e', è: 'e', ê: 'e', ë: 'e',
    E: 'E', É: 'E', È: 'E', Ê: 'E', Ë: 'E',
    i: 'i', í: 'i', ì: 'i', î: 'i', ï: 'i',
    I: 'I', Í: 'I', Ì: 'I', Î: 'I', Ï: 'I',
    o: 'o', ó: 'o', ò: 'o', ô: 'o', õ: 'o', ö: 'o',
    O: 'O', Ó: 'O', Ò: 'O', Ô: 'O', Õ: 'O', Ö: 'O',
    u: 'u', ú: 'u', ù: 'u', û: 'u', ü: 'u',
    U: 'U', Ú: 'U', Ù: 'U', Û: 'U', Ü: 'U',
    c: 'c', ç: 'c', C: 'C', Ç: 'C',
    n: 'n', ñ: 'n', N: 'N', Ñ: 'N',
    '\'': "'", '\u2018': "'", '\u2019': "'",
    '\u201c': '"', '\u201d': '"',
    '\u2013': '-', '\u2014': '-',
    '\u2026': '...',
  };

  return value
    .split('')
    .map((char) => map[char] ?? (char.charCodeAt(0) < 128 ? char : '?'))
    .join('');
}

function buildSimplePdf(lines: string[]) {
  const pages = paginate(lines, 42);
  const objects: string[] = [];

  const addObject = (content: string) => {
    objects.push(content);
    return objects.length;
  };

  const fontObjectId = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const pageObjectIds: number[] = [];
  const contentObjectIds: number[] = [];

  for (const pageLines of pages) {
    const contentStream = buildPdfContentStream(pageLines);
    const contentObjectId = addObject(
      `<< /Length ${Buffer.byteLength(contentStream, 'utf8')} >>\nstream\n${contentStream}\nendstream`
    );
    contentObjectIds.push(contentObjectId);
    pageObjectIds.push(0);
  }

  const pagesObjectId = objects.length + pageObjectIds.length + 1;

  for (let index = 0; index < pageObjectIds.length; index += 1) {
    const pageObjectId = addObject(
      `<< /Type /Page /Parent ${pagesObjectId} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${fontObjectId} 0 R >> >> /Contents ${contentObjectIds[index]} 0 R >>`
    );
    pageObjectIds[index] = pageObjectId;
  }

  addObject(
    `<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageObjectIds.length} >>`
  );
  const catalogObjectId = addObject(`<< /Type /Catalog /Pages ${pagesObjectId} 0 R >>`);

  let pdf = '%PDF-1.4\n';
  const offsets = [0];

  for (let index = 0; index < objects.length; index += 1) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += `${index + 1} 0 obj\n${objects[index]}\nendobj\n`;
  }

  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';

  for (let index = 1; index < offsets.length; index += 1) {
    pdf += `${String(offsets[index]).padStart(10, '0')} 00000 n \n`;
  }

  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogObjectId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(pdf, 'utf8');
}

function paginate(lines: string[], pageSize: number) {
  if (lines.length === 0) {
    return [['Sem conteudo disponivel para exportacao.']];
  }

  const pages: string[][] = [];
  for (let index = 0; index < lines.length; index += pageSize) {
    pages.push(lines.slice(index, index + pageSize));
  }
  return pages;
}

function buildPdfContentStream(lines: string[]) {
  const commands = ['BT', '/F1 11 Tf', '14 TL', '40 800 Td'];

  lines.forEach((line, index) => {
    if (index > 0) {
      commands.push('T*');
    }
    commands.push(`${encodePdfText(line)} Tj`);
  });

  commands.push('ET');
  return commands.join('\n');
}

function encodePdfText(value: string) {
  // Emit as a plain PDF string literal using PDFDocEncoding-safe ASCII.
  // Escape backslash, opening and closing parentheses as required by the PDF spec.
  const ascii = transliterateToPdfAscii(value)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
  return `(${ascii})`;
}
