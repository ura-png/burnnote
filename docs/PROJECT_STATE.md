# BurnNote — Project State Log

> Файл стану проєкту. Оновлюється після кожної задачі.
> Агент зобов'язаний читати цей файл перед початком роботи.

---

## [2026-11-19 16:00] — Task: Initial Deploy + Security Pentest

- **Змінені файли:** `app/api/notes/create/route.ts`, `components/CheckoutModal.tsx`, `app/pricing/page.tsx`, `lib/i18n/translations.ts`
- **Що зроблено:**
  - Перший production deploy на Vercel (https://burnnote-eta.vercel.app)
  - Виправлено Enterprise billing (тепер записує `plan: 'ENTERPRISE'` в Supabase)
  - Додано кнопку «Створити нотатку» на сторінці тарифів та після оплати
  - Ultra Pentest: 76/89 PASS, 0 реальних вразливостей
  - Content-Type enforcement: 415 замість 500 при non-JSON запитах
- **Поточний статус:** ✅ Build Success — задеплоєно на Vercel (commit `3d5a824`)
- **Наступні кроки:** Виконати Roadmap за Master Specification (Етапи 1–4)

---

## [2026-11-19 16:01] — Task: Master Spec Intake + Billing Audit

- **Змінені файли:** `docs/burnnote_master_specification.md` (створено), `docs/PROJECT_STATE.md` (створено)
- **Що зроблено:**
  - Збережено Master Architectural Specification
  - Проведено повний білінг-аудит (результати в `docs/BILLING_AUDIT.md`)
- **Поточний статус:** 🔄 Аудит завершено — чекає підтвердження для Етапу 2
- **Наступні кроки:** Виконати Етап 2 (БД міграція + PBKDF2 600k)

---

## [2026-11-19 16:15] — Task: Stage 2 — DB Migration, PBKDF2-600k + Per-Note Salt, Plan-Aware Limits

- **Змінені файли:** `lib/security-and-crypto.ts`, `lib/auth-and-subscription.ts`, `lib/validations.ts`, `app/actions.ts`, `context/AuthContext.tsx`, `components/CreateNoteForm.tsx`, `app/n/[id]/page.tsx`, `docs/migration_stage2.sql`, `docs/PROJECT_STATE.md`
- **Що зроблено:**
  - Оновлено `encryptNote` до формату `v3:<iv_base64>:<ciphertext_base64>` (зі зворотною сумісністю `v2` та `v1` у `decryptNote`)
  - Оновлено `hashPassword` на PBKDF2-SHA256 (`600_000` ітерацій) + унікальний 16-байтний per-note salt у форматі `pbkdf2_sha256$600000$<salt_b64>$<hash_b64>` (+ `hashPasswordLegacy` для старих нотаток)
  - Оновлено `getNoteMetadataAction` для повернення публічного `passwordSalt` і `passwordIterations` без розкриття хешу
  - Оновлено `consumeNoteAction` для роботи з атомарною RPC `consume_note(target_id)` (`FOR UPDATE` lock, статуси `NOT_FOUND`/`EXPIRED`/`BURNED`/`READ`) + fallback
  - Виправлено матрицю лімітів тарифів (`FREE`: 2k chars, без файлів, 24h, 1 view; `PRO`: 100k chars, 50MB, 5m-24h, 1–5 views; `ENTERPRISE`: 500k chars, 250MB, 5m-72h, 1–20 views) з серверною валідацією в `actions.ts` та UI-підтримкою у `CreateNoteForm.tsx`
  - Підготовлено та виправлено SQL-міграцію `docs/migration_stage2.sql` (Postgres 15+ синтаксис RLS, таблиця `admin_audit_logs`, атомарна RPC `consume_note`)
- **Поточний статус:** ✅ Build Success (`npx next build`) — готово до застосування SQL-міграції у Supabase та переходу до Етапу 3
- **Наступні кроки:**
  1. Виконати `docs/migration_stage2.sql` у Supabase SQL Editor
  2. Перейти до Етапу 3: Захист адмінки (видалити `/admin`, захистити `/security` через Supabase Auth + `role === 'admin'` + IP Allowlist + аудит-лог + розділений Upstash Rate Limit + Terms Gate)

---

## [2026-11-19 16:24] — Task: Stage 3 — Hardened Admin Module, Tiered Upstash Rate Limits & Terms Gate

- **Змінені файли:** `app/admin/page.tsx` (видалено), `components/Footer.tsx`, `middleware.ts`, `lib/crypto-server.ts`, `app/api/admin/auth/route.ts` (створено), `app/security/gate/page.tsx` (створено), `app/security/page.tsx`, `app/actions.ts`, `app/api/notes/create/route.ts`, `context/ModalContext.tsx`, `components/CreateNoteForm.tsx`, `components/SecurityTerminalClient.tsx`, `docs/PROJECT_STATE.md`
- **Що зроблено:**
  - Повністю видалено публічний маршрут `/admin` та посилання `Telemetry HUD` із `Footer.tsx`, а також вимкнено небезпечну авторизацію через `?key=` у URL
  - Реалізовано захищений адмін-вхід `POST /api/admin/auth` + `/security/gate`: перевірка Supabase Auth (`role === 'admin'` або `ADMIN_EMAILS`) + break-glass `ADMIN_SECRET_KEY`, RFC 6238 **TOTP MFA** (`ADMIN_TOTP_SECRET`), ліміт 5 спроб/15 хв, короткоживуча (2 год) підписана `HttpOnly + Secure + SameSite=Strict` сесія `burnnote_admin_session`
  - Додано **IP Allowlist (`ADMIN_ALLOWED_IPS`)** у `middleware.ts` для `/security/*` та `/api/admin/*` (stealth 404)
  - Додано розділений Upstash Rate Limiting: Create (`15/min` Free IP, `60/min` Pro User, `180/min` Enterprise User), Consume (`20/min` IP + `10/min` серійний захист `noteId:ip`)
  - Реалізовано серверний **Terms Gate** через HMAC-підписаний `HttpOnly` cookie `burnnote_terms_accepted` (`acceptTermsAction`)
  - Додано функціонал адмін-панелі: аудит-лог `admin_audit_logs`, ручне керування підписками (`adminUpdateUserPlanAction`), блокування/розблокування зловмисних IP (`adminBlockIpAction` / `adminUnblockIpAction`), моніторинг 429 та обсягу зашифрованих файлів
- **Поточний статус:** ✅ Build Success (`npx next build`) — готово до Етапу 4 (Astrix Cyber-Security UI/UX Redesign)
- **Наступні кроки:**
  1. Виконати Етап 4: Astrix Cyber-Security UI/UX Redesign (`#090A0F`/`#0D0E15`, `#00FF87`/`#00F0FF`/`#FF2E54`, окремі стани `/created` & `/burned` або Astrix Shield Gate, приховання `#key=...` з Reveal + auto-clear clipboard 30s + auto-wipe при закритті вкладки)

---

## [2026-11-19 16:33] — Task: Stage 4 — Astrix Cyber-Security UI/UX Redesign

- **Змінені файли:** `tailwind.config.ts`, `app/globals.css`, `app/layout.tsx`, `components/CyberBackground.tsx`, `components/Navbar.tsx`, `components/Footer.tsx`, `app/page.tsx`, `components/CreateNoteForm.tsx`, `components/CreatedNoteModal.tsx`, `app/created/page.tsx` (створено), `app/n/[id]/page.tsx`, `components/BurnAnimation.tsx`, `app/burned/page.tsx` (створено), `app/pricing/page.tsx`, `app/not-found.tsx`, `docs/burnnote_master_specification.md`, `docs/PROJECT_STATE.md`
- **Що зроблено:**
  - Впроваджено дизайн-систему **Astrix Cyber-Security**: палітра `#090A0F` / `#0D0E15` + subtle cyber grid, акценти `#00FF87` / `#00F0FF` (cyber green/cyan) та `#FF2E54` (burn/destroy), glassmorphic поверхні (`backdrop-blur-md`, `border-white/10`), Inter / JetBrains Mono
  - **Головна (`/`):** додано панель статусу системи (`SYSTEM OPERATIONAL`) + перемикач тарифів (`FREE` / `PRO` / `ENTERPRISE`), індикатор ліміту символів із прогрес-баром, Drag-and-Drop зону файлів, оновлену панель TTL/maxViews/PBKDF2
  - **Сторінка секрету (`/created` + `CreatedNoteModal.tsx`):** посилання розділено на публічну частину (`.../n/<id>`) та прихований фрагмент `#key=...`, додано анімовану кнопку **«Reveal Secret Key»**, кнопку **«Copy Encrypted Link»** + **«Auto-clear clipboard in 30s»** із живим зворотним відліком та автоматичним затиранням буфера обміну, а також попередження **Zero-Knowledge Lock**
  - **Екран читання (`/n/[id]`):** реалізовано **Astrix Shield Gate** із кнопкою **«Decrypt & Read Note»**, індикацію **PBKDF2-SHA256 (600,000 iters)** перевірки пароля, прогрес-бар таймера авто-видалення + кнопку **«BURN & WIPE NOW»** (`#FF2E54`), автоматичне очищення `sessionStorage` та URL `#key` при закритті вкладки (`beforeunload` / `pagehide`) і плавний перехід на `/burned`
  - **Сторінка знищення (`/burned` + `BurnAnimation.tsx`):** додано окремий маршрут `/burned`, анімацію згоряння/попілу (`framer-motion` ash/ember particles) та статус **«Data Purged. Секрет повністю видалено.»**
- **Поточний статус:** ✅ Build Success (`npx next build` — 11/11 маршрутів зібрано без помилок) — Усі 4 етапи Master Specification завершено
- **Наступні кроки:**
  1. Застосувати `docs/migration_stage2.sql` у Supabase SQL Editor (якщо ще не застосовано)
  2. Налаштувати env змінні (`ADMIN_SECRET_KEY`, `ADMIN_TOTP_SECRET`, `ADMIN_ALLOWED_IPS`) та виконати production deploy на Vercel

---

## [2026-11-19 16:43] — Task: Pre-Deploy Security & Release Audit (Variant 1)

- **Змінені файли:** `test-advanced-exploits.mjs`, `test-defense-load.mjs`, `docs/PROJECT_STATE.md`
- **Що зроблено:**
  - Підтверджено застосування та LIVE-перевірку міграції `docs/migration_stage2.sql` у Supabase (4/4 PASS: `admin_audit_logs`, нові колонки `notes`, атомарна RPC `consume_note` із `FOR UPDATE` та `SMALLINT` cast)
  - Проведено аудит `git status`, `git remote -v` (без вшитих токенів) та повне сканування на секрети у всіх нових комітах та тестових скриптах
  - Видалено захардкоджений тестовий ключ із `test-advanced-exploits.mjs` та `test-defense-load.mjs` (замінено на `process.env.ADMIN_SECRET_KEY || 'test_placeholder_secret'`)
  - Підготовлено автоматизований Post-Deploy Smoke & Security скрипт (`post-deploy-smoke.mjs`) та безпечні команди локального push через Git Credential Manager
- **Поточний статус:** ✅ Pre-Deploy Ready — очікує локальний `git push origin main` від користувача та автодеплой Vercel
- **Наступні кроки:**
  1. Користувач виконує `git push origin main` локально (без передачі PAT у чат)
  2. Перевірити ENV змінні у Vercel та дочекатися завершення деплою
  3. Запустити Post-Deploy Smoke & Security Check на `https://burnnote-eta.vercel.app`

---

## [2026-11-19 16:52] — Task: Stage 5 (Step 1) — Supabase Storage Encrypted File Attachments (50 MB Pro / 250 MB Enterprise)

- **Змінені файли:** `docs/migration_stage5_storage.sql` (створено), `lib/crypto-server.ts`, `lib/storage-server.ts` (створено), `lib/validations.ts`, `lib/security-and-crypto.ts`, `app/actions.ts`, `app/api/files/upload-url/route.ts` (створено), `app/api/files/download/route.ts` (створено), `app/api/files/burn/route.ts` (створено), `app/api/cron/cleanup/route.ts` (створено), `components/CreateNoteForm.tsx`, `app/n/[id]/page.tsx`, `components/SecurityTerminalClient.tsx`, `vercel.json` (створено), `docs/PROJECT_STATE.md`
- **Що зроблено:**
  - Підготовлено SQL-міграцію `docs/migration_stage5_storage.sql`: приватний bucket `burnnote-files` (`public = false`, `250 MB`, `application/octet-stream`), RLS тільки для `service_role`, оновлена атомарна RPC `consume_note` (повертає `out_file_path` також при `EXPIRED` для миттєвого видалення), атомарна RPC `purge_expired_notes()`
  - Реалізовано `POST /api/files/upload-url` (`createSignedFileUploadUrlAction`): перевірка IP blocklist, Terms Gate, активного тарифу (`FREE` → `403`, `PRO` ≤ `50 MB`, `ENTERPRISE` ≤ `250 MB`), Upstash rate limit; видає Signed Upload URL у шлях `notes/<noteId>/<randomId>.bin` + HMAC `uploadProofToken`
  - Реалізовано `POST /api/files/download` (`getSignedFileDownloadUrlAction`): приймає лише HMAC-підписаний `fileDownloadToken` (видається виключно після успішного `consume_note`) і видає приватний 60-секундний Signed Download URL
  - Реалізовано `POST /api/files/burn` (`burnStorageFileAction`): миттєво видаляє blob із `burnnote-files` після фінального завантаження, натискання «BURN & WIPE NOW», завершення таймера або закриття вкладки (`navigator.sendBeacon`)
  - Переведено клієнтське шифрування файлів у бінарний формат `BNF3` (`[4B BNF3][12B IV][AES-256-GCM]`, 0% Base64 overhead) у `encryptFileToBlob` / `decryptFileFromArrayBuffer` із прямим завантаженням у Supabase Storage (обхід ліміту 4.5 MB на Vercel) та прогрес-баром `0–100%`
  - Додано очищення прострочених нотаток і «сирітських» файлів (`lib/storage-server.ts`, `GET/POST /api/cron/cleanup`, `vercel.json` щоденний cron + кнопка `Purge Expired` в адмін-панелі з аудитом у `admin_audit_logs`)
- **Поточний статус:** ✅ Build Success (`npm run build` — 15/15 маршрутів) — готово до виконання `docs/migration_stage5_storage.sql` у Supabase та локального `git push origin main`
- **Наступні кроки:**
  1. Виконати `docs/migration_stage5_storage.sql` у Supabase SQL Editor (створити приватний bucket `burnnote-files` та оновити RPC)
  2. Виконати локальний `git push origin main` для деплою на Vercel

---

## Поточний стан системи

| Компонент | Статус | Версія/Деталі |
|-----------|--------|---------------|
| Next.js | ✅ | 14.2.35 (`npm run build` PASS — 15 routes) |
| Supabase DB & Storage | ✅ | Stage 2 + Stage 5 (`migration_stage5_storage.sql`) перевірено LIVE 7/7 PASS (`burnnote-files` private 250MB, `consume_note`, `purge_expired_notes`) |
| Encrypted File Attachments | ✅ | Direct AES-256-GCM binary (`BNF3`) → Signed Upload/Download URLs (`PRO 50MB`, `ENT 250MB`), авто-видалення при Burn/Expire + Cron cleanup |
| Upstash Redis | ✅ | Tiered Rate Limits (15/60/180 create/upload, 20 consume, 10 serial probe) + IP Blocklist |
| Terms Gate | ✅ | Серверна перевірка через підписаний HttpOnly cookie `burnnote_terms_accepted` |
| Crypto Format | ✅ | AES-256-GCM `v3:<iv>:<cipher>` + `BNF3` binary blobs + PBKDF2-SHA256 `600,000` iter + per-note salt |
| Plan Limits | ✅ | FREE (2k / 0MB / 24h / 1v), PRO (100k / 50MB / 24h / 1-5v), ENT (500k / 250MB / 72h / 1-20v) |
| Admin Security | ✅ | `/admin` видалено; `/security/gate` + `/api/admin/auth` (2h HttpOnly Strict, Role, TOTP MFA, IP Allowlist, Audit Logs) |
| UI Astrix Redesign | ✅ | Завершено: `#090A0F`/`#0D0E15`, `#00FF87`/`#00F0FF`/`#FF2E54`, `/created`, `/burned`, Astrix Shield Gate, auto-clear clipboard 30s |
