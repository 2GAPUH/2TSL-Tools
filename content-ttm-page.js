// Основной мир страницы TTM.
// content-ttm.js шлёт window.postMessage: оттуда модель Angular не видна.
(function () {
  if (window.__2tslAgoContact) return;
  window.__2tslAgoContact = true;

  // Angular 14 кладёт в __ngContext__ число-id, а сам LView прячет в Map.
  // Ловим эту Map до старта приложения: скрипт стоит на document_start.
  const agoViews = new Set();
  const origMapSet = Map.prototype.set;
  Map.prototype.set = function (key, value) {
    if (typeof key === 'number' && Array.isArray(value)) agoViews.add(this);
    return origMapSet.call(this, key, value);
  };

  function isTView(value) {
    return !!(value && typeof value === 'object' && Array.isArray(value.data));
  }

  function lViewById(id) {
    for (const map of agoViews) {
      let view;
      try { view = map.get(id); } catch (e) { continue; }
      if (Array.isArray(view) && isTView(view[1])) return view;
    }
    return null;
  }

  function unwrapLView(node) {
    const ctx = node && node.__ngContext__;
    if (ctx == null) return null;
    if (Array.isArray(ctx)) return ctx;
    if (typeof ctx === 'number') return lViewById(ctx);
    if (typeof ctx === 'object') {
      try {
        if (Array.isArray(ctx.lView)) return ctx.lView;
      } catch (e) { /* геттер */ }
    }
    return null;
  }

  function contextKind(node) {
    const ctx = node && node.__ngContext__;
    if (ctx == null) return 'none';
    if (Array.isArray(ctx)) return 'array';
    if (typeof ctx === 'number') {
      return lViewById(ctx) ? `number:hit:${agoViews.size}` : `number:miss:${agoViews.size}`;
    }
    if (typeof ctx === 'object') return 'object';
    return typeof ctx;
  }

  function lViewOf(el) {
    const own = unwrapLView(el);
    if (own) return own;
    let node = el && el.parentElement;
    for (let depth = 0; node && depth < 8; depth += 1, node = node.parentElement) {
      const lView = unwrapLView(node);
      if (!lView) continue;
      for (let i = 0; i < lView.length; i += 1) {
        if (lView[i] === el) return lView;
      }
    }
    return null;
  }

  function slotNode(slot) {
    let value = slot;
    for (let i = 0; i < 4 && Array.isArray(value); i += 1) value = value[0];
    return value;
  }

  function directivesOf(el) {
    const lView = lViewOf(el);
    const tView = lView && lView[1];
    const data = tView && tView.data;
    if (!lView || !data) return [];
    const found = [];
    for (let i = 0; i < data.length; i += 1) {
      if (lView[i] !== el && slotNode(lView[i]) !== el) continue;
      const tNode = data[i];
      if (!tNode || typeof tNode.directiveStart !== 'number') continue;
      for (let d = tNode.directiveStart; d < tNode.directiveEnd; d += 1) {
        if (lView[d]) found.push(lView[d]);
      }
    }
    return found;
  }

  function isNgModel(item) {
    return !!(item && item.control && typeof item.control.setValue === 'function' && typeof item.viewToModelUpdate === 'function');
  }

  function findNgModel(input) {
    try {
      if (window.ng && typeof window.ng.getDirectives === 'function') {
        const dirs = window.ng.getDirectives(input) || [];
        for (const dir of dirs) {
          if (isNgModel(dir) && (dir.name === 'autodialingContactView' || dir.valueAccessor)) return dir;
        }
      }
    } catch (e) { /* в проде ng нет */ }

    const dirs = directivesOf(input);
    for (const dir of dirs) {
      if (isNgModel(dir)) return dir;
    }

    const lView = lViewOf(input);
    if (!lView) return null;
    const current = input.value;
    for (let i = 0; i < lView.length; i += 1) {
      const item = lView[i];
      if (!isNgModel(item)) continue;
      if (item.name === 'autodialingContactView') return item;
      if (typeof item.control.value === 'string' && item.control.value === current) return item;
    }
    return null;
  }

  function findStringProp(input, current) {
    let node = input;
    for (let depth = 0; node && depth < 6; depth += 1, node = node.parentElement) {
      const lView = unwrapLView(node);
      if (!lView) continue;
      for (let i = 0; i < lView.length; i += 1) {
        const item = lView[i];
        if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
        let keys;
        try { keys = Object.keys(item); } catch (e) { continue; }
        for (const key of keys) {
          if (item[key] === current) return { host: item, key };
        }
      }
    }
    return null;
  }

  function writeDom(input, value) {
    const desc = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value');
    if (desc && desc.set) desc.set.call(input, value);
    else input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function apply(input, value) {
    const model = findNgModel(input);
    if (model) {
      const current = model.control.value;
      let written = value;
      if (current && typeof current === 'object') {
        const copy = Object.assign({}, current);
        const clearing = !/Звонить после/i.test(value || '');
        if (clearing) {
          ['callAfter', 'date', 'time'].forEach((key) => {
            if (key in copy) copy[key] = null;
          });
          written = copy;
        } else {
          let touched = false;
          Object.keys(copy).forEach((key) => {
            if (typeof copy[key] === 'string' && copy[key] === input.value) {
              copy[key] = value;
              touched = true;
            }
          });
          if (!touched && 'callAfter' in copy) copy.callAfter = value;
          written = copy;
        }
      }
      model.control.setValue(written);
      if (typeof model.control.markAsDirty === 'function') model.control.markAsDirty();
      model.viewToModelUpdate(written);
    } else {
      const prop = findStringProp(input, input.value);
      if (!prop) return `no-model:${contextKind(input)}`;
      prop.host[prop.key] = value;
    }
    writeDom(input, value);
    return 'ok';
  }

  const seen = new Set();

  function handle(payload) {
    if (!payload || !payload.token || seen.has(payload.token)) return;
    seen.add(payload.token);
    let detail = 'fail';
    try {
      const input = payload.qa ? document.querySelector(`[data-qa-id="${payload.qa}"]`) : null;
      detail = input ? apply(input, payload.value || '') : 'no-input';
      const shown = input?.value || '';
      const marker = payload.marker || '';
      const visible = marker
        ? shown.includes(marker) && /Звонить после/i.test(shown)
        : !/Звонить после/i.test(shown);
      if (detail === 'ok' && !visible) detail = 'hidden';
    } catch (e) {
      detail = 'error';
    }
    const root = document.documentElement;
    if (!root) return;
    root.setAttribute('data-2tsl-ago-result', `${detail}:${payload.token}`);
    root.removeAttribute('data-2tsl-ago-value');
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
      value: root.getAttribute('data-2tsl-ago-value') || '',
      marker: root.getAttribute('data-2tsl-ago-marker') || ''
    });
  });
})();
