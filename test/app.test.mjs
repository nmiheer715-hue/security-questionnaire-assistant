// App tests that do not call a model: spreadsheets, the safety check and the promise record.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'sqa-test-'));
const { parseCSV, toCSV, parseUpload, questionsFrom, exportFile, answerText } = await import('../src/sheets.mjs');
const { guard } = await import('../src/engine.mjs');
const store = await import('../src/store.mjs');

// CSV: quotes, commas and line breaks inside cells
const rows = parseCSV('Ref,Question,Answer\r\n1,"Do you encrypt data, at rest?",\r\n2,"Multi\nline?",""\r\n');
assert.deepEqual(rows[1], ['1', 'Do you encrypt data, at rest?', '']);
assert.equal(rows[2][1], 'Multi\nline?');
assert.deepEqual(parseCSV(toCSV(rows)), rows);
// Formula injection: answers starting with = are neutralised
assert.ok(toCSV([['=HYPERLINK("x")']]).startsWith(`"'=HYPERLINK`));

// The demo questionnaire is found and laid out correctly
const demo = fs.readFileSync(new URL('../samples/demo-questionnaire.csv', import.meta.url));
const parsed = await parseUpload('demo.csv', demo);
assert.equal(parsed.layout.questionCol, 2);
assert.equal(parsed.layout.headerRow, 0);
assert.equal(parsed.layout.answerCol, 3, 'should pick the "Vendor response" column');
const qs = questionsFrom(parsed.rows, parsed.layout);
assert.equal(qs.length, 43);

// CSV export writes only the given answers into the answer column
const out = await exportFile('csv', 'demo.csv', demo, parsed.layout, { 1: { label: 'no', answer: 'We do not hold a SOC 2 report.' } });
const back = parseCSV(out.buffer.toString('utf8'));
assert.equal(back[1][3], 'No. We do not hold a SOC 2 report.');
assert.equal(back[2][3], '');
assert.equal(answerText({ label: 'needs_input', answer: 'x' }), '');

// Excel: read, then write into a new Answer column
const wb = new ExcelJS.Workbook();
const ws = wb.addWorksheet('Security');
ws.addRow(['ID', 'Control question']);
ws.addRow(['A1', 'Is customer data encrypted at rest?']);
ws.addRow(['A2', 'Do you have a documented incident response plan?']);
const xbuf = Buffer.from(await wb.xlsx.writeBuffer());
const px = await parseUpload('form.xlsx', xbuf);
assert.equal(px.layout.questionCol, 1);
assert.equal(px.layout.answerCol, -1);
const xo = await exportFile('xlsx', 'form.xlsx', xbuf, px.layout, { 1: { label: 'yes', answer: 'AES-256 via AWS KMS.' } });
const wb2 = new ExcelJS.Workbook();
await wb2.xlsx.load(xo.buffer);
assert.equal(wb2.worksheets[0].getRow(1).getCell(3).value, 'Answer');
assert.equal(wb2.worksheets[0].getRow(2).getCell(3).value, 'Yes. AES-256 via AWS KMS.');
await assert.rejects(parseUpload('x.pdf', Buffer.from('x')), /xlsx or \.csv/);

// Safety check: a claim without a valid fact goes back to the founder
const ids = new Set(['F1', 'F2']);
assert.equal(guard({}, { label: 'yes', answer: 'Yes we do', facts: [] }, ids).label, 'needs_input');
assert.equal(guard({}, { label: 'yes', answer: 'Yes', facts: ['F9'] }, ids).label, 'needs_input', 'an unknown fact does not count');
assert.equal(guard({}, undefined, ids).label, 'needs_input');
const ok = guard({}, { label: 'no', answer: 'No.', facts: ['f2', 'F9'] }, ids);
assert.deepEqual([ok.label, ok.factIds], ['no', ['F2']]);

// Store: IDs, confirmation, and promise flags when a fact changes
let saved = store.saveFacts({ company: 'Test Co', facts: [{ text: 'Data is encrypted at rest.', confirmed: true }, { text: 'No pen test.', confirmed: false }] });
assert.deepEqual(saved.facts.map((f) => f.id), ['F1', 'F2']);
assert.equal(store.confirmedFacts().facts.length, 1);
store.addPromise({ customer: 'Acme', questionnaire: 'q.csv', items: [{ question: 'Encrypted?', label: 'yes', answer: 'Yes', factIds: ['F1'] }] });
assert.deepEqual(store.getPromises()[0].items[0].changedFacts, []);
await new Promise((r) => setTimeout(r, 15));
saved = store.saveFacts({ company: 'Test Co', facts: [{ id: 'F1', text: 'Only the database is encrypted at rest.', confirmed: true }, saved.facts[1]] });
assert.deepEqual(store.getPromises()[0].items[0].changedFacts, ['F1'], 'changing the wording must flag the promise');
saved = store.saveFacts({ company: 'Test Co', facts: [saved.facts[1]] });
assert.deepEqual(store.getPromises()[0].items[0].changedFacts, ['F1'], 'deleting the fact must flag the promise');
// Deleting the newest fact (F2), then adding one, must not reuse F2.
store.saveFacts({ company: 'Test Co', facts: [] });
const added = store.saveFacts({ company: 'Test Co', facts: [{ text: 'New fact', confirmed: true }] });
assert.equal(added.facts[0].id, 'F3', 'IDs are never reused');

fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
console.log('All app tests passed.');
