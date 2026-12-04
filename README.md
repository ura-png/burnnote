# BurnNote — Zero-Knowledge Self-Destructing Notes & Encrypted .env Sharing

Live app: **https://burnnote-vault.vercel.app/**

BurnNote is a zero-knowledge, client-side encrypted service for sharing one-time self-destructing notes, passwords, API keys, `.env` files, and encrypted attachments. Built with Next.js 14 (App Router), TypeScript, Tailwind CSS, Supabase, and Upstash Redis.

- **Create a self-destructing secret:** https://burnnote-vault.vercel.app/
- **Trust & Live Verification Center (interactive sandbox + offline proof):** https://burnnote-vault.vercel.app/trust
- **Password Generator (local WebCrypto):** https://burnnote-vault.vercel.app/tools/password-generator
- **Compare BurnNote vs Privnote vs OneTimeSecret:** https://burnnote-vault.vercel.app/compare
- **Security Guides (.env, Split-Key 2FA, Client Requests):** https://burnnote-vault.vercel.app/guides
- **Privacy Policy & Cookie Inventory:** https://burnnote-vault.vercel.app/privacy
- **About & Contact:** https://burnnote-vault.vercel.app/about

---

## Key Security & Privacy Features

1. **Client-Side Zero-Knowledge Encryption (`v4` AES-256-GCM + AAD):**
   - A 256-bit key is generated strictly in the user's browser via the native Web Crypto API and placed in the URL `#key=...` fragment (RFC 3986 — never sent to the server in HTTP requests).
   - Length-hiding CSPRNG bucket padding (`512B+`) masks plaintext length from network and database observers.
   - Binary `BNF4` client-side file encryption supports encrypted attachments up to **5 MB Free** (no signup required), **50 MB Pro**, and **250 MB Enterprise**.
2. **Generous Anonymous Free Tier (No Signup Required):**
   - Up to **10,000 characters** per note, encrypted files up to **5 MB**, PBKDF2-HMAC-SHA256 (`600,000` iterations + per-note salt) password lock, and flexible `5m – 24h` expiration timers.
3. **Shield Gate & Bot-Preview Protection:**
   - Edge WAF blocks link-preview bots on mutations, and `/n/[id]` requires an explicit click with an IP-bound single-use ticket so Telegram, Slack, or Discord previews never accidentally burn a secret.
4. **Atomic Permanent Destruction:**
   - PostgreSQL `consume_note` (`FOR UPDATE`) atomically delivers ciphertext and permanently deletes the row (`SQL DELETE`), while encrypted storage blobs are immediately purged.
5. **Privacy-First Architecture:**
   - Self-hosted fonts (`next/font/google`, zero requests to Google Fonts CDN), zero third-party ad networks or analytics trackers, and daily rotating salted hashes (`anon:<hash>`) for routine note lifecycle logs.

---

## Local Development

```bash
npm install
cp .env.example .env.local
npm run dev
```

See `.env.example` for Supabase, Upstash Redis, NOWPayments, and optional environment variables, and `docs/migration_*.sql` for database migrations.

---

## License

MIT — see [LICENSE](./LICENSE).
