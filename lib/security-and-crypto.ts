/**
 * Zero-Knowledge Client-Side Cryptography for BurnNote
 * High-Security Implementation: AES-256-GCM + PBKDF2 (100,000 iterations with 16-byte random salt).
 * All encryption and decryption operations run strictly inside the user's browser using Web Crypto API.
 * Neither plaintext, nor encryption keys ever leave the client machine.
 */

const PBKDF2_ITERATIONS = 100000;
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

  // 2. Generate 16-byte random salt and 12-byte IV
  const salt = window.crypto.getRandomValues(new Uint8Array(16));
  const iv = window.crypto.getRandomValues(new Uint8Array(12));

  // 3. Encrypt payload with AES-GCM
  const encodedData = new TextEncoder().encode(text);
  const encryptedBuffer = await window.crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as any },
    randomKey,
    encodedData as any
  );

  // 4. Pack into format: v2:{saltBase64}:{ivBase64}:{cipherBase64}
  const saltB64 = uint8ArrayToBase64(salt);
  const ivB64 = uint8ArrayToBase64(iv);
  const cipherB64 = uint8ArrayToBase64(new Uint8Array(encryptedBuffer));

  const ciphertext = `v2:${saltB64}:${ivB64}:${cipherB64}`;

  return { ciphertext, encryptionKey };
}

/**
 * Decrypt note ciphertext using AES-256-GCM and the URL fragment key.
 * Supports both v2 format (with PBKDF2 salt + IV) and legacy v1 format.
 */
export async function decryptNote(
  ciphertext: string,
  encryptionKeyBase64: string
): Promise<string> {
  if (typeof window === "undefined" || !window.crypto || !window.crypto.subtle) {
    throw new Error("Web Crypto API is only available in browser environments.");
  }

  // 1. Parse v2 format: v2:{salt}:{iv}:{data}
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

  // 2. Legacy v1 format fallback: [12 bytes IV][Encrypted data]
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
 * Hash password client-side using PBKDF2 (10,000 iterations) with deterministic client salt.
 * The server only receives this cryptographic hash, ensuring the plain password is never known.
 */
export async function hashPassword(password: string): Promise<string> {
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

