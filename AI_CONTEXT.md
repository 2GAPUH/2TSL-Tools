# AI Context — 2TSL Toolbox

> **Для AI-ассистентов:** читай этот файл в начале нового диалога по проекту.  
> Краткий контекст, архитектура, соглашения и текущее состояние.  
> Процесс работы над фичами: **`AGENT_WORKFLOW.md`**. Always-on: **`AGENTS.md`**.

---

## Что это

**2TSL toolbox** — Chrome Extension (Manifest V3) для инженеров техподдержки Ростелеком.  
Автоматизирует работу с внутренними системами: Omnichat, TTM, Onyma, SIPAL, Grafana, SSH, форма ассистента; конструктор комментария — своё окно расширения (теги с volgahelp API).

| Параметр | Значение |
|----------|----------|
| Версия | `0.9.8` (см. `manifest.json`) |
| Язык UI/комментариев | Русский |
| Runtime-зависимости | 0 (vanilla JS) |
| Автор / репо | 2GAPUH / https://github.com/2GAPUH/2TSL-Tools |
| Сборка | `build.bat` → ZIP через 7-Zip (`dist/2TSL-toolbox-vX.Y.Z.zip`); runtime без npm |

---

## Архитектура

```
popup.html + popup.js          ← UI (4 вкладки)
comment-builder.html + .js     ← свой конструктор комментария (одно popup-окно)
import-export.html + page.js   ← отдельное окно резервной копии
popup-import-export.js         ← логика импорта/экспорта (файл + облако)
background.js                  ← service worker (importScripts analytics.js, cloud-sync.js)
analytics.js                   ← очередь метрик, flush → Google Sheets
cloud-sync.js                  ← облачный обмен шаблонами по токену
omnichat/*.js                  ← Omnichat: шаблоны + TTM-ссылки (модульный пакет)
content-*.js                   ← по доменам (TTM, form, grafana, …)
content-volgahelp.js           ← legacy (если открыт volgahelp.ru вручную)
chrome.storage.local           ← все пользовательские данные
build.bat                      ← упаковка runtime-файлов в ZIP
```

### Потоки сообщений (`chrome.runtime.sendMessage`)

| action | Откуда | Что делает |
|--------|--------|------------|
| `trackEvent` | content scripts, popup | `{ event: string }` → очередь в analytics.js |
| `sendFeedback` | popup | Немедленная отправка в Google Sheets |
| `openForm` | content scripts | `chrome.tabs.create({ url })` |
| `openTtmSearch` | omnichat/ttm-links | Создаёт вкладку TTM → пишет `ttmSearchData` **с `targetTabId`** |
| `openAssistantForm` | content-ttm | Создаёт вкладку формы → пишет `ttmFormData` **с `targetTabId`** |
| `lookupMacOui` | content-epd-mac | Background → maclookup.app (кэш OUI 30 дн.), без CORS с страницы |
| `refreshCommentBuilderSources` | comment-builder (sync) | scrape телефона с вкладок TTM по НЛС |
| `scrapeCommentBuilderSource` | background → content-ttm | телефон / НЛС для конструктора |
| `openCommentBuilder` / `commentBuilderPaste` | content-ttm / comment-builder | одно окно + вставка в TTM |
| `getTabId` | content-form, content-ttm | `{ tabId }` отправителя (для targetTabId) |
| `addReminder` / `removeReminder` / `updateReminder` | content-ttm, popup | Напоминалка |
| `cloudCheckEligibility` / `cloudExport` / `cloudImport` | import-export page | Облачный обмен шаблонами |
| `volgaHelpCopied` | content-volgahelp.js | Текст → `volgaHelpPastePending` в storage |

Content scripts **никогда не делают fetch** для аналитики — только `trackEvent`.  
Облачные запросы идут через background → `cloud-sync.js` → Apps Script.

---

## Ключевые файлы

