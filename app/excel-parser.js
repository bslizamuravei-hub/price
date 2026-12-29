'use strict';

const XLSX = require('xlsx');

const ACCOUNT_RE = /^62(?:\.\d+)?$/;

function cleanText(value) {
  return String(value == null ? '' : value).replace(/\u00a0/g, ' ').trim();
}

function toNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? Math.round(value * 100) / 100 : 0;
  if (value == null || value === '') return 0;
  const normalized = cleanText(value).replace(/\s/g, '').replace(',', '.');
  const number = Number(normalized);
  return Number.isFinite(number) ? Math.round(number * 100) / 100 : 0;
}

function blankRecord(account, id, name, sourceRow, row) {
  return {
    id,
    name,
    account,
    sourceRow,
    openingDebit: toNumber(row[2]),
    openingCredit: toNumber(row[3]),
    turnoverDebit: toNumber(row[4]),
    turnoverCredit: toNumber(row[5]),
    endingDebit: toNumber(row[6]),
    endingCredit: toNumber(row[7]),
    shipmentDate: '',
    paymentDays: '',
    dueDate: '',
    note: '',
    paidAmount: 0,
    payments: []
  };
}

/**
 * Parse the same 1C account-62 layout as Desktop.xlsx. The parser deliberately
 * keeps zero-balance and activity-only rows: they are useful when reconciling
 * an import, while the register tabs show only actual debts/advances.
 */
function parseExcelWorkbook(workbook, sourceName) {
  if (!workbook || !Array.isArray(workbook.SheetNames) || workbook.SheetNames.length === 0) {
    throw new Error('В файле не найден лист Excel');
  }
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: '' });
  let currentAccount = '';
  let organization = '';
  let period = '';
  const records = [];

  rows.forEach((row, index) => {
    const allText = row.map(cleanText).filter(Boolean).join(' ');
    if (allText.includes('Общество с ограниченной ответственностью')) {
      const organizationCell = cleanText(row[1]) || allText;
      if (organizationCell.includes('Общество')) organization = organizationCell;
    }
    const periodCell = row.map(cleanText).find((value) => value.startsWith('Период:'));
    if (periodCell) period = periodCell;

    const name = cleanText(row[1]);
    if (ACCOUNT_RE.test(name)) {
      currentAccount = name;
      return;
    }
    if (!currentAccount || !name || name === 'Итого' || name === 'Субконто') return;
    // Ignore a possible repeated header row in a re-saved report.
    if (name.includes('Сальдо на начало') || name.includes('Оборот за период')) return;
    records.push(blankRecord(currentAccount, `${currentAccount}-${index + 1}`, name, index + 1, row));
  });

  if (records.length === 0) {
    throw new Error('Не найдены контрагенты. Ожидается отчёт по счету 62 с колонками B–H.');
  }
  return {
    version: 1,
    source: sourceName || 'imported.xlsx',
    organization,
    period,
    records
  };
}

function readExcelFile(buffer, sourceName) {
  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: false });
  return parseExcelWorkbook(workbook, sourceName);
}

/** Keep user-entered terms when a refreshed export has the same account/name. */
function mergeImportedSettings(imported, previous) {
  const oldRecords = previous && Array.isArray(previous.records) ? previous.records : [];
  const byId = new Map(oldRecords.map((record) => [record.id, record]));
  const byName = new Map(oldRecords.map((record) => [`${record.account}|${record.name}`, record]));
  const records = imported.records.map((record) => {
    const old = byId.get(record.id) || byName.get(`${record.account}|${record.name}`);
    if (!old) return record;
    return {
      ...record,
      shipmentDate: old.shipmentDate || '',
      paymentDays: old.paymentDays == null ? '' : old.paymentDays,
      dueDate: old.dueDate || '',
      note: old.note || '',
      paidAmount: old.paidAmount || 0,
      payments: Array.isArray(old.payments) ? old.payments : []
    };
  });
  return { ...imported, records };
}

module.exports = {
  ACCOUNT_RE,
  cleanText,
  toNumber,
  parseExcelWorkbook,
  readExcelFile,
  mergeImportedSettings
};
