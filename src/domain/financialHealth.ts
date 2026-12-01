import type {
  BudgetEvaluationView,
  DebtRecord,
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
  key: 'cashflow' | 'savings' | 'emergency' | 'debt' | 'budget';
  label: string;
  weightPct: number;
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
 * Menghitung skor kesehatan keuangan deterministik & transparan (0–100)
 * mengacu pada kerangka Financial Health Network (FinHealth), CFP/FPSB Indonesia,
 * OJK (dana darurat 3–6 bulan & beban utang <= 35%), serta aturan 50/30/20 (tabungan >= 20%).
 */
export function calculateFinancialHealthScore(params: {
  monthlyIncome: number;
  monthlyExpense: number;
  savingsRatePct: number | null;
  budgets: BudgetEvaluationView[];
  activeGoals: GoalView[];
  totalTransactionCount: number;
  netBalance?: number;
  avgMonthlyExpense?: number;
  openDebts?: DebtRecord[];
  today?: string;
}): FinancialHealthResult {
  const formulaNote =
    'Bobot 5 pilar (FinHealth, CFP/FPSB & OJK): 25% Arus Kas + 20% Tabungan (50/30/20) + 20% Dana Darurat (3–6 bln) + 20% Beban Utang (≤35%) + 15% Anggaran.';

  if (params.totalTransactionCount === 0 && params.budgets.length === 0) {
    return {
      overallScore: null,
      grade: 'Belum Tersedia',
      summary: 'Catat transaksi pertama Anda untuk melihat skor kesehatan keuangan bulanan.',
      pillars: [],
      formulaNote,
    };
  }

  // 1. Pillar: Arus Kas (25%)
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

  // 2. Pillar: Disiplin Anggaran (15%)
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

  // 3. Pillar: Rasio Tabungan 50/30/20 (20%)
  let savingsScore = 50;
  let savingsDetail = 'Rasio tabungan belum dapat dihitung.';
  const goalBonus = params.activeGoals.some((g) => g.progressPct > 0) ? 5 : 0;

  if (params.savingsRatePct !== null) {
    if (params.savingsRatePct >= 20) {
      savingsScore = clampScore(
        90 + Math.min(10, (params.savingsRatePct - 20) * 0.5) + goalBonus
      );
      savingsDetail = `Rasio tabungan ${params.savingsRatePct.toLocaleString('id-ID')}% (memenuhi patokan >= 20% aturan 50/30/20).`;
    } else if (params.savingsRatePct >= 10) {
      savingsScore = clampScore(70 + ((params.savingsRatePct - 10) / 10) * 20 + goalBonus);
      savingsDetail = `Rasio tabungan ${params.savingsRatePct.toLocaleString('id-ID')}% (cukup baik, dorong menuju 20%).`;
    } else if (params.savingsRatePct >= 0) {
      savingsScore = clampScore(45 + (params.savingsRatePct / 10) * 25 + goalBonus);
      savingsDetail = `Rasio tabungan ${params.savingsRatePct.toLocaleString('id-ID')}% (masih tipis di bawah 10%).`;
    } else {
      savingsScore = clampScore(35 + params.savingsRatePct * 0.5);
      savingsDetail = `Defisit tabungan (${params.savingsRatePct.toLocaleString('id-ID')}%).`;
    }
  } else if (goalBonus > 0) {
    savingsScore = 60;
    savingsDetail = 'Target tabungan aktif berjalan, belum ada pemasukan bulan ini.';
  }

  // 4. Pillar: Ketahanan Dana Darurat / Emergency Runway (20% — standar FPSB/OJK 3–6 bulan pengeluaran)
  let emergencyScore = 70;
  let emergencyDetail = 'Estimasi dana darurat belum dihitung.';
  if (params.netBalance !== undefined) {
    const monthlyBurn = params.avgMonthlyExpense ?? params.monthlyExpense;
    if (params.netBalance <= 0) {
      emergencyScore = 10;
      emergencyDetail = 'Saldo bersih belum mencukupi untuk bantalan dana darurat.';
    } else if (monthlyBurn <= 0) {
      emergencyScore = 75;
      emergencyDetail = 'Saldo tersedia positif, menunggu baseline pengeluaran bulanan.';
    } else {
      const runwayMonths = params.netBalance / monthlyBurn;
      const runwayText = (Math.round(runwayMonths * 10) / 10).toLocaleString('id-ID');
      if (runwayMonths >= 6) {
        emergencyScore = 100;
        emergencyDetail = `Dana darurat ±${runwayText} bulan pengeluaran (ideal >= 6 bulan FPSB/OJK).`;
      } else if (runwayMonths >= 3) {
        emergencyScore = clampScore(80 + ((runwayMonths - 3) / 3) * 19);
        emergencyDetail = `Dana darurat ±${runwayText} bulan pengeluaran (memenuhi batas aman 3–6 bulan).`;
      } else if (runwayMonths >= 1) {
        emergencyScore = clampScore(50 + ((runwayMonths - 1) / 2) * 29);
        emergencyDetail = `Dana darurat ±${runwayText} bulan — tingkatkan bertahap menuju minimal 3 bulan.`;
      } else {
        emergencyScore = clampScore(15 + runwayMonths * 35);
        emergencyDetail = `Dana darurat ±${runwayText} bulan (< 1 bulan pengeluaran bulanan).`;
      }
    }
  }

  // 5. Pillar: Beban Utang / Solvency Ratio (20% — patokan OJK & CFP <= 35%)
  let debtScore = 100;
  let debtDetail = 'Bebas utang aktif (0% rasio beban utang).';
  const activePayables = (params.openDebts ?? []).filter(
    (d) => d.direction === 'payable' && d.status === 'open'
  );
  const totalOpenPayable = activePayables.reduce(
    (sum, d) => sum + Math.max(0, d.totalAmount - d.paidAmount),
    0
  );
  const hasOverdueDebt = activePayables.some(
    (d) => Boolean(d.dueDate && params.today && d.dueDate < params.today)
  );

  if (totalOpenPayable > 0) {
    const capacityBase = Math.max(params.netBalance ?? 0, params.monthlyIncome * 6, 1);
    const debtRatio = totalOpenPayable / capacityBase;
    const ratioPct = Math.round(debtRatio * 100);

    if (debtRatio <= 0.2) {
      debtScore = clampScore(90 + (1 - debtRatio / 0.2) * 10);
      debtDetail = `Beban utang ${ratioPct}% dari kapasitas aset/likuiditas (sangat aman ≤ 20%).`;
    } else if (debtRatio <= 0.35) {
      debtScore = clampScore(70 + (1 - (debtRatio - 0.2) / 0.15) * 19);
      debtDetail = `Beban utang ${ratioPct}% (masih di bawah batas sehat OJK/CFP 35%).`;
    } else if (debtRatio <= 0.6) {
      debtScore = clampScore(45 + (1 - (debtRatio - 0.35) / 0.25) * 24);
      debtDetail = `Beban utang ${ratioPct}% melewati batas sehat 35%; prioritaskan pelunasan.`;
    } else {
      debtScore = clampScore(44 - (debtRatio - 0.6) * 45);
      debtDetail = `Beban utang tinggi (${ratioPct}% dari aset/kapasitas 6 bulan).`;
    }

    if (hasOverdueDebt) {
      debtScore = Math.max(0, debtScore - 10);
      debtDetail += ' Ada utang melewati jatuh tempo.';
    }
  }

  const overallScore = clampScore(
    cashflowScore * 0.25 +
      savingsScore * 0.2 +
      emergencyScore * 0.2 +
      debtScore * 0.2 +
      budgetScore * 0.15
  );

  let grade: FinancialHealthResult['grade'] = 'Kritis';
  let summary = 'Perlu evaluasi pengeluaran, dana darurat, dan beban utang agar kembali sehat.';
  if (overallScore >= 80) {
    grade = 'Sangat Baik';
    summary =
      'Arus kas, tabungan 50/30/20, dana darurat, dan rasio utang Anda berada di jalur sangat sehat.';
  } else if (overallScore >= 65) {
    grade = 'Baik';
    summary =
      'Kondisi keuangan cukup stabil. Jaga anggaran bulanan dan perkuat dana darurat 3–6 bulan.';
  } else if (overallScore >= 45) {
    grade = 'Perlu Perhatian';
    summary =
      'Beberapa pilar mulai menipis. Pantau anggaran, kendalikan utang, dan sisihkan tabungan.';
  }

  return {
    overallScore,
    grade,
    summary,
    pillars: [
      {
        key: 'cashflow',
        label: 'Arus Kas',
        weightPct: 25,
        score: cashflowScore,
        detail: cashflowDetail,
      },
      {
        key: 'savings',
        label: 'Rasio Tabungan',
        weightPct: 20,
        score: savingsScore,
        detail: savingsDetail,
      },
      {
        key: 'emergency',
        label: 'Dana Darurat',
        weightPct: 20,
        score: emergencyScore,
        detail: emergencyDetail,
      },
      {
        key: 'debt',
        label: 'Beban Utang',
        weightPct: 20,
        score: debtScore,
        detail: debtDetail,
      },
      {
        key: 'budget',
        label: 'Disiplin Anggaran',
        weightPct: 15,
        score: budgetScore,
        detail: budgetDetail,
      },
    ],
    formulaNote,
  };
}
