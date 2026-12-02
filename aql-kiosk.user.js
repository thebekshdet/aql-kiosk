// ==UserScript==
// @name         AQL Kiosk — новый экран
// @namespace    lunnary
// @version      1.0.0
// @description  Новый дизайн лобби-экрана aql: рейтинг недели со стрелками перемещений, вкладка «Турниры», управление с клавиатуры.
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
  const ARROW_OPACITY = 0.6;  // начальная прозрачность стрелки
  const IDLE_SECONDS = 60;    // через сколько секунд без нажатий вернуться на «Главную»

  if (window.__aqlx) return;
  const appEl = document.querySelector('[data-page]');
  if (!appEl) return;
  let page;
  try { page = JSON.parse(appEl.dataset.page); } catch (e) { return; }
  if (!page || !page.props || !page.props.board) return; // не экран-витрина (например, страница скана QR)

  const FADE_MS = ARROW_MINUTES * 60 * 1000;

  /* ---------- Утилиты ---------- */
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const initials = (n) => String(n || '?').split(/\s+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  const avatar = (url, name, cls) =>
    `<div class="av ${cls || ''}"><span>${esc(initials(name))}</span>${url ? `<i style="background-image:url('${esc(url)}')"></i>` : ''}</div>`;
  const store = {
    get(k, d) { try { const v = localStorage.getItem('aqlx.' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('aqlx.' + k, JSON.stringify(v)); } catch (e) { /* хранилище недоступно */ } },
  };
  const weekKey = (iso) => {
    const d = new Date(String(iso || new Date().toISOString()).slice(0, 10) + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    return d.toISOString().slice(0, 10);
  };
  const DAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  const UNITS = { minutes: 'мин', tasks: 'задач', days: 'дн.', time: '', record: '' };
  const INSIGHTS = { tasks: 'Больше всех задач', coder: 'Кодер дня', early: 'Раньше всех', regular: 'Постоянство', peak: 'Пиковый час', reader: 'Читатель дня', books: 'Книги' };
  const TOPICS = { reading: 'Чтение', tasks: 'Задачи', code: 'Код', tutor: 'Тьютор' };
  const STATUS = { finished: 'завершён', registration: 'идёт регистрация', live: 'идёт сейчас', ongoing: 'идёт сейчас', upcoming: 'скоро' };
  const ROUND = (f) => (['Финал', 'Полуфинал', '1/4 финала', '1/8 финала'][f] || `Раунд`);

  /* ---------- Состояние ---------- */
  const state = {
    props: page.props,
    version: page.version,
    url: page.url,
    tab: 'home',
    sel: -1,      // выбранная строка рейтинга
    tsel: 0,      // выбранный турнир
    qrLeft: (page.props.qr && page.props.qr.seconds) || 20,
    qrTotal: (page.props.qr && page.props.qr.seconds) || 20,
    nextPoll: (page.props.board && page.props.board.poll) || 15,
    lastKey: Date.now(),
    busy: false,
    online: true,
  };
  let ranks = store.get('ranks', null); // { week, order: [имена] }
  let moves = store.get('moves', {});   // { имя: { dir, by, isNew, t } }

  function trackRanks(board) {
    const order = ((board.top && board.top.rows) || []).map((r) => r.name);
    const wk = weekKey(board.now);
    const now = Date.now();
    if (ranks && ranks.week === wk) {
      order.forEach((n, i) => {
        const p = ranks.order.indexOf(n);
        if (p === -1) moves[n] = { dir: 'up', by: 0, isNew: true, t: now };
        else if (p !== i) moves[n] = { dir: p > i ? 'up' : 'down', by: Math.abs(p - i), t: now };
      });
    } else {
      moves = {}; // новая неделя — таблица обнулилась, стрелки не нужны
    }
    ranks = { week: wk, order };
    pruneMoves(order);
    store.set('ranks', ranks);
  }
  function pruneMoves(order) {
    const now = Date.now();
    let changed = false;
    for (const n in moves) {
      if (now - moves[n].t > FADE_MS || (order && !order.includes(n))) { delete moves[n]; changed = true; }
    }
    store.set('moves', moves);
    return changed;
  }

  /* ---------- Стили ---------- */
  const font = document.createElement('link');
  font.rel = 'stylesheet';
  font.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap';
  document.head.appendChild(font);

  const css = document.createElement('style');
  css.textContent = `
  html{font-size:min(0.5208vw,0.9259vh)!important}
  body{background:#0a0c11!important;overflow:hidden!important;margin:0}
  #aqlx{--bg:#0a0c11;--panel:#12161f;--panel2:#181d28;--line:#222938;--text:#f1f3f8;--muted:#8790a4;--dim:#5a6276;
    --accent:#5b7cff;--up:#2fd47a;--down:#ff4b5c;--gold:#ffc53d;--silver:#c9d2e3;--bronze:#e08a4f;
    position:fixed;inset:0;z-index:2147483000;background:var(--bg);color:var(--text);
    font-family:Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;font-size:1.6rem;
    display:grid;grid-template-rows:auto 1fr auto;gap:2rem;padding:2.4rem 3.2rem 2rem;box-sizing:border-box;
    -webkit-font-smoothing:antialiased;font-variant-numeric:tabular-nums}
  #aqlx *{box-sizing:border-box}
  #aqlx .hdr{display:flex;align-items:center;gap:3rem}
  #aqlx .logo{font-weight:900;font-size:3.6rem;letter-spacing:-.04em;display:flex;align-items:baseline;gap:1rem}
  #aqlx .logo .dot{color:var(--accent)}
  #aqlx .sig{font-size:1.3rem;font-weight:500;letter-spacing:.08em;opacity:.09;user-select:none}
  #aqlx .tabs{display:flex;gap:.8rem;background:var(--panel);padding:.6rem;border-radius:1.4rem;border:1px solid var(--line)}
  #aqlx .tab{font:inherit;font-weight:700;font-size:1.8rem;color:var(--muted);background:none;border:0;padding:1rem 2.4rem;border-radius:1rem;cursor:pointer;transition:background .25s,color .25s}
  #aqlx .tab.on{background:var(--accent);color:#fff}
  #aqlx .tab kbd{font:inherit;font-size:1.2rem;opacity:.5;margin-left:.8rem}
  #aqlx .clock{margin-left:auto;text-align:right;line-height:1}
  #aqlx .clock b{font-size:6.4rem;font-weight:900;letter-spacing:-.04em}
  #aqlx .clock b small{font-size:2.4rem;color:var(--dim);font-weight:700;margin-left:.4rem}
  #aqlx .clock div{font-size:1.7rem;color:var(--muted);margin-top:.6rem;text-transform:capitalize}
  #aqlx .view{min-height:0;display:none}
  #aqlx .view.on{display:grid}
  #aqlx .home{grid-template-columns:1.6fr 1fr;gap:2rem}
  #aqlx .card{background:var(--panel);border:1px solid var(--line);border-radius:2rem;padding:2.4rem;min-height:0;position:relative}
  #aqlx .ttl{display:flex;align-items:baseline;gap:1.2rem;margin-bottom:1.8rem}
  #aqlx .ttl h2{margin:0;font-size:2.6rem;font-weight:800;letter-spacing:-.02em}
  #aqlx .ttl span{color:var(--muted);font-size:1.5rem}
  /* рейтинг */
  #aqlx .lb{display:flex;flex-direction:column}
  #aqlx .lb-head,#aqlx .row{display:grid;grid-template-columns:5rem 6.4rem 6rem minmax(0,1fr) 22rem 11rem 8rem 8rem;align-items:center;gap:1.4rem}
  #aqlx .lb-head{color:var(--dim);font-size:1.25rem;font-weight:600;text-transform:uppercase;letter-spacing:.08em;padding:0 2rem .8rem}
  #aqlx .lb-head .r{text-align:right}
  #aqlx .lb-list{position:relative;flex:1;min-height:0}
  #aqlx .row{position:absolute;left:0;right:0;padding:0 2rem;border-radius:1.4rem;background:var(--panel2);border:1px solid transparent;
    transition:transform .9s cubic-bezier(.2,.8,.2,1),opacity .6s,border-color .2s,background .2s}
  #aqlx .row.sel{border-color:var(--accent);background:#1b2235}
  #aqlx .row.gone{opacity:0}
  #aqlx .row .pl{font-size:3rem;font-weight:900;color:var(--dim);text-align:center}
  #aqlx .row.p1 .pl{color:var(--gold)} #aqlx .row.p2 .pl{color:var(--silver)} #aqlx .row.p3 .pl{color:var(--bronze)}
  #aqlx .row.p1{background:linear-gradient(90deg,rgba(255,197,61,.13),var(--panel2) 45%)}
  #aqlx .arr{display:inline-flex;align-items:center;gap:.3rem;font-weight:800;font-size:1.7rem;transition:opacity 1.5s;white-space:nowrap}
  #aqlx .arr.up{color:var(--up)} #aqlx .arr.down{color:var(--down)}
  #aqlx .arr svg{width:2.4rem;height:2.4rem}
  #aqlx .av{position:relative;width:5.6rem;height:5.6rem;border-radius:50%;overflow:hidden;background:#273049;display:grid;place-items:center;flex:none}
  #aqlx .av span{font-weight:800;font-size:1.8rem;color:#aab4cc}
  #aqlx .av i{position:absolute;inset:0;background-size:cover;background-position:center}
  #aqlx .row.p1 .av{box-shadow:0 0 0 .3rem var(--gold)}
  #aqlx .nm{font-size:2.3rem;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  #aqlx .cells{display:grid;grid-template-columns:repeat(7,1fr);gap:.5rem;align-items:end;height:4.4rem}
  #aqlx .cells i{display:block;background:#2a3246;border-radius:.4rem;min-height:.4rem}
  #aqlx .cells i.f{background:var(--accent)}
  #aqlx .cells i.t{background:#9db1ff}
  #aqlx .mins{text-align:right;font-size:3rem;font-weight:900;letter-spacing:-.03em}
  #aqlx .mins small{font-size:1.3rem;color:var(--muted);font-weight:600;margin-left:.3rem}
  #aqlx .sm{text-align:right;font-size:2rem;font-weight:700}
  #aqlx .sm small{display:block;font-size:1.1rem;color:var(--dim);font-weight:600;text-transform:uppercase;letter-spacing:.06em}
  #aqlx .streak{color:#ff9d3d}
  #aqlx .detail{position:absolute;left:2.4rem;right:2.4rem;bottom:2.4rem;background:#1b2235;border:1px solid var(--accent);border-radius:1.6rem;padding:1.8rem 2.2rem;
    display:none;align-items:center;gap:2.4rem;box-shadow:0 2rem 5rem rgba(0,0,0,.5)}
  #aqlx .detail.on{display:flex}
  #aqlx .detail .nm{font-size:2.6rem}
  #aqlx .detail .days{display:flex;gap:1.6rem;margin-left:auto}
  #aqlx .detail .days div{text-align:center;font-size:2rem;font-weight:800}
  #aqlx .detail .days div small{display:block;font-size:1.2rem;color:var(--muted);font-weight:600}
  #aqlx .detail .days div.t{color:#9db1ff}
  /* правая колонка */
  #aqlx .side{display:flex;flex-direction:column;gap:2rem;min-height:0}
  #aqlx .qr{display:flex;gap:2.4rem;align-items:center}
  #aqlx .qr-img{width:15rem;height:15rem;background:#fff;border-radius:1.4rem;padding:1rem;flex:none}
  #aqlx .qr-img svg{width:100%;height:100%;display:block}
  #aqlx .qr h3{margin:0;font-size:4rem;font-weight:900;letter-spacing:-.03em}
  #aqlx .qr p{margin:.6rem 0 1.6rem;color:var(--muted);font-size:1.6rem}
  #aqlx .bar{height:.7rem;background:#232a3a;border-radius:1rem;overflow:hidden}
  #aqlx .bar i{display:block;height:100%;background:var(--accent);border-radius:1rem;transition:width 1s linear}
  #aqlx .qr-n{margin-top:.8rem;color:var(--dim);font-size:1.3rem}
  #aqlx .pulse{flex:1;display:flex;flex-direction:column;gap:1.6rem;overflow:hidden}
  #aqlx .pulse .grow{flex:1;min-height:6rem;max-height:16rem;display:flex;flex-direction:column}
  #aqlx .pulse .grow .hours{flex:1;height:auto}
  #aqlx .stats{display:grid;grid-template-columns:repeat(3,1fr);gap:1.2rem}
  #aqlx .stat{background:var(--panel2);border-radius:1.4rem;padding:1.4rem 1.6rem}
  #aqlx .stat b{display:block;font-size:3.8rem;font-weight:900;letter-spacing:-.03em;line-height:1.05}
  #aqlx .stat span{color:var(--muted);font-size:1.35rem;font-weight:600}
  #aqlx .stat .live{display:inline-block;width:1rem;height:1rem;border-radius:50%;background:var(--up);margin-right:.6rem;animation:aqlxp 1.6s infinite}
  @keyframes aqlxp{50%{opacity:.25}}
  #aqlx .meta{display:flex;gap:1.6rem;align-items:center;color:var(--muted);font-size:1.5rem;flex-wrap:wrap}
  #aqlx .meta b{color:var(--text)}
  #aqlx .chip{padding:.4rem 1.2rem;border-radius:2rem;font-weight:700;font-size:1.4rem}
  #aqlx .chip.up{background:rgba(47,212,122,.14);color:var(--up)} #aqlx .chip.down{background:rgba(255,75,92,.14);color:var(--down)}
  #aqlx .lbl{color:var(--dim);font-size:1.2rem;font-weight:700;text-transform:uppercase;letter-spacing:.08em;margin-bottom:.8rem}
  #aqlx .hours{display:flex;gap:.6rem;align-items:flex-end;height:9rem}
  #aqlx .hours div{flex:1;display:flex;flex-direction:column;align-items:center;gap:.4rem;height:100%;justify-content:flex-end}
  #aqlx .hours i{display:block;width:100%;background:linear-gradient(#7b95ff,#4562e8);border-radius:.5rem .5rem .2rem .2rem;min-height:.3rem}
  #aqlx .hours i.pk{background:linear-gradient(#ffd66b,#f0a020)}
  #aqlx .hours small{font-size:1.05rem;color:var(--dim)}
  #aqlx .topics{display:flex;height:1.2rem;border-radius:1rem;overflow:hidden;gap:.3rem}
  #aqlx .tl{display:flex;gap:1.8rem;margin-top:.8rem;font-size:1.35rem;color:var(--muted)}
  #aqlx .tl i{display:inline-block;width:1rem;height:1rem;border-radius:.3rem;margin-right:.5rem;vertical-align:-.05rem}
  #aqlx .ins{display:grid;grid-template-columns:1fr 1fr;gap:1.2rem 2rem}
  #aqlx .in{display:flex;align-items:center;gap:1.2rem;min-width:0}
  #aqlx .in .av{width:4.2rem;height:4.2rem}
  #aqlx .in .av span{font-size:1.4rem}
  #aqlx .in > div:not(.av){min-width:0;flex:1}
  #aqlx .in small{display:block;color:var(--muted);font-size:1.25rem;font-weight:600}
  #aqlx .in b{font-size:1.7rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}
  #aqlx .in em{font-style:normal;font-weight:900;font-size:2.2rem;white-space:nowrap}
  #aqlx .in em small{display:inline;font-size:1.2rem;margin-left:.3rem}
  /* турниры */
  #aqlx .tours{grid-template-columns:34rem 1fr;gap:2rem}
  #aqlx .tlist{display:flex;flex-direction:column;gap:1rem}
  #aqlx .ti{padding:1.6rem 1.8rem;border-radius:1.4rem;background:var(--panel2);border:1px solid transparent;cursor:pointer;transition:border-color .2s,background .2s}
  #aqlx .ti.on{border-color:var(--accent);background:#1b2235}
  #aqlx .ti b{display:block;font-size:2rem}
  #aqlx .ti small{color:var(--muted);font-size:1.35rem}
  #aqlx .tside{display:flex;flex-direction:column;gap:2rem;min-height:0}
  #aqlx .tside .qr{flex-direction:column;text-align:center;gap:1.2rem;margin-top:auto}
  #aqlx .tside .qr-img{width:16rem;height:16rem}
  #aqlx .tside .qr h3{font-size:2.6rem}
  #aqlx .tside .qr p{display:none}
  #aqlx .tbody{overflow:hidden}
  #aqlx .thead{display:flex;align-items:center;gap:2rem;margin-bottom:2.4rem}
  #aqlx .thead h2{margin:0;font-size:4rem;font-weight:900;letter-spacing:-.03em}
  #aqlx .champ{margin-left:auto;display:flex;align-items:center;gap:1.4rem;background:rgba(255,197,61,.1);border:1px solid rgba(255,197,61,.35);border-radius:1.6rem;padding:1.2rem 2rem}
  #aqlx .champ small{display:block;color:var(--gold);font-size:1.2rem;font-weight:700;text-transform:uppercase;letter-spacing:.08em}
  #aqlx .champ b{font-size:2.2rem}
  #aqlx .soon{background:rgba(91,124,255,.12);border:1px solid rgba(91,124,255,.35);border-radius:1.4rem;padding:1.4rem 2rem;margin-bottom:2rem;font-size:1.8rem}
  #aqlx .soon b{color:#9db1ff}
  #aqlx table{width:100%;border-collapse:separate;border-spacing:0 .8rem;font-size:2.1rem}
  #aqlx th{text-align:left;color:var(--dim);font-size:1.25rem;text-transform:uppercase;letter-spacing:.08em;font-weight:700;padding:0 2rem}
  #aqlx td{background:var(--panel2);padding:1.4rem 2rem;font-weight:600}
  #aqlx td:first-child{border-radius:1.2rem 0 0 1.2rem;width:7rem;font-weight:900;color:var(--dim)}
  #aqlx td:last-child{border-radius:0 1.2rem 1.2rem 0}
  #aqlx tr.c td{background:linear-gradient(90deg,rgba(255,197,61,.14),var(--panel2) 50%)}
  #aqlx tr.c td:first-child{color:var(--gold)}
  #aqlx .rec{font-weight:900}
  #aqlx .bracket{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:3rem;align-items:center;height:calc(100% - 12rem)}
  #aqlx .rnd{display:flex;flex-direction:column;justify-content:space-around;height:100%;gap:1.6rem}
  #aqlx .rnd > small{color:var(--dim);font-weight:700;text-transform:uppercase;letter-spacing:.08em;font-size:1.25rem;text-align:center}
  #aqlx .m{background:var(--panel2);border-radius:1.4rem;overflow:hidden;border:1px solid var(--line)}
  #aqlx .m div{display:flex;align-items:center;gap:1.2rem;padding:1rem 1.4rem;font-size:1.8rem;color:var(--muted)}
  #aqlx .m div + div{border-top:1px solid var(--line)}
  #aqlx .m div.w{color:var(--text);font-weight:800}
  #aqlx .m .av{width:3.6rem;height:3.6rem}
  #aqlx .m .av span{font-size:1.2rem}
  #aqlx .m em{margin-left:auto;font-style:normal;font-weight:900}
  #aqlx .m-score{text-align:center;font-size:1.3rem;color:var(--dim);padding:.4rem 0}
  #aqlx .empty{color:var(--muted);font-size:2rem;padding:4rem 0}
  /* низ */
  #aqlx .ftr{display:flex;align-items:center;gap:2.4rem;color:var(--muted);font-size:1.5rem;border-top:1px solid var(--line);padding-top:1.4rem;min-width:0}
  #aqlx .tick{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  #aqlx .tick b{color:var(--text)}
  #aqlx .keys{color:var(--dim);white-space:nowrap}
  #aqlx .keys kbd{font:inherit;font-weight:700;border:1px solid var(--line);border-radius:.5rem;padding:.1rem .7rem;margin:0 .3rem;color:var(--muted)}
  #aqlx .net{width:1rem;height:1rem;border-radius:50%;background:var(--up)}
  #aqlx .net.off{background:var(--down)}
  `;
  document.head.appendChild(css);
  appEl.style.display = 'none';

  /* ---------- Каркас ---------- */
  const root = document.createElement('div');
  root.id = 'aqlx';
  root.innerHTML = `
    <div class="hdr">
      <div class="logo">aql<span class="dot">.</span><span class="sig">lunnary</span></div>
      <div class="tabs">
        <button class="tab" data-tab="home">Главная<kbd>1</kbd></button>
        <button class="tab" data-tab="tours">Турниры<kbd>2</kbd></button>
      </div>
      <div class="clock"><b id="ax-time"></b><div id="ax-date"></div></div>
    </div>
    <div class="view home" data-view="home">
      <div class="card lb">
        <div class="ttl"><h2>Рейтинг недели</h2><span>минуты учёбы с понедельника</span></div>
        <div class="lb-head"><div>#</div><div></div><div></div><div>Ученик</div><div>Пн — Вс</div><div class="r">Минуты</div><div class="r">Задачи</div><div class="r">Серия</div></div>
        <div class="lb-list" id="ax-list"></div>
        <div class="detail" id="ax-detail"></div>
      </div>
      <div class="side">
        <div class="card qr" id="ax-qr-home"></div>
        <div class="card pulse" id="ax-pulse"></div>
        <div class="card" id="ax-ins"></div>
      </div>
    </div>
    <div class="view tours" data-view="tours">
      <div class="tside">
        <div class="tlist" id="ax-tlist"></div>
        <div class="card qr" id="ax-qr-tours"></div>
      </div>
      <div class="card tbody" id="ax-tbody"></div>
    </div>
    <div class="ftr">
      <div class="net" id="ax-net" title="Связь с порталом"></div>
      <div class="tick" id="ax-tick"></div>
      <div class="keys"><kbd>←</kbd><kbd>→</kbd> разделы <kbd>↑</kbd><kbd>↓</kbd> выбор <kbd>F</kbd> экран</div>
    </div>`;
  document.body.appendChild(root);
  const $ = (id) => document.getElementById(id);

  /* ---------- Рендер: рейтинг ---------- */
  const rowEls = new Map();
  const ARROW_UP = '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 4l8 9h-5v7H9v-7H4z"/></svg>';
  const ARROW_DOWN = '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 20l-8-9h5V4h6v7h5z"/></svg>';

  function arrowHtml(name) {
    const m = moves[name];
    if (!m) return '';
    const label = m.isNew ? 'new' : (m.by > 1 ? m.by : '');
    return `<span class="arr ${m.dir}" data-t="${m.t}" style="opacity:${arrowOpacity(m.t)}">${m.dir === 'up' ? ARROW_UP : ARROW_DOWN}${label}</span>`;
  }
  const arrowOpacity = (t) => Math.max(0, ARROW_OPACITY * (1 - (Date.now() - t) / FADE_MS)).toFixed(3);

  function renderBoard() {
    const rows = (state.props.board.top && state.props.board.top.rows) || [];
    const list = $('ax-list');
    const max = Math.max(1, ...rows.flatMap((r) => r.cells || []));
    const seen = new Set();
    rows.forEach((r, i) => {
      seen.add(r.name);
      let el = rowEls.get(r.name);
      if (!el) {
        el = document.createElement('div');
        el.className = 'row gone';
        list.appendChild(el);
        rowEls.set(r.name, el);
        setTimeout(() => el.classList.remove("gone"), 30);
      }
      el.dataset.i = i;
      el.classList.remove('p1', 'p2', 'p3');
      if (i < 3) el.classList.add('p' + (i + 1));
      el.classList.toggle('sel', state.tab === 'home' && state.sel === i);
      const cells = (r.cells || []).map((v, d) => {
        const h = v ? Math.max(8, (v / max) * 100) : 0;
        return `<i class="${v ? 'f' : ''} ${d === r.today_cell ? 't' : ''}" style="height:${h}%"></i>`;
      }).join('');
      const html = `<div class="pl">${i + 1}</div><div>${arrowHtml(r.name)}</div>${avatar(r.avatar, r.name)}
        <div class="nm">${esc(r.name)}</div><div class="cells">${cells}</div>
        <div class="mins">${esc(r.minutes != null ? r.minutes : r.value)}<small>мин</small></div>
        <div class="sm">${esc(r.tasks != null ? r.tasks : '—')}<small>задач</small></div>
        <div class="sm streak">${r.streak ? '🔥' + esc(r.streak) : '—'}<small>дн.</small></div>`;
      if (el.dataset.sig !== html) { el.innerHTML = html; el.dataset.sig = html; }
    });
    for (const [name, el] of rowEls) {
      if (!seen.has(name)) {
        rowEls.delete(name);
        el.classList.add('gone');
        setTimeout(() => el.remove(), 700);
      }
    }
    layoutBoard();
    renderDetail();
  }

  function layoutBoard() {
    const list = $('ax-list');
    if (!list.clientHeight) return; // вкладка скрыта — разложим, когда покажется
    const n = Math.max(1, rowEls.size);
    const gap = parseFloat(getComputedStyle(document.documentElement).fontSize) * 1;
    const rowH = Math.min((list.clientHeight - gap * (n - 1)) / n, gap * 10);
    for (const el of rowEls.values()) {
      el.style.height = rowH + 'px';
      el.style.transform = `translateY(${(+el.dataset.i) * (rowH + gap)}px)`;
    }
  }

  function renderDetail() {
    const box = $('ax-detail');
    const rows = (state.props.board.top && state.props.board.top.rows) || [];
    const r = rows[state.sel];
    if (state.tab !== 'home' || !r) { box.classList.remove('on'); return; }
    const days = (r.cells || []).map((v, d) => `<div class="${d === r.today_cell ? 't' : ''}">${v}<small>${DAYS[d]}</small></div>`).join('');
    box.innerHTML = `${avatar(r.avatar, r.name)}<div><div class="nm">${state.sel + 1}. ${esc(r.name)}</div>
      <div class="meta"><span><b>${esc(r.minutes)}</b> мин</span><span><b>${esc(r.tasks)}</b> задач</span><span>серия <b>${esc(r.streak || 0)}</b> дн.</span></div></div>
      <div class="days">${days}</div>`;
    box.classList.add('on');
  }

  /* ---------- Рендер: QR ---------- */
  let qrSvgCache = '';
  function renderQr() {
    const qr = state.props.qr || {};
    const pct = Math.max(0, Math.min(100, (state.qrLeft / state.qrTotal) * 100));
    for (const id of ['ax-qr-home', 'ax-qr-tours']) {
      const box = $(id);
      if (!box.firstChild || qrSvgCache !== qr.svg) {
        box.innerHTML = `<div class="qr-img">${qr.svg || ''}</div><div><h3>Отметься</h3><p>Отсканируй QR телефоном, когда пришёл</p>
          <div class="bar"><i></i></div><div class="qr-n"></div></div>`;
      }
      box.querySelector('.bar i').style.width = pct + '%';
      box.querySelector('.qr-n').textContent = `новый код через ${Math.max(0, state.qrLeft)} с`;
    }
    qrSvgCache = qr.svg;
  }

  /* ---------- Рендер: пульс и отличившиеся ---------- */
  function renderPulse() {
    const p = state.props.board.pulse;
    const box = $('ax-pulse');
    if (!p) { box.style.display = 'none'; return; }
    const hours = p.hours || [];
    const hmax = Math.max(1, ...hours.map((h) => h.value));
    const peak = hours.reduce((a, h) => (h.value > (a ? a.value : -1) ? h : a), null);
    const colors = ['#5b7cff', '#2fd47a', '#ffc53d', '#ff6bb5', '#8f6bff'];
    const tr = p.trend && p.trend.known ? `<span class="chip ${p.trend.up ? 'up' : 'down'}">${p.trend.up ? '▲' : '▼'} ${esc(p.trend.percent)}% к прошлой неделе</span>` : '';
    box.innerHTML = `
      <div class="ttl" style="margin:0"><h2>Пульс</h2><span>сегодня</span></div>
      <div class="stats">
        <div class="stat"><b><span class="live"></span>${esc(p.online)}</b><span>онлайн</span></div>
        <div class="stat"><b>${esc(p.in_building)}</b><span>в здании</span></div>
        <div class="stat"><b>${esc(p.minutes)}</b><span>минут учёбы</span></div>
      </div>
      <div class="meta"><span>Учеников <b>${esc(p.students)}</b></span><span>Задач <b>${esc(p.tasks)}</b></span><span>Книг <b>${esc(p.books)}</b></span>${tr}</div>
      <div class="grow"><div class="lbl">Активность по часам</div><div class="hours">${hours.map((h) =>
        `<div><i class="${peak && h.hour === peak.hour ? 'pk' : ''}" style="height:${(h.value / hmax) * 100}%"></i><small>${h.hour}</small></div>`).join('')}</div></div>
      ${(p.topics || []).length ? `<div><div class="topics">${p.topics.map((t, i) => `<i style="flex:${t.share || 0};background:${colors[i % 5]}"></i>`).join('')}</div>
        <div class="tl">${p.topics.map((t, i) => `<span><i style="background:${colors[i % 5]}"></i>${esc(TOPICS[t.key] || t.key)} ${esc(t.share)}%</span>`).join('')}</div></div>` : ''}`;
  }

  function renderInsights() {
    const list = state.props.board.insights || [];
    const box = $('ax-ins');
    if (!list.length) { box.style.display = 'none'; return; }
    box.style.display = '';
    box.innerHTML = `<div class="ttl"><h2>Отличились</h2></div><div class="ins">${list.map((x) => `
      <div class="in">${avatar(x.avatar, x.name || '★')}<div><small>${esc(INSIGHTS[x.key] || x.key)}</small><b>${esc(x.name || 'Вся академия')}</b></div>
      <em>${esc(x.value)}<small>${esc(UNITS[x.unit] != null ? UNITS[x.unit] : x.unit)}</small></em></div>`).join('')}</div>`;
  }

  /* ---------- Рендер: турниры ---------- */
  function tourItems() {
    const b = state.props.board;
    const items = (b.boards || []).map((x) => ({ kind: 'board', data: x, label: x.title, sub: x.bracket_title ? `${x.bracket_title.title} · ${STATUS[x.bracket_title.status] || x.bracket_title.status}` : 'Таблица участников' }));
    if (b.showcase) items.push({ kind: 'show', data: b.showcase, label: b.showcase.title, sub: `${b.showcase.date || ''} · ${STATUS[b.showcase.status] || b.showcase.status || ''}` });
    return items;
  }

  function renderTours() {
    const items = tourItems();
    if (state.tsel >= items.length) state.tsel = Math.max(0, items.length - 1);
    $('ax-tlist').innerHTML = `<div class="ttl" style="margin-bottom:.6rem"><h2>Турниры</h2></div>` + (items.length
      ? items.map((it, i) => `<div class="ti ${i === state.tsel ? 'on' : ''}" data-ti="${i}"><b>${esc(it.label)}</b><small>${esc(it.sub)}</small></div>`).join('')
      : '<div class="empty">Турниров пока нет</div>');
    const it = items[state.tsel];
    const body = $('ax-tbody');
    if (!it) { body.innerHTML = ''; return; }
    if (it.kind === 'board') {
      const x = it.data;
      body.innerHTML = `<div class="thead"><h2>${esc(x.title)}</h2>${x.champion ? `<div class="champ">🏆<div><small>Чемпион</small><b>${esc(x.champion)}</b></div></div>` : ''}</div>
        ${x.bracket_title ? `<div class="soon">Следующий: <b>${esc(x.bracket_title.title)}</b> · ${esc(x.bracket_title.date || '')} · ${esc(STATUS[x.bracket_title.status] || x.bracket_title.status || '')}</div>` : ''}
        ${(x.rows || []).length ? `<table><tr><th>#</th><th>Участник</th><th>${x.rows[0].unit === 'record' ? 'Победы–поражения' : 'Счёт'}</th><th>Титулы</th></tr>
        ${x.rows.slice(0, 10).map((r, i) => `<tr class="${r.name === x.champion ? 'c' : ''}"><td>${i + 1}</td><td>${esc(r.name)}</td><td class="rec">${esc(r.value)}</td><td>${r.titles ? '🏆'.repeat(Math.min(r.titles, 5)) : '—'}</td></tr>`).join('')}</table>`
        : '<div class="empty">Пока никто не играл</div>'}`;
    } else {
      const s = it.data;
      const team = (t) => (t ? `${avatar(t.avatar, t.name)}<span>${esc(t.name)}</span>` : '<span>—</span>');
      const rounds = (s.rounds || []).map((r) => `<div class="rnd"><small>${ROUND(r.from_final)}</small>${(r.matches || []).map((m) => {
        const sc = String(m.score || '').split(/[–-]/);
        return `<div class="m"><div class="${m.winner === 'home' ? 'w' : ''}">${team(m.home)}<em>${esc(sc[0] || '')}</em></div>
          <div class="${m.winner === 'away' ? 'w' : ''}">${m.bye ? '<span>проход</span>' : team(m.away)}<em>${esc(sc[1] || '')}</em></div></div>`;
      }).join('')}</div>`).join('');
      body.innerHTML = `<div class="thead"><div><h2>${esc(s.title)}</h2><div class="meta" style="margin-top:.8rem"><span>${esc(s.date || '')}</span><span>${esc(s.location || '')}</span><span>участников <b>${esc(s.fighters || '')}</b></span></div></div>
        ${s.champion ? `<div class="champ">${avatar(s.champion.avatar, s.champion.name)}<div><small>Победитель</small><b>${esc(s.champion.name)}</b></div></div>` : ''}</div>
        <div class="bracket">${rounds}</div>`;
    }
  }

  /* ---------- Рендер: низ, часы, вкладки ---------- */
  function renderTicker() {
    const b = state.props.board;
    const parts = [];
    (b.events || []).forEach((e) => parts.push(`<b>${esc(e.title || e.name || '')}</b> ${esc(e.time || e.starts_at || e.date || '')}`));
    (b.sessions || []).forEach((e) => parts.push(`<b>${esc(e.title || e.name || '')}</b> ${esc(e.time || e.starts_at || '')}`));
    (b.birthdays || []).forEach((e) => parts.push(`🎂 <b>${esc(e.name || e)}</b>`));
    const q = state.props.quote;
    if (q && q.message) parts.push(`«${esc(q.message)}» — ${esc(q.author || '')}`);
    $('ax-tick').innerHTML = parts.join('&nbsp;&nbsp;·&nbsp;&nbsp;');
  }

  function renderClock() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    $('ax-time').innerHTML = `${pad(d.getHours())}:${pad(d.getMinutes())}<small>${pad(d.getSeconds())}</small>`;
    $('ax-date').textContent = d.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
  }

  function renderTabs() {
    root.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.dataset.tab === state.tab));
    root.querySelectorAll('.view').forEach((v) => v.classList.toggle('on', v.dataset.view === state.tab));
  }

  function renderAll() {
    renderTabs();
    renderQr();
    renderPulse();
    renderInsights();
    renderTours();
    renderTicker();
    renderBoard();
  }

  /* ---------- Данные ---------- */
  function apply(props) {
    if (!props || !props.board) return;
    state.props = props;
    if (props.qr && props.qr.seconds) { state.qrLeft = props.qr.seconds; state.qrTotal = Math.max(state.qrTotal, props.qr.seconds); }
    trackRanks(props.board);
    renderAll();
  }

  async function refresh() {
    if (state.busy) return;
    state.busy = true;
    try {
      const r = await fetch(state.url, {
        credentials: 'same-origin', cache: 'no-store',
        headers: { 'X-Inertia': 'true', 'X-Inertia-Version': state.version, 'X-Requested-With': 'XMLHttpRequest', Accept: 'text/html, application/xhtml+xml' },
      });
      if (r.status === 409) { location.reload(); return; } // портал обновился — перезагрузить страницу
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      if (j.version) state.version = j.version;
      apply(j.props);
      state.online = true;
    } catch (e) {
      state.online = false;
    } finally {
      state.busy = false;
      state.nextPoll = (state.props.board && state.props.board.poll) || 15;
      $('ax-net').classList.toggle('off', !state.online);
    }
  }

  /* ---------- Клавиатура и мышь ---------- */
  function setTab(t) {
    if (state.tab === t) return;
    state.tab = t;
    state.sel = -1;
    renderTabs();
    renderBoard();
    if (t === 'home') setTimeout(layoutBoard, 0);
  }
  function move(delta) {
    if (state.tab === 'home') {
      const n = ((state.props.board.top && state.props.board.top.rows) || []).length;
      if (!n) return;
      state.sel = state.sel < 0 ? (delta > 0 ? 0 : n - 1) : (state.sel + delta + n) % n;
      renderBoard();
    } else {
      const n = tourItems().length;
      if (!n) return;
      state.tsel = (state.tsel + delta + n) % n;
      renderTours();
    }
  }
  window.addEventListener('keydown', (e) => {
    const k = e.key;
    let handled = true;
    if (k === 'ArrowRight' || k === 'PageDown') setTab('tours');
    else if (k === 'ArrowLeft' || k === 'PageUp') setTab('home');
    else if (k === 'ArrowDown') move(1);
    else if (k === 'ArrowUp') move(-1);
    else if (k === '1') setTab('home');
    else if (k === '2') setTab('tours');
    else if (k === 'Escape' || k === 'Backspace') { state.sel = -1; setTab('home'); renderBoard(); }
    else if (k === 'f' || k === 'F' || k === 'а' || k === 'А') {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      else document.documentElement.requestFullscreen().catch(() => {});
    } else handled = false;
    if (handled) { e.preventDefault(); e.stopImmediatePropagation(); state.lastKey = Date.now(); }
  }, true);
  root.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tab]');
    if (t) { setTab(t.dataset.tab); state.lastKey = Date.now(); return; }
    const ti = e.target.closest('[data-ti]');
    if (ti) { state.tsel = +ti.dataset.ti; renderTours(); state.lastKey = Date.now(); }
  });
  window.addEventListener('resize', layoutBoard);
  if (window.ResizeObserver) new ResizeObserver(() => layoutBoard()).observe($('ax-list'));

  /* ---------- Таймеры ---------- */
  setInterval(() => {
    renderClock();
    state.qrLeft -= 1;
    state.nextPoll -= 1;
    if (state.qrLeft <= 0 || state.nextPoll <= 0) refresh();
    renderQr();
    if ((state.tab !== 'home' || state.sel >= 0) && Date.now() - state.lastKey > IDLE_SECONDS * 1000) {
      state.sel = -1; state.tab = 'tours'; setTab('home');
    }
  }, 1000);
  setInterval(() => {
    root.querySelectorAll('.arr').forEach((a) => { a.style.opacity = arrowOpacity(+a.dataset.t); });
    if (pruneMoves(null)) renderBoard();
  }, 5000);

  /* ---------- Отладка: window.__aqlx.simulate() перемешивает рейтинг, чтобы увидеть стрелки ---------- */
  window.__aqlx = {
    state,
    refresh,
    simulate() {
      const p = JSON.parse(JSON.stringify(state.props));
      const rows = p.board.top.rows;
      if (rows.length > 1) [rows[0], rows[1]] = [rows[1], rows[0]];
      if (rows.length > 5) rows.splice(2, 0, rows.splice(rows.length - 1, 1)[0]);
      apply(p);
    },
    resetArrows() { moves = {}; store.set('moves', moves); renderBoard(); },
  };

  trackRanks(state.props.board);
  renderClock();
  renderAll();
  setTimeout(layoutBoard, 0);
})();
