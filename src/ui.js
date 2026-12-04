import { COLORS, CLASSIC_COLORS, partNumber, elementId, readBrickList } from './constants.js';
import { PARTS, CATEGORIES } from './parts.js';
import { partThumb } from './thumbs.js';
import * as store from './storage.js';

const $ = (id) => document.getElementById(id);

export function initUI({ game, sfx, themes, mat, view }) {
  let color = 'red';
  let currentName = '';
  let toastTimer = 0;

  const toast = (msg) => {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
  };

  const confirmDlg = (title, body, yes) => new Promise((resolve) => {
    const dlg = $('dlg-confirm');
    $('confirm-title').textContent = title;
    $('confirm-body').textContent = body;
    $('confirm-yes').textContent = yes;
    const done = (v) => { dlg.close(); resolve(v); };
    $('confirm-yes').onclick = () => done(true);
    $('confirm-no').onclick = () => done(false);
    dlg.oncancel = () => resolve(false);
    dlg.showModal();
  });

  // ---------- palette ----------
  // Families along the top, that family's categories down the side, and every
  // part of the family in one scrolling grid. Search looks across all of them.
  const GROUPS = [
    ['basic', 'Basic', ['bricks', 'plates', 'tiles', 'baseplates']],
    ['slopes', 'Slopes & curves', ['sloped', 'curved', 'round', 'wedged']],
    ['detail', 'Detail', ['special', 'tilesRound', 'tilesSpecial', 'hinges']],
    ['build', 'Buildings', ['panels', 'windows', 'windscreens', 'fences', 'containers']],
    ['technic', 'Technic', ['tBricks', 'tBeams', 'tPins', 'tAxles', 'tBushes']],
    ['recent', '★ Recent', []],
  ];
  const parts = $('parts');
  const cats = $('cats');
  const groupsEl = $('groups');
  const search = $('part-search');
  const catOf = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));
  let group = GROUPS.some((g) => g[0] === store.getPref('group')) ? store.getPref('group') : 'basic';
  let recent = (store.getPref('recent') || []).filter((id) => PARTS[id]);
  let lastPart = recent[0] || 'b2x4';
  if (COLORS[store.getPref('color')]) color = store.getPref('color');

  const norm = (s) => String(s).toLowerCase().replace(/×/g, 'x').replace(/[^a-z0-9½⅓⅔°]+/g, '');
  const hay = {};
  for (const def of Object.values(PARTS)) {
    hay[def.id] = norm(`${def.label} ${def.short} ${catOf[def.cat].label} ${partNumber(def.id) || ''}`);
  }

  const used = (type) => {
    lastPart = type;
    recent = [type, ...recent.filter((id) => id !== type)].slice(0, 30);
    store.setPref('recent', recent);
  };
  // A loose brick picked up off the bench counts as used too.
  game.onPick = (type) => {
    if (type === recent[0]) return;
    used(type);
    if (group === 'recent' && !search.value) render();
  };

  // Click a part to tip one into the tray; drag it out to carry it straight
  // to the build. Letting go back over the palette puts it in the tray instead.
  let drag = null;
  let skipClick = false;
  window.addEventListener('pointermove', (e) => {
    if (!drag || drag.on || Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
    drag.on = true;
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    if (game.grab(drag.type, color, e)) used(drag.type);
    else drag = null;
  });
  const endDrag = (e) => {
    if (drag && drag.on) {
      skipClick = true;
      setTimeout(() => { skipClick = false; }, 0);
      const over = e.target instanceof Element && e.target.closest('.palette');
      if (over || e.type === 'pointercancel') {
        game.deleteHeld();
        if (over) game.spawn(drag.type, color);
      }
    }
    drag = null;
  };
  window.addEventListener('pointerup', endDrag, { capture: true });
  window.addEventListener('pointercancel', endDrag, { capture: true });

  // Thumbnails are only drawn for parts that scroll into view.
  const lazy = new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      en.target.src = partThumb(PARTS[en.target.dataset.type], color);
      lazy.unobserve(en.target);
    }
  }, { root: parts, rootMargin: '120px' });

  const partButton = (type) => {
    const def = PARTS[type];
    const num = partNumber(type);
    const el = elementId(type, color);
    const b = document.createElement('button');
    b.className = 'part';
    b.title = `${def.label} in ${COLORS[color].label}`
      + (num ? ` · part ${num}` : '')
      + (el ? ` · element ${el}` : num ? ' · never made in this colour' : '')
      + '\nClick to add one to the tray, or drag it onto the build';
    const img = document.createElement('img');
    img.alt = '';
    img.draggable = false;
    img.dataset.type = type;
    lazy.observe(img);
    const name = document.createElement('span');
    name.textContent = def.short;
    b.append(img, name);
    b.onpointerdown = (e) => {
      if (e.button === 0) drag = { type, x: e.clientX, y: e.clientY, on: false };
    };
    b.onclick = () => { if (!skipClick && game.spawn(type, color)) used(type); };
    return b;
  };

  let sections = []; // { id, head, first, tab }
  const spy = () => {
    let cur = sections[0];
    for (const s of sections) if (s.first.offsetTop - s.head.offsetHeight <= parts.scrollTop + 6) cur = s;
    for (const s of sections) if (s.tab) s.tab.setAttribute('aria-current', String(s === cur));
  };
  parts.addEventListener('scroll', spy, { passive: true });

  const render = () => {
    lazy.disconnect();
    parts.innerHTML = '';
    cats.innerHTML = '';
    sections = [];
    const words = search.value.trim().split(/\s+/).map(norm).filter(Boolean);
    const searching = words.length > 0;
    for (const el of groupsEl.children) el.setAttribute('aria-selected', String(!searching && el.dataset.id === group));

    let lists; // [category, part ids]
    if (searching) {
      lists = CATEGORIES.map((c) => [c, c.parts.filter((id) => words.every((w) => hay[id].includes(w)))]);
    } else if (group === 'recent') {
      lists = [[{ id: 'recent', label: 'Recently used' }, recent]];
    } else {
      lists = GROUPS.find((g) => g[0] === group)[2].map((id) => [catOf[id], catOf[id].parts]);
    }
    lists = lists.filter(([, ids]) => ids.length);

    if (!lists.length) {
      const p = document.createElement('p');
      p.className = 'empty';
      p.textContent = searching ? `Nothing matches “${search.value.trim()}”.` : 'Parts you use will collect here.';
      parts.appendChild(p);
    }
    if (searching || group === 'recent') {
      const note = document.createElement('p');
      note.className = 'note';
      const n = lists.reduce((t, [, ids]) => t + ids.length, 0);
      note.textContent = searching ? `${n} part${n === 1 ? '' : 's'} found across every family.` : 'The parts you used most recently, newest first.';
      cats.appendChild(note);
    }
    for (const [cat, ids] of lists) {
      const head = document.createElement('h3');
      head.textContent = cat.label;
      parts.appendChild(head);
      const buttons = ids.map(partButton);
      parts.append(...buttons);
      const s = { id: cat.id, head, first: buttons[0], tab: null };
      sections.push(s);
      if (cat.id === 'recent') continue;
      const tab = document.createElement('button');
      tab.className = 'cat';
      const icon = document.createElement('img');
      icon.alt = '';
      icon.src = partThumb(PARTS[catOf[cat.id].parts[0]], 'grey');
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = cat.label;
      const count = document.createElement('span');
      count.className = 'n';
      count.textContent = ids.length;
      tab.append(icon, name, count);
      tab.title = `${cat.label} — ${ids.length} part${ids.length === 1 ? '' : 's'}`;
      tab.onclick = () => {
        parts.scrollTop = s.first.offsetTop - head.offsetHeight;
        spy();
      };
      s.tab = tab;
      cats.appendChild(tab);
    }
    parts.scrollTop = 0;
    spy();
  };

  for (const [id, label] of GROUPS) {
    const b = document.createElement('button');
    b.className = 'group';
    b.dataset.id = id;
    b.textContent = label;
    b.setAttribute('role', 'tab');
    b.onclick = () => {
      group = id;
      store.setPref('group', id);
      search.value = '';
      render();
    };
    groupsEl.appendChild(b);
  }
  search.addEventListener('input', render);
  search.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { search.value = ''; render(); search.blur(); }
  });

  // ---------- colours ----------
  const pop = $('color-pop');
  const colorBtn = $('color-btn');
  const colorList = $('color-list');
  const colorSearch = $('color-search');
  const made = $('color-made');
  const info = $('color-info');
  let recentColors = (store.getPref('colors') || []).filter((id) => COLORS[id]);
  if (!recentColors.length) recentColors = CLASSIC_COLORS.slice(0, 15);

  // Greys first, light to dark, then round the colour wheel.
  const hueKey = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
    if (d < 0.09) return -1 - l;
    const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return Math.round(h * 4) * 10 - l;
  };
  const ordered = Object.keys(COLORS).sort((x, y) => hueKey(COLORS[x].hex) - hueKey(COLORS[y].hex));
  const COLOR_GROUPS = [['solid', 'Solid'], ['trans', 'Transparent'], ['special', 'Pearl, metallic & special'], ['other', 'Other systems (Duplo, Modulex, vintage…)']];

  const describe = (id) => {
    const c = COLORS[id];
    const el = elementId(lastPart, id);
    return `${c.label} · colour ${c.rb}` + (partNumber(lastPart)
      ? (el ? ` · ${PARTS[lastPart].label} is element ${el}` : ` · ${PARTS[lastPart].label} was never made in it`) : '');
  };
  const swatch = (id) => {
    const c = COLORS[id];
    const b = document.createElement('button');
    b.className = 'swatch';
    b.style.background = c.hex;
    if (c.trans) b.classList.add('trans');
    b.title = c.label;
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-label', c.label);
    b.setAttribute('aria-checked', String(id === color));
    b.onpointerenter = b.onfocus = () => { info.textContent = describe(id); };
    b.onclick = () => { setColor(id); openColors(false); };
    return b;
  };
  const renderColors = () => {
    colorList.innerHTML = '';
    const q = colorSearch.value.trim().toLowerCase();
    $('color-made-part').textContent = `Made as ${PARTS[lastPart].short}`;
    made.disabled = !partNumber(lastPart);
    const ok = (id) => (!q || COLORS[id].label.toLowerCase().includes(q) || String(COLORS[id].rb) === q)
      && (!made.checked || made.disabled || elementId(lastPart, id));
    const section = (label, ids) => {
      if (!ids.length) return;
      const h = document.createElement('h3');
      h.textContent = `${label} · ${ids.length}`;
      const row = document.createElement('div');
      row.className = 'swatches';
      row.setAttribute('role', 'radiogroup');
      row.setAttribute('aria-label', label);
      row.append(...ids.map(swatch));
      colorList.append(h, row);
    };
    if (!q) section('Recent', recentColors.filter(ok));
    for (const [id, label] of COLOR_GROUPS) section(label, ordered.filter((c) => COLORS[c].group === id && ok(c)));
    if (!colorList.children.length) {
      const p = document.createElement('p');
      p.className = 'empty';
      p.textContent = 'No colours match.';
      colorList.appendChild(p);
    }
    info.textContent = describe(color);
  };
  const openColors = (show) => {
    pop.hidden = !show;
    colorBtn.setAttribute('aria-expanded', String(show));
    if (show) { colorSearch.value = ''; renderColors(); colorSearch.focus(); }
  };
  function setColor(id) {
    color = id;
    store.setPref('color', id);
    recentColors = [id, ...recentColors.filter((c) => c !== id)].slice(0, 17);
    store.setPref('colors', recentColors);
    const c = COLORS[id];
    $('color-dot').style.background = c.hex;
    $('color-dot').classList.toggle('trans', !!c.trans);
    $('color-name').textContent = c.label;
    render();
  }
  colorBtn.onclick = () => openColors(pop.hidden);
  // Eyedropper: the next click on a brick takes its colour.
  $('color-drop').onclick = () => {
    openColors(false);
    toast('Click a brick to take its colour · Esc to cancel');
    game.pickColor((id) => {
      if (!id) { toast('No brick there'); return; }
      setColor(id);
      toast(COLORS[id].label);
    });
  };
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && game.dropper) { game.pickColor(null); toast('Colour pick cancelled'); }
  });
  colorSearch.addEventListener('input', renderColors);
  made.onchange = renderColors;
  pop.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); openColors(false); colorBtn.focus(); }
  });
  window.addEventListener('pointerdown', (e) => {
    if (!pop.hidden && e.target instanceof Element && !e.target.closest('#color-pop, #color-btn')) openColors(false);
  }, { capture: true });
  {
    const c = COLORS[color];
    $('color-dot').style.background = c.hex;
    $('color-dot').classList.toggle('trans', !!c.trans);
    $('color-name').textContent = c.label;
  }
  render();

  // ---------- saves ----------
  const renderSaves = () => {
    const list = $('save-list');
    list.innerHTML = '';
    const saves = store.listSaves();
    if (!saves.length) {
      list.innerHTML = '<li class="empty">Nothing saved yet.</li>';
      return;
    }
    for (const s of saves) {
      const li = document.createElement('li');
      const meta = document.createElement('div');
      meta.className = 'meta';
      const name = document.createElement('div');
      name.className = 'name';
      name.textContent = s.name;
      const when = document.createElement('div');
      when.className = 'when';
      const d = new Date(s.savedAt);
      when.textContent = `${s.count} bricks · ${isNaN(d) ? 'unknown date' : d.toLocaleString()}`;
      meta.append(name, when);
      const load = document.createElement('button');
      load.textContent = 'Load';
      load.onclick = () => {
        try {
          game.mark();
          game.loadState(store.loadNamed(s.name));
          currentName = s.name;
          $('dlg-saves').close();
          toast(`Loaded “${s.name}”`);
        } catch (err) {
          toast(err.message);
        }
      };
      const del = document.createElement('button');
      del.textContent = 'Delete';
      del.onclick = () => { store.deleteNamed(s.name); renderSaves(); };
      li.append(meta, load, del);
      list.appendChild(li);
    }
  };

  const doSave = () => {
    const name = $('save-name').value.trim();
    if (!name) { $('save-name').focus(); return; }
    if (store.saveNamed(name, game.getState())) {
      currentName = name;
      renderSaves();
      toast(`Saved “${name}”`);
    } else {
      toast('Could not save — browser storage is full or blocked');
    }
  };

  $('btn-saves').onclick = () => {
    $('save-name').value = currentName;
    renderSaves();
    $('dlg-saves').showModal();
  };
  $('save-go').onclick = doSave;
  $('save-name').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); doSave(); }
  });

  // ---------- export / import ----------
  $('btn-export').onclick = () => {
    store.exportFile(game.getState(), currentName || 'creation');
    toast('Exported creation file');
  };
  $('btn-import').onclick = () => $('file-input').click();
  $('file-input').onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const state = JSON.parse(await file.text());
      game.mark();
      game.loadState(state);
      currentName = file.name.replace(/\.brickbench\.json$|\.json$/i, '');
      toast(`Imported “${currentName}”`);
    } catch (err) {
      toast(err instanceof SyntaxError ? 'That file is not valid JSON' : err.message);
    }
  };

  // ---------- bench actions ----------
  $('btn-sort').onclick = () => {
    const n = game.sortTray();
    toast(n > 0 ? `Sorted ${n} brick${n === 1 ? '' : 's'}` : n ? 'Too many different parts to lay out in the tray' : 'No loose bricks in the tray');
  };
  const undo = () => { if (!game.undo()) toast('Nothing to undo'); };
  const redo = () => { if (!game.redo()) toast('Nothing to redo'); };
  $('btn-undo').onclick = undo;
  $('btn-redo').onclick = redo;
  window.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.key.toLowerCase() !== 'z' && e.key.toLowerCase() !== 'y') return;
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || document.querySelector('dialog[open]')) return;
    e.preventDefault();
    if (e.key.toLowerCase() === 'y' || e.shiftKey) redo(); else undo();
  });
  $('btn-mat').onclick = () => {
    const n = game.clearMat();
    toast(n ? `Moved ${n} stray brick${n === 1 ? '' : 's'} back to the tray` : 'No stray bricks to move');
  };
  $('btn-clear').onclick = async () => {
    if (await confirmDlg('Break down the build?', 'Every brick built on the mat goes back in the tray.', 'Break down')) {
      game.clearBuild();
    }
  };
  $('btn-reset').onclick = async () => {
    if (await confirmDlg('Start a new bench?', 'This clears everything on the bench. Save or export first if you want to keep it.', 'New bench')) {
      $('dlg-new').showModal(); // nothing is cleared until one of its options is chosen
    }
  };
  const fresh = (start, msg) => {
    $('dlg-new').close();
    const said = start();
    currentName = '';
    toast(said || msg);
  };
  $('new-empty').onclick = () => fresh(() => { game.mark(); game.empty(); }, 'Empty bench');
  $('new-random').onclick = () => fresh(() => { game.mark(); game.reset(); }, 'New bench');
  $('new-list').onclick = () => $('list-input').click();
  $('list-input').onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const { list, total, missing } = readBrickList(await file.text());
      if (!list.length) throw new Error(total ? 'None of the parts in that list are in the parts menu' : 'That list has no parts in it');
      fresh(() => {
        game.mark();
        const n = game.fromList(list);
        const left = total - n;
        return `Added ${n} brick${n === 1 ? '' : 's'}` + (left ? `; ${left} not available here` : '');
      });
    } catch (err) {
      toast(err.message);
    }
  };

  // ---------- working mat ----------
  const matInput = $('mat-color'), matAuto = $('mat-auto');
  const syncMat = () => { matInput.value = mat.color(); matAuto.hidden = !mat.custom(); };
  let matTimer = 0;
  matInput.oninput = () => {
    clearTimeout(matTimer);
    const hex = matInput.value;
    matTimer = setTimeout(() => { mat.set(hex); matAuto.hidden = false; }, 60);
  };
  matAuto.onclick = () => { mat.set(null); syncMat(); };
  syncMat();

  // ---------- workshop theme ----------
  const themeSel = $('theme');
  for (const t of themes.list) themeSel.add(new Option(t.label, t.id));
  themeSel.value = themes.current();
  themeSel.onchange = async () => {
    themeSel.disabled = true;
    try {
      await themes.pick(themeSel.value);
    } catch (err) {
      console.error(err);
      toast('That workshop could not be loaded');
    } finally {
      themeSel.disabled = false;
      themeSel.value = themes.current() || '';
      syncMat();
      themeSel.blur();
    }
  };

  $('btn-sound').onclick = (e) => {
    sfx.enabled = !sfx.enabled;
    e.currentTarget.setAttribute('aria-pressed', String(sfx.enabled));
  };
  // ---------- show / hide the parts palette and the controls card ----------
  const panelToggle = (panel, button, storeKey) => {
    const set = (show) => {
      panel.hidden = !show;
      button.setAttribute('aria-pressed', String(show));
      store.setPanel(storeKey, show);
    };
    set(store.getPanel(storeKey) !== false);
    button.onclick = () => set(panel.hidden);
    return set;
  };
  const showHelp = panelToggle($('help'), $('btn-help'), 'help');
  const showPalette = panelToggle($('palette'), $('btn-palette'), 'palette');
  $('help-hide').onclick = () => showHelp(false);
  $('palette-hide').onclick = () => showPalette(false);
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
    if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
    const k = e.key.toLowerCase();
    if (k === 'b') showPalette($('palette').hidden);
    else if (k === '/') { e.preventDefault(); showPalette(true); search.focus(); search.select(); }
    else if (k === 'c') { showPalette(true); openColors(pop.hidden); e.preventDefault(); }
    else if (k === 'h') showHelp($('help').hidden);
    else if (k === 'f') view.flip();
    else if (k === '0') view.reset();
  });
  $('btn-flip').onclick = () => view.flip();
  $('btn-home').onclick = () => view.reset();

  // The turning guide: on screen only while something is in hand. Its keys
  // can be clicked as well as pressed.
  const gimbal = $('gimbal');
  setInterval(() => { if (gimbal.hidden === !!game.held) gimbal.hidden = !game.held; }, 120);
  gimbal.querySelector('[data-turn="r"]').onclick = () => game.rotateHeld(1);
  gimbal.querySelector('[data-turn="q"]').onclick = () => game.rotateHeld(-1);
  gimbal.querySelector('[data-turn="t"]').onclick = () => game.tiltHeld(false);
  gimbal.querySelector('[data-turn="g"]').onclick = () => game.tiltHeld(true);

  return {
    toast,
    setStats: ({ total, built }) => {
      $('stats').textContent = `${built} built · ${total - built} loose`;
    },
  };
}
