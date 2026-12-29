(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.RegisterUtils = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const DAY_MS = 24 * 60 * 60 * 1000;

  function asNumber(value) {
    const number = Number(value);
    return Number.isFinite(number) ? number : 0;
  }

  function round2(value) {
    const number = asNumber(value);
    return Math.round((number + Math.sign(number) * Number.EPSILON) * 100) / 100;
  }

  function todayISO(date) {
    const value = date || new Date();
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function dateValue(dateString) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateString || '')) return null;
    const parts = dateString.split('-').map(Number);
    const value = Date.UTC(parts[0], parts[1] - 1, parts[2]);
    const check = new Date(value);
    if (check.getUTCFullYear() !== parts[0] || check.getUTCMonth() !== parts[1] - 1 || check.getUTCDate() !== parts[2]) return null;
    return value;
  }

  function addDays(dateString, days) {
    const value = dateValue(dateString);
    const count = Number(days);
    if (value === null || !Number.isFinite(count)) return '';
    return new Date(value + Math.trunc(count) * DAY_MS).toISOString().slice(0, 10);
  }

  function daysBetween(fromDate, toDate) {
    const from = dateValue(fromDate);
    const to = dateValue(toDate);
    if (from === null || to === null) return null;
    return Math.round((to - from) / DAY_MS);
  }

  function isDebt(record) {
    return asNumber(record.endingDebit) > 0 || asNumber(record.paidAmount) > 0;
  }

  function isAdvance(record) {
    return asNumber(record.endingCredit) > 0 && asNumber(record.endingDebit) <= 0;
  }

  function remainingDebt(record) {
    return Math.max(0, round2(asNumber(record.endingDebit) - asNumber(record.paidAmount)));
  }

  function getStatus(record, today) {
    const currentDay = today || todayISO();
    if (isDebt(record)) {
      if (remainingDebt(record) <= 0) return 'paid';
      if (!record.dueDate) return 'noDueDate';
      const days = daysBetween(currentDay, record.dueDate);
      if (days === null) return 'noDueDate';
      if (days < 0) return 'overdue';
      if (days <= 7) return 'dueSoon';
      return 'active';
    }
    if (isAdvance(record)) return 'advance';
    return 'noBalance';
  }

  const STATUS_LABELS = {
    active: 'Активно',
    overdue: 'Просрочено',
    dueSoon: 'Скоро',
    noDueDate: 'Срок не задан',
    paid: 'Погашено',
    advance: 'Аванс / переплата',
    noBalance: 'Без остатка'
  };

  function summarize(records, today) {
    const currentDay = today || todayISO();
    const debtRecords = records.filter(isDebt);
    const advanceRecords = records.filter(isAdvance);
    let debtTotal = 0;
    let overdueTotal = 0;
    let dueSoonTotal = 0;
    let overdueCount = 0;
    let dueSoonCount = 0;
    let noDueDateCount = 0;
    debtRecords.forEach((record) => {
      const remaining = remainingDebt(record);
      debtTotal += remaining;
      const status = getStatus(record, currentDay);
      if (status === 'overdue') {
        overdueCount += 1;
        overdueTotal += remaining;
      } else if (status === 'dueSoon') {
        dueSoonCount += 1;
        dueSoonTotal += remaining;
      } else if (status === 'noDueDate') {
        noDueDateCount += 1;
      }
    });
    const advanceTotal = advanceRecords.reduce((sum, record) => sum + Math.max(0, asNumber(record.endingCredit)), 0);
    debtTotal = round2(debtTotal);
    return {
      debtTotal,
      overdueTotal: round2(overdueTotal),
      dueSoonTotal: round2(dueSoonTotal),
      overdueCount,
      dueSoonCount,
      noDueDateCount,
      debtCount: debtRecords.length,
      advanceTotal: round2(advanceTotal),
      advanceCount: advanceRecords.length,
      netTotal: round2(debtTotal - advanceTotal)
    };
  }

  function formatAmount(value) {
    return new Intl.NumberFormat('ru-RU', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(asNumber(value));
  }

  return {
    DAY_MS,
    asNumber,
    round2,
    todayISO,
    dateValue,
    addDays,
    daysBetween,
    isDebt,
    isAdvance,
    remainingDebt,
    getStatus,
    STATUS_LABELS,
    summarize,
    formatAmount
  };
});
