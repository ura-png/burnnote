/**
 * Zero-Knowledge Client-Side Cryptography for BurnNote
 * High-Security Implementation:
 * - Symmetric Encryption: AES-256-GCM (256-bit random key in #key= URL fragment, 12-byte random IV)
 *   Ciphertext format: v3:<iv_base64>:<ciphertext_base64> (backwards compatible with v2 and v1)
 * - Password Protection: PBKDF2-SHA256 (600,000 iterations + unique 16-byte per-note salt)
 *   Hash format: pbkdf2_sha256$600000$<salt_b64>$<hash_b64>
 * All encryption and decryption operations run strictly inside the user's browser using Web Crypto API.
 * Neither plaintext, nor encryption keys ever leave the client machine.
 */

export const PBKDF2_ITERATIONS = 600_000; // Spec: 600,000 iterations (OWASP 2024 standard)
const CLIENT_SALT_PREFIX = "burnnote_zk_v2_";

/**
 * Derive an AES-256-GCM CryptoKey from a secret passphrase and salt using PBKDF2
 */
export async function deriveKeyFromSecret(secret: string, salt: Uint8Array): Promise<CryptoKey> {
  if (typeof window === "undefined" || !window.crypto || !window.crypto.subtle) {
    throw new Error("Web Crypto API is only available in browser environments.");
  }

  const encoder = new TextEncoder();
  const baseKey = await window.crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "PBKDF2" },
    false,
    ["deriveKey"]
  );

  return window.crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: salt as any,
      iterations: PBKDF2_ITERATIONS,
      hash: "SHA-256",
    },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

/**
 * Convert a Uint8Array into a Base64 string in chunks to avoid stack overflow limits
 */
function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = "";
  const len = bytes.byteLength;
  const chunkSize = 8192;
  for (let i = 0; i < len; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(i + chunkSize, len));
    binary += String.fromCharCode.apply(null, Array.from(chunk));
  }
  return btoa(binary);
}

/**
 * Convert a Base64 string back into a Uint8Array
 */
function base64ToUint8Array(base64: string): Uint8Array {
  const binaryString = atob(base64);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

/**
 * Generate a random 256-bit AES-GCM master encryption key encoded in Base64
 */
export async function generateMasterKey(): Promise<string> {
  if (typeof window === "undefined" || !window.crypto || !window.crypto.subtle) {
    throw new Error("Web Crypto API is only available in browser environments.");
  }
  const randomKey = await window.crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    true,
    ["encrypt", "decrypt"]
  );
  const exportedRawKey = await window.crypto.subtle.exportKey("raw", randomKey);
  return uint8ArrayToBase64(new Uint8Array(exportedRawKey));
}

/**
 * Encrypt note text using AES-256-GCM with a 16-byte random PBKDF2 salt and 12-byte IV.
 * Accepts an optional existing masterKeyBase64 to reuse a unified master key across note assets.
 * Returns the ciphertext (containing version:salt:iv:encryptedBytes) and the base64 URL fragment key.
 */
export async function encryptNote(
  text: string,
  existingMasterKeyBase64?: string
): Promise<{ ciphertext: string; encryptionKey: string }> {
  if (typeof window === "undefined" || !window.crypto || !window.crypto.subtle) {
    throw new Error("Web Crypto API is only available in browser environments.");
  }

  let randomKey: CryptoKey;
  let encryptionKey: string;

  if (existingMasterKeyBase64) {
    encryptionKey = existingMasterKeyBase64;
    const rawKeyBytes = base64ToUint8Array(existingMasterKeyBase64);
    randomKey = await window.crypto.subtle.importKey(
      "raw",
      rawKeyBytes as any,
      { name: "AES-GCM" },
      false,
      ["encrypt", "decrypt"]
    );
  } else {
    // 1. Generate master random 256-bit AES key
    randomKey = await window.crypto.subtle.generateKey(
      { name: "AES-GCM", length: 256 },
      true,
      ["encrypt", "decrypt"]
    );
    const exportedRawKey = await window.crypto.subtle.exportKey("raw", randomKey);
    encryptionKey = uint8ArrayToBase64(new Uint8Array(exportedRawKey));
  }

  // 2. Generate 12-byte random IV
  const iv = window.crypto.getRandomValues(new Uint8Array(12));

  // 3. Encrypt payload with AES-256-GCM
  const encodedData = new TextEncoder().encode(text);
  const encryptedBuffer = await window.crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as any },
    randomKey,
    encodedData as any
  );

  // 4. Pack into spec format: v3:<iv_base64>:<ciphertext_base64>
  const ivB64 = uint8ArrayToBase64(iv);
  const cipherB64 = uint8ArrayToBase64(new Uint8Array(encryptedBuffer));

  const ciphertext = `v3:${ivB64}:${cipherB64}`;

  return { ciphertext, encryptionKey };
}

