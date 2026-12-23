// content-ttm.js
// Для сайта ttm.rt.ru
// Добавляет кнопку для перехода на форму Ассистента, кнопку таймера, кнопку перехода в Onyma и кнопку перехода в SIPAL
// Версия 2.0 - конструктор комментариев Volga Help (отдельное окно, iframe заблокирован X-Frame-Options)

// ==================== ПЕРЕМЕННЫЕ ====================
const VOLGA_HELP_URL = 'https://volgahelp.ru/tag_api/comments/';
const COMMENT_BUILDER_POPUP_NAME = 'tsl-comment-builder';
const DEFAULT_COMMENT_BUILDER_POPUP = { width: 960, height: 900 };

let settings = { omnichatTemplates: true, ttmButton: true, accountingPanel: true, grafanaSSH: true, reminder: true, ttmOnyma: true, ttmSipal: true, ttmCommentBuilder: true, ttmQuickAccounting: true, omnichatTTMLinks: true, ttmAgoTags: true, ttmAgoAutoTime: true, ttmAgoDelayMinutes: 120, ttmPickupAuto: true, ttmPickupCommentText: 'Принята в работу', darkMode: false };
let isButtonAdded = false;
let settingsLoaded = false;
let lastUrl = window.location.href;
let lastVolgaHelpPasteTimestamp = 0;
let commentBuilderStylesInjected = false;
let commentBuilderPopup = null;

// ==================== АНАЛИТИКА ====================
function trackEvent(event) {
  try {
    chrome.runtime.sendMessage({ action: 'trackEvent', event });
  } catch (e) { /* service worker недоступен */ }
}

// ==================== УТИЛИТЫ ====================
function safelyExecute(callback, errorMsg = 'Ошибка') {
  try { return callback(); } 
  catch (e) { console.error(errorMsg + ':', e); return null; }
}

// ==================== АВТОПОИСК ИЗ OMNICHAT ====================
// Важно: один submit на одну целевую вкладку.
// Раньше: submit + click + 3×Enter и поиск во ВСЕХ открытых TTM → антиспам TTM.
// С обновления НТТМ поле не в шапке: его надо открыть кнопкой меню, и только один раз,
// иначе повторный клик закрывает окно.
const TTM_SEARCH_TTL_MS = 20000;
const TTM_SEARCH_RETRY_MS = 700;
const TTM_SEARCH_SUBMIT_DELAY_MS = 350;
const TTM_SEARCH_CLOSE_DELAY_MS = 700;
let ttmAutoSearchDone = false;
let ttmAutoSearchInProgress = false;
let ttmAutoSearchObserver = null;
let ttmAutoSearchTimer = null;
let ttmAutoSearchStopTimer = null;
let ttmQuickSearchOpenRequested = false;
let myTtmTabId = null;
let myTtmTabIdPromise = null;

function getMyTtmTabId() {
  if (myTtmTabId != null) return Promise.resolve(myTtmTabId);
  if (myTtmTabIdPromise) return myTtmTabIdPromise;

  myTtmTabIdPromise = new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage({ action: 'getTabId' }, (response) => {
        if (chrome.runtime.lastError) {
          myTtmTabIdPromise = null;
          resolve(null);
          return;
        }
        myTtmTabId = response?.tabId ?? null;
        resolve(myTtmTabId);
      });
    } catch (e) {
      myTtmTabIdPromise = null;
      resolve(null);
    }
  });
  return myTtmTabIdPromise;
}

function findTtmSearchInput() {
  return document.querySelector('ttm-ticket-quick-search input[data-qa-id="ttm-quick-search-compact-quick-search-input"]')
    || document.querySelector('[data-qa-id="ttm-quick-search-compact-quick-search-input"]')
    || document.querySelector('ttm-ticket-quick-search input[formcontrolname="quickSearchValue"]')
    || document.querySelector('app-ticket-global-search input[data-qa-id="ticket-global-search-input"]')
    || document.querySelector('[data-qa-id="ticket-global-search-input"]')
    || document.querySelector('app-ticket-global-search #searchField')
    || document.querySelector('#searchField')
    || document.querySelector('app-ticket-global-search input[formcontrolname="searchInputControl"]')
    || document.querySelector('input[formcontrolname="searchInputControl"]')
    || document.querySelector('app-ticket-global-search input.mat-input-element')
    || document.querySelector('input[placeholder*="быстрый поиск" i]');
}

function findTtmQuickSearchOpener() {
  return document.querySelector('[data-qa-id="main-menu-item-quick-search"]');
}

function ensureTtmQuickSearchOpen() {
  if (ttmQuickSearchOpenRequested || findTtmSearchInput()) return;
  const opener = findTtmQuickSearchOpener();
  if (!opener) return;
  ttmQuickSearchOpenRequested = true;
  opener.click();
  console.log('[TTM] Открываю быстрый поиск');
}

function setNativeInputValue(input, value) {
  const descriptor = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value');
  if (descriptor?.set) {
    descriptor.set.call(input, value);
  } else {
    input.value = value;
  }
  // Одно событие input — достаточно для Angular FormControl
  try {
    input.dispatchEvent(new InputEvent('input', { bubbles: true, data: value, inputType: 'insertText' }));
  } catch (e) {
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }
}

function closeTtmQuickSearch() {
  const closeButton = document.querySelector('[data-qa-id="ttm-quick-search-compact-close-button"]');
  if (!closeButton) return;
  closeButton.click();
  console.log('[TTM] Закрываю быстрый поиск');
}

function runTtmSearch(searchInput, searchValue) {
  setNativeInputValue(searchInput, searchValue);

  setTimeout(() => {
    try { searchInput.focus(); } catch (e) { /* ignore */ }

    // Ровно один способ отправки: кнопка поиска, иначе один Enter (keydown)
    const searchForm = searchInput.closest('form')
      || searchInput.closest('ttm-ticket-quick-search')?.querySelector('form')
      || searchInput.closest('app-ticket-global-search')?.querySelector('form');
    const searchButton = searchForm?.querySelector('button.search-button[type="submit"]')
      || document.querySelector('[data-qa-id="ticket-global-search-input-icon"]')?.closest('button')
      || searchForm?.querySelector('button[type="submit"]')
      || searchInput.closest('mat-form-field')?.querySelector('button.mat-focus-indicator')
      || searchInput.closest('mat-form-field')?.querySelector('button');

    if (searchButton) {
      searchButton.click();
      console.log('[TTM] Поиск (кнопка):', searchValue);
    } else {
      searchInput.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'Enter',
        code: 'Enter',
        keyCode: 13,
        which: 13,
        bubbles: true,
        cancelable: true
      }));
      console.log('[TTM] Поиск (Enter):', searchValue);
    }

    // Окно живёт отдельно от формы. Закрываем после submit, чтобы поиск успел уйти.
    // На старой шапке кнопки нет.
    setTimeout(closeTtmQuickSearch, TTM_SEARCH_CLOSE_DELAY_MS);
  }, TTM_SEARCH_SUBMIT_DELAY_MS);
}

function stopTtmAutoSearchWatchers() {
  if (ttmAutoSearchTimer) {
    clearTimeout(ttmAutoSearchTimer);
    ttmAutoSearchTimer = null;
  }
  if (ttmAutoSearchStopTimer) {
    clearTimeout(ttmAutoSearchStopTimer);
    ttmAutoSearchStopTimer = null;
  }
  if (ttmAutoSearchObserver) {
    ttmAutoSearchObserver.disconnect();
    ttmAutoSearchObserver = null;
  }
}

function isSearchDataForThisTab(data, tabId) {
  if (!data?.searchValue) return false;
  if (data.timestamp && Date.now() - data.timestamp > TTM_SEARCH_TTL_MS) return false;
  // С targetTabId — строго одна вкладка. Без него (legacy) — не трогаем чужие фоновые вкладки.
  if (data.targetTabId != null) {
    return tabId != null && Number(data.targetTabId) === Number(tabId);
  }
  return document.visibilityState === 'visible';
}

function fillSearchAndExecute() {
  if (ttmAutoSearchDone || ttmAutoSearchInProgress) return;
  ttmAutoSearchInProgress = true;

  getMyTtmTabId().then((tabId) => {
    chrome.storage.local.get(['ttmSearchData'], (result) => {
      ttmAutoSearchInProgress = false;

      if (ttmAutoSearchDone) return;

      const data = result.ttmSearchData;
      if (!data) {
        stopTtmAutoSearchWatchers();
        return;
      }

      if (!data.searchValue || (data.timestamp && Date.now() - data.timestamp > TTM_SEARCH_TTL_MS)) {
        chrome.storage.local.remove(['ttmSearchData']);
        stopTtmAutoSearchWatchers();
        return;
      }

      // Чужая вкладка — сразу выходим, не поллим
      if (!isSearchDataForThisTab(data, tabId)) {
        stopTtmAutoSearchWatchers();
        return;
      }

      const searchInput = findTtmSearchInput();
      if (!searchInput) {
        // Новая НТТМ: поле появляется только после одного клика по меню.
        // Старая: поле ещё не в DOM. Данные не удаляем, ждём retry/observer.
        ensureTtmQuickSearchOpen();
        return;
      }

      // Claim до submit, чтобы observer/retry не запустили второй поиск
      ttmAutoSearchDone = true;
      stopTtmAutoSearchWatchers();
      chrome.storage.local.remove(['ttmSearchData']);

      console.log('[TTM] Автопоиск:', data.searchValue);
      trackEvent('ttm_autosearch');
      runTtmSearch(searchInput, data.searchValue);
    });
  });
}

