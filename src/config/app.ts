/**
 * Konfigurasi terpusat Finora (Single Source of Truth).
 * Nilai dapat diubah di sini atau melalui variabel lingkungan NEXT_PUBLIC_*.
 */
export const APP_CONFIG = {
  name: process.env.NEXT_PUBLIC_APP_NAME ?? 'Finora',
  tagline: process.env.NEXT_PUBLIC_APP_TAGLINE ?? 'Your Money, Your Control',
  version: process.env.NEXT_PUBLIC_APP_VERSION ?? '1.2.1',
  dbName: 'FinoraDB',
  dbSchemaVersion: 2,
  backupFormatVersion: 2,
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? 'https://finora.vercel.app',
  locale: 'id-ID' as const,
  currency: 'IDR' as const,
} as const;
