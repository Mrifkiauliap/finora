import { db, type FinoraDatabase } from '@/db/database';
import { getLocalToday } from '@/domain/dates';
import { calculateNetBalance } from '@/domain/financeCalculators';
import {
  computeCashflowForecast,
  type ForecastHorizonDays,
  type ForecastResult,
  type ForecastScenarioInput,
} from '@/domain/forecast';
import { mapDexieError, ok, type ServiceResult } from './errors';

export async function getForecastData(
  options: {
    horizonDays: ForecastHorizonDays;
    scenario?: ForecastScenarioInput;
    today?: string;
  },
  database: FinoraDatabase = db
): Promise<ServiceResult<ForecastResult>> {
  const today = options.today ?? getLocalToday();
  const currentMonth = today.slice(0, 7);

  try {
    const [
      accounts,
      accountTransfers,
      transactions,
      recurringRules,
      categories,
      monthBudgets,
    ] = await Promise.all([
      database.accounts.toArray(),
      database.accountTransfers.toArray(),
      database.transactions.toArray(),
      database.recurringTransactions.toArray(),
      database.categories.toArray(),
      database.budgets.where('month').equals(currentMonth).toArray(),
    ]);

    const startingBalance = calculateNetBalance(
      transactions,
      accounts,
      accountTransfers
    );

    const forecast = computeCashflowForecast({
      today,
      horizonDays: options.horizonDays,
      startingBalance,
      transactions,
      recurringRules,
      categories,
      accounts,
      budgets: monthBudgets,
      scenario: options.scenario,
    });

    return ok(forecast);
  } catch (error) {
    return mapDexieError(error);
  }
}
