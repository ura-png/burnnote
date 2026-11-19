import { z } from 'zod';

/**
 * Strict Input Validation Schemas for BurnNote
 * Enforces Zero-Knowledge boundaries, prevents SQL injection, XSS, and parameter tampering.
 *
 * Plan-aware limits are enforced at the action layer (actions.ts).
 * These schemas accept the maximum possible values; server actions cross-check against
 * the authenticated user's plan limits (PLAN_LIMITS[session.plan]).
 */

const PASSWORD_HASH_REGEX = /^(|([a-fA-F0-9]{64})|(pbkdf2_sha256\$\d{5,7}\$[A-Za-z0-9+/=]{16,44}\$[A-Za-z0-9+/=]{32,64}))$/;

const STORAGE_PATH_REGEX = /^notes\/[A-Za-z0-9_-]{8,64}\/[A-Za-z0-9_-]{8,64}\.bin$/;

// Note Creation Validation
export const createNoteSchema = z.object({
  ciphertext: z
    .string()
    .min(10, 'Ciphertext payload is too short.')
    .max(360_000_000, 'Payload exceeds maximum allowable size (250MB binary base64).'),
  maxViews: z
    .number()
    .int()
    .min(1, 'Minimum views must be 1.')
    .max(20, 'Maximum allowed views is 20 (Enterprise plan).')
    .default(1),
  expiresInHours: z
    .number()
    .min(0.05, 'Час життя нотатки повинен бути не менше 3 хвилин.')
    .max(72, 'Максимальний термін життя нотатки не може перевищувати 72 години (Enterprise).'),
  passwordHash: z
    .string()
    .max(200, 'Password hash cannot exceed 200 characters.')
    .regex(PASSWORD_HASH_REGEX, 'Password hash format is invalid.')
    .optional()
    .nullable(),
  filePath: z
    .string()
    .max(255, 'Filename/path is too long.')
    .refine(
      (val) =>
        STORAGE_PATH_REGEX.test(val) ||
        (!val.includes('..') && !val.includes('/') && !val.includes('\\')),
      {
        message: 'File path contains forbidden path traversal characters.',
      }
    )
    .optional()
    .nullable(),
  fileSizeBytes: z.number().int().min(0).max(262_200_000).optional().nullable(),
  preAllocatedNoteId: z
    .string()
    .min(8)
    .max(64)
    .regex(/^[a-zA-Z0-9_-]+$/)
    .optional()
    .nullable(),
  uploadProofToken: z.string().max(512).optional().nullable(),
  clientIp: z.string().max(45).optional(),
});

// Signed File Upload URL Request Validation
export const fileUploadUrlSchema = z.object({
  fileSizeBytes: z
    .number()
    .int()
    .min(1, 'File size must be at least 1 byte.')
    .max(262_200_000, 'File size exceeds maximum Enterprise limit (250 MB).'),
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
    .max(200, 'Password attempt hash exceeds maximum length.')
    .regex(PASSWORD_HASH_REGEX, 'Password hash attempt format is invalid.')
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
