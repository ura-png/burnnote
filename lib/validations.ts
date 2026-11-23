import { z } from 'zod';

/**
 * Strict Input Validation Schemas for BurnNote
 * Enforces Zero-Knowledge boundaries, prevents SQL injection, XSS, DoS payload bombs, and parameter tampering.
 *
 * Plan-aware limits are cross-checked at the action layer (actions.ts) AND enforced at the DB layer (PostgreSQL CHECK constraints).
 */

// Strict OWASP 2024 PBKDF2-SHA256 600,000-iteration hash format for ALL newly created notes (blocks hash downgrade attacks)
const CREATE_PASSWORD_HASH_REGEX =
  /^(|pbkdf2_sha256\$600000\$[A-Za-z0-9+/=]{16,44}\$[A-Za-z0-9+/=]{32,64})$/;

// Backwards-compatible hash format for reading previously created notes
const CONSUME_PASSWORD_HASH_REGEX =
  /^(|([a-fA-F0-9]{64})|(pbkdf2_sha256\$([1-9]\d{5}|1000000)\$[A-Za-z0-9+/=]{16,44}\$[A-Za-z0-9+/=]{32,64}))$/;

const STORAGE_PATH_REGEX = /^notes\/[A-Za-z0-9_-]{8,64}\/[A-Za-z0-9_-]{8,64}\.bin$/;
const CIPHERTEXT_FORMAT_REGEX = /^(v[234]:)?[A-Za-z0-9+/=:_-]+$/;

const FORBIDDEN_PROTOTYPE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Recursively detects prototype-pollution keys (`__proto__`, `constructor`, `prototype`)
 * in parsed JSON objects BEFORE any schema or business logic processes them.
 */
export function hasForbiddenPrototypeKeys(value: unknown, depth: number = 0): boolean {
  if (depth > 8 || value === null || typeof value !== 'object') return false;
  if (Array.isArray(value)) {
    return value.some((item) => hasForbiddenPrototypeKeys(item, depth + 1));
  }
  for (const key of Object.keys(value as Record<string, unknown>)) {
    if (FORBIDDEN_PROTOTYPE_KEYS.has(key)) return true;
    if (hasForbiddenPrototypeKeys((value as Record<string, unknown>)[key], depth + 1)) {
      return true;
    }
  }
  return false;
}

// Maximum ciphertext ceiling: Enterprise 500k UTF-8 chars (~1.0 MB for 2-byte Cyrillic) + AES-GCM/Base64/JSON overhead <= 1.6 MB.
// Encrypted file binaries are uploaded directly to Supabase Storage (`burnnote-files`), NEVER stored inside ciphertext.
export const MAX_CIPHERTEXT_CHARS = 1_600_000;

// Note Creation Validation
export const createNoteSchema = z
  .object({
    ciphertext: z
      .string()
      .min(10, 'Ciphertext payload is too short.')
      .max(MAX_CIPHERTEXT_CHARS, 'Payload exceeds maximum allowable size (1.6 MB).')
      .regex(CIPHERTEXT_FORMAT_REGEX, 'Ciphertext must be a valid encoded encrypted payload.')
      .refine((val) => !val.includes('\u0000'), {
        message: 'Ciphertext contains forbidden null bytes.',
      }),
    maxViews: z
      .number()
      .finite('maxViews must be finite.')
      .int('maxViews must be an integer.')
      .min(1, 'Minimum views must be 1.')
      .max(20, 'Maximum allowed views is 20 (Enterprise plan).'),
    expiresInHours: z
      .number()
      .finite('expiresInHours must be finite.')
      .min(0.08, 'Час життя нотатки повинен бути не менше 5 хвилин.')
      .max(72, 'Максимальний термін життя нотатки не може перевищувати 72 години (Enterprise).'),
    passwordHash: z
      .string()
      .max(200, 'Password hash cannot exceed 200 characters.')
      .regex(CREATE_PASSWORD_HASH_REGEX, 'Password hash must use PBKDF2-SHA256 (600,000 iterations).')
      .optional()
      .nullable(),
    filePath: z
      .string()
      .max(255, 'Filename/path is too long.')
      .refine((val) => STORAGE_PATH_REGEX.test(val), {
        message: 'File path must match strict storage path format.',
      })
      .optional()
      .nullable(),
    fileSizeBytes: z
      .number()
      .finite()
      .int()
      .min(0)
      .max(262_200_000)
      .optional()
      .nullable(),
    preAllocatedNoteId: z
      .string()
      .min(8)
      .max(64)
      .regex(/^[a-zA-Z0-9_-]+$/)
      .optional()
      .nullable(),
    uploadProofToken: z.string().max(512).optional().nullable(),
    powChallenge: z.string().max(512).optional().nullable(),
    powSolution: z.string().max(64).optional().nullable(),
    // Hidden bot honeypot field (humans never populate this; bots filling it get instant 24h auto-ban)
    website: z.string().max(128).optional().nullable(),
  })
  .strict();

// Signed File Upload URL Request Validation
export const fileUploadUrlSchema = z
  .object({
    fileSizeBytes: z
      .number()
      .finite()
      .int()
      .min(1, 'File size must be at least 1 byte.')
      .max(262_200_000, 'File size exceeds maximum Enterprise limit (250 MB).'),
  })
  .strict();

// Note Retrieval & Preview Check Validation
export const getNoteMetadataSchema = z
  .object({
    noteId: z
      .string()
      .min(8, 'Invalid note ID.')
      .max(64, 'Invalid note ID.')
      .regex(/^[a-zA-Z0-9_-]+$/, 'Note ID contains invalid characters.'),
  })
  .strict();

// Note Consumption Validation (Atomic Read & Destroy)
export const consumeNoteSchema = z
  .object({
    noteId: z
      .string()
      .min(8, 'Invalid note ID.')
      .max(64, 'Invalid note ID.')
      .regex(/^[a-zA-Z0-9_-]+$/, 'Note ID contains invalid characters.'),
    passwordHashAttempt: z
      .string()
      .max(200, 'Password attempt hash exceeds maximum length.')
      .regex(CONSUME_PASSWORD_HASH_REGEX, 'Password hash attempt format is invalid.')
      .optional()
      .nullable(),
    consumeTicket: z.string().max(512).optional().nullable(),
  })
  .strict();

// User Authentication Validation
export const authSchema = z
  .object({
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
  })
  .strict();

// Crypto Billing Checkout Validation (NOWPayments)
export const billingCheckoutSchema = z
  .object({
    plan: z
      .string()
      .transform((val) => val.trim().toLowerCase())
      .pipe(z.enum(['pro', 'enterprise'])),
  })
  .strict();

export type CreateNoteInput = z.infer<typeof createNoteSchema>;
export type ConsumeNoteInput = z.infer<typeof consumeNoteSchema>;
export type AuthInput = z.infer<typeof authSchema>;
export type BillingCheckoutInput = z.infer<typeof billingCheckoutSchema>;
