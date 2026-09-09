# Локальные шрифты

Здесь лежат шрифты, которые раньше грузились со сторонних CDN. Причина переноса:
`api.fontshare.com` недоступен из части сетей, из-за чего `@import` в `theme/fonts.css`
падал с `net::ERR_FAILED`, а интерфейс молча откатывался на системный шрифт.

## Требуемые файлы

| Файл | Назначение |
| --- | --- |
| `GeneralSans-Variable.woff2` | основной шрифт интерфейса (`--font-sans`), веса 200–700 |

JetBrains Mono (`--font-mono`) ставить сюда не нужно — он уже установлен как npm-пакет
`@fontsource-variable/jetbrains-mono` и подключается импортом в `theme/fonts.css`.

## Как получить

General Sans распространяется по ITF Free Font License и на npm/Google Fonts отсутствует,
поэтому файл скачивается вручную — с сети, где Fontshare открывается:

1. Открыть https://www.fontshare.com/fonts/general-sans и нажать «Download family».
2. В архиве взять `Fonts/Variable/GeneralSans-Variable.woff2`.
3. Положить файл в эту папку под тем же именем и закоммитить (шрифты не в `.gitignore`).

Если в архиве нет `.woff2`, а только `.ttf` — сконвертировать, например, через
https://transfonter.org (формат woff2, «Keep variation axes» включён).

## Проверка

После добавления файла:

```
npm run build
```

и открыть приложение — заголовки должны отрисоваться General Sans, а не системным шрифтом.
В DevTools → Network файл запрашивается как `/fonts/GeneralSans-Variable.woff2` и отдаётся
с кодом 200. Vite сам подставляет правильный путь: `/fonts/...` для веб-сборки и
`../fonts/...` для Tauri (там `base: './'`).

## Пока файла нет

Приложение работает штатно: `font-display: swap` и запасной стек в `--font-sans`
(`ui-sans-serif, system-ui`) отрисуют текст системным шрифтом.

В консоли при этом будет:

```
Failed to decode downloaded font: http://localhost:3000/fonts/GeneralSans-Variable.woff2
OTS parsing error: invalid sfntVersion: 1008813135
```

Это не повреждённый шрифт, а его отсутствие: dev-сервер Vite отвечает на неизвестный путь
страницей `index.html` с кодом 200, и браузер пытается разобрать HTML как шрифт. Число
`1008813135` — это `0x3C21444F`, то есть первые байты `<!DO` от `<!DOCTYPE html>`.
Сообщение исчезнет, как только в этой папке появится настоящий `.woff2`.
