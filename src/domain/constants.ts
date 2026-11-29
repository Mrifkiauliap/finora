import type { AccountType, PaymentMethod, RecurringFrequency } from '@/db/types';

export const MAX_IDR_AMOUNT = 999_999_999_999;
export const MIN_IDR_AMOUNT = 1;
export const MAX_BACKUP_FILE_BYTES = 25 * 1024 * 1024; // 25 MB
export const MAX_RECURRING_CATCHUP = 366;
export const DEFAULT_WARNING_THRESHOLD_PCT = 80;
export const MIN_WARNING_THRESHOLD_PCT = 50;
export const MAX_WARNING_THRESHOLD_PCT = 95;

export const PROTECTED_FALLBACK_CATEGORY_IDS = new Set([
  'cat-sys-other-income',
  'cat-sys-other-expense',
]);

export const PAYMENT_METHODS: readonly PaymentMethod[] = [
  'cash',
  'bank_transfer',
  'e_wallet',
  'debit_card',
  'credit_card',
  'other',
] as const;

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Tunai',
  bank_transfer: 'Transfer Bank',
  e_wallet: 'E-Wallet / QRIS',
  debit_card: 'Kartu Debit',
  credit_card: 'Kartu Kredit',
  other: 'Lainnya',
};

export const ACCOUNT_TYPES: readonly AccountType[] = [
  'bank',
  'e_wallet',
  'cash',
  'credit_card',
  'investment',
  'other',
] as const;

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  bank: 'Bank',
  e_wallet: 'E-Wallet',
  cash: 'Tunai',
  credit_card: 'Kartu Kredit',
  investment: 'Investasi',
  other: 'Lainnya',
};

export const ACCOUNT_TYPE_DEFAULT_PAYMENT_METHOD: Record<AccountType, PaymentMethod> = {
  bank: 'bank_transfer',
  e_wallet: 'e_wallet',
  cash: 'cash',
  credit_card: 'credit_card',
  investment: 'bank_transfer',
  other: 'other',
};

export const ACCOUNT_TYPE_ALLOWED_PAYMENT_METHODS: Record<
  AccountType,
  readonly PaymentMethod[]
> = {
  bank: ['bank_transfer', 'debit_card', 'e_wallet'],
  e_wallet: ['e_wallet'],
  cash: ['cash'],
  credit_card: ['credit_card'],
  investment: ['bank_transfer'],
  other: ['other'],
};

export const ACCOUNT_ICONS = [
  'landmark',
  'wallet',
  'smartphone',
  'credit-card',
  'banknote',
  'trending-up',
  'piggy-bank',
  'building-2',
  'briefcase',
  'coins',
  'gem',
  'shield-check',
  'qr-code',
  'store',
  'home',
  'sparkles',
] as const;

export type AccountIconKey = (typeof ACCOUNT_ICONS)[number];

export interface AccountPreset {
  name: string;
  type: AccountType;
  provider: string;
  icon: AccountIconKey;
  color: string;
}

export const ACCOUNT_PRESETS: readonly AccountPreset[] = [
  { name: 'BSI', type: 'bank', provider: 'Bank Syariah Indonesia', icon: 'landmark', color: '#10B981' },
  { name: 'Bank Jago', type: 'bank', provider: 'Bank Jago', icon: 'landmark', color: '#F59E0B' },
  { name: 'BCA', type: 'bank', provider: 'Bank Central Asia', icon: 'landmark', color: '#38BDF8' },
  { name: 'BRI', type: 'bank', provider: 'Bank Rakyat Indonesia', icon: 'landmark', color: '#60A5FA' },
  { name: 'Mandiri', type: 'bank', provider: 'Bank Mandiri', icon: 'landmark', color: '#2DD4BF' },
  { name: 'BNI', type: 'bank', provider: 'Bank Negara Indonesia', icon: 'landmark', color: '#F97316' },
  { name: 'SeaBank', type: 'bank', provider: 'SeaBank Indonesia', icon: 'landmark', color: '#FB7185' },
  { name: 'Dana', type: 'e_wallet', provider: 'DANA', icon: 'smartphone', color: '#38BDF8' },
  { name: 'GoPay', type: 'e_wallet', provider: 'GoPay', icon: 'smartphone', color: '#22C55E' },
  { name: 'OVO', type: 'e_wallet', provider: 'OVO', icon: 'smartphone', color: '#A78BFA' },
  { name: 'ShopeePay', type: 'e_wallet', provider: 'ShopeePay', icon: 'smartphone', color: '#F97316' },
  { name: 'LinkAja', type: 'e_wallet', provider: 'LinkAja', icon: 'smartphone', color: '#FB7185' },
  { name: 'Tunai', type: 'cash', provider: 'Kas Tunai', icon: 'banknote', color: '#10B981' },
] as const;

export const RECURRING_FREQUENCY_LABELS: Record<RecurringFrequency, string> = {
  daily: 'Harian',
  weekly: 'Mingguan',
  monthly: 'Bulanan',
  yearly: 'Tahunan',
};

export const CATEGORY_ICONS = [
  'utensils',
  'car',
  'receipt',
  'shopping-bag',
  'gamepad-2',
  'heart-pulse',
  'graduation-cap',
  'wallet',
  'briefcase',
  'gift',
  'trending-up',
  'home',
  'plane',
  'coffee',
  'smartphone',
  'target',
  'piggy-bank',
  'tag',
  'more-horizontal',
  'shield-check',
  'laptop',
  'bike',
  'fuel',
  'zap',
  'wifi',
  'music',
  'film',
  'dumbbell',
  'pill',
  'baby',
  'paw-print',
  'shirt',
  'book-open',
  'sparkles',
  'coins',
  'gem',
  'hand-heart',
  'umbrella',
  'camera',
  'wrench',
  'shopping-cart',
  'bus',
  'map-pin',
  'key-round',
  'store',
  'landmark',
  'credit-card',
  'banknote',
  'building-2',
] as const;

export type CategoryIconKey = (typeof CATEGORY_ICONS)[number];

export const CATEGORY_COLORS = [
  '#10B981', // Emerald
  '#38BDF8', // Sky
  '#F59E0B', // Amber
  '#A78BFA', // Violet
  '#FB7185', // Rose
  '#2DD4BF', // Teal
  '#22C55E', // Green
  '#F97316', // Orange
  '#60A5FA', // Blue
  '#E879F9', // Fuchsia
] as const;
