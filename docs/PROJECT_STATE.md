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

## Поточний стан системи

| Компонент | Статус | Версія/Деталі |
|-----------|--------|---------------|
| Next.js | ✅ | 14.2.35 (`next build` PASS) |
| Supabase | ✅ | Підключено (SQL міграція готова в `docs/migration_stage2.sql`) |
| Upstash Redis | ✅ | Rate limiting активний (потрібно розширити ліміти під тарифи в Етапі 3) |
| Vercel Deploy | 🔄 | Локальний коміт Stage 2 готовий до push |
| GitHub | ✅ | ura-png/burnnote (private) |
| Crypto Format | ✅ | AES-256-GCM `v3:<iv>:<cipher>` + PBKDF2-SHA256 `600,000` iter + per-note salt |
| Plan Limits | ✅ | FREE (2k / 0MB / 24h / 1v), PRO (100k / 50MB / 24h / 1-5v), ENT (500k / 250MB / 72h / 1-20v) |
| DB `consume_note` | 🔄 | Код + SQL готові — виконати `docs/migration_stage2.sql` у Supabase |
| Admin `/admin` & `/security` | ⚠️ | Очікує Етап 3 (видалення публічного `/admin` + Supabase Auth/MFA) |
| UI Astrix Redesign | ⏳ | Очікує Етап 4 |
