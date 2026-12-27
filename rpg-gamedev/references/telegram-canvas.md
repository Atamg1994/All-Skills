# Canvas без движка + Telegram Mini App

## Telegram (https://core.telegram.org/bots/webapps)
- Проверка игрока только на сервере: поля initData без `hash`, по алфавиту,
  `key=value` через `\n`; secret = HMAC_SHA256(key="WebAppData", msg=botToken);
  hex(HMAC_SHA256(key=secret, msg=строка)) === hash. Проверяй свежесть auth_date.
- initDataUnsafe не доверять.
- CloudStorage (6.9+): до 1024 ключей, значение до 4096 символов — для настроек, не для экономики игры.
- DeviceStorage (9.0+): до 5 МБ на устройстве.
- disableVerticalSwipes() (7.7+) — чтобы свайп в игре не сворачивал приложение.
- requestFullscreen(), safeAreaInset, contentSafeAreaInset, lockOrientation() (8.0+).
- События activated / deactivated (8.0+) — пауза и пересинхронизация.
- Цифровые товары продаются только за Stars (валюта XTR):
  https://core.telegram.org/bots/payments-stars

## Canvas
- Цикл на requestAnimationFrame, движение умножать на dt (ограничить dt, например 0.05 с).
- Рисовать только видимые тайлы; статичный фон заранее в offscreen canvas.
- devicePixelRatio ограничить 2; картинки собирать в атлас.
- Для пиксель-арта ctx.imageSmoothingEnabled = false.

## Сеть MMO
- Сервер главный; клиент интерполирует чужих игроков.
- Слать изменения, а не весь мир; только то, что рядом (сетка зон).
- После переподключения — полный снимок состояния.
