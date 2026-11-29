import { describe, expect, it } from 'vitest';
import {
  calculateAccountBalances,
  calculateNetBalance,
} from '@/domain/financeCalculators';

describe('Multi-Account Balance & Transfer Calculators', () => {
  it('computes per-account balances from initialBalance, transactions, transfers, and adminFee', () => {
    const accounts = [
      { id: 'acc-bsi', initialBalance: 1_000_000 },
      { id: 'acc-gopay', initialBalance: 200_000 },
      { id: 'acc-cash', initialBalance: 300_000 },
    ];

    const transactions = [
      { accountId: 'acc-bsi', type: 'income' as const, amount: 5_000_000 },
      { accountId: 'acc-bsi', type: 'expense' as const, amount: 1_200_000 },
      { accountId: 'acc-gopay', type: 'expense' as const, amount: 150_000 },
      { accountId: 'acc-cash', type: 'expense' as const, amount: 50_000 },
    ];

    const transfers = [
      {
        fromAccountId: 'acc-bsi',
        toAccountId: 'acc-gopay',
        amount: 500_000,
        adminFee: 2_500,
      },
    ];

    const balances = calculateAccountBalances(accounts, transactions, transfers);
    expect(balances.get('acc-bsi')?.currentBalance).toBe(4_297_500);
    expect(balances.get('acc-bsi')?.transferOut).toBe(502_500);
    expect(balances.get('acc-gopay')?.currentBalance).toBe(550_000);
    expect(balances.get('acc-gopay')?.transferIn).toBe(500_000);
    expect(balances.get('acc-cash')?.currentBalance).toBe(250_000);

    const sumAccounts = Array.from(balances.values()).reduce(
      (sum, m) => sum + m.currentBalance,
      0
    );
    const netBalance = calculateNetBalance(transactions, accounts, transfers);

    expect(netBalance).toBe(5_097_500);
    expect(sumAccounts).toBe(netBalance);
  });
});
