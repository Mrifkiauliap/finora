import { describe, expect, it } from 'vitest';
import {
  buildBudgetExhaustionPredictions,
  computeCashflowForecast,
  estimateDailyDiscretionarySpend,
} from '@/domain/forecast';

describe('forecast domain helpers', () => {
  it('estimates daily discretionary expense excluding recurring transactions', () => {
    const avg = estimateDailyDiscretionarySpend(
      [
        {
          id: 'tx-1',
          type: 'expense',
          amount: 300_000,
          categoryId: 'c-1',
          accountId: 'a-1',
          date: '2026-11-28',
          note: 'Belanja',
          paymentMethod: 'cash',
          recurringRuleId: null,
          recurringOccurrenceDate: null,
          createdAt: '2026-11-28T00:00:00Z',
          updatedAt: '2026-11-28T00:00:00Z',
        },
        {
          id: 'tx-rec',
          type: 'expense',
          amount: 900_000,
          categoryId: 'c-1',
          accountId: 'a-1',
          date: '2026-11-28',
          note: 'Tagihan rutin',
          paymentMethod: 'bank_transfer',
          recurringRuleId: 'rec-1',
          recurringOccurrenceDate: '2026-11-28',
          createdAt: '2026-11-28T00:00:00Z',
          updatedAt: '2026-11-28T00:00:00Z',
        },
      ],
      '2026-11-29',
      30
    );

    expect(avg).toBe(10_000);
  });

  it('predicts budget exhaustion dates and computes baseline vs scenario projection', () => {
    const budgets = buildBudgetExhaustionPredictions({
      budgets: [
        {
          id: 'b-1',
          categoryId: 'cat-food',
          month: '2026-11',
          limitAmount: 1_000_000,
          warningThresholdPct: 80,
          createdAt: '2026-11-01T00:00:00Z',
          updatedAt: '2026-11-01T00:00:00Z',
        },
      ],
      transactions: [
        {
          id: 't-1',
          type: 'expense',
          amount: 800_000,
          categoryId: 'cat-food',
          accountId: 'acc-1',
          date: '2026-11-10',
          note: 'Makan',
          paymentMethod: 'cash',
          recurringRuleId: null,
          recurringOccurrenceDate: null,
          createdAt: '2026-11-10T00:00:00Z',
          updatedAt: '2026-11-10T00:00:00Z',
        },
      ],
      categories: [
        {
          id: 'cat-food',
          name: 'Makan',
          type: 'expense',
          icon: 'utensils',
          color: '#10B981',
          isSystem: true,
          isArchived: false,
          sortOrder: 1,
          createdAt: '2026-11-01T00:00:00Z',
          updatedAt: '2026-11-01T00:00:00Z',
        },
      ],
      month: '2026-11',
      today: '2026-11-10',
    });

    // 800.000 over 10 elapsed days = 80.000/day -> 200.000 remaining = 3 days -> 2026-11-13
    expect(budgets[0]?.status).toBe('at_risk');
    expect(budgets[0]?.daysUntilExhausted).toBe(3);
    expect(budgets[0]?.projectedExhaustionDate).toBe('2026-11-13');

    const forecast = computeCashflowForecast({
      today: '2026-11-10',
      horizonDays: 7,
      startingBalance: 1_000_000,
      transactions: [
        {
          id: 't-avg',
          type: 'expense',
          amount: 300_000,
          categoryId: 'cat-food',
          accountId: 'acc-1',
          date: '2026-11-09',
          note: 'Makan',
          paymentMethod: 'cash',
          recurringRuleId: null,
          recurringOccurrenceDate: null,
          createdAt: '2026-11-09T00:00:00Z',
          updatedAt: '2026-11-09T00:00:00Z',
        },
      ],
      recurringRules: [],
      categories: [],
      accounts: [],
      budgets: [],
      scenario: {
        expenseDeltaPct: -50,
        monthlyExtraIncome: 300_000,
        monthlyExtraExpense: 0,
      },
    });

    expect(forecast.avgDailyDiscretionaryExpense).toBe(10_000);
    // Baseline: 1_000_000 - 7 * 10_000 = 930_000
    expect(forecast.endBaselineBalance).toBe(930_000);
    // Scenario: -50% daily (5_000/day) + 300_000/30 (10_000/day) => +5_000/day => 1_035_000
    expect(forecast.endScenarioBalance).toBe(1_035_000);
  });
});
