// ==================== АНАЛИТИКА ====================
function trackEvent(event) {
  try {
    chrome.runtime.sendMessage({ action: 'trackEvent', event });
  } catch (e) { /* service worker недоступен */ }
}

const POPUP_TAB_EVENTS = {
  templates: 'popup_tab_templates',
  tickets: 'popup_tab_tickets',
  reminders: 'popup_tab_reminders',
  settings: 'popup_tab_settings'
};

const POPUP_TABS = ['templates', 'tickets', 'reminders', 'settings'];

const BASE_LAYOUT = {
  width: 450,
  height: 450,
  fontSize: 14,
  padding: 16
};

const RESIZE_SNAP = 8;
const MAX_HEIGHT_BUFFER = 45;
const MAX_WIDTH_BUFFER = 45;

const DEFAULT_TAB_SIZE = { width: BASE_LAYOUT.width, height: BASE_LAYOUT.height };
const TAB_SIZE_MIN = { width: 240, height: 300 };
const TAB_SIZE_MAX = { width: 800, height: 600 };

let cachedMinPopupWidth = 0;
let cachedMaxPopupWidth = 0;
let cachedMaxPopupHeight = 0;
let lastAppliedTabSize = { width: 0, height: 0 };

const DEFAULT_POPUP_LAYOUT_SCALE = {
  fontSize: 100,
  padding: 100
};

const LAYOUT_SCALE_STEP = 10;
const LAYOUT_SCALE_MIN = 50;
const LAYOUT_SCALE_MAX = 200;

const LAYOUT_SCALE_CONTROLS = [
  { key: 'fontSize', valId: 'valScaleFontSize' },
  { key: 'padding', valId: 'valScalePadding' }
];

const POPUP_PRESETS = {
  compact: { fontSize: 93, padding: 75 },
  normal:  { ...DEFAULT_POPUP_LAYOUT_SCALE },
  large:   { fontSize: 107, padding: 113 }
};

// ==================== ИКОНКИ ====================
function getIconUrl(iconName) {
  const isDark = settings.darkMode;
  const suffix = isDark ? '_white' : '';
  return chrome.runtime.getURL(`icons/${iconName}${suffix}.png`);
}

function updateIcons() {
  const icons = document.querySelectorAll('[data-icon]');
  
  icons.forEach(icon => {
    const iconName = icon.dataset.icon;
    icon.src = getIconUrl(iconName);
  });
}

// ==================== ХЕЛПЕРЫ ====================
const pad2 = (n) => String(n).padStart(2, "0");
const getTodayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
};
const getTimeStr = () => {
  const d = new Date();
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
};

// ==================== ХРАНИЛИЩЕ ====================
let templates = [];
let groups = [];
let templateImageDraft = null;
let templateImageBusy = false;
let templateImageRequest = 0;
let settings = {
  omnichatTemplates: true,
  ttmButton: true,
  accountingPanel: true,
  grafanaSSH: true,
  epdMacYear: true,
  epdSwitchModel: true,
  epdMacros: true,
  epdMacroPicking: false,
  epdMacroBlocks: [],
  epdMacroTarget: 'off',
  epdMacroInternet: [],
  epdMacroTv: [],
  reminder: true,
  ttmOnyma: true,
  ttmSipal: true,
  ttmCommentBuilder: true,
  ttmCommentBuilderAutofill: true,
  ttmCommentBuilderSnippets: true,
  ttmQuickAccounting: true,
  ttmAgoTags: true,
  ttmAgoAutoTime: true,
  ttmAgoDelayMinutes: 120,
  ttmAgoNotHomeTime: true,
  ttmPickupAuto: true,
  ttmPickupCommentText: 'Принята в работу',
  omnichatTTMLinks: true,
  omnichatScrollToAppeal: true,
  openTabAdjacent: false,
  darkMode: false,
  argusDarkTheme: false,
  axirosDarkTheme: false,
  systemsDarkPalette: 'slate',
  analyticsEnabled: true,
  popupLayoutScale: null,
  popupTabSizes: null,
  popupUnifiedTabSize: false,
  templateReorderMode: 'buttons',
  autoResetShift: false,
  autoResetShiftTime: '03:00'
};
let savedFormData = {
  region: '',
  fio: ''
};
let currentFilter = "";
let lastActiveTab = "templates";
let activeWorkingDate = getTodayStr();

// ==================== ЭЛЕМЕНТЫ DOM ====================
const templatesList = document.getElementById('templatesList');
const addTemplateBtn = document.getElementById('addTemplateBtn');
const modalOverlay = document.getElementById('modalOverlay');
const modalTitle = document.getElementById('modalTitle');
const templateForm = document.getElementById('templateForm');
const templateId = document.getElementById('templateId');
const templateName = document.getElementById('templateName');
const templateGroup = document.getElementById('templateGroup');
const templateText = document.getElementById('templateText');
const templateImageInput = document.getElementById('templateImageInput');
const templateImageEmpty = document.getElementById('templateImageEmpty');
const templateImageSet = document.getElementById('templateImageSet');
const templateImagePick = document.getElementById('templateImagePick');
const templateImageReplace = document.getElementById('templateImageReplace');
const templateImageRemove = document.getElementById('templateImageRemove');
const templateImageView = document.getElementById('templateImageView');
const templateImageStatus = document.getElementById('templateImageStatus');
const templateImagePreview = document.getElementById('templateImagePreview');
const templateImagePreviewImg = document.getElementById('templateImagePreviewImg');
const closeModalBtn = document.getElementById('closeModalBtn');
const cancelBtn = document.getElementById('cancelBtn');
const groupFilter = document.getElementById('groupFilter');
const groupsModalOverlay = document.getElementById('groupsModalOverlay');
const closeGroupsModalBtn = document.getElementById('closeGroupsModalBtn');
const closeGroupsModalBtn2 = document.getElementById('closeGroupsModalBtn2');
const groupsList = document.getElementById('groupsList');
const newGroupName = document.getElementById('newGroupName');
const addGroupBtn = document.getElementById('addGroupBtn');

// Настройки
const settingOmnichatTemplates = document.getElementById('settingOmnichatTemplates');
const settingOmnichatTTMLinks = document.getElementById('settingOmnichatTTMLinks');
const settingOmnichatScrollToAppeal = document.getElementById('settingOmnichatScrollToAppeal');
const settingOpenTabAdjacent = document.getElementById('settingOpenTabAdjacent');
const settingTTMButton = document.getElementById('settingTTMButton');
const settingAccountingPanel = document.getElementById('settingAccountingPanel');
const settingGrafanaSSH = document.getElementById('settingGrafanaSSH');
const settingEpdMacYear = document.getElementById('settingEpdMacYear');
const settingEpdSwitchModel = document.getElementById('settingEpdSwitchModel');
const settingEpdMacros = document.getElementById('settingEpdMacros');
const epdMacroDetails = document.getElementById('epdMacroDetails');
const settingEpdMacroPick = document.getElementById('settingEpdMacroPick');
const epdMacroList = document.getElementById('epdMacroList');
const epdMacroFold = document.getElementById('epdMacroFold');
let epdMacroListOpen = false;
const settingReminder = document.getElementById('settingReminder');
const settingTTMOnyma = document.getElementById('settingTTMOnyma');
const settingTTMSipal = document.getElementById('settingTTMSipal');
const settingTTMCommentBuilder = document.getElementById('settingTTMCommentBuilder');
const settingTTMCommentBuilderAutofill = document.getElementById('settingTTMCommentBuilderAutofill');
const settingTTMCommentBuilderAutofillRow = document.getElementById('settingTTMCommentBuilderAutofillRow');
const settingTTMCommentBuilderSnippets = document.getElementById('settingTTMCommentBuilderSnippets');
const settingTTMCommentBuilderSnippetsRow = document.getElementById('settingTTMCommentBuilderSnippetsRow');
const settingTtmAgoTags = document.getElementById('settingTtmAgoTags');
const settingTtmAgoAutoTime = document.getElementById('settingTtmAgoAutoTime');
const settingTtmAgoDelay = document.getElementById('settingTtmAgoDelayMinutes');
const settingTtmAgoDelayRow = document.getElementById('settingTtmAgoDelayRow');
const settingTtmAgoNotHomeTime = document.getElementById('settingTtmAgoNotHomeTime');
const settingTtmPickupAuto = document.getElementById('settingTtmPickupAuto');
const settingTtmPickupCommentText = document.getElementById('settingTtmPickupCommentText');
const settingTtmPickupTextRow = document.getElementById('settingTtmPickupTextRow');
const settingTtmQuickAccounting = document.getElementById('settingTtmQuickAccounting');
const settingDarkMode = document.getElementById('settingDarkMode');
const settingArgusDarkTheme = document.getElementById('settingArgusDarkTheme');
const settingAxirosDarkTheme = document.getElementById('settingAxirosDarkTheme');
const settingSystemsDarkPalette = document.getElementById('settingSystemsDarkPalette');
const systemsPaletteSettingRow = document.getElementById('systemsPaletteSettingRow');
const settingPopupPreset = document.getElementById('settingPopupPreset');
const resetPopupLayoutBtn = document.getElementById('resetPopupLayout');
const toggleLayoutAdvancedBtn = document.getElementById('toggleLayoutAdvanced');
const layoutAdvancedEl = document.getElementById('layoutAdvanced');
const settingPopupUnifiedTabSize = document.getElementById('settingPopupUnifiedTabSize');
const settingTemplateReorderMode = document.getElementById('settingTemplateReorderMode');
const layoutSizeHintEl = document.getElementById('layoutSizeHint');
const popupResizeHandle = document.getElementById('popupResizeHandle');
const popupResizeGhost = document.getElementById('popupResizeGhost');
const settingAnalytics = document.getElementById('settingAnalytics');
const savedRegion = document.getElementById('savedRegion');
const savedFIO = document.getElementById('savedFIO');
const clearSavedDataBtn = document.getElementById('clearSavedData');
const toggleAssistantStatsBtn = document.getElementById('toggleAssistantStats');
const assistantStatsEl = document.getElementById('assistantStats');
const assistantStatsRange = document.getElementById('assistantStatsRange');
const assistantStatsTotal = document.getElementById('assistantStatsTotal');
const assistantStatsList = document.getElementById('assistantStatsList');

const ASSISTANT_FORM_SUBMITS_KEY = 'assistantFormSubmits';
const ASSISTANT_FORM_SUBMIT_KEEP_MS = 90 * 24 * 60 * 60 * 1000;
const ASSISTANT_STATS_RANGE_LABEL = {
  3: '3 дня',
  7: '7 дней',
  14: '14 дней',
  30: '30 дней'
};

// Автосброс статистики
const settingAutoResetShift = document.getElementById('settingAutoResetShift');
const autoResetStatus = document.getElementById('autoResetStatus');
const autoResetTimeInput = document.getElementById('autoResetTimeInput');

// Напоминалка
const remindersList = document.getElementById('remindersList');

// Учёт заявок
const ticketEls = {
  currentDate: document.getElementById("currentDate"),
  ticketNumber: document.getElementById("ticketNumber"),
  ticketComment: document.getElementById("ticketComment"),
  workHours: document.getElementById("workHours"),
  workMinutes: document.getElementById("workMinutes"),
  addClosed: document.getElementById("addClosed"),
  addField: document.getElementById("addField"),
  removeLast: document.getElementById("removeLast"),
  countClosed: document.getElementById("countClosed"),
  countField: document.getElementById("countField"),
  countTotal: document.getElementById("countTotal"),
  entries: document.getElementById("entries"),
  finishDay: document.getElementById("finishDay"),
  startNewDay: document.getElementById("startNewDay"),
  copyReport: document.getElementById('copyReport'),
  performance: document.getElementById("performance"),
  closurePercent: document.getElementById("closurePercent")
};

// ==================== ОФОРМЛЕНИЕ POPUP ====================
function clampScale(value) {
  return Math.min(LAYOUT_SCALE_MAX, Math.max(LAYOUT_SCALE_MIN, value));
}

function migratePopupLayout() {
  if (!settings.popupLayoutScale || typeof settings.popupLayoutScale !== 'object') {
    if (settings.popupLayout && typeof settings.popupLayout === 'object') {
      const legacy = settings.popupLayout;
      settings.popupLayoutScale = {
        fontSize: clampScale(Math.round((legacy.fontSize / BASE_LAYOUT.fontSize) * 100)),
        padding: clampScale(Math.round((legacy.padding / BASE_LAYOUT.padding) * 100))
      };
      migrateLegacyTabSizes(legacy.width, legacy.minHeight);
      delete settings.popupLayout;
    } else if (settings.popupSize && POPUP_PRESETS[settings.popupSize]) {
      settings.popupLayoutScale = { ...POPUP_PRESETS[settings.popupSize] };
      delete settings.popupSize;
    } else {
      settings.popupLayoutScale = { ...DEFAULT_POPUP_LAYOUT_SCALE };
    }
  }

  const scale = settings.popupLayoutScale;
  if (scale.width !== undefined || scale.minHeight !== undefined || scale.autoHeight !== undefined) {
    migrateLegacyTabSizes(
      scale.width !== undefined ? scaleToPx(BASE_LAYOUT.width, scale.width) : undefined,
      scale.minHeight !== undefined ? scaleToPx(BASE_LAYOUT.height, scale.minHeight) : undefined
    );
    delete scale.width;
    delete scale.minHeight;
    delete scale.autoHeight;
  }

  delete scale.templatesMaxHeight;
  delete scale.templatesMinHeight;
  delete scale.listMaxHeight;
  delete scale.remindersMaxHeight;
}

function migrateLegacyTabSizes(widthPx, heightPx) {
  ensurePopupTabSizes();
  const size = {
    width: widthPx || DEFAULT_TAB_SIZE.width,
    height: heightPx || DEFAULT_TAB_SIZE.height
  };
  POPUP_TABS.forEach((tab) => {
    if (!settings.popupTabSizes[tab]) {
      settings.popupTabSizes[tab] = { ...size };
    }
  });
}

function ensurePopupTabSizes() {
  if (!settings.popupTabSizes || typeof settings.popupTabSizes !== 'object') {
    settings.popupTabSizes = {};
  }
  POPUP_TABS.forEach((tab) => {
    if (!settings.popupTabSizes[tab]) {
      settings.popupTabSizes[tab] = { ...DEFAULT_TAB_SIZE };
    }
  });
}

