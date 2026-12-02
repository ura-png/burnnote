# BurnNote — Zero-Knowledge Self-Destructing Notes & Encrypted .env Sharing

Live app: **https://burnnote-vault.vercel.app/**

BurnNote is a zero-knowledge, client-side encrypted service for sharing one-time self-destructing notes, passwords, API keys, `.env` files, and encrypted attachments up to 250 MB. Built with Next.js 14 (App Router), TypeScript, Tailwind CSS, Supabase, and Upstash Redis.

- **Create a self-destructing secret:** https://burnnote-vault.vercel.app/
- **Trust & Live Verification Center (interactive sandbox + offline proof):** https://burnnote-vault.vercel.app/trust
- **Compare BurnNote vs Privnote vs OneTimeSecret:** https://burnnote-vault.vercel.app/compare
- **Security Guides (.env, Split-Key 2FA, Client Requests):** https://burnnote-vault.vercel.app/guides
- **Privacy Policy & Cookie Inventory:** https://burnnote-vault.vercel.app/privacy

---

## Key Security & Cryptographic Features

1. **Client-Side Zero-Knowledge Encryption (`v4` AES-256-GCM + AAD):**
   - A 256-bit key is generated strictly in the user's browser via the native Web Crypto API and placed in the URL `#key=...` fragment (RFC 3986 — never sent to the server in HTTP requests).
   - Length-hiding CSPRNG bucket padding (`512B+`) masks plaintext length from network and database observers.
   - Binary `BNF4` client-side file encryption supports encrypted attachments up to 50 MB (Pro) and 250 MB (Enterprise).
2. **Shield Gate & Bot-Preview Protection:**
   - Edge WAF blocks link-preview bots on mutations, and `/n/[id]` requires an explicit click with an IP-bound single-use ticket so Telegram, Slack, or Discord previews never accidentally burn a secret.
3. **Atomic Permanent Destruction:**
   - PostgreSQL `consume_note` (`FOR UPDATE`) atomically delivers ciphertext and permanently deletes the row (`SQL DELETE`), while encrypted storage blobs are immediately purged.
4. **Defense-in-Depth Controls:**
   - PBKDF2-HMAC-SHA256 (`600,000` iterations + unique per-note salt) dual-key password protection.
   - Two-Channel Split-Key 2FA delivery, sender-enforced Read-Only / Hold-to-Peek / Decoy (`Ctrl+Shift+D`) viewer policies, and Upstash Redis sliding-window rate limiting.

---

## Local Development

```bash
npm install
cp .env.example .env.local
npm run dev
```

See `.env.example` for Supabase, Upstash Redis, NOWPayments, and optional Search Console verification environment variables.