function initAutoSearch() {
  stopTtmAutoSearchWatchers();
  // Не сбрасываем done, если уже успешно искали в этой загрузке страницы
  // (повторный init только для новой порции данных — вызывающий код сбрасывает done)

  const scheduleRetry = () => {
    if (ttmAutoSearchDone) return;
    ttmAutoSearchTimer = setTimeout(() => {
      fillSearchAndExecute();
      if (!ttmAutoSearchDone) scheduleRetry();
    }, TTM_SEARCH_RETRY_MS);
  };

  // Сначала проверяем, наши ли это данные — иначе не вешаем observer
  getMyTtmTabId().then((tabId) => {
    chrome.storage.local.get(['ttmSearchData'], (result) => {
      const data = result.ttmSearchData;
      if (!data || !isSearchDataForThisTab(data, tabId)) {
        return;
      }

      fillSearchAndExecute();
      scheduleRetry();

      let observerDebounce = null;
      ttmAutoSearchObserver = new MutationObserver(() => {
        if (ttmAutoSearchDone) return;
        if (observerDebounce) clearTimeout(observerDebounce);
        observerDebounce = setTimeout(() => {
          if (ttmAutoSearchDone) return;
          if (findTtmSearchInput() || (!ttmQuickSearchOpenRequested && findTtmQuickSearchOpener())) {
            fillSearchAndExecute();
          }
        }, 250);
      });
      ttmAutoSearchObserver.observe(document.documentElement, { childList: true, subtree: true });

      ttmAutoSearchStopTimer = setTimeout(() => {
        if (!ttmAutoSearchDone) {
          stopTtmAutoSearchWatchers();
          chrome.storage.local.get(['ttmSearchData'], (r) => {
            const d = r.ttmSearchData;
            if (d && isSearchDataForThisTab(d, tabId)
                && d.timestamp && Date.now() - d.timestamp > TTM_SEARCH_TTL_MS) {
              chrome.storage.local.remove(['ttmSearchData']);
              console.warn('[TTM] Поле поиска не найдено за отведённое время');
            }
          });
        } else {
          stopTtmAutoSearchWatchers();
        }
      }, TTM_SEARCH_TTL_MS + 500);
    });
  });
}

// ==================== ПОЛУЧЕНИЕ ДАННЫХ ИЗ TTM ====================
function getIncidentNumber() {
  return safelyExecute(() => {
    const ticketIdEl = document.querySelector('[data-qa-id*="ticket-id"]');
    if (ticketIdEl) {
      const text = ticketIdEl.textContent?.trim();
      if (text) {
        const match = text.match(/\d+/);
        if (match) return match[0];
      }
    }
    
    const selectors = [
      '[data-qa-id*="incident"]',
      '[data-qa-id*="number"]',
      '.ticket-number',
      '[class*="incident-number"]',
      '[class*="ticket-id"]'
    ];
    
    for (const selector of selectors) {
      const el = document.querySelector(selector);
      if (el?.textContent) {
        const text = el.textContent.trim();
        const match = text.match(/\d+/);
        if (match) return match[0];
      }
    }
    
    const urlMatch = window.location.href.match(/id=(\d+)/);
    if (urlMatch) return urlMatch[1];
    
    const titleMatch = document.title.match(/#(\d+)/);
    if (titleMatch) return titleMatch[1];
    
    return '';
  }, 'Ошибка получения номера инцидента');
}

function parseTechnologyFromServiceName(serviceName) {
  if (!serviceName) return '';
  
  const text = serviceName.toLowerCase();
  
  const bracketMatch = serviceName.match(/\((fttx|xdsl|xpon|docsis)\)/i);
  if (bracketMatch) {
    const tech = bracketMatch[1].toUpperCase();
    if (tech === 'FTTX') return 'FTTx';
    if (tech === 'XDSL') return 'xDSL';
    if (tech === 'XPON') return 'xPON';
    if (tech === 'DOCSIS') return 'DOCSIS';
    return tech;
  }
  
  if (text.includes('fttx') || text.includes('fttb')) return 'FTTx';
  if (text.includes('xdsl') || text.includes('adsl') || text.includes('vdsl')) return 'xDSL';
  if (text.includes('xpon') || text.includes('gpon') || text.includes('pon')) return 'xPON';
  if (text.includes('docsis')) return 'DOCSIS';
  
  return '';
}

function getServiceName() {
  return safelyExecute(() => {
    const serviceNameEl = document.querySelector('[data-qa-id*="service-name"]');
    if (serviceNameEl) {
      const valueEl = serviceNameEl.querySelector('span, p') || serviceNameEl;
      const serviceName = valueEl?.textContent?.trim();
      if (serviceName) {
        return parseTechnologyFromServiceName(serviceName);
      }
    }
    
    const listItems = document.querySelectorAll('mat-list-item');
    for (const item of listItems) {
      const smallEl = item.querySelector('small.mat-line');
      if (smallEl && smallEl.textContent?.includes('Наименование услуги')) {
        const pEl = item.querySelector('p.mat-line');
        if (pEl?.textContent) {
          return parseTechnologyFromServiceName(pEl.textContent.trim());
        }
      }
    }
    
    return '';
  }, 'Ошибка получения наименования услуги');
}

function getClientRF() {
  return safelyExecute(() => {
    const rfEl = document.querySelector('[data-qa-id*="selected-rf"]');
    if (rfEl) {
      const valueEl = rfEl.querySelector('p.mat-line') || rfEl;
      const rfText = valueEl?.textContent?.trim();
      if (rfText) {
        return rfText.replace(/\s+/g, ' ').trim();
      }
    }
    
    const listItems = document.querySelectorAll('mat-list-item');
    for (const item of listItems) {
      const smallEl = item.querySelector('small.mat-line');
      if (smallEl && smallEl.textContent?.includes('РФ подключения')) {
        const pEl = item.querySelector('p.mat-line');
        if (pEl?.textContent) {
          return pEl.textContent.trim().replace(/\s+/g, ' ');
        }
      }
    }
    
    return '';
  }, 'Ошибка получения РФ клиента');
}

// Получение лицевого счёта (ИЛС клиента)
function getIlsAccount() {
  return safelyExecute(() => {
    // Способ 1: прямой поиск по data-qa-id с -value
    const valueEl = document.querySelector('[data-qa-id*="list-item-new-order-8"][data-qa-id*="-value"]');
    if (valueEl?.textContent) {
      return valueEl.textContent.trim();
    }
    
    // Способ 2: поиск по mat-list-item с data-qa-id содержащим "list-item-new-order-8"
    const listItems = document.querySelectorAll('mat-list-item');
    for (const item of listItems) {
      const qaId = item.getAttribute('data-qa-id') || '';
      if (qaId.includes('list-item-new-order-8')) {
        const pEl = item.querySelector('p');
        if (pEl?.textContent) {
          return pEl.textContent.trim();
        }
      }
    }
    
    // Способ 3: поиск по label "ИЛС клиента"
    for (const item of listItems) {
      const smallEl = item.querySelector('small');
      if (smallEl && smallEl.textContent?.includes('ИЛС клиента')) {
        const pEl = item.querySelector('p');
        if (pEl?.textContent) {
          return pEl.textContent.trim();
        }
        const divEl = item.querySelector('div.mat-line');
        if (divEl?.textContent) {
          return divEl.textContent.trim();
        }
      }
    }
    
    return '';
  }, 'Ошибка получения лицевого счёта');
}

// ==================== КОНСТРУКТОР: НЛС + КОНТАКТ ДЛЯ ДОЗВОНА ====================
const TTM_CLIENT_STORAGE_KEY = 'ttmClientByNls';
const TTM_CLIENT_TTL_MS = 60 * 60 * 1000;
const TTM_CLIENT_MAX_ENTRIES = 40;
const CONTACT_DIAL_RE = /Контакт\s+для\s+дозвона\s*:\s*(\d{10,11})/i;

/**
 * Верхний (первый в DOM) комментарий с «Контакт для дозвона: …».
 * Номер может меняться в ходе диалога — берём самый свежий визуально (сверху).
 */
function getContactDialPhone() {
  return safelyExecute(() => {
    const nodes = document.querySelectorAll('.comment__text');
    for (const el of nodes) {
      const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (!text || !/Контакт\s+для\s+дозвона/i.test(text)) continue;
      const m = text.match(CONTACT_DIAL_RE);
      if (m) return m[1];
    }

    // Fallback: sidebar «Телефон»
    const phoneEls = document.querySelectorAll('[data-qa-id*="contacts-contact-"][data-qa-id$="-phone"]');
    for (const el of phoneEls) {
      const raw = (el.textContent || '').replace(/Телефон/gi, '').replace(/\s+/g, '').trim();
      const digits = raw.match(/\d{10,11}/);
      if (digits) return digits[0];
    }
    return '';
  }, 'Ошибка получения контакта для дозвона') || '';
}

function formatContactDialLine(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  return `Контакт для дозвона: ${digits}`;
}

function pruneTtmClientMap(map) {
  const now = Date.now();
  const entries = Object.entries(map || {}).filter(([, v]) => {
    if (!v) return false;
    if (!v.updatedAt) return !!(v.phone || v.phoneLine);
    return now - v.updatedAt < TTM_CLIENT_TTL_MS * 2;
  });
  entries.sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0));
  const next = {};
  entries.slice(0, TTM_CLIENT_MAX_ENTRIES).forEach(([k, v]) => {
    next[k] = v;
  });
  return next;
}

/**
 * Публикует НЛС + телефон текущей карточки в storage (ключ = НЛС).
 * @returns {{ nls: string, phone: string, phoneLine: string, ticketNumber: string }|null}
 */
