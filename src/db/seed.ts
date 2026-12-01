import { DEFAULT_WARNING_THRESHOLD_PCT } from '@/domain/constants';
import type {
  AccountRecord,
  AppSettingsRecord,
  CategoryRecord,
  PaymentMethod,
} from './types';

export function buildDefaultAppSettings(nowIso: string): AppSettingsRecord {
  return {
    id: 'default',
    theme: 'light',
    uiDensity: 'standard',
    currency: 'IDR',
    locale: 'id-ID',
    firstDayOfWeek: 1,
    defaultWarningThresholdPct: DEFAULT_WARNING_THRESHOLD_PCT,
    showBalancesMasked: false,
    useCalculatorKeypad: true,
    pinLockEnabled: false,
    pinHash: null,
    pinSalt: null,
    pinAutoLockMinutes: 5,
    lastBackupAt: null,
    onboardingCompleted: true,
    schemaMetaVersion: 3,
    updatedAt: nowIso,
  };
}

export function buildDefaultAccounts(nowIso: string): AccountRecord[] {
  return [
    {
      id: 'acc-sys-cash',
      name: 'Tunai',
      type: 'cash',
      provider: 'Kas Tunai',
      initialBalance: 0,
      icon: 'wallet',
      color: '#10B981',
      note: 'Dompet uang tunai harian',
      isSystem: true,
      isArchived: false,
      sortOrder: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'acc-sys-bank',
      name: 'Rekening Bank',
      type: 'bank',
      provider: '',
      initialBalance: 0,
      icon: 'landmark',
      color: '#38BDF8',
      note: 'Rekening bank utama (dapat diubah namanya, mis. BSI / Bank Jago)',
      isSystem: true,
      isArchived: false,
      sortOrder: 2,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'acc-sys-ewallet',
      name: 'E-Wallet',
      type: 'e_wallet',
      provider: '',
      initialBalance: 0,
      icon: 'smartphone',
      color: '#A78BFA',
      note: 'Dompet digital (dapat diubah namanya, mis. GoPay / Dana)',
      isSystem: true,
      isArchived: false,
      sortOrder: 3,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];
}

export function buildLegacyExtraAccount(
  accountId: 'acc-sys-credit' | 'acc-sys-other',
  nowIso: string
): AccountRecord {
  if (accountId === 'acc-sys-credit') {
    return {
      id: 'acc-sys-credit',
      name: 'Kartu Kredit',
      type: 'credit_card',
      provider: '',
      initialBalance: 0,
      icon: 'credit-card',
      color: '#FB7185',
      note: 'Akun migrasi otomatis dari transaksi kartu kredit',
      isSystem: true,
      isArchived: false,
      sortOrder: 4,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  }

  return {
    id: 'acc-sys-other',
    name: 'Akun Lainnya',
    type: 'other',
    provider: '',
    initialBalance: 0,
    icon: 'wallet',
    color: '#94A3B8',
    note: 'Akun migrasi otomatis dari metode pembayaran lainnya',
    isSystem: true,
    isArchived: false,
    sortOrder: 5,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export function mapLegacyPaymentMethodToAccountId(pm: PaymentMethod): string {
  switch (pm) {
    case 'cash':
      return 'acc-sys-cash';
    case 'bank_transfer':
    case 'debit_card':
      return 'acc-sys-bank';
    case 'e_wallet':
      return 'acc-sys-ewallet';
    case 'credit_card':
      return 'acc-sys-credit';
    case 'other':
    default:
      return 'acc-sys-other';
  }
}

export function buildSystemCategories(nowIso: string): CategoryRecord[] {
  const incomeDefs: Array<{
    id: string;
    name: string;
    icon: string;
    color: string;
    sortOrder: number;
  }> = [
    { id: 'cat-sys-salary', name: 'Gaji', icon: 'wallet', color: '#10B981', sortOrder: 1 },
    { id: 'cat-sys-freelance', name: 'Freelance / Proyek', icon: 'briefcase', color: '#38BDF8', sortOrder: 2 },
    { id: 'cat-sys-bonus', name: 'Bonus & Hadiah', icon: 'gift', color: '#A78BFA', sortOrder: 3 },
    { id: 'cat-sys-investment', name: 'Hasil Investasi', icon: 'trending-up', color: '#2DD4BF', sortOrder: 4 },
    { id: 'cat-sys-other-income', name: 'Lainnya', icon: 'more-horizontal', color: '#94A3B8', sortOrder: 5 },
  ];

  const expenseDefs: Array<{
    id: string;
    name: string;
    icon: string;
    color: string;
    sortOrder: number;
  }> = [
    { id: 'cat-sys-food', name: 'Makanan & Minuman', icon: 'utensils', color: '#F59E0B', sortOrder: 1 },
    { id: 'cat-sys-transport', name: 'Transportasi', icon: 'car', color: '#38BDF8', sortOrder: 2 },
    { id: 'cat-sys-bills', name: 'Tagihan & Utilitas', icon: 'receipt', color: '#FB7185', sortOrder: 3 },
    { id: 'cat-sys-shopping', name: 'Belanja', icon: 'shopping-bag', color: '#A78BFA', sortOrder: 4 },
    { id: 'cat-sys-entertainment', name: 'Hiburan', icon: 'gamepad-2', color: '#E879F9', sortOrder: 5 },
    { id: 'cat-sys-health', name: 'Kesehatan', icon: 'heart-pulse', color: '#22C55E', sortOrder: 6 },
    { id: 'cat-sys-education', name: 'Pendidikan', icon: 'graduation-cap', color: '#60A5FA', sortOrder: 7 },
    { id: 'cat-sys-other-expense', name: 'Lainnya', icon: 'more-horizontal', color: '#94A3B8', sortOrder: 8 },
  ];

  return [
    ...incomeDefs.map((item) => ({
      ...item,
      type: 'income' as const,
      isSystem: true,
      isArchived: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    })),
    ...expenseDefs.map((item) => ({
      ...item,
      type: 'expense' as const,
      isSystem: true,
      isArchived: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    })),
  ];
}
