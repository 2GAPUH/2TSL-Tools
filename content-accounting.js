// content-accounting.js
// Боковая панель "Учёт заявок" для сайта omnichat.rt.ru
// Версия 2.4 – минуты и процент, производительность со скобками

(() => {
  'use strict';

  if (!location.hostname.includes('omnichat.rt.ru')) return;

  // ==================== АНАЛИТИКА ====================
  function trackEvent(event) {
    try {
      chrome.runtime.sendMessage({ action: 'trackEvent', event });
    } catch (e) { /* service worker недоступен */ }
  }

  // ==================== ХЕЛПЕРЫ ====================
  const $ = (id) => document.getElementById(id);
  const pad2 = (n) => String(n).padStart(2, "0");
  
  const getTodayStr = () => {
    const d = new Date();
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  };
  
  const getTimeStr = () => {
    const d = new Date();
    return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
  };

  const genId = () => Date.now().toString(36) + Math.random().toString(36).substr(2);

  // ==================== ПЕРЕМЕННЫЕ ====================
  let settings = {
    omnichatTemplates: true,
    ttmButton: true,
    accountingPanel: true,
    autoResetShift: false,
    autoResetShiftTime: '03:00'
  };
  let isDarkTheme = false;
  let isInitialized = false;
  let activeWorkingDate = getTodayStr();

  // ==================== ОПРЕДЕЛЕНИЕ ТЕМЫ ====================
  const getColorBrightness = (colorStr) => {
    if (!colorStr || colorStr === 'transparent') return null;
    const rgbaMatch = colorStr.match(/rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)/);
    if (rgbaMatch) {
      const alpha = parseFloat(rgbaMatch[4]);
      if (alpha === 0) return null;
      const [, r, g, b] = rgbaMatch.map(Number);
      return (r + g + b) / 3;
    }
    const rgbMatch = colorStr.match(/rgb\((\d+),\s*(\d+),\s*(\d+)\)/);
    if (rgbMatch) {
      const [, r, g, b] = rgbMatch.map(Number);
      return (r + g + b) / 3;
    }
    return null;
  };

  const detectTheme = () => {
    const bodyStyle = document.body.getAttribute('style') || '';
    if (bodyStyle.includes('color-scheme: dark')) return true;
    if (bodyStyle.includes('color-scheme: light')) return false;

    const darkClasses = ['huKXZo', 'boAFNW', 'gTOzCX', 'bBfYSh'];
    for (const cls of darkClasses) {
      if (document.querySelector(`[class*="${cls}"]`)) return true;
    }

    const bodyColor = getComputedStyle(document.body).color;
    const textBrightness = getColorBrightness(bodyColor);
    if (textBrightness !== null && textBrightness > 200) return true;

    const bodyBg = getComputedStyle(document.body).backgroundColor;
    const bgBrightness = getColorBrightness(bodyBg);
    if (bgBrightness !== null && bgBrightness < 50) return true;

    const allDivs = document.querySelectorAll('div');
    for (let i = 0; i < Math.min(allDivs.length, 50); i++) {
      const div = allDivs[i];
      if (div.closest('.tickets-sidebar') || div.closest('.tickets-toggle-btn')) continue;
      const rect = div.getBoundingClientRect();
      if (rect.width < 300 || rect.height < 300) continue; 
      const bg = getComputedStyle(div).backgroundColor;
      const b = getColorBrightness(bg);
      if (b !== null && b < 60) return true; 
    }
    return false;
  };

  const applyTheme = (dark) => {
    const sidebar = document.querySelector('.tickets-sidebar');
    const toggleBtn = document.querySelector('.tickets-toggle-btn');
    if (sidebar) sidebar.classList.toggle('dark-theme', dark);
    if (toggleBtn) toggleBtn.classList.toggle('dark-mode', dark);
    isDarkTheme = dark;
    const copyIcon = document.getElementById('sidebar-copyIcon');
    if (copyIcon) {
      // Кнопка копирования всегда синяя — иконка всегда белая
      const want = chrome.runtime.getURL('icons/copy_white.png');
      if (copyIcon.src !== want) copyIcon.src = want;
    }
  };

  const checkAndApplyTheme = () => {
    const dark = detectTheme();
    applyTheme(dark);
  };

  // ==================== СТИЛИ (кнопки как в старой версии) ====================
  const injectStyles = () => {
    if (document.getElementById('accounting-styles')) return;
    
    const style = document.createElement('style');
    style.id = 'accounting-styles';
    style.textContent = `
      /* ==========================================================================
         1. КНОПКА ОТКРЫТИЯ/ЗАКРЫТИЯ ПАНЕЛИ (без изменений)
         ========================================================================== */
      .tickets-toggle-btn {
        position: fixed !important;
        left: 10px !important;
        top: 390px !important;
        z-index: 100000 !important;
        background: #2563eb !important;
        color: white !important;
        border: none !important;
        border-radius: 10px !important;
        height: 40px !important;
        width: 40px !important;
        padding: 0 !important;
        cursor: pointer !important;
        display: flex !important;
        align-items: center !important;
        justify-content: center !important;
        box-shadow: 0 3px 10px rgba(37, 99, 235, 0.3) !important;
        transition: left 0.3s ease, width 0.3s ease, background 0.2s ease, transform 0.2s ease, box-shadow 0.2s ease, border-radius 0.3s ease !important;
        overflow: hidden !important;
      }

      .tickets-toggle-btn:hover {
        width: 100px !important;
        background: #1d4ed8 !important;
        transform: translateY(-2px) !important;
        box-shadow: 0 6px 16px rgba(37, 99, 235, 0.4) !important;
      }

      .tickets-toggle-btn.active {
        left: 290px !important;
        background: #2563eb !important;
        box-shadow: none !important;
        border-top-left-radius: 0 !important;
        border-bottom-left-radius: 0 !important;
        width: 40px !important; 
      }

      .tickets-toggle-btn.active:hover {
        width: 100px !important;
        transform: translateY(0) !important; 
      }

      .tickets-toggle-btn::before {
        content: "📊";
        font-size: 18px;
        position: absolute;
        left: 20px !important;
        top: 50%;
        transform: translate(-50%, -50%);
        flex-shrink: 0;
      }

      .tickets-toggle-btn .btn-text {
        opacity: 0;
        transition: opacity 0.3s ease 0.1s;
        white-space: nowrap;
        font-size: 12px;
        font-weight: 600;
        letter-spacing: 0.3px;
        margin-left: 38px !important;
      }

      .tickets-toggle-btn:hover .btn-text,
      .tickets-toggle-btn.active:hover .btn-text {
        opacity: 1;
      }

      .tickets-toggle-btn.dark-mode {
        background: #3b82f6 !important;
      }
      .tickets-toggle-btn.dark-mode:hover {
        background: #2563eb !important;
      }

            /* ==========================================================================
         2. БОКОВАЯ ПАНЕЛЬ (дизайн «Чистый минимализм»)
         ========================================================================== */
      .tickets-sidebar {
        position: fixed;
        top: 0;
        left: 0;
        width: 290px;
        height: 100vh;
        background: #ffffff;
        z-index: 9999;
        box-shadow: 3px 0 20px rgba(0,0,0,0.08);
        border-right: 1px solid #c0c0c0;
        overflow-y: auto;
        overflow-x: hidden;
        padding: 0;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
        font-size: 13px !important;
        color: #1f2937;
        clip-path: inset(0 100% 0 0);
        transition: clip-path 0.3s ease;
        --line: #e5e7eb;
        --muted: #6b7280;
        --faint: #9ca3af;
        --soft: #f3f4f6;
        --soft2: #f9fafb;
        --text: #1f2937;
        --text-strong: #111827;
      }

      .tickets-sidebar.open {
        clip-path: inset(0 0 0 0);
      }

      .tickets-sidebar * {
        transition: none !important;
      }

      .tickets-sidebar button {
        width: 100%;
        cursor: pointer;
        border-radius: 8px;
        display: flex;
        align-items: center;
        justify-content: center;
        border: none !important;
        transition: background-color 0.2s ease, border-color 0.2s ease, transform 0.1s ease, box-shadow 0.15s ease !important;
      }

      /* Шапка */
      .tickets-sidebar .tickets-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        padding: 12px 14px !important;
        border-bottom: 1px solid var(--line) !important;
        margin-bottom: 0 !important;
      }
      .tickets-sidebar .tickets-header h3 {
        font-size: 14px !important;
        font-weight: 700;
        color: var(--text-strong);
        margin: 0;
      }
      .tickets-sidebar .tickets-close-btn {
        background: none;
        border: none !important;
        font-size: 16px;
        cursor: pointer;
        color: var(--faint);
        padding: 0 !important;
        width: auto !important;
        line-height: 1;
        box-shadow: none !important;
      }
      .tickets-sidebar .tickets-close-btn:hover { color: var(--text-strong); }

      /* Дата */
      .tickets-sidebar .date-row {
        display: flex;
        justify-content: space-between;
        align-items: center;
        padding: 8px 14px !important;
        background: var(--soft2) !important;
        border-bottom: none !important;
        margin-bottom: 0 !important;
        font-weight: 500;
        font-size: 12px !important;
        color: var(--muted);
      }
      .tickets-sidebar .date-row strong {
        color: inherit;
        font-variant-numeric: tabular-nums;
      }

      /* Автосброс */
      .tickets-sidebar .auto-reset-status {
        display: none;
        align-items: center;
        gap: 8px;
        margin: 10px 14px 0;
        padding: 7px 10px !important;
        background: var(--soft2) !important;
        border: 1px solid var(--line) !important;
        border-radius: 8px;
        font-size: 11.5px !important;
        color: var(--muted);
        font-weight: 400;
        box-shadow: 0 0 0 1px rgba(37, 99, 235, 0.28), 0 0 9px rgba(37, 99, 235, 0.22) !important;
        transition: box-shadow 0.15s ease, border-color 0.15s ease !important;
      }
      .tickets-sidebar .auto-reset-status.visible { display: flex; }
      .tickets-sidebar .auto-reset-status:hover {
        border-color: rgba(37, 99, 235, 0.65) !important;
        box-shadow: 0 0 0 1px rgba(37, 99, 235, 0.45), 0 0 13px rgba(37, 99, 235, 0.38) !important;
      }
      .tickets-sidebar .auto-reset-status .ar-dot {
        width: 7px;
        height: 7px;
        border-radius: 50%;
        background: #3b82f6;
        flex-shrink: 0;
        box-shadow: 0 0 7px rgba(59, 130, 246, 0.95) !important;
      }
      .tickets-sidebar .auto-reset-status .ar-text { font-weight: 600; }
      .tickets-sidebar .auto-reset-status .ar-time-input {
        margin-left: auto;
        width: 82px !important;
        padding: 3px 5px !important;
        border: 1px solid rgba(37, 99, 235, 0.65) !important;
        border-radius: 6px;
        background: transparent !important;
        color: var(--text) !important;
        font-size: 11.5px !important;
        font-family: ui-monospace, Menlo, monospace;
        font-variant-numeric: tabular-nums;
        text-align: center;
        margin-bottom: 0 !important;
        position: relative;
        box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.10), 0 0 6px rgba(37, 99, 235, 0.18) !important;
        transition: box-shadow 0.15s ease, border-color 0.15s ease !important;
      }
      .tickets-sidebar .auto-reset-status .ar-time-input:hover {
        border-color: #2563eb !important;
        box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.18), 0 0 10px rgba(37, 99, 235, 0.32) !important;
      }
      .tickets-sidebar .auto-reset-status .ar-time-input:focus {
        border-color: #2563eb !important;
        box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.28), 0 0 13px rgba(37, 99, 235, 0.5) !important;
      }
      /* Значок часов скрыт, индикатор растянут на всё поле — клик открывает выбор времени */
      .tickets-sidebar .auto-reset-status .ar-time-input::-webkit-calendar-picker-indicator {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        opacity: 0;
        cursor: pointer;
        margin: 0;
      }
      .tickets-sidebar .auto-reset-status .ar-time-input::-webkit-inner-spin-button { opacity: 0; }

      /* Счётчики-карточки */
      .tickets-sidebar .stats {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 8px !important;
        margin: 0 !important;
        padding: 12px 14px 4px !important;
      }
      .tickets-sidebar .stats .stat {
        background: var(--soft2) !important;
        border: 1px solid var(--line) !important;
        border-radius: 9px;
        padding: 8px 6px !important;
        text-align: center;
        transition: box-shadow 0.15s ease !important;
      }
      .tickets-sidebar .stats .stat .n {
        font-size: 20px !important;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
        line-height: 1.2;
        color: var(--text-strong);
      }
      .tickets-sidebar .stats .stat .l {
        font-size: 10.5px !important;
        color: var(--muted);
        margin-top: 1px;
      }
      .tickets-sidebar .stats .stat.g { box-shadow: 0 0 0 1px rgba(16, 185, 129, 0.45), 0 0 9px rgba(16, 185, 129, 0.35) !important; }
      .tickets-sidebar .stats .stat.g:hover { box-shadow: 0 0 0 2px rgba(16, 185, 129, 0.65), 0 0 15px rgba(16, 185, 129, 0.55) !important; }
      .tickets-sidebar .stats .stat.g .n { color: #10b981 !important; }
      .tickets-sidebar .stats .stat.b { box-shadow: 0 0 0 1px rgba(59, 130, 246, 0.45), 0 0 9px rgba(59, 130, 246, 0.35) !important; }
      .tickets-sidebar .stats .stat.b:hover { box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.65), 0 0 15px rgba(59, 130, 246, 0.55) !important; }
      .tickets-sidebar .stats .stat.b .n { color: #3b82f6 !important; }
      .tickets-sidebar .stats .stat.t { box-shadow: 0 0 0 1px rgba(139, 92, 246, 0.45), 0 0 9px rgba(139, 92, 246, 0.35) !important; }
      .tickets-sidebar .stats .stat.t:hover { box-shadow: 0 0 0 2px rgba(139, 92, 246, 0.65), 0 0 15px rgba(139, 92, 246, 0.55) !important; }

      /* Метрики */
      .tickets-sidebar .metrics {
        display: flex;
        gap: 8px;
        padding: 8px 14px 0;
      }
      .tickets-sidebar .metrics .metric {
        flex: 1;
        min-width: 0;
        background: var(--soft2) !important;
        border: 1px solid var(--line) !important;
        border-radius: 9px;
        padding: 7px 7px !important;
        font-size: 11px;
        color: var(--muted);
        transition: box-shadow 0.15s ease !important;
      }
      .tickets-sidebar .metrics .metric .ml {
        display: block;
        font-size: 10.5px;
        white-space: nowrap;
      }
      .tickets-sidebar .metrics .metric b {
        display: block;
        font-size: 14px !important;
        font-weight: 700;
        color: var(--text-strong);
        font-variant-numeric: tabular-nums;
        margin-top: 2px;
      }
      .tickets-sidebar .metrics .metric.p { box-shadow: 0 0 0 1px rgba(6, 182, 212, 0.45), 0 0 9px rgba(6, 182, 212, 0.35) !important; }
      .tickets-sidebar .metrics .metric.p:hover { box-shadow: 0 0 0 2px rgba(6, 182, 212, 0.65), 0 0 15px rgba(6, 182, 212, 0.55) !important; }
      .tickets-sidebar .metrics .metric.c { box-shadow: 0 0 0 1px rgba(244, 63, 94, 0.45), 0 0 9px rgba(244, 63, 94, 0.35) !important; }
      .tickets-sidebar .metrics .metric.c:hover { box-shadow: 0 0 0 2px rgba(244, 63, 94, 0.65), 0 0 15px rgba(244, 63, 94, 0.55) !important; }

      /* Группа полей ввода */
      .tickets-sidebar .inputs {
        display: flex;
        flex-direction: column;
        gap: 7px;
        padding: 13px 14px 3px;
      }

      .tickets-sidebar input,
      .tickets-sidebar textarea,
      .tickets-sidebar select {
        width: 100%;
        box-sizing: border-box;
        padding: 8px 10px !important;
        font-size: 12.5px !important;
        font-family: inherit;
        border-radius: 8px;
        margin-bottom: 0 !important;
        border: 1px solid rgba(37, 99, 235, 0.65) !important;
        background: var(--soft2) !important;
        color: var(--text) !important;
        outline: none;
        box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.10), 0 0 6px rgba(37, 99, 235, 0.18) !important;
        transition: box-shadow 0.15s ease, border-color 0.15s ease !important;
      }
      .tickets-sidebar input::placeholder,
      .tickets-sidebar textarea::placeholder {
        color: var(--faint) !important;
        opacity: 1;
      }
      .tickets-sidebar input:hover,
      .tickets-sidebar textarea:hover {
        border-color: #2563eb !important;
        box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.18), 0 0 10px rgba(37, 99, 235, 0.32) !important;
      }
      .tickets-sidebar input:focus,
      .tickets-sidebar textarea:focus {
        background: var(--soft2) !important;
        border-color: #2563eb !important;
        box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.28), 0 0 13px rgba(37, 99, 235, 0.5) !important;
      }
      .tickets-sidebar textarea {
        height: 40px !important;
        resize: none;
      }

      /* Часы / Минуты */
      .tickets-sidebar .time-inputs {
        display: flex;
        gap: 8px;
        margin-bottom: 0;
      }
      .tickets-sidebar .time-group { flex: 1; min-width: 0; }
      .tickets-sidebar .time-group label {
        font-size: 10px !important;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.06em;
        margin-bottom: 4px !important;
        color: var(--faint);
        display: block;
      }
      .tickets-sidebar .time-group input {
        text-align: center;
        font-variant-numeric: tabular-nums;
        margin-bottom: 0 !important;
      }
      .tickets-sidebar .time-group input::-webkit-inner-spin-button { opacity: 0; }

      /* Кнопки действий */
      .tickets-sidebar .buttons {
        display: flex;
        gap: 8px;
        margin: 0;
        padding: 9px 14px 6px;
      }
      .tickets-sidebar .buttons button {
        padding: 8px 6px !important;
        font-size: 12.5px !important;
        font-weight: 600;
        white-space: nowrap;
      }
      .tickets-sidebar .buttons .primary {
        background-color: #059669 !important;
        color: #ffffff !important;
        box-shadow: 0 0 0 1px rgba(16, 185, 129, 0.55), 0 0 10px rgba(16, 185, 129, 0.55) !important;
      }
      .tickets-sidebar .buttons .primary:hover {
        box-shadow: 0 0 0 2px rgba(16, 185, 129, 0.7), 0 0 16px rgba(16, 185, 129, 0.75) !important;
      }
      .tickets-sidebar .buttons .warning {
        background-color: #2563eb !important;
        color: #ffffff !important;
        box-shadow: 0 0 0 1px rgba(59, 130, 246, 0.55), 0 0 10px rgba(59, 130, 246, 0.55) !important;
      }
      .tickets-sidebar .buttons .warning:hover {
        box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.7), 0 0 16px rgba(59, 130, 246, 0.75) !important;
      }
      .tickets-sidebar .buttons .danger {
        flex: 0 0 40px;
        width: 40px !important;
        padding: 8px 4px !important;
        font-size: 14px !important;
        background-color: #be123c !important;
        color: #ffffff !important;
        box-shadow: 0 0 0 1px rgba(244, 63, 94, 0.55), 0 0 10px rgba(244, 63, 94, 0.55) !important;
      }
      .tickets-sidebar .buttons .danger:hover {
        box-shadow: 0 0 0 2px rgba(244, 63, 94, 0.7), 0 0 16px rgba(244, 63, 94, 0.75) !important;
      }

      /* Лента событий */
      .tickets-sidebar .list .feed-h {
        display: flex;
        justify-content: space-between;
        align-items: center;
        padding: 12px 14px 6px;
        font-size: 11px;
        font-weight: 700;
        letter-spacing: 0.06em;
        text-transform: uppercase;
        color: var(--faint);
        margin: 0;
      }
      .tickets-sidebar .list .feed-h .cnt {
        background: var(--soft) !important;
        border-radius: 99px;
        padding: 1px 8px;
        font-size: 11px;
        color: var(--muted);
        font-weight: 600;
        letter-spacing: 0;
      }
      .tickets-sidebar .list ul {
        max-height: 180px !important;
        overflow-y: auto;
        border: none !important;
        background: transparent !important;
        border-radius: 0;
        padding: 0 8px;
        margin: 0;
        list-style: none;
      }
      .tickets-sidebar .list li {
        position: relative;
        display: flex;
        align-items: baseline;
        gap: 8px;
        padding: 8px 7px !important;
        padding-right: 24px !important;
        font-size: 11.5px !important;
        border-bottom: none !important;
        border-radius: 8px;
        color: var(--text);
      }
      .tickets-sidebar .list li + li {
        border-top: 1px solid var(--line) !important;
        border-radius: 0;
      }
      .tickets-sidebar .list li:hover {
        background: var(--soft2) !important;
        border-radius: 8px;
        border-top-color: transparent !important;
      }
      .tickets-sidebar .list li:hover + li {
        border-top-color: transparent !important;
      }
      .tickets-sidebar .list li .t {
        font-size: 11px;
        color: var(--faint);
        font-family: ui-monospace, Menlo, monospace;
        font-variant-numeric: tabular-nums;
        flex-shrink: 0;
      }
      .tickets-sidebar .list li .num {
        font-weight: 600;
        font-size: 12.5px;
        color: var(--text);
        flex-shrink: 0;
      }
      .tickets-sidebar .list li .cmt {
        font-size: 11.5px;
        color: var(--muted);
        min-width: 0;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      /* Кнопка удаления записи */
      .tickets-sidebar .list .entry-delete {
        position: absolute;
        right: 4px;
        top: 50%;
        transform: translateY(-50%);
        width: auto !important;
        display: block;
        border: none !important;
        background: transparent !important;
        color: var(--faint);
        cursor: pointer;
        font-size: 14px;
        line-height: 1;
        padding: 0 4px !important;
        border-radius: 4px;
        opacity: 0;
        box-shadow: none !important;
        transition: opacity 0.15s ease, color 0.15s ease, background-color 0.15s ease !important;
      }
      .tickets-sidebar .list li:hover .entry-delete { opacity: 1; }
      .tickets-sidebar .list .entry-delete:hover {
        color: #ef4444 !important;
        background: rgba(239, 68, 68, 0.12) !important;
      }

      /* Футер */
      .tickets-sidebar .footer-buttons {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin-top: 0;
        padding: 6px 14px 16px;
      }
      .tickets-sidebar .footer-buttons button {
        padding: 8px 10px !important;
        font-size: 11px !important;
        font-weight: 600;
        border-radius: 8px;
        flex: 1;
        background: var(--soft) !important;
        color: var(--muted) !important;
        border: 1px solid var(--line) !important;
        transition: box-shadow 0.15s ease !important;
      }
      .tickets-sidebar .footer-buttons button.success {
        box-shadow: 0 0 0 1px rgba(16, 185, 129, 0.5), 0 0 9px rgba(16, 185, 129, 0.42) !important;
      }
      .tickets-sidebar .footer-buttons button.success:hover {
        box-shadow: 0 0 0 2px rgba(16, 185, 129, 0.68), 0 0 15px rgba(16, 185, 129, 0.6) !important;
      }
      .tickets-sidebar .footer-buttons button.accent:not(.copy-report) {
        box-shadow: 0 0 0 1px rgba(244, 63, 94, 0.5), 0 0 9px rgba(244, 63, 94, 0.42) !important;
      }
      .tickets-sidebar .footer-buttons button.accent:not(.copy-report):hover {
        box-shadow: 0 0 0 2px rgba(244, 63, 94, 0.68), 0 0 15px rgba(244, 63, 94, 0.6) !important;
      }
      .tickets-sidebar .footer-buttons .copy-report {
        flex: 1 1 100%;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        background: #2563eb !important;
        color: #ffffff !important;
        border-color: #2563eb !important;
        box-shadow: 0 0 0 1px rgba(37, 99, 235, 0.55), 0 0 10px rgba(37, 99, 235, 0.55) !important;
      }
      .tickets-sidebar .footer-buttons .copy-report:hover {
        box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.7), 0 0 16px rgba(37, 99, 235, 0.75) !important;
      }
      .tickets-sidebar .footer-buttons .copy-report img {
        width: 12px;
        height: 12px;
      }
      .tickets-sidebar .footer-buttons .copy-report .lbl {
        display: inline-block;
      }

      /* ==========================================================================
         5. ТЕМНАЯ ТЕМА
         ========================================================================== */
      .tickets-sidebar.dark-theme {
        background: #16181d !important;
        color: #e5e7eb !important;
        border-right: 1px solid #444 !important;
        --line: #2a2e36;
        --muted: #9ca3af;
        --faint: #6b7280;
        --soft: #1f232b;
        --soft2: #1a1d23;
        --text: #e5e7eb;
        --text-strong: #f3f4f6;
      }

      /* ==========================================================================
         6. СКРОЛЛБАР
         ========================================================================== */
      .tickets-sidebar::-webkit-scrollbar {
        width: 6px;
      }

      .tickets-sidebar::-webkit-scrollbar-track {
        background: transparent;
      }

      .tickets-sidebar::-webkit-scrollbar-thumb {
        background: #d1d5db;
        border-radius: 3px;
      }

      .tickets-sidebar.dark-theme::-webkit-scrollbar-thumb {
        background: #4b5563;
      }

      .tickets-sidebar .list ul::-webkit-scrollbar {
        width: 4px;
      }

      .tickets-sidebar .list ul::-webkit-scrollbar-thumb {
        background: #d1d5db;
        border-radius: 2px;
      }

      .tickets-sidebar.dark-theme .list ul::-webkit-scrollbar-thumb {
        background: #4b5563;
      }
    `;
    document.head.appendChild(style);
  };

  // ==================== UI ПАНЕЛИ ====================
  const updateAutoResetStatus = () => {
    const el = $('sidebar-autoResetStatus');
    const tm = $('sidebar-autoResetTime');
    if (!el) return;
    const enabled = settings.autoResetShift === true;
    el.classList.toggle('visible', enabled);
    if (tm && tm.tagName === 'INPUT' && settings.autoResetShiftTime) {
      tm.value = settings.autoResetShiftTime;
    }
  };

  // Сохранение времени автосброса прямо из сайдбара
  const bindAutoResetTime = () => {
    const tm = $('sidebar-autoResetTime');
    if (!tm || tm._bound) return;
    tm._bound = true;
    tm.addEventListener('change', () => {
      let v = tm.value || '03:00';
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) {
        v = '03:00';
        tm.value = v;
      }
      settings.autoResetShiftTime = v;
      chrome.storage.local.set({ settings });
      try {
        chrome.runtime.sendMessage({ action: 'setAutoResetShiftAlarm', enabled: settings.autoResetShift === true, time: v });
      } catch (e) {}
    });
  };

  const updateSidebarUI = (dayData) => {
    const els = {
      list: $('sidebar-entries'),
      closed: $('sidebar-countClosed'),
      field: $('sidebar-countField'),
      total: $('sidebar-countTotal'),
      perf: $('sidebar-performance'),
      perc: $('sidebar-closurePercent'),
      h: $('sidebar-workHours'),
      m: $('sidebar-workMinutes'),
      date: $('sidebar-currentDate'),
      count: $('sidebar-entriesCount')
    };

    if (!els.list) return;

    if (!dayData) dayData = { entries: [], hours: 0, minutes: 0 };
    const { entries = [], hours = 0, minutes = 0 } = dayData;

    if (els.date) els.date.textContent = activeWorkingDate;

    els.list.innerHTML = entries.map((e, i) => `
      <li data-index="${i}" data-id="${e.id || ''}">
        <span class="t">${e.time}</span>
        ${e.type === 'closed' ? '✅' : '🚗'}
        ${e.number ? `<span class="num">№${e.number}</span>` : ''}
        ${e.comment ? `<span class="cmt" title="${e.comment}">— ${e.comment}</span>` : ''}
        <button type="button" class="entry-delete" title="Удалить запись" aria-label="Удалить запись">×</button>
      </li>
    `).join('') || '<li>Заявок пока нет</li>';
    els.list.scrollTop = els.list.scrollHeight;

    const closedCount = entries.filter(e => e.type === 'closed').length;
    const totalCount = entries.length;
    els.closed.textContent = closedCount;
    els.field.textContent = entries.filter(e => e.type === 'field').length;
    els.total.textContent = totalCount;
    if (els.count) els.count.textContent = totalCount;

    if (document.activeElement !== els.h) els.h.value = hours;
    if (document.activeElement !== els.m) els.m.value = minutes;

    const totalH = hours + (minutes / 60);
    if (totalH > 0) {
      const lunch = totalH >= 12 ? 1.75 : 0.75;
      const workTime = totalH - lunch;
      const perf = workTime > 0 ? (totalCount / workTime).toFixed(2) : 0;
      els.perf.textContent = perf;
    } else {
      els.perf.textContent = '—';
    }

    const perc = totalCount > 0 ? ((closedCount / totalCount) * 100).toFixed(2) : 0;
    els.perc.textContent = `${perc}%`;
  };

  // ==================== ЛОГИКА ====================
  const Logic = {
    init: async () => {
      const res = await chrome.storage.local.get(['requestsByDate', 'currentWorkingDate']);
      activeWorkingDate = res.currentWorkingDate || getTodayStr();
      
      if (!res.currentWorkingDate) {
        chrome.storage.local.set({ currentWorkingDate: activeWorkingDate });
      }

      const allData = res.requestsByDate || {};
      if (!allData[activeWorkingDate]) {
        allData[activeWorkingDate] = { entries: [], hours: 0, minutes: 0 };
        chrome.storage.local.set({ requestsByDate: allData });
      }
      updateSidebarUI(allData[activeWorkingDate]);
    },

    add: async (type) => {
      const num = $('sidebar-ticketNumber').value.trim();
      const com = $('sidebar-ticketComment').value.trim();
      if (!num && !com) return alert('Введите данные');

      const today = activeWorkingDate;
      const res = await chrome.storage.local.get(['requestsByDate']);
      const allData = res.requestsByDate || {};
      if (!allData[today]) allData[today] = { entries: [], hours: 0, minutes: 0 };

      const exists = allData[today].entries.some(e => 
        (num && e.number === num && e.type === type) || (!num && com && e.comment === com && e.type === type)
      );
      if (exists) return alert('Уже добавлено');

      allData[today].entries.push({ id: genId(), time: getTimeStr(), type, number: num, comment: com });
      trackEvent(type === 'closed' ? 'accounting_entry_closed' : 'accounting_entry_field');
      await chrome.storage.local.set({ requestsByDate: allData });
      
      $('sidebar-ticketNumber').value = '';
      $('sidebar-ticketComment').value = '';
    },

    removeLast: async () => {
      const today = activeWorkingDate;
      const res = await chrome.storage.local.get(['requestsByDate']);
      const allData = res.requestsByDate || {};
      if (allData[today]?.entries?.length) {
        allData[today].entries.pop();
        await chrome.storage.local.set({ requestsByDate: allData });
      }
    },

    removeEntry: async (index, id) => {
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
    },

    copyReport: async () => {
      const today = activeWorkingDate;
      const res = await chrome.storage.local.get(['requestsByDate']);
      const dayData = res.requestsByDate?.[today] || { entries: [], hours: 0, minutes: 0 };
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
      const text = `✅ Закрыто: ${closed}\n🚗 На выезд: ${field}\n📊 Всего: ${entries.length}\nПроизводительность: ${perf} (за ${h}ч ${m}м)\n% закрытия: ${perc}%`;

      const lbl = document.querySelector('#sidebar-copyReport .lbl');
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
          setTimeout(() => { lbl.textContent = 'Копировать отчет'; }, 2000);
        }
        trackEvent('accounting_report_copy');
      } else {
        alert('Не удалось скопировать отчет');
      }
    },

    saveTime: async () => {
      const h = parseInt($('sidebar-workHours').value) || 0;
      const m = parseInt($('sidebar-workMinutes').value) || 0;
      const today = activeWorkingDate;
      const res = await chrome.storage.local.get(['requestsByDate']);
      const allData = res.requestsByDate || {};
      if (!allData[today]) allData[today] = { entries: [] };
      allData[today].hours = h;
      allData[today].minutes = m;
      await chrome.storage.local.set({ requestsByDate: allData });
    },

    newDay: async () => {
      if(!confirm('Начать новый день?')) return;
      
      const realToday = getTodayStr();
      activeWorkingDate = realToday;
      
      const res = await chrome.storage.local.get(['requestsByDate']);
      const allData = res.requestsByDate || {};
      allData[realToday] = { entries: [], hours: 0, minutes: 0 };
      
      await chrome.storage.local.set({ 
          requestsByDate: allData,
          currentWorkingDate: realToday
      });
      
      $('sidebar-ticketNumber').value = ''; $('sidebar-ticketComment').value = '';
      $('sidebar-workHours').value = 0;
      $('sidebar-workMinutes').value = 0;

      // Просим фон перепланировать автосброс (если включён)
      try {
        chrome.runtime.sendMessage({ action: 'refreshAutoResetAlarm' });
      } catch (e) { /* service worker недоступен */ }
    },

    exportCSV: async () => {
      const today = activeWorkingDate;
      const res = await chrome.storage.local.get(['requestsByDate']);
      const dayData = res.requestsByDate?.[today];
      if (!dayData || !dayData.entries.length) return alert('Нет данных');

      let csv = '\uFEFFДата;Время;Тип;Номер;Комментарий\n';
      dayData.entries.forEach(e => {
        csv += `${today};${e.time};${e.type==='closed'?'Закрыто':'Выезд'};${e.number};${e.comment}\n`;
      });
      const h = parseInt(dayData.hours || 0, 10);
      const m = parseInt(dayData.minutes || 0, 10);
      const totalH = h + (m / 60);
      let perfText = 'Производительность: —';
      if (totalH > 0) {
        const lunch = totalH >= 12 ? 1.75 : 0.75;
        const workTime = totalH - lunch;
        const perf = workTime > 0 ? (entries.length / workTime).toFixed(2) : 0;
        perfText = `Производительность: ${perf} (за ${h}ч ${m}м)`;
      }
      csv += `\n;;ИТОГО;;\n;;Всего;${dayData.entries.length};\n;;Отработано;${$('sidebar-workHours').value}ч ${$('sidebar-workMinutes').value}м;\n;;${perfText};`;

      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = `Otchet_${today}.csv`;
      trackEvent('accounting_csv_export');
      link.click();
    }
  };

  // ==================== СЛУШАТЕЛЬ STORAGE ====================
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local') {
      if (changes.settings) {
        const newSettings = changes.settings.newValue;
        settings = { ...settings, ...newSettings };
        updateAutoResetStatus();
        if (!newSettings.accountingPanel && isInitialized) {
          removeSidebar();
        }
        if (newSettings.accountingPanel && !isInitialized) {
          createSidebar();
        }
      }
      
      if (changes.currentWorkingDate) {
          activeWorkingDate = changes.currentWorkingDate.newValue;
          chrome.storage.local.get(['requestsByDate'], (res) => {
             updateSidebarUI(res.requestsByDate?.[activeWorkingDate]);
          });
      } else if (changes.requestsByDate) {
          updateSidebarUI(changes.requestsByDate.newValue?.[activeWorkingDate]);
      }
    }
  });

  // ==================== УДАЛЕНИЕ ПАНЕЛИ ====================
  const removeSidebar = () => {
    const sidebar = document.querySelector('.tickets-sidebar');
    const toggleBtn = document.querySelector('.tickets-toggle-btn');
    if (sidebar) sidebar.remove();
    if (toggleBtn) toggleBtn.remove();
    isInitialized = false;
  };

  // ==================== СОЗДАНИЕ ПАНЕЛИ ====================
  const createSidebar = () => {
    if (document.querySelector('.tickets-sidebar')) return;
    
    injectStyles();
    checkAndApplyTheme();
    
    document.body.insertAdjacentHTML('beforeend', `
      <div class="tickets-toggle-btn">
        <span class="btn-text">Учет</span>
      </div>
      <div class="tickets-sidebar">
        <div class="tickets-header">
          <h3>📊 Учет заявок</h3>
          <button class="tickets-close-btn">&times;</button>
        </div>
        <div class="date-row"><span>Дата смены</span> <strong id="sidebar-currentDate">...</strong></div>
        <div class="auto-reset-status" id="sidebar-autoResetStatus">
          <span class="ar-dot"></span>
          <span class="ar-text">Автосброс в</span>
          <input type="time" class="ar-time-input" id="sidebar-autoResetTime" value="03:00">
        </div>
        <div class="stats">
          <div class="stat g"><div class="n" id="sidebar-countClosed">0</div><div class="l">Закрыто</div></div>
          <div class="stat b"><div class="n" id="sidebar-countField">0</div><div class="l">На выезд</div></div>
          <div class="stat t"><div class="n" id="sidebar-countTotal">0</div><div class="l">Всего</div></div>
        </div>
        <div class="metrics">
          <div class="metric p"><span class="ml">Производительность</span><b id="sidebar-performance">—</b></div>
          <div class="metric c"><span class="ml">% закрытия</span><b id="sidebar-closurePercent">0%</b></div>
        </div>
        <div class="inputs">
          <input type="text" id="sidebar-ticketNumber" placeholder="Номер заявки">
          <textarea id="sidebar-ticketComment" placeholder="Комментарий (необязательно)"></textarea>
          <div class="time-inputs">
            <div class="time-group"><label>Часы</label><input type="number" id="sidebar-workHours" min="0" max="24" value="0"></div>
            <div class="time-group"><label>Минуты</label><input type="number" id="sidebar-workMinutes" min="0" max="59" value="0"></div>
          </div>
        </div>
        <div class="buttons">
          <button id="sidebar-addClosed" class="primary">✅ Закрыто</button>
          <button id="sidebar-addField" class="warning">🚗 На выезд</button>
          <button id="sidebar-removeLast" class="danger" title="Удалить последнюю" aria-label="Удалить последнюю">🗑</button>
        </div>
        <div class="list">
          <div class="feed-h"><span>Лента событий</span><span class="cnt" id="sidebar-entriesCount">0</span></div>
          <ul id="sidebar-entries"><li>Загрузка...</li></ul>
        </div>
        <div class="footer-buttons">
          <button id="sidebar-startNewDay" class="success">🔄 Новый день</button>
          <button id="sidebar-finishDay" class="accent">📥 Скачать отчет</button>
          <button id="sidebar-copyReport" class="accent copy-report"><img id="sidebar-copyIcon" src="${chrome.runtime.getURL('icons/copy_white.png')}" alt=""><span class="lbl">Копировать отчет</span></button>
        </div>
      </div>
    `);

    $('sidebar-addClosed').onclick = () => Logic.add('closed');
    $('sidebar-addField').onclick = () => Logic.add('field');
    $('sidebar-removeLast').onclick = Logic.removeLast;
    $('sidebar-workHours').oninput = Logic.saveTime;
    $('sidebar-workMinutes').oninput = Logic.saveTime;
    $('sidebar-startNewDay').onclick = Logic.newDay;
    $('sidebar-finishDay').onclick = Logic.exportCSV;
    $('sidebar-copyReport').onclick = Logic.copyReport;
    $('sidebar-entries').addEventListener('click', (ev) => {
      const btn = ev.target.closest('.entry-delete');
      if (!btn) return;
      const li = btn.closest('li');
      if (!li) return;
      Logic.removeEntry(parseInt(li.dataset.index, 10) || 0, li.dataset.id || '');
    });

    const toggleBtn = document.querySelector('.tickets-toggle-btn');
    const sidebar = document.querySelector('.tickets-sidebar');
    const btnText = toggleBtn.querySelector('.btn-text');

    toggleBtn.addEventListener('click', () => {
      checkAndApplyTheme();
      const isOpening = !sidebar.classList.contains('open');
      sidebar.classList.toggle('open');
      toggleBtn.classList.toggle('active');
      btnText.textContent = sidebar.classList.contains('open') ? 'Скрыть' : 'Учет';
      if (isOpening) trackEvent('accounting_panel_open');
    });

    document.querySelector('.tickets-close-btn').addEventListener('click', () => {
      sidebar.classList.remove('open');
      toggleBtn.classList.remove('active');
      btnText.textContent = 'Учет';
    });

    Logic.init();
    bindAutoResetTime();
    // Подтянем актуальные настройки (включая автосброс) после инициализации
    chrome.storage.local.get(['settings'], (res) => {
      if (res.settings) {
        settings = { ...settings, ...res.settings };
        updateAutoResetStatus();
      }
    });
    isInitialized = true;
    
    setInterval(checkAndApplyTheme, 800);
    setTimeout(checkAndApplyTheme, 1000);
  };

  // ==================== ИНИЦИАЛИЗАЦИЯ ====================
  const init = () => {
    console.log('Accounting Panel v2.4');
    
    chrome.storage.local.get(['settings'], (result) => {
      settings = result.settings || { omnichatTemplates: true, ttmButton: true, accountingPanel: true };
      
      if (settings.accountingPanel) {
        createSidebar();
      }
    });
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  new MutationObserver(() => {
    if (!isInitialized && settings.accountingPanel) {
      createSidebar();
    }
  }).observe(document.body, { childList: true, subtree: true });

})();
