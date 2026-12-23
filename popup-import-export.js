// popup-import-export.js — импорт/экспорт шаблонов и настроек (JSON)

const IE_EXPORT_FORMAT = '2tsl-toolbox-export';
const IE_EXPORT_VERSION = 1;
const IE_MAX_FILE_SIZE = 20 * 1024 * 1024;
const IE_MAX_BODY_LENGTH = 50000;
const IE_MAX_IMAGE_CHARS = 550000;

const IE_SETTINGS_KEYS = [
  'omnichatTemplates', 'omnichatTTMLinks', 'omnichatScrollToAppeal', 'ttmButton', 'accountingPanel',
  'epdMacYear', 'epdSwitchModel', 'epdMacros', 'epdMacroBlocks',
  'epdMacroTarget', 'epdMacroInternet', 'epdMacroTv', 'reminder', 'ttmOnyma', 'ttmSipal',
  'ttmAgoTags', 'ttmAgoAutoTime', 'ttmAgoDelayMinutes', 'ttmAgoNotHomeTime',
  'ttmPickupAuto', 'ttmPickupCommentText', 'darkMode',
  'argusDarkTheme', 'axirosDarkTheme', 'systemsDarkPalette',
  'popupLayoutScale', 'popupTabSizes', 'popupUnifiedTabSize'
];

const IE_SETTINGS_LABELS = {
  omnichatTemplates: 'Шаблоны Omnichat',
  omnichatTTMLinks: 'Ссылки Omnichat → TTM',
  omnichatScrollToAppeal: 'Прокрутка к обращениям',
  ttmButton: 'Кнопка TTM → Форма',
  accountingPanel: 'Панель «Учёт заявок»',
  epdMacYear: 'Подсказка по MAC в ЕПД',
  epdSwitchModel: 'Модель коммутатора в ЕПД → ЕБЗ',
  epdMacros: 'Макросы диагностики ЕПД',
  epdMacroBlocks: 'Блоки диагностики ЕПД',
  epdMacroTarget: 'Куда добавлять блок ЕПД',
  epdMacroInternet: 'Макрос ЕПД: интернет',
  epdMacroTv: 'Макрос ЕПД: ТВ',
  reminder: 'Напоминалка',
  ttmOnyma: 'Переход TTM → Onyma',
  ttmSipal: 'Переход TTM → SIPAL',
  ttmAgoTags: 'Теги дозвона АГО',
  ttmAgoAutoTime: 'Ставить время дозвона',
  ttmAgoDelayMinutes: 'Отложить дозвон, минут',
  ttmAgoNotHomeTime: 'Не дома, 23:58',
  ttmPickupAuto: 'Принять в работу: комментарий и выполнить',
  ttmPickupCommentText: 'Текст при принятии в работу',
  darkMode: 'Тёмная тема popup',
  argusDarkTheme: 'Тёмная тема Argus',
  axirosDarkTheme: 'Тёмная тема Axiros',
  systemsDarkPalette: 'Цвет тёмной темы',
  popupUnifiedTabSize: 'Один размер для всех вкладок',
  popupLayoutScale: 'Масштаб оформления',
  popupTabSizes: 'Размеры вкладок'
};

let ieApi = null;
let ieExportDraft = [];
let ieImportPreview = null;
let ieImportFileInput = null;

// ==================== УТИЛИТЫ ====================

function ieEscapeAttr(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;');
}

function ieEscapeTextarea(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/<\/textarea/gi, '&lt;/textarea');
}

function ieTruncate(text, max = 80) {
  const s = String(text || '').replace(/\s+/g, ' ');
  return s.length <= max ? s : `${s.slice(0, max)}…`;
}

function ieMacroList(value) {
  if (!Array.isArray(value)) return [];
  const out = [];
  const seen = new Set();
  value.forEach((item) => {
    const id = String(item && item.id || '').replace(/\D/g, '');
    const title = String(item && item.title || '').trim().slice(0, 120);
    if (!id || seen.has(id)) return;
    seen.add(id);
    const places = Array.isArray(item.places) ? item.places.filter((place) => (
      place && typeof place.key === 'string' && place.key && Number.isFinite(place.rev)
    )).slice(0, 24).map((place) => ({
      key: place.key.slice(0, 80),
      ok: place.ok === true,
      rev: place.rev
    })) : [];
    out.push({ id, title, places });
  });
  return out.slice(0, 40);
}