function publishTtmClientData() {
  const nls = String(getIlsAccount() || '').replace(/\s+/g, '');
  const phone = getContactDialPhone();
  const phoneLine = formatContactDialLine(phone);
  const ticketNumber = String(getIncidentNumber() || '');

  if (!nls) {
    return { nls: '', phone, phoneLine, ticketNumber };
  }

  const entry = {
    phone: phone || '',
    phoneLine: phoneLine || '',
    ticketNumber,
    updatedAt: Date.now()
  };

  try {
    chrome.storage.local.get([TTM_CLIENT_STORAGE_KEY], (result) => {
      const map = pruneTtmClientMap(result[TTM_CLIENT_STORAGE_KEY] || {});
      map[nls] = entry;
      chrome.storage.local.set({ [TTM_CLIENT_STORAGE_KEY]: map });
    });
  } catch (e) { /* ignore */ }

  return { nls, phone, phoneLine, ticketNumber };
}

// ==================== КНОПКА ====================
function createAssistantButton() {
  const button = document.createElement('button');
  button.setAttribute('mat-icon-button', '');
  button.className = 'mat-focus-indicator mat-tooltip-trigger mat-icon-button mat-button-base mat-primary';
  button.setAttribute('data-qa-id', 'assistant-form-btn');
  button.style.cssText = 'margin-left: 8px;';
  button.title = 'Открыть форму Ассистента';
  
  button.innerHTML = `
    <span class="mat-button-wrapper">
      <mat-icon role="img" class="mat-icon notranslate material-icons mat-icon-no-color" aria-hidden="true" data-mat-icon-type="font">support_agent</mat-icon>
    </span>
    <span matripple="" class="mat-ripple mat-button-ripple mat-button-ripple-round"></span>
    <span class="mat-button-focus-overlay"></span>
  `;
  
  button.addEventListener('click', () => {
    openAssistantForm();
  });
  
  return button;
}

// Кнопка перехода в Onyma
function createOnymaButton() {
  const button = document.createElement('button');
  button.setAttribute('mat-icon-button', '');
  button.className = 'mat-focus-indicator mat-tooltip-trigger mat-icon-button mat-button-base mat-primary';
  button.setAttribute('data-qa-id', 'onyma-btn');
  button.title = 'Найти в Onyma';
  
  button.innerHTML = `
    <span class="mat-button-wrapper">
      <mat-icon role="img" class="mat-icon notranslate material-icons mat-icon-no-color" aria-hidden="true" data-mat-icon-type="font">search</mat-icon>
    </span>
    <span matripple="" class="mat-ripple mat-button-ripple mat-button-ripple-round"></span>
    <span class="mat-button-focus-overlay"></span>
  `;
  
  button.addEventListener('click', () => {
    openOnyma();
  });
  
  return button;
}

// Кнопка перехода в SIPAL
function createSipalButton() {
  const button = document.createElement('button');
  button.setAttribute('mat-icon-button', '');
  button.className = 'mat-focus-indicator mat-tooltip-trigger mat-icon-button mat-button-base mat-primary';
  button.setAttribute('data-qa-id', 'sipal-btn');
  button.title = 'Найти в SIPAL';
  
  button.innerHTML = `
    <span class="mat-button-wrapper">
      <mat-icon role="img" class="mat-icon notranslate material-icons mat-icon-no-color" aria-hidden="true" data-mat-icon-type="font">location_searching</mat-icon>
    </span>
    <span matripple="" class="mat-ripple mat-button-ripple mat-button-ripple-round"></span>
    <span class="mat-button-focus-overlay"></span>
  `;
  
  button.addEventListener('click', () => {
    openSipal();
  });
  
  return button;
}

function addButtonToToolbar() {
  return safelyExecute(() => {
    const toolbar = document.querySelector('.tasks-toolbar');
    if (!toolbar) {
      return false;
    }
    
    // Добавляем кнопку Ассистента только если настройка включена
    if (settings.ttmButton !== false && !document.querySelector('[data-qa-id="assistant-form-btn"]')) {
      const assistantButton = createAssistantButton();
      toolbar.appendChild(assistantButton);
      console.log('[TTM] Кнопка Ассистента добавлена');
    }
    
    // Удаляем кнопку Ассистента если настройка выключена
    if (settings.ttmButton === false) {
      const existingAssistantBtn = document.querySelector('[data-qa-id="assistant-form-btn"]');
      if (existingAssistantBtn) existingAssistantBtn.remove();
    }
    
    if (settings.reminder && !document.querySelector('[data-qa-id="timer-btn"]')) {
      const timerButton = createTimerButton();
      toolbar.appendChild(timerButton);
      console.log('[TTM] Кнопка Таймера добавлена');
    }
    
    return true;
  }, 'Ошибка добавления кнопки');
}

// Добавление кнопки в quick-access toolbar (для Onyma)
function addOnymaButtonToQuickAccess() {
  return safelyExecute(() => {
    const quickAccessToolbar = document.querySelector('.quick-access__button-list');
    if (!quickAccessToolbar) {
      return false;
    }
    
    // Проверяем, включена ли настройка
    const isSettingEnabled = settings.ttmOnyma !== false;
    if (!isSettingEnabled) {
      const existingBtn = document.querySelector('[data-qa-id="onyma-btn"]');
      if (existingBtn) existingBtn.remove();
      return false;
    }
    
    // Получаем лицевой счёт
    const ilsAccount = getIlsAccount();
    
    // Проверяем, начинается ли с цифры 4
    if (!ilsAccount || !ilsAccount.startsWith('4')) {
      const existingBtn = document.querySelector('[data-qa-id="onyma-btn"]');
      if (existingBtn) existingBtn.remove();
      return false;
    }
    
    // Добавляем кнопку если её нет
    if (!document.querySelector('[data-qa-id="onyma-btn"]')) {
      const onymaButton = createOnymaButton();
      quickAccessToolbar.appendChild(onymaButton);
      console.log('[TTM] Кнопка Onyma добавлена, ИЛС:', ilsAccount);
    }
    
    return true;
  }, 'Ошибка добавления кнопки Onyma');
}

// Добавление кнопки SIPAL в quick-access toolbar
function addSipalButtonToQuickAccess() {
  return safelyExecute(() => {
    const quickAccessToolbar = document.querySelector('.quick-access__button-list');
    if (!quickAccessToolbar) {
      return false;
    }
    
    // Проверяем, включена ли настройка
    const isSettingEnabled = settings.ttmSipal !== false;
    if (!isSettingEnabled) {
      const existingBtn = document.querySelector('[data-qa-id="sipal-btn"]');
      if (existingBtn) existingBtn.remove();
      return false;
    }
    
    // Получаем лицевой счёт
    const ilsAccount = getIlsAccount();
    
    // Проверяем, начинается ли с цифры 2
    if (!ilsAccount || !ilsAccount.startsWith('2')) {
      const existingBtn = document.querySelector('[data-qa-id="sipal-btn"]');
      if (existingBtn) existingBtn.remove();
      return false;
    }
    
    // Добавляем кнопку если её нет
    if (!document.querySelector('[data-qa-id="sipal-btn"]')) {
      const sipalButton = createSipalButton();
      quickAccessToolbar.appendChild(sipalButton);
      console.log('[TTM] Кнопка SIPAL добавлена, ИЛС:', ilsAccount);
    }
    
    return true;
  }, 'Ошибка добавления кнопки SIPAL');
}

// ==================== ОТКРЫТИЕ ФОРМЫ ====================
function openAssistantForm() {
  trackEvent('ttm_assistant_click');
  safelyExecute(() => {
    const incidentNumber = getIncidentNumber();
    const serviceName = getServiceName();
    const clientRF = getClientRF();
    
    console.log('[TTM] Данные:', { incidentNumber, serviceName, clientRF });
    
    const formData = {
      incidentNumber,
      serviceName,
      clientRF,
      timestamp: Date.now()
    };

    // Данные + targetTabId выставляет background после создания вкладки формы,
    // чтобы другие уже открытые вкладки формы/TTM не подхватили чужую заявку.
    chrome.runtime.sendMessage({
      action: 'openAssistantForm',
      url: 'https://bzbti.rt.ru/vip/ispolzovanie-assistenta/',
      formData
    }, (response) => {
      if (chrome.runtime.lastError) {
        console.error('[TTM] openAssistantForm:', chrome.runtime.lastError.message);
        return;
      }
      if (!response?.success) {
        console.error('[TTM] Не удалось открыть форму:', response?.error);
      }
    });
  }, 'Ошибка при открытии формы');
}

// ==================== ОТКРЫТИЕ ONYMA ====================
function openOnyma() {
  trackEvent('ttm_onyma_click');
  safelyExecute(() => {
    const ilsAccount = getIlsAccount();
    
    if (!ilsAccount) {
      alert('Не удалось найти лицевой счёт');
      return;
    }
    
    console.log('[TTM] Открытие Onyma с ИЛС:', ilsAccount);
    
    // Сохраняем ИЛС для передачи на страницу Onyma
    chrome.storage.local.set({ onymaSearchData: { ilsAccount, timestamp: Date.now() } }, () => {
      chrome.runtime.sendMessage({
        action: 'openForm',
        url: 'https://onymaweb.south.rt.ru/onyma/main/dogsearch.htms'
      });
    });
  }, 'Ошибка при открытии Onyma');
}

// ==================== ОТКРЫТИЕ SIPAL ====================
function openSipal() {
  trackEvent('ttm_sipal_click');
  safelyExecute(() => {
    const ilsAccount = getIlsAccount();
    
    if (!ilsAccount) {
      alert('Не удалось найти лицевой счёт');
      return;
    }
    
    console.log('[TTM] Открытие SIPAL с ИЛС:', ilsAccount);
    
    // Сохраняем ИЛС для передачи на страницу SIPAL
    chrome.storage.local.set({ sipalSearchData: { ilsAccount, timestamp: Date.now() } }, () => {
      chrome.runtime.sendMessage({
        action: 'openForm',
        url: 'http://sipal.sz.rt.ru/index.php'
      });
    });
  }, 'Ошибка при открытии SIPAL');
}