| Файл | Ответственность |
|------|-----------------|
| `popup.js` / `popup.html` | Шаблоны, учёт, напоминания, настройки, feedback |
| `popup-import-export.js` | Импорт/экспорт JSON и облако по токену |
| `omnichat/*` | Модалка «Дополнительно», линковка НЛС/заявок (см. ниже) |
| `content-ttm.js` | Toolbar, мягкий автопоиск, таймер, Onyma/SIPAL, конструктор комментариев |
| `content-form.js` | Автозаполнение формы ассистента (только целевая вкладка); учёт успешной отправки |
| `content-volgahelp.js` | Черновики volgahelp, «Скопировать всё» |
| `content-argus-theme.js` | Argus: вкл/выкл тёмной темы (CSS inject) |
| `argus-dark.css` | Argus: палитры + framework overrides |
| `content-axiros-theme.js` | Axiros: вкл/выкл тёмной темы (CSS inject) |
| `axiros-dark.css` | Axiros: Bootstrap 3 overrides + палитры |
| `content-epd-mac.js` | EPD customers: tooltip OUI (вендор + YYYY-MM) на MAC |
| `content-epd-model.js` | EPD customers: клик по модели в техучёте → статья ЕБЗ |
| `content-epd-macros.js` | EPD customers: макросы диагностики (интернет / ТВ) |
| `content-ebz-spd.js` | ЕБЗ «Оборудование СПД»: открыть вкладку, если статья не нашлась |

| `content-accounting.js` | Боковая панель учёта |
| `analytics.js` | ID, очередь, flush 30 мин |
| `cloud-sync.js` | Eligibility, export/import по токену |
| `background.js` | Напоминания, роутинг, openTtmSearch / openAssistantForm |
| `build.bat` | ZIP-сборка (только runtime) |
| `google-sheets-api.gs` | Apps Script: аналитика, Cloud* листы, архив RdpKeepAwake внутри скрипта (`keepAwakeFile`) |

### Omnichat — модули (`omnichat/`)

Порядок в `manifest.json`:

1. `namespace.js` → `state.js` → `constants.js` → `utils.js`
2. `draft-insert.js` → `ttm-links.js` → `templates-modal.js` → `scroll-appeals.js` → `init.js`
3. `content-accounting.js` (отдельно, та же страница)

**Прокрутка к обращениям** (`scroll-appeals.js`, setting `omnichatScrollToAppeal`):
кнопка «вверх» в `#Actions-button` в слоте left:20; native «вниз» при видимости сдвигается вправо (left:56), без двойного сдвига;
прыжки к блокам `Обращение #… создано` с автодогрузкой истории.

**Layout модалки шаблонов** — только `data-testid` / структура DOM.  
**Не использовать** styled-components классы `sc-*` (ломаются при обновлении Omnichat, напр. 3.26).

`getModalLayout()` ищет:
- категории: `#scroll-box-root` с `[data-testid="list-element"]`
- шаблоны: sibling после `[data-testid="test-tabsgroup"]` или box с `reply-template`
- ряд поиска: предок `search-template`, **не** захватывающий tabs

### Не в манифесте

- `content-userinfo.js` — устаревший, не подключён

---

## Настройки (`settings` в storage)

```javascript
{
  omnichatTemplates: true,
  omnichatTTMLinks: true,
  omnichatScrollToAppeal: true,  // кнопка вверх → «Обращение #… создано»
  ttmButton: true,
  accountingPanel: true,
  grafanaSSH: true,                 // переход Grafana → SSH заморожен: content-grafana.js не вызывает init, переключателя нет
  epdMacYear: true,                // EPD customers: title на MAC → вендор + YYYY-MM (OUI)
  epdSwitchModel: true,            // EPD: клик по модели коммутатора → статья ЕБЗ (вкладка, если нет точного совпадения)
  epdMacros: true,                 // EPD: автозапуск сохранённых блоков диагностики
  epdMacroPicking: false,          // идёт выбор блоков на странице клиента
  epdMacroBlocks: [],              // [{ id, title, ignored? }]
  epdMacroTarget: 'off',           // старый ключ, списки ниже переносятся в epdMacroBlocks
  epdMacroInternet: [],
  epdMacroTv: [],
  reminder: true,
  ttmOnyma: true,
  ttmSipal: true,
  ttmCommentBuilder: true,
  ttmCommentBuilderAutofill: true, // «Контакт для дозвона» из TTM (ЕПД-автозаполнение снято)
  ttmCommentBuilderSnippets: true, // быстрые шаблоны слева от полей volgahelp
  ttmAgoTags: true,                // «Выполнить» → тег в начало комментария, если результат «Требуется дозвон АГО»
  ttmAgoAutoTime: true,            // «ЧАТ. Сорвался» / «Неактивчат»: «Позвонить после» на N минут
  ttmAgoDelayMinutes: 120,
  ttmAgoNotHomeTime: true,         // «Клиент не дома» и «ЧАТ. Клиент не дома»: сегодня 23:58, пояс абонента
  ttmPickupAuto: true,             // только «Ожидание АГО»: комментарий и «Выполнить и принять»
  ttmPickupCommentText: 'Принята в работу',
  darkMode: false,
  argusDarkTheme: false,           // тёмная тема Argus (отдельный переключатель)
  axirosDarkTheme: false,          // тёмная тема Axiros (отдельный переключатель)
  systemsDarkPalette: 'slate',     // общая палитра Argus+Axiros: 'slate' | 'black' | 'navy'
  // legacy: argusDarkPalette — читается как fallback, если systemsDarkPalette нет
  analyticsEnabled: true,   // opt-out с confirm при выключении
  popupUnifiedTabSize: false,
  templateReorderMode: 'buttons',  // 'buttons' | 'drag'
  popupLayoutScale: 1,
  popupTabSizes: { templates: {...}, accounting: {...}, ... }
}
```

