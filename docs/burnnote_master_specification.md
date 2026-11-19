# BurnNote — Master Architectural Specification & AI Context Protocol

> Single Source of Truth для розробника та AI-агентів.
> Обов'язкова для прочитання перед будь-якими змінами в коді.

---

## 1. Протокол Синхронізації Агентів та Збереження Стан-Логу

Файл стану: `docs/PROJECT_STATE.md`

**Правило для Агента:** Перед початком роботи — читати `docs/burnnote_master_specification.md` та `docs/PROJECT_STATE.md`. Після завершення кожної задачі — записувати дії, зміни та статус.

---

## 2. Дизайн-система «Astryx Design System» (https://astryx.atmeta.com)

### 2.1. Візуальний стиль та колірна палітра

- **Підхід:** Офіційна дизайн-мова **Astryx by Meta** — тепла редакційна світла тема за замовчуванням + стримана матова темна тема з перемикачем Light/Dark. Без неонових світінь, кібер-сіток, градієнтного тексту та важкого glassmorphism.
- **Світла тема (`data-theme="light"`, за замовчуванням):**
  - Фон: `#F8F4ED` (теплий папір / linen), поверхні: `#FFFFFF`, приглушені панелі: `#F3EEE6` / `#EBE5DB`
  - Основний текст та акцент кнопок: `#15110C` (теплий графіт) + `#FFFFFF` текст на кнопці
- **Темна тема (`data-theme="dark"`):**
  - Фон: `#111112` (матовий обсидіан), поверхні: `#1B1B1E`, панелі: `#161618` / `#242529`
  - Основний текст та акцент кнопок: `#ECEEF0` + `#15110C` текст на кнопці
- **Семантичні кольори Astryx:** Brand Cobalt `#225BFF` / `#3D87FF`, Success `#0D8626` / `#26A756`, Error / Burn `#E3193B` / `#F5394F`, Warning `#C58600` / `#F2C00B`
- **Поверхні та геометрія:** Суцільні картки (`1px solid var(--color-border)`), радіуси `8px / 12px / 16px`, фірмові pill-кнопки (`rounded-full`)
- **Типографіка:** `Figtree` (+ `Inter` Cyrillic fallback) для заголовків і UI; `JetBrains Mono` виключно для коду, ключів `#key=...` та технічних метаданих

### 2.2. User Flow

**Головна (`/`):**
- Статус системи + вибір тарифу
- Моноширинне поле з лічильником символів та лімітом
- Drag-and-Drop для файлів (Pro/Enterprise)
- Контрольна панель: TTL, maxViews, парольний захист

**Сторінка секрету (`/created`):**
- Посилання розбите на публічну частину та `#key=...`
- Кнопка «Reveal Secret Key» з анімацією
- «Copy Encrypted Link» + «Auto-clear clipboard in 30s»
- Zero-Knowledge Lock попередження

**Екран читання (`/n/[id]`):**
- Astrix Shield Gate — захисна кнопка «Decrypt & Read Note»
- PBKDF2 автоперевірка пароля
- Таймер авто-видалення + «BURN & WIPE NOW»
- Auto-clear sessionStorage при закритті вкладки

**Сторінка знищення (`/burned`):**
- Анімація згоряння/попілу
- «Data Purged. Секрет повністю видалено.»

---

## 3. Матриця тарифів (Zero-Knowledge Межі)

| Параметр | Free | Pro | Enterprise |
|----------|------|-----|------------|
| Авторизація | Не потрібна | Сесія / акаунт | Акаунт Організації / SSO |
| Макс. текст | 2 000 символів | 100 000 символів | 500 000 символів |
| Файли | Заборонено | До 50 MB | До 250 MB |
| Парольний захист | Ні | PBKDF2-SHA256 (600k iters) | Обов'язковий / політика |
| TTL | Фіксовано 24h | 5m/15m/1h/6h/12h/24h | 5m–72h (кастом) |
| Перегляди | Фіксовано 1 | 1–5 | 1–20 |
| Rate Limit | 15 req/min (IP) | 60 req/min (User) | Пріоритетний |
| Аудит | Немає | Немає | Журнал подій |

---

## 4. Криптографічний стандарт

### AES-256-GCM
- 256-бітний ключ → `crypto.subtle.generateKey`
- IV: 12 байтів → `crypto.getRandomValues`
- Ключ: лише у `#key=...` фрагменті URL
- Формат: `v3:<iv_base64>:<ciphertext_base64>`

