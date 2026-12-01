import { describe, expect, it } from 'vitest';
import {
  calculateFinancialHealthScore,
  calculateSafeToSpend,
} from '@/domain/financialHealth';

describe('financialHealth domain helpers', () => {
  it('calculates Safe-to-Spend minus upcoming active expense bills in the remaining days of the month', () => {
    const res = calculateSafeToSpend({
      availableBalance: 2_000_000,
      month: '2026-11',
      today: '2026-11-21', // 21..30 = 10 days remaining
      recurringRules: [
        {
          id: 'rec-1',
          type: 'expense',
          amount: 500_000,
          categoryId: 'cat-1',
          accountId: 'acc-1',
          note: 'Internet',
          paymentMethod: 'bank_transfer',
          frequency: 'monthly',
          interval: 1,
          anchorDay: 25,
          startDate: '2026-10-25',
          endDate: null,
          nextRunDate: '2026-11-25',
          lastGeneratedDate: null,
          isActive: true,
          createdAt: '2026-10-25T00:00:00Z',
          updatedAt: '2026-10-25T00:00:00Z',
        },
        {
          id: 'rec-2',
          type: 'income',
          amount: 3_000_000,
          categoryId: 'cat-2',
          accountId: 'acc-1',
          note: 'Bonus',
          paymentMethod: 'bank_transfer',
          frequency: 'monthly',
          interval: 1,
          anchorDay: 28,
          startDate: '2026-11-28',
          endDate: null,
          nextRunDate: '2026-11-28',
          lastGeneratedDate: null,
          isActive: true,
          createdAt: '2026-11-01T00:00:00Z',
          updatedAt: '2026-11-01T00:00:00Z',
        },
      ],
    });

    expect(res.upcomingBillsCount).toBe(1);
    expect(res.upcomingBillsTotal).toBe(500_000);
    expect(res.safeToSpend).toBe(1_500_000);
    expect(res.remainingDaysInMonth).toBe(10);
    expect(res.dailyAllowance).toBe(150_000);
  });

  it('computes transparent Financial Health Score and returns Belum Tersedia when empty', () => {
    const emptyRes = calculateFinancialHealthScore({
      monthlyIncome: 0,
      monthlyExpense: 0,
      savingsRatePct: null,
      budgets: [],
      activeGoals: [],
      totalTransactionCount: 0,
    });
    expect(emptyRes.overallScore).toBeNull();
    expect(emptyRes.grade).toBe('Belum Tersedia');

    const strongRes = calculateFinancialHealthScore({
      monthlyIncome: 10_000_000,
      monthlyExpense: 6_000_000,
      savingsRatePct: 40,
      budgets: [
        {
          id: 'b-1',
          categoryId: 'c-1',
          categoryName: 'Makan',
          categoryIcon: 'utensils',
          categoryColor: '#10B981',
          month: '2026-11',
          limitAmount: 3_000_000,
          warningThresholdPct: 80,
          spentAmount: 1_500_000,
          remainingAmount: 1_500_000,
          utilizationPct: 50,
          status: 'safe',
          createdAt: '2026-11-01T00:00:00Z',
          updatedAt: '2026-11-01T00:00:00Z',
        },
      ],
      activeGoals: [],
      totalTransactionCount: 12,
    });

    expect(strongRes.overallScore).not.toBeNull();
    expect(strongRes.overallScore!).toBeGreaterThanOrEqual(90);
    expect(strongRes.grade).toBe('Sangat Baik');
    expect(strongRes.pillars).toHaveLength(5);
  });

  it('scores Emergency Runway (3-6 months) and Debt Burden + overdue penalty transparently', () => {
    const res = calculateFinancialHealthScore({
      monthlyIncome: 10_000_000,
      monthlyExpense: 7_000_000,
      avgMonthlyExpense: 5_000_000,
      netBalance: 25_000_000, // 5 months emergency runway
      savingsRatePct: 30,
      budgets: [],
      activeGoals: [],
      totalTransactionCount: 15,
      today: '2026-12-02',
      openDebts: [
        {
          id: 'd-1',
          personName: 'Kartu Kredit',
          direction: 'payable',
          totalAmount: 30_000_000, // 50% of max(25M, 60M) = 60M -> >35%
          paidAmount: 0,
          dueDate: '2026-12-01', // overdue
          status: 'open',
          note: '',
          createdAt: '2026-11-01T00:00:00Z',
          updatedAt: '2026-11-01T00:00:00Z',
        },
      ],
    });

    expect(res.pillars).toHaveLength(5);
    const emergencyPillar = res.pillars.find((p) => p.key === 'emergency');
    const debtPillar = res.pillars.find((p) => p.key === 'debt');
    expect(emergencyPillar?.score).toBeGreaterThanOrEqual(80);
    expect(emergencyPillar?.score).toBeLessThan(100);
    expect(debtPillar?.score).toBeLessThan(65);
    expect(debtPillar?.detail).toContain('jatuh tempo');
  });
});