function migrateCrushedTabSizes() {
  const crushedThreshold = TAB_SIZE_MIN.width + 16;
  let changed = false;
  ensurePopupTabSizes();
  POPUP_TABS.forEach((tab) => {
    const size = settings.popupTabSizes[tab];
    if (size.width <= crushedThreshold) {
      size.width = DEFAULT_TAB_SIZE.width;
      if (size.height < DEFAULT_TAB_SIZE.height) {
        size.height = DEFAULT_TAB_SIZE.height;
      }
      changed = true;
    }
  });
  if (changed) saveSettings();
}

function clampTabDimension(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function measureMinPopupWidth() {
  const bar = document.querySelector('.tabs');
  if (!bar) return TAB_SIZE_MIN.width;

  const tabs = [...bar.querySelectorAll('.tab')];
  const layout = getPopupLayout();
  const padding = layout.padding * 2;
  const prevWidth = bar.style.width;

  bar.classList.add('tabs--measure-nowrap');
  const nowrapWidth = bar.scrollWidth + padding + 4;
  bar.classList.remove('tabs--measure-nowrap');

  let low = TAB_SIZE_MIN.width;
  let high = Math.min(Math.max(nowrapWidth, TAB_SIZE_MIN.width), TAB_SIZE_MAX.width);
  let best = high;

  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    bar.style.width = `${mid - padding}px`;
    void bar.offsetHeight;
    const tabsFit = tabs.every((tab) => tab.scrollWidth <= tab.clientWidth + 1);
    if (tabsFit) {
      best = mid;
      high = mid - 1;
    } else {
      low = mid + 1;
    }
  }

  bar.style.width = prevWidth;
  return Math.max(TAB_SIZE_MIN.width, best);
}

function refreshMinPopupWidth() {
  cachedMinPopupWidth = measureMinPopupWidth();
  return cachedMinPopupWidth;
}

function getMinPopupWidth() {
  if (!cachedMinPopupWidth) return refreshMinPopupWidth();
  return cachedMinPopupWidth;
}

function setProbeWindowSize(width, height) {
  const root = document.documentElement;
  const w = `${width}px`;
  const h = `${height}px`;
  root.style.setProperty('--popup-width', w);
  root.style.setProperty('--popup-height', h);
  root.style.width = w;
  root.style.height = h;
  root.style.overflow = 'hidden';
}

function detectMaxPopupHeight() {
  const root = document.documentElement;
  const prevW = root.style.getPropertyValue('--popup-width');
  const prevH = root.style.getPropertyValue('--popup-height');
  const prevInlineW = root.style.width;
  const prevInlineH = root.style.height;
  const width = root.clientWidth || DEFAULT_TAB_SIZE.width;
  let maxH = TAB_SIZE_MIN.height;

  hideResizeGhost();

  for (let h = TAB_SIZE_MIN.height; h <= TAB_SIZE_MAX.height + 50; h += 8) {
    setProbeWindowSize(width, h);
    void root.offsetHeight;
    if (root.clientHeight >= h - 2) {
      maxH = h;
    } else {
      break;
    }
  }

  if (prevW) root.style.setProperty('--popup-width', prevW);
  else root.style.removeProperty('--popup-width');
  if (prevH) root.style.setProperty('--popup-height', prevH);
  else root.style.removeProperty('--popup-height');
  root.style.width = prevInlineW;
  root.style.height = prevInlineH;
  cachedMaxPopupHeight = Math.max(TAB_SIZE_MIN.height, maxH - MAX_HEIGHT_BUFFER);
  return cachedMaxPopupHeight;
}

function detectMaxPopupWidth() {
  const root = document.documentElement;
  const prevW = root.style.getPropertyValue('--popup-width');
  const prevH = root.style.getPropertyValue('--popup-height');
  const prevInlineW = root.style.width;
  const prevInlineH = root.style.height;
  const height = cachedMaxPopupHeight || root.clientHeight || DEFAULT_TAB_SIZE.height;
  let maxW = TAB_SIZE_MIN.width;

  hideResizeGhost();

  for (let w = TAB_SIZE_MIN.width; w <= TAB_SIZE_MAX.width + 50; w += 8) {
    setProbeWindowSize(w, height);
    void root.offsetHeight;
    if (root.clientWidth >= w - 2) {
      maxW = w;
    } else {
      break;
    }
  }

  if (prevW) root.style.setProperty('--popup-width', prevW);
  else root.style.removeProperty('--popup-width');
  if (prevH) root.style.setProperty('--popup-height', prevH);
  else root.style.removeProperty('--popup-height');
  root.style.width = prevInlineW;
  root.style.height = prevInlineH;

  const buffered = maxW - MAX_WIDTH_BUFFER;
  cachedMaxPopupWidth = clampTabDimension(
    buffered,
    getMinPopupWidth(),
    TAB_SIZE_MAX.width - MAX_WIDTH_BUFFER
  );
  return cachedMaxPopupWidth;
}

function getMaxPopupWidth() {
  if (!cachedMaxPopupWidth) return detectMaxPopupWidth();
  return cachedMaxPopupWidth;
}

function getMaxPopupHeight() {
  if (!cachedMaxPopupHeight) return detectMaxPopupHeight();
  return cachedMaxPopupHeight;
}

function refreshPopupDimensionLimits() {
  refreshMinPopupWidth();
  detectMaxPopupHeight();
  detectMaxPopupWidth();
  enforceDimensionLimitsOnAllTabs();
}

function normalizeTabWidth(width) {
  return clampTabDimension(Math.round(width), getMinPopupWidth(), getMaxPopupWidth());
}

function snapResizeDimension(value) {
  return Math.round(value / RESIZE_SNAP) * RESIZE_SNAP;
}

function normalizeTabSize(size, { snap = false } = {}) {
  let width = size.width;
  let height = size.height;
  if (snap) {
    width = snapResizeDimension(width);
    height = snapResizeDimension(height);
  }
  return {
    width: normalizeTabWidth(width),
    height: clampTabDimension(Math.round(height), TAB_SIZE_MIN.height, getMaxPopupHeight())
  };
}

function getPopupTabSize(tabName) {
  ensurePopupTabSizes();
  const tab = POPUP_TABS.includes(tabName) ? tabName : 'templates';
  return { ...DEFAULT_TAB_SIZE, ...settings.popupTabSizes[tab] };
}

function isPopupUnifiedTabSize() {
  return settings.popupUnifiedTabSize === true;
}

function setAllPopupTabSizes(size, persist = true) {
  ensurePopupTabSizes();
  const normalized = normalizeTabSize(size);
  POPUP_TABS.forEach((tab) => {
    settings.popupTabSizes[tab] = { ...normalized };
  });
  if (persist) saveSettings();
}

function setPopupTabSize(tabName, size, persist = true) {
  if (isPopupUnifiedTabSize()) {
    setAllPopupTabSizes(size, persist);
    return;
  }
  ensurePopupTabSizes();
  const tab = POPUP_TABS.includes(tabName) ? tabName : 'templates';
  settings.popupTabSizes[tab] = normalizeTabSize(size);
  if (persist) saveSettings();
}

function getPopupLayoutScale() {
  migratePopupLayout();
  return { ...DEFAULT_POPUP_LAYOUT_SCALE, ...settings.popupLayoutScale };
}

function scaleToPx(base, percent) {
  return Math.round(base * percent / 100);
}

function getPopupLayout() {
  const scale = getPopupLayoutScale();
  return {
    fontSize: scaleToPx(BASE_LAYOUT.fontSize, scale.fontSize),
    padding: scaleToPx(BASE_LAYOUT.padding, scale.padding),
    fontScale: scale.fontSize / 100
  };
}

function applyPopupLayout() {
  const layout = getPopupLayout();
  const root = document.documentElement;

  root.style.setProperty('--font-scale', String(layout.fontScale));
  root.style.setProperty('--popup-font-size', `${layout.fontSize}px`);
  root.style.setProperty('--popup-padding', `${layout.padding}px`);

  migrateCrushedTabSizes();
  cachedMaxPopupWidth = 0;
  cachedMaxPopupHeight = 0;
  refreshPopupDimensionLimits();
  lastAppliedTabSize = { width: 0, height: 0 };
  applyTabSize(lastActiveTab);
}

function applyTabSize(tabName, sizeOverride = null) {
  const raw = sizeOverride || getPopupTabSize(tabName);
  const size = normalizeTabSize(raw);
  if (size.width === lastAppliedTabSize.width && size.height === lastAppliedTabSize.height) return;

  lastAppliedTabSize = { ...size };
  const root = document.documentElement;
  const w = `${size.width}px`;
  const h = `${size.height}px`;

  hideResizeGhost();
  root.style.setProperty('--popup-width', w);
  root.style.setProperty('--popup-height', h);
  root.style.width = w;
  root.style.height = h;
  root.style.overflow = 'hidden';
}

function showResizeGhost(size) {
  if (!popupResizeGhost) return;
  popupResizeGhost.style.top = '0';
  popupResizeGhost.style.right = '0';
  popupResizeGhost.style.left = 'auto';
  popupResizeGhost.style.bottom = 'auto';
  popupResizeGhost.style.width = `${size.width}px`;
  popupResizeGhost.style.height = `${size.height}px`;
  popupResizeGhost.classList.add('visible');
  popupResizeGhost.setAttribute('aria-hidden', 'false');
}

function hideResizeGhost() {
  if (!popupResizeGhost) return;
  popupResizeGhost.classList.remove('visible');
  popupResizeGhost.style.top = '';
  popupResizeGhost.style.right = '';
  popupResizeGhost.style.left = '';
  popupResizeGhost.style.bottom = '';
  popupResizeGhost.style.width = '';
  popupResizeGhost.style.height = '';
  popupResizeGhost.setAttribute('aria-hidden', 'true');
}

function enforceDimensionLimitsOnAllTabs() {
  const minW = getMinPopupWidth();
  const maxW = getMaxPopupWidth();
  const maxH = getMaxPopupHeight();
  let changed = false;
  ensurePopupTabSizes();
  POPUP_TABS.forEach((tab) => {
    const size = settings.popupTabSizes[tab];
    const clampedW = clampTabDimension(size.width, minW, maxW);
    const clampedH = clampTabDimension(size.height, TAB_SIZE_MIN.height, maxH);
    if (size.width !== clampedW) {
      size.width = clampedW;
      changed = true;
    }
    if (size.height !== clampedH) {
      size.height = clampedH;
      changed = true;
    }
  });
  if (changed) saveSettings();
}

function applyPreviewWindowSize(size, frozenWidth) {
  const root = document.documentElement;
  const w = `${frozenWidth}px`;
  const h = `${size.height}px`;
  root.style.setProperty('--popup-width', w);
  root.style.setProperty('--popup-height', h);
  root.style.width = w;
  root.style.height = h;
  root.style.overflow = 'hidden';
}

function syncLayoutControlsToUI() {
  const scale = getPopupLayoutScale();
  LAYOUT_SCALE_CONTROLS.forEach(({ key, valId }) => {
    const label = document.getElementById(valId);
    if (label) label.textContent = `${scale[key]}%`;
  });

  document.querySelectorAll('.layout-stepper').forEach((stepper) => {
    const key = stepper.dataset.scaleKey;
    const value = scale[key];
    const minus = stepper.querySelector('[data-dir="-1"]');
    const plus = stepper.querySelector('[data-dir="1"]');
    if (minus) minus.disabled = value <= LAYOUT_SCALE_MIN;
    if (plus) plus.disabled = value >= LAYOUT_SCALE_MAX;
  });

  if (settingPopupUnifiedTabSize) {
    settingPopupUnifiedTabSize.checked = isPopupUnifiedTabSize();
  }
  if (layoutSizeHintEl) {
    layoutSizeHintEl.textContent = isPopupUnifiedTabSize()
      ? 'Размер окна — потяните за уголок внизу слева. Один размер для всех вкладок.'
      : 'Размер окна — потяните за уголок внизу слева. Для каждой вкладки сохраняется отдельно.';
  }
}

function applyPopupUnifiedTabSize(enabled) {
  settings.popupUnifiedTabSize = enabled;
  if (enabled) {
    setAllPopupTabSizes(getPopupTabSize(lastActiveTab), false);
  }
  saveSettings();
  syncLayoutControlsToUI();
  trackEvent(enabled ? 'settings_change_popupUnifiedTabSize_on' : 'settings_change_popupUnifiedTabSize_off');
}

function updatePopupLayoutScale(key, delta, fromPreset = false) {
  migratePopupLayout();
  const current = getPopupLayoutScale();
  const next = clampScale(current[key] + delta);
  if (next === current[key]) return;

  settings.popupLayoutScale = { ...current, [key]: next };
  if (!fromPreset && settingPopupPreset) settingPopupPreset.value = 'custom';
  saveSettings();
  applyPopupLayout();
  syncLayoutControlsToUI();
}

function applyPopupPreset(presetKey) {
  if (presetKey === 'custom' || !POPUP_PRESETS[presetKey]) return;
  settings.popupLayoutScale = { ...POPUP_PRESETS[presetKey] };
  saveSettings();
  applyPopupLayout();
  syncLayoutControlsToUI();
  trackEvent(`settings_change_popupPreset_${presetKey}`);
}

function resetPopupLayout() {
  settings.popupLayoutScale = { ...DEFAULT_POPUP_LAYOUT_SCALE };
  if (settingPopupPreset) settingPopupPreset.value = 'normal';
  saveSettings();
  applyPopupLayout();
  syncLayoutControlsToUI();
  trackEvent('settings_change_popupLayout_reset');
}

function toggleLayoutAdvanced() {
  if (!layoutAdvancedEl || !toggleLayoutAdvancedBtn) return;
  const isOpen = layoutAdvancedEl.classList.toggle('open');
  toggleLayoutAdvancedBtn.textContent = isOpen ? 'Скрыть настройки ▲' : 'Больше настроек ▼';
}

function initPopupLayoutControls() {
  document.querySelectorAll('.layout-stepper').forEach((stepper) => {
    const key = stepper.dataset.scaleKey;
    stepper.querySelectorAll('.layout-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const dir = parseInt(btn.dataset.dir, 10);
        updatePopupLayoutScale(key, dir * LAYOUT_SCALE_STEP);
      });
    });
  });

  settingPopupPreset?.addEventListener('change', (e) => applyPopupPreset(e.target.value));
  resetPopupLayoutBtn?.addEventListener('click', resetPopupLayout);
  toggleLayoutAdvancedBtn?.addEventListener('click', toggleLayoutAdvanced);
  settingPopupUnifiedTabSize?.addEventListener('change', (e) => applyPopupUnifiedTabSize(e.target.checked));
}

