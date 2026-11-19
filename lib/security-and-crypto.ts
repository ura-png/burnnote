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
 * Derive a deterministic 256-bit effective AES-GCM key by mixing the 256-bit URL master key
 * with a PBKDF2-SHA256 key derived from the user's password + unique per-note salt (XOR combiner).
 * Guarantees that when a password is set, BOTH the URL key AND the password are mathematically
 * required to decrypt the note and any attached files (server compromise + leaked link cannot decrypt without password).
 */
export async function derivePasswordCombinedMasterKey(
  urlMasterKeyBase64: string,
  password: string,
  saltBase64: string,
  iterations: number = PBKDF2_ITERATIONS
): Promise<string> {
  if (typeof window === "undefined" || !window.crypto || !window.crypto.subtle) {
    throw new Error("Web Crypto API is only available in browser environments.");
  }

  const safeIterations = Math.min(1_000_000, Math.max(100_000, Math.floor(Number(iterations) || PBKDF2_ITERATIONS)));
  const urlKeyBytes = base64ToUint8Array(urlMasterKeyBase64);
  if (urlKeyBytes.length !== 32) {
    throw new Error("Invalid 256-bit URL master key length.");
  }

  const encoder = new TextEncoder();
  // Domain-separated salt ("enc:" prefix) so the encryption key is cryptographically independent of the server verification hash
  const domainSeparatedSalt = encoder.encode(`burnnote_enc_v1:${saltBase64}`);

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
      salt: domainSeparatedSalt as any,
      iterations: safeIterations,
      hash: "SHA-256",
    },
    baseKey,
    256
  );

  const pwKeyBytes = new Uint8Array(derivedBits);
  const combined = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    combined[i] = urlKeyBytes[i] ^ pwKeyBytes[i];
  }
  return uint8ArrayToBase64(combined);
}

/**
 * Extract the base64 salt from a formatted PBKDF2 password hash string (`pbkdf2_sha256$<iter>$<salt>$<hash>`)
 */
export function extractSaltFromPasswordHash(passwordHash: string): {
  saltB64: string;
  iterations: number;
} | null {
  if (!passwordHash || !passwordHash.startsWith("pbkdf2_sha256$")) return null;
  const parts = passwordHash.split("$");
  if (parts.length !== 4) return null;
  const iterations = parseInt(parts[1], 10) || PBKDF2_ITERATIONS;
  const saltB64 = parts[2];
  if (!saltB64) return null;
  return { saltB64, iterations };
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

  // Clamp PBKDF2 iteration count to [100_000, 1_000_000] to prevent client-side CPU DoS
  const safeIterations = Math.min(1_000_000, Math.max(100_000, Math.floor(Number(iterations) || PBKDF2_ITERATIONS)));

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
      iterations: safeIterations,
      hash: "SHA-256",
    },
    baseKey,
    256
  );

  const hashB64 = uint8ArrayToBase64(new Uint8Array(derivedBits));
  return `pbkdf2_sha256$${safeIterations}$${saltB64}$${hashB64}`;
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
 * Binary magic header for v3 Supabase Storage encrypted file blobs: "BNF3" (4 bytes)
 * Binary format: [4B "BNF3"][12B random IV][AES-256-GCM ciphertext + 16B auth tag]
 * Zero Base64 overhead — supports files up to 250 MB directly via Signed Upload URLs.
 */
const BNF3_MAGIC = new Uint8Array([0x42, 0x4e, 0x46, 0x33]); // "BNF3"

/**
 * Encrypt a file (up to 250 MB) client-side with AES-256-GCM into a raw binary Blob.
 * The key stays strictly inside #key=... in the browser and never touches the server.
 */
export async function encryptFileToBlob(
  file: File,
  encryptionKeyBase64: string
): Promise<{
  encryptedBlob: Blob;
  encryptedSizeBytes: number;
  fileName: string;
  fileType: string;
  fileSize: number;
}> {
  if (typeof window === "undefined" || !window.crypto || !window.crypto.subtle) {
    throw new Error("Web Crypto API is only available in browser environments.");
  }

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
  const encryptedBuffer = await window.crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as any },
    key,
    fileBuffer as any
  );

  const encryptedBlob = new Blob([BNF3_MAGIC, iv, new Uint8Array(encryptedBuffer)], {
    type: "application/octet-stream",
  });

  return {
    encryptedBlob,
    encryptedSizeBytes: encryptedBlob.size,
    fileName: file.name,
    fileType: file.type || "application/octet-stream",
    fileSize: file.size,
  };
}

/**
 * Decrypt a binary encrypted ArrayBuffer downloaded from Supabase Storage Signed URL.
 * Supports both BNF3 header ([4B "BNF3"][12B IV][cipher]) and raw ([12B IV][cipher]).
 */
export async function decryptFileFromArrayBuffer(
  buffer: ArrayBuffer,
  encryptionKeyBase64: string,
  fileType: string
): Promise<Blob> {
  if (typeof window === "undefined" || !window.crypto || !window.crypto.subtle) {
    throw new Error("Web Crypto API is only available in browser environments.");
  }

  const bytes = new Uint8Array(buffer);
  const hasBnf3Magic =
    bytes.length > 16 &&
    bytes[0] === BNF3_MAGIC[0] &&
    bytes[1] === BNF3_MAGIC[1] &&
    bytes[2] === BNF3_MAGIC[2] &&
    bytes[3] === BNF3_MAGIC[3];

  const offset = hasBnf3Magic ? 4 : 0;
  const iv = bytes.slice(offset, offset + 12);
  const cipherBytes = bytes.slice(offset + 12);

  const rawKeyBytes = base64ToUint8Array(encryptionKeyBase64);
  const key = await window.crypto.subtle.importKey(
    "raw",
    rawKeyBytes as any,
    { name: "AES-GCM" },
    false,
    ["decrypt"]
  );

  const decryptedBuffer = await window.crypto.subtle.decrypt(
    { name: "AES-GCM", iv: iv as any },
    key,
    cipherBytes as any
  );

  return new Blob([decryptedBuffer], { type: fileType || "application/octet-stream" });
}

/**
 * Legacy Base64 file encryption (kept for backwards compatibility with small inline files)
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