Все content scripts читают `settings` и реагируют на `chrome.storage.onChanged`.

---

## Аналитика

### Идентификация

- `profileId` — `chrome.identity.getProfileUserInfo()`; **требует** `identity` + `identity.email` в manifest (email не используется)
- `installId` — UUID в storage, fallback
- Кэш `profileId` в `chrome.storage.local`

### Отправка

- `SHEETS_API_URL` + `API_SECRET` в `analytics.js`
- Flush: alarm `analyticsFlush` каждые 30 мин + при `onStartup` / `onInstalled`
- Payload action `flush`: снимок настроек + суммы событий `{ имя: count }` за период
- Feedback: action `feedback`, отправка сразу
- Запрос поддержки блока ЕПД: action `epdBlockRequest` → лист `EpdBlockRequests` (timestamp, nls, blockId, blockTitle, version, profileId, installId)
- В снимок не входят: `analyticsEnabled`, ФИО, регион, размеры popup, списки макросов, тексты комментариев и шаблонов

Снимок (`analytics.js` → `settings` в flush):

| Поле | Как пишется |
|------|-------------|
| Переключатели «вкл по умолчанию» | `true`, пока в storage не `false` |
| `darkMode`, `argusDarkTheme`, `axirosDarkTheme` | `true` только если тема включена |
| `openTabAdjacent` | `true` только если явно включено |
| `systemsDarkPalette` | строка; если пусто — старый `argusDarkPalette`, иначе `slate` |
| `templatesCount` | число шаблонов |

Имена: `omnichatTemplates`, `omnichatTTMLinks`, `omnichatScrollToAppeal`, `ttmButton`, `accountingPanel`, `grafanaSSH`, `reminder`, `ttmOnyma`, `ttmSipal`, `ttmCommentBuilder`, `ttmCommentBuilderAutofill`, `ttmCommentBuilderSnippets`, `ttmQuickAccounting`, `ttmAgoTags`, `ttmAgoAutoTime`, `ttmAgoNotHomeTime`, `ttmPickupAuto`, `openTabAdjacent`, `darkMode`, `argusDarkTheme`, `axirosDarkTheme`, `systemsDarkPalette`, `epdMacYear`, `epdSwitchModel`, `epdMacros`, `templatesCount`.

### Google Таблица — лист `Users` (колонки A–AE)

A–Q не сдвигать. Новые поля только справа. Если старый клиент ключ не прислал — ячейка пустая, не `FALSE`. Процент считаем от `TRUE`+`FALSE`, не от всех строк.

| Col | Поле |
|-----|------|
| A–F | profileId, installId, version, lastSeen, firstSeen, platform |
| G–Q | как раньше: omnichatTemplates, omnichatTTMLinks, ttmButton, accountingPanel, grafanaSSH, reminder, ttmOnyma, ttmSipal, darkMode, templatesCount, ttmCommentBuilder |
| R | omnichatScrollToAppeal |
| S | ttmAgoTags |
| T | ttmAgoAutoTime |
| U | ttmPickupAuto |
| V | ttmQuickAccounting |
| W | ttmCommentBuilderAutofill |
| X | ttmCommentBuilderSnippets |
| Y | argusDarkTheme |
| Z | axirosDarkTheme |
| AA | systemsDarkPalette (не TRUE/FALSE) |
| AB | epdMacYear |
| AC | epdSwitchModel |
| AD | epdMacros |
| AE | openTabAdjacent |
| AF | ttmAgoNotHomeTime |

Лист `Events`: timestamp, profileId, installId, version, platform, periodStart, periodEnd, eventsJson (колонка H)  
Лист `Feedback`: timestamp, profileId, installId, type, message, email, version

Версии в Sheets пишутся как `v0.7.7` (иначе Sheets парсит `0.7.7` как дату).