function calcResizeSize(startW, startH, startX, startY, clientX, clientY, snap = false) {
  return normalizeTabSize({
    width: startW - (clientX - startX),
    height: startH + (clientY - startY)
  }, { snap });
}

function initPopupResizeHandle() {
  if (!popupResizeHandle) return;

  let dragging = false;
  let startX = 0;
  let startY = 0;
  let startW = 0;
  let startH = 0;
  let previewSize = null;

  popupResizeHandle.addEventListener('mousedown', (e) => {
    e.preventDefault();
    dragging = true;
    const size = getPopupTabSize(lastActiveTab);
    startX = e.clientX;
    startY = e.clientY;
    startW = size.width;
    startH = size.height;
    previewSize = { ...size };
    document.body.style.setProperty('--resize-frozen-w', `${startW}px`);
    document.body.style.setProperty('--resize-frozen-h', `${startH}px`);
    document.body.classList.add('popup-resizing');
    document.body.style.userSelect = 'none';
    popupResizeHandle.classList.add('dragging');
    showResizeGhost(previewSize);
    applyPreviewWindowSize(previewSize, startW);
  });

  document.addEventListener('mousemove', (e) => {
    if (!dragging) return;
    previewSize = calcResizeSize(startW, startH, startX, startY, e.clientX, e.clientY, true);
    showResizeGhost(previewSize);
    applyPreviewWindowSize(previewSize, startW);
  });

  const stopDrag = (e) => {
    if (!dragging) return;
    dragging = false;

    if (e && e.clientX !== undefined) {
      previewSize = calcResizeSize(startW, startH, startX, startY, e.clientX, e.clientY);
    }

    hideResizeGhost();
    document.body.classList.remove('popup-resizing');
    document.body.style.removeProperty('--resize-frozen-w');
    document.body.style.removeProperty('--resize-frozen-h');
    document.body.style.userSelect = '';
    popupResizeHandle.classList.remove('dragging');

    if (previewSize) {
      lastAppliedTabSize = { width: 0, height: 0 };
      setPopupTabSize(lastActiveTab, previewSize, false);
      applyTabSize(lastActiveTab, previewSize);
      previewSize = null;
      saveSettings();
      trackEvent('popup_resize_handle');
    }
  };

  document.addEventListener('mouseup', stopDrag);
  window.addEventListener('blur', () => stopDrag());
}

// ==================== ТАБЫ ====================

document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
    
    tab.classList.add('active');
    document.getElementById(tab.dataset.tab + '-tab').classList.add('active');
    
    // Сохраняем последнюю активную вкладку
    lastActiveTab = tab.dataset.tab;
    chrome.storage.local.set({ lastActiveTab });

    const tabEvent = POPUP_TAB_EVENTS[tab.dataset.tab];
    if (tabEvent) trackEvent(tabEvent);
    
    if (tab.dataset.tab === 'settings') {
      loadSavedFormData();
    }

    applyTabSize(lastActiveTab);
  });
});

// ==================== ЗАГРУЗКА ДАННЫХ ====================
function loadAllData() {
  chrome.storage.local.get(['templates', 'groups', 'settings', 'savedFormData', 'lastActiveTab', 'currentWorkingDate', 'requestsByDate', 'reminders', 'popupTtmSectionOpen', 'popupSectionsOpen'], (result) => {
    templates = result.templates || [];
    groups = result.groups || [];
    settings = result.settings || {
      omnichatTemplates: true,
      ttmButton: true,
      accountingPanel: true,
      grafanaSSH: true,
      epdMacYear: true,
      epdSwitchModel: true,
      epdMacros: true,
      reminder: true,
      ttmOnyma: true,
      ttmSipal: true,
      ttmCommentBuilder: true,
      ttmCommentBuilderAutofill: true,
      ttmCommentBuilderSnippets: true,
      ttmQuickAccounting: true,
      omnichatTTMLinks: true,
      omnichatScrollToAppeal: true,
      darkMode: false,
      argusDarkTheme: false,
      axirosDarkTheme: false,
      systemsDarkPalette: 'slate',
      analyticsEnabled: true
    };
    if (settings.epdMacYear === undefined) settings.epdMacYear = true;
    if (settings.epdSwitchModel === undefined) settings.epdSwitchModel = true;
    if (settings.epdMacros === undefined) settings.epdMacros = true;
    if (settings.epdMacroPicking !== true) settings.epdMacroPicking = false;
    if (!Array.isArray(settings.epdMacroBlocks)) {
      const legacy = []
        .concat(Array.isArray(settings.epdMacroInternet) ? settings.epdMacroInternet : [])
        .concat(Array.isArray(settings.epdMacroTv) ? settings.epdMacroTv : []);
      const seen = new Set();
      settings.epdMacroBlocks = legacy.filter((item) => {
        const id = String(item && item.id || '');
        if (!id || seen.has(id)) return false;
        seen.add(id);
        return true;
      });
    }
    if (settings.ttmCommentBuilderAutofill === undefined) settings.ttmCommentBuilderAutofill = true;
    if (settings.ttmCommentBuilderSnippets === undefined) settings.ttmCommentBuilderSnippets = true;
    if (settings.ttmQuickAccounting === undefined) settings.ttmQuickAccounting = true;
    if (settings.ttmAgoTags === undefined) settings.ttmAgoTags = true;
    if (settings.ttmAgoAutoTime === undefined) settings.ttmAgoAutoTime = true;
    if (settings.ttmAgoDelayMinutes === undefined) settings.ttmAgoDelayMinutes = 120;
    if (settings.ttmAgoNotHomeTime === undefined) settings.ttmAgoNotHomeTime = true;
    if (settings.ttmPickupAuto === undefined) settings.ttmPickupAuto = true;
    if (settings.ttmPickupCommentText === undefined) settings.ttmPickupCommentText = 'Принята в работу';
    const hadLegacyPalette = !settings.systemsDarkPalette && !!settings.argusDarkPalette;
    migrateSystemsDarkPalette();
    if (hadLegacyPalette) {
      // Перенос argusDarkPalette → systemsDarkPalette
      saveSettings();
    }
    const hadLegacyLayout = Boolean(
      result.settings?.popupSize ||
      result.settings?.popupLayout ||
      result.settings?.popupLayoutScale?.width !== undefined ||
      result.settings?.popupLayoutScale?.minHeight !== undefined
    );
    migratePopupLayout();
    ensurePopupTabSizes();
    if (hadLegacyLayout || !result.settings?.popupTabSizes) saveSettings();
    if (result.settings && result.settings.analyticsEnabled === undefined) {
      settings.analyticsEnabled = true;
    }
    savedFormData = result.savedFormData || { region: '', fio: '' };
    lastActiveTab = result.lastActiveTab || 'templates';
    activeWorkingDate = result.currentWorkingDate || getTodayStr();
    reminders = result.reminders || [];
    
    // Если переменной еще нет в памяти - создаем
    if (!result.currentWorkingDate) {
      chrome.storage.local.set({ currentWorkingDate: activeWorkingDate });
    }
    
    // Инициализируем данные для текущей даты
    const allData = result.requestsByDate || {};
    if (!allData[activeWorkingDate]) {
      allData[activeWorkingDate] = { entries: [], hours: 0, minutes: 0 };
      chrome.storage.local.set({ requestsByDate: allData });
    }
    
    // Восстанавливаем последнюю активную вкладку
    switchToTab(lastActiveTab);
    
    renderTemplates();
    renderGroupFilter();
    renderTemplateGroupSelect();
    renderGroupsList();
    applySettings();
    applySavedSections(result.popupSectionsOpen, result.popupTtmSectionOpen === true);
    applyPopupLayout();
    syncLayoutControlsToUI();
    updateTicketsUI(activeWorkingDate, allData[activeWorkingDate]);
    renderReminders();
  });
}

// Переключение на вкладку
function switchToTab(tabName) {
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
  
  const tab = document.querySelector(`.tab[data-tab="${tabName}"]`);
  const tabContent = document.getElementById(tabName + '-tab');
  
  if (tab && tabContent) {
    tab.classList.add('active');
    tabContent.classList.add('active');
    
    if (tabName === 'settings') {
      loadSavedFormData();
    }

    applyTabSize(tabName);
  }
}

function saveTemplates() {
  chrome.storage.local.set({ templates }, () => {
    if (!chrome.runtime.lastError) return;
    alert('Не удалось сохранить шаблоны. Картинка слишком большая или место в хранилище закончилось.');
    chrome.storage.local.get(['templates'], (res) => {
      templates = res.templates || [];
      renderTemplates();
    });
  });
}

function saveGroups() {
  chrome.storage.local.set({ groups });
}

function saveSettings() {
  chrome.storage.local.set({ settings });
}

function saveFormData() {
  chrome.storage.local.set({ savedFormData });
}

// ==================== СИНХРОНИЗАЦИЯ ====================
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local') {
    // Если дата сменилась в другом месте (например, в content-accounting.js)
    if (changes.currentWorkingDate) {
      activeWorkingDate = changes.currentWorkingDate.newValue;
      chrome.storage.local.get(['requestsByDate'], (res) => {
        updateTicketsUI(activeWorkingDate, res.requestsByDate?.[activeWorkingDate]);
      });
    }
    // Если обновились данные заявок
    if (changes.requestsByDate) {
      updateTicketsUI(activeWorkingDate, changes.requestsByDate.newValue?.[activeWorkingDate]);
    }
    // Проверяем изменение настроек
    if (changes.settings) {
      settings = changes.settings.newValue;
      applySettings();
      applyPopupLayout();
      applyTabSize(lastActiveTab);
      syncLayoutControlsToUI();
      renderTemplates();
    }
    if (changes.templates || changes.groups) {
      chrome.storage.local.get(['templates', 'groups'], (res) => {
        templates = res.templates || [];
        groups = res.groups || [];
        renderTemplates();
        renderGroupFilter();
        renderTemplateGroupSelect();
        renderGroupsList();
      });
    }
  }
});

// ==================== НАСТРОЙКИ ====================
function applySettings() {
  settingOmnichatTemplates.checked = settings.omnichatTemplates;
  settingOmnichatTTMLinks.checked = settings.omnichatTTMLinks !== false; // true по умолчанию
  if (settingOmnichatScrollToAppeal) {
    settingOmnichatScrollToAppeal.checked = settings.omnichatScrollToAppeal !== false;
  }
  if (settingOpenTabAdjacent) settingOpenTabAdjacent.checked = settings.openTabAdjacent === true;
  settingTTMButton.checked = settings.ttmButton;
  settingAccountingPanel.checked = settings.accountingPanel;
  if (settingGrafanaSSH) settingGrafanaSSH.checked = settings.grafanaSSH !== false;
  if (settingEpdMacYear) settingEpdMacYear.checked = settings.epdMacYear !== false;
  if (settingEpdSwitchModel) settingEpdSwitchModel.checked = settings.epdSwitchModel !== false;
  renderEpdMacros();
  settingReminder.checked = settings.reminder;
  settingTTMOnyma.checked = settings.ttmOnyma;
  settingTTMSipal.checked = settings.ttmSipal;
  settingTTMCommentBuilder.checked = settings.ttmCommentBuilder !== false;
  if (settingTTMCommentBuilderAutofill) {
    settingTTMCommentBuilderAutofill.checked = settings.ttmCommentBuilderAutofill !== false;
  }
  if (settingTTMCommentBuilderSnippets) {
    settingTTMCommentBuilderSnippets.checked = settings.ttmCommentBuilderSnippets !== false;
  }
  if (settingTtmAgoTags) settingTtmAgoTags.checked = settings.ttmAgoTags !== false;
  if (settingTtmAgoAutoTime) settingTtmAgoAutoTime.checked = settings.ttmAgoAutoTime !== false;
  if (settingTtmAgoNotHomeTime) settingTtmAgoNotHomeTime.checked = settings.ttmAgoNotHomeTime !== false;
  if (settingTtmAgoDelay) {
    const delay = parseInt(settings.ttmAgoDelayMinutes, 10);
    settingTtmAgoDelay.value = String(Number.isFinite(delay) && delay > 0 ? delay : 120);
  }
  if (settingTtmPickupAuto) settingTtmPickupAuto.checked = settings.ttmPickupAuto !== false;
  if (settingTtmPickupCommentText) {
    settingTtmPickupCommentText.value = typeof settings.ttmPickupCommentText === 'string'
      ? settings.ttmPickupCommentText
      : 'Принята в работу';
  }
  if (settingTtmQuickAccounting) settingTtmQuickAccounting.checked = settings.ttmQuickAccounting !== false;
  updateCommentBuilderDependentToggles();
  updateAgoTimeDependentToggles();
  updatePickupDependentToggles();
  settingDarkMode.checked = settings.darkMode;
  if (settingArgusDarkTheme) settingArgusDarkTheme.checked = settings.argusDarkTheme === true;
  if (settingAxirosDarkTheme) settingAxirosDarkTheme.checked = settings.axirosDarkTheme === true;
  applySystemsPaletteUI();
  settingAnalytics.checked = settings.analyticsEnabled !== false;
  if (settingTemplateReorderMode) {
    settingTemplateReorderMode.value = getTemplateReorderMode();
  }
  // Автосброс статистики
  if (settingAutoResetShift) {
    settingAutoResetShift.checked = settings.autoResetShift === true;
  }
  if (autoResetTimeInput && settings.autoResetShiftTime) {
    autoResetTimeInput.value = settings.autoResetShiftTime;
  }
  updateAutoResetStatusUI();
  applyDarkMode();
  syncAutoResetAlarm();
}

// Обновление индикатора автосброса на вкладке "Учёт заявок"
function updateAutoResetStatusUI() {
  if (!autoResetStatus) return;
  const enabled = settings.autoResetShift === true;
  autoResetStatus.classList.toggle('visible', enabled);
  if (autoResetTimeInput && settings.autoResetShiftTime) {
    autoResetTimeInput.value = settings.autoResetShiftTime;
  }
}

// Синхронизация будильника автосброса в фоновом сервис-воркере
function syncAutoResetAlarm() {
  const enabled = settings.autoResetShift === true;
  const time = settings.autoResetShiftTime || '03:00';
  try {
    chrome.runtime.sendMessage({
      action: 'setAutoResetShiftAlarm',
      enabled,
      time
    }, () => void chrome.runtime.lastError);
  } catch (e) { /* service worker недоступен */ }
}

function applyDarkMode() {
  if (settings.darkMode) {
    document.documentElement.classList.add('dark-mode');
  } else {
    document.documentElement.classList.remove('dark-mode');
  }
  updateIcons();
}

