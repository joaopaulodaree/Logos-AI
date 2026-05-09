import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';

const fixturesDir = path.resolve(process.cwd(), 'tests', 'fixtures', 'generate-dashboard');
const csvPath = path.join(fixturesDir, 'customers_by_country.csv');
const xlsxPath = path.join(fixturesDir, 'customers_by_country.xlsx');
const namesCsvPath = path.join(fixturesDir, 'customers_name_country.csv');
const namesXlsxPath = path.join(fixturesDir, 'customers_name_country.xlsx');

async function main() {
  mkdirSync(fixturesDir, { recursive: true });

  await buildWorkbookFromCsv({
    csvPath,
    xlsxPath,
    dataSheetName: 'ClientesPorPais',
    fixtureName: 'customers_by_country',
  });
  await buildWorkbookFromCsv({
    csvPath: namesCsvPath,
    xlsxPath: namesXlsxPath,
    dataSheetName: 'ClientesPorNome',
    fixtureName: 'customers_name_country',
  });
  writeFileSync(
    path.join(fixturesDir, 'README.txt'),
    [
      'Fixtures gerados para testes automatizados de generate-dashboard.',
      `CSV: ${csvPath}`,
      `XLSX: ${xlsxPath}`,
      `CSV: ${namesCsvPath}`,
      `XLSX: ${namesXlsxPath}`,
      'Aba principal esperada: ClientesPorPais',
      'Aba principal esperada: ClientesPorNome',
    ].join('\n'),
    'utf8'
  );

  console.log(`Fixture XLSX gerado em: ${xlsxPath}`);
  console.log(`Fixture XLSX gerado em: ${namesXlsxPath}`);
}

void main();

async function buildWorkbookFromCsv(params: {
  csvPath: string;
  xlsxPath: string;
  dataSheetName: string;
  fixtureName: string;
}) {
  const csv = readFileSync(params.csvPath, 'utf8').trim();
  const [headerLine, ...dataLines] = csv.split(/\r?\n/);
  const headers = headerLine.split(',');
  const rows = dataLines.map((line) => {
    const values = line.split(',');
    return headers.reduce<Record<string, string>>((record, header, index) => {
      record[header] = values[index] ?? '';
      return record;
    }, {});
  });

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Codex';
  workbook.created = new Date();

  const notes = workbook.addWorksheet('Notas');
  notes.addRow(['descricao', 'valor']);
  notes.addRow(['fixture', params.fixtureName]);
  notes.addRow(['objetivo', 'reproduzir cenarios de generate_dashboard']);

  const dataSheet = workbook.addWorksheet(params.dataSheetName);
  dataSheet.columns = headers.map((header) => ({
    header,
    key: header,
    width: Math.max(14, header.length + 4),
  }));

  for (const row of rows) {
    dataSheet.addRow(row);
  }

  await workbook.xlsx.writeFile(params.xlsxPath);
}