### Лист «Метрики»

Скрипт привязан к таблице. Меню **2TSL**:

- **Обновить метрики** — функция `buildMetrics`. KPI, таблица функций, категории, топ-20 событий и три графика. Лист пересоздаётся.
- **Обновлять метрики каждый день** — тот же пересчёт около 7:00.

На каждый flush метрики не строятся. Рисунок-кнопку из репозитория на лист не положить: после вставки скрипта его можно нарисовать в таблице и назначить на `buildMetrics`. Меню уже работает как кнопка.

Живая таблица подхватит новые колонки только после вставки `google-sheets-api.gs` в привязанный проект и **нового развёртывания той же** веб-апки. URL в `analytics.js` не менять.

### Облачный обмен шаблонами

- Листы `CloudContributors`, `CloudTokens`, `CloudPayloads` в Google Таблице
- Токен `2TSL-XXXX-XXXX-XXXX`, TTL **30 дней** с последнего использования
- Доступ при включённой статистике и ≥1 успешном flush (grace 15 мин при кратком отключении)
- Cooldown 2 суток после длительного отключения статистики
- Импорт/экспорт **файлом** доступен всем; **по токену** — участникам облака
- ФИО, регион, `analyticsEnabled` не экспортируются
- Шаблон: `{ id, name, group, body, image?, imageName? }`. `image` — необязательный data URL (JPEG после сжатия, длинная сторона до 1280, потолок ~550 тыс. символов). В списке и в меню Omnichat показывается только значок и кнопка просмотра. При вставке файл кладётся в `input[type=file]` рядом с `[data-testid="attachment-file"]`.
- Картинка входит **только в файл** резервной копии (лимит файла 20 МБ). В токен и `sanitizeCloudTemplates` она не попадает. Квота `chrome.storage.local` без `unlimitedStorage` около 10 МБ.

### Каталог событий (основные)

`ttm_assistant_click`, `ttm_timer_click`, `ttm_reminder_created`, `ttm_onyma_click`, `ttm_sipal_click`, `ttm_comment_builder_open`, `ttm_comment_builder_copy`, `ttm_comment_builder_paste`, `ttm_comment_builder_close`, `ttm_comment_builder_sync`, `volga_snippet_insert`, `volga_snippet_add`, `volga_snippet_delete`, `ttm_autosearch`, `omnichat_templates_tab_open`, `omnichat_template_insert`, `omnichat_link_click_nls`, `omnichat_link_click_ticket`, `accounting_panel_open`, `accounting_entry_closed`, `accounting_entry_field`, `accounting_csv_export`, `grafana_ip_click`, `epd_switch_model_click`, `ssh_autofill`, `form_autofill`, `popup_open`, `popup_tab_*`, `popup_template_copy`, `popup_template_paste`, `settings_change_*`, `argus_dark_theme_on`, `argus_dark_theme_off`, `argus_dark_palette_change`, `axiros_dark_theme_on`, `axiros_dark_theme_off`, `axiros_dark_palette_change`, `cloud_export`, `cloud_import`, `feedback_sent`, `extension_installed`, `extension_updated`

---

## Межсистемные мосты

| Ключ storage | Пишет | Читает | Примечание |
|--------------|-------|--------|------------|
| `ttmSearchData` | background (`openTtmSearch`) | content-ttm | `searchValue`, `targetTabId`, `timestamp`; TTL ~20 с |
| `ttmFormData` | background (`openAssistantForm`) | content-form | `targetTabId`; только целевая вкладка формы |
| `onymaSearchData` | ttm | onyma | TTL 30 с |
| `sipalSearchData` | ttm | sipal | TTL 30 с |
| `sshTransferData` | grafana | ssh | |
| `contributorState` | cloud-sync, analytics | без PII | |
| `volgaHelpSession` | content-ttm / background | comment-builder | ticket + editor + **nls** |
| `volgaHelpDrafts` | comment-builder | comment-builder | черновики по заявке |
| `volgaHelpPastePending` | background | content-ttm | вставка **только** в таб с тем же `ticketNumber` |
| `ttmClientByNls` | content-ttm | comment-builder | `{ [nls]: { phone, phoneLine, ticketNumber, updatedAt } }`, TTL **60 мин** |
| `volgaHelpQuickSnippets` | comment-builder | comment-builder | быстрые фразы: `{ issue:[{id,text}], … }` |
| `assistantFormSubmits` | content-form | popup | успешные отправки формы: массив меток времени, 90 дней, без номера заявки и ФИО |