// ==================== ТАЙМЕР / НАПОМИНАЛКА ====================
function createTimerButton() {
  const button = document.createElement('button');
  button.setAttribute('mat-icon-button', '');
  button.className = 'mat-focus-indicator mat-tooltip-trigger mat-icon-button mat-button-base mat-primary';
  button.setAttribute('data-qa-id', 'timer-btn');
  button.style.cssText = 'margin-left: 8px;';
  button.title = 'Поставить напоминание';
  
  button.innerHTML = `
    <span class="mat-button-wrapper">
      <mat-icon role="img" class="mat-icon notranslate material-icons mat-icon-no-color" aria-hidden="true" data-mat-icon-type="font">timer</mat-icon>
    </span>
    <span matripple="" class="mat-ripple mat-button-ripple mat-button-ripple-round"></span>
    <span class="mat-button-focus-overlay"></span>
  `;
  
  button.addEventListener('click', () => {
    trackEvent('ttm_timer_click');
    openTimerModal();
  });
  
  return button;
}

function openTimerModal() {
  const existingModal = document.getElementById('tsl-timer-modal');
  if (existingModal) {
    existingModal.remove();
    return;
  }
  
  const incidentNumber = getIncidentNumber();
  const ticketUrl = window.location.href;
  
  const isDark = settings.darkMode;
  const bgColor = isDark ? '#16213e' : 'white';
  const textColor = isDark ? '#eaeaea' : '#333';
  const mutedColor = isDark ? '#888' : '#666';
  const borderColor = isDark ? '#2a3f5f' : '#e0e0e0';
  const inputBg = isDark ? '#1a1a2e' : 'white';
  
  const modal = document.createElement('div');
  modal.id = 'tsl-timer-modal';
  modal.innerHTML = `
    <div class="tsl-modal-overlay">
      <div class="tsl-modal-content">
        <div class="tsl-modal-header">
          <h3>⏰ Напоминание для заявки #${incidentNumber}</h3>
          <button class="tsl-modal-close">&times;</button>
        </div>
        <div class="tsl-modal-body">
          <div class="tsl-form-group">
            <label>Тип напоминания</label>
            <div class="tsl-radio-group">
              <label class="tsl-radio">
                <input type="radio" name="timerType" value="minutes" checked>
                <span>Через N минут</span>
              </label>
              <label class="tsl-radio">
                <input type="radio" name="timerType" value="time">
                <span>В указанное время</span>
              </label>
            </div>
          </div>
          
          <div class="tsl-form-group tsl-minutes-group">
            <label for="timerMinutes">Минуты</label>
            <input type="number" id="timerMinutes" placeholder="Например: 30" min="1" max="1440">
          </div>
          
          <div class="tsl-form-group tsl-time-group" style="display: none;">
            <label for="timerTime">Время (ЧЧ:ММ)</label>
            <input type="time" id="timerTime">
          </div>
          
          <div class="tsl-form-group">
            <label for="timerDescription">Описание (необязательно)</label>
            <textarea id="timerDescription" placeholder="Например: Перезвонить клиенту" rows="2"></textarea>
          </div>
        </div>
        <div class="tsl-modal-footer">
          <button class="tsl-btn tsl-btn-secondary" id="tslCancelTimer">Отмена</button>
          <button class="tsl-btn tsl-btn-primary" id="tslSaveTimer">Сохранить</button>
        </div>
      </div>
    </div>
  `;
  
  const style = document.createElement('style');
  style.textContent = `
    #tsl-timer-modal .tsl-modal-overlay {
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      bottom: 0;
      background: rgba(0, 0, 0, 0.5);
      display: flex;
      justify-content: center;
      align-items: center;
      z-index: 999999;
    }
    
    #tsl-timer-modal .tsl-modal-content {
      background: ${bgColor};
      border-radius: 8px;
      width: 360px;
      max-width: 90vw;
      box-shadow: 0 4px 20px rgba(0, 0, 0, 0.3);
    }
    
    #tsl-timer-modal .tsl-modal-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 16px;
      border-bottom: 1px solid ${borderColor};
    }
    
    #tsl-timer-modal .tsl-modal-header h3 {
      margin: 0;
      font-size: 16px;
      color: ${textColor};
    }
    
    #tsl-timer-modal .tsl-modal-close {
      background: none;
      border: none;
      font-size: 24px;
      cursor: pointer;
      color: ${mutedColor};
      padding: 0;
      line-height: 1;
    }
    
    #tsl-timer-modal .tsl-modal-body {
      padding: 16px;
    }
    
    #tsl-timer-modal .tsl-form-group {
      margin-bottom: 16px;
    }
    
    #tsl-timer-modal .tsl-form-group label {
      display: block;
      margin-bottom: 6px;
      font-size: 13px;
      font-weight: 500;
      color: ${textColor};
    }
    
    #tsl-timer-modal .tsl-form-group input[type="number"],
    #tsl-timer-modal .tsl-form-group input[type="time"],
    #tsl-timer-modal .tsl-form-group textarea {
      width: 100%;
      padding: 10px 12px;
      border: 1px solid ${borderColor};
      border-radius: 4px;
      font-size: 14px;
      box-sizing: border-box;
      background: ${inputBg};
      color: ${textColor};
    }
    
    #tsl-timer-modal .tsl-form-group textarea {
      resize: vertical;
    }
    
    #tsl-timer-modal .tsl-radio-group {
      display: flex;
      gap: 16px;
    }
    
    #tsl-timer-modal .tsl-radio {
      display: flex;
      align-items: center;
      gap: 6px;
      cursor: pointer;
      font-size: 13px;
      color: ${textColor};
    }
    
    #tsl-timer-modal .tsl-radio input[type="radio"] {
      margin: 0;
    }
    
    #tsl-timer-modal .tsl-modal-footer {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
      padding: 12px 16px;
      border-top: 1px solid ${borderColor};
    }
    
    #tsl-timer-modal .tsl-btn {
      padding: 8px 16px;
      border: none;
      border-radius: 4px;
      font-size: 14px;
      cursor: pointer;
      transition: background 0.2s;
    }
    
    #tsl-timer-modal .tsl-btn-primary {
      background: #007bff;
      color: white;
    }
    
    #tsl-timer-modal .tsl-btn-primary:hover {
      background: #0056b3;
    }
    
    #tsl-timer-modal .tsl-btn-secondary {
      background: #6c757d;
      color: white;
    }
    
    #tsl-timer-modal .tsl-btn-secondary:hover {
      background: #5a6268;
    }
  `;
  
  document.head.appendChild(style);
  document.body.appendChild(modal);
  
  const closeBtn = modal.querySelector('.tsl-modal-close');
  const cancelBtn = modal.querySelector('#tslCancelTimer');
  const saveBtn = modal.querySelector('#tslSaveTimer');
  const radioButtons = modal.querySelectorAll('input[name="timerType"]');
  const minutesGroup = modal.querySelector('.tsl-minutes-group');
  const timeGroup = modal.querySelector('.tsl-time-group');
  
  closeBtn.addEventListener('click', () => modal.remove());
  cancelBtn.addEventListener('click', () => modal.remove());
  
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
  
  saveBtn.addEventListener('click', () => {
    const timerType = modal.querySelector('input[name="timerType"]:checked').value;
    const minutes = modal.querySelector('#timerMinutes').value;
    const specificTime = modal.querySelector('#timerTime').value;
    const description = modal.querySelector('#timerDescription').value.trim();
    
    if (timerType === 'minutes' && !minutes) {
      alert('Укажите количество минут');
      return;
    }
    
    if (timerType === 'time' && !specificTime) {
      alert('Укажите время напоминания');
      return;
    }
    
    const reminderData = {
      ticketNumber: incidentNumber,
      ticketUrl: ticketUrl,
      description: description,
      minutes: timerType === 'minutes' ? parseInt(minutes) : null,
      specificTime: timerType === 'time' ? specificTime : null
    };
    
    chrome.runtime.sendMessage({
      action: 'addReminder',
      data: reminderData
    }, (response) => {
      if (response && response.success) {
        modal.remove();
        showSuccessToast('Напоминание сохранено!');
      } else {
        alert('Ошибка при сохранении напоминания');
      }
    });
  });
  
  modal.querySelector('.tsl-modal-overlay').addEventListener('click', (e) => {
    if (e.target.classList.contains('tsl-modal-overlay')) {
      modal.remove();
    }
  });
}

function showSuccessToast(message) {
  const toast = document.createElement('div');
  toast.className = 'tsl-toast';
  toast.textContent = message;
  toast.style.cssText = `
    position: fixed;
    bottom: 20px;
    right: 20px;
    background: #28a745;
    color: white;
    padding: 12px 20px;
    border-radius: 4px;
    z-index: 999999;
    font-size: 14px;
    box-shadow: 0 2px 10px rgba(0,0,0,0.2);
  `;
  
  document.body.appendChild(toast);
  
  setTimeout(() => {
    toast.remove();
  }, 3000);
}

// ==================== КОНСТРУКТОР КОММЕНТАРИЕВ ====================
function ensureCommentBuilderStyles() {
  if (commentBuilderStylesInjected) return;
  commentBuilderStylesInjected = true;

  const style = document.createElement('style');
  style.id = 'tsl-comment-builder-styles';
  style.textContent = `
    quill-editor .ql-toolbar .ql-formats {
      display: inline-flex !important;
      align-items: center;
      flex-wrap: nowrap;
      vertical-align: middle;
    }

    .tsl-comment-builder-btn {
      border: none;
      background: transparent;
      cursor: pointer;
      padding: 0 5px;
      margin-left: 12px;
      padding-left: 12px;
      border-left: 1px solid rgba(0, 0, 0, 0.12);
      color: inherit;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      float: none;
      vertical-align: middle;
    }

    .ttm-dark-theme .tsl-comment-builder-btn {
      border-left-color: rgba(255, 255, 255, 0.2);
    }

    .tsl-comment-builder-btn:hover,
    .tsl-comment-builder-btn:focus {
      opacity: 0.75;
      outline: none;
    }
  `;
  document.head.appendChild(style);
}

