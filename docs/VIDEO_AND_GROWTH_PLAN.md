# План залучення користувачів BurnNote (14 днів, бюджет $0)

## 1. Головний принцип
Не продавати «опис сервісу» — показувати **живий доказ**, який людина може перевірити за 10 секунд:
1. Вимкни Wi-Fi → `/trust#sandbox` усе одно шифрує локально (0 байт у мережу).
2. Зашифрований пароль в 1 клік із `/tools/password-generator` → 1 відкриття → знищено назавжди.
3. Бот прев’ю Telegram/Slack не спалить посилання завчасно (`Shield Gate`).

---

## 2. Щоденна рутина на 5 хвилин (TikTok + YouTube Shorts + Reels)

### Крок 1 — Згенерувати ролики на тиждень уперед
```bash
npm run video:uk   # 5 українських роликів -> video-studio/output/uk_*/
npm run video:en   # 5 англійських роликів -> video-studio/output/en_*/
```
У кожній папці `video-studio/output/<id>/` лежить:
- `<id>.mp4` (`1080×1920`, `9:16`, з озвучкою та субтитрами);
- `caption.txt` (готовий заголовок, опис, хештеги, закріплений коментар і UTM-посилання).

### Крок 2 — Як публікувати (один і той самий `.mp4` на 3 майданчики)
1. Завантажте `<id>.mp4` у **YouTube Shorts**, **TikTok** та **Instagram Reels** (кращий час: `12:00–14:00` або `19:00–21:30`).
2. Скопіюйте заголовок, опис і хештеги з `caption.txt`.
3. **Обов’язково:** одразу після публікації додайте **Закріплений коментар** (`PINNED COMMENT` з `caption.txt`) — у TikTok і Shorts люди переходять саме з першого коментаря або з посилання в шапці профілю.
4. У шапці профілю TikTok / Instagram / YouTube поставте:
   - Для UA-акаунтів: `https://burnnote-vault.vercel.app/trust?utm_source=tiktok` (або `instagram`)
   - Для EN-акаунтів: `https://burnnote-vault.vercel.app/trust?utm_source=youtube`

---

## 3. Розклад публікацій на 14 днів

| День | Відео (ID у `video-studio`) | Цільова сторінка | Додаткова дія (2–3 хв) |
|---|---|---|---|
| **День 1 (Завтра, 4 груд.)** | `uk_01_offline_proof` + `en_01_offline_proof` | `/trust#sandbox` | **10:01:** старт Product Hunt — кинути `producthunt.com/products/burnnote` друзям і в чати для перших 10–20 апвоутів. |
| **День 2** | `uk_02_telegram_env_leak` | `/guides#env-files` | Перевірити схвалення топіка на DOU (`dou.ua/forums/topic/63873/`) і відповісти на всі коментарі. |
| **День 3** | `en_02_slack_env_leak` | `/guides#env-files` | На Dev.to змінити нік профілю на `burnnote` (`dev.to/settings`), щоб усі статті виглядали офіційно. |
| **День 4** | `uk_05_password_gen_burn` | `/tools/password-generator` | Поділитися `/tools/password-generator` у 1–2 робочих/IT-чатах як зручною утилітою. |
| **День 5** | `en_05_password_gen_burn` | `/tools/password-generator` | Подивитися, який з перших 5 роликів набрав більше переглядів, і відповісти на коментарі під відео. |
| **День 6** | `uk_03_one_bit_tamper` | `/trust#sandbox` | Залишити 2–3 корисні відповіді на Reddit / Indie Hackers (без спаму), щоб відкрити ліміти нових акаунтів. |
| **День 7** | `en_03_vanilla_webcrypto` | `/trust#sandbox` | Перевірити `site:burnnote-vault.vercel.app` у Google та переглянути джерела переходів у Supabase. |
| **День 8** | `uk_04_split_key_2fa` | `/guides#split-key` | Оновити відповідь на найпопулярнішому відео другим коротким коментарем із посиланням на `/compare`. |
| **День 9** | `en_04_pin_vs_seed_padding` | `/trust#sandbox` | Пошукати на X / Reddit свіжі питання *«how to share .env file»* або *«privnote alternative»* і дати корисну відповідь. |
| **День 10** | Перезалив найкращого UK-ролика з новим заголовком | `/trust` або `/` | Додати 2 нових сценарії у `video-studio/scripts.json` під тему, яка дала найбільше переглядів. |
| **День 11** | Перезалив найкращого EN-ролика з новим заголовком | `/trust` або `/` | Перевірити статус модерації AlternativeTo (`alternativeto.net/software/burnnote/`). |
| **День 12** | Коротке відео-відповідь на коментар глядача | `/compare` | Опублікувати 1 кейс використання (наприклад, «як клієнт безпечно передає доступи через `/request`»). |
| **День 13** | Нарізка «До / Після» (чат vs BurnNote) | `/` | Підбити підсумки конверсій у нотатки (`NOTE_CREATED` + перегляди `/pricing`). |
| **День 14** | Підсумковий ролик + план масштабування | `/` | Якщо з’явилася перша органіка/оплати — взяти недорогий власний домен (`.com` / `.app` / `.xyz`), щоб відкрити SaaSHub, Uneed та власну квоту Google. |

---

## 4. Як бачити реальний результат (конверсії)

У вашій адмін-аналітиці Supabase (`autoposter_history` зі статусом `visit`) тепер автоматично розпізнаються всі переходи з коротких відео:
- `tiktok`, `youtube`, `instagram`
- `dou`, `indiehackers`, `github`, `google`, `search`, `mastodon`, `bluesky`, `nostr`
- Додатково в коді `api/analytics/visit` уже враховується параметр `?utm_source=...` із `caption.txt`.
