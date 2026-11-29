import type {
  BudgetEvaluationView,
  GoalView,
  RecurringTransactionRecord,
} from '@/db/types';
import { projectRecurringDatesInMonth } from './calendar';
import {
  getCalendarDaysDifference,
  getMonthDateBounds,
} from './dates';

export interface SafeToSpendResult {
  safeToSpend: number;
  dailyAllowance: number;
  availableBalance: number;
  upcomingBillsTotal: number;
  upcomingBillsCount: number;
  remainingDaysInMonth: number;
}

export interface FinancialHealthPillar {
  key: 'cashflow' | 'budget' | 'savings';
  label: string;
  score: number;
  detail: string;
}

export interface FinancialHealthResult {
  overallScore: number | null;
  grade: 'Sangat Baik' | 'Baik' | 'Perlu Perhatian' | 'Kritis' | 'Belum Tersedia';
  summary: string;
  pillars: FinancialHealthPillar[];
  formulaNote: string;
}

function clampScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

/**
 * Menghitung dana aman dibelanjakan (Safe-to-Spend) untuk sisa bulan aktif:
 * Safe-to-Spend = Saldo Tersedia - Total Tagihan Berulang (expense) sisa bulan ini.
 */
export function calculateSafeToSpend(params: {
  availableBalance: number;
  recurringRules: RecurringTransactionRecord[];
  month: string;
  today: string;
}): SafeToSpendResult {
  const { startDate, endDate } = getMonthDateBounds(params.month);
  const cutoffDate = params.today > startDate ? params.today : startDate;

  let upcomingBillsTotal = 0;
  let upcomingBillsCount = 0;

  if (cutoffDate <= endDate) {
    for (const rule of params.recurringRules) {
      if (!rule.isActive || rule.type !== 'expense') continue;
      const dates = projectRecurringDatesInMonth(rule, params.month);
      for (const d of dates) {
        if (d >= cutoffDate && d <= endDate) {
          upcomingBillsTotal += rule.amount;
          upcomingBillsCount += 1;
        }
      }
    }
  }

  const remainingDaysInMonth =
    cutoffDate <= endDate
      ? Math.max(1, getCalendarDaysDifference(endDate, cutoffDate) + 1)
      : 0;

  const safeToSpend = params.availableBalance - upcomingBillsTotal;
  const dailyAllowance =
    safeToSpend > 0 && remainingDaysInMonth > 0
      ? Math.floor(safeToSpend / remainingDaysInMonth)
      : 0;

  return {
    safeToSpend,
    dailyAllowance,
    availableBalance: params.availableBalance,
    upcomingBillsTotal,
    upcomingBillsCount,
    remainingDaysInMonth,
  };
}

/**
 * Menghitung skor kesehatan keuangan deterministik & transparan (0–100):
 * 40% Arus Kas + 30% Disiplin Anggaran + 30% Performa Tabungan.
 */