function createCommentBuilderButton(commentEditorQaId) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'tsl-comment-builder-btn';
  button.setAttribute('data-qa-id', 'tsl-comment-builder-btn');
  button.title = 'Конструктор комментария';
  button.innerHTML = '<i class="quill-mat-icon material-icons mat-icon" title="Конструктор комментария">edit_note</i>';
  button.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    openCommentBuilderWindow(commentEditorQaId);
  });
  return button;
}

function addCommentBuilderButtons() {
  if (settings.ttmCommentBuilder === false) {
    removeCommentBuilderButtons();
    return;
  }

  ensureCommentBuilderStyles();

  const editors = document.querySelectorAll('quill-editor[data-qa-id*="comment-input"]');
  editors.forEach((editor) => {
    const commentEditorQaId = editor.getAttribute('data-qa-id');
    if (!commentEditorQaId) return;

    const toolbar = editor.querySelector('.ql-toolbar, [quill-editor-toolbar]');
    if (!toolbar || toolbar.querySelector('[data-qa-id="tsl-comment-builder-btn"]')) return;

    const formatGroups = toolbar.querySelectorAll('span.ql-formats');
    const targetFormats = formatGroups[formatGroups.length - 1];
    if (!targetFormats) return;

    targetFormats.appendChild(createCommentBuilderButton(commentEditorQaId));
  });
}

function removeCommentBuilderButtons() {
  document.querySelectorAll('[data-qa-id="tsl-comment-builder-btn"]').forEach((el) => el.remove());
  closeCommentBuilderWindow(false);
}

function clampPopupSize(width, height) {
  const maxWidth = Math.max(640, window.screen.availWidth - 40);
  const maxHeight = Math.max(500, window.screen.availHeight - 40);
  return {
    width: Math.min(Math.max(width, 640), maxWidth),
    height: Math.min(Math.max(height, 500), maxHeight)
  };
}

function getCenteredPopupFeatures(width, height) {
  const left = Math.max(0, Math.round((window.screen.availLeft + window.screen.availWidth - width) / 2));
  const top = Math.max(0, Math.round((window.screen.availTop + window.screen.availHeight - height) / 2));
  return `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=yes`;
}

function showCommentBuilderNotice(message) {
  const isDark = settings.darkMode;
  const toast = document.createElement('div');
  toast.textContent = message;
  toast.style.cssText = `
    position: fixed;
    bottom: 20px;
    right: 20px;
    background: ${isDark ? 'rgba(36, 36, 52, 0.94)' : 'rgba(255, 255, 255, 0.96)'};
    color: ${isDark ? '#d8d8e0' : '#4a4a4a'};
    border: 1px solid ${isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.08)'};
    padding: 9px 14px;
    border-radius: 6px;
    z-index: 999999;
    font-size: 13px;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
    opacity: 0;
    transition: opacity 0.2s ease;
  `;

  document.body.appendChild(toast);
  requestAnimationFrame(() => {
    toast.style.opacity = '1';
  });

  setTimeout(() => {
    toast.style.opacity = '0';
    setTimeout(() => toast.remove(), 220);
  }, 2200);
}

function closeCommentBuilderWindow(trackClose = true) {
  if (commentBuilderPopup && !commentBuilderPopup.closed) {
    commentBuilderPopup.close();
  }
  commentBuilderPopup = null;
  if (trackClose) trackEvent('ttm_comment_builder_close');
}

/**
 * Открыть/сфокусировать СВОЙ конструктор (extension page).
 * Одно окно на всё: повторный клик — focus; другая заявка — смена session (черновик сохранится).
 */
function openCommentBuilderWindow(commentEditorQaId) {
  const incidentNumber = getIncidentNumber();
  if (!incidentNumber) {
    alert('Не удалось определить номер заявки');
    return;
  }

  let client = { nls: '', phone: '', phoneLine: '', ticketNumber: incidentNumber };
  try {
    client = publishTtmClientData() || client;
  } catch (e) {
    console.warn('[TTM] publishTtmClientData:', e);
  }

  const session = {
    ticketNumber: incidentNumber,
    commentEditorQaId: commentEditorQaId || '',
    nls: client?.nls || '',
    sourceTabId: myTtmTabId,
    openedAt: Date.now()
  };

  try {
    chrome.runtime.sendMessage(
      { action: 'openCommentBuilder', session },
      (response) => {
        if (chrome.runtime.lastError) {
          console.error('[TTM] openCommentBuilder:', chrome.runtime.lastError.message);
          alert('Не удалось открыть конструктор: ' + chrome.runtime.lastError.message);
          return;
        }
        if (response?.created) {
          trackEvent('ttm_comment_builder_open');
        } else {
          trackEvent('ttm_comment_builder_focus');
        }
      }
    );
  } catch (e) {
    console.error('[TTM] openCommentBuilder exception:', e);
    alert('Контекст расширения устарел — обновите страницу TTM (F5)');
  }
}

function replaceCommentEditorText(commentEditorQaId, text) {
  return safelyExecute(() => {
    const editor = document.querySelector(`[data-qa-id="${commentEditorQaId}"] .ql-editor`);
    if (!editor) return false;

    editor.focus();
    editor.innerHTML = '';
    const lines = String(text).split('\n');

    if (!lines.length) {
      const emptyParagraph = document.createElement('p');
      emptyParagraph.appendChild(document.createElement('br'));
      editor.appendChild(emptyParagraph);
    } else {
      lines.forEach((line) => {
        const paragraph = document.createElement('p');
        if (line) {
          paragraph.textContent = line;
        } else {
          paragraph.appendChild(document.createElement('br'));
        }
        editor.appendChild(paragraph);
      });
    }

    editor.dispatchEvent(new Event('input', { bubbles: true }));
    editor.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }, 'Ошибка вставки комментария');
}

async function copyTextToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (e) {
    return safelyExecute(() => {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.left = '-9999px';
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand('copy');
      textarea.remove();
      return copied;
    }, 'Ошибка копирования в буфер обмена') || false;
  }
}

function clearCommentBuilderDraft(ticketNumber) {
  if (!ticketNumber) return;
  chrome.storage.local.get(['volgaHelpDrafts'], (result) => {
    const drafts = result.volgaHelpDrafts || {};
    if (!drafts[ticketNumber]) return;
    delete drafts[ticketNumber];
    chrome.storage.local.set({ volgaHelpDrafts: drafts });
  });
}

function handleVolgaHelpPaste(pending) {
  if (!pending?.text) return;
  if (pending.timestamp && pending.timestamp === lastVolgaHelpPasteTimestamp) return;

  // storage.onChanged / message — во ВСЕ вкладки TTM. Только целевая заявка.
  const currentTicket = getIncidentNumber();
  if (pending.ticketNumber) {
    if (!currentTicket || String(currentTicket) !== String(pending.ticketNumber)) {
      return false;
    }
  }

  let qaId = pending.commentEditorQaId || '';
  let editor = qaId
    ? document.querySelector(`[data-qa-id="${qaId}"] .ql-editor`)
    : null;

  // fallback: любой comment-input на странице этой заявки
  if (!editor) {
    const any = document.querySelector('quill-editor[data-qa-id*="comment-input"] .ql-editor');
    if (any) {
      editor = any;
      const host = any.closest('quill-editor');
      qaId = host?.getAttribute('data-qa-id') || qaId;
    }
  }

  if (!editor) {
    return false;
  }

  if (pending.timestamp) lastVolgaHelpPasteTimestamp = pending.timestamp;

  const inserted = replaceCommentEditorText(qaId, pending.text);
  if (!inserted) {
    // последняя попытка — прямая запись
    try {
      editor.focus();
      editor.textContent = pending.text;
      editor.dispatchEvent(new Event('input', { bubbles: true }));
    } catch (e) {
      console.error('[TTM] paste fallback', e);
      return false;
    }
  }

  copyTextToClipboard(pending.text);
  clearCommentBuilderDraft(pending.ticketNumber);
  commentBuilderPopup = null;
  chrome.storage.local.remove(['volgaHelpPastePending']);
  // session не трогаем — конструктор мог остаться открытым для другой заявки
  trackEvent('ttm_comment_builder_paste');
  showCommentBuilderNotice('Комментарий вставлен в TTM и скопирован в буфер');
  return true;
}

// ==================== ДОБАВЛЕНИЕ КНОПКИ ====================
function tryAddButton() {
  if (!settingsLoaded) return;
  
  const existingAssistantBtn = document.querySelector('[data-qa-id="assistant-form-btn"]');
  const existingTimerBtn = document.querySelector('[data-qa-id="timer-btn"]');
  const existingOnymaBtn = document.querySelector('[data-qa-id="onyma-btn"]');
  const existingSipalBtn = document.querySelector('[data-qa-id="sipal-btn"]');
  
  if (!existingAssistantBtn && !existingTimerBtn && !existingOnymaBtn && !existingSipalBtn) {
    isButtonAdded = false;
  }
  
  if (addButtonToToolbar()) {
    isButtonAdded = true;
  }
  
  addOnymaButtonToQuickAccess();
  addSipalButtonToQuickAccess();
  addCommentBuilderButtons();
  addQuickAccountingButtons();
}

