/* DEMORIX // GRIND — лента библиотек Steam + PlayStation.
   Никаких ключей: страница читает готовые data/steam.json и data/psn.json,
   которые собирает tools/fetch_data.py (ключ живёт в GitHub Secrets). */

(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const nf = new Intl.NumberFormat('ru-RU');
  const fmt = n => (n == null ? '—' : nf.format(Math.round(n)));
  const hoursTxt = h => (h == null ? '—' : h < 1 ? h.toFixed(1).replace('.', ',') + ' ч' : fmt(h) + ' ч');
  const pctTxt = p => (p == null ? 'нет ачивок' : Math.round(p) + '%');

  const state = { steam: null, psn: null, games: [], tab: 'all', q: '', sort: 'hours', egg: false };

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  const psPlat = g => {
    const p = (g.raw && g.raw.platforms) || [];
    return ['PS5', 'PS4', 'PS3', 'PSVITA'].find(x => p.includes(x)) || 'PSN';
  };

  const getJSON = async url => {
    const r = await fetch(url, { cache: 'no-cache' });
    if (!r.ok) throw new Error(url + ': HTTP ' + r.status);
    return r.json();
  };

  /* ─────────────── нормализация ─────────────── */

  function fromSteam(data) {
    return (data.games || []).map((g, i) => ({
      id: 'st' + g.appid,
      src: 'steam',
      name: g.name,
      img: g.img,
      img2: g.fallback_img || '',
      icon: g.icon,
      hero: g.hero || '',
      hours: g.hours,
      pct: g.pct,
      earned: g.ach ? g.ach.unlocked : null,
      total: g.ach ? g.ach.total : null,
      plat: !!g.platinum,
      recent: g.hours_2w > 0,
      last: g.last_played || 0,
      ord: i,
      url: g.store,
      raw: g
    }));
  }

  function fromPsn(data) {
    return (data.games || []).map((g, i) => ({
      id: 'ps' + g.id,
      src: 'psn',
      name: g.name,
      img: g.img,
      img2: g.fallback_img || '',
      icon: g.img,
      hours: null,
      pct: g.pct,
      earned: g.earned,
      total: g.total,
      plat: !!g.platinum,
      recent: false,
      last: 0,
      ord: i,
      url: g.url,
      raw: g
    }));
  }

  /* ─────────────── статистика ─────────────── */

  function countUp(node, value, suffix) {
    const dur = 950, t0 = performance.now();
    const step = t => {
      const k = Math.min(1, (t - t0) / dur);
      const eased = 1 - Math.pow(1 - k, 3);
      node.textContent = fmt(value * eased) + (k === 1 && suffix ? suffix : '');
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function renderStats() {
    const s = state.steam || { totals: {} };
    const p = state.psn || { totals: {} };
    const st = s.totals || {}, pt = p.totals || {};
    const hours = st.hours || 0;
    const games = (st.games || 0) + (pt.games || 0);
    const plat = (st.platinum || 0) + (pt.platinum || 0);
    const ach = (st.achievements_unlocked || 0) + (pt.trophies || 0);

    countUp($('#stHours'), hours);
    countUp($('#stGames'), games);
    countUp($('#stPlat'), plat);
    countUp($('#stAch'), ach);
    $('#platCount').textContent = plat;

    // профили
    if (s.profile) {
      $('#steamName').textContent = s.profile.name || 'Steam';
      $('#steamLink').href = s.profile.url || 'https://steamcommunity.com/id/Demorix777/';
      const live = $('#live');
      const online = s.profile.state > 0;
      live.classList.toggle('on', online);
      live.lastElementChild.textContent = online ? 'в сети' : 'Steam офлайн';
    }
    if (p.profile) {
      $('#psnName').textContent = p.profile.psn_id ? 'PSN ' + p.profile.psn_id : 'PSN';
      $('#psnLink').href = p.profile.url || 'https://psnprofiles.com/Demor13777';
    }

    const upd = [s.updated, p.updated].filter(Boolean).sort().pop();
    if (upd) {
      const d = new Date(upd);
      $('#updated').textContent = 'обновлено ' + d.toLocaleDateString('ru-RU', {
        day: '2-digit', month: 'long', hour: '2-digit', minute: '2-digit'
      });
    }
  }

  /* ─────────────── «сейчас играю» ─────────────── */

  function renderNow() {
    const row = $('#nowRow');
    row.textContent = '';
    const rec = (state.steam && state.steam.recent) || [];
    if (!rec.length) {
      $('#now').hidden = true;
      return;
    }
    rec.forEach(g => {
      const a = el('a', 'chip');
      a.href = g.store || '#';
      a.target = '_blank';
      a.rel = 'noopener';
      const img = el('img');
      img.src = g.icon || g.img;
      img.alt = '';
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
      const box = el('div');
      box.append(el('div', 't', g.name));
      box.append(el('div', 'h', hoursTxt(g.hours_2w) + ' за 2 недели'));
      a.append(el('span', 'pulse'), img, box);
      row.append(a);
    });
  }

  /* ─────────────── карточки ─────────────── */

  function card(g) {
    const b = el('button', 'card' + (g.plat ? ' is-plat' : '') + (g.dead ? ' is-dead' : ''));
    b.type = 'button';
    b.dataset.id = g.id;

    const cover = el('div', 'cover');
    cover.append(el('span', 'ph', (g.name || '?').trim().charAt(0).toUpperCase()));
    const srcs = [g.img, g.img2].filter(Boolean);
    if (srcs.length) {
      const img = el('img');
      let step = 0;
      img.src = srcs[step];
      img.alt = '';
      img.loading = 'lazy';
      img.decoding = 'async';
      img.referrerPolicy = 'no-referrer';
      img.addEventListener('load', () => img.classList.add('ok'), { once: true });
      img.addEventListener('error', () => {
        if (++step < srcs.length) { img.classList.remove('ok'); img.src = srcs[step]; }
        else img.remove();
      });
      cover.append(img);
    }
    cover.append(el('span', 'badge' + (g.src === 'psn' ? ' ps' : ''), g.src === 'steam' ? 'Steam' : psPlat(g)));
    if (g.dead) cover.append(el('span', 'badge dead', '100% недостижимо'));
    if (g.plat) {
      const t = el('img', 'trophy-mini');
      t.src = 'assets/platinum.png';
      t.alt = 'платина';
      t.loading = 'lazy';
      cover.append(t);
    }

    const body = el('div', 'body');
    body.append(el('div', 'name', g.name));

    if (!g.ghost) {
      const bar = el('div', 'bar' + (g.plat ? ' full' : ''));
      const fill = el('i');
      fill.style.width = Math.max(0, Math.min(100, g.pct || 0)) + '%';
      bar.append(fill);
      body.append(bar);
    }

    const meta = el('div', 'meta');
    const left = el('span');
    if (g.ghost) left.textContent = g.dead.hidden ? 'скрыта в PSN' : 'нет в профиле';
    else if (g.src === 'steam') left.textContent = hoursTxt(g.hours);
    else left.textContent = (g.raw.platforms || []).join(' · ') || 'PSN';
    const right = el('span', 'pc', g.pct == null ? '—' : Math.round(g.pct) + '%');
    meta.append(left, right);
    body.append(meta);

    b.append(cover, body);
    b.addEventListener('click', () => openModal(g));
    return b;
  }

  /* ─────────────── фильтры и рендер ─────────────── */

  function matches(g) {
    if (state.tab === 'grave') return !!g.dead;
    if (state.tab === 'steam' && g.src !== 'steam') return false;
    if (state.tab === 'psn' && g.src !== 'psn') return false;
    if (state.tab === 'platinum' && !g.plat) return false;
    if (state.q) {
      const hay = (g.name + ' ' + (g.src === 'psn' ? (g.raw.platforms || []).join(' ') : '')).toLowerCase();
      if (!hay.includes(state.q)) return false;
    }
    return true;
  }

  const sorters = {
    hours: (a, b) => (b.hours || 0) - (a.hours || 0) || a.ord - b.ord,
    pct: (a, b) => (b.pct == null ? -1 : b.pct) - (a.pct == null ? -1 : a.pct) || (b.hours || 0) - (a.hours || 0),
    name: (a, b) => a.name.localeCompare(b.name, 'ru'),
    recent: (a, b) => (b.last || 0) - (a.last || 0) || a.ord - b.ord
  };

  function renderGrid() {
    const grid = $('#grid');
    const frag = document.createDocumentFragment();
    let list = state.games.filter(matches).sort(sorters[state.sort] || sorters.hours);
    if (state.egg) {
      const i = list.findIndex(x => x.id === 'egg');
      if (i > 0) list.unshift(list.splice(i, 1)[0]);
    }
    list.forEach(g => frag.append(card(g)));
    if (state.tab === 'grave') {
      const ghosts = (state.ghosts || []).filter(g => !state.q || g.name.toLowerCase().includes(state.q));
      ghosts.forEach(g => frag.append(card(g)));
      $('#shown').textContent = fmt(list.length + ghosts.length);
    } else {
      $('#shown').textContent = fmt(list.length);
    }
    grid.textContent = '';
    grid.append(frag);
    $('#empty').hidden = (list.length + (state.tab === 'grave' ? (state.ghosts || []).length : 0)) > 0;
  }

  function honest() {
    let earned = 0, total = 0, dead = 0;
    state.games.forEach(g => {
      if (g.dead) { dead++; return; }
      if (g.pct == null || !g.total) return;
      earned += g.earned || 0;
      total += g.total || 0;
    });
    return { pct: total ? Math.round(earned * 1000 / total) / 10 : null, earned, total, dead };
  }

  const plural = (n, one, few) => {
    const m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return one;
    return few;
  };

  function renderNote() {
    const n = $('#libNote');
    const h = honest();
    const notes = {
      psn: 'PSN отдаёт только игры, у которых в аккаунте есть набор трофеев — то есть те, что хотя бы раз запускались. Игры из библиотеки, которые ни разу не открывались, и трофеи, не синхронизированные с консоли, сюда не попадут: запусти игру на PS5 и синхронизируй трофеи.',
      platinum: 'Платина = все ачивки в Steam или платиновый трофей в PSN. '
        + (h.dead ? `Без ${h.dead} ${plural(h.dead, 'игры', 'игр')} с мёртвыми серверами честный прогресс: ${h.pct}% (${fmt(h.earned)} / ${fmt(h.total)}).` : ''),
      steam: 'Данные из Steam Web API: часы, ачивки, последние две недели. Обновляются раз в сутки.',
      grave: 'Игры, где 100% уже не выбить: сервера отключили или онлайн-ачивки стали недоступны. Они помечены и не портят честный процент прогресса.'
    };
    const t = notes[state.tab];
    n.hidden = !t;
    n.textContent = t || '';
  }

  function renderTabs() {
    const g = state.games;
    const counts = {
      all: g.length,
      platinum: g.filter(x => x.plat).length,
      steam: g.filter(x => x.src === 'steam').length,
      psn: g.filter(x => x.src === 'psn').length,
      grave: g.filter(x => x.dead).length + ((state.ghosts || []).length)
    };
    document.querySelectorAll('.tab').forEach(t => {
      t.classList.toggle('is-on', t.dataset.tab === state.tab);
      const i = t.querySelector('i');
      if (i) i.textContent = fmt(counts[t.dataset.tab] ?? 0);
    });
    document.querySelectorAll('.nav a').forEach(a => a.classList.toggle('is-on', a.dataset.tab === state.tab));
    renderNote();
  }

  /* ─────────────── модалка ─────────────── */

  function row(label, value) {
    const d = el('div');
    d.append(el('b', null, value), el('span', null, label));
    return d;
  }

  function openModal(g) {
    const m = $('#modal'), c = $('#modalCard');
    c.textContent = '';
    c.classList.toggle('ghost', !!g.ghost);

    const cover = el('div', 'modal-cover');
    if (!g.ghost && g.img) {
      const img = el('img');
      img.src = (g.src === 'steam' && g.hero) ? g.hero : g.img;
      img.alt = '';
      img.referrerPolicy = 'no-referrer';
      img.addEventListener('error', () => {
        if (img.src !== g.img) { img.src = g.img; return; }
        if (g.img2) img.src = g.img2;
      });
      cover.append(img);
    }
    if (g.plat && !g.ghost) {
      const t = el('img', 'trophy-mini');
      t.src = 'assets/platinum.png';
      t.alt = 'платина';
      cover.append(t);
    }
    const close = el('button', 'close', '✕');
    close.type = 'button';
    close.setAttribute('aria-label', 'закрыть');
    if (g.ghost) {
      c.append(close);
    } else {
      cover.append(close);
    }
    close.addEventListener('click', closeModal);

    const body = el('div', 'modal-body');
    body.append(el('h3', null, g.name));
    body.append(el('p', 'modal-src', g.src === 'steam' ? 'Steam · PC' : 'PlayStation · ' + ((g.raw.platforms || []).join(' / ') || 'PSN')));

    if (g.dead) {
      const box = el('p', 'dead-note');
      box.append(el('b', null, '100% недостижимо'));
      const when = g.dead.date ? ' (' + g.dead.date.split('-').reverse().join('.') + ')' : '';
      box.append(document.createTextNode(' — ' + (g.dead.reason || 'сервера отключены') + when));
      if (g.dead.hidden) {
        box.append(el('br'));
        box.append(document.createTextNode('Игра скрыта в настройках приватности PSN («Скрыть игры от других игроков»), поэтому её нет в списках psnprofiles. Снимешь галку — вернётся вместе с трофеями.'));
      }
      if (g.dead.proof) {
        const a = el('a', null, ' источник');
        a.href = g.dead.proof;
        a.target = '_blank';
        a.rel = 'noopener';
        box.append(a);
      }
      body.append(box);
    }

    const rows = el('div', 'modal-rows');
    if (g.ghost) {
      /* статистики нет: карточка призрака живёт только на причине */
    } else if (g.src === 'steam') {
      rows.append(row('время в игре', hoursTxt(g.hours)));
      rows.append(row('ачивки', g.total ? g.earned + ' / ' + g.total : 'нет'));
      rows.append(row('прогресс', pctTxt(g.pct)));
      rows.append(row('статус', g.plat ? 'платина' : g.pct ? 'в процессе' : 'не начата'));
    } else {
      rows.append(row('трофеи', g.earned + ' / ' + g.total));
      rows.append(row('прогресс', pctTxt(g.pct)));
      rows.append(row('ранг', g.raw.rank || '—'));
      rows.append(row('редкость платины', g.raw.platinum_rarity != null ? g.raw.platinum_rarity + '%' : '—'));
      const t = g.raw.trophies || {};
      rows.append(row('золото / серебро / бронза', t.gold + ' / ' + t.silver + ' / ' + t.bronze));
    }
    body.append(rows);

    const acts = el('div', 'modal-actions');
    if (g.url) {
      const a = el('a', 'btn', g.src === 'steam' ? 'Открыть в Steam' : 'Профиль на PSNProfiles');
      a.href = g.url;
      a.target = '_blank';
      a.rel = 'noopener';
      acts.append(a);
    }
    body.append(acts);

    if (g.ghost) c.append(body);
    else c.append(cover, body);
    m.hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function closeModal() {
    $('#modal').hidden = true;
    document.body.style.overflow = '';
  }

  /* ─────────────── пасхалка ─────────────── */

  let taps = 0;
  function eggTap() {
    if (++taps < 7) return;
    taps = 0;
    const w = $('#whisper');
    w.hidden = false;
    setTimeout(() => { w.hidden = true; }, 4200);
    setTimeout(() => {
      if (state.egg) return;
      state.egg = true;
      state.games.unshift({
        id: 'egg', src: 'steam', name: 'СИНДРОМ 100%', img: '', img2: '', icon: '',
        hours: 0, pct: 100, earned: 1, total: 1, plat: true, recent: false, last: 0,
        ord: -1, url: '', raw: { egg: true }
      });
      renderGrid();
      renderTabs();
    }, 4400);
  }

  /* ─────────────── старт ─────────────── */

  async function boot() {
    const results = await Promise.allSettled([
      getJSON('data/steam.json'),
      getJSON('data/psn.json'),
      getJSON('data/dead.json')
    ]);
    if (results[0].status === 'fulfilled') state.steam = results[0].value;
    if (results[1].status === 'fulfilled') state.psn = results[1].value;
    if (results[2].status === 'fulfilled') state.dead = results[2].value;

    if (!state.steam && !state.psn) {
      $('#grid').append(el('p', 'empty', 'данные не загрузились — открой сайт по http, а не двойным кликом по файлу'));
      return;
    }

    state.games = [
      ...(state.steam ? fromSteam(state.steam) : []),
      ...(state.psn ? fromPsn(state.psn) : [])
    ];

    // отмечаем игры с отключёнными серверами (data/dead.json)
    const deadMap = new Map(
      ((state.dead && state.dead.items) || []).map(d => [d.src + ':' + String(d.id), d])
    );
    state.games.forEach(g => {
      const key = g.src + ':' + String(g.src === 'steam' ? g.raw.appid : g.raw.id);
      g.dead = deadMap.get(key) || null;
    });
    state.games.sort(sorters.hours);

    // помеченные мёртвыми, но отсутствующие в текущих списках (игру убрали из
    // профиля / она не синкается) — показываем их карточками без статистики
    state.ghosts = ((state.dead && state.dead.items) || [])
      .filter(d => !state.games.some(g =>
        g.src === d.src && String(g.src === 'steam' ? g.raw.appid : g.raw.id) === String(d.id)))
      .map(d => ({
        id: 'ghost-' + d.src + '-' + d.id, src: d.src, name: d.name,
        img: '', img2: '', hero: '', icon: '', hours: null, pct: null,
        earned: 0, total: 0, plat: false, recent: false, last: 0, ord: -1,
        url: '', dead: d, ghost: true, raw: { platforms: [] }
      }));

    renderStats();
    renderNow();
    renderTabs();
    renderGrid();
  }

  // события
  document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => {
    state.tab = t.dataset.tab;
    renderTabs();
    renderGrid();
  }));
  document.querySelectorAll('.nav a').forEach(a => a.addEventListener('click', e => {
    state.tab = a.dataset.tab;
    renderTabs();
    renderGrid();
  }));

  let qt = null;
  $('#q').addEventListener('input', e => {
    clearTimeout(qt);
    qt = setTimeout(() => {
      state.q = e.target.value.trim().toLowerCase();
      renderGrid();
    }, 120);
  });
  $('#sort').addEventListener('change', e => {
    state.sort = e.target.value;
    renderGrid();
  });
  $('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
  $('#heroTrophy').addEventListener('click', eggTap);
  $('#eggMark').addEventListener('click', eggTap);

  boot();
})();
