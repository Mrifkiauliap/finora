import { describe, expect, it } from 'vitest';
import type {
  CategoryRecord,
  RecurringTransactionRecord,
  TransactionRecord,
} from '@/db/types';
import { detectBillAnomalies } from '@/domain/billAnomaly';

const CATEGORIES: CategoryRecord[] = [
  {
    id: 'cat-sys-bills',
    name: 'Tagihan & Utilitas',
    type: 'expense',
    icon: 'zap',
    color: '#F59E0B',
    isSystem: true,
    isArchived: false,
    sortOrder: 3,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'cat-sys-entertainment',
    name: 'Hiburan',
    type: 'expense',
    icon: 'tv',
    color: '#8B5CF6',
    isSystem: true,
    isArchived: false,
    sortOrder: 5,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

function makeRule(overrides: Partial<RecurringTransactionRecord>): RecurringTransactionRecord {
  return {
    id: 'rec-1',
    type: 'expense',
    amount: 150_000,
    categoryId: 'cat-sys-bills',
    accountId: 'acc-sys-bank',
    note: 'WiFi Rumah',
    paymentMethod: 'bank_transfer',
    frequency: 'monthly',
    interval: 1,
    anchorDay: 10,
    startDate: '2026-01-10',
    endDate: null,
    nextRunDate: '2026-12-03',
    lastGeneratedDate: '2026-11-10',
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeTx(
  id: string,
  date: string,
  amount: number,
  categoryId = 'cat-sys-bills'
): TransactionRecord {
  return {
    id,
    type: 'expense',
    amount,
    categoryId,
    accountId: 'acc-sys-bank',
    date,
    note: 'Tagihan',
    paymentMethod: 'bank_transfer',
    recurringRuleId: null,
    recurringOccurrenceDate: null,
    createdAt: `${date}T10:00:00.000Z`,
    updatedAt: `${date}T10:00:00.000Z`,
  };
}

describe('detectBillAnomalies', () => {
  it('flags overdue and upcoming_due recurring bills within 3 days while ignoring far-future ones', () => {
    const anomalies = detectBillAnomalies({
      today: '2026-12-02',
      categories: CATEGORIES,
      transactions: [],
      recurringRules: [
        makeRule({ id: 'rec-overdue', note: 'Listrik', nextRunDate: '2026-12-01' }),
        makeRule({ id: 'rec-soon', note: 'Internet', nextRunDate: '2026-12-04' }),
        makeRule({ id: 'rec-later', note: 'Streaming', nextRunDate: '2026-12-12' }),
      ],
    });

    const ids = anomalies.map((a) => a.id);
    expect(ids).toContain('due-rec-overdue');
    expect(ids).toContain('due-rec-soon');
    expect(ids).not.toContain('due-rec-later');

    expect(anomalies.find((a) => a.id === 'due-rec-overdue')?.severity).toBe('danger');
    expect(anomalies.find((a) => a.id === 'due-rec-soon')?.severity).toBe('warning');
  });

  it('flags bill_spike when current month bill category spends >= 25% above 3-month average', () => {
    const transactions: TransactionRecord[] = [
      makeTx('tx-1', '2026-09-10', 200_000),
      makeTx('tx-2', '2026-10-10', 200_000),
      makeTx('tx-3', '2026-11-10', 200_000),
      makeTx('tx-4', '2026-12-02', 320_000), // +60% spike
    ];

    const anomalies = detectBillAnomalies({
      today: '2026-12-02',
      referenceMonth: '2026-12',
      categories: CATEGORIES,
      recurringRules: [],
      transactions,
    });

    const spike = anomalies.find((a) => a.kind === 'bill_spike');
    expect(spike).toBeDefined();
    expect(spike?.deltaPercent).toBe(60);
    expect(spike?.severity).toBe('danger');
  });

  it('does not flag bill_spike when current month spend is within normal range', () => {
    const transactions: TransactionRecord[] = [
      makeTx('tx-1', '2026-09-10', 200_000),
      makeTx('tx-2', '2026-10-10', 200_000),
      makeTx('tx-3', '2026-12-02', 210_000), // +5%
    ];

    const anomalies = detectBillAnomalies({
      today: '2026-12-02',
      referenceMonth: '2026-12',
      categories: CATEGORIES,
      recurringRules: [],
      transactions,
    });

    expect(anomalies.filter((a) => a.kind === 'bill_spike')).toHaveLength(0);
  });
});