// ==================== ОТСЛЕЖИВАНИЕ SPA НАВИГАЦИИ ====================
function checkUrlChange() {
  const currentUrl = window.location.href;
  if (currentUrl !== lastUrl) {
    lastUrl = currentUrl;
    isButtonAdded = false;
    setTimeout(tryAddButton, 500);
    setTimeout(tryAddButton, 1500);
    setTimeout(tryAddButton, 3000);
    setTimeout(() => publishTtmClientData(), 1200);
    setTimeout(() => publishTtmClientData(), 3000);
    // Автопоиск при SPA-навигации НЕ перезапускаем:
    // смена URL после первого поиска иначе снова дергала бы API и антиспам TTM.
  }
}

setInterval(checkUrlChange, 500);

const originalPushState = history.pushState;
const originalReplaceState = history.replaceState;

history.pushState = function(...args) {
  originalPushState.apply(history, args);
  checkUrlChange();
};

history.replaceState = function(...args) {
  originalReplaceState.apply(history, args);
  checkUrlChange();
};

window.addEventListener('popstate', checkUrlChange);
window.addEventListener('hashchange', checkUrlChange);

// ==================== ТЕГИ И ВРЕМЯ ДОЗВОНА АГО ====================
const AGO_RESULT = 'Требуется дозвон АГО';
const AGO_TAGS = new Set(['#перезвон', '#недозвон', '#недома', '#неактивчат', '#чатсорв']);
const AGO_REASON_TAG = {
  'АГО. Звонок сорвался': '#перезвон',
  'АГО. Клиент недоступен/НО': '#недозвон',
  'АГО. Клиент не дома': '#перезвон',
  'АГО. ЧАТ. Клиент не дома': '#перезвон',
  'АГО. ЧАТ. Неактивчат': '#неактивчат',
  'АГО. ЧАТ. Сорвался': '#чатсорв'
};
const AGO_CHAT_TIME_REASONS = new Set(['АГО. ЧАТ. Сорвался', 'АГО. ЧАТ. Неактивчат']);
const AGO_NOT_HOME_REASONS = new Set(['АГО. Клиент не дома', 'АГО. ЧАТ. Клиент не дома']);
const AGO_EVENING_HOUR = 23;
const AGO_EVENING_MINUTE = 58;

const agoReasonSeen = new Map();
const agoTimeApplied = new Set();
const agoTimeQueue = new Set();
let agoTimeRunning = false;
let agoScanTimer = null;
let agoExecuteBypass = false;

