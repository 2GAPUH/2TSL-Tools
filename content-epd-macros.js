// content-epd-macros.js
// ЕПД: один набор блоков диагностики.
// «Выбрать блоки» в настройках включает выбор: клик добавляет, повторный снимает,
// ПКМ или Esc заканчивает. Перед добавлением жмётся «выполнить».
// Если открылось окно параметров, оно закрывается и блок не добавляется.
// На открытии клиента блоки без результата или старше 15 минут запускаются снова.
// Под «Экспорт результатов» — «Выполнить диагностику».

(function () {
  'use strict';

  const STALE_MS = 15 * 60 * 1000;
  const BUTTONS_ID = 'tsl-epd-macro-buttons';
  const STYLE_ID = 'tsl-epd-macro-style';
  const HINT_ID = 'tsl-epd-macro-hint';
  const DIALOG_ID = 'tsl-epd-macro-dialog';
  const WATCH_MS = 25000;
  const PROBE_MS = 1200;
  // Ревизия поддержки блока. Когда окно параметров для id начнёт обрабатываться,
  // подними число: старые серые отметки этого блока снова станут рабочими.
  const BLOCK_SUPPORT = {};

  let settings = normalize(null);
  let watchUntil = 0;
  let pumping = false;
  let cardBusy = false;
  let manual = false;
  let probing = false;
  let swallowClicks = false;
  const attempted = new Set();

  function normalize(raw) {
    const source = raw && typeof raw === 'object' ? raw : {};
    const own = Array.isArray(source.epdMacroBlocks) ? source.epdMacroBlocks : null;
    const legacy = cleanList(source.epdMacroInternet).concat(cleanList(source.epdMacroTv));
    return {
      enabled: source.epdMacros !== false,
      picking: source.epdMacroPicking === true,
      blocks: own ? cleanList(own) : cleanList(legacy)
    };
  }

  function supportRev(id) {
    const value = BLOCK_SUPPORT[String(id)];
    return Number.isFinite(value) ? value : 0;
  }

  function cleanPlaces(value, id) {
    if (!Array.isArray(value)) return [];
    const rev = supportRev(id);
    const out = [];
    const seen = new Set();
    value.forEach((place) => {
      if (!place || place.rev !== rev) return;
      const key = String(place.key || '').slice(0, 80);
      if (!key || seen.has(key)) return;
      seen.add(key);
      out.push({ key, ok: place.ok === true, rev });
    });
    return out.slice(0, 24);
  }

  function cleanList(value) {
    if (!Array.isArray(value)) return [];
    const out = [];
    const seen = new Set();
    value.forEach((item) => {
      const id = String(item && item.id || '').replace(/\D/g, '');
      if (!id || seen.has(id)) return;
      seen.add(id);
      out.push({
        id,
        title: String(item.title || '').trim().slice(0, 120),
        places: cleanPlaces(item.places, id)
      });
    });
    return out.slice(0, 40);
  }

  function contextKey() {
    const counts = {};
    document.querySelectorAll('[title]').forEach((node) => {
      const title = (node.getAttribute('title') || '').replace(/\s+/g, ' ').trim();
      const match = /^МРФ Агент\s+(.+)$/i.exec(title);
      if (!match) return;
      const name = match[1].toLowerCase();
      counts[name] = (counts[name] || 0) + 1;
    });
    let region = '';
    let best = 0;
    Object.keys(counts).forEach((name) => {
      if (counts[name] > best) {
        best = counts[name];
        region = name;
      }
    });
    if (!region) return '';
    let tech = '';
    document.querySelectorAll('.v-card-title[id^="buffer"]').forEach((node) => {
      if (tech) return;
      const text = (node.getAttribute('title') || node.textContent || '').replace(/\s+/g, ' ');
      const match = /Технический учёт\s+([A-Za-z0-9]+)/i.exec(text);
      if (match) tech = match[1].toLowerCase();
    });
    return tech ? region + '|' + tech : region;
  }

  function placeOf(item, key) {
    if (!key || !item || !Array.isArray(item.places)) return null;
    const rev = supportRev(item.id);
    return item.places.find((place) => place.key === key && place.rev === rev) || null;
  }

  function blockedHere(item) {
    const place = placeOf(item, contextKey());
    return !!(place && place.ok === false);
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function onCustomer() {
    return /\/customers\//.test(location.pathname);
  }

  function pageIsDark() {
    const root = document.querySelector('.v-application') || document.body;
    const name = root && root.className ? String(root.className) : '';
    if (/v-theme--light|theme--light/.test(name)) return false;
    if (/v-theme--dark|theme--dark/.test(name)) return true;
    const bg = getComputedStyle(document.body).backgroundColor || '';
    const match = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(bg);
    if (!match) return false;
    return (Number(match[1]) + Number(match[2]) + Number(match[3])) / 3 < 140;
  }

  function ensureStyle() {
    let style = document.getElementById(STYLE_ID);
    if (!style) {
      style = document.createElement('style');
      style.id = STYLE_ID;
      (document.head || document.documentElement).appendChild(style);
    }
    style.textContent = [
      'body[data-tsl-macro-pick] .v-card:has(.v-card-title[id^="buffer"]):hover {',
      '  outline: 2px solid #1e88e5;',
      '  outline-offset: -2px;',
      '  cursor: pointer;',
      '}',
      '.v-card[data-tsl-macro="on"] { box-shadow: inset 0 -2.4px 0 #1e88e5; }',
      '.v-card[data-tsl-macro="ignored"] { box-shadow: inset 0 -2.4px 0 #9e9e9e; }',
      '#' + DIALOG_ID + ' { position: fixed; inset: 0; z-index: 2400; display: flex; align-items: center; justify-content: center; background: rgba(0,0,0,.46); }',
      '#' + DIALOG_ID + ' .tsl-macro-card { width: min(520px, calc(100% - 32px)); border-radius: 4px; padding: 20px 20px 12px; box-shadow: 0 8px 28px rgba(0,0,0,.35); }',
      '#' + DIALOG_ID + ' .tsl-macro-title { margin: 0 0 8px; font: 500 18px/1.3 Roboto, sans-serif; }',
      '#' + DIALOG_ID + ' .tsl-macro-text { margin: 0 0 20px; font: 14px/1.45 Roboto, sans-serif; }',
      '#' + DIALOG_ID + ' .tsl-macro-actions { display: flex; justify-content: flex-end; align-items: center; gap: 8px; }',
      '#' + DIALOG_ID + ' .tsl-macro-actions button { position: static; flex: 0 0 auto; height: 36px; margin: 0; padding: 0 12px; border: 0; border-radius: 4px; background: transparent; font: 500 14px/36px Roboto, sans-serif; white-space: nowrap; cursor: pointer; transition: background .12s ease, opacity .12s ease; }',
      '#' + DIALOG_ID + ' .tsl-macro-actions button:hover { background: rgba(30,136,229,.14); }',
      '#' + DIALOG_ID + ' .tsl-macro-actions button:active { background: rgba(30,136,229,.24); }',
      '#' + DIALOG_ID + ' .tsl-macro-actions button:disabled { opacity: .55; cursor: default; }',
      '#' + HINT_ID + ' {',
      '  position: fixed;',
      '  left: 50%;',
      '  top: 12px;',
      '  transform: translateX(-50%);',
      '  z-index: 10000;',
      '  max-width: calc(100% - 24px);',
      '  padding: 8px 12px;',
      '  border-radius: 6px;',
      '  border: 1px solid currentColor;',
      '  font: 13px/1.35 Roboto, sans-serif;',
      '  pointer-events: none;',
      '}',
      ''
    ].join('\n');
  }

  function paintSurface(node) {
    if (!node) return;
    const dark = pageIsDark();
    node.style.background = dark ? '#2b2b2b' : '#ffffff';
    node.style.color = dark ? '#f5f5f5' : '#212121';
    node.style.boxShadow = dark ? 'none' : '0 2px 8px rgba(0,0,0,.18)';
  }

  function themeName() {
    const host = document.querySelector('.v-application.v-theme--light, .v-application.v-theme--dark')
      || anchorItem()
      || document.body;
    if (host.classList.contains('v-theme--light')) return 'v-theme--light';
    if (host.classList.contains('v-theme--dark')) return 'v-theme--dark';
    return pageIsDark() ? 'v-theme--dark' : 'v-theme--light';
  }

  function surfaceColors() {
    const dark = themeName() === 'v-theme--dark';
    const card = document.querySelector('.v-card');
    let bg = dark ? '#363636' : '#ffffff';
    let fg = dark ? '#ffffff' : '#212121';
    if (card) {
      const cs = getComputedStyle(card);
      if (cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent') {
        bg = cs.backgroundColor;
      }
      if (cs.color) fg = cs.color;
    }
    const primaryNode = document.querySelector('.text-primary');
    let primary = '#1e88e5';
    if (primaryNode) {
      const color = getComputedStyle(primaryNode).color;
      if (color) primary = color;
    }
    return { bg, fg, primary };
  }

  function closeUnsupportedDialog() {
    const dialog = document.getElementById(DIALOG_ID);
    if (dialog) dialog.remove();
  }

  function showUnsupportedDialog(block) {
    closeUnsupportedDialog();
    const colors = surfaceColors();
    const title = block.title || ('Блок ' + block.id);
    const dialog = document.createElement('div');
    dialog.id = DIALOG_ID;
    dialog.innerHTML = [
      '<div class="tsl-macro-card" role="dialog" aria-modal="true">',
      '<div class="tsl-macro-title">Блок не поддерживается</div>',
      '<p class="tsl-macro-text"></p>',
      '<div class="tsl-macro-actions">',
      '<button type="button" data-act="close">Закрыть</button>',
      '<button type="button" data-act="send">Отправить запрос на добавление</button>',
      '</div></div>'
    ].join('');
    const card = dialog.querySelector('.tsl-macro-card');
    card.style.background = colors.bg;
    card.style.color = colors.fg;
    const text = dialog.querySelector('.tsl-macro-text');
    text.textContent = '«' + title + '» на этой странице запрашивает дополнительные параметры.';
    dialog.querySelectorAll('button').forEach((button) => {
      button.style.color = button.getAttribute('data-act') === 'send' ? colors.primary : colors.fg;
    });
    dialog.querySelector('[data-act="close"]').addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      closeUnsupportedDialog();
    });
    const sendBtn = dialog.querySelector('[data-act="send"]');
    sendBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (sendBtn.disabled) return;
      sendBtn.disabled = true;
      sendBtn.textContent = 'Отправляю…';
      const nlsMatch = location.pathname.match(/\/customers\/(\d+)/);
      chrome.runtime.sendMessage({
        action: 'epdBlockRequest',
        data: {
          nls: nlsMatch ? nlsMatch[1] : '',
          blockId: block.id,
          blockTitle: title
        }
      }, (result) => {
        const failed = chrome.runtime.lastError || !result || result.success === false;
        if (failed) {
          sendBtn.disabled = false;
          sendBtn.textContent = 'Отправить запрос на добавление';
          text.textContent = 'Не удалось отправить запрос.';
          return;
        }
        text.textContent = 'Запрос на добавление отправлен.';
        sendBtn.remove();
      });
    });
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) closeUnsupportedDialog();
    });
    (document.body || document.documentElement).appendChild(dialog);
  }

  function blockFromCard(card) {
    const title = card.querySelector('.v-card-title[id^="buffer"]');
    if (!title) return null;
    const id = String(title.id || '').replace(/^buffer/, '');
    if (!/^\d+$/.test(id)) return null;
    const nameNode = title.querySelector('.pl-2');
    const raw = nameNode ? nameNode.textContent : (title.getAttribute('title') || '');
    const name = String(raw || '').replace(/\s*\[\d+\]\s*$/, '').replace(/\s+/g, ' ').trim();
    return { id, title: name || ('Блок ' + id) };
  }

  function findCard(id) {
    const title = document.getElementById('buffer' + id);
    if (!title) return null;
    const card = title.closest('.v-card');
    if (card) return card;
    let node = title.parentElement;
    for (let i = 0; i < 6 && node; i += 1) {
      if (node.querySelector('.v-card-actions')) return node;
      node = node.parentElement;
    }
    return title.parentElement;
  }

  function timeCaption(card) {
    const nodes = card.querySelectorAll('.v-card-actions span.text-caption[title]');
    for (let i = 0; i < nodes.length; i += 1) {
      const title = nodes[i].getAttribute('title') || '';
      if (/^\d{2}\.\d{2}\.\d{2}\s+\d{2}:\d{2}/.test(title)) return nodes[i];
    }
    return null;
  }

  function parseStamp(title) {
    const match = /^(\d{2})\.(\d{2})\.(\d{2})\s+(\d{2}):(\d{2})/.exec(title || '');
    if (!match) return null;
    return new Date(2000 + Number(match[3]), Number(match[2]) - 1, Number(match[1]), Number(match[4]), Number(match[5]));
  }

  function needsRun(card) {
    const stamp = timeCaption(card);
    if (!stamp) return true;
    const date = parseStamp(stamp.getAttribute('title'));
    if (date) return Date.now() - date.getTime() >= STALE_MS;
    return stamp.classList.contains('text-amber') || !!card.querySelector('.opacity-custom-dark');
  }

  function execButton(card) {
    const buttons = card.querySelectorAll('button');
    for (let i = 0; i < buttons.length; i += 1) {
      const text = (buttons[i].textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
      if (text === 'выполнить') return buttons[i];
    }
    return null;
  }

  function snap(card) {
    const stamp = timeCaption(card);
    return stamp ? (stamp.getAttribute('title') || '') : '';
  }

  function cardLoading(card) {
    const bars = card.querySelectorAll('.v-progress-linear');
    for (let i = 0; i < bars.length; i += 1) {
      const bar = bars[i];
      if (bar.getAttribute('aria-hidden') === 'true') continue;
      const height = parseFloat(bar.style.height || '0');
      if (height > 0 || bar.getBoundingClientRect().height > 1) return true;
    }
    return false;
  }

  function paramDialog() {
    const ours = document.getElementById(DIALOG_ID);
    const overlays = document.querySelectorAll('.v-overlay--active');
    for (let i = overlays.length - 1; i >= 0; i -= 1) {
      const overlay = overlays[i];
      if (ours && (overlay === ours || ours.contains(overlay))) continue;
      const content = overlay.querySelector('.v-overlay__content') || overlay;
      const text = (content.textContent || '').toLowerCase();
      if (/серийн|серий|из сессии|из порта|mac-адрес|mac адрес/.test(text)) return overlay;
    }
    return null;
  }

  function dismissDialog(overlay) {
    const buttons = overlay.querySelectorAll('button');
    for (let i = 0; i < buttons.length; i += 1) {
      const text = (buttons[i].textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
      if (text === 'отмена' || text === 'закрыть' || text === 'отменить') {
        buttons[i].click();
        return;
      }
    }
    const icon = overlay.querySelector('.mdi-close');
    const closeBtn = icon && icon.closest('button');
    if (closeBtn) closeBtn.click();
  }

  function setBusy(busy) {
    const box = document.getElementById(BUTTONS_ID);
    if (!box) return;
    box.querySelectorAll('button').forEach((button) => {
      button.disabled = busy;
    });
  }

  function clickNoScroll(button) {
    const x = window.scrollX;
    const y = window.scrollY;
    swallowClicks = true;
    try { button.click(); } finally { swallowClicks = false; }
    window.scrollTo(x, y);
  }

  function clickCards(cards) {
    cards.forEach((card) => {
      if (!card || !card.isConnected || cardLoading(card)) return;
      const button = execButton(card);
      if (!button || button.disabled) return;
      clickNoScroll(button);
    });
  }

  async function dismissParamDialogs() {
    const started = Date.now();
    let saw = false;
    while (Date.now() - started < PROBE_MS) {
      const dialog = paramDialog();
      if (dialog) {
        saw = true;
        dismissDialog(dialog);
      }
      await sleep(80);
    }
    return saw;
  }

  async function probeParamDialog(card) {
    if (cardLoading(card)) return false;
    const button = execButton(card);
    if (!button || button.disabled) return false;
    const overlaysBefore = document.querySelectorAll('.v-overlay--active').length;
    clickNoScroll(button);
    const started = Date.now();
    while (Date.now() - started < PROBE_MS) {
      const dialog = paramDialog();
      if (dialog && document.querySelectorAll('.v-overlay--active').length > overlaysBefore) {
        dismissDialog(dialog);
        await sleep(300);
        if (paramDialog()) dismissDialog(paramDialog());
        return true;
      }
      await sleep(80);
    }
    return false;
  }

  function writeSettings(patch) {
    chrome.storage.local.get(['settings'], (res) => {
      const prev = res.settings || {};
      chrome.storage.local.set({ settings: { ...prev, ...patch } });
    });
  }

  function saveBlocks(blocks) {
    settings.blocks = cleanList(blocks);
    writeSettings({ epdMacroBlocks: settings.blocks });
    markCards();
  }

  function removeBlock(id) {
    saveBlocks(settings.blocks.filter((item) => item.id !== id));
  }

  function addBlock(block, place) {
    const current = settings.blocks.slice();
    const index = current.findIndex((item) => item.id === block.id);
    const prev = index >= 0 ? current[index] : null;
    let places = prev && Array.isArray(prev.places) ? prev.places.slice() : [];
    if (place && place.key) {
      places = places.filter((item) => item.key !== place.key);
      places.push({
        key: place.key,
        ok: place.ok === true,
        rev: supportRev(block.id)
      });
    }
    const next = {
      id: block.id,
      title: block.title || (prev ? prev.title : ''),
      places
    };
    if (index >= 0) current[index] = next;
    else current.push(next);
    saveBlocks(current);
  }

  function rememberPlace(id, key, ok) {
    const block = settings.blocks.find((item) => item.id === id);
    if (!block || !key) return;
    addBlock(block, { key, ok });
  }

  function setFlag(card, value) {
    if (!value) {
      if (card.hasAttribute('data-tsl-macro')) card.removeAttribute('data-tsl-macro');
      card.removeAttribute('data-tsl-macro-internet');
      card.removeAttribute('data-tsl-macro-tv');
      return;
    }
    if (card.getAttribute('data-tsl-macro') !== value) card.setAttribute('data-tsl-macro', value);
    card.removeAttribute('data-tsl-macro-internet');
    card.removeAttribute('data-tsl-macro-tv');
  }

  function markCards() {
    const flags = new Map();
    settings.blocks.forEach((item) => {
      const card = findCard(item.id);
      if (!card) return;
      flags.set(card, blockedHere(item) ? 'ignored' : 'on');
    });
    document.querySelectorAll('.v-card[data-tsl-macro], .v-card[data-tsl-macro-internet], .v-card[data-tsl-macro-tv]').forEach((card) => {
      if (!flags.has(card)) setFlag(card, '');
    });
    flags.forEach((value, card) => setFlag(card, value));
  }

  function applyPickMode() {
    if (!document.body) return;
    const on = settings.enabled && settings.picking;
    if (on) document.body.setAttribute('data-tsl-macro-pick', 'on');
    else document.body.removeAttribute('data-tsl-macro-pick');
    let hint = document.getElementById(HINT_ID);
    if (!on) {
      if (hint) hint.hidden = true;
      return;
    }
    if (!hint) {
      hint = document.createElement('div');
      hint.id = HINT_ID;
      hint.textContent = 'Клик добавляет блок, повторный снимает. ПКМ или Esc заканчивает выбор';
      (document.body || document.documentElement).appendChild(hint);
    }
    paintSurface(hint);
    hint.hidden = false;
  }

  function menuItem(label) {
    const titles = document.querySelectorAll('.v-list-item-title');
    const wanted = label.toLowerCase();
    for (let i = 0; i < titles.length; i += 1) {
      const text = (titles[i].textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
      if (text === wanted) return titles[i].closest('.v-list-item');
    }
    return null;
  }

  function anchorItem() {
    return menuItem('переход в рсо') || menuItem('экспорт результатов');
  }

  function mountButtons() {
    const stale = document.getElementById(BUTTONS_ID);
    if (!settings.enabled) {
      if (stale) stale.remove();
      return;
    }
    const item = anchorItem();
    if (!item || !item.parentElement) return;
    let row = stale && stale.classList.contains('v-list-item') ? stale : null;
    if (stale && !row) stale.remove();
    if (!row) {
      row = item.cloneNode(true);
      row.id = BUTTONS_ID;
      row.setAttribute('data-tsl-macro-run', 'all');
      const title = row.querySelector('.v-list-item-title');
      if (title) title.textContent = 'Выполнить диагностику';
      const icon = row.querySelector('.v-icon');
      if (icon) {
        icon.className = icon.className.replace(/\bmdi-(?!play\b)[\w-]+\b/g, ' ').replace(/\s+/g, ' ').trim();
        icon.classList.add('mdi', 'mdi-play');
      }
    }
    const icon = row.querySelector('.v-icon');
    if (icon) icon.style.transform = 'translateX(-2px)';
    const prepend = row.querySelector('.v-list-item__prepend');
    if (prepend) prepend.style.marginLeft = '';
    row.className = item.className;
    if (row.previousElementSibling !== item) item.insertAdjacentElement('afterend', row);
  }

  function splitByPlace(force) {
    const key = contextKey();
    const ready = [];
    const fresh = [];
    if (!key) return { ready, fresh };
    settings.blocks.forEach((item) => {
      const card = findCard(item.id);
      if (!card || !card.isConnected || cardLoading(card) || blockedHere(item)) return;
      const attempt = location.pathname + '|' + item.id;
      if (!force && attempted.has(attempt)) return;
      const place = placeOf(item, key);
      if (place && place.ok) {
        if (!force && !needsRun(card)) {
          attempted.add(attempt);
          return;
        }
        ready.push(card);
        return;
      }
      if (!place && !force && !needsRun(card)) {
        rememberPlace(item.id, key, true);
        attempted.add(attempt);
        return;
      }
      if (!place) fresh.push({ item, card });
    });
    return { ready, fresh };
  }

  async function classifyCard(item, card) {
    const key = contextKey();
    const attempt = location.pathname + '|' + item.id;
    if (!key || !card || cardLoading(card)) return;
    const button = execButton(card);
    if (!button || button.disabled) return;
    const overlaysBefore = document.querySelectorAll('.v-overlay--active').length;
    clickNoScroll(button);
    const started = Date.now();
    let failed = false;
    while (Date.now() - started < PROBE_MS) {
      const dialog = paramDialog();
      if (dialog && document.querySelectorAll('.v-overlay--active').length > overlaysBefore) {
        failed = true;
        dismissDialog(dialog);
        break;
      }
      await sleep(80);
    }
    if (failed && paramDialog()) dismissDialog(paramDialog());
    rememberPlace(item.id, key, !failed);
    attempted.add(attempt);
  }

  function hasRunnable() {
    return settings.blocks.length > 0;
  }

  async function pump() {
    if (pumping || manual || probing || !settings.enabled || !onCustomer() || !hasRunnable()) return;
    pumping = true;
    try {
      while (settings.enabled && onCustomer() && !manual && !probing && hasRunnable()) {
        mountButtons();
        markCards();
        const batch = splitByPlace(false);
        if (batch.ready.length) {
          clickCards(batch.ready);
          batch.ready.forEach((card) => {
            const block = blockFromCard(card);
            if (block) attempted.add(location.pathname + '|' + block.id);
          });
          await dismissParamDialogs();
        } else if (batch.fresh.length) {
          await classifyCard(batch.fresh[0].item, batch.fresh[0].card);
        }
        if (Date.now() > watchUntil) break;
        await sleep(batch.fresh.length ? 200 : 700);
      }
    } finally {
      pumping = false;
    }
  }

  function armWatch() {
    if (!settings.enabled || !onCustomer() || !hasRunnable()) return;
    watchUntil = Date.now() + WATCH_MS;
    pump();
  }

  async function runAll() {
    if (!settings.enabled || manual || probing) return;
    manual = true;
    try {
      const batch = splitByPlace(true);
      clickCards(batch.ready);
      await dismissParamDialogs();
      for (let i = 0; i < batch.fresh.length; i += 1) {
        await classifyCard(batch.fresh[i].item, batch.fresh[i].card);
      }
    } finally {
      manual = false;
    }
  }

  function endPick() {
    if (!settings.picking) return;
    settings.picking = false;
    applyPickMode();
    writeSettings({ epdMacroPicking: false });
  }

  async function onPickCard(card) {
    const block = blockFromCard(card);
    if (!block || probing) return;
    if (settings.blocks.some((item) => item.id === block.id)) {
      removeBlock(block.id);
      return;
    }
    if (cardLoading(card)) {
      addBlock(block);
      return;
    }
    probing = true;
    setBusy(true);
    try {
      const unsupported = await probeParamDialog(card);
      if (!settings.picking) return;
      const key = contextKey();
      if (unsupported) {
        addBlock(block, key ? { key, ok: false } : null);
        showUnsupportedDialog(block);
        return;
      }
      addBlock(block, key ? { key, ok: true } : null);
    } finally {
      probing = false;
      setBusy(false);
    }
  }

  document.addEventListener('click', (event) => {
    if (swallowClicks) return;
    const runBtn = event.target && event.target.closest && event.target.closest('#' + BUTTONS_ID);
    if (runBtn) {
      event.preventDefault();
      event.stopPropagation();
      runAll();
      return;
    }
    if (!settings.enabled || !settings.picking || probing) return;
    const card = event.target && event.target.closest && event.target.closest('.v-card');
    if (!card || !card.querySelector('.v-card-title[id^="buffer"]')) return;
    event.preventDefault();
    event.stopPropagation();
    onPickCard(card);
  }, true);

  document.addEventListener('contextmenu', (event) => {
    if (!settings.enabled || !settings.picking) return;
    if (event.target && event.target.closest && event.target.closest('#' + DIALOG_ID)) return;
    event.preventDefault();
    event.stopPropagation();
    endPick();
  }, true);

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (document.getElementById(DIALOG_ID)) {
      event.preventDefault();
      event.stopPropagation();
      closeUnsupportedDialog();
      return;
    }
    if (!settings.picking) return;
    event.preventDefault();
    event.stopPropagation();
    endPick();
  }, true);

  let lastPath = '';
  const observer = new MutationObserver(() => {
    if (!document.body) return;
    ensureStyle();
    applyPickMode();
    mountButtons();
    markCards();
    if (onCustomer() && location.pathname !== lastPath) {
      lastPath = location.pathname;
      attempted.clear();
      armWatch();
    }
  });

  function boot() {
    ensureStyle();
    applyPickMode();
    if (document.body) observer.observe(document.body, { childList: true, subtree: true });
    mountButtons();
    markCards();
    if (onCustomer()) {
      lastPath = location.pathname;
      armWatch();
    }
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes.settings) return;
    const was = settings.enabled;
    settings = normalize(changes.settings.newValue);
    applyPickMode();
    mountButtons();
    markCards();
    if (settings.enabled && !was) armWatch();
  });

  chrome.storage.local.get(['settings'], (res) => {
    settings = normalize(res && res.settings);
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', boot, { once: true });
    } else {
      boot();
    }
  });
})();