function loadSavedFormData() {
  savedRegion.textContent = savedFormData.region || '-';
  savedFIO.textContent = savedFormData.fio || '-';
}

function bindSettingToggle(element, key) {
  element.addEventListener('change', (e) => {
    settings[key] = e.target.checked;
    saveSettings();
    trackEvent(`settings_change_${key}`);
    if (key === 'darkMode') applyDarkMode();
  });
}

bindSettingToggle(settingOmnichatTemplates, 'omnichatTemplates');
bindSettingToggle(settingOmnichatTTMLinks, 'omnichatTTMLinks');
if (settingOmnichatScrollToAppeal) {
  bindSettingToggle(settingOmnichatScrollToAppeal, 'omnichatScrollToAppeal');
}
bindSettingToggle(settingOpenTabAdjacent, 'openTabAdjacent');
bindSettingToggle(settingTTMButton, 'ttmButton');
bindSettingToggle(settingAccountingPanel, 'accountingPanel');
if (settingGrafanaSSH) bindSettingToggle(settingGrafanaSSH, 'grafanaSSH');
if (settingEpdMacYear) bindSettingToggle(settingEpdMacYear, 'epdMacYear');
if (settingEpdSwitchModel) bindSettingToggle(settingEpdSwitchModel, 'epdSwitchModel');
if (settingEpdMacros) {
  bindSettingToggle(settingEpdMacros, 'epdMacros');
  settingEpdMacros.addEventListener('change', () => {
    if (settings.epdMacros === false && settings.epdMacroPicking) {
      settings.epdMacroPicking = false;
      saveSettings();
    }
    renderEpdMacros();
  });
}
if (settingEpdMacroPick) {
  settingEpdMacroPick.addEventListener('click', () => {
    settings.epdMacroPicking = settings.epdMacroPicking !== true;
    saveSettings();
    renderEpdMacros();
  });
}
function renderMacroRows(container, items) {
  if (!container) return;
  const rows = Array.isArray(items) ? items : [];
  if (!rows.length) {
    container.innerHTML = '<div class="epd-macro-empty">Пусто</div>';
    return;
  }
  container.innerHTML = rows.map((item) => {
    const id = escapeHtml(String(item.id || ''));
    const title = escapeHtml(String(item.title || ('Блок ' + (item.id || ''))));
    return `<div class="epd-macro-row"><span>${title}</span><button type="button" data-macro-remove="${id}">убрать</button></div>`;
  }).join('');
}
function renderEpdMacros() {
  if (settingEpdMacros) settingEpdMacros.checked = settings.epdMacros !== false;
  if (epdMacroDetails) epdMacroDetails.hidden = settings.epdMacros === false;
  if (settingEpdMacroPick) {
    const picking = settings.epdMacroPicking === true && settings.epdMacros !== false;
    settingEpdMacroPick.textContent = picking ? 'Закончить выбор' : 'Выбрать блоки';
    settingEpdMacroPick.setAttribute('aria-pressed', picking ? 'true' : 'false');
  }
  const blocks = Array.isArray(settings.epdMacroBlocks) ? settings.epdMacroBlocks : [];
  if (epdMacroFold) {
    epdMacroFold.textContent = (epdMacroListOpen ? 'Выбранные блоки ▲' : 'Выбранные блоки ▼') + ' (' + blocks.length + ')';
    epdMacroFold.setAttribute('aria-expanded', epdMacroListOpen ? 'true' : 'false');
  }
  if (epdMacroList) epdMacroList.hidden = !epdMacroListOpen;
  renderMacroRows(epdMacroList, blocks);
}
if (epdMacroFold) {
  epdMacroFold.addEventListener('click', () => {
    epdMacroListOpen = !epdMacroListOpen;
    renderEpdMacros();
  });
}
function removeEpdMacro(id) {
  settings.epdMacroBlocks = (Array.isArray(settings.epdMacroBlocks) ? settings.epdMacroBlocks : []).filter((item) => String(item.id) !== String(id));
  saveSettings();
  renderEpdMacros();
}
if (epdMacroList) {
  epdMacroList.addEventListener('click', (event) => {
    const id = event.target && event.target.dataset && event.target.dataset.macroRemove;
    if (!id) return;
    removeEpdMacro(id);
  });
}
bindSettingToggle(settingReminder, 'reminder');
bindSettingToggle(settingTTMOnyma, 'ttmOnyma');
bindSettingToggle(settingTTMSipal, 'ttmSipal');
bindSettingToggle(settingTTMCommentBuilder, 'ttmCommentBuilder');
if (settingTtmQuickAccounting) bindSettingToggle(settingTtmQuickAccounting, 'ttmQuickAccounting');
if (settingTTMCommentBuilderAutofill) {
  bindSettingToggle(settingTTMCommentBuilderAutofill, 'ttmCommentBuilderAutofill');
}
if (settingTTMCommentBuilderSnippets) {
  bindSettingToggle(settingTTMCommentBuilderSnippets, 'ttmCommentBuilderSnippets');
}
if (settingTTMCommentBuilder) {
  settingTTMCommentBuilder.addEventListener('change', () => {
    updateCommentBuilderDependentToggles();
  });
}
if (settingTtmAgoTags) bindSettingToggle(settingTtmAgoTags, 'ttmAgoTags');
if (settingTtmAgoAutoTime) {
  bindSettingToggle(settingTtmAgoAutoTime, 'ttmAgoAutoTime');
  settingTtmAgoAutoTime.addEventListener('change', () => {
    updateAgoTimeDependentToggles();
  });
}
if (settingTtmAgoNotHomeTime) bindSettingToggle(settingTtmAgoNotHomeTime, 'ttmAgoNotHomeTime');
if (settingTtmAgoDelay) {
  settingTtmAgoDelay.addEventListener('change', () => {
    let minutes = parseInt(settingTtmAgoDelay.value, 10);
    if (!Number.isFinite(minutes) || minutes < 1) minutes = 120;
    if (minutes > 1440) minutes = 1440;
    settingTtmAgoDelay.value = String(minutes);
    settings.ttmAgoDelayMinutes = minutes;
    saveSettings();
    trackEvent('settings_change_ttmAgoDelayMinutes');
  });
}
if (settingTtmPickupAuto) {
  bindSettingToggle(settingTtmPickupAuto, 'ttmPickupAuto');
  settingTtmPickupAuto.addEventListener('change', () => {
    updatePickupDependentToggles();
  });
}
if (settingTtmPickupCommentText) {
  settingTtmPickupCommentText.addEventListener('change', () => {
    settings.ttmPickupCommentText = settingTtmPickupCommentText.value;
    saveSettings();
    trackEvent('settings_change_ttmPickupCommentText');
  });
}
const SETTING_SECTIONS = ['omnichat', 'ttm', 'epd', 'themes', 'common'];

function applySectionOpen(name, isOpen) {
  const btn = document.querySelector(`.section-toggle[data-section="${name}"]`);
  const panel = document.querySelector(`[data-section-panel="${name}"]`);
  if (!btn || !panel) return;
  panel.classList.toggle('open', !!isOpen);
  const label = btn.dataset.label || '';
  btn.textContent = isOpen ? `${label} ▲` : `${label} ▼`;
}

function applySavedSections(stored, legacyTtmOpen) {
  const open = stored && typeof stored === 'object' ? stored : {};
  SETTING_SECTIONS.forEach((name) => {
    let isOpen = open[name] === true;
    if (name === 'ttm' && open.ttm === undefined && legacyTtmOpen) isOpen = true;
    applySectionOpen(name, isOpen);
  });
}

document.querySelectorAll('.section-toggle').forEach((btn) => {
  btn.addEventListener('click', () => {
    const name = btn.dataset.section;
    const panel = document.querySelector(`[data-section-panel="${name}"]`);
    const isOpen = !(panel && panel.classList.contains('open'));
    applySectionOpen(name, isOpen);
    chrome.storage.local.get('popupSectionsOpen', (res) => {
      const next = res.popupSectionsOpen && typeof res.popupSectionsOpen === 'object' ? { ...res.popupSectionsOpen } : {};
      next[name] = isOpen;
      chrome.storage.local.set({ popupSectionsOpen: next });
    });
  });
});

bindSettingToggle(settingDarkMode, 'darkMode');

function setDependentRow(row, input, visible) {
  if (row) row.hidden = !visible;
  if (input) input.disabled = !visible;
}

function updateAgoTimeDependentToggles() {
  setDependentRow(settingTtmAgoDelayRow, settingTtmAgoDelay, settings.ttmAgoAutoTime !== false);
}

function updatePickupDependentToggles() {
  setDependentRow(settingTtmPickupTextRow, settingTtmPickupCommentText, settings.ttmPickupAuto !== false);
}

/** Автозаполнение и шаблоны видны только при включённом конструкторе */
function updateCommentBuilderDependentToggles() {
  const builderOn = settings.ttmCommentBuilder !== false;
  setDependentRow(settingTTMCommentBuilderAutofillRow, settingTTMCommentBuilderAutofill, builderOn);
  setDependentRow(settingTTMCommentBuilderSnippetsRow, settingTTMCommentBuilderSnippets, builderOn);
}

const settingHelpTip = document.getElementById('settingHelpTip');

function hideSettingHelp() {
  if (settingHelpTip) settingHelpTip.hidden = true;
}

function showSettingHelp(btn) {
  if (!settingHelpTip) return;
  settingHelpTip.textContent = btn.getAttribute('data-help') || '';
  settingHelpTip.hidden = false;
  const rect = btn.getBoundingClientRect();
  const margin = 8;
  let left = rect.left;
  const width = settingHelpTip.offsetWidth;
  if (left + width > window.innerWidth - margin) left = window.innerWidth - margin - width;
  if (left < margin) left = margin;
  let top = rect.bottom + 6;
  const height = settingHelpTip.offsetHeight;
  if (top + height > window.innerHeight - margin) top = Math.max(margin, rect.top - height - 6);
  settingHelpTip.style.left = `${left}px`;
  settingHelpTip.style.top = `${top}px`;
}

document.querySelectorAll('.setting-help').forEach((btn) => {
  btn.addEventListener('mouseenter', () => showSettingHelp(btn));
  btn.addEventListener('focus', () => showSettingHelp(btn));
  btn.addEventListener('mouseleave', hideSettingHelp);
  btn.addEventListener('blur', hideSettingHelp);
});
document.querySelectorAll('.tab-scroll').forEach((el) => {
  el.addEventListener('scroll', hideSettingHelp);
});
function normalizeSystemsPalette(value) {
  if (value === 'black' || value === 'navy' || value === 'slate') return value;
  return 'slate';
}

/** systemsDarkPalette + fallback с legacy argusDarkPalette */
function migrateSystemsDarkPalette() {
  if (!settings.systemsDarkPalette && settings.argusDarkPalette) {
    settings.systemsDarkPalette = settings.argusDarkPalette;
  }
  settings.systemsDarkPalette = normalizeSystemsPalette(settings.systemsDarkPalette);
}

function applySystemsPaletteUI() {
  migrateSystemsDarkPalette();
  const enabled = settings.argusDarkTheme === true || settings.axirosDarkTheme === true;
  const palette = settings.systemsDarkPalette;
  if (settingSystemsDarkPalette) {
    settingSystemsDarkPalette.value = palette;
    settingSystemsDarkPalette.disabled = !enabled;
  }
  if (systemsPaletteSettingRow) {
    systemsPaletteSettingRow.style.opacity = enabled ? '1' : '0.55';
  }
}

if (settingArgusDarkTheme) {
  settingArgusDarkTheme.addEventListener('change', (e) => {
    settings.argusDarkTheme = e.target.checked;
    migrateSystemsDarkPalette();
    applySystemsPaletteUI();
    saveSettings();
    trackEvent('settings_change_argusDarkTheme');
  });
}

if (settingAxirosDarkTheme) {
  settingAxirosDarkTheme.addEventListener('change', (e) => {
    settings.axirosDarkTheme = e.target.checked;
    migrateSystemsDarkPalette();
    applySystemsPaletteUI();
    saveSettings();
    trackEvent('settings_change_axirosDarkTheme');
  });
}

if (settingSystemsDarkPalette) {
  settingSystemsDarkPalette.addEventListener('change', (e) => {
    settings.systemsDarkPalette = normalizeSystemsPalette(e.target.value);
    saveSettings();
    trackEvent('settings_change_systemsDarkPalette');
  });
}

// Автосброс статистики
if (settingAutoResetShift) {
  settingAutoResetShift.addEventListener('change', (e) => {
    settings.autoResetShift = e.target.checked;
    updateAutoResetStatusUI();
    saveSettings();
    syncAutoResetAlarm();
    trackEvent(settings.autoResetShift ? 'settings_autoreset_on' : 'settings_autoreset_off');
  });
}
if (autoResetTimeInput) {
  autoResetTimeInput.addEventListener('change', (e) => {
    let v = e.target.value || '03:00';
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) {
      v = '03:00';
      e.target.value = v;
    }
    settings.autoResetShiftTime = v;
    saveSettings();
    syncAutoResetAlarm();
    trackEvent('settings_autoreset_time');
  });
}

settingTemplateReorderMode?.addEventListener('change', (e) => {
  settings.templateReorderMode = e.target.value === 'drag' ? 'drag' : 'buttons';
  saveSettings();
  renderTemplates();
  trackEvent(`settings_change_templateReorderMode_${settings.templateReorderMode}`);
});

initPopupLayoutControls();
initPopupResizeHandle();

settingAnalytics.addEventListener('change', (e) => {
  if (!e.target.checked) {
    const confirmed = confirm(
      'Данная информация помогает расширению развиваться. Вы уверены, что хотите отключить сбор метрик?'
    );
    if (!confirmed) {
      e.target.checked = true;
      return;
    }
  }
  settings.analyticsEnabled = e.target.checked;
  saveSettings();
  if (e.target.checked) {
    trackEvent('settings_change_analyticsEnabled');
  }
});

clearSavedDataBtn.addEventListener('click', () => {
  if (confirm('Вы уверены, что хотите очистить сохраненные данные?')) {
    savedFormData = { region: '', fio: '' };
    saveFormData();
    loadSavedFormData();
  }
});

function pruneAssistantFormSubmits(list) {
  const cutoff = Date.now() - ASSISTANT_FORM_SUBMIT_KEEP_MS;
  if (!Array.isArray(list)) return [];
  return list.filter((ts) => typeof ts === 'number' && ts >= cutoff);
}

