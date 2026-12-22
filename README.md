# lampa-skip-intro

Плагин для [Lampa](https://github.com/yumata/lampa-source): сам пропускает заставки в сериалах.

## Установка

Lampa → Настройки → Расширения → Добавить плагин:

```
https://badtiger.github.io/lampa-skip-intro/skip_intro.js
```

После добавления перезапустите Lampa.

Настройки плагина: Lampa → Настройки → Пропуск заставок. Там можно выключить пропуск и выбрать вид уведомления.

## Ограничения

- Только встроенный плеер Lampa, внешние (VLC, MX Player, ViMu) не поддерживаются.
- Источник должен передавать номер сезона и серии.
- Таймкоды: [SkipDB](https://skipdb.tv), запасной источник [TheIntroDB](https://theintrodb.org).

# График света

Второй плагин, `svitlo.js`: при запуске видео предупреждает, если по графику отключений света не хватит до конца.

```
https://badtiger.github.io/lampa-skip-intro/svitlo.js
```

Настройки: Lampa → Настройки → График света. Выберите регион с оператором и группу.

- Киев и 21 область. В Днепре отдельно ДТЭК и ЦЭК.
- Только встроенный плеер Lampa.
- Это плановый график, а не фактическое состояние сети.
- Данные: [AlexSoft132/outage-data](https://github.com/AlexSoft132/outage-data), запасной источник [uapowerguardkit/outage-data-ua](https://github.com/uapowerguardkit/outage-data-ua).

Проверка: `TZ=Europe/Kyiv node svitlo.test.js`