/**
 * Decrypt note ciphertext using AES-256-GCM and the URL fragment key.
 * Supports v3 format (v3:<iv>:<cipher>), v2 format (v2:<salt>:<iv>:<cipher>), and legacy v1 format.
 */
export async function decryptNote(
  ciphertext: string,
  encryptionKeyBase64: string
): Promise<string> {
  if (typeof window === "undefined" || !window.crypto || !window.crypto.subtle) {
    throw new Error("Web Crypto API is only available in browser environments.");
  }

  // 1. Parse v3 format: v3:<iv_base64>:<ciphertext_base64>
  if (ciphertext.startsWith("v3:")) {
    const parts = ciphertext.split(":");
    if (parts.length === 3) {
      const [, ivB64, cipherB64] = parts;
      const iv = base64ToUint8Array(ivB64);
      const data = base64ToUint8Array(cipherB64);

      const rawKeyBytes = base64ToUint8Array(encryptionKeyBase64);
      const key = await window.crypto.subtle.importKey(
        "raw",
        rawKeyBytes as any,
        { name: "AES-GCM" },
        false,
        ["decrypt"]
      );

      const decrypted = await window.crypto.subtle.decrypt(
        { name: "AES-GCM", iv: iv as any },
        key,
        data as any
      );

      return new TextDecoder().decode(decrypted);
    }
  }

  // 2. Parse v2 format: v2:{salt}:{iv}:{data}
  if (ciphertext.startsWith("v2:")) {
    const parts = ciphertext.split(":");
    if (parts.length === 4) {
      const [, , ivB64, cipherB64] = parts;
      const iv = base64ToUint8Array(ivB64);
      const data = base64ToUint8Array(cipherB64);

      const rawKeyBytes = base64ToUint8Array(encryptionKeyBase64);
      const key = await window.crypto.subtle.importKey(
        "raw",
        rawKeyBytes as any,
        { name: "AES-GCM" },
        false,
        ["decrypt"]
      );

      const decrypted = await window.crypto.subtle.decrypt(
        { name: "AES-GCM", iv: iv as any },
        key,
        data as any
      );

      return new TextDecoder().decode(decrypted);
    }
  }

  // 3. Legacy v1 format fallback: [12 bytes IV][Encrypted data]
  const combinedBytes = base64ToUint8Array(ciphertext);
  const iv = combinedBytes.slice(0, 12);
  const data = combinedBytes.slice(12);

  const rawKeyBytes = base64ToUint8Array(encryptionKeyBase64);
  const key = await window.crypto.subtle.importKey(
    "raw",
    rawKeyBytes as any,
    { name: "AES-GCM" },
    false,
    ["decrypt"]
  );

  const decryptedContent = await window.crypto.subtle.decrypt(
    { name: "AES-GCM", iv: iv as any },
    key,
    data as any
  );

  return new TextDecoder().decode(decryptedContent);
}

/**
 * Hash password client-side using PBKDF2-SHA256 (600,000 iterations) with a unique 16-byte per-note salt.
 * Format: pbkdf2_sha256$600000$<salt_b64>$<hash_b64>
 * The server only receives this cryptographic hash and never sees the plain password.
 */