function agoNorm(text) {
  return String(text || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}

function agoSelectText(select) {
  if (!select) return '';
  const trigger = select.querySelector('mat-select-trigger');
  return agoNorm(trigger ? trigger.textContent : select.querySelector('.mat-select-value-text')?.textContent);
}

function agoTaskPrefix(qa) {
  const match = String(qa || '').match(/^(ticket-\d+-tasks-\d+-\d+)/);
  return match ? match[1] : '';
}

function agoTicketId(qa) {
  const match = String(qa || '').match(/^(ticket-\d+)/);
  return match ? match[1] : '';
}

function agoQa(id) {
  return document.querySelector(`[data-qa-id="${id}"]`);
}

function agoDelayMinutes() {
  const minutes = parseInt(settings.ttmAgoDelayMinutes, 10);
  if (!Number.isFinite(minutes) || minutes < 1) return 120;
  return Math.min(minutes, 1440);
}

function agoParseGmt(text) {
  const match = /GMT\s*([+-])\s*(\d{1,2})(?::(\d{2}))?/i.exec(String(text || ''));
  if (!match) return null;
  const sign = match[1] === '-' ? -1 : 1;
  return sign * (parseInt(match[2], 10) * 60 + (match[3] ? parseInt(match[3], 10) : 0));
}

function agoOffsetMinutes(ticketId) {
  const zone = agoQa(`${ticketId}-sidebar-panel-address-list-item-orpon-timezone`);
  const contact = agoQa(`${ticketId}-tasks-autodialing-contact-input`);
  return agoParseGmt(zone?.textContent) ?? agoParseGmt(contact?.value || '');
}

function agoTargetParts(offsetMin, delayMin) {
  const shifted = new Date(Date.now() + offsetMin * 60000 + delayMin * 60000);
  return {
    day: shifted.getUTCDate(),
    month: shifted.getUTCMonth(),
    year: shifted.getUTCFullYear(),
    hours: shifted.getUTCHours(),
    minutes: shifted.getUTCMinutes()
  };
}

function agoEveningParts(offsetMin) {
  const shifted = new Date(Date.now() + offsetMin * 60000);
  return {
    day: shifted.getUTCDate(),
    month: shifted.getUTCMonth(),
    year: shifted.getUTCFullYear(),
    hours: AGO_EVENING_HOUR,
    minutes: AGO_EVENING_MINUTE
  };
}

function agoEveningIso(offsetMin) {
  const parts = agoEveningParts(offsetMin);
  const utcMs = Date.UTC(parts.year, parts.month, parts.day, parts.hours, parts.minutes, 0, 0) - offsetMin * 60000;
  return new Date(utcMs).toISOString();
}

function agoFormatDateDots(parts) {
  const day = String(parts.day).padStart(2, '0');
  const month = String(parts.month + 1).padStart(2, '0');
  return `${day}.${month}.${parts.year}`;
}

function agoFormatTime(parts) {
  return `${String(parts.hours).padStart(2, '0')}:${String(parts.minutes).padStart(2, '0')}`;
}

function agoGmtLabel(offsetMin, sample) {
  const found = /GMT\s*[+-]\s*\d{1,2}(?::\d{2})?/i.exec(sample || '');
  if (found) return found[0].replace(/\s+/g, '');
  const sign = offsetMin < 0 ? '-' : '+';
  const abs = Math.abs(offsetMin);
  const hours = Math.floor(abs / 60);
  const minutes = abs % 60;
  return minutes ? `GMT${sign}${hours}:${String(minutes).padStart(2, '0')}` : `GMT${sign}${hours}`;
}

function agoStripCallAfter(text) {
  const raw = String(text || '');
  const at = raw.search(/Звонить после/i);
  if (at < 0) return raw.trim();
  return raw.slice(0, at).replace(/[\s.,;]+$/g, '').trim();
}

function agoWithCallAfter(current, dateDots, timeText, gmt) {
  const base = agoStripCallAfter(current);
  if (!dateDots) return base;
  return `${base}. Звонить после ${dateDots} ${timeText} ${gmt}`;
}

// Контакт readonly. Сохраняет content-ttm-page.js: POST /api/autodialing.
function agoApplyContact(qa, shown, callAfter) {
  const token = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return new Promise((resolve) => {
    let settled = false;
    const finish = (detail) => {
      if (settled) return;
      settled = true;
      document.removeEventListener('2tsl-ago-done', onDone);
      const root = document.documentElement;
      if (root) {
        root.removeAttribute('data-2tsl-ago-result');
        root.removeAttribute('data-2tsl-ago-token');
        root.removeAttribute('data-2tsl-ago-qa');
        root.removeAttribute('data-2tsl-ago-value');
        root.removeAttribute('data-2tsl-ago-call-after');
      }
      resolve({ ok: detail === 'ok', detail });
    };
    const onDone = () => {
      const raw = document.documentElement?.getAttribute('data-2tsl-ago-result') || '';
      const suffix = `:${token}`;
      if (!raw.endsWith(suffix)) return;
      finish(raw.slice(0, raw.length - suffix.length));
    };
    document.addEventListener('2tsl-ago-done', onDone);
    const root = document.documentElement;
    const after = callAfter || '';
    if (root) {
      root.setAttribute('data-2tsl-ago-token', token);
      root.setAttribute('data-2tsl-ago-qa', qa);
      root.setAttribute('data-2tsl-ago-value', shown || '');
      root.setAttribute('data-2tsl-ago-call-after', after);
      root.dispatchEvent(new CustomEvent('2tsl-ago-contact', { bubbles: true }));
    }
    window.postMessage({
      source: '2tsl-ext',
      action: 'ago-contact',
      token,
      qa,
      shown: shown || '',
      callAfter: after
    }, '*');
    setTimeout(() => finish('no-listener'), 8000);
  });
}

function agoResultIsDial(prefix) {
  // Текст результата лежит на app-rt-mat-select-search.
  // Внутренний mat-select имеет общий data-qa-id и по префиксу задачи не находится.
  const hosts = document.querySelectorAll(`[data-qa-id^="${prefix}"][data-qa-id*="rule-id-select-search"]`);
  for (const host of hosts) {
    if (agoSelectText(host) === AGO_RESULT) return true;
  }
  return false;
}

function agoEditorFirstLine(editor) {
  return agoNorm(String(editor?.innerText || editor?.textContent || '').split('\n')[0]);
}

function applyAgoCommentTag(editor, tag) {
  const blocks = [...editor.children].filter((node) => node.nodeType === 1);
  let end = 0;
  while (end < blocks.length && AGO_TAGS.has(agoNorm(blocks[end].textContent))) end += 1;
  if (end === 1 && agoNorm(blocks[0].textContent) === tag) return false;

  editor.focus();
  const kept = blocks.slice(end).map((node) => node.outerHTML).join('');
  editor.innerHTML = `<p>${tag}</p>${kept || '<p><br></p>'}`;
  editor.classList.remove('ql-blank');
  editor.dispatchEvent(new Event('input', { bubbles: true }));
  editor.dispatchEvent(new Event('change', { bubbles: true }));
  return agoEditorFirstLine(editor) === tag;
}

function agoExecuteButton(target) {
  const button = target?.closest?.('button');
  if (!button) return null;
  const qa = button.getAttribute('data-qa-id') || '';
  if (!/^ticket-\d+-tasks-\d+-\d+-submit(-and-assign)?-btn$/.test(qa)) return null;
  return button;
}

function onAgoExecuteClick(event) {
  if (agoExecuteBypass || !settingsLoaded || settings.ttmAgoTags === false) return;
  const button = agoExecuteButton(event.target);
  if (!button) return;

  const prefix = agoTaskPrefix(button.getAttribute('data-qa-id'));
  if (!prefix || !agoResultIsDial(prefix)) return;

  const reasonSelect = agoQa(`${prefix}-transfer-reason-select-search`);
  const reasonText = agoSelectText(reasonSelect);
  const tag = AGO_REASON_TAG[reasonText];
  if (!tag) return;

  const editor = document.querySelector(`[data-qa-id="${prefix}-comment-input"] .ql-editor`);
  if (!editor) {
    console.warn('[TTM] Тег АГО: не нашёл комментарий задачи');
    return;
  }
  if (agoEditorFirstLine(editor) === tag) return;
  if (!applyAgoCommentTag(editor, tag)) {
    console.warn('[TTM] Тег АГО не записался:', tag);
    return;
  }

  event.preventDefault();
  event.stopPropagation();
  setTimeout(() => {
    if (agoEditorFirstLine(editor) !== tag) {
      console.warn('[TTM] Тег АГО пропал из комментария до отправки');
    }
    agoExecuteBypass = true;
    try { button.click(); } finally { agoExecuteBypass = false; }
  }, 120);
}

async function reconcileAgoTime(qa) {
  const delayOn = settings.ttmAgoAutoTime !== false;
  const eveningOn = settings.ttmAgoNotHomeTime !== false;
  if (!delayOn && !eveningOn) return;
  const ticketId = agoTicketId(qa);
  const prefix = agoTaskPrefix(qa);
  if (!ticketId || !prefix) return;

  const dial = agoResultIsDial(prefix);
  const reason = agoSelectText(agoQa(qa));
  const wantDelay = dial && delayOn && AGO_CHAT_TIME_REASONS.has(reason);
  const wantEvening = dial && eveningOn && AGO_NOT_HOME_REASONS.has(reason);
  const wantTime = wantDelay || wantEvening;
  if (!wantTime && !agoTimeApplied.has(qa)) return;

  const snapshot = `${reason}|${dial ? 1 : 0}`;
  const stillWant = () => {
    const nowDial = agoResultIsDial(prefix);
    return `${agoSelectText(agoQa(qa))}|${nowDial ? 1 : 0}` === snapshot;
  };
  const input = agoQa(`${ticketId}-tasks-autodialing-contact-input`);
  if (!input) {
    console.warn('[TTM] Нет поля контакта для дозвона');
    return;
  }
  if (!stillWant()) {
    agoTimeQueue.add(qa);
    return;
  }

  const qaId = input.getAttribute('data-qa-id');
  let ok = false;
  if (wantTime) {
    const offset = agoOffsetMinutes(ticketId);
    const zoneText = agoQa(`${ticketId}-sidebar-panel-address-list-item-orpon-timezone`)?.textContent || '';
    let iso;
    let shown = input.value || '';
    if (wantEvening) {
      const useOffset = offset == null ? 0 : offset;
      if (offset == null) console.warn('[TTM] Не нашёл часовой пояс абонента, ставлю 23:58 как UTC');
      const parts = agoEveningParts(useOffset);
      iso = agoEveningIso(useOffset);
      const gmt = agoGmtLabel(useOffset, `${input.value} ${zoneText}`);
      shown = agoWithCallAfter(input.value, agoFormatDateDots(parts), agoFormatTime(parts), gmt);
      console.log('[TTM] Не дома, звонить', agoFormatDateDots(parts), agoFormatTime(parts), 'пояс', useOffset);
    } else {
      const delay = agoDelayMinutes();
      iso = new Date(Date.now() + delay * 60000).toISOString();
      if (offset == null) {
        console.warn('[TTM] Не нашёл часовой пояс абонента, время всё равно отправлю');
      } else {
        const parts = agoTargetParts(offset, delay);
        const gmt = agoGmtLabel(offset, `${input.value} ${zoneText}`);
        shown = agoWithCallAfter(input.value, agoFormatDateDots(parts), agoFormatTime(parts), gmt);
        console.log('[TTM] Дозвон после', agoFormatDateDots(parts), agoFormatTime(parts), 'пояс', offset, 'минут', delay);
      }
    }
    const applied = await agoApplyContact(qaId, shown, iso);
    ok = applied.ok;
    if (ok && stillWant()) agoTimeApplied.add(qa);
    else if (stillWant() && applied.detail === 'no-contact') console.warn('[TTM] Нет контакта дозвона. Обновите вкладку TTM');
    else if (stillWant()) console.warn('[TTM] Время дозвона не сохранилось', applied.detail);
  } else {
    const next = agoStripCallAfter(input.value);
    console.log('[TTM] Убираю «Звонить после»');
    const applied = await agoApplyContact(qaId, next, '');
    ok = applied.ok;
    if (ok && agoSelectText(agoQa(qa)) === reason) agoTimeApplied.delete(qa);
    else if (stillWant()) console.warn('[TTM] Не убрал «Звонить после»', applied.detail);
  }

  if (!stillWant()) agoTimeQueue.add(qa);
}

async function drainAgoTime() {
  if (agoTimeRunning) return;
  agoTimeRunning = true;
  try {
    while (agoTimeQueue.size) {
      const qa = agoTimeQueue.values().next().value;
      agoTimeQueue.delete(qa);
      await reconcileAgoTime(qa);
    }
  } finally {
    agoTimeRunning = false;
    if (agoTimeQueue.size) drainAgoTime();
  }
}

function agoReasonState(select) {
  const qa = select.getAttribute('data-qa-id');
  const prefix = agoTaskPrefix(qa);
  if (!qa || !prefix) return null;
  return { qa, state: `${agoSelectText(select)}|${agoResultIsDial(prefix) ? 1 : 0}` };
}

function rememberAgoReasons() {
  document.querySelectorAll('mat-select[data-qa-id*="transfer-reason-select-search"]').forEach((select) => {
    const item = agoReasonState(select);
    if (!item || agoReasonSeen.has(item.qa)) return;
    agoReasonSeen.set(item.qa, item.state);
  });
}

function scheduleAgoReasonScan() {
  if (agoScanTimer) return;
  agoScanTimer = setTimeout(() => {
    agoScanTimer = null;
    if (!settingsLoaded) return;
    rememberAgoReasons();
  }, 200);
}

function queueAgoReasonChanges() {
  if (!settingsLoaded) return;
  if (settings.ttmAgoAutoTime === false && settings.ttmAgoNotHomeTime === false) return;
  document.querySelectorAll('mat-select[data-qa-id*="transfer-reason-select-search"]').forEach((select) => {
    const item = agoReasonState(select);
    if (!item) return;
    const prev = agoReasonSeen.get(item.qa);
    agoReasonSeen.set(item.qa, item.state);
    if (prev === undefined || prev === item.state) return;
    agoTimeQueue.add(item.qa);
  });
  drainAgoTime();
}

function onAgoOptionClick(event) {
  if (!event.target.closest?.('mat-option')) return;
  let tries = 0;
  const timer = setInterval(() => {
    tries += 1;
    queueAgoReasonChanges();
    if (tries >= 8) clearInterval(timer);
  }, 120);
}

const pickupWatch = new Map();

function pickupCommentText() {
  if (typeof settings.ttmPickupCommentText !== 'string') return 'Принята в работу';
  return settings.ttmPickupCommentText.trim();
}

function pickupSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function pickupWait(read, timeoutMs) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const value = read();
    if (value) return value;
    await pickupSleep(80);
  }
  return null;
}

function pickupResultOption() {
  const options = document.querySelectorAll('mat-option:not(.mat-option-disabled)');
  for (const opt of options) {
    const text = agoNorm(opt.querySelector('.option-value-text')?.textContent || opt.textContent);
    if (text === 'Прервать дозвон') return opt;
  }
  return null;
}

async function pickupSelectDiagnostics(prefix) {
  const host = agoQa(`${prefix}-result-group-0-rule-id-select-search`);
  if (!host || agoSelectText(host)) return true;
  const select = host.querySelector('.mat-select-trigger') || host.querySelector('mat-select') || host;
  select.click();
  const option = await pickupWait(pickupResultOption, 2500);
  if (!option) {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    return false;
  }
  option.click();
  const chosen = await pickupWait(() => {
    return agoSelectText(agoQa(`${prefix}-result-group-0-rule-id-select-search`)) === 'Прервать дозвон'
      ? true
      : null;
  }, 2000);
  return !!chosen;
}

async function runPickup(prefix) {
  const editor = await pickupWait(
    () => document.querySelector(`[data-qa-id="${prefix}-comment-input"] .ql-editor`),
    8000
  );
  if (!editor || settings.ttmPickupAuto === false) {
    console.warn('[TTM] После «Принять в работу» форма задания не появилась');
    return;
  }
  const text = pickupCommentText();
  if (text && !agoNorm(editor.innerText)) {
    replaceCommentEditorText(`${prefix}-comment-input`, text);
  }
  const picked = await pickupSelectDiagnostics(prefix);
  if (!picked) console.warn('[TTM] Не выбрал результат «Прервать дозвон»');
  await pickupSleep(200);
  const submit = await pickupWait(() => {
    const button = agoQa(`${prefix}-submit-and-assign-btn`);
    if (!button || button.disabled || button.classList.contains('mat-button-disabled')) return null;
    return button;
  }, 5000);
  if (!submit) {
    console.warn('[TTM] После «Принять в работу» не дождался «Выполнить и принять»');
    return;
  }
  submit.click();
}

