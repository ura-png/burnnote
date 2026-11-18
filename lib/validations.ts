import { z } from 'zod';

/**
 * Strict Input Validation Schemas for BurnNote
 * Enforces Zero-Knowledge boundaries, prevents SQL injection, XSS, and parameter tampering.
 */

// Note Creation Validation
export const createNoteSchema = z.object({
  ciphertext: z
    .string()
    .min(10, 'Ciphertext payload is too short.')
    .max(80_000_000, 'Payload exceeds maximum allowable size (50MB binary base64).'),
  maxViews: z
    .number()
    .int()
    .min(1, 'Minimum views must be 1.')
    .max(1, 'BurnNote суворо дотримується принципу "Burn on read" — нотатка знищується після 1-го читання.')
    .default(1),
  expiresInHours: z
    .number()
    .min(0.05, 'Час життя нотатки повинен бути не менше 3 хвилин.')
    .max(24, 'Максимальний термін життя нотатки до відкриття не може перевищувати 24 години.'),
  passwordHash: z
    .string()
    .max(128, 'Password hash cannot exceed 128 characters.')
    .regex(/^[a-fA-F0-9]*$/, 'Password hash must be valid hexadecimal.')
    .optional()
    .nullable(),
  filePath: z
    .string()
    .max(255, 'Filename is too long.')
    .refine((val) => !val.includes('..') && !val.includes('/') && !val.includes('\\'), {
      message: 'Filename contains forbidden path traversal characters.',
    })
    .optional()
    .nullable(),
  clientIp: z.string().max(45).optional(),
});

// Note Retrieval & Preview Check Validation
export const getNoteMetadataSchema = z.object({
  noteId: z
    .string()
    .min(8, 'Invalid note ID.')
    .max(64, 'Invalid note ID.')
    .regex(/^[a-zA-Z0-9_-]+$/, 'Note ID contains invalid characters.'),
});

// Note Consumption Validation (Atomic Read & Destroy)
export const consumeNoteSchema = z.object({
  noteId: z
    .string()
    .min(8, 'Invalid note ID.')
    .max(64, 'Invalid note ID.')
    .regex(/^[a-zA-Z0-9_-]+$/, 'Note ID contains invalid characters.'),
  passwordHashAttempt: z
    .string()
    .max(128, 'Password attempt hash exceeds maximum length.')
    .regex(/^[a-fA-F0-9]*$/, 'Password hash attempt must be valid hexadecimal.')
    .optional()
    .nullable(),
});

// User Authentication Validation
export const authSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email('Invalid email address format.')
    .max(255, 'Email address is too long.'),
  password: z
    .string()
    .min(6, 'Password must contain at least 6 characters.')
    .max(100, 'Password is too long.'),
});

// Subscription / Payment Validation
export const paymentSchema = z.object({
  plan: z.enum(['FREE', 'PRO', 'ENTERPRISE']),
  billingCycle: z.enum(['MONTHLY', 'YEARLY']),
  isSandbox: z.boolean().optional(),
  cardLast4: z
    .string()
    .regex(/^\d{4}$/, 'Last 4 digits must contain exactly 4 numbers.')
    .optional(),
});

export type CreateNoteInput = z.infer<typeof createNoteSchema>;
export type ConsumeNoteInput = z.infer<typeof consumeNoteSchema>;
export type AuthInput = z.infer<typeof authSchema>;
export type PaymentInput = z.infer<typeof paymentSchema>;
