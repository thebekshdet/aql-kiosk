// ==UserScript==
// @name         AQL Kiosk — правки
// @namespace    lunnary
// @version      2.0.0
// @description  Небольшие правки поверх родного лобби-экрана aql: стрелки перемещений в «Топ недели», FIFA и UFC спрятаны в кнопку «Турниры», переключение вкладок стрелками клавиатуры.
// @match        https://portal.aqlacademy.kz/kiosk/*
// @run-at       document-idle
// @grant        none
// @updateURL    https://raw.githubusercontent.com/thebekshdet/aql-kiosk/main/aql-kiosk.user.js
// @downloadURL  https://raw.githubusercontent.com/thebekshdet/aql-kiosk/main/aql-kiosk.user.js
// ==/UserScript==

(function () {
  'use strict';

  /* ---------- Настройки ---------- */
  const ARROW_MINUTES = 10;   // сколько минут живёт стрелка перемещения
  const ARROW_OPACITY = 0.55; // начальная прозрачность стрелки
  const IDLE_SECONDS = 60;    // через сколько секунд без нажатий «Турниры» закрываются сами
  const HIDE_TOURS_IN_TICKER = true; // убрать строки FIFA/UFC из бегущей строки внизу

  if (window.__aqlx) return;
  if (!document.querySelector('[data-page]')) return;
  const FADE_MS = ARROW_MINUTES * 60 * 1000;
  const TAB_SEL = 'nav button[data-testid^="kiosk-slide-tab-"]';
  const isTour = (b) => /^kiosk-slide-tab-(cup|club)/.test(b.dataset.testid || '');
  const isActive = (b) => b.getAttribute('aria-pressed') === 'true';

  const store = {
    get(k, d) { try { const v = localStorage.getItem('aqlx.' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('aqlx.' + k, JSON.stringify(v)); } catch (e) { /* хранилище недоступно */ } },
  };

  const state = {
    mode: 'main',   // 'main' — обычные вкладки, 'tours' — открыты «Турниры»
    tour: null,     // какой турнир выбран (data-testid вкладки)
    lastInput: Date.now(),
    clicking: false,
  };
  let ranks = store.get('ranks', null); // { week, order }
  let moves = store.get('moves', {});   // { имя: { dir, by, isNew, t } }

  /* ---------- Стили (только для добавленных элементов) ---------- */
  const css = document.createElement('style');
  css.textContent = `
    html.aqlx-main [data-aqlx-tour]{display:none!important}
    html.aqlx-tours [data-aqlx-tour]{font-size:15px!important;align-self:flex-end;order:2}
    [data-aqlx-btn]{order:1}
    .aqlx-name{display:inline!important;vertical-align:middle}
    .aqlx-arr{display:inline-flex;align-items:center;gap:2px;margin-left:10px;vertical-align:middle;font-size:18px;font-weight:800;line-height:1;transition:opacity 2s}
    .aqlx-arr svg{width:22px;height:22px}
    .aqlx-arr.up{color:#16a34a}
    .aqlx-arr.down{color:#dc2626}
    .aqlx-sig{font-size:11px;font-weight:600;letter-spacing:.08em;opacity:.08;margin-left:8px;user-select:none;vertical-align:middle}
    [data-aqlx-hidden]{display:none!important}
  `;
  document.head.appendChild(css);
  document.documentElement.classList.add('aqlx-main');

  /* ---------- Вкладки: «Турниры» вместо FIFA / UFC ---------- */
  const tabs = () => [...document.querySelectorAll(TAB_SEL)];

  function press(btn) {
    if (!btn || isActive(btn)) return;
    state.clicking = true;
    try { btn.click(); } finally { state.clicking = false; }
  }

  function setMode(mode) {
    state.mode = mode;
    document.documentElement.classList.toggle('aqlx-main', mode === 'main');
    document.documentElement.classList.toggle('aqlx-tours', mode === 'tours');
    const all = tabs();
    if (mode === 'tours') {
      const list = all.filter(isTour);
      if (!list.some((b) => b.dataset.testid === state.tour)) state.tour = list[0] ? list[0].dataset.testid : null;
    } else {
      const active = all.find(isActive);
      if (!active || isTour(active)) press(all.find((b) => !isTour(b)));
    }
    enforce();
  }

  function ensureToursButton(all) {
    const nav = all[0] && all[0].parentElement;
    if (!nav || !all.some(isTour)) return null;
    let btn = nav.querySelector('[data-aqlx-btn]');
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.aqlxBtn = '';
      btn.addEventListener('click', () => { state.lastInput = Date.now(); setMode(state.mode === 'tours' ? 'main' : 'tours'); });
    }
    // Турниры стоят после обычных вкладок, перед FIFA/UFC
    const lastMain = all.filter((b) => !isTour(b)).pop();
    if (lastMain && btn.previousElementSibling !== lastMain) lastMain.after(btn);
    // Внешний вид — точно как у родных вкладок
    const sample = all.find((b) => !isActive(b)) || all[0];
    const on = state.mode === 'tours';
    const cls = sample.className.replace(/\btext-ink(-faint)?\b/g, '').trim() + (on ? ' text-ink' : ' text-ink-faint');
    if (btn.className !== cls) btn.className = cls;
    const html = 'Турниры ' + (on ? '<span class="absolute inset-x-0 bottom-0 h-[3px] bg-primary"></span>' : '');
    if (btn.innerHTML !== html) btn.innerHTML = html;
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    return btn;
  }

  function enforce() {
    const all = tabs();
    if (!all.length) return;
    all.forEach((b) => { if (isTour(b) && !b.hasAttribute('data-aqlx-tour')) b.setAttribute('data-aqlx-tour', ''); });
    ensureToursButton(all);
    const active = all.find(isActive);
    if (state.mode === 'main') {
      // Автопрокрутка дошла до FIFA/UFC — перескакиваем на следующую обычную вкладку
      if (active && isTour(active)) {
        const i = all.indexOf(active);
        const next = all.slice(i + 1).concat(all.slice(0, i)).find((b) => !isTour(b));
        press(next);
      }
    } else {
      const want = all.find((b) => b.dataset.testid === state.tour) || all.find(isTour);
      if (want && active !== want) press(want);
    }
  }

  // Клики мышью по родным вкладкам
  document.addEventListener('click', (e) => {
    if (state.clicking) return;
    const b = e.target.closest && e.target.closest(TAB_SEL);
    if (!b) return;
    state.lastInput = Date.now();
    if (isTour(b)) { state.tour = b.dataset.testid; if (state.mode !== 'tours') setMode('tours'); }
    else if (state.mode !== 'main') quietMain();
  }, true);

  function quietMain() {
    state.mode = 'main';
    document.documentElement.classList.add('aqlx-main');
    document.documentElement.classList.remove('aqlx-tours');
  }

  /* ---------- Клавиатура ---------- */
  function stepMain(delta) {
    const all = tabs();
    const main = all.filter((b) => !isTour(b));
    const hasTours = all.some(isTour);
    const items = main.map((b) => b.dataset.testid).concat(hasTours ? ['__tours'] : []);
    if (!items.length) return;
    const cur = state.mode === 'tours' ? '__tours' : ((all.find(isActive) || main[0] || {}).dataset || {}).testid;
    let i = items.indexOf(cur);
    i = (i + delta + items.length) % items.length;
    if (items[i] === '__tours') setMode('tours');
    else {
      if (state.mode !== 'main') quietMain();
      press(main.find((b) => b.dataset.testid === items[i]));
      enforce();
    }
  }
  function stepTour(delta) {
    const list = tabs().filter(isTour);
    if (!list.length) return;
    let i = list.findIndex((b) => b.dataset.testid === state.tour);
    i = (i + delta + list.length) % list.length;
    state.tour = list[i].dataset.testid;
    enforce();
  }
  window.addEventListener('keydown', (e) => {
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    const k = e.key;
    let ok = true;
    if (k === 'ArrowRight') stepMain(1);
    else if (k === 'ArrowLeft') stepMain(-1);
    else if (k === 'ArrowDown') state.mode === 'tours' ? stepTour(1) : stepMain(1);
    else if (k === 'ArrowUp') state.mode === 'tours' ? stepTour(-1) : stepMain(-1);
    else if (k === 'Escape') setMode('main');
    else if (k === 't' || k === 'T' || k === 'е' || k === 'Е') setMode(state.mode === 'tours' ? 'main' : 'tours');
    else if (k === 'f' || k === 'F' || k === 'а' || k === 'А') {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      else document.documentElement.requestFullscreen().catch(() => {});
    } else ok = false;
    if (ok) { e.preventDefault(); e.stopImmediatePropagation(); state.lastInput = Date.now(); }
  }, true);

  /* ---------- Стрелки в «Топ недели» ---------- */
  function boardData() {
    try {
      const app = document.querySelector('[data-page]').__vue_app__;
      const p = app && app.config.globalProperties.$page;
      if (p && p.props && p.props.board) return p.props.board;
    } catch (e) { /* нет доступа к данным Vue */ }
    try { return JSON.parse(document.querySelector('[data-page]').dataset.page).props.board; } catch (e) { return null; }
  }
  const weekKey = (iso) => {
    const d = new Date(String(iso || new Date().toISOString()).slice(0, 10) + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    return d.toISOString().slice(0, 10);
  };

  function trackRanks() {
    const b = boardData();
    if (!b || !b.top || !Array.isArray(b.top.rows)) return;
    const order = b.top.rows.map((r) => r.name);
    const wk = weekKey(b.now);
    if (ranks && ranks.week === wk && ranks.order.join('|') === order.join('|')) return;
    const now = Date.now();
    if (ranks && ranks.week === wk) {
      order.forEach((n, i) => {
        const p = ranks.order.indexOf(n);
        if (p === -1) moves[n] = { dir: 'up', by: 0, isNew: true, t: now };
        else if (p !== i) moves[n] = { dir: p > i ? 'up' : 'down', by: Math.abs(p - i), t: now };
      });
    } else {
      moves = {}; // новая неделя — рейтинг обнулился, стрелки не нужны
    }
    ranks = { week: wk, order };
    store.set('ranks', ranks);
    store.set('moves', moves);
  }

  function pruneMoves() {
    const now = Date.now();
    let changed = false;
    for (const n in moves) if (now - moves[n].t > FADE_MS) { delete moves[n]; changed = true; }
    if (changed) store.set('moves', moves);
  }

  const UP = '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 4l8 9h-5v7H9v-7H4z"/></svg>';
  const DOWN = '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 20l-8-9h5V4h6v7h5z"/></svg>';
  const opacity = (t) => Math.max(0, ARROW_OPACITY * (1 - (Date.now() - t) / FADE_MS)).toFixed(3);

  function drawArrows() {
    const top = tabs().find((b) => b.dataset.testid === 'kiosk-slide-tab-top');
    if (!top || !isActive(top)) return;
    document.querySelectorAll('[data-testid="kiosk-slides"] li.kiosk-slide-row').forEach((li) => {
      const nameEl = li.querySelector('span.min-w-0 > span.block.truncate');
      if (!nameEl) return;
      const name = nameEl.textContent.trim();
      const m = moves[name];
      let arr = nameEl.nextElementSibling && nameEl.nextElementSibling.classList.contains('aqlx-arr') ? nameEl.nextElementSibling : null;
      if (!m) { if (arr) arr.remove(); nameEl.classList.remove('aqlx-name'); return; }
      const sig = `${m.dir}|${m.by}|${m.t}`;
      if (!arr) { arr = document.createElement('span'); nameEl.after(arr); }
      nameEl.classList.add('aqlx-name');
      if (arr.dataset.sig !== sig) {
        arr.dataset.sig = sig;
        arr.dataset.t = m.t;
        arr.className = 'aqlx-arr ' + m.dir;
        arr.title = m.isNew ? 'новый в топе' : (m.dir === 'up' ? `поднялся на ${m.by}` : `опустился на ${m.by}`);
        arr.innerHTML = (m.dir === 'up' ? UP : DOWN) + (m.isNew ? 'new' : (m.by > 1 ? m.by : ''));
      }
      arr.style.opacity = opacity(m.t);
    });
  }

  /* ---------- Подпись и бегущая строка ---------- */
  function signature() {
    const header = document.querySelector('header');
    if (!header || header.querySelector('.aqlx-sig')) return;
    const logo = [...header.querySelectorAll('span')].find((s) => s.textContent.trim() === 'aql');
    if (!logo) return;
    const s = document.createElement('span');
    s.className = 'aqlx-sig';
    s.textContent = 'lunnary';
    logo.appendChild(s);
  }

  function ticker() {
    if (!HIDE_TOURS_IN_TICKER) return;
    const names = new Set(tabs().filter(isTour).map((b) => b.textContent.trim().toUpperCase()));
    ['FIFA', 'UFC'].forEach((n) => names.add(n));
    document.querySelectorAll('[data-testid="kiosk-ticker"] .kiosk-ticker-track > span').forEach((seg) => {
      const label = seg.querySelector('.font-display') || seg.querySelector('span');
      const hide = !!label && names.has(label.textContent.trim().toUpperCase());
      if (hide && !seg.hasAttribute('data-aqlx-hidden')) seg.setAttribute('data-aqlx-hidden', '');
    });
  }

  /* ---------- Цикл обновления ---------- */
  let pending = null;
  function update() {
    pending = null;
    enforce();
    trackRanks();
    drawArrows();
    signature();
    ticker();
  }
  const schedule = () => { if (!pending) pending = setTimeout(update, 60); };
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-pressed'] });

  setInterval(() => {
    pruneMoves();
    trackRanks();
    drawArrows();
    if (state.mode === 'tours' && Date.now() - state.lastInput > IDLE_SECONDS * 1000) setMode('main');
  }, 5000);

  // Отладка: в консоли window.__aqlx.simulate() — показать стрелки на текущем топе
  window.__aqlx = {
    state,
    simulate() {
      if (!ranks || ranks.order.length < 3) return 'нет данных топа';
      const o = ranks.order, t = Date.now();
      moves[o[0]] = { dir: 'up', by: 1, t };
      moves[o[1]] = { dir: 'down', by: 1, t };
      moves[o[2]] = { dir: 'up', by: 3, t };
      store.set('moves', moves);
      drawArrows();
      return 'ok';
    },
    resetArrows() { moves = {}; store.set('moves', moves); drawArrows(); },
  };

  update();
})();
