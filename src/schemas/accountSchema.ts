import { z } from 'zod';
import {
  AccountIconSchema,
  AccountTypeSchema,
  CalendarDateSchema,
  EntityIdSchema,
  HexColorSchema,
  IsoUtcDatetimeSchema,
  SafeNonNegativeIdrSchema,
  SafePositiveIdrSchema,
  SafeSignedIdrSchema,
} from './commonSchema';

export const CreateAccountSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Nama akun wajib diisi.')
      .max(50, 'Nama akun maksimal 50 karakter.'),
    type: AccountTypeSchema,
    provider: z.string().trim().max(50, 'Nama penyedia maksimal 50 karakter.').default(''),
    initialBalance: SafeSignedIdrSchema.default(0),
    icon: AccountIconSchema,
    color: HexColorSchema,
    note: z.string().trim().max(250, 'Catatan akun maksimal 250 karakter.').default(''),
  })
  .strict();

export const UpdateAccountSchema = CreateAccountSchema;

export const AccountRecordSchema = z
  .object({
    id: EntityIdSchema,
    name: z.string().trim().min(1).max(50),
    type: AccountTypeSchema,
    provider: z.string().trim().max(50),
    initialBalance: SafeSignedIdrSchema,
    icon: AccountIconSchema,
    color: HexColorSchema,
    note: z.string().trim().max(250),
    isSystem: z.boolean(),
    isArchived: z.boolean(),
    sortOrder: z.number().int().min(0).max(10_000),
    createdAt: IsoUtcDatetimeSchema,
    updatedAt: IsoUtcDatetimeSchema,
  })
  .strict();

export const CreateAccountTransferSchema = z
  .object({
    fromAccountId: EntityIdSchema,
    toAccountId: EntityIdSchema,
    amount: SafePositiveIdrSchema,
    adminFee: SafeNonNegativeIdrSchema.default(0),
    date: CalendarDateSchema,
    note: z.string().trim().max(500, 'Catatan maksimal 500 karakter.').default(''),
  })
  .strict()
  .refine((data) => data.fromAccountId !== data.toAccountId, {
    message: 'Akun asal dan akun tujuan tidak boleh sama.',
    path: ['toAccountId'],
  });

export const AccountTransferRecordSchema = z
  .object({
    id: z.string().uuid(),
    fromAccountId: EntityIdSchema,
    toAccountId: EntityIdSchema,
    amount: SafePositiveIdrSchema,
    adminFee: SafeNonNegativeIdrSchema,
    date: CalendarDateSchema,
    note: z.string().trim().max(500),
    createdAt: IsoUtcDatetimeSchema,
    updatedAt: IsoUtcDatetimeSchema,
  })
  .strict()
  .refine((data) => data.fromAccountId !== data.toAccountId, {
    message: 'Akun asal dan akun tujuan transfer harus berbeda.',
    path: ['toAccountId'],
  });

export type CreateAccountInput = z.infer<typeof CreateAccountSchema>;
export type UpdateAccountInput = z.infer<typeof UpdateAccountSchema>;
export type CreateAccountTransferInput = z.infer<typeof CreateAccountTransferSchema>;
