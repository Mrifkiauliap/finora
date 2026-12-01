import { z } from 'zod';
import { IsoUtcDatetimeSchema, WarningThresholdSchema } from './commonSchema';

export const ThemePreferenceSchema = z.enum(['dark', 'light', 'system']);

export const UiDensitySchema = z.enum(['minimal', 'standard', 'detailed']);

export const UpdateSettingsSchema = z
  .object({
    theme: ThemePreferenceSchema.optional(),
    uiDensity: UiDensitySchema.optional(),
    firstDayOfWeek: z.union([z.literal(0), z.literal(1)]).optional(),
    defaultWarningThresholdPct: WarningThresholdSchema.optional(),
    showBalancesMasked: z.boolean().optional(),
    useCalculatorKeypad: z.boolean().optional(),
    pinAutoLockMinutes: z.number().int().min(0).max(120).optional(),
  })
  .strict();

export const AppSettingsRecordSchema = z
  .object({
    id: z.literal('default'),
    theme: ThemePreferenceSchema,
    uiDensity: UiDensitySchema.optional(),
    currency: z.literal('IDR'),
    locale: z.literal('id-ID'),
    firstDayOfWeek: z.union([z.literal(0), z.literal(1)]),
    defaultWarningThresholdPct: WarningThresholdSchema,
    showBalancesMasked: z.boolean(),
    useCalculatorKeypad: z.boolean().optional(),
    pinLockEnabled: z.boolean().optional(),
    pinHash: z
      .string()
      .regex(/^[a-f0-9]{64}$/, 'Format hash PIN tidak valid.')
      .nullable()
      .optional(),
    pinSalt: z
      .string()
      .regex(/^[a-f0-9]{32}$/, 'Format salt PIN tidak valid.')
      .nullable()
      .optional(),
    pinAutoLockMinutes: z.number().int().min(0).max(120).optional(),
    lastBackupAt: IsoUtcDatetimeSchema.nullable(),
    onboardingCompleted: z.boolean(),
    schemaMetaVersion: z.number().int().min(1),
    updatedAt: IsoUtcDatetimeSchema,
  })
  .strict();

export type UpdateSettingsInput = z.infer<typeof UpdateSettingsSchema>;
