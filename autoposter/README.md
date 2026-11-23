# 🤖 BurnNote Autoposter — Система автопостингу з керуванням через Telegram

Автономний, безпечний модуль автопостингу промо-контенту для **BurnNote** із керуванням через Telegram-бота (`@BotFather`), анти-спам захистом (індивідуальні cooldown + jitter + ротація текстів + circuit-breaker), локальною адаптацією текстів через **Ollama** (`gemma2:9b` / `gemma4:26b`) та готовим експортом для **n8n**.

---

## ⚡ Швидкий старт (3 кроки)

### Крок 1. Створи Telegram-бота та дізнайся свій Chat ID
1. Відкрий у Telegram **[@BotFather](https://t.me/BotFather)** → надішли `/newbot` → придумай назву та username → скопіюй **`TELEGRAM_BOT_TOKEN`**.
2. Відкрий **[@userinfobot](https://t.me/userinfobot)** → натисни Start → скопіюй свій числовий `Id` (це **`TELEGRAM_ADMIN_CHAT_ID`**).
   > 🔒 **Безпека:** бот ігнорує будь-які команди та кнопки від сторонніх користувачів і реагує **виключно** на твій `TELEGRAM_ADMIN_CHAT_ID`.

### Крок 2. Створи конфігурацію `autoposter/.env`
Скопіюй шаблон і встав свої ключі:
```powershell
Copy-Item autoposter\.env.example autoposter\.env
```
Обов'язково заповни:
```env
TELEGRAM_BOT_TOKEN=123456789:ваш_токен_від_BotFather
TELEGRAM_ADMIN_CHAT_ID=ваш_числовий_id
```
За замовчуванням увімкнено **`DRY_RUN=true`** і канал **`Sandbox (Test)`** — це дозволяє безпечно перевірити всі команди, звіти та ротацію без жодних реальних публікацій.

### Крок 3. Запусти бота
```powershell
npm run autoposter:start
```
Або разовий тестовий прогін у консолі (без запуску бота):
```powershell
npm run autoposter:once
```

---

## 🎮 Команди керування в Telegram

| Команда | Що робить |
|---|---|
| `/status` | Стан (активний/пауза), режим (DRY-RUN/LIVE), статус Ollama, лічильники за 24 год, наступний запуск, останні помилки |
| `/pause` | Миттєво поставити автопостинг на паузу |
| `/resume` | Відновити автопостинг за розкладом |
| `/run_now` | Виконати один цикл публікації зараз (з урахуванням cooldown). `/run_now force` — примусовий тест |
| `/queue` | Показати чергу промо-постів та статус усіх майданчиків |
| `/channels` | Список підключених каналів, cooldown та причини пауз |
| `/toggle <channel_id>` | Увімкнути або вимкнути конкретний майданчик |
| `/add_post <текст>` | Додати новий промо-текст у чергу (можна також просто написати звичайне повідомлення в чат боту!) |
| `/history` | Показати останні 10 записів журналу публікацій |
| `/dryrun on\|off` | Перемкнути тестовий режим `DRY-RUN` ↔ бойовий `LIVE` |

---

## 📢 Підключення 5 стартових майданчиків (офіційні API)

Усі ключі додаються в `autoposter/.env`. Канал активується автоматично, щойно ти додаси його токени:

1. **Telegram-канали / групи** (`TELEGRAM_TARGET_CHANNELS`)
   - Додай свого бота **адміністратором** каналу/групи з правом публікації.
   - Вкажи `@my_channel` або числовий ID `-100...` (кілька через кому).
   - Рекомендований `TELEGRAM_COOLDOWN_HOURS=12`.
2. **X (Twitter) API v2** (`X_API_KEY`, `X_API_SECRET`, `X_ACCESS_TOKEN`, `X_ACCESS_TOKEN_SECRET`)
   - Створи додаток у [X Developer Portal](https://developer.x.com/) з правами **Read and Write** (безкоштовний Free tier дозволяє постити твіти).
   - Рекомендований `X_COOLDOWN_HOURS=4`.
3. **Bluesky (AT Protocol)** (`BLUESKY_HANDLE`, `BLUESKY_APP_PASSWORD`)
   - Створи App Password у [bsky.app/settings/app-passwords](https://bsky.app/settings/app-passwords).
   - Посилання та `#гештеги` автоматично перетворюються на клікабельні rich-text facets.
   - Рекомендований `BLUESKY_COOLDOWN_HOURS=4`.
4. **Mastodon** (`MASTODON_INSTANCE_URL`, `MASTODON_ACCESS_TOKEN`)
   - У налаштуваннях інстансу (`Preferences → Development → New Application`) створи токен із правом `write:statuses`.
   - Рекомендований `MASTODON_COOLDOWN_HOURS=4`.
5. **Reddit (OAuth2 API)** (`REDDIT_CLIENT_ID`, `REDDIT_CLIENT_SECRET`, `REDDIT_USERNAME`, `REDDIT_PASSWORD`, `REDDIT_SUBREDDITS`)
   - Створи **script**-додаток на [reddit.com/prefs/apps](https://www.reddit.com/prefs/apps).
   - Рекомендований `REDDIT_COOLDOWN_HOURS=24`.
   - За замовчуванням Reddit позначений як `risky`: при `APPROVAL_MODE=risky` бот **спочатку надішле тобі чернетку в Telegram із кнопками** `✅ Опублікувати / ⏭ Пропустити / 🔄 Перегенерувати`.
6. **Бонус: Discord Webhook** (`DISCORD_WEBHOOK_URL`) — достатньо вставити URL вебхука твого або партнерського сервера.

---

## 🧠 Локальна адаптація текстів (Ollama)

Якщо Ollama запущена локально (`gemma2:9b` або `gemma4:26b`), перед публікацією система автоматично адаптує кожну ідею під формат конкретного майданчика:
- **X / Bluesky** — короткий пост до ліміту символів без «рекламного спаму».
- **Mastodon** — розгорнутий пост для privacy/infosec-аудиторії.
- **Telegram** — структурований анонс.
- **Reddit** — корисний технічний заголовок + текст без клікбейту.

Якщо Ollama вимкнена або зайнята, автоматично спрацьовує надійний детермінований форматер.

---

## 🛡 Анти-спам запобіжники

- **Індивідуальний cooldown** на кожен майданчик + випадковий **jitter** (±8 хв).
- **Ротація без дублів**: один і той самий текст не публікується двічі підряд в один канал.
- **Circuit-breaker**: при отриманні `403`, `429` (rate limit / бан) або серії з `MAX_CONSECUTIVE_ERRORS` помилок канал автоматично ставиться на паузу з миттєвим сповіщенням у Telegram.
- **Повний лог**: усі стани зберігаються в `autoposter/data/state.json`, а кожна спроба — в `autoposter/data/history.jsonl` (обидва виключені з Git).

---

## 🔄 Опціонально: запуск через n8n (Docker)

Якщо хочеш бачити графічний воркфлоу в **n8n**:
1. Запусти Docker Desktop.
2. Підніми n8n:
   ```powershell
   docker compose -f autoposter/docker-compose.n8n.yml up -d
   ```
3. Відкрий `http://localhost:5678` та імпортуй файл `autoposter/n8n/burnnote-autoposter-workflow.json`.
