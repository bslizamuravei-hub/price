'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const XLSX = require('xlsx');
const { parseExcelWorkbook, readExcelFile, mergeImportedSettings, toNumber } = require('../app/excel-parser');

function makeWorkbook() {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    [null, 'ООО "Тест"'],
    [null, 'Период: 01.01.2026 - 23.12.2026'],
    [null, '62.1'],
    [null, 'Должник', 100, 0, 200, 50, 150, 0],
    [null, '62.5'],
    [null, 'Аванс', 0, 20, 0, 0, 0, 20],
    [null, 'Итого', 100, 20, 200, 50, 150, 20]
  ]), 'Sheet1');
  return workbook;
}

test('parses account groups and preserves debit/credit balances', () => {
  const result = parseExcelWorkbook(makeWorkbook(), 'test.xlsx');
  assert.equal(result.source, 'test.xlsx');
  assert.equal(result.period, 'Период: 01.01.2026 - 23.12.2026');
  assert.equal(result.records.length, 2);
  assert.equal(result.records[0].name, 'Должник');
  assert.equal(result.records[0].account, '62.1');
  assert.equal(result.records[0].endingDebit, 150);
  assert.equal(result.records[1].endingCredit, 20);
});

test('reads an XLSX buffer and parses localized numbers', () => {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    [null, '62.1'],
    [null, 'Контрагент', '', '', '', '', '1 234,56', '']
  ]), 'Sheet1');
  const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
  const result = readExcelFile(buffer, 'buffer.xlsx');
  assert.equal(result.records[0].endingDebit, 1234.56);
  assert.equal(toNumber('1 234,56'), 1234.56);
});

test('rejects files without account-62 counterparty rows', () => {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([[null, 'Просто текст']]), 'Sheet1');
  assert.throws(() => parseExcelWorkbook(workbook, 'bad.xlsx'), /Не найдены контрагенты/);
});

test('keeps user terms when importing a refreshed export', () => {
  const previous = { records: [{ id: 'old', account: '62.1', name: 'Должник', shipmentDate: '2026-01-01', paymentDays: 30, dueDate: '2026-01-31', note: 'contract', paidAmount: 10, payments: [{ amount: 10, date: '2026-01-02' }] }] };
  const imported = { records: [{ id: 'new', account: '62.1', name: 'Должник' }] };
  const merged = mergeImportedSettings(imported, previous);
  assert.equal(merged.records[0].shipmentDate, '2026-01-01');
  assert.equal(merged.records[0].paymentDays, 30);
  assert.equal(merged.records[0].paidAmount, 10);
});