### Omnichat → TTM (автопоиск)

1. Omnichat шлёт `openTtmSearch` (не пишет storage сам).
2. Background: `tabs.create` → `ttmSearchData` с `targetTabId`.
3. Только вкладка с совпадающим `tabId` делает **один** submit (кнопка **или** Enter).
4. Новая НТТМ: поля в шапке нет. Один клик `[data-qa-id="main-menu-item-quick-search"]` открывает окно, дальше инпут `ttm-quick-search-compact-quick-search-input` и лупа `button.search-button`. Повторный клик по меню закрывает окно, поэтому его не повторяем. После submit окно закрывается кнопкой `ttm-quick-search-compact-close-button`. Старые селекторы `app-ticket-global-search` остаются запасным путём.
5. Не слать submit + click + 3×Enter — антиспам TTM.
6. Не перезапускать автопоиск на SPA-смене URL после первого поиска.

### TTM → Форма ассистента

1. `openAssistantForm` → tab + `ttmFormData.targetTabId`.
2. `content-form.js` читает данные только если `targetTabId === myTabId`.

---

## Соглашения при разработке

1. **Только vanilla JS** в runtime расширения — без npm/webpack в продакшене
2. **Минимальный diff** — не рефакторить несвязанный код
3. **Русский язык** — UI, комментарии, сообщения пользователю
4. **Новые события** — `trackEvent('snake_case')` + сообщение в background, не прямой fetch
5. **SPA-сайты** — MutationObserver, патч history, setInterval для URL
6. **Иконки** — `icons/name.png` и `icons/name_white.png` для тёмной темы
7. **Опечатка в репо** — `icons/cance_whitel.png` (не `cancel_white.png`)
8. **Omnichat DOM** — только `data-testid` / структура, **не** `sc-*`
9. **Мосты через storage** — по возможности с `targetTabId`, иначе все вкладки домена подхватят данные

---

## Известные ограничения

- Автообновление через `update_url` **удалено** — только ручное обновление
- `profileId` пустой без авторизации в Chrome или без `identity.email`
- Apps Script: `doGet` опционален (только проверка URL в браузере)
- Секрет API захардкожен в `analytics.js` — защита от случайного спама, не криптостойкая
- `google-sheets-api.gs`, xlsx-отчёт, `scripts/`, `systems-html/`, `dist/` — не runtime расширения

---

## Сборка ZIP

```bat
build.bat
```

