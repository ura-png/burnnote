# 🔥 BurnNote — Enterprise Zero-Knowledge Ephemeral Notes & Files

BurnNote — високопродуктивний, enterprise-grade SaaS для створення одноразових самознищуваних нотаток та зашифрованих файлів (до 50 МБ), розроблений на базі Next.js 14 (App Router) та оптимізований для деплою на Vercel.

---

## ⚡ Головні можливості та архітектура

1. **Клієнтське Zero-Knowledge шифрування (AES-256-GCM):**
   - Секретний 256-бітний ключ генерується виключно у браузері користувача за допомогою Web Crypto API.
   - Ключ передається адресату виключно через URL Fragment (`#key=...`). Браузери ніколи не відправляють фрагмент хешу на сервер у HTTP-запитах. Сервер бачить лише зашифрований бінарний шифртекст.
2. **Захист від ботів та месенджерів (Preview & Bot Shield):**
   - На сторінці `/n/[id]` встановлено проміжний захисний екран.
   - Боти Telegram, Slack, Discord або веб-сканери посилань не можуть випадково «спожити» і спалити нотатку завчасно.
3. **Атомарне знищення (Zero-Footprint DB Deletion):**
   - Процедура PostgreSQL `consume_note` у транзакції з блокуванням рядка (`FOR UPDATE`) витягує шифртекст та миттєво видаляє запис з бази даних при перегляді.
4. **Upstash Redis DDoS & Rate Limiting:**
   - Алгоритм Sliding Window Rate Limiter блокує зловмисників від створення спам-запитів.
5. **Захищена панель телеметрії (`/security`) [Admin Only]:**
   - Прихована сторінка моніторингу в реальному часі через WebSocket (Supabase Realtime).
   - Повністю захищена через `ADMIN_SECRET_KEY`: звичайні користувачі або боти отримують **404 Not Found**.
   - Доступ відкривається через URL-параметр `?key=...` із збереженням захищеної HTTP-Only сесійної куки.
6. **QR-код та файлові вкладення (до 50 МБ):**
   - Автоматична генерація QR-коду з можливістю завантаження PNG.
   - Клієнтське AES-GCM шифрування файлів перед відправкою.

---

## 🛠 Технологічний стек

- **Фреймворк:** Next.js 14+ (App Router, Server Actions, Middleware, TypeScript)
- **Стилізація:** Tailwind CSS, Framer Motion, Lucide React (Cyberpunk / Linear Dark Minimalist UI)
- **База даних & Realtime:** Supabase (PostgreSQL, Row Level Security, Realtime Pub/Sub)
- **Rate Limiting:** Upstash Redis (`@upstash/ratelimit`, `@upstash/redis`)
- **Криптографія:** Web Crypto API (AES-256-GCM, SHA-256)
- **Деплой:** Vercel (повністю оптимізовано для Serverless середовища)

---

## 🚀 Швидкий старт та локальний запуск

### 1. Встановлення залежностей
```bash
npm install
```

### 2. Налаштування змінних оточення
Створіть файл `.env.local` на основі `.env.example`:
```bash
# Supabase
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key

# Upstash Redis
UPSTASH_REDIS_REST_URL=https://your-redis.upstash.io
UPSTASH_REDIS_REST_TOKEN=your_upstash_token

# Admin Telemetry Key
ADMIN_SECRET_KEY=your_secure_admin_key_here
```

### 3. SQL Міграція (Supabase)
Перейдіть до **Supabase Dashboard -> SQL Editor** та виконайте вміст файлу `supabase/schema.sql`.

### 4. Запуск у режимі розробки
```bash
npm run dev
```

---

## 🔐 Вхід до панелі телеметрії адміністратора

Звичайні користувачі бачать лише форму створення нотаток. Посилання на телеметрію приховано, а прямий перехід на `/security` повертає **404 Not Found**.

Щоб увійти як адміністратор:
1. Перейдіть за посиланням з вашим секретним ключем:
   ```text
   http://localhost:3000/security?key=ВАШ_ADMIN_SECRET_KEY
   ```
2. Сервер автоматично встановить безпечну захищену куку `burnnote_admin_token` та видалить секретний ключ з адресного рядка.
3. Ви отримаєте повний доступ до живої телеметрії. Для виходу просто натисніть кнопку **«Вийти»** у терміналі.