function onPickupClick(event) {
  if (!settingsLoaded || settings.ttmPickupAuto === false) return;
  const button = event.target?.closest?.('button');
  const qa = button?.getAttribute('data-qa-id') || '';
  if (!/^ticket-\d+-tasks-\d+-\d+-pick-up-btn$/.test(qa)) return;
  const prefix = agoTaskPrefix(qa);
  if (!prefix || pickupWatch.has(prefix)) return;
  const taskType = agoNorm(agoQa(`${prefix}-header-type-name`)?.textContent);
  if (taskType !== 'Ожидание АГО') return;

  pickupWatch.set(prefix, true);
  console.log('[TTM] Принять в работу: Ожидание АГО');
  runPickup(prefix).finally(() => pickupWatch.delete(prefix));
}

document.addEventListener('click', onAgoOptionClick, true);
document.addEventListener('click', onAgoExecuteClick, true);
document.addEventListener('click', onPickupClick, true);

// ==================== БЫСТРОЕ ДОБАВЛЕНИЕ В УЧЁТ ЗАЯВОК ====================
function quickAcctPad2(n) {
  return String(n).padStart(2, '0');
}

function quickAcctTodayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${quickAcctPad2(d.getMonth() + 1)}-${quickAcctPad2(d.getDate())}`;
}

function quickAcctTimeStr() {
  const d = new Date();
  return `${quickAcctPad2(d.getHours())}:${quickAcctPad2(d.getMinutes())}:${quickAcctPad2(d.getSeconds())}`;
}

function quickAcctGenId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function getQuickAccountingHeader() {
  return document.querySelector('[data-qa-id*="-tasks-"][data-qa-id$="-header-number"]');
}

// Номер заявки из шапки, исключая наши кнопки (они вложены внутрь элемента шапки)
function readQuickAccountingNumber(header) {
  const clone = header.cloneNode(true);
  clone.querySelectorAll('#tsl-quick-accounting').forEach((el) => el.remove());
  return clone.textContent.trim();
}

function removeQuickAccountingButtons() {
  document.querySelectorAll('#tsl-quick-accounting').forEach((el) => el.remove());
}

function addQuickAccountingButtons() {
  if (settings.ttmQuickAccounting === false) {
    removeQuickAccountingButtons();
    return;
  }
  const header = getQuickAccountingHeader();
  if (!header) return;
  if (header.querySelector('#tsl-quick-accounting')) return;

  const container = document.createElement('div');
  container.id = 'tsl-quick-accounting';
  container.style.cssText = 'display:inline-flex; gap:8px; margin-left:12px; vertical-align:middle;';

  const makeButton = (label, type, color) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = label;
    btn.style.cssText = 'padding:4px 10px; border:none; border-radius:4px; font-size:12px; font-weight:bold; cursor:pointer; color:white; transition:filter 0.2s ease-in-out, background 0.2s;';
    btn.style.background = color;
    btn.addEventListener('mouseenter', () => { btn.style.filter = 'brightness(0.85)'; });
    btn.addEventListener('mouseleave', () => { btn.style.filter = ''; });
    btn.addEventListener('click', () => quickAccountingAdd(type, btn, color, header));
    return btn;
  };

  container.appendChild(makeButton('Закрыто', 'closed', '#6d9e72'));
  container.appendChild(makeButton('На выезд', 'field', '#4699c7'));
  header.appendChild(container);
}

function quickAccountingAdd(type, btn, originalColor, header) {
  const number = readQuickAccountingNumber(header);
  if (!number) return;
  if (btn.dataset.busy === '1') return;
  btn.dataset.busy = '1';

  const originalText = btn.textContent;
  const showFeedback = (text, bg) => {
    btn.textContent = text;
    if (bg) btn.style.background = bg;
    setTimeout(() => {
      btn.textContent = originalText;
      btn.style.background = originalColor;
      btn.dataset.busy = '';
    }, 2000);
  };

  chrome.storage.local.get(['requestsByDate', 'currentWorkingDate'], (res) => {
    const allData = res.requestsByDate || {};
    const day = res.currentWorkingDate || quickAcctTodayStr();
    if (!allData[day]) allData[day] = { entries: [], hours: 0, minutes: 0 };

    // Дубль — номер + статус (как в popup и в боковой панели)
    const exists = allData[day].entries.some((e) => e.number === number && e.type === type);
    if (exists) {
      showFeedback('Уже добавлено! ⚠️', '#f9913a');
      return;
    }

    allData[day].entries.push({
      id: quickAcctGenId(),
      time: quickAcctTimeStr(),
      type,
      number,
      comment: ''
    });
    trackEvent(type === 'closed' ? 'accounting_entry_closed' : 'accounting_entry_field');
    chrome.storage.local.set({ requestsByDate: allData }, () => {
      showFeedback('Добавлено! ✔️', null);
    });
  });
}

// ==================== ИНИЦИАЛИЗАЦИЯ ====================
function init() {
  chrome.storage.local.get(['settings'], (result) => {
    settings = result.settings || { omnichatTemplates: true, ttmButton: true, accountingPanel: true, grafanaSSH: true, reminder: true, ttmOnyma: true, ttmSipal: true, ttmCommentBuilder: true, ttmQuickAccounting: true, omnichatTTMLinks: true, darkMode: false };
    settingsLoaded = true;
    scheduleAgoReasonScan();
    
    tryAddButton();
    setTimeout(tryAddButton, 1000);
    setTimeout(tryAddButton, 3000);
    
    // Инициализируем автопоиск из Omnichat
    initAutoSearch();

    // Кэш контакта для конструктора (фоново)
    setTimeout(() => publishTtmClientData(), 1500);
    setTimeout(() => publishTtmClientData(), 4000);
  });
}

// Сообщения: scrape для sync + вставка из конструктора
try {
  chrome.runtime.onMessage.addListener((request, _sender, sendResponse) => {
    if (request?.action === 'commentBuilderPasteToEditor') {
      const ok = handleVolgaHelpPaste({
        text: request.text,
        ticketNumber: request.ticketNumber,
        commentEditorQaId: request.commentEditorQaId,
        timestamp: request.timestamp
      });
      sendResponse({ success: !!ok });
      return false;
    }

    if (request?.action !== 'scrapeCommentBuilderSource') return;

    if (request.source && request.source !== 'ttm') {
      sendResponse({ success: false, skipped: true });
      return false;
    }

    const nlsWanted = request.nls ? String(request.nls).replace(/\s+/g, '') : '';
    let client = { nls: '', phone: '', phoneLine: '', ticketNumber: '' };
    try {
      client = publishTtmClientData() || client;
    } catch (e) {
      sendResponse({ success: false, error: String(e) });
      return false;
    }
    if (nlsWanted && client.nls && nlsWanted !== client.nls) {
      sendResponse({ success: false, skipped: true, nls: client.nls });
      return false;
    }

    sendResponse({
      success: !!(client.nls && client.phone),
      nls: client.nls,
      phone: client.phone,
      phoneLine: client.phoneLine,
      ticketNumber: client.ticketNumber
    });
    return false;
  });
} catch (e) { /* ignore */ }

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.volgaHelpPastePending?.newValue) {
    handleVolgaHelpPaste(changes.volgaHelpPastePending.newValue);
  }

  if (area === 'local' && changes.ttmSearchData?.newValue) {
    const data = changes.ttmSearchData.newValue;
    getMyTtmTabId().then((tabId) => {
      if (!isSearchDataForThisTab(data, tabId)) return;
      ttmAutoSearchDone = false;
      initAutoSearch();
    });
  }

  if (area === 'local' && changes.settings) {
    const oldSettings = settings;
    settings = changes.settings.newValue;
    
    // Обработка изменения ttmButton
    if (oldSettings.ttmButton && !settings.ttmButton) {
      const assistantBtn = document.querySelector('[data-qa-id="assistant-form-btn"]');
      if (assistantBtn) assistantBtn.remove();
    }
    
    if (!oldSettings.ttmButton && settings.ttmButton) {
      tryAddButton();
    }
    
    // Обработка изменения reminder
    if (oldSettings.reminder && !settings.reminder) {
      const timerBtn = document.querySelector('[data-qa-id="timer-btn"]');
      if (timerBtn) timerBtn.remove();
    }
    
    if (!oldSettings.reminder && settings.reminder) {
      tryAddButton();
    }
    
    // Обработка изменения ttmOnyma
    if (oldSettings.ttmOnyma !== settings.ttmOnyma) {
      addOnymaButtonToQuickAccess();
    }
    
    // Обработка изменения ttmSipal
    if (oldSettings.ttmSipal !== settings.ttmSipal) {
      addSipalButtonToQuickAccess();
    }

    if (oldSettings.ttmCommentBuilder !== settings.ttmCommentBuilder) {
      if (settings.ttmCommentBuilder === false) {
        removeCommentBuilderButtons();
      } else {
        addCommentBuilderButtons();
      }
    }

    // Обработка изменения ttmQuickAccounting
    if (oldSettings.ttmQuickAccounting !== settings.ttmQuickAccounting) {
      if (settings.ttmQuickAccounting === false) {
        removeQuickAccountingButtons();
      } else {
        addQuickAccountingButtons();
      }
    }
  }
});

const observer = new MutationObserver(() => {
  if (settingsLoaded) {
    if (document.querySelector('.tasks-toolbar') && !isButtonAdded) {
      tryAddButton();
    }
    if (document.querySelector('.quick-access__button-list')) {
      addOnymaButtonToQuickAccess();
      addSipalButtonToQuickAccess();
    }
    addCommentBuilderButtons();
    addQuickAccountingButtons();
    scheduleAgoReasonScan();
  }
});

// ==================== ЗАПУСК ====================
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}

observer.observe(document.body, { childList: true, subtree: true });