function formatAssistantStatDay(date) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(date);
  target.setHours(0, 0, 0, 0);
  const diff = Math.round((today.getTime() - target.getTime()) / 86400000);
  if (diff === 0) return 'сегодня';
  if (diff === 1) return 'вчера';
  const weekday = target.toLocaleDateString('ru-RU', { weekday: 'short' }).replace('.', '');
  return `${weekday} ${pad2(target.getDate())}.${pad2(target.getMonth() + 1)}`;
}

function buildAssistantDayBuckets(timestamps, days) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const buckets = [];

  for (let i = 0; i < days; i++) {
    const date = new Date(today);
    date.setDate(today.getDate() - i);
    buckets.push({ date, key: getDayKey(date), count: 0 });
  }

  const byKey = new Map(buckets.map((bucket) => [bucket.key, bucket]));
  timestamps.forEach((ts) => {
    const bucket = byKey.get(getDayKey(ts));
    if (bucket) bucket.count += 1;
  });
  return buckets;
}

function getDayKey(date) {
  const value = new Date(date);
  return `${value.getFullYear()}-${pad2(value.getMonth() + 1)}-${pad2(value.getDate())}`;
}

function renderAssistantStats(storedList) {
  if (!assistantStatsList || !assistantStatsTotal || !assistantStatsRange) return;

  const days = Number(assistantStatsRange.value) || 7;
  const stamps = pruneAssistantFormSubmits(storedList);
  const buckets = buildAssistantDayBuckets(stamps, days);
  const total = buckets.reduce((sum, bucket) => sum + bucket.count, 0);
  const rangeLabel = ASSISTANT_STATS_RANGE_LABEL[days] || `${days} дней`;

  const summary = `За ${rangeLabel}: ${total}`;
  assistantStatsTotal.textContent = summary;
  assistantStatsList.replaceChildren();
  assistantStatsList.appendChild(buildAssistantChart(buckets, summary));
  assistantStatsTotal.textContent = summary;
}

function formatAssistantAxisLabel(date) {
  return date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }).replace(/\./g, '');
}

function assistantDateIndexes(count, plotWidth) {
  if (count <= 1) return [0];
  const maxLabels = Math.max(2, Math.floor(plotWidth / 46));
  if (count <= maxLabels) return Array.from({ length: count }, (_, index) => index);

  const niceSteps = [1, 2, 3, 5, 7, 10, 14];
  let step = niceSteps[niceSteps.length - 1];
  for (const candidate of niceSteps) {
    const labels = Math.floor((count - 1) / candidate) + 1;
    if (labels <= maxLabels) {
      step = candidate;
      break;
    }
  }

  const indexes = [];
  for (let index = count - 1; index >= 0; index -= step) indexes.push(index);
  return indexes.reverse();
}

function assistantYAxis(maxCount) {
  const max = Math.max(0, maxCount);
  if (max === 0) return { yMax: 1, ticks: [0] };
  if (max <= 5) {
    return { yMax: max, ticks: Array.from({ length: max + 1 }, (_, value) => value) };
  }

  const rough = max / 4;
  const mag = Math.pow(10, Math.floor(Math.log10(rough)));
  const options = [1, 2, 5, 10].map((factor) => factor * mag);
  let step = options[options.length - 1];
  for (const candidate of options) {
    const intervals = Math.ceil(max / candidate);
    if (intervals >= 3 && intervals <= 5) {
      step = candidate;
      break;
    }
  }

  const yMax = Math.ceil(max / step) * step;
  const ticks = [];
  for (let value = 0; value <= yMax; value += step) ticks.push(value);
  return { yMax, ticks };
}

function svgEl(name) {
  return document.createElementNS('http://www.w3.org/2000/svg', name);
}