function ieFormatSettingValue(key, value) {
  if (key === 'epdMacroBlocks' || key === 'epdMacroInternet' || key === 'epdMacroTv') {
    return Array.isArray(value) ? `${value.length} блоков` : 'нет';
  }
  if (key === 'epdMacroTarget') {
    if (value === 'internet') return 'Интернет';
    if (value === 'tv') return 'ТВ';
    return 'не добавлять';
  }
  if (typeof value === 'boolean') return value ? 'вкл' : 'выкл';
  if (key === 'popupLayoutScale' && value && typeof value === 'object') {
    return `шрифт ${value.fontSize}%, отступы ${value.padding}%`;
  }
  if (key === 'popupTabSizes' && value && typeof value === 'object') {
    return 'настроены';
  }
  return String(value);
}

function ieSanitizeSettings(settings) {
  if (!settings || typeof settings !== 'object') return {};
  const out = {};
  IE_SETTINGS_KEYS.forEach((key) => {
    if (settings[key] === undefined) return;
    if (key === 'epdMacroBlocks' || key === 'epdMacroInternet' || key === 'epdMacroTv') {
      out[key] = ieMacroList(settings[key]);
      return;
    }
    if (key === 'epdMacroTarget') {
      out[key] = settings[key] === 'internet' || settings[key] === 'tv' ? settings[key] : 'off';
      return;
    }
    out[key] = settings[key];
  });
  // Legacy: старые экспорты с argusDarkPalette
  if (out.systemsDarkPalette === undefined && settings.argusDarkPalette !== undefined) {
    out.systemsDarkPalette = settings.argusDarkPalette;
  }
  if (!Array.isArray(out.epdMacroBlocks)) {
    const legacy = ieMacroList([].concat(settings.epdMacroInternet || [], settings.epdMacroTv || []));
    if (legacy.length) out.epdMacroBlocks = legacy;
  }
  return out;
}

