// Основной мир страницы TTM.
// content-ttm.js шлёт window.postMessage: оттуда куки страницы видны,
// а номер задачи в data-qa-id не лежит.
// Время дозвона сохраняет POST /api/autodialing, не текст readonly-поля.
(function () {
  if (window.__2tslAgoContact) return;
  window.__2tslAgoContact = true;

  // ticketId → последний контакт, который страница сама получила.
  const contacts = new Map();

  function watchUrl(url) {
    const text = String(url || '');
    return text.indexOf('/api/task/current-dialing-contact') !== -1
      || text.indexOf('/api/autodialing/get') !== -1;
  }

  function idsFromUrl(url) {
    const text = String(url || '');
    const task = text.match(/[?&]taskId=(\d+)/);
    const ticket = text.match(/[?&]ticketId=(\d+)/);
    return {
      taskId: task ? task[1] : '',
      ticketId: ticket ? ticket[1] : ''
    };
  }

  function isContact(value) {
    return !!(value && typeof value === 'object' && !Array.isArray(value) && 'phone' in value && 'callAfter' in value);
  }

  // Заголовки, которыми страница сама ходит в шлюз (Authorization и подобные).
  // В HAR их нет: Chrome вырезает. Без них наш POST получает 401.
  const lastAuth = {};

  function isAuthHeader(name) {
    return /authorization|x-xsrf|x-csrf|x-auth|x-token/i.test(String(name || ''));
  }

  function remember(url, payload, headers) {
    if (!watchUrl(url) || !isContact(payload)) return;
    const ids = idsFromUrl(url);
    if (!ids.taskId || !ids.ticketId) return;
    contacts.set(ids.ticketId, {
      taskId: ids.taskId,
      ticketId: ids.ticketId,
      contact: payload,
      headers: headers || null
    });
  }

  function readXhr(xhr) {
    try {
      const data = xhr.response;
      if (data && typeof data === 'object') return data;
      if (typeof data === 'string' && data) return JSON.parse(data);
    } catch (e) { /* не json */ }
    try {
      if (xhr.responseText) return JSON.parse(xhr.responseText);
    } catch (e) { /* responseType json не отдаёт responseText */ }
    return null;
  }

  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;
  const origSetHeader = XMLHttpRequest.prototype.setRequestHeader;
  XMLHttpRequest.prototype.open = function (method, url) {
    this.__2tslUrl = url;
    return origOpen.apply(this, arguments);
  };
  XMLHttpRequest.prototype.setRequestHeader = function (name, value) {
    if (!this.__2tslHeaders) this.__2tslHeaders = {};
    this.__2tslHeaders[String(name)] = value;
    if (isAuthHeader(name)) lastAuth[String(name)] = value;
    return origSetHeader.apply(this, arguments);
  };
  XMLHttpRequest.prototype.send = function () {
    if (watchUrl(this.__2tslUrl)) {
      this.addEventListener('load', function () {
        try { remember(this.__2tslUrl, readXhr(this), this.__2tslHeaders || null); } catch (e) { /* чужой xhr */ }
      });
    }
    return origSend.apply(this, arguments);
  };

  if (typeof window.fetch === 'function') {
    const origFetch = window.fetch.bind(window);
    window.fetch = function (input, init) {
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      const pending = origFetch(input, init);
      if (watchUrl(url)) {
        pending.then((res) => {
          res.clone().json().then((data) => remember(url, data)).catch(() => {});
        }).catch(() => {});
      }
      return pending;
    };
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function waitContact(ticketId) {
    const started = Date.now();
    while (Date.now() - started < 4000) {
      const saved = contacts.get(ticketId);
      if (saved) return saved;
      await sleep(50);
    }
    return null;
  }

  function postJson(url, body, headers) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', url, true);
      xhr.withCredentials = true;
      xhr.setRequestHeader('Accept', 'application/json, text/plain, */*');
      xhr.setRequestHeader('Content-Type', 'application/json');
      Object.keys(headers || {}).forEach((name) => {
        const low = name.toLowerCase();
        if (low === 'accept' || low === 'content-type' || low === 'content-length') return;
        try { xhr.setRequestHeader(name, headers[name]); } catch (e) { /* запрещённый заголовок */ }
      });
      xhr.onload = () => resolve({ ok: xhr.status >= 200 && xhr.status < 300, status: xhr.status, text: xhr.responseText || '' });
      xhr.onerror = () => reject(new Error('network'));
      xhr.send(JSON.stringify(body));
    });
  }

  function writeShown(qa, value) {
    if (!qa || typeof value !== 'string') return;
    const input = document.querySelector(`[data-qa-id="${qa}"]`);
    if (!input) return;
    const desc = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value');
    if (desc && desc.set) desc.set.call(input, value);
    else input.value = value;
  }

  async function saveCallAfter(payload) {
    const qa = payload.qa || '';
    const ticket = qa.match(/ticket-(\d+)/);
    const ticketId = ticket ? ticket[1] : '';
    if (!ticketId) return 'bad-qa';
    const saved = await waitContact(ticketId);
    if (!saved) return 'no-contact';

    const callAfter = payload.callAfter || null;
    const body = Object.assign({}, saved.contact, { callAfter: callAfter });
    const url = '/nttm-web-gateway/api/autodialing?taskId='
      + encodeURIComponent(saved.taskId)
      + '&ticketId='
      + encodeURIComponent(saved.ticketId);
    const headers = Object.assign({}, lastAuth, saved.headers || {});
    const res = await postJson(url, body, headers);
    if (!res.ok) {
      const names = Object.keys(headers).filter(isAuthHeader);
      console.warn('[2TSL] callAfter', res.status, names.length ? names.join(', ') : 'без заголовка авторизации');
      return 'http-' + res.status;
    }
    const text = res.text;
    let next = null;
    if (text) {
      try { next = JSON.parse(text); } catch (e) { next = null; }
    }
    if (next && typeof next === 'object' && 'phone' in next) saved.contact = next;
    else saved.contact = body;

    const echoed = saved.contact ? saved.contact.callAfter : null;
    if (callAfter) {
      if (!echoed) return 'not-saved';
      writeShown(qa, payload.shown);
      console.log('[2TSL] callAfter', echoed);
      return 'ok';
    }
    if (echoed) return 'not-cleared';
    writeShown(qa, payload.shown);
    console.log('[2TSL] callAfter сброшен');
    return 'ok';
  }

  const seen = new Set();

  async function handle(payload) {
    if (!payload || !payload.token || seen.has(payload.token)) return;
    seen.add(payload.token);
    let detail = 'fail';
    try {
      detail = await saveCallAfter(payload);
    } catch (e) {
      detail = 'error';
      console.warn('[2TSL] callAfter', e);
    }
    const root = document.documentElement;
    if (!root) return;
    root.setAttribute('data-2tsl-ago-result', detail + ':' + payload.token);
    document.dispatchEvent(new Event('2tsl-ago-done'));
  }

  window.addEventListener('message', (event) => {
    const data = event.data;
    if (!data || data.source !== '2tsl-ext' || data.action !== 'ago-contact') return;
    handle(data);
  });

  document.addEventListener('2tsl-ago-contact', () => {
    const root = document.documentElement;
    if (!root) return;
    handle({
      token: root.getAttribute('data-2tsl-ago-token') || '',
      qa: root.getAttribute('data-2tsl-ago-qa') || '',
      shown: root.getAttribute('data-2tsl-ago-value') || '',
      callAfter: root.getAttribute('data-2tsl-ago-call-after') || ''
    });
  });
})();
