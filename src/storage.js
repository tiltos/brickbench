const AUTO = 'brickbench.autosave';
const SAVES = 'brickbench.saves';

function read(k) {
  try {
    return JSON.parse(localStorage.getItem(k));
  } catch {
    return null;
  }
}

function write(k, v) {
  try {
    localStorage.setItem(k, JSON.stringify(v));
    return true;
  } catch {
    return false; // storage full or blocked
  }
}

export const getAutosave = () => read(AUTO);
export const setAutosave = (state) => write(AUTO, state);

export function listSaves() {
  const saves = read(SAVES) || {};
  return Object.entries(saves)
    .map(([name, s]) => ({ name, savedAt: s.savedAt, count: (s.bricks ? s.bricks.length : 0) + (s.clumps || []).reduce((n, c) => n + (c && c.b ? c.b.length : 0), 0) }))
    .sort((a, b) => (a.savedAt < b.savedAt ? 1 : -1));
}

export function saveNamed(name, state) {
  const saves = read(SAVES) || {};
  saves[name] = state;
  return write(SAVES, saves);
}

export function loadNamed(name) {
  return (read(SAVES) || {})[name] || null;
}

export function deleteNamed(name) {
  const saves = read(SAVES) || {};
  delete saves[name];
  write(SAVES, saves);
}

export function exportFile(state, name = 'creation') {
  const safe = name.replace(/[^a-z0-9-_ ]/gi, '').trim().replace(/\s+/g, '-') || 'creation';
  const blob = new Blob([JSON.stringify(state)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${safe}.brickbench.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const THEME = 'brickbench.theme';
export const getThemeId = () => read(THEME);
export const setThemeId = (id) => write(THEME, id);


const PANELS = 'brickbench.panels';
export const getPanel = (id) => (read(PANELS) || {})[id];
export const setPanel = (id, show) => write(PANELS, { ...(read(PANELS) || {}), [id]: show });

const PREFS = 'brickbench.palette';
export const getPref = (id) => (read(PREFS) || {})[id];
export const setPref = (id, value) => write(PREFS, { ...(read(PREFS) || {}), [id]: value });
