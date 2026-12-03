# BurnNote Automated Short-Video Studio

Локальна фабрика вертикальних відео (`1080×1920`, `9:16`, 30 fps, H.264 + AAC) для **TikTok**, **YouTube Shorts** та **Instagram Reels** без платних сервісів, без водяних знаків і без необхідності знімати себе на камеру.

## Команди запуску

```bash
# 1. Подивитися список усіх 10 готових сценаріїв (5 UK + 5 EN)
npm run video:list

# 2. Зробити 1 конкретне відео
npm run video:make -- uk_01_offline_proof

# 3. Згенерувати одразу всі 5 українських роликів
npm run video:uk

# 4. Згенерувати одразу всі 5 англійських роликів
npm run video:en

# 5. Згенерувати всі 10 роликів одним запуском
npm run video:all
```

## Де шукати готові файли

Усі ролики зберігаються у `video-studio/output/<id>/`:
- `<id>.mp4` — готове вертикальне відео з озвучкою (`edge-tts`), динамічними субтитрами, плавним наїздом камери і безпечними полями під інтерфейс TikTok / Shorts / Reels.
- `caption.txt` — готові **Title**, **Description**, **Hashtags**, **Pinned Comment** та посилання з UTM-мітками (`youtube` / `tiktok` / `instagram`).

## Як додати власний сценарій

Просто додайте новий об'єкт у `video-studio/scripts.json` (за аналогією з наявними) і запустіть `npm run video:make -- ваш_id`.
