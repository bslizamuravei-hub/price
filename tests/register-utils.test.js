'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const U = require('../app/register-utils');

function record(overrides) {
  return {
    endingDebit: 0,
    endingCredit: 0,
    paidAmount: 0,
    dueDate: '',
    ...overrides
  };
}

test('calculates an individual due date after shipment', () => {
  assert.equal(U.addDays('2026-01-31', 30), '2026-03-02');
  assert.equal(U.addDays('2026-02-28', 1), '2026-03-01');
  assert.equal(U.daysBetween('2026-12-29', '2026-12-30'), 1);
});

test('classifies overdue, upcoming, unpaid and advance balances', () => {
  const today = '2026-12-29';
  assert.equal(U.getStatus(record({ endingDebit: 100, dueDate: '2026-12-28' }), today), 'overdue');
  assert.equal(U.getStatus(record({ endingDebit: 100, dueDate: '2026-12-30' }), today), 'dueSoon');
  assert.equal(U.getStatus(record({ endingDebit: 100, dueDate: '2027-01-20' }), today), 'active');
  assert.equal(U.getStatus(record({ endingDebit: 100 }), today), 'noDueDate');
  assert.equal(U.getStatus(record({ endingDebit: 100, paidAmount: 100 }), today), 'paid');
  assert.equal(U.getStatus(record({ endingCredit: 50 }), today), 'advance');
});

test('summarizes current debt without counting advances as debt', () => {
  const records = [
    record({ endingDebit: 100, dueDate: '2026-12-28' }),
    record({ endingDebit: 200, dueDate: '2026-12-30' }),
    record({ endingDebit: 300 }),
    record({ endingDebit: 400, paidAmount: 400 }),
    record({ endingCredit: 50 })
  ];
  const summary = U.summarize(records, '2026-12-29');
  assert.equal(summary.debtTotal, 600);
  assert.equal(summary.overdueTotal, 100);
  assert.equal(summary.dueSoonTotal, 200);
  assert.equal(summary.noDueDateCount, 1);
  assert.equal(summary.advanceTotal, 50);
  assert.equal(summary.netTotal, 550);
});

test('partial payments reduce the remaining debt', () => {
  const item = record({ endingDebit: 100.25, paidAmount: 25.1 });
  assert.equal(U.remainingDebt(item), 75.15);
});