### PBKDF2-SHA256 (парольний захист)
- `PBKDF2_ITERATIONS = 600_000`
- Salt: 16-байтний унікальний per-note → Base64
- Формат у БД: `pbkdf2_sha256$600000$<salt_b64>$<hash_b64>`

---

## 5. Захищений Модуль Адміністрування

- `/admin` публічний маршрут — **видалити**
- `/security` публічний маршрут — **замінити** на захищений

### 5.1. Безпека входу
- Supabase Auth + перевірка `role === 'admin'`
- HttpOnly + Secure + SameSite=Strict cookies (2h TTL)
- MFA/Passkey: TOTP або WebAuthn
- IP Allowlist через middleware

### 5.2. Функціонал
- Дашборд: активні записи, обсяг файлів, статистика burn/expire
- Керування підписками (ручна синхронізація)
- Abuse Prevention: IP з 429, блокування
- Admin Audit Log → `admin_audit_logs`

---

## 6. Схема БД Supabase

### Таблиця `notes`
```sql
CREATE TABLE public.notes (
    id TEXT PRIMARY KEY,
    ciphertext TEXT NOT NULL,
    file_path TEXT DEFAULT NULL,
    file_size_bytes BIGINT DEFAULT NULL,
    password_hash TEXT DEFAULT NULL,
    max_views SMALLINT NOT NULL DEFAULT 1,
    views_count SMALLINT NOT NULL DEFAULT 0,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    organization_id TEXT DEFAULT NULL
);
```

### Таблиця `admin_audit_logs`
```sql
CREATE TABLE public.admin_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    admin_id TEXT NOT NULL,
    action TEXT NOT NULL,
    target_id TEXT DEFAULT NULL,
    ip_address TEXT DEFAULT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

### Атомарна RPC `consume_note`
```sql
CREATE OR REPLACE FUNCTION consume_note(target_id TEXT)
RETURNS TABLE (
    out_ciphertext TEXT,
    out_file_path TEXT,
    out_password_hash TEXT,
    out_views_count SMALLINT,
    out_max_views SMALLINT,
    out_status TEXT
) AS $$
DECLARE
    note_rec RECORD;
BEGIN
    SELECT * INTO note_rec FROM public.notes WHERE id = target_id FOR UPDATE;

    IF NOT FOUND THEN
        RETURN QUERY SELECT NULL::TEXT, NULL::TEXT, NULL::TEXT, 0::SMALLINT, 0::SMALLINT, 'NOT_FOUND'::TEXT;
        RETURN;
    END IF;

    IF note_rec.expires_at <= NOW() THEN
        DELETE FROM public.notes WHERE id = target_id;
        RETURN QUERY SELECT NULL::TEXT, NULL::TEXT, NULL::TEXT, 0::SMALLINT, 0::SMALLINT, 'EXPIRED'::TEXT;
        RETURN;
    END IF;

    IF note_rec.views_count + 1 >= note_rec.max_views THEN
        DELETE FROM public.notes WHERE id = target_id;
        RETURN QUERY SELECT note_rec.ciphertext, note_rec.file_path, note_rec.password_hash,
                            (note_rec.views_count + 1)::SMALLINT, note_rec.max_views, 'BURNED'::TEXT;
    ELSE
        UPDATE public.notes SET views_count = views_count + 1 WHERE id = target_id;
        RETURN QUERY SELECT note_rec.ciphertext, note_rec.file_path, note_rec.password_hash,
                            (note_rec.views_count + 1)::SMALLINT, note_rec.max_views, 'READ'::TEXT;
    END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
```

---

## 7. Інфраструктура та Rate Limiting

- **Create:** 15 req/min (Free/IP), 60 req/min (Pro/User)
- **Consume:** 20 req/min на IP, блокування серійних спроб по noteId
- **Terms Gate:** Серверна валідація через HttpOnly cookie

---

## 8. Roadmap Виконання

| Етап | Задача | Статус |
|------|--------|--------|
| 1 | Контекст: docs/PROJECT_STATE.md + білінг-аудит | ✅ |
| 2 | БД міграція + PBKDF2 (600k + per-note salt) | ✅ |
| 3 | Захист адмінки + Upstash rate limit | ✅ |
| 4 | Astrix UI/UX Redesign | ✅ |
