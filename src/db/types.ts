export type TransactionType = 'income' | 'expense';

export type PaymentMethod =
  | 'cash'
  | 'bank_transfer'
  | 'e_wallet'
  | 'debit_card'
  | 'credit_card'
  | 'other';

export type AccountType =
  | 'bank'
  | 'e_wallet'
  | 'cash'
  | 'credit_card'
  | 'investment'
  | 'other';

export type GoalStatus = 'active' | 'completed' | 'paused';

export type RecurringFrequency = 'daily' | 'weekly' | 'monthly' | 'yearly';

export type ThemePreference = 'dark' | 'light' | 'system';

export type UiDensity = 'minimal' | 'standard' | 'detailed';

export type BudgetStatus = 'safe' | 'warning' | 'exceeded';

export interface AccountRecord {
  id: string;
  name: string;
  type: AccountType;
  provider: string;
  initialBalance: number;
  icon: string;
  color: string;
  note: string;
  isSystem: boolean;
  isArchived: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface AccountTransferRecord {
  id: string;
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  adminFee: number;
  date: string;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface TransactionRecord {
  id: string;
  type: TransactionType;
  amount: number;
  categoryId: string;
  accountId: string;
  date: string;
  note: string;
  paymentMethod: PaymentMethod;
  recurringRuleId: string | null;
  recurringOccurrenceDate: string | null;
  createdAt: string;
  updatedAt: string;
}

export type TransactionRecordV1 = Omit<TransactionRecord, 'accountId'>;

export interface CategoryRecord {
  id: string;
  name: string;
  type: TransactionType;
  icon: string;
  color: string;
  isSystem: boolean;
  isArchived: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface BudgetRecord {
  id: string;
  categoryId: string;
  month: string;
  limitAmount: number;
  warningThresholdPct: number;
  createdAt: string;
  updatedAt: string;
}

export interface FinancialGoalRecord {
  id: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  deadline: string | null;
  status: GoalStatus;
  icon: string;
  color: string;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface GoalContributionRecord {
  id: string;
  goalId: string;
  amount: number;
  date: string;
  note: string;
  createdAt: string;
}

export interface RecurringTransactionRecord {
  id: string;
  type: TransactionType;
  amount: number;
  categoryId: string;
  accountId: string;
  note: string;
  paymentMethod: PaymentMethod;
  frequency: RecurringFrequency;
  interval: number;
  anchorDay: number | null;
  startDate: string;
  endDate: string | null;
  nextRunDate: string;
  lastGeneratedDate: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export type RecurringTransactionRecordV1 = Omit<RecurringTransactionRecord, 'accountId'>;

export interface AppSettingsRecord {
  id: 'default';
  theme: ThemePreference;
  uiDensity?: UiDensity;
  currency: 'IDR';
  locale: 'id-ID';
  firstDayOfWeek: 0 | 1;
  defaultWarningThresholdPct: number;
  showBalancesMasked: boolean;
  useCalculatorKeypad?: boolean;
  pinLockEnabled?: boolean;
  pinHash?: string | null;
  pinSalt?: string | null;
  pinAutoLockMinutes?: number;
  lastBackupAt: string | null;
  onboardingCompleted: boolean;
  schemaMetaVersion: number;
  updatedAt: string;
}

export interface BackupPayloadV1 {
  transactions: TransactionRecordV1[];
  categories: CategoryRecord[];
  budgets: BudgetRecord[];
  financialGoals: FinancialGoalRecord[];
  goalContributions: GoalContributionRecord[];
  recurringTransactions: RecurringTransactionRecordV1[];
  appSettings: AppSettingsRecord[];
}

export interface BackupEnvelopeV1 {
  appName: 'Finora';
  backupFormatVersion: 1;
  dbSchemaVersion: number;
  exportedAt: string;
  checksum: {
    algorithm: 'SHA-256';
    value: string;
  };
  payload: BackupPayloadV1;
}

export interface BackupPayloadV2 {
  accounts: AccountRecord[];
  accountTransfers: AccountTransferRecord[];
  transactions: TransactionRecord[];
  categories: CategoryRecord[];
  budgets: BudgetRecord[];
  financialGoals: FinancialGoalRecord[];
  goalContributions: GoalContributionRecord[];
  recurringTransactions: RecurringTransactionRecord[];
  debts?: DebtRecord[];
  debtPayments?: DebtPaymentRecord[];
  appSettings: AppSettingsRecord[];
}

export interface BackupEnvelopeV2 {
  appName: 'Finora';
  backupFormatVersion: 2;
  dbSchemaVersion: number;
  exportedAt: string;
  checksum: {
    algorithm: 'SHA-256';
    value: string;
  };
  payload: BackupPayloadV2;
}

export type DebtDirection = 'payable' | 'receivable';
export type DebtStatus = 'open' | 'settled';

export interface DebtRecord {
  id: string;
  personName: string;
  direction: DebtDirection;
  totalAmount: number;
  paidAmount: number;
  dueDate: string | null;
  status: DebtStatus;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface DebtPaymentRecord {
  id: string;
  debtId: string;
  amount: number;
  date: string;
  accountId: string | null;
  transactionId: string | null;
  note: string;
  createdAt: string;
}

export interface DebtView extends DebtRecord {
  remainingAmount: number;
  progressPct: number;
  isOverdue: boolean;
}

export interface AccountView extends AccountRecord {
  currentBalance: number;
  totalIncome: number;
  totalExpense: number;
  transferIn: number;
  transferOut: number;
  transactionCount: number;
}

export interface AccountTransferView extends AccountTransferRecord {
  fromAccountName: string;
  fromAccountType: AccountType;
  fromAccountColor: string;
  toAccountName: string;
  toAccountType: AccountType;
  toAccountColor: string;
}

export interface TransactionView extends TransactionRecord {
  categoryName: string;
  categoryIcon: string;
  categoryColor: string;
  categoryArchived: boolean;
  accountName: string;
  accountType: AccountType;
  accountColor: string;
  accountArchived: boolean;
}

export interface BudgetEvaluationView extends BudgetRecord {
  categoryName: string;
  categoryIcon: string;
  categoryColor: string;
  spentAmount: number;
  remainingAmount: number;
  utilizationPct: number;
  status: BudgetStatus;
}

export interface GoalView extends FinancialGoalRecord {
  progressPct: number;
  remainingTarget: number;
  requiredMonthlySaving: number | null;
  remainingMonths: number | null;
  isOverdue: boolean;
}

export interface RecurringRuleView extends RecurringTransactionRecord {
  categoryName: string;
  categoryIcon: string;
  categoryColor: string;
  accountName: string;
  accountType: AccountType;
  upcomingDates: string[];
}