export function calculateFinancialHealthScore(params: {
  monthlyIncome: number;
  monthlyExpense: number;
  savingsRatePct: number | null;
  budgets: BudgetEvaluationView[];
  activeGoals: GoalView[];
  totalTransactionCount: number;
}): FinancialHealthResult {
  const formulaNote =
    'Bobot transparan: 40% Arus Kas + 30% Disiplin Anggaran + 30% Performa Tabungan.';

  if (params.totalTransactionCount === 0 && params.budgets.length === 0) {
    return {
      overallScore: null,
      grade: 'Belum Tersedia',
      summary: 'Catat transaksi pertama Anda untuk melihat skor kesehatan keuangan bulanan.',
      pillars: [],
      formulaNote,
    };
  }

  // 1. Pillar: Arus Kas (40%)
  let cashflowScore = 50;
  let cashflowDetail = 'Belum ada arus kas pada bulan aktif.';
  if (params.monthlyIncome > 0) {
    const netRatio = (params.monthlyIncome - params.monthlyExpense) / params.monthlyIncome;
    if (netRatio >= 0.25) {
      cashflowScore = 95 + Math.min(5, Math.round((netRatio - 0.25) * 20));
      cashflowDetail = 'Arus kas surplus sehat di atas 25% pemasukan.';
    } else if (netRatio >= 0) {
      cashflowScore = 65 + Math.round((netRatio / 0.25) * 30);
      cashflowDetail = 'Arus kas positif, pengeluaran lebih kecil dari pemasukan.';
    } else {
      cashflowScore = clampScore(55 + netRatio * 70);
      cashflowDetail = 'Pengeluaran bulan ini melebihi pemasukan.';
    }
  } else if (params.monthlyExpense > 0) {
    cashflowScore = 25;
    cashflowDetail = 'Terdapat pengeluaran tanpa catatan pemasukan bulan ini.';
  }

  // 2. Pillar: Disiplin Anggaran (30%)
  let budgetScore = 65;
  let budgetDetail = 'Belum ada anggaran yang ditetapkan bulan ini.';
  if (params.budgets.length > 0) {
    const exceededCount = params.budgets.filter((b) => b.status === 'exceeded').length;
    const warningCount = params.budgets.filter((b) => b.status === 'warning').length;
    const safeCount = params.budgets.length - exceededCount - warningCount;
    const weighted =
      (safeCount * 100 + warningCount * 75 + exceededCount * 25) / params.budgets.length;
    budgetScore = clampScore(weighted);
    budgetDetail =
      exceededCount === 0
        ? `${params.budgets.length} kategori anggaran masih terkendali.`
        : `${exceededCount} dari ${params.budgets.length} anggaran melebihi batas.`;
  }

  // 3. Pillar: Performa Tabungan (30%)
  let savingsScore = 50;
  let savingsDetail = 'Rasio tabungan belum dapat dihitung.';
  const goalBonus = params.activeGoals.some((g) => g.progressPct > 0) ? 5 : 0;

  if (params.savingsRatePct !== null) {
    if (params.savingsRatePct >= 20) {
      savingsScore = clampScore(
        90 + Math.min(10, (params.savingsRatePct - 20) * 0.5) + goalBonus
      );
      savingsDetail = `Rasio tabungan ${params.savingsRatePct.toLocaleString('id-ID')}% (di atas target 20%).`;
    } else if (params.savingsRatePct >= 10) {
      savingsScore = clampScore(70 + ((params.savingsRatePct - 10) / 10) * 20 + goalBonus);
      savingsDetail = `Rasio tabungan ${params.savingsRatePct.toLocaleString('id-ID')}% (cukup baik).`;
    } else if (params.savingsRatePct >= 0) {
      savingsScore = clampScore(45 + (params.savingsRatePct / 10) * 25 + goalBonus);
      savingsDetail = `Rasio tabungan ${params.savingsRatePct.toLocaleString('id-ID')}% (masih tipis).`;
    } else {
      savingsScore = clampScore(35 + params.savingsRatePct * 0.5);
      savingsDetail = `Defisit tabungan (${params.savingsRatePct.toLocaleString('id-ID')}%).`;
    }
  } else if (goalBonus > 0) {
    savingsScore = 60;
    savingsDetail = 'Target tabungan aktif berjalan, belum ada pemasukan bulan ini.';
  }

  const overallScore = clampScore(
    cashflowScore * 0.4 + budgetScore * 0.3 + savingsScore * 0.3
  );

  let grade: FinancialHealthResult['grade'] = 'Kritis';
  let summary = 'Perlu evaluasi pengeluaran dan arus kas bulan ini agar kembali seimbang.';
  if (overallScore >= 80) {
    grade = 'Sangat Baik';
    summary =
      'Arus kas, disiplin anggaran, dan performa tabungan Anda berada di jalur yang sangat sehat.';
  } else if (overallScore >= 65) {
    grade = 'Baik';
    summary =
      'Kondisi keuangan cukup stabil. Jaga ritme anggaran dan tingkatkan porsi tabungan.';
  } else if (overallScore >= 45) {
    grade = 'Perlu Perhatian';
    summary =
      'Beberapa pos mulai menipis. Pantau anggaran dan batasi pengeluaran non-esensial.';
  }

  return {
    overallScore,
    grade,
    summary,
    pillars: [
      { key: 'cashflow', label: 'Arus Kas', score: cashflowScore, detail: cashflowDetail },
      {
        key: 'budget',
        label: 'Disiplin Anggaran',
        score: budgetScore,
        detail: budgetDetail,
      },
      {
        key: 'savings',
        label: 'Performa Tabungan',
        score: savingsScore,
        detail: savingsDetail,
      },
    ],
    formulaNote,
  };
}
