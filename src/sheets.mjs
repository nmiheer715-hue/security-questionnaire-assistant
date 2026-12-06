// Reads questionnaires from CSV or Excel files and writes approved answers back into a copy.
import ExcelJS from 'exceljs';

// ---------- CSV ----------
export function parseCSV(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const s = String(text).replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => String(x).trim() !== ''));
}

function csvCell(v) {
  const s = String(v ?? '');
  // Stops spreadsheet apps from treating a cell as a formula.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}
export function toCSV(rows) {
  return rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

// ---------- Excel ----------
function cellText(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') {
    if (v.richText) return v.richText.map((t) => t.text).join('');
    if (v.text !== undefined) return String(v.text);
    if (v.result !== undefined) return String(v.result);
    if (v instanceof Date) return v.toISOString().slice(0, 10);
  }
  return String(v);
}

async function readXlsx(buffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const ws = wb.worksheets.find((w) => w.actualRowCount > 0) || wb.worksheets[0];
  const rows = [];
  ws.eachRow({ includeEmpty: true }, (r, n) => {
    const vals = [];
    for (let c = 1; c <= ws.actualColumnCount; c++) vals.push(cellText(r.getCell(c).value));
    rows[n - 1] = vals;
  });
  return { sheet: ws.name, rows: Array.from(rows, (r) => r || []) };
}

// ---------- Finding the questions ----------
export function guessLayout(rows) {
  const width = Math.max(0, ...rows.map((r) => r.length));
  let best = { col: 0, score: -1 };
  for (let c = 0; c < width; c++) {
    let score = 0;
    for (const r of rows) {
      const v = String(r[c] || '').trim();
      if (v.endsWith('?')) score += 3;
      else if (v.split(/\s+/).length >= 6) score += 1;
    }
    if (score > best.score) best = { col: c, score };
  }
  const questionCol = best.col;
  const headerRow = rows.findIndex((r) => String(r[questionCol] || '').trim() !== '' && !String(r[questionCol]).trim().endsWith('?'));
  const firstQuestion = rows.findIndex((r) => String(r[questionCol] || '').trim().endsWith('?'));
  const header = headerRow >= 0 && (firstQuestion < 0 || headerRow < firstQuestion) ? headerRow : -1;
  let answerCol = -1;
  if (header >= 0) answerCol = rows[header].findIndex((h, i) => i !== questionCol && /answer|response|reply|vendor/i.test(String(h)));
  return { questionCol, headerRow: header, answerCol };
}

export function questionsFrom(rows, layout) {
  const out = [];
  rows.forEach((r, i) => {
    if (i <= layout.headerRow) return;
    const text = String(r[layout.questionCol] || '').trim();
    if (text.length >= 8) out.push({ id: `R${i + 1}`, row: i, text });
  });
  return out;
}

export async function parseUpload(name, buffer) {
  const isXlsx = /\.xlsx$/i.test(name);
  if (!isXlsx && !/\.csv$/i.test(name)) throw new Error('Please upload a .xlsx or .csv file.');
  const { rows, sheet } = isXlsx ? await readXlsx(buffer) : { rows: parseCSV(buffer.toString('utf8')), sheet: null };
  if (!rows.length) throw new Error('The file has no rows.');
  const layout = guessLayout(rows);
  return { kind: isXlsx ? 'xlsx' : 'csv', sheet, rows: rows.slice(0, 2000), layout };
}

// ---------- Writing answers back ----------
const LABEL_TEXT = { yes: 'Yes', no: 'No', partial: 'Partially' };

export function answerText(a) {
  if (!a || !LABEL_TEXT[a.label]) return '';
  return a.answer ? `${LABEL_TEXT[a.label]}. ${a.answer}` : LABEL_TEXT[a.label];
}

// answers: { rowIndex: {label, answer} }. Only approved answers are passed in.
export async function exportFile(kind, name, buffer, layout, answers) {
  if (kind === 'csv') {
    const rows = parseCSV(buffer.toString('utf8'));
    let col = layout.answerCol;
    if (col < 0) {
      col = Math.max(...rows.map((r) => r.length));
      if (layout.headerRow >= 0) rows[layout.headerRow][col] = 'Answer';
    }
    for (const [i, a] of Object.entries(answers)) {
      const r = rows[Number(i)];
      if (!r) continue;
      while (r.length <= col) r.push('');
      r[col] = answerText(a);
    }
    return { buffer: Buffer.from('﻿' + toCSV(rows), 'utf8'), name: name.replace(/\.csv$/i, '') + ' - answered.csv', type: 'text/csv' };
  }
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const ws = wb.worksheets.find((w) => w.actualRowCount > 0) || wb.worksheets[0];
  let col = layout.answerCol;
  if (col < 0) {
    col = ws.actualColumnCount;
    if (layout.headerRow >= 0) ws.getRow(layout.headerRow + 1).getCell(col + 1).value = 'Answer';
  }
  for (const [i, a] of Object.entries(answers)) {
    const cell = ws.getRow(Number(i) + 1).getCell(col + 1);
    cell.value = answerText(a);
    cell.alignment = { wrapText: true, vertical: 'top' };
  }
  const out = await wb.xlsx.writeBuffer();
  return { buffer: Buffer.from(out), name: name.replace(/\.xlsx$/i, '') + ' - answered.xlsx', type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
}