function buildAssistantChart(buckets, summaryText) {
  const series = buckets.slice().reverse();
  const host = document.createElement('div');
  host.className = 'assist-chart';

  const width = Math.max(assistantStatsList.clientWidth || 0, 280);
  const height = 148;
  const yAxis = assistantYAxis(Math.max(0, ...series.map((bucket) => bucket.count)));
  const yLabelWidth = Math.max(16, ...yAxis.ticks.map((tick) => String(tick).length * 7));
  const padL = yLabelWidth + 10;
  const padR = 8;
  const padT = 12;
  const padB = 22;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const yMax = yAxis.yMax;
  const dark = document.documentElement.classList.contains('dark-mode');
  const stroke = dark ? '#8ab4f8' : '#1a73e8';
  const labelColor = dark ? '#9aa0a6' : '#5f6368';
  const gridColor = dark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)';
  const n = series.length;

  const xAt = (index) => (n <= 1 ? padL + plotW / 2 : padL + (plotW * index) / (n - 1));
  const yAt = (count) => padT + plotH * (1 - count / yMax);
  const points = series.map((bucket, index) => ({
    x: xAt(index),
    y: yAt(bucket.count),
    bucket
  }));

  const line = points.map((point, index) => `${index ? 'L' : 'M'}${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' ');
  const baseline = (padT + plotH).toFixed(1);
  const area = `${line} L${points[n - 1].x.toFixed(1)},${baseline} L${points[0].x.toFixed(1)},${baseline} Z`;

  const svg = svgEl('svg');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', assistantStatsTotal.textContent || 'Статистика отправок');

  const defs = svgEl('defs');
  const gradient = svgEl('linearGradient');
  gradient.setAttribute('id', 'assistChartFill');
  gradient.setAttribute('x1', '0');
  gradient.setAttribute('y1', '0');
  gradient.setAttribute('x2', '0');
  gradient.setAttribute('y2', '1');
  const stopTop = svgEl('stop');
  stopTop.setAttribute('offset', '0');
  stopTop.setAttribute('stop-color', stroke);
  stopTop.setAttribute('stop-opacity', dark ? '0.38' : '0.28');
  const stopBottom = svgEl('stop');
  stopBottom.setAttribute('offset', '1');
  stopBottom.setAttribute('stop-color', stroke);
  stopBottom.setAttribute('stop-opacity', '0');
  gradient.append(stopTop, stopBottom);
  defs.appendChild(gradient);
  svg.appendChild(defs);

  yAxis.ticks.forEach((tick) => {
    const y = yAt(tick).toFixed(1);
    const grid = svgEl('line');
    grid.setAttribute('x1', String(padL));
    grid.setAttribute('x2', String(width - padR));
    grid.setAttribute('y1', y);
    grid.setAttribute('y2', y);
    grid.setAttribute('stroke', gridColor);
    grid.setAttribute('stroke-width', '1');
    svg.appendChild(grid);

    const scaleLabel = svgEl('text');
    scaleLabel.setAttribute('x', String(padL - 6));
    scaleLabel.setAttribute('y', y);
    scaleLabel.setAttribute('fill', labelColor);
    scaleLabel.setAttribute('font-size', '10');
    scaleLabel.setAttribute('font-family', 'inherit');
    scaleLabel.setAttribute('text-anchor', 'end');
    scaleLabel.setAttribute('dominant-baseline', 'middle');
    scaleLabel.textContent = String(tick);
    svg.appendChild(scaleLabel);
  });

  const areaPath = svgEl('path');
  areaPath.setAttribute('d', area);
  areaPath.setAttribute('fill', 'url(#assistChartFill)');
  svg.appendChild(areaPath);

  const linePath = svgEl('path');
  linePath.setAttribute('d', line);
  linePath.setAttribute('fill', 'none');
  linePath.setAttribute('stroke', stroke);
  linePath.setAttribute('stroke-width', '2');
  linePath.setAttribute('stroke-linejoin', 'round');
  linePath.setAttribute('stroke-linecap', 'round');
  linePath.setAttribute('vector-effect', 'non-scaling-stroke');
  svg.appendChild(linePath);

  assistantDateIndexes(n, plotW).forEach((index) => {
    const label = svgEl('text');
    label.setAttribute('x', points[index].x.toFixed(1));
    label.setAttribute('y', String(height - 4));
    label.setAttribute('fill', labelColor);
    label.setAttribute('font-size', '10');
    label.setAttribute('font-family', 'inherit');
    if (index === 0) label.setAttribute('text-anchor', 'start');
    else if (index === n - 1) label.setAttribute('text-anchor', 'end');
    else label.setAttribute('text-anchor', 'middle');
    label.textContent = formatAssistantAxisLabel(points[index].bucket.date);
    svg.appendChild(label);
  });

  const guide = svgEl('line');
  guide.setAttribute('y1', String(padT));
  guide.setAttribute('y2', baseline);
  guide.setAttribute('stroke', stroke);
  guide.setAttribute('stroke-opacity', '0.45');
  guide.setAttribute('stroke-width', '1');
  guide.setAttribute('visibility', 'hidden');
  svg.appendChild(guide);

  const dot = svgEl('circle');
  dot.setAttribute('r', '4');
  dot.setAttribute('fill', dark ? '#1a1a2e' : '#ffffff');
  dot.setAttribute('stroke', stroke);
  dot.setAttribute('stroke-width', '2');
  dot.setAttribute('visibility', 'hidden');
  svg.appendChild(dot);

  const hit = svgEl('rect');
  hit.setAttribute('x', '0');
  hit.setAttribute('y', '0');
  hit.setAttribute('width', String(width));
  hit.setAttribute('height', String(height));
  hit.setAttribute('fill', 'transparent');
  svg.appendChild(hit);

  const showPoint = (index) => {
    const point = points[index];
    guide.setAttribute('x1', point.x.toFixed(1));
    guide.setAttribute('x2', point.x.toFixed(1));
    guide.setAttribute('visibility', 'visible');
    dot.setAttribute('cx', point.x.toFixed(1));
    dot.setAttribute('cy', point.y.toFixed(1));
    dot.setAttribute('visibility', 'visible');
    assistantStatsTotal.textContent = `${formatAssistantStatDay(point.bucket.date)}: ${point.bucket.count}`;
  };

  const hidePoint = () => {
    if (!svg.isConnected) return;
    guide.setAttribute('visibility', 'hidden');
    dot.setAttribute('visibility', 'hidden');
    assistantStatsTotal.textContent = summaryText;
  };

  const indexAt = (event) => {
    const rect = svg.getBoundingClientRect();
    if (!rect.width) return 0;
    const localX = ((event.clientX - rect.left) / rect.width) * width;
    let best = 0;
    let bestDist = Infinity;
    points.forEach((point, index) => {
      const dist = Math.abs(point.x - localX);
      if (dist < bestDist) {
        best = index;
        bestDist = dist;
      }
    });
    return best;
  };

  svg.addEventListener('mousemove', (event) => showPoint(indexAt(event)));
  svg.addEventListener('mouseleave', hidePoint);
  host.appendChild(svg);
  return host;
}

function loadAssistantStats() {
  chrome.storage.local.get(ASSISTANT_FORM_SUBMITS_KEY, (result) => {
    const raw = result?.[ASSISTANT_FORM_SUBMITS_KEY];
    const stamps = pruneAssistantFormSubmits(raw);
    if (Array.isArray(raw) && stamps.length !== raw.length) {
      chrome.storage.local.set({ [ASSISTANT_FORM_SUBMITS_KEY]: stamps });
    }
    renderAssistantStats(stamps);
  });
}

function toggleAssistantStats() {
  if (!assistantStatsEl || !toggleAssistantStatsBtn) return;
  const isOpen = assistantStatsEl.classList.toggle('open');
  toggleAssistantStatsBtn.textContent = isOpen ? 'Скрыть статистику ▲' : 'Статистика отправок ▼';
  if (isOpen) loadAssistantStats();
}

toggleAssistantStatsBtn?.addEventListener('click', toggleAssistantStats);

const linkRdpKeepAwake = document.getElementById('linkRdpKeepAwake');
const rdpKeepAwakeStatus = document.getElementById('rdpKeepAwakeStatus');
const toggleRdpKeepAwakeBtn = document.getElementById('toggleRdpKeepAwake');
const rdpKeepAwakeHelpEl = document.getElementById('rdpKeepAwakeHelp');

function base64ToBlob(data, mime) {
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime || 'application/octet-stream' });
}

function saveDownloadedFile(name, mime, data) {
  const url = URL.createObjectURL(base64ToBlob(data, mime));
  const link = document.createElement('a');
  link.href = url;
  link.download = name || 'RdpKeepAwake';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

linkRdpKeepAwake?.addEventListener('click', async () => {
  if (!rdpKeepAwakeStatus || linkRdpKeepAwake.disabled) return;
  linkRdpKeepAwake.disabled = true;
  rdpKeepAwakeStatus.hidden = false;
  rdpKeepAwakeStatus.textContent = 'Скачиваю…';
  try {
    const result = await chrome.runtime.sendMessage({ action: 'downloadKeepAwake' });
    if (!result?.success || !result.data) {
      const raw = result?.error || '';
      rdpKeepAwakeStatus.textContent = raw === 'Unknown action'
        ? 'Скрипт статистики ещё старый. В Apps Script нужно развернуть новую версию.'
        : (/DriveApp|разрешени/i.test(raw)
          ? 'Скрипту нужен доступ к Диску. В редакторе один раз запусти authorizeKeepAwakeFile и разреши доступ, затем разверни новую версию.'
          : (raw || 'Не удалось скачать'));
      return;
    }
    saveDownloadedFile(result.name, result.mime, result.data);
    rdpKeepAwakeStatus.textContent = 'Файл скачан';
  } catch (error) {
    rdpKeepAwakeStatus.textContent = 'Не удалось скачать';
  } finally {
    linkRdpKeepAwake.disabled = false;
  }
});

toggleRdpKeepAwakeBtn?.addEventListener('click', () => {
  if (!rdpKeepAwakeHelpEl || !toggleRdpKeepAwakeBtn) return;
  const isOpen = rdpKeepAwakeHelpEl.classList.toggle('open');
  toggleRdpKeepAwakeBtn.textContent = isOpen ? 'Что это ▲' : 'Что это ▼';
});
assistantStatsRange?.addEventListener('change', () => loadAssistantStats());

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes[ASSISTANT_FORM_SUBMITS_KEY]) return;
  renderAssistantStats(changes[ASSISTANT_FORM_SUBMITS_KEY].newValue);
});

// ==================== УЧЁТ ЗАЯВОК ====================
function updateTicketsUI(date, data) {
  if (!data) data = { entries: [], hours: 0, minutes: 0 };
  ticketEls.currentDate.textContent = date;

  const entries = data.entries || [];

  // Счётчики
  const closed = entries.filter(e => e.type === 'closed').length;
  const field  = entries.filter(e => e.type === 'field').length;
  ticketEls.countClosed.textContent = closed;
  ticketEls.countField.textContent  = field;
  ticketEls.countTotal.textContent  = entries.length;

  // Поля времени (не перетираем если пользователь сейчас вводит)
  if (document.activeElement !== ticketEls.workHours)   ticketEls.workHours.value   = data.hours   || 0;
  if (document.activeElement !== ticketEls.workMinutes) ticketEls.workMinutes.value = data.minutes || 0;

  // Производительность
  const h = parseInt(data.hours   || 0, 10);
  const m = parseInt(data.minutes || 0, 10);
  const totalH = h + (m / 60);
  const perfEl = ticketEls.performance;
  const perfValEl = perfEl.querySelector('.metric-value');
  if (totalH > 0) {
    const lunch = totalH >= 12 ? 1.75 : 0.75;
    const work = totalH - lunch;
    const perf = work > 0 ? (entries.length / work).toFixed(2) : 0;
    if (perfValEl) perfValEl.textContent = perf; else perfEl.textContent = 'Производительность: ' + perf;
  } else {
    if (perfValEl) perfValEl.textContent = '—'; else perfEl.textContent = 'Производительность: —';
  }

  // Процент закрытия
  const closureEl = ticketEls.closurePercent;
  const closureValEl = closureEl.querySelector('.metric-value');
  const perc = entries.length > 0 ? ((closed / entries.length) * 100).toFixed(1) : 0;
  if (closureValEl) closureValEl.textContent = perc + '%'; else closureEl.textContent = 'Процент закрытия: ' + perc + '%';

  // Счётчик записей в заголовке списка
  const entriesCountEl = document.getElementById('entriesCount');
  if (entriesCountEl) entriesCountEl.textContent = entries.length;

  // Список записей
  const ul = ticketEls.entries;
  if (!entries.length) {
    ul.innerHTML = '<li class="entry-empty">Записей за текущую смену пока нет</li>';
    return;
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
  }

  ul.innerHTML = entries.map((e, i) => {
    const isClosed = e.type === 'closed';
    const badgeClass = isClosed ? 'closed' : 'field';
    const badgeText  = isClosed ? 'Закрыто' : 'Выезд';
    const num  = e.number ? '#' + esc(e.number) : '';
    const com  = e.comment ? '<span class="entry-comment">' + esc(e.comment) + '</span>' : '';
    return (
      '<li class="entry" data-type="' + e.type + '" data-index="' + i + '" data-id="' + esc(e.id || '') + '">' +
        '<span class="entry-time">' + esc(e.time) + '</span>' +
        '<span class="entry-badge ' + badgeClass + '">' + badgeText + '</span>' +
        '<span class="entry-body">' +
          (num ? '<span class="entry-number">' + num + '</span>' : '') +
          com +
        '</span>' +
        '<button type="button" class="entry-delete" title="Удалить запись" aria-label="Удалить запись">×</button>' +
      '</li>'
    );
  }).join('');
}

async function addTicketEntry(type) {
  const num = ticketEls.ticketNumber.value.trim();
  const com = ticketEls.ticketComment.value.trim();
  if (!num && !com) return alert('Введите номер заявки или комментарий');
  
  const today = activeWorkingDate;
  const res = await chrome.storage.local.get(['requestsByDate']);
  const allData = res.requestsByDate || {};
  if (!allData[today]) allData[today] = { entries: [], hours: 0, minutes: 0 };
  
  const exists = allData[today].entries.some(e => 
    (num && e.number === num && e.type === type) || 
    (!num && com && e.comment === com && e.type === type)
  );
  
  if (exists) return alert('Уже добавлено');
  
  allData[today].entries.push({ id: generateId(), time: getTimeStr(), type, number: num, comment: com });
  trackEvent(type === 'closed' ? 'accounting_entry_closed' : 'accounting_entry_field');
  await chrome.storage.local.set({ requestsByDate: allData });
  ticketEls.ticketNumber.value = '';
  ticketEls.ticketComment.value = '';
}

// Текстовый отчёт по смене (без markdown, с эмодзи)
function buildAccountingReportText(dayData) {
  const entries = dayData.entries || [];
  const closed = entries.filter(e => e.type === 'closed').length;
  const field  = entries.filter(e => e.type === 'field').length;
  const h = parseInt(dayData.hours || 0, 10);
  const m = parseInt(dayData.minutes || 0, 10);
  const totalH = h + (m / 60);
  let perf = '0.00';
  if (totalH > 0) {
    const lunch = totalH >= 12 ? 1.75 : 0.75;
    const work = totalH - lunch;
    perf = work > 0 ? (entries.length / work).toFixed(2) : '0.00';
  }
  const perc = entries.length > 0 ? ((closed / entries.length) * 100).toFixed(1) : '0.0';
  return `✅ Закрыто: ${closed}\n🚗 На выезд: ${field}\n📊 Всего: ${entries.length}\nПроизводительность: ${perf} (за ${h}ч ${m}м)\n% закрытия: ${perc}%`;
}

async function copyAccountingReport() {
  const today = activeWorkingDate;
  const res = await chrome.storage.local.get(['requestsByDate']);
  const dayData = (res.requestsByDate && res.requestsByDate[today]) || { entries: [], hours: 0, minutes: 0 };
  const text = buildAccountingReportText(dayData);
  const lbl = ticketEls.copyReport ? ticketEls.copyReport.querySelector('.lbl') : null;
  let ok = false;
  try {
    await navigator.clipboard.writeText(text);
    ok = true;
  } catch (err) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      ok = document.execCommand('copy');
      document.body.removeChild(ta);
    } catch (e) { ok = false; }
  }
  if (ok) {
    if (lbl) {
      lbl.textContent = 'Скопировано! ✓';
      setTimeout(() => { lbl.textContent = 'Скопировать отчёт'; }, 2000);
    }
    trackEvent('accounting_report_copy');
  } else {
    alert('Не удалось скопировать отчёт');
  }
}

async function removeTicketEntryAt(index, id) {
  const today = activeWorkingDate;
  const res = await chrome.storage.local.get(['requestsByDate']);
  const allData = res.requestsByDate || {};
  const entries = allData[today] ? allData[today].entries : [];
  if (!entries.length) return;
  let idx = -1;
  if (id) idx = entries.findIndex(e => e.id === id);
  if (idx === -1 && index >= 0 && index < entries.length) idx = index;
  if (idx === -1) return;
  entries.splice(idx, 1);
  await chrome.storage.local.set({ requestsByDate: allData });
  trackEvent('accounting_entry_delete');
}

async function removeLastTicketEntry() {
  const today = activeWorkingDate;
  const res = await chrome.storage.local.get(['requestsByDate']);
  const allData = res.requestsByDate || {};
  if (allData[today]?.entries?.length) {
    allData[today].entries.pop();
    await chrome.storage.local.set({ requestsByDate: allData });
  }
}

async function saveTicketTime() {
  const today = activeWorkingDate;
  const res = await chrome.storage.local.get(['requestsByDate']);
  const allData = res.requestsByDate || {};
  if (!allData[today]) allData[today] = { entries: [] };
  
  allData[today].hours = parseInt(ticketEls.workHours.value) || 0;
  allData[today].minutes = parseInt(ticketEls.workMinutes.value) || 0;
  await chrome.storage.local.set({ requestsByDate: allData });
}

async function startNewDay() {
  if (!confirm('Начать новый день?')) return;
  
  const realToday = getTodayStr();
  activeWorkingDate = realToday;
  
  const res = await chrome.storage.local.get(['requestsByDate']);
  const allData = res.requestsByDate || {};
  allData[realToday] = { entries: [], hours: 0, minutes: 0 };
  
  await chrome.storage.local.set({ 
    requestsByDate: allData,
    currentWorkingDate: realToday
  });
  
  ticketEls.ticketNumber.value = '';
  ticketEls.ticketComment.value = '';
  ticketEls.workHours.value = 0;
  ticketEls.workMinutes.value = 0;

  // Перепланируем автосброс, чтобы следующий выстрел был через 24ч
  syncAutoResetAlarm();
}

async function finishDay() {
  const today = activeWorkingDate;
  const res = await chrome.storage.local.get(['requestsByDate']);
  const dayData = res.requestsByDate?.[today];
  if (!dayData || !dayData.entries.length) return alert('Нет данных для выгрузки');

  trackEvent('accounting_csv_export');

  let csv = '\uFEFFДата;Время;Тип;Номер;Комментарий\n';
  dayData.entries.forEach(e => {
    csv += `${today};${e.time};${e.type==='closed'?'Закрыто':'Выезд'};${e.number || ''};${e.comment || ''}\n`;
  });
  
  // Извлекаем чистое значение производительности (новая карточка .metric-value
  // или старый плоский текст) для аккуратного отчёта
  const perfValEl = ticketEls.performance.querySelector('.metric-value');
  const perfValue = perfValEl ? perfValEl.textContent.trim() : ticketEls.performance.textContent.replace(/^Производительность\s*:\s*/, '').trim();
  const closureValEl = ticketEls.closurePercent.querySelector('.metric-value');
  const closureValue = closureValEl ? closureValEl.textContent.trim() : '';

  csv += `\n;;ИТОГО;;\n;;Всего;${dayData.entries.length};`;
  csv += `\n;;Закрыто;${dayData.entries.filter(e => e.type === 'closed').length};`;
  csv += `\n;;На выезд;${dayData.entries.filter(e => e.type === 'field').length};`;
  csv += `\n;;Отработано;${ticketEls.workHours.value}ч ${ticketEls.workMinutes.value}м;`;
  csv += `\n;;Производительность;${perfValue};`;
  if (closureValue) csv += `\n;;Процент закрытия;${closureValue};`;

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `Otchet_${today}.csv`;
  link.click();
}

// Инициализация обработчиков для вкладки "Учёт заявок"
ticketEls.addClosed.onclick = () => addTicketEntry('closed');
ticketEls.addField.onclick = () => addTicketEntry('field');
ticketEls.removeLast.onclick = removeLastTicketEntry;
ticketEls.startNewDay.onclick = startNewDay;
ticketEls.finishDay.onclick = finishDay;
ticketEls.workHours.oninput = saveTicketTime;
ticketEls.workMinutes.oninput = saveTicketTime;
if (ticketEls.copyReport) ticketEls.copyReport.onclick = copyAccountingReport;
ticketEls.entries.addEventListener('click', (ev) => {
  const btn = ev.target.closest('.entry-delete');
  if (!btn) return;
  const li = btn.closest('li');
  if (!li) return;
  removeTicketEntryAt(parseInt(li.dataset.index, 10) || 0, li.dataset.id || '');
});

// ==================== ШАБЛОНЫ ====================
function getTemplateReorderMode() {
  return settings.templateReorderMode === 'drag' ? 'drag' : 'buttons';
}

function isTemplateDragReorder() {
  return getTemplateReorderMode() === 'drag';
}

function buildTemplateActionsHtml(template, index, total) {
  const reorderButtons = isTemplateDragReorder() ? '' : `
          <div class="template-reorder">
            <button type="button" class="reorder-btn move-up-btn" data-id="${template.id}" title="Выше" ${index === 0 ? 'disabled' : ''}>▲</button>
            <button type="button" class="reorder-btn move-down-btn" data-id="${template.id}" title="Ниже" ${index === total - 1 ? 'disabled' : ''}>▼</button>
          </div>`;

  const viewButton = isSafeTemplateImage(template.image) ? `
          <button type="button" class="action-btn view-image-btn" data-id="${template.id}" title="Посмотреть картинку">
            ${templateImageViewSvg()}
          </button>` : '';

  return `
        <div class="template-actions">
          ${reorderButtons}
          ${viewButton}
          <button class="action-btn copy-btn" data-id="${template.id}" title="Копировать">
            <img src="${getIconUrl('copy')}" alt="Копировать">
          </button>
          <button class="action-btn paste-btn" data-id="${template.id}" title="Вставить в сообщение">
            <img src="${getIconUrl('paste')}" alt="Вставить">
          </button>
          <button class="action-btn edit-btn" data-id="${template.id}" title="Редактировать">
            <img src="${getIconUrl('edit')}" alt="Редактировать">
          </button>
          <button class="action-btn delete-btn" data-id="${template.id}" title="Удалить">
            <img src="${getIconUrl('delete')}" alt="Удалить">
          </button>
        </div>`;
}

function buildTemplateBodyHtml(template, index, total) {
  return `
      <div class="template-header">
        <div style="flex: 1;">
          <h3 class="template-title">${escapeHtml(template.name)}${isSafeTemplateImage(template.image) ? `<span class="template-has-image" title="Есть картинка">${templateImageMarkSvg()}</span>` : ''}</h3>
          ${template.group ? `<div class="template-group">${escapeHtml(template.group)}</div>` : ''}
        </div>
        ${buildTemplateActionsHtml(template, index, total)}
      </div>
      <p class="template-body">${escapeHtml(template.body)}</p>`;
}

function buildTemplateItemHtml(template, index, total) {
  const dragClass = isTemplateDragReorder() ? ' template-item--drag' : '';
  const body = buildTemplateBodyHtml(template, index, total);

  if (isTemplateDragReorder()) {
    return `
    <div class="template-item${dragClass}" data-id="${template.id}">
      <div class="template-drag-handle" draggable="true" title="Перетащите для изменения порядка" aria-label="Перетащите для изменения порядка">
        <span class="template-drag-grip" aria-hidden="true"></span>
      </div>
      <div class="template-item-content">${body}</div>
    </div>`;
  }

  return `
    <div class="template-item${dragClass}" data-id="${template.id}">
      ${body}
    </div>`;
}

function renderTemplates() {
  const selectedGroup = groupFilter.value;
  const filteredTemplates = selectedGroup ? 
    templates.filter(t => t.group === selectedGroup) : 
    templates;

  if (filteredTemplates.length === 0) {
    templatesList.innerHTML = `
      <div class="empty-state">
        <p>Шаблонов пока нет</p>
        <p>Нажмите "Добавить", чтобы создать первый шаблон</p>
      </div>
    `;
    return;
  }

  templatesList.innerHTML = filteredTemplates
    .map((template, index) => buildTemplateItemHtml(template, index, filteredTemplates.length))
    .join('');

  addEventListenersToButtons();
  if (isTemplateDragReorder()) initTemplateDragDrop();
}

function getVisibleTemplates() {
  const selectedGroup = groupFilter.value;
  return selectedGroup
    ? templates.filter((t) => t.group === selectedGroup)
    : [...templates];
}

function applyTemplateReorder(visible) {
  const selectedGroup = groupFilter.value;
  if (!selectedGroup) {
    templates = visible;
  } else {
    let groupIdx = 0;
    templates = templates.map((t) => {
      if (t.group === selectedGroup) return visible[groupIdx++];
      return t;
    });
  }
  saveTemplates();
  renderTemplates();
  trackEvent('popup_template_reorder');
}

function moveTemplate(id, direction) {
  const visible = getVisibleTemplates();
  const idx = visible.findIndex((t) => t.id === id);
  const targetIdx = idx + direction;
  if (idx === -1 || targetIdx < 0 || targetIdx >= visible.length) return;
  [visible[idx], visible[targetIdx]] = [visible[targetIdx], visible[idx]];
  applyTemplateReorder(visible);
}

let draggedTemplateId = null;

function reorderTemplatesByDrag(sourceId, targetId) {
  if (!sourceId || !targetId || sourceId === targetId) return;
  const visible = getVisibleTemplates();
  const sourceIdx = visible.findIndex((t) => t.id === sourceId);
  const targetIdx = visible.findIndex((t) => t.id === targetId);
  if (sourceIdx === -1 || targetIdx === -1) return;
  const [moved] = visible.splice(sourceIdx, 1);
  visible.splice(targetIdx, 0, moved);
  applyTemplateReorder(visible);
}

function initTemplateDragDrop() {
  const items = templatesList.querySelectorAll('.template-item--drag');
  if (!items.length) return;

  items.forEach((item) => {
    const handle = item.querySelector('.template-drag-handle');
    if (!handle) return;

    handle.addEventListener('dragstart', (e) => {
      draggedTemplateId = item.dataset.id;
      item.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', draggedTemplateId);
    });

    handle.addEventListener('dragend', () => {
      item.classList.remove('dragging');
      templatesList.querySelectorAll('.template-item').forEach((el) => {
        el.classList.remove('drag-over');
      });
      draggedTemplateId = null;
    });

    item.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      templatesList.querySelectorAll('.template-item').forEach((el) => {
        el.classList.toggle('drag-over', el === item && el.dataset.id !== draggedTemplateId);
      });
    });

    item.addEventListener('dragleave', (e) => {
      if (!item.contains(e.relatedTarget)) {
        item.classList.remove('drag-over');
      }
    });

    item.addEventListener('drop', (e) => {
      e.preventDefault();
      item.classList.remove('drag-over');
      reorderTemplatesByDrag(e.dataTransfer.getData('text/plain') || draggedTemplateId, item.dataset.id);
    });
  });
}

function renderGroupFilter() {
  const currentValue = groupFilter.value;
  
  groupFilter.innerHTML = '<option value="">Все группы</option>' +
    groups.map(g => `<option value="${escapeHtml(g)}">${escapeHtml(g)}</option>`).join('') +
    '<option value="manage_groups" class="manage-groups-option">Управление группами</option>';

  if (currentValue && groups.includes(currentValue)) {
    groupFilter.value = currentValue;
  } else if (currentValue === "manage_groups") {
    openGroupsModal();
    groupFilter.value = "";
  }
}

function renderTemplateGroupSelect() {
  templateGroup.innerHTML = '<option value="">Без группы</option>' +
    groups.map(g => `<option value="${escapeHtml(g)}">${escapeHtml(g)}</option>`).join('');
}

function renderGroupsList() {
  if (groups.length === 0) {
    groupsList.innerHTML = '<p style="text-align: center; color: #666; padding: 20px;">Групп пока нет</p>';
    return;
  }

  groupsList.innerHTML = groups.map(g => `
    <div class="group-item">
      <span>${escapeHtml(g)}</span>
      <div class="group-actions">
        <button class="action-btn delete-btn" data-group="${escapeHtml(g)}" title="Удалить">
          <img src="${getIconUrl('delete')}" alt="Удалить">
        </button>
      </div>
    </div>
  `).join('');

  addGroupDeleteListeners();
}

// ==================== ОБРАБОТЧИКИ ====================
function addEventListenersToButtons() {
  templatesList.removeEventListener('click', handleTemplateActions);
  templatesList.addEventListener('click', handleTemplateActions);
}

function handleTemplateActions(e) {
  const button = e.target.closest('.action-btn, .reorder-btn');
  if (!button || button.disabled) return;

  const id = button.dataset.id;

  if (button.classList.contains('move-up-btn')) {
    moveTemplate(id, -1);
  } else if (button.classList.contains('move-down-btn')) {
    moveTemplate(id, 1);
  } else if (button.classList.contains('view-image-btn')) {
    const template = templates.find(t => t.id === id);
    if (template) openTemplateImagePreview(template.image);
  } else if (button.classList.contains('copy-btn')) {
    copyTemplateToClipboard(id);
  } else if (button.classList.contains('paste-btn')) {
    pasteTemplateToMessage(id);
  } else if (button.classList.contains('edit-btn')) {
    editTemplate(id);
  } else if (button.classList.contains('delete-btn')) {
    deleteTemplate(id);
  }
}

function addGroupDeleteListeners() {
  groupsList.removeEventListener('click', handleGroupDelete);
  groupsList.addEventListener('click', handleGroupDelete);
}

function handleGroupDelete(e) {
  const btn = e.target.closest('.delete-btn');
  if (btn) {
    deleteGroup(btn.dataset.group);
  }
}

// ==================== ДЕЙСТВИЯ С ШАБЛОНАМИ ====================
function copyTemplateToClipboard(id) {
  const template = templates.find(t => t.id === id);
  if (!template) return;

  trackEvent('popup_template_copy');
  navigator.clipboard.writeText(template.body).catch(err => {
    const textArea = document.createElement('textarea');
    textArea.value = template.body;
    document.body.appendChild(textArea);
    textArea.select();
    document.execCommand('copy');
    document.body.removeChild(textArea);
  });
}

function pasteTemplateToMessage(id) {
  const template = templates.find(t => t.id === id);
  if (!template) return;

  trackEvent('popup_template_paste');
  chrome.tabs.query({active: true, currentWindow: true}, (tabs) => {
    if (tabs[0]?.id) {
      chrome.tabs.sendMessage(tabs[0].id, {
        action: 'insertTemplate',
        text: template.body,
        image: isSafeTemplateImage(template.image) ? template.image : '',
        imageName: template.imageName || ''
      }, (response) => {
        if (response?.success) {
          window.close();
        }
      });
    }
  });
}

function editTemplate(id) {
  const template = templates.find(t => t.id === id);
  if (!template) return;

  modalTitle.textContent = 'Редактировать шаблон';
  templateId.value = template.id;
  templateName.value = template.name;
  templateGroup.value = template.group || '';
  templateText.value = template.body;
  setTemplateImageDraft(isSafeTemplateImage(template.image)
    ? { dataUrl: template.image, name: safeTemplateImageName(template.imageName) }
    : null);
  modalOverlay.style.display = 'flex';
  templateName.focus();
}

function deleteTemplate(id) {
  if (confirm('Удалить этот шаблон?')) {
    templates = templates.filter(t => t.id !== id);
    saveTemplates();
    renderTemplates();
  }
}

function addGroup() {
  const groupName = newGroupName.value.trim();
  if (!groupName) {
    alert('Введите название группы');
    return;
  }
  if (groups.includes(groupName)) {
    alert('Группа уже существует');
    return;
  }

  groups.push(groupName);
  saveGroups();
  renderGroupFilter();
  renderTemplateGroupSelect();
  renderGroupsList();
  newGroupName.value = '';
}

function deleteGroup(groupName) {
  if (!confirm(`Удалить группу "${groupName}"?`)) return;

  groups = groups.filter(g => g !== groupName);
  templates.forEach(t => {
    if (t.group === groupName) t.group = '';
  });

  saveGroups();
  saveTemplates();
  renderGroupFilter();
  renderTemplateGroupSelect();
  renderGroupsList();
  renderTemplates();
}

// ==================== УТИЛИТЫ ====================
function escapeHtml(unsafe) {
  return unsafe
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).substr(2);
}

// ==================== МОДАЛЬНЫЕ ОКНА ====================
function openAddModal() {
  modalTitle.textContent = 'Добавить шаблон';
  templateId.value = '';
  templateName.value = '';
  templateGroup.value = '';
  templateText.value = '';
  setTemplateImageDraft(null);
  modalOverlay.style.display = 'flex';
  templateName.focus();
}

function closeModal() {
  modalOverlay.style.display = 'none';
  templateForm.reset();
  setTemplateImageDraft(null);
}

function openGroupsModal() {
  groupsModalOverlay.style.display = 'flex';
  newGroupName.focus();
}

function closeGroupsModal() {
  groupsModalOverlay.style.display = 'none';
  newGroupName.value = '';
  groupFilter.value = "";
  renderTemplates();
}

// ==================== СОБЫТИЯ ====================
addTemplateBtn.addEventListener('click', openAddModal);
closeModalBtn.addEventListener('click', closeModal);
cancelBtn.addEventListener('click', closeModal);

groupFilter.addEventListener('change', function() {
  if (this.value === "manage_groups") {
    openGroupsModal();
    this.value = "";
  } else {
    renderTemplates();
  }
});

closeGroupsModalBtn.addEventListener('click', closeGroupsModal);
closeGroupsModalBtn2.addEventListener('click', closeGroupsModal);
addGroupBtn.addEventListener('click', addGroup);

newGroupName.addEventListener('keypress', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    addGroup();
  }
});

modalOverlay.addEventListener('click', (e) => {
  if (e.target === modalOverlay) closeModal();
});

groupsModalOverlay.addEventListener('click', (e) => {
  if (e.target === groupsModalOverlay) closeGroupsModal();
});

const TEMPLATE_IMAGE_MAX_EDGE = 1280;
const TEMPLATE_IMAGE_MAX_CHARS = 550000;
const TEMPLATE_IMAGE_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif'];

function isSafeTemplateImage(value) {
  if (typeof value !== 'string') return false;
  if (value.length < 32 || value.length > TEMPLATE_IMAGE_MAX_CHARS) return false;
  return /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
}

function safeTemplateImageName(name) {
  const base = String(name || 'image.jpg').split(/[/\\]/).pop().slice(0, 80);
  const clean = base.replace(/[^\w.\- ()\u0400-\u04FF]+/g, '_') || 'image';
  return /\.jpe?g$/i.test(clean) ? clean : `${clean.replace(/\.(png|webp|gif)$/i, '')}.jpg`;
}

function templateImageMarkSvg() {
  return '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z"/></svg>';
}

function templateImageViewSvg() {
  return '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z"/></svg>';
}

function renderTemplateImageField() {
  const hasImage = Boolean(templateImageDraft && isSafeTemplateImage(templateImageDraft.dataUrl));
  if (templateImageEmpty) templateImageEmpty.hidden = hasImage;
  if (templateImageSet) templateImageSet.hidden = !hasImage;
  if (templateImageStatus) templateImageStatus.hidden = !templateImageBusy;
  [templateImagePick, templateImageReplace, templateImageRemove, templateImageView].forEach((btn) => {
    if (btn) btn.disabled = templateImageBusy;
  });
}

function setTemplateImageDraft(image) {
  templateImageRequest += 1;
  templateImageBusy = false;
  templateImageDraft = image;
  renderTemplateImageField();
}

function openTemplateImagePreview(dataUrl) {
  if (!templateImagePreview || !templateImagePreviewImg || !isSafeTemplateImage(dataUrl)) return;
  templateImagePreviewImg.src = dataUrl;
  templateImagePreview.hidden = false;
}

function closeTemplateImagePreview() {
  if (templateImagePreviewImg) templateImagePreviewImg.removeAttribute('src');
  if (templateImagePreview) templateImagePreview.hidden = true;
}

function encodeTemplateImage(img) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const steps = [
    [TEMPLATE_IMAGE_MAX_EDGE, 0.82],
    [TEMPLATE_IMAGE_MAX_EDGE, 0.7],
    [TEMPLATE_IMAGE_MAX_EDGE, 0.55],
    [960, 0.7],
    [960, 0.55],
    [720, 0.65],
    [720, 0.5],
    [480, 0.6]
  ];
  for (const [edge, quality] of steps) {
    const scale = Math.min(1, edge / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    canvas.width = width;
    canvas.height = height;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    if (dataUrl.length <= TEMPLATE_IMAGE_MAX_CHARS) return dataUrl;
  }
  return null;
}

function compressTemplateImage(file) {
  return new Promise((resolve, reject) => {
    const allowed = TEMPLATE_IMAGE_TYPES.includes(file.type) || /\.(jpe?g|png|webp|gif)$/i.test(file.name || '');
    if (!allowed) {
      reject(new Error('Можно добавить JPEG, PNG, WEBP или GIF'));
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      reject(new Error('Файл больше 15 МБ'));
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const dataUrl = encodeTemplateImage(img);
      if (!dataUrl) {
        reject(new Error('Не удалось сжать картинку'));
        return;
      }
      resolve({ dataUrl, name: safeTemplateImageName(file.name) });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Не удалось прочитать картинку'));
    };
    img.src = url;
  });
}

function pickTemplateImage() {
  templateImageInput?.click();
}

async function onTemplateImagePicked(file) {
  const requestId = ++templateImageRequest;
  templateImageBusy = true;
  renderTemplateImageField();
  try {
    const image = await compressTemplateImage(file);
    if (requestId !== templateImageRequest) return;
    templateImageDraft = image;
  } catch (err) {
    if (requestId !== templateImageRequest) return;
    alert(err.message || 'Не удалось добавить картинку');
  } finally {
    if (requestId === templateImageRequest) {
      templateImageBusy = false;
      renderTemplateImageField();
    }
  }
}

templateImagePick?.addEventListener('click', pickTemplateImage);
templateImageReplace?.addEventListener('click', pickTemplateImage);
templateImageRemove?.addEventListener('click', () => setTemplateImageDraft(null));
templateImageView?.addEventListener('click', () => {
  if (templateImageDraft) openTemplateImagePreview(templateImageDraft.dataUrl);
});
templateImageInput?.addEventListener('change', () => {
  const file = templateImageInput.files?.[0];
  templateImageInput.value = '';
  if (file) onTemplateImagePicked(file);
});
document.getElementById('templateImagePreviewClose')?.addEventListener('click', closeTemplateImagePreview);
templateImagePreview?.addEventListener('click', (e) => {
  if (e.target === templateImagePreview) closeTemplateImagePreview();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && templateImagePreview && !templateImagePreview.hidden) {
    e.preventDefault();
    e.stopPropagation();
    closeTemplateImagePreview();
  }
});

templateForm.addEventListener('submit', (e) => {
  e.preventDefault();

  const id = templateId.value || generateId();
  const name = templateName.value.trim();
  const group = templateGroup.value;
  const body = templateText.value.trim();

  if (templateImageBusy) {
    alert('Подождите, картинка ещё обрабатывается');
    return;
  }

  if (!name || !body) {
    alert('Заполните все обязательные поля');
    return;
  }

  if (group && !groups.includes(group)) {
    groups.push(group);
    saveGroups();
    renderGroupFilter();
    renderTemplateGroupSelect();
    renderGroupsList();
  }

  const record = { id, name, group, body };
  if (templateImageDraft && isSafeTemplateImage(templateImageDraft.dataUrl)) {
    record.image = templateImageDraft.dataUrl;
    record.imageName = safeTemplateImageName(templateImageDraft.name);
  }

  const existingIndex = templates.findIndex(t => t.id === id);
  if (existingIndex !== -1) {
    templates[existingIndex] = record;
  } else {
    templates.push(record);
  }

  saveTemplates();
  renderTemplates();
  closeModal();
});

// ==================== ИНИЦИАЛИЗАЦИЯ ====================
document.addEventListener('DOMContentLoaded', () => {
  initImportExportPopup();
  trackEvent('popup_open');
  loadAllData();
});

// ==================== НАПОМИНАЛКА ====================
let reminders = [];

function formatReminderTime(timestamp) {
  const date = new Date(timestamp);
  const now = new Date();
  const isToday = date.toDateString() === now.toDateString();
  
  const timeStr = date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  
  if (isToday) {
    return `Сегодня ${timeStr}`;
  } else {
    const dateStr = date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
    return `${dateStr} ${timeStr}`;
  }
}

function getTimeStatus(reminder) {
  const now = Date.now();
  const diff = reminder.remindAt - now;
  
  if (reminder.notified) {
    return 'notified'; // Уведомление уже показано
  } else if (diff < 0) {
    return 'overdue'; // Просрочено
  } else if (diff < 60000) {
    return 'soon'; // Меньше минуты
  }
  return 'pending'; // Ожидает
}

function renderReminders() {
  if (reminders.length === 0) {
    remindersList.innerHTML = `
      <div class="reminder-empty">
        <p>Нет активных напоминаний</p>
        <p>Нажмите кнопку таймера в TTM, чтобы создать напоминание</p>
      </div>
    `;
    return;
  }
  
  // Сортируем по времени (ближайшие сначала)
  const sorted = [...reminders].sort((a, b) => a.remindAt - b.remindAt);
  
  remindersList.innerHTML = sorted.map(reminder => {
    const status = getTimeStatus(reminder);
    const statusClass = status === 'notified' ? 'notified' : status === 'overdue' ? 'overdue' : '';
    const statusText = status === 'notified' ? 'Выполнено' : 
                       status === 'overdue' ? 'Просрочено' : 
                       formatReminderTime(reminder.remindAt);
    
    return `
      <div class="reminder-item" data-id="${reminder.id}">
        <div class="reminder-header">
          <a class="reminder-ticket" href="${reminder.ticketUrl}" target="_blank" title="Открыть заявку">
            #${reminder.ticketNumber}
          </a>
          <span class="reminder-time ${statusClass}">${statusText}</span>
        </div>
        ${reminder.description ? `<div class="reminder-description">${escapeHtml(reminder.description)}</div>` : ''}
        <div class="reminder-actions">
          ${status !== 'notified' ? `<button class="reminder-btn reminder-btn-edit" data-id="${reminder.id}">
            Изменить время
          </button>` : ''}
          <button class="reminder-btn reminder-btn-delete" data-id="${reminder.id}">
            Удалить
          </button>
        </div>
      </div>
    `;
  }).join('');
  
  // Добавляем обработчики
  remindersList.querySelectorAll('.reminder-btn-delete').forEach(btn => {
    btn.addEventListener('click', () => deleteReminder(btn.dataset.id));
  });
  
  remindersList.querySelectorAll('.reminder-btn-edit').forEach(btn => {
    btn.addEventListener('click', () => editReminderTime(btn.dataset.id));
  });
}

async function loadReminders() {
  const result = await chrome.storage.local.get(['reminders']);
  reminders = result.reminders || [];
  renderReminders();
}

async function deleteReminder(id) {
  if (!confirm('Удалить это напоминание?')) return;
  
  await chrome.runtime.sendMessage({ action: 'removeReminder', reminderId: id });
  reminders = reminders.filter(r => r.id !== id);
  renderReminders();
}

function editReminderTime(id) {
  const reminder = reminders.find(r => r.id === id);
  if (!reminder) return;
  
  // Создаём модальное окно редактирования
  const existingModal = document.getElementById('edit-reminder-modal');
  if (existingModal) existingModal.remove();
  
  // Находим элемент напоминания, под которым нужно показать форму
  const reminderItem = document.querySelector(`.reminder-item[data-id="${id}"]`);
  
  // Определяем цвета в зависимости от темы
  const isDark = settings.darkMode;
  const bgColor = isDark ? '#16213e' : 'white';
  const textColor = isDark ? '#eaeaea' : '#333';
  const mutedColor = isDark ? '#888' : '#666';
  const borderColor = isDark ? '#2a3f5f' : '#c0d3e2';
  const inputBg = isDark ? '#1a1a2e' : 'white';
  
  const modal = document.createElement('div');
  modal.id = 'edit-reminder-modal';
  modal.innerHTML = `
    <div class="reminder-edit-content" style="
      position: relative;
      background: ${bgColor};
      border-radius: 8px;
      width: 100%;
      box-shadow: 0 4px 20px rgba(0, 0, 0, 0.3);
      border: 1px solid ${borderColor};
      margin-top: 10px;
    ">
        <div class="tsl-modal-header" style="
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 12px 16px;
          border-bottom: 1px solid ${borderColor};
        ">
          <h3 style="margin: 0; font-size: 14px; color: ${textColor};">Изменить время для #${reminder.ticketNumber}</h3>
          <button class="tsl-modal-close" style="background: none; border: none; font-size: 20px; cursor: pointer; color: ${mutedColor};">&times;</button>
        </div>
        <div class="tsl-modal-body" style="padding: 12px 16px;">
          <div class="tsl-form-group" style="margin-bottom: 12px;">
            <label style="display: block; margin-bottom: 6px; font-size: 12px; font-weight: 500; color: ${textColor};">Тип времени</label>
            <div style="display: flex; flex-wrap: wrap; gap: 12px;">
              <label style="display: flex; align-items: center; gap: 6px; cursor: pointer; font-size: 13px; white-space: nowrap; color: ${textColor};">
                <input type="radio" name="editTimerType" value="minutes" checked>
                <span>Через N минут</span>
              </label>
              <label style="display: flex; align-items: center; gap: 6px; cursor: pointer; font-size: 13px; white-space: nowrap; color: ${textColor};">
                <input type="radio" name="editTimerType" value="time">
                <span>В указанное время</span>
              </label>
            </div>
          </div>
          
          <div class="tsl-form-group tsl-minutes-group" style="margin-bottom: 12px;">
            <label style="display: block; margin-bottom: 4px; font-size: 12px; font-weight: 500; color: ${textColor};">Минуты</label>
            <input type="number" id="editTimerMinutes" placeholder="Например: 30" min="1" max="1440" style="
              width: 100%;
              padding: 8px 10px;
              border: 1px solid ${borderColor};
              border-radius: 4px;
              font-size: 13px;
              box-sizing: border-box;
              background: ${inputBg};
              color: ${textColor};
            ">
          </div>
          
          <div class="tsl-form-group tsl-time-group" style="display: none; margin-bottom: 12px;">
            <label style="display: block; margin-bottom: 4px; font-size: 12px; font-weight: 500; color: ${textColor};">Время (ЧЧ:ММ)</label>
            <input type="time" id="editTimerTime" style="
              width: 100%;
              padding: 8px 10px;
              border: 1px solid ${borderColor};
              border-radius: 4px;
              font-size: 13px;
              box-sizing: border-box;
              background: ${inputBg};
              color: ${textColor};
            ">
          </div>
          
          <div class="tsl-form-group" style="margin-bottom: 12px;">
            <label style="display: block; margin-bottom: 4px; font-size: 12px; font-weight: 500; color: ${textColor};">Описание</label>
            <textarea id="editTimerDescription" placeholder="Описание напоминания" rows="2" style="
              width: 100%;
              padding: 8px 10px;
              border: 1px solid ${borderColor};
              border-radius: 4px;
              font-size: 13px;
              box-sizing: border-box;
              resize: vertical;
              background: ${inputBg};
              color: ${textColor};
            ">${reminder.description || ''}</textarea>
          </div>
        </div>
        <div class="tsl-modal-footer" style="
          display: flex;
          justify-content: flex-end;
          gap: 8px;
          padding: 10px 16px;
          border-top: 1px solid ${borderColor};
        ">
          <button class="tsl-btn tsl-btn-secondary" id="editCancelBtn" style="
            padding: 6px 14px;
            border: none;
            border-radius: 4px;
            font-size: 13px;
            cursor: pointer;
            background: #6c757d;
            color: white;
          ">Отмена</button>
          <button class="tsl-btn tsl-btn-primary" id="editSaveBtn" style="
            padding: 6px 14px;
            border: none;
            border-radius: 4px;
            font-size: 13px;
            cursor: pointer;
            background: #007bff;
            color: white;
          ">Сохранить</button>
        </div>
      </div>
  `;
  
  // Добавляем модальное окно после конкретного элемента напоминания
  if (reminderItem) {
    reminderItem.parentNode.insertBefore(modal, reminderItem.nextSibling);
  } else {
    // Fallback - добавляем в конец списка
    remindersList.parentNode.insertBefore(modal, remindersList.nextSibling);
  }
  
  // Функция для закрытия
  const closeModal = () => {
    modal.remove();
  };
  
  // Обработчики
  const closeBtn = modal.querySelector('.tsl-modal-close');
  const cancelBtn = modal.querySelector('#editCancelBtn');
  const saveBtn = modal.querySelector('#editSaveBtn');
  const radioButtons = modal.querySelectorAll('input[name="editTimerType"]');
  const minutesGroup = modal.querySelector('.tsl-minutes-group');
  const timeGroup = modal.querySelector('.tsl-time-group');
  
  closeBtn.addEventListener('click', closeModal);
  cancelBtn.addEventListener('click', closeModal);
  
  // Переключение типа
  radioButtons.forEach(radio => {
    radio.addEventListener('change', (e) => {
      if (e.target.value === 'minutes') {
        minutesGroup.style.display = 'block';
        timeGroup.style.display = 'none';
      } else {
        minutesGroup.style.display = 'none';
        timeGroup.style.display = 'block';
      }
    });
  });
  
  // Сохранение
  saveBtn.addEventListener('click', () => {
    const timerType = modal.querySelector('input[name="editTimerType"]:checked').value;
    const minutes = modal.querySelector('#editTimerMinutes').value;
    const specificTime = modal.querySelector('#editTimerTime').value;
    const description = modal.querySelector('#editTimerDescription').value.trim();
    
    let newRemindAt = null;
    
    if (timerType === 'minutes') {
      if (!minutes) {
        alert('Укажите количество минут');
        return;
      }
      newRemindAt = Date.now() + (parseInt(minutes) * 60 * 1000);
    } else {
      if (!specificTime) {
        alert('Укажите время напоминания');
        return;
      }
      
      const [hours, mins] = specificTime.split(':').map(Number);
      const now = new Date();
      const targetDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hours, mins);
      
      if (targetDate.getTime() <= now.getTime()) {
        targetDate.setDate(targetDate.getDate() + 1);
      }
      
      newRemindAt = targetDate.getTime();
    }
    
    chrome.runtime.sendMessage({
      action: 'updateReminder',
      data: { id, remindAt: newRemindAt, description }
    }, (response) => {
      if (response?.success) {
        reminder.remindAt = newRemindAt;
        reminder.description = description;
        reminder.notified = false;
        renderReminders();
        closeModal();
      } else {
        alert('Ошибка при обновлении напоминания');
      }
    });
  });
}

// Слушаем изменения в storage для напоминаний
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.reminders) {
    reminders = changes.reminders.newValue || [];
    renderReminders();
  }
});

// ==================== ОБРАТНАЯ СВЯЗЬ ====================
const feedbackModalOverlay = document.getElementById('feedbackModalOverlay');
const feedbackForm = document.getElementById('feedbackForm');
const openFeedbackBtn = document.getElementById('openFeedbackBtn');
const closeFeedbackModalBtn = document.getElementById('closeFeedbackModalBtn');
const cancelFeedbackBtn = document.getElementById('cancelFeedbackBtn');

// Открытие модального окна
openFeedbackBtn.addEventListener('click', () => {
  feedbackModalOverlay.style.display = 'flex';
});

// Закрытие модального окна
function closeFeedbackModal() {
  feedbackModalOverlay.style.display = 'none';
  feedbackForm.reset();
}

closeFeedbackModalBtn.addEventListener('click', closeFeedbackModal);
cancelFeedbackBtn.addEventListener('click', closeFeedbackModal);

feedbackModalOverlay.addEventListener('click', (e) => {
  if (e.target === feedbackModalOverlay) {
    closeFeedbackModal();
  }
});

// Отправка отзыва
feedbackForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  
  const type = document.getElementById('feedbackType').value;
  const message = document.getElementById('feedbackMessage').value.trim();
  const email = document.getElementById('feedbackEmail').value.trim();
  
  if (!message) {
    alert('Введите сообщение');
    return;
  }
  
  const submitBtn = document.getElementById('submitFeedbackBtn');
  submitBtn.disabled = true;
  submitBtn.textContent = 'Отправка...';
  
  try {
    const data = await new Promise((resolve) => {
      chrome.runtime.sendMessage({
        action: 'sendFeedback',
        data: { type, message, email: email || null }
      }, resolve);
    });

    if (data?.success) {
      trackEvent('feedback_sent');
      alert('Спасибо за ваш отзыв!');
      closeFeedbackModal();
    } else {
      alert('Ошибка: ' + (data.error || 'Не удалось отправить'));
    }
  } catch (error) {
    console.error('Failed to send feedback:', error);
    alert('Не удалось отправить отзыв. Проверьте подключение к интернету.');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Отправить';
  }
});