function ieBuildGroupOptions(groups, selected) {
  const unique = [...new Set(groups.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ru'));
  let html = '<option value="">Без группы</option>';
  unique.forEach((g) => {
    const sel = g === selected ? ' selected' : '';
    html += `<option value="${ieEscapeAttr(g)}"${sel}>${ieApi.escapeHtml(g)}</option>`;
  });
  if (selected && !unique.includes(selected)) {
    html += `<option value="${ieEscapeAttr(selected)}" selected>${ieApi.escapeHtml(selected)} (из файла)</option>`;
  }
  return html;
}

function ieMaxFileLabel() {
  return `${Math.round(IE_MAX_FILE_SIZE / (1024 * 1024))} МБ`;
}

function ieIsSafeTemplateImage(value) {
  if (typeof value !== 'string') return false;
  if (value.length < 32 || value.length > IE_MAX_IMAGE_CHARS) return false;
  return /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
}

function ieSafeImageName(name) {
  const base = String(name || 'image.jpg').split(/[/\\]/).pop().slice(0, 80);
  const clean = base.replace(/[^\w.\- ()\u0400-\u04FF]+/g, '_') || 'image';
  return /\.(jpe?g|png|webp|gif)$/i.test(clean) ? clean : `${clean}.jpg`;
}

function ieReadTemplateImage(raw) {
  if (!raw || raw.image == null || raw.image === '') {
    return { image: '', imageName: '' };
  }
  const image = String(raw.image).trim();
  if (!ieIsSafeTemplateImage(image)) {
    return { image: '', imageName: '', imageDropped: true };
  }
  return { image, imageName: ieSafeImageName(raw.imageName) };
}

function ieTemplatesForCloud(draftItems) {
  return draftItems
    .filter((item) => item && item.selected)
    .map((item) => ({
      name: item.name,
      body: item.body,
      group: item.group || '',
      selected: true
    }));
}

function ieTodayFileSuffix() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// ==================== ЭКСПОРТ ====================

function ieBuildExportPayload(draftItems, options) {
  const selected = draftItems.filter((item) => item.selected);
  const templates = selected.map((item) => {
    const entry = {
      name: item.name.trim(),
      body: item.body
    };
    if (options.includeGroups && item.group) {
      entry.group = item.group;
    }
    if (ieIsSafeTemplateImage(item.image)) {
      entry.image = item.image;
      entry.imageName = ieSafeImageName(item.imageName);
    }
    return entry;
  }).filter((t) => t.name && t.body);

  const payload = {
    format: IE_EXPORT_FORMAT,
    version: IE_EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    extensionVersion: chrome.runtime.getManifest().version,
    templates
  };

  if (options.includeGroups) {
    const groupSet = new Set();
    templates.forEach((t) => {
      if (t.group) groupSet.add(t.group);
    });
    if (groupSet.size) payload.groups = [...groupSet].sort((a, b) => a.localeCompare(b, 'ru'));
  }

  if (options.includeSettings) {
    payload.settings = ieSanitizeSettings(ieApi.getSettings());
  }

  return payload;
}

function ieDownloadJson(payload) {
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `2TSL-backup_${ieTodayFileSuffix()}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
}

function ieCanExport() {
  const includeSettings = document.getElementById('exportIncludeSettings')?.checked;
  const hasTemplates = ieExportDraft.some((item) => item.selected);
  return hasTemplates || includeSettings;
}

function ieUpdateExportSubmitState() {
  const btn = document.getElementById('exportSubmitBtn');
  if (btn) btn.disabled = !ieCanExport();
}

function ieRenderExportList() {
  const list = document.getElementById('exportTemplatesList');
  if (!list) return;

  const groups = ieApi.getGroups();

  if (!ieExportDraft.length) {
    list.innerHTML = '<p class="ie-empty">Шаблонов нет. Можно экспортировать только настройки.</p>';
    ieUpdateExportSubmitState();
    return;
  }

  list.innerHTML = ieExportDraft.map((item, index) => `
    <div class="ie-row" data-index="${index}">
      <label class="ie-row-check">
        <input type="checkbox" class="ie-export-select" data-index="${index}" ${item.selected ? 'checked' : ''}>
      </label>
      <div class="ie-row-body">
        <div class="ie-row-line">
          <input type="text" class="ie-field ie-name" data-index="${index}" value="${ieEscapeAttr(item.name)}" maxlength="100" placeholder="Название">
          <select class="ie-field ie-group" data-index="${index}">${ieBuildGroupOptions(groups, item.group)}</select>
          ${ieIsSafeTemplateImage(item.image) ? '<span class="ie-badge">с картинкой</span>' : ''}
        </div>
        <textarea class="ie-field ie-body" data-index="${index}" rows="3" placeholder="Текст шаблона">${ieEscapeTextarea(item.body)}</textarea>
      </div>
    </div>
  `).join('');

  list.querySelectorAll('.ie-export-select').forEach((el) => {
    el.addEventListener('change', (e) => {
      const idx = parseInt(e.target.dataset.index, 10);
      ieExportDraft[idx].selected = e.target.checked;
      ieUpdateExportSubmitState();
    });
  });

  list.querySelectorAll('.ie-name').forEach((el) => {
    el.addEventListener('input', (e) => {
      ieExportDraft[parseInt(e.target.dataset.index, 10)].name = e.target.value;
    });
  });

  list.querySelectorAll('.ie-group').forEach((el) => {
    el.addEventListener('change', (e) => {
      ieExportDraft[parseInt(e.target.dataset.index, 10)].group = e.target.value;
    });
  });

  list.querySelectorAll('.ie-body').forEach((el) => {
    el.addEventListener('input', (e) => {
      ieExportDraft[parseInt(e.target.dataset.index, 10)].body = e.target.value;
    });
  });

  ieUpdateExportSubmitState();
}

function ieInitExportPanel() {
  ieExportDraft = ieApi.getTemplates().map((t) => ({
    sourceId: t.id,
    selected: true,
    name: t.name,
    group: t.group || '',
    body: t.body,
    image: ieIsSafeTemplateImage(t.image) ? t.image : '',
    imageName: ieIsSafeTemplateImage(t.image) ? ieSafeImageName(t.imageName) : ''
  }));

  const includeGroups = document.getElementById('exportIncludeGroups');
  const includeSettings = document.getElementById('exportIncludeSettings');
  if (includeGroups) includeGroups.checked = true;
  if (includeSettings) includeSettings.checked = false;

  ieRenderExportList();
  ieApi.trackEvent('popup_export_open');
}

function ieHandleExportSubmit() {
  if (!ieCanExport()) return;

  const includeGroups = document.getElementById('exportIncludeGroups')?.checked ?? true;
  const includeSettings = document.getElementById('exportIncludeSettings')?.checked ?? false;

  const payload = ieBuildExportPayload(ieExportDraft, { includeGroups, includeSettings });
  const templateCount = payload.templates.length;

  if (!templateCount && !includeSettings) {
    alert('Выберите шаблоны или включите экспорт настроек');
    return;
  }

  for (const t of payload.templates) {
    if (t.body.length > IE_MAX_BODY_LENGTH) {
      alert(`Шаблон «${t.name}» слишком длинный (макс. ${IE_MAX_BODY_LENGTH} символов)`);
      return;
    }
  }

  const exportJson = JSON.stringify(payload, null, 2);
  if (exportJson.length > IE_MAX_FILE_SIZE) {
    alert(`Файл больше ${ieMaxFileLabel()}: такой объём не импортируется. Снимите часть шаблонов с картинками.`);
    return;
  }

  ieDownloadJson(payload);
  ieApi.trackEvent('popup_export_done');
  if (typeof ieApi.showStatus === 'function') {
    ieApi.showStatus('Файл скачан');
  }
}

// ==================== ИМПОРТ ====================

function ieParseImportFile(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return { error: 'Не удалось прочитать файл. Убедитесь, что это JSON.' };
  }

  if (!data || typeof data !== 'object') {
    return { error: 'Файл не содержит данных.' };
  }

  if (data.format !== IE_EXPORT_FORMAT) {
    return { error: 'Неподдерживаемый формат файла. Ожидается резервная копия 2TSL toolbox.' };
  }

  if (data.version !== IE_EXPORT_VERSION) {
    return { error: `Неподдерживаемая версия файла (${data.version}). Обновите расширение.` };
  }

  const templates = Array.isArray(data.templates) ? data.templates : [];
  const hasSettings = data.settings && typeof data.settings === 'object';

  if (!templates.length && !hasSettings) {
    return { error: 'Файл не содержит шаблонов и настроек.' };
  }

  const normalizedTemplates = templates.map((t, index) => {
    const name = String(t?.name || '').trim();
    const body = String(t?.body ?? '').trim();
    const group = String(t?.group || '').trim();
    const picture = ieReadTemplateImage(t);
    return {
      index,
      selected: Boolean(name && body),
      name,
      body,
      group,
      image: picture.image,
      imageName: picture.imageName,
      imageDropped: Boolean(picture.imageDropped),
      invalid: !name || !body
    };
  });

  return {
    data,
    templates: normalizedTemplates,
    settings: hasSettings ? ieSanitizeSettings(data.settings) : null,
    fileGroups: Array.isArray(data.groups) ? data.groups.filter(Boolean) : []
  };
}

function ieDiffSettings(current, incoming) {
  const diffs = [];
  IE_SETTINGS_KEYS.forEach((key) => {
    if (incoming[key] === undefined) return;
    const curVal = current[key];
    const newVal = incoming[key];
    const same = JSON.stringify(curVal) === JSON.stringify(newVal);
    if (!same) {
      diffs.push({
        key,
        label: IE_SETTINGS_LABELS[key] || key,
        from: ieFormatSettingValue(key, curVal),
        to: ieFormatSettingValue(key, newVal)
      });
    }
  });
  return diffs;
}

function ieCanImport() {
  if (!ieImportPreview) return false;
  const hasTemplates = ieImportPreview.templates.some((t) => t.selected && !t.invalid);
  const applySettings = document.getElementById('importApplySettings')?.checked;
  return hasTemplates || (applySettings && ieImportPreview.settings);
}

function ieUpdateImportSubmitState() {
  const btn = document.getElementById('importSubmitBtn');
  if (btn) btn.disabled = !ieCanImport();
}

function ieRenderImportSettingsBlock() {
  const block = document.getElementById('importSettingsBlock');
  const diffList = document.getElementById('importSettingsDiff');
  const applyCheckbox = document.getElementById('importApplySettings');
  if (!block || !ieImportPreview) return;

  if (!ieImportPreview.settings) {
    block.style.display = 'none';
    if (applyCheckbox) applyCheckbox.checked = false;
    return;
  }

  block.style.display = 'block';
  const diffs = ieDiffSettings(ieApi.getSettings(), ieImportPreview.settings);

  if (diffList) {
    if (!diffs.length) {
      diffList.innerHTML = '<p class="ie-hint">Настройки в файле совпадают с текущими.</p>';
    } else {
      diffList.innerHTML = diffs.map((d) => `
        <div class="ie-diff-item">
          <span class="ie-diff-label">${ieApi.escapeHtml(d.label)}</span>
          <span class="ie-diff-values">${ieApi.escapeHtml(d.from)} → ${ieApi.escapeHtml(d.to)}</span>
        </div>
      `).join('');
    }
  }

  if (applyCheckbox) applyCheckbox.checked = false;
}

function ieRenderImportList() {
  const list = document.getElementById('importTemplatesList');
  const meta = document.getElementById('importFileMeta');
  if (!list || !ieImportPreview) return;

  const userGroups = ieApi.getGroups();
  const existingNames = new Set(ieApi.getTemplates().map((t) => t.name.trim().toLowerCase()));

  if (meta) {
    const parts = [];
    if (ieImportPreview.templates.length) {
      parts.push(`Шаблонов: ${ieImportPreview.templates.length}`);
    }
    if (ieImportPreview.settings) parts.push('Настройки: есть');
    meta.textContent = parts.join(' · ') || '—';
  }

  if (!ieImportPreview.templates.length) {
    list.innerHTML = '<p class="ie-empty">В файле нет шаблонов. Можно импортировать только настройки.</p>';
    ieUpdateImportSubmitState();
    return;
  }

  list.innerHTML = ieImportPreview.templates.map((item) => {
    const duplicate = item.name && existingNames.has(item.name.toLowerCase());
    const invalidNote = item.invalid ? '<span class="ie-badge ie-badge-warn">неполный</span>' : '';
    const dupNote = duplicate ? '<span class="ie-badge">имя уже есть</span>' : '';
    const imageNote = item.image
      ? '<span class="ie-badge">с картинкой</span>'
      : (item.imageDropped ? '<span class="ie-badge ie-badge-warn">картинка не перенесена</span>' : '');
    return `
      <div class="ie-row ${item.invalid ? 'ie-row-invalid' : ''}" data-index="${item.index}">
        <label class="ie-row-check">
          <input type="checkbox" class="ie-import-select" data-index="${item.index}"
            ${item.selected && !item.invalid ? 'checked' : ''} ${item.invalid ? 'disabled' : ''}>
        </label>
        <div class="ie-row-body">
          <div class="ie-row-line">
            <input type="text" class="ie-field ie-name" data-index="${item.index}"
              value="${ieEscapeAttr(item.name)}" maxlength="100" placeholder="Название" ${item.invalid ? 'disabled' : ''}>
            <select class="ie-field ie-group" data-index="${item.index}" ${item.invalid ? 'disabled' : ''}>
              ${ieBuildGroupOptions(userGroups, item.group)}
            </select>
            ${invalidNote}${dupNote}${imageNote}
          </div>
          <textarea class="ie-field ie-body" data-index="${item.index}" rows="3"
            placeholder="Текст шаблона" ${item.invalid ? 'disabled' : ''}>${ieEscapeTextarea(item.body)}</textarea>
        </div>
      </div>
    `;
  }).join('');

  list.querySelectorAll('.ie-import-select').forEach((el) => {
    el.addEventListener('change', (e) => {
      const idx = parseInt(e.target.dataset.index, 10);
      const item = ieImportPreview.templates.find((t) => t.index === idx);
      if (item) item.selected = e.target.checked;
      ieUpdateImportSubmitState();
    });
  });

  list.querySelectorAll('.ie-name').forEach((el) => {
    el.addEventListener('input', (e) => {
      const idx = parseInt(e.target.dataset.index, 10);
      const item = ieImportPreview.templates.find((t) => t.index === idx);
      if (item) item.name = e.target.value;
    });
  });

  list.querySelectorAll('.ie-group').forEach((el) => {
    el.addEventListener('change', (e) => {
      const idx = parseInt(e.target.dataset.index, 10);
      const item = ieImportPreview.templates.find((t) => t.index === idx);
      if (item) item.group = e.target.value;
    });
  });

  list.querySelectorAll('.ie-body').forEach((el) => {
    el.addEventListener('input', (e) => {
      const idx = parseInt(e.target.dataset.index, 10);
      const item = ieImportPreview.templates.find((t) => t.index === idx);
      if (item) item.body = e.target.value;
    });
  });

  ieUpdateImportSubmitState();
}

function ieShowImportPreview(parsed, fileName) {
  const pickBlock = document.getElementById('importPickBlock');
  const previewBlock = document.getElementById('importPreviewBlock');
  const title = document.getElementById('importModalFileName');

  ieImportPreview = {
    fileName: fileName || 'файл',
    templates: parsed.templates,
    settings: parsed.settings,
    fileGroups: parsed.fileGroups
  };

  if (title) title.textContent = ieImportPreview.fileName;

  const bulkGroup = document.getElementById('importBulkGroup');
  if (bulkGroup) {
    bulkGroup.innerHTML = ieBuildGroupOptions(ieApi.getGroups(), '');
  }

  if (pickBlock) pickBlock.classList.add('hidden');
  if (previewBlock) previewBlock.classList.add('visible');

  ieRenderImportSettingsBlock();
  ieRenderImportList();
  ieApi.trackEvent('popup_import_open');
}

function ieResetImportPanel() {
  ieImportPreview = null;
  const pickBlock = document.getElementById('importPickBlock');
  const previewBlock = document.getElementById('importPreviewBlock');
  if (pickBlock) pickBlock.classList.remove('hidden');
  if (previewBlock) previewBlock.classList.remove('visible');
}

function ieApplyImport() {
  if (!ieCanImport() || !ieImportPreview) return;

  const applySettings = document.getElementById('importApplySettings')?.checked;
  const selectedTemplates = ieImportPreview.templates.filter((t) => t.selected && !t.invalid);

  for (const t of selectedTemplates) {
    const name = t.name.trim();
    const body = t.body.trim();
    if (!name || !body) {
      alert('У выбранных шаблонов должны быть название и текст');
      return;
    }
    if (body.length > IE_MAX_BODY_LENGTH) {
      alert(`Шаблон «${name}» слишком длинный`);
      return;
    }
  }

  const incomingSettings = ieImportPreview.settings;

  if (applySettings && incomingSettings) {
    const confirmed = confirm(
      'Применить настройки из файла? Текущие настройки расширения будут изменены.'
    );
    if (!confirmed) return;
  }

  let importedCount = 0;
  const newTemplates = [...ieApi.getTemplates()];
  const newGroups = [...ieApi.getGroups()];

  selectedTemplates.forEach((t) => {
    const group = t.group.trim();
    if (group && !newGroups.includes(group)) {
      newGroups.push(group);
    }
    const record = {
      id: ieApi.generateId(),
      name: t.name.trim(),
      group,
      body: t.body.trim()
    };
    if (ieIsSafeTemplateImage(t.image)) {
      record.image = t.image;
      record.imageName = ieSafeImageName(t.imageName);
    }
    newTemplates.push(record);
    importedCount += 1;
  });

  ieApi.setTemplates(newTemplates);
  ieApi.setGroups(newGroups);
  ieApi.saveTemplates();
  ieApi.saveGroups();

  if (applySettings && incomingSettings) {
    ieApi.applySettingsPatch(incomingSettings);
    ieApi.trackEvent('popup_import_settings_confirmed');
  }

  ieApi.refreshUiAfterImport();
  ieApi.trackEvent('popup_import_done');

  const parts = [];
  const droppedImages = selectedTemplates.filter((t) => t.imageDropped).length;
  if (importedCount) parts.push(`Импортировано шаблонов: ${importedCount}`);
  if (droppedImages) parts.push(`без картинки: ${droppedImages}`);
  if (applySettings && incomingSettings) parts.push('настройки применены');

  if (typeof ieApi.showStatus === 'function') {
    ieApi.showStatus(parts.join('. ') || 'Импорт завершён');
  } else if (parts.length) {
    alert(parts.join('. '));
  }

  ieResetImportPanel();
}

function ieHandleImportFile(file) {
  if (!file) return;

  if (file.size > IE_MAX_FILE_SIZE) {
    alert(`Файл слишком большой (максимум ${ieMaxFileLabel()})`);
    ieApi.trackEvent('popup_import_error');
    return;
  }

  const reader = new FileReader();
  reader.onload = (e) => {
    const parsed = ieParseImportFile(e.target.result);
    if (parsed.error) {
      alert(parsed.error);
      ieApi.trackEvent('popup_import_error');
      return;
    }
    ieShowImportPreview(parsed, file.name);
  };
  reader.onerror = () => {
    alert('Не удалось прочитать файл');
    ieApi.trackEvent('popup_import_error');
  };
  reader.readAsText(file, 'UTF-8');
}

function ieTriggerImportFile() {
  const input = document.getElementById('importFileInput');
  if (input) {
    input.click();
    return;
  }
  if (!ieImportFileInput) {
    ieImportFileInput = document.createElement('input');
    ieImportFileInput.type = 'file';
    ieImportFileInput.accept = '.json,application/json';
    ieImportFileInput.style.display = 'none';
    ieImportFileInput.addEventListener('change', () => {
      const file = ieImportFileInput.files?.[0];
      ieImportFileInput.value = '';
      ieHandleImportFile(file);
    });
    document.body.appendChild(ieImportFileInput);
  }
  ieImportFileInput.click();
}

// ==================== ИНИЦИАЛИЗАЦИЯ ====================

function bindImportExportControls() {
  document.getElementById('exportSubmitBtn')?.addEventListener('click', ieHandleExportSubmit);

  document.getElementById('exportSelectAll')?.addEventListener('click', () => {
    ieExportDraft.forEach((item) => { item.selected = true; });
    ieRenderExportList();
  });

  document.getElementById('exportDeselectAll')?.addEventListener('click', () => {
    ieExportDraft.forEach((item) => { item.selected = false; });
    ieRenderExportList();
  });

  document.getElementById('exportIncludeSettings')?.addEventListener('change', ieUpdateExportSubmitState);

  document.getElementById('importSubmitBtn')?.addEventListener('click', ieApplyImport);

  document.getElementById('importSelectAll')?.addEventListener('click', () => {
    if (!ieImportPreview) return;
    ieImportPreview.templates.forEach((t) => {
      if (!t.invalid) t.selected = true;
    });
    ieRenderImportList();
  });

  document.getElementById('importDeselectAll')?.addEventListener('click', () => {
    if (!ieImportPreview) return;
    ieImportPreview.templates.forEach((t) => { t.selected = false; });
    ieRenderImportList();
  });

  document.getElementById('importApplyBulkGroup')?.addEventListener('click', () => {
    if (!ieImportPreview) return;
    const group = document.getElementById('importBulkGroup')?.value ?? '';
    ieImportPreview.templates.forEach((t) => {
      if (t.selected && !t.invalid) t.group = group;
    });
    ieRenderImportList();
  });

  document.getElementById('importApplySettings')?.addEventListener('change', ieUpdateImportSubmitState);

  document.getElementById('importPickFileBtn')?.addEventListener('click', ieTriggerImportFile);
  document.getElementById('importPickAnotherBtn')?.addEventListener('click', () => {
    ieResetImportPanel();
    ieTriggerImportFile();
  });

  const fileInput = document.getElementById('importFileInput');
  if (fileInput) {
    fileInput.addEventListener('change', () => {
      const file = fileInput.files?.[0];
      fileInput.value = '';
      ieHandleImportFile(file);
    });
  }

  document.getElementById('cloudExportBtn')?.addEventListener('click', ieHandleCloudExport);
  document.getElementById('cloudImportBtn')?.addEventListener('click', ieHandleCloudImport);

  document.getElementById('cloudTokenCopyBtn')?.addEventListener('click', () => {
    const token = document.getElementById('cloudTokenValue')?.textContent;
    if (!token) return;
    navigator.clipboard.writeText(token).catch(() => {
      prompt('Скопируйте токен:', token);
    });
  });

  document.getElementById('cloudImportTokenInput')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') ieHandleCloudImport();
  });
}

function ieCloudMessage(action, data = {}) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ action, ...data }, (response) => {
      if (chrome.runtime.lastError) {
        resolve({ success: false, message: 'Не удалось связаться с расширением' });
        return;
      }
      resolve(response || { success: false });
    });
  });
}

function ieUpdateCloudTokenDisplay(token, expiresAt) {
  const display = document.getElementById('cloudTokenDisplay');
  const valueEl = document.getElementById('cloudTokenValue');
  const expiryEl = document.getElementById('cloudTokenExpiry');
  if (!display || !valueEl) return;

  if (!token) {
    display.style.display = 'none';
    if (expiryEl) expiryEl.style.display = 'none';
    return;
  }

  valueEl.textContent = token;
  display.style.display = 'flex';
  if (expiryEl && expiresAt) {
    const d = new Date(expiresAt);
    expiryEl.textContent = `Использовать до: ${d.toLocaleDateString('ru-RU')} (продлевается при использовании)`;
    expiryEl.style.display = 'block';
  }
}

async function ieRefreshCloudGates() {
  const result = await ieCloudMessage('cloudCheckEligibility');
  const eligible = !!result.eligible;

  ['cloudExportGate', 'cloudImportGate'].forEach((id) => {
    const gate = document.getElementById(id);
    if (!gate) return;
    gate.hidden = eligible;
    if (!eligible) gate.textContent = result.message || 'Облачный обмен шаблонов сейчас недоступен. Попробуйте позже или используйте импорт из файла.';
  });

  const exportBtn = document.getElementById('cloudExportBtn');
  const importBtn = document.getElementById('cloudImportBtn');
  const tokenInput = document.getElementById('cloudImportTokenInput');
  if (exportBtn) exportBtn.disabled = !eligible;
  if (importBtn) importBtn.disabled = !eligible;
  if (tokenInput) tokenInput.disabled = !eligible;

  if (eligible) {
    if (result.token) ieUpdateCloudTokenDisplay(result.token, result.expiresAt);
    else {
      chrome.storage.local.get(['contributorState'], (r) => {
        const cs = r.contributorState || {};
        ieUpdateCloudTokenDisplay(cs.lastCloudToken, cs.lastCloudTokenExpiresAt);
      });
    }
  }
}

function ieParseCloudImportResponse(result) {
  const templates = (result.templates || []).map((t, index) => {
    const name = String(t?.name || '').trim();
    const body = String(t?.body ?? '').trim();
    const group = String(t?.group || '').trim();
    return {
      index,
      selected: Boolean(name && body),
      name,
      body,
      group,
      invalid: !name || !body
    };
  });

  return {
    templates,
    settings: null,
    fileGroups: Array.isArray(result.groups) ? result.groups.filter(Boolean) : []
  };
}

async function ieHandleCloudExport() {
  const includeGroups = document.getElementById('exportIncludeGroups')?.checked ?? true;
  const selected = ieTemplatesForCloud(ieExportDraft);
  if (!selected.length) {
    alert('Выберите хотя бы один шаблон');
    return;
  }

  const btn = document.getElementById('cloudExportBtn');
  if (btn) btn.disabled = true;

  const result = await ieCloudMessage('cloudExport', { templates: selected, includeGroups });

  if (btn) btn.disabled = false;

  if (!result.success || !result.token) {
    await ieRefreshCloudGates();
    alert(result.message || 'Не удалось создать токен');
    return;
  }

  ieUpdateCloudTokenDisplay(result.token, result.expiresAt);
  if (typeof ieApi.showStatus === 'function') {
    ieApi.showStatus('Токен создан. Передайте его коллеге в личном чате.');
  }
}

async function ieHandleCloudImport() {
  const input = document.getElementById('cloudImportTokenInput');
  const token = input?.value?.trim();
  if (!token) {
    alert('Введите токен');
    return;
  }

  const btn = document.getElementById('cloudImportBtn');
  if (btn) btn.disabled = true;

  const result = await ieCloudMessage('cloudImport', { token });

  if (btn) btn.disabled = false;

  if (!result.success || !result.templates) {
    await ieRefreshCloudGates();
    alert(result.message || 'Не удалось загрузить шаблоны');
    return;
  }

  const parsed = ieParseCloudImportResponse(result);
  ieShowImportPreview(parsed, `Токен ${token.toUpperCase()}`);
}

function initImportExportPage(api) {
  ieApi = api;
  bindImportExportControls();
  ieInitExportPanel();
  ieResetImportPanel();
  ieRefreshCloudGates();
}

function openImportExportWindow(tab) {
  chrome.windows.create({
    url: chrome.runtime.getURL(`import-export.html?tab=${tab}`),
    type: 'popup',
    width: 620,
    height: 820,
    focused: true
  });
}

function initImportExportPopup() {
  document.getElementById('openBackupBtn')?.addEventListener('click', () => {
    openImportExportWindow('export');
  });
}