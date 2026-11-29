import { z } from 'zod';
import {
  CalendarDateSchema,
  EntityIdSchema,
  IsoUtcDatetimeSchema,
  SafeNonNegativeIdrSchema,
  SafePositiveIdrSchema,
} from './commonSchema';

export const DebtDirectionSchema = z.enum(['payable', 'receivable']);
export const DebtStatusSchema = z.enum(['open', 'settled']);

const NoteSchema = z.string().trim().max(200, 'Catatan maksimal 200 karakter.');

export const CreateDebtSchema = z
  .object({
    personName: z
      .string()
      .trim()
      .min(1, 'Nama pihak wajib diisi.')
      .max(60, 'Nama pihak maksimal 60 karakter.'),
    direction: DebtDirectionSchema,
    totalAmount: SafePositiveIdrSchema,
    dueDate: CalendarDateSchema.nullable().optional().default(null),
    note: NoteSchema.optional().default(''),
  })
  .strict();

export const UpdateDebtSchema = CreateDebtSchema;

export const RecordDebtPaymentSchema = z
  .object({
    debtId: EntityIdSchema,
    amount: SafePositiveIdrSchema,
    date: CalendarDateSchema,
    syncToAccount: z.boolean().optional().default(false),
    accountId: EntityIdSchema.nullable().optional().default(null),
    note: NoteSchema.optional().default(''),
  })
  .strict();

export const DebtRecordSchema = z
  .object({
    id: EntityIdSchema,
    personName: z.string().trim().min(1).max(60),
    direction: DebtDirectionSchema,
    totalAmount: SafePositiveIdrSchema,
    paidAmount: SafeNonNegativeIdrSchema,
    dueDate: CalendarDateSchema.nullable(),
    status: DebtStatusSchema,
    note: NoteSchema,
    createdAt: IsoUtcDatetimeSchema,
    updatedAt: IsoUtcDatetimeSchema,
  })
  .strict();

export const DebtPaymentRecordSchema = z
  .object({
    id: EntityIdSchema,
    debtId: EntityIdSchema,
    amount: SafePositiveIdrSchema,
    date: CalendarDateSchema,
    accountId: EntityIdSchema.nullable(),
    transactionId: EntityIdSchema.nullable(),
    note: NoteSchema,
    createdAt: IsoUtcDatetimeSchema,
  })
  .strict();

export type CreateDebtInput = z.infer<typeof CreateDebtSchema>;
export type UpdateDebtInput = z.infer<typeof UpdateDebtSchema>;
export type RecordDebtPaymentInput = z.infer<typeof RecordDebtPaymentSchema>;