Требует 7-Zip. Версия читается из `manifest.json`.  
Результат: `dist/2TSL-toolbox-v0.9.8.zip`. Внутри папка версии: `update.bat` и `extension\` с runtime, как раньше лежал корень архива.

---

## Вспомогательные скрипты (не часть расширения)

```bash
pip install openpyxl pandas
python scripts/build_analytics_dashboard.py
```

Пересобирает локальный `2TSL Toolbox Analytics.xlsx` (не живую таблицу). Колонки функций берёт из заголовка Users, пустые хвосты строк и колонок срезает, повтор одного `installId` на Users и CloudContributors оставляет один. Знаменатель процента — TRUE+FALSE. Запускать только когда нужна новая локальная книга.

---

## Типичные задачи

| Задача | Где править |
|--------|-------------|
| Новая кнопка в TTM | `content-ttm.js` + settings в popup |
| Конструктор комментария | `content-ttm.js` + `content-volgahelp.js` + `background.js` |
| Вкладка «Дополнительно» / layout модалки | `omnichat/templates-modal.js`, `omnichat/utils.js`, `omnichat/constants.js` |
| Картинка в шаблоне | `popup.html` / `popup.js` (форма и список), `omnichat/draft-insert.js` (вложение), `omnichat/templates-modal.js` (значок и просмотр), `popup-import-export.js` (только файл) |
| Кнопка вверх по «Обращение создано» | `omnichat/scroll-appeals.js` + `omnichatScrollToAppeal` |
| Omnichat → TTM ссылки | `omnichat/ttm-links.js` + `openTtmSearch` в background |
| Автопоиск TTM / антиспам | `content-ttm.js` (`findTtmSearchInput`, `ensureTtmQuickSearchOpen`, `runTtmSearch`) |
| Теги и время дозвона АГО | `content-ttm.js` + `content-ttm-page.js`. Тег на «Выполнить». «Звонить после» — `POST /api/autodialing`, в теле тот же контакт и `callAfter` в UTC. «Чат сорвался» и «неактивчат» — через `ttmAgoDelayMinutes` (`ttmAgoAutoTime`). «Клиент не дома» и «ЧАТ. Клиент не дома» — 23:58 текущего дня в поясе абонента (`ttmAgoNotHomeTime`). Номер задачи скрипт страницы запоминает из `current-dialing-contact` / `autodialing/get`. Результат читается с `app-rt-mat-select-search` |
| Принять в работу | `content-ttm.js`: только тип «Ожидание АГО». После `…-pick-up-btn` пишет комментарий, выбирает результат «Прервать дозвон» (дальше диагностика) и жмёт `…-submit-and-assign-btn`. Текст `ttmPickupCommentText`, выключатель `ttmPickupAuto` |
| Форма ассистента | `content-form.js` + `content-form-hook.js` + `openAssistantForm` в background. Успешная отправка → `assistantFormSubmits`, график в настройках popup |
| Новое событие аналитики | `trackEvent()`. Имя само попадёт в «Метрики» после «Обновить метрики» |
| Новый переключатель | popup.html, popup.js settings, content script guard. В статистику: ключ в снимок `analytics.js` и колонка в конец `USER_HEADERS` (`google-sheets-api.gs` и `scripts/build_analytics_dashboard.py`) |
| Тёмная тема Argus | `argus-dark.css` + `content-argus-theme.js` + `argusDarkTheme` / `systemsDarkPalette` |
| Тёмная тема Axiros | `axiros-dark.css` + `content-axiros-theme.js` + `axirosDarkTheme` / `systemsDarkPalette` |
| EPD MAC OUI tooltip | `content-epd-mac.js` + `lookupMacOui` в background + `epdMacYear` |
| Модель коммутатора ЕПД → ЕБЗ | `content-epd-model.js` + `content-ebz-spd.js` + `epdSwitchModel`. Каталог статей внутри content-epd-model.js |
| Макросы диагностики ЕПД | `content-epd-macros.js`. Блок хранит `places`: ключ `регион|технология` из «МРФ Агент …» и «Технический учёт …». На новом месте одна попытка. Свой запуск жмёт все блоки сразу и держит окно параметров скрытым, пока не нажмёт «Продолжить». Если ЕПД не принял клик из-за своего кулдауна, жмёт снова, пока блок не стартует. Смена левого меню запускает видимые блоки со старым результатом, без обновления страницы. Блокировку прокрутки этого окна снимает, страницу можно листать. Если окно не исчезло, место серое и больше не жмётся. Ручной «выполнить» и полноэкранный результат не трогаются. `BLOCK_SUPPORT[id]` поднимает ревизию, и серые отметки этого блока снова синие. Пункт «Выполнить диагностику» стоит под «Переход в РСО», иначе под «Экспорт результатов» |
| Свой конструктор | `comment-builder.html` + `openCommentBuilder`; теги: `volgahelp.ru/tag_api/api/tag/?format=json`; paste: `commentBuilderPaste` |
| Высоты полей 1–5 конструктора | `volgaHelpFieldHeights` в storage; `resize: vertical`; общие для всех окон popup |
| Переключение заявки в конструкторе | одна window; `volgaHelpSession` onChanged → save draft A, load draft B |
| Автозаполнение ЕПД | **снято в 0.8.3** (401 без cookies SW); поле 4 — вручную |
| Телефон «Контакт для дозвона» в конструкторе | `content-ttm.js` (верхний `.comment__text`) + session.nls + `ttmClientByNls` |
| Быстрые шаблоны volgahelp | `content-volgahelp.js` + `volgaHelpQuickSnippets` |
| Изменить интервал flush | `FLUSH_INTERVAL_MINUTES` в `analytics.js` |
| ZIP-сборка | `build.bat` (список файлов внутри) |

---

## Что НЕ трогать без запроса

- `about.md` — устаревшая подробная документация (может расходиться с кодом)
- Внешние URL систем Ростелеком — продакшен-интеграции
- Секреты в `analytics.js` — менять только по запросу владельца
- `systems-html/` — дампы DOM для отладки, не runtime

---

## Быстрый чеклист перед коммитом

- [ ] Версия в `manifest.json` актуальна
- [ ] README / AI_CONTEXT обновлены при архитектурных изменениях
- [ ] Новые permissions обоснованы
- [ ] `trackEvent` не дублируется (popup vs content)
- [ ] Настройки синхронизируются через storage
- [ ] Мосты storage с `targetTabId`, если несколько вкладок одного домена
- [ ] Omnichat: нет селекторов `sc-*`
