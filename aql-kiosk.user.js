// ==UserScript==
// @name         AQL Kiosk — правки
// @namespace    lunnary
// @version      2.5.0
// @description  Небольшие правки поверх родного лобби-экрана aql: стрелки перемещений в «Топ недели», FIFA и UFC спрятаны в кнопку «Турниры», управление стрелками клавиатуры (вкладки и карточки «Инсайтов»).
// @match        https://portal.aqlacademy.kz/kiosk/*
// @run-at       document-idle
// @grant        none
// @updateURL    https://raw.githubusercontent.com/thebekshdet/aql-kiosk/main/aql-kiosk.user.js
// @downloadURL  https://raw.githubusercontent.com/thebekshdet/aql-kiosk/main/aql-kiosk.user.js
// ==/UserScript==

(function () {
  'use strict';

  /* ---------- Настройки ---------- */
  const ARROW_MINUTES = 10;          // сколько минут живёт стрелка перемещения в топе
  const ARROW_OPACITY = 0.55;        // начальная прозрачность стрелки
  const HOLD_SECONDS = 20;           // сколько секунд держать выбранное с клавиатуры, потом экран снова листается сам
  const HIDE_TOURS_IN_TICKER = true; // убрать строки FIFA/UFC из бегущей строки внизу

  /* ---------- Голосовое приветствие при отметке по QR ---------- */
  // Ключ Fish Audio здесь НЕ хранится: на компьютере киоска нажмите Ctrl+Alt+K и вставьте его.
  const VOICE_ON = true;
  const VOICE_ONLY_FIRST = true;   // говорить только при первой отметке за день, не при повторной
  const VOICE_DELAY_MS = 700;      // пауза после родного звукового сигнала сайта
  const VOICE_MODEL = 's1';        // модель Fish Audio
  const VOICE_ID = '7312c38557eb4fb384e3874e8e9cea67';             // id голоса с fish.audio (пусто — голос по умолчанию)
  // Кого называть «мистер»: имя и, если нужно, первая буква фамилии
  const MISTERS = [['Бекасыл', 'К'], ['Курман', 'Т'], ['Бексултан', 'Б'], ['Ырысжан'], ['Даулет']];
  // Как голосу произносить имена. Ударение — знак ́ после ударной гласной (Бекасы́л).
  // Ключ — имя маленькими русскими буквами (қ→к, ұ→у, ө→о и т. д.)
  // Имён нет в словаре? Казахским мужским именам ударение ставится на последний слог автоматически.
  const PRONOUNCE = {
    'бекасыл': 'Бекасы́л',
    'курман': 'Курма́н',
    'бексултан': 'Бексулта́н',
    'ырысжан': 'Ырысжа́н',
    'даулет': 'Дауле́т',
    'бекжан': 'Бекжа́н',
    'нурлыбек': 'Нурлыбе́к',
    'ардак': 'Арда́к',
    'дастан': 'Даста́н',
    'асыланбек': 'Асыланбе́к',
    'отесин': 'Отеси́н',
    'нурмухаммед': 'Нурмухамме́д',
    'абылай': 'Абыла́й',
    'аян': 'Ая́н',
    'бекзат': 'Бекза́т',
  };
  const VOICE_GAP_MS = 450; // пауза между «Здравствуйте, …!» и пожеланием

  if (window.__aqlx) return;
  if (!document.querySelector('[data-page]')) return;
  const FADE_MS = ARROW_MINUTES * 60 * 1000;
  const TAB_SEL = 'nav button[data-testid^="kiosk-slide-tab-"]';
  const TOURS = '__tours';
  const INSIGHTS = 'kiosk-slide-tab-insights';
  const isTour = (b) => /^kiosk-slide-tab-(cup|club)/.test(b.dataset.testid || '');
  const isActive = (b) => b.getAttribute('aria-pressed') === 'true';
  const tabs = () => [...document.querySelectorAll(TAB_SEL)];

  const store = {
    get(k, d) { try { const v = localStorage.getItem('aqlx.' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('aqlx.' + k, JSON.stringify(v)); } catch (e) { /* хранилище недоступно */ } },
  };

  const state = {
    view: null,      // что выбрано с клавиатуры: testid обычной вкладки или TOURS
    holdUntil: 0,    // до какого момента держать выбранное
    tour: null,      // какой турнир открыт внутри «Турниров»
    spot: null,      // номер карточки «Инсайтов», выбранной стрелками (1..n)
    clicking: false,
  };
  const holding = () => Date.now() < state.holdUntil;
  const hold = () => { state.holdUntil = Date.now() + HOLD_SECONDS * 1000; };
  let ranks = store.get('ranks', null); // { week, order }
  let moves = store.get('moves', {});   // { имя: { dir, by, isNew, t } }

  /* ---------- Стили (только для добавленных элементов) ---------- */
  const css = document.createElement('style');
  css.textContent = `
    html:not(.aqlx-tours) [data-aqlx-tour]{display:none!important}
    html.aqlx-tours [data-aqlx-tour]{font-size:15px!important;align-self:flex-end;order:2}
    [data-aqlx-btn]{order:1}
    .aqlx-name{display:inline!important;vertical-align:middle}
    .aqlx-arr{display:inline-flex;align-items:center;gap:2px;margin-left:10px;vertical-align:middle;font-size:18px;font-weight:800;line-height:1;transition:opacity 2s}
    .aqlx-arr svg{width:22px;height:22px}
    .aqlx-arr.up{color:#16a34a}
    .aqlx-arr.down{color:#dc2626}
    .aqlx-sig{font-size:11px;font-weight:600;letter-spacing:.08em;opacity:.08;margin-left:8px;user-select:none;vertical-align:middle}
    [data-aqlx-hidden]{display:none!important}
    [data-aqlx-spot] .kiosk-spot-bar{animation:none!important;width:100%!important}
    html.aqlx-spot-on [data-testid="kiosk-spotlight"]{display:none!important}
    [data-testid="kiosk-slides"] ol > li.kiosk-slide-row:nth-child(2) > span:first-child{color:#fff!important;
      background:linear-gradient(180deg,#ffffff 0%,#dfe4ec 45%,#aeb7c6 100%);-webkit-background-clip:text;background-clip:text;
      -webkit-text-fill-color:transparent;-webkit-text-stroke:1.5px #7c8698;filter:drop-shadow(0 1px 1px rgba(60,70,90,.25))}
    [data-testid="kiosk-slides"] ol > li.kiosk-slide-row:nth-child(3) > span:first-child{color:#b06f3c!important}
  `;
  document.head.appendChild(css);

  /* ---------- Вкладки ---------- */
  function press(btn) {
    if (!btn || isActive(btn)) return;
    state.clicking = true;
    try { btn.click(); } finally { state.clicking = false; }
  }

  // Что сейчас на экране с точки зрения пользователя
  function currentView() {
    if (holding() && state.view) return state.view;
    if (document.documentElement.classList.contains('aqlx-tours')) return TOURS;
    const a = tabs().find(isActive);
    return a && !isTour(a) ? a.dataset.testid : null;
  }

  function showView(view) {
    const root = document.documentElement;
    root.classList.toggle('aqlx-tours', view === TOURS);
    const all = tabs();
    if (view === TOURS) {
      const list = all.filter(isTour);
      if (!list.some((b) => b.dataset.testid === state.tour)) state.tour = list[0] ? list[0].dataset.testid : null;
      press(list.find((b) => b.dataset.testid === state.tour));
    } else {
      press(all.find((b) => b.dataset.testid === view));
    }
  }

  function ensureToursButton(all) {
    const nav = all[0] && all[0].parentElement;
    if (!nav || !all.some(isTour)) return;
    let btn = nav.querySelector('[data-aqlx-btn]');
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.aqlxBtn = '';
      btn.addEventListener('click', () => go(currentView() === TOURS ? firstMain() : TOURS));
    }
    const lastMain = all.filter((b) => !isTour(b)).pop();
    if (lastMain && btn.previousElementSibling !== lastMain) lastMain.after(btn);
    const sample = all.find((b) => !isActive(b)) || all[0];
    const on = document.documentElement.classList.contains('aqlx-tours');
    const cls = sample.className.replace(/\btext-ink(-faint)?\b/g, '').trim() + (on ? ' text-ink' : ' text-ink-faint');
    if (btn.className !== cls) btn.className = cls;
    const html = 'Турниры ' + (on ? '<span class="absolute inset-x-0 bottom-0 h-[3px] bg-primary"></span>' : '');
    if (btn.innerHTML !== html) btn.innerHTML = html;
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  const firstMain = () => { const b = tabs().find((x) => !isTour(x)); return b ? b.dataset.testid : null; };

  // Перейти на вкладку по команде пользователя и подержать её
  function go(view) {
    if (!view) return;
    if (view !== state.view) state.spot = null;
    state.view = view;
    hold();
    showView(view);
    update();
  }

  function enforce() {
    const all = tabs();
    if (!all.length) return;
    all.forEach((b) => { if (isTour(b) && !b.hasAttribute('data-aqlx-tour')) b.setAttribute('data-aqlx-tour', ''); });
    const root = document.documentElement;
    if (holding() && state.view) {
      // Пользователь выбрал вкладку — не даём автопрокрутке её сменить
      showView(state.view);
    } else {
      // Время вышло — обычный режим: листается само, FIFA/UFC пропускаются
      if (root.classList.contains('aqlx-tours')) root.classList.remove('aqlx-tours');
      state.view = null;
      state.spot = null;
      const active = all.find(isActive);
      if (active && isTour(active)) {
        const i = all.indexOf(active);
        press(all.slice(i + 1).concat(all.slice(0, i)).find((b) => !isTour(b)));
      }
    }
    ensureToursButton(all);
  }

  // Клики мышью по родным вкладкам тоже считаются выбором
  document.addEventListener('click', (e) => {
    if (state.clicking) return;
    const b = e.target.closest && e.target.closest(TAB_SEL);
    if (!b) return;
    if (isTour(b)) { state.tour = b.dataset.testid; state.view = TOURS; }
    else { state.view = b.dataset.testid; document.documentElement.classList.remove('aqlx-tours'); }
    state.spot = null;
    hold();
  }, true);

  /* ---------- Клавиатура ---------- */
  function stepMain(delta) {
    const all = tabs();
    const items = all.filter((b) => !isTour(b)).map((b) => b.dataset.testid).concat(all.some(isTour) ? [TOURS] : []);
    if (!items.length) return;
    let i = items.indexOf(currentView());
    i = i === -1 ? (delta > 0 ? 0 : items.length - 1) : (i + delta + items.length) % items.length;
    go(items[i]);
  }
  function stepTour(delta) {
    const list = tabs().filter(isTour);
    if (!list.length) return;
    let i = list.findIndex((b) => b.dataset.testid === state.tour);
    i = (i + delta + list.length) % list.length;
    state.tour = list[i].dataset.testid;
    go(TOURS);
  }
  function stepSpot(delta) {
    const n = spotTotal();
    if (!n) return;
    const cur = state.spot || spotIndexOnScreen() || 1;
    state.spot = ((cur - 1 + delta + n) % n) + 1;
    state.view = INSIGHTS;
    hold();
    update();
  }
  function stepVertical(delta) {
    const v = currentView();
    if (v === TOURS) stepTour(delta);
    else if (v === INSIGHTS) stepSpot(delta);
    else stepMain(delta);
  }

  window.addEventListener('keydown', (e) => {
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    const k = e.key;
    let ok = true;
    if (k === 'ArrowRight') stepMain(1);
    else if (k === 'ArrowLeft') stepMain(-1);
    else if (k === 'ArrowDown') stepVertical(1);
    else if (k === 'ArrowUp') stepVertical(-1);
    else if (k === 'Escape') { state.holdUntil = 0; state.spot = null; update(); }
    else if (k === 't' || k === 'T' || k === 'е' || k === 'Е') go(currentView() === TOURS ? firstMain() : TOURS);
    else if (e.code === 'KeyK' && e.ctrlKey && e.altKey) askVoiceKey();
    else if (e.code === 'KeyV' && e.ctrlKey && e.altKey) testVoice();
    else if (k === 'f' || k === 'F' || k === 'а' || k === 'А') {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      else document.documentElement.requestFullscreen().catch(() => {});
    } else ok = false;
    if (ok) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);

  /* ---------- «Инсайты»: листать карточки стрелками ---------- */
  const spotCache = {};   // номер карточки -> разметка, снятая с родного экрана
  let spotN = 0;
  const origSpot = () => document.querySelector('[data-testid="kiosk-spotlight"]');
  const counterOf = (el) => {
    const m = el && el.querySelector('.font-mono') && el.querySelector('.font-mono').textContent.match(/(\d+)\s*\/\s*(\d+)/);
    return m ? [+m[1], +m[2]] : null;
  };
  const spotIndexOnScreen = () => { const c = counterOf(origSpot()); return c ? c[0] : null; };
  const spotTotal = () => { const b = liveBoard || boardData(); return (b && b.insights && b.insights.length) || spotN; };
  const ANIM = /\bkiosk-(spot|slide)-(enter|leave)[\w-]*/g;

  function cacheSpot() {
    const el = origSpot();
    const c = counterOf(el);
    if (!c) return;
    spotN = c[1];
    // Запоминаем карточку только когда анимация перелистывания закончилась,
    // иначе под номером окажется старая, наполовину исчезнувшая карточка
    if (el.querySelector('[class*="kiosk-spot-enter"],[class*="kiosk-spot-leave"]')) return;
    if (el.querySelectorAll('div.grid').length !== 1) return;
    const html = el.outerHTML.replace(ANIM, '');
    if (spotCache[c[0]] !== html) spotCache[c[0]] = html;
  }

  const LABELS = { tasks: 'Больше всех задач', coder: 'Больше всех кода', early: 'Пришёл раньше всех', regular: 'Чаще всех в академии', peak: 'Пиковый час', reader: 'Больше всех читал' };
  const UNITS = { tasks: 'задач', minutes: 'мин', days: 'дн.', time: '' };

  function buildSpot(idx) {
    const host = document.createElement('div');
    const base = spotCache[idx] || Object.values(spotCache)[0];
    if (!base) return null;
    host.innerHTML = base;
    const el = host.firstElementChild;
    el.removeAttribute('data-testid');
    el.removeAttribute('data-aqlx-hidden');
    el.querySelectorAll('[data-testid]').forEach((x) => x.removeAttribute('data-testid'));
    if (!spotCache[idx]) {
      // Этой карточки ещё не было на экране — собираем из данных портала
      const b = liveBoard || boardData();
      const x = b && b.insights && b.insights[idx - 1];
      if (x) {
        const box = el.querySelector('div.grid > div');
        if (box && x.avatar) {
          box.innerHTML = `<img src="${x.avatar.replace(/"/g, '&quot;')}" alt="" class="size-full object-cover">`;
        } else if (box) {
          // Карточка без фото (например, «Пиковый час») — синий блок со временем, как на миниатюре
          box.classList.remove('bg-tint');
          box.classList.add('bg-primary');
          box.innerHTML = '<span class="flex size-full items-center justify-center font-display font-black text-white" style="font-size:120px"></span>';
          box.firstChild.textContent = x.value;
        }
        const lab = el.querySelector('p.uppercase span.truncate');
        if (lab) lab.textContent = LABELS[x.key] || x.key;
        const val = el.querySelector('p.font-display.whitespace-nowrap');
        if (val) val.textContent = `${x.value} ${UNITS[x.unit] || ''}`.trim();
        const nm = el.querySelector('p.mt-6');
        if (nm) nm.textContent = x.name || '';
      }
      const cnt = el.querySelector('.font-mono');
      if (cnt) cnt.textContent = `${idx} / ${spotTotal()}`;
      const bar = el.querySelector('.kiosk-spot-bar');
      const track = el.querySelectorAll('ol > li > span:first-child')[idx - 1];
      if (bar && track) { track.innerHTML = ''; track.appendChild(bar); }
      el.querySelectorAll('ol > li > span:last-child').forEach((s, i) => {
        s.classList.toggle('ring-4', i === idx - 1);
        s.classList.toggle('ring-primary', i === idx - 1);
        s.classList.toggle('opacity-45', i !== idx - 1);
      });
    }
    el.dataset.aqlxSpot = String(idx);
    return el;
  }

  function drawSpot() {
    cacheSpot();
    const orig = origSpot();
    const clone = document.querySelector('[data-aqlx-spot]');
    const want = currentView() === INSIGHTS && holding() ? state.spot : null;
    const root = document.documentElement;
    if (!orig || !want) {
      if (clone) clone.remove();
      root.classList.remove('aqlx-spot-on');
      return;
    }
    if (clone && clone.dataset.aqlxSpot === String(want) && clone.previousElementSibling === orig) return;
    const el = buildSpot(want);
    if (!el) return;
    if (clone) clone.remove();
    orig.after(el);
    root.classList.add('aqlx-spot-on');
  }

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

  // Сайт обновляет таблицу запросом /board — берём свежие данные оттуда же
  let liveBoard = null;
  async function fetchBoard() {
    try {
      const r = await fetch(location.pathname.replace(/\/+$/, '') + '/board', { headers: { Accept: 'application/json' }, credentials: 'same-origin', cache: 'no-store' });
      if (!r.ok) return;
      const j = await r.json();
      if (j && j.top) { liveBoard = j; trackRanks(); drawArrows(); }
    } catch (e) { /* нет связи — попробуем в следующий раз */ }
  }

  function trackRanks() {
    const b = liveBoard || boardData();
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
      if (label && names.has(label.textContent.trim().toUpperCase()) && !seg.hasAttribute('data-aqlx-hidden')) seg.setAttribute('data-aqlx-hidden', '');
    });
  }

  /* ---------- Голос: приветствие при отметке ---------- */
  // Сайт сам узнаёт об отметке через /pulse и показывает экран «kiosk-greeting».
  // Скрипт только читает те же события (свой курсор, ничего не меняет на сервере) и проговаривает имя.
  const KIOSK = location.pathname.replace(/\/+$/, '');
  const voiceKey = () => store.get('fishKey', '');
  let pulseCursor = null;
  let pulseBusy = false;
  let lastGreetEl = null;
  const spoken = new Set();
  const ttsCache = new Map();
  const sayQueue = [];
  let saying = false;

  function askVoiceKey() {
    const cur = voiceKey();
    const v = window.prompt('Ключ Fish Audio для голосового приветствия (пусто — выключить голос):', cur ? '•••••• (уже сохранён)' : '');
    if (v === null || v.startsWith('••')) return;
    store.set('fishKey', v.trim());
    voiceErr = '';
    hint(v.trim() ? 'Голос включён' : 'Голос выключен');
    if (v.trim()) testVoice();
    voiceStatus();
  }

  function testVoice() {
    if (!voiceKey()) return askVoiceKey();
    say('Голос работает! | Хорошего учебного дня!');
  }

  // Звук в браузере разрешён только после первого нажатия/клика на странице.
  // Ловим любое касание и сразу «разблокируем» звук тихим звуком.
  let audioOk = !!(navigator.userActivation && navigator.userActivation.hasBeenActive);
  let voiceErr = '';
  function unlockAudio(e) {
    if (audioOk || (e && !e.isTrusted)) return;
    audioOk = true; // после настоящего нажатия Chrome разрешает звук до перезагрузки страницы
    voiceStatus();
  }
  ['pointerdown', 'keydown', 'touchstart'].forEach((t) => window.addEventListener(t, unlockAudio, true));

  // Постоянная плашка, пока голос не готов: нет ключа / нужен клик / ошибка Fish Audio
  let badgeEl = null;
  function voiceStatus() {
    let text = '';
    if (!VOICE_ON) text = '';
    else if (!voiceKey()) text = '🔇 Голос: нажмите сюда и вставьте ключ Fish Audio';
    else if (voiceErr) text = voiceErr;
    else if (!audioOk) text = '🔈 Нажмите сюда (или любую клавишу), чтобы включить звук';
    if (!badgeEl) {
      badgeEl = document.createElement('div');
      badgeEl.style.cssText = 'position:fixed;left:16px;bottom:16px;z-index:2147483000;background:rgba(20,20,20,.8);color:#fff;font:600 14px/1.3 system-ui,sans-serif;padding:8px 12px;border-radius:10px;cursor:pointer;display:none';
      badgeEl.addEventListener('click', (e) => {
        e.stopPropagation();
        unlockAudio();
        if (!voiceKey() || voiceErr.includes('ключ')) askVoiceKey();
        else { voiceErr = ''; testVoice(); }
        voiceStatus();
      }, true);
      document.body.appendChild(badgeEl);
    }
    badgeEl.textContent = text;
    badgeEl.style.display = text ? 'block' : 'none';
  }

  const KZ = { 'Қ': 'К', 'қ': 'к', 'Ұ': 'У', 'ұ': 'у', 'Ү': 'У', 'ү': 'у', 'Ө': 'О', 'ө': 'о', 'Ә': 'А', 'ә': 'а', 'Ғ': 'Г', 'ғ': 'г', 'Ң': 'Н', 'ң': 'н', 'І': 'И', 'і': 'и', 'Һ': 'Х', 'һ': 'х' };
  const norm = (s) => String(s || '').replace(/[ҚқҰұҮүӨөӘәҒғҢңІіҺһ]/g, (c) => KZ[c]).toLowerCase().replace(/[^a-zа-яё ]/g, ' ').trim();

  function isMister(name) {
    const parts = norm(name).split(/\s+/);
    return MISTERS.some(([first, initial]) =>
      parts[0] === norm(first) && (!initial || (parts[1] || '').startsWith(norm(initial))));
  }

  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  function greetingText(g) {
    // Казахские буквы заменяем на русские, чтобы голос читал имя правильно (Құрман → Курман)
    const raw = String(g.name || '').trim().split(/\s+/)[0].replace(/[ҚқҰұҮүӨөӘәҒғҢңІіҺһ]/g, (c) => KZ[c]);
    if (!raw) return '';
    const first = PRONOUNCE[norm(raw)] || autoStress(raw); // как произносить (ударение)
    const who = (isMister(g.name) ? 'мистер ' : '') + first;
    const h = new Date().getHours();
    const hello = pick(['Здравствуйте', h < 12 ? 'Доброе утро' : h < 18 ? 'Добрый день' : 'Добрый вечер']);
    const wish = g.birthday ? 'С днём рождения! И хорошего учебного дня!'
      : pick(['Хорошего учебного дня!', 'Желаю хорошего учебного дня!', 'Продуктивного учебного дня!', 'Удачной учёбы сегодня!']);
    return `${hello}, ${who}! | ${wish}`; // «|» — место паузы: две фразы озвучиваются отдельно
  }

  // Казахские имена обычно с ударением на последний слог. Имена на -а/-я (часто женские) не трогаем.
  function autoStress(name) {
    if (/[аяё́]$/i.test(name) || name.includes('́')) return name;
    const vowels = [...name.matchAll(/[аеёиоуыэюя]/gi)];
    if (vowels.length < 2) return name;
    const i = vowels[vowels.length - 1].index + 1;
    return name.slice(0, i) + '́' + name.slice(i);
  }

  async function tts(text) {
    if (ttsCache.has(text)) return ttsCache.get(text);
    const body = { text, format: 'mp3' };
    if (VOICE_ID) body.reference_id = VOICE_ID;
    const r = await fetch('https://api.fish.audio/v1/tts', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + voiceKey(), 'Content-Type': 'application/json', model: VOICE_MODEL },
      body: JSON.stringify(body),
    });
    if (!r.ok) {
      voiceErr = r.status === 401 || r.status === 403 ? '⚠️ Голос: Fish Audio не принял ключ — нажмите, чтобы вставить заново'
        : r.status === 402 ? '⚠️ Голос: на Fish Audio закончился баланс'
        : '⚠️ Голос: ошибка Fish Audio ' + r.status + ' — нажмите, чтобы повторить';
      voiceStatus();
      throw new Error('Fish Audio ' + r.status);
    }
    if (voiceErr) { voiceErr = ''; voiceStatus(); }
    const url = URL.createObjectURL(await r.blob());
    ttsCache.set(text, url);
    if (ttsCache.size > 40) { const [k, u] = ttsCache.entries().next().value; URL.revokeObjectURL(u); ttsCache.delete(k); }
    return url;
  }

  async function sayNext() {
    if (saying || !sayQueue.length) return;
    saying = true;
    const text = sayQueue.shift();
    try {
      const parts = text.split('|').map((s) => s.trim()).filter(Boolean);
      const urls = await Promise.all(parts.map(tts));
      await new Promise((res) => setTimeout(res, VOICE_DELAY_MS));
      for (let i = 0; i < urls.length; i++) {
        if (i) await new Promise((res) => setTimeout(res, VOICE_GAP_MS));
        const a = new Audio(urls[i]);
        await a.play();
        await new Promise((res) => { a.onended = res; a.onerror = res; setTimeout(res, 15000); });
      }
    } catch (e) {
      if (e && e.name === 'NotAllowedError') { audioOk = false; voiceStatus(); }
      else console.warn('[aqlx] голос:', e);
    } finally {
      saying = false;
      sayNext();
    }
  }

  function say(text) {
    if (!VOICE_ON || !voiceKey() || !text) return;
    sayQueue.push(text);
    sayNext();
  }

  async function checkPulse() {
    if (!VOICE_ON || !voiceKey() || pulseBusy) return;
    pulseBusy = true;
    try {
      const first = pulseCursor === null;
      const r = await fetch(KIOSK + '/pulse' + (first ? '' : '?after=' + pulseCursor), { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } });
      if (!r.ok) return;
      const j = await r.json();
      if (first) { pulseCursor = j.last_id || 0; return; } // старые отметки не озвучиваем
      for (const g of j.greetings || []) {
        pulseCursor = Math.max(pulseCursor, g.id || pulseCursor);
        const id = g.uuid || g.id;
        if (spoken.has(id)) continue;
        spoken.add(id);
        if (VOICE_ONLY_FIRST && g.created === false) continue;
        say(greetingText(g));
      }
    } catch (e) { /* нет связи — следующая проверка */ } finally { pulseBusy = false; }
  }

  // Как только сайт показал экран приветствия — сразу проверяем, кто отметился
  function watchGreeting() {
    const el = document.querySelector('[data-testid="kiosk-greeting"]');
    if (el && el !== lastGreetEl) checkPulse();
    lastGreetEl = el;
  }

  let hintEl = null;
  function hint(text) {
    if (!hintEl) {
      hintEl = document.createElement('div');
      hintEl.style.cssText = 'position:fixed;right:16px;bottom:64px;z-index:2147483000;background:rgba(20,20,20,.75);color:#fff;font:600 14px/1.3 system-ui,sans-serif;padding:8px 12px;border-radius:10px;pointer-events:none;transition:opacity .5s';
      document.body.appendChild(hintEl);
    }
    hintEl.textContent = text;
    hintEl.style.opacity = '1';
    clearTimeout(hint.t);
    hint.t = setTimeout(() => { hintEl.style.opacity = '0'; }, 6000);
  }

  /* ---------- Цикл обновления ---------- */
  let pending = null;
  function update() {
    if (pending) { clearTimeout(pending); pending = null; }
    enforce();
    trackRanks();
    drawArrows();
    drawSpot();
    signature();
    ticker();
    watchGreeting();
  }
  const schedule = () => { if (!pending) pending = setTimeout(update, 60); };
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-pressed'] });

  setInterval(() => { pruneMoves(); update(); }, 1000);
  setInterval(fetchBoard, 30000);
  fetchBoard();
  setInterval(checkPulse, 5000); // запасная проверка, если экран приветствия пропущен
  checkPulse();
  voiceStatus();

  // Отладка: в консоли window.__aqlx.simulate() — показать пример стрелок на текущем топе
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
    // Проверка голоса: window.__aqlx.greet('Бекасыл Қ.') — скажет приветствие без настоящей отметки
    greet(name, birthday) { const t = greetingText({ name, birthday }); say(t); return t; },
    text: (name) => greetingText({ name }),
  };

  update();
})();