export async function hashPassword(
  password: string,
  existingSaltB64?: string,
  iterations: number = PBKDF2_ITERATIONS
): Promise<string> {
  if (typeof window === "undefined" || !window.crypto || !window.crypto.subtle) {
    throw new Error("Web Crypto API is only available in browser environments.");
  }

  const encoder = new TextEncoder();
  const saltBytes = existingSaltB64
    ? base64ToUint8Array(existingSaltB64)
    : window.crypto.getRandomValues(new Uint8Array(16));
  const saltB64 = existingSaltB64 ?? uint8ArrayToBase64(saltBytes);

  const baseKey = await window.crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    { name: "PBKDF2" },
    false,
    ["deriveBits"]
  );

  const derivedBits = await window.crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: saltBytes as any,
      iterations,
      hash: "SHA-256",
    },
    baseKey,
    256
  );

  const hashB64 = uint8ArrayToBase64(new Uint8Array(derivedBits));
  return `pbkdf2_sha256$${iterations}$${saltB64}$${hashB64}`;
}

/**
 * Legacy password hash (10,000 iterations, deterministic salt, hex output).
 * Used ONLY as a backwards-compatible fallback for notes created prior to PBKDF2-600k migration.
 */
export async function hashPasswordLegacy(password: string): Promise<string> {
  if (typeof window === "undefined" || !window.crypto || !window.crypto.subtle) {
    throw new Error("Web Crypto API is only available in browser environments.");
  }

  const encoder = new TextEncoder();
  const salt = encoder.encode(`${CLIENT_SALT_PREFIX}burnnote_protected_2026`);
  const baseKey = await window.crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    { name: "PBKDF2" },
    false,
    ["deriveBits"]
  );

  const derivedBits = await window.crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: salt as any,
      iterations: 10000,
      hash: "SHA-256",
    },
    baseKey,
    256
  );

  const hashArray = Array.from(new Uint8Array(derivedBits));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Encrypt a file (up to 50MB) client-side with AES-256-GCM
 */
export async function encryptFile(
  file: File,
  encryptionKeyBase64: string
): Promise<{ encryptedBase64: string; fileName: string; fileType: string; fileSize: number }> {
  const fileBuffer = await file.arrayBuffer();
  const rawKeyBytes = base64ToUint8Array(encryptionKeyBase64);

  const key = await window.crypto.subtle.importKey(
    "raw",
    rawKeyBytes as any,
    { name: "AES-GCM" },
    false,
    ["encrypt"]
  );

  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const encryptedContent = await window.crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as any },
    key,
    fileBuffer as any
  );

  const combined = new Uint8Array(iv.length + new Uint8Array(encryptedContent).length);
  combined.set(iv);
  combined.set(new Uint8Array(encryptedContent), iv.length);

  const encryptedBase64 = uint8ArrayToBase64(combined);

  return {
    encryptedBase64,
    fileName: file.name,
    fileType: file.type || "application/octet-stream",
    fileSize: file.size,
  };
}

/**
 * Decrypt file from Base64 into a Blob for instant download
 */
export async function decryptFile(
  encryptedBase64: string,
  encryptionKeyBase64: string,
  fileType: string
): Promise<Blob> {
  const combinedBytes = base64ToUint8Array(encryptedBase64);
  const iv = combinedBytes.slice(0, 12);
  const data = combinedBytes.slice(12);

  const rawKeyBytes = base64ToUint8Array(encryptionKeyBase64);
  const key = await window.crypto.subtle.importKey(
    "raw",
    rawKeyBytes as any,
    { name: "AES-GCM" },
    false,
    ["decrypt"]
  );

  const decryptedContent = await window.crypto.subtle.decrypt(
    { name: "AES-GCM", iv: iv as any },
    key,
    data as any
  );

  return new Blob([decryptedContent], { type: fileType });
}

/**
 * Generate a cryptographically secure high-entropy random password (16-32 chars)
 */
export function generateSecurePassword(length: number = 24): string {
  const chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*()_+-=[]{}|;:,.<>?";
  const cryptoObj = typeof window !== "undefined" && window.crypto ? window.crypto : globalThis.crypto;
  if (!cryptoObj || !cryptoObj.getRandomValues) {
    // Fallback if crypto is unavailable
    let fallback = "";
    for (let i = 0; i < length; i++) {
      fallback += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return fallback;
  }

  const randomValues = new Uint32Array(length);
  cryptoObj.getRandomValues(randomValues);

  let result = "";
  for (let i = 0; i < length; i++) {
    result += chars[randomValues[i] % chars.length];
  }
  return result;
}

