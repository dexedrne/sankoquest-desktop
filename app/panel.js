'use strict';

const { LIMIT, presets, duration, switchTimer, timerStatus, compareEquipment, shortage } = globalThis.sankoModel;
const $ = id => document.getElementById(id);
const storageKey = 'sankoquest-desktop-v1';

function initialState() {
  return {
    timers: presets.map(name => ({ id: crypto.randomUUID(), name, samples: [], estimate: null, startedAt: null })),
    baselines: [], targets: [], selected: '',
  };
}
let state;
try { state = JSON.parse(localStorage.getItem(storageKey)) ?? initialState(); } catch { state = initialState(); }
let latest = null, counts = null;

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
    $('app-status').textContent = '';
  } catch {
    $('app-status').textContent = 'Local storage is unavailable. Changes will last until this window closes.';
  }
}

function node(type, text) {
  const element = document.createElement(type);
  if (text != null) element.textContent = text;
  return element;
}
function button(label, onClick, description = label) {
  const element = node('button', label);
  element.type = 'button';
  element.setAttribute('aria-label', description);
  element.addEventListener('click', onClick);
  return element;
}
function drawRows(id, rows) {
  $(id).replaceChildren(...rows.map(([label, ...values]) => {
    const row = node('tr'), heading = node('th', label);
    heading.scope = 'row';
    row.append(heading);
    for (const value of values) {
      const cell = node('td');
      cell.append(value);
      row.append(cell);
    }
    return row;
  }));
}

function renderTimers() {
  $('timers').replaceChildren(...state.timers.map(timer => {
    const card = node('article');
    card.className = 'timer';
    const output = node('output');
    output.dataset.timer = timer.id;
    const active = timer.startedAt != null;
    const actions = node('div');
    actions.className = 'timer-actions';
    const mark = active ? 'Mark back' : 'Mark down';
    actions.append(button(mark, () => {
      Object.assign(timer, switchTimer(timer, Date.now()));
      save();
      renderTimers();
    }, mark + ' · ' + timer.name));
    if (active) actions.append(button('Cancel', () => {
      timer.startedAt = null;
      save();
      renderTimers();
    }, 'Cancel · ' + timer.name));
    else actions.append(button('Remove', () => {
      state.timers = state.timers.filter(item => item !== timer);
      save();
      renderTimers();
    }, 'Remove · ' + timer.name));
    card.append(node('h3', timer.name), node('p'), actions);
    card.children[1].append(output);
    if (timer.samples.length) card.append(node('small', 'Measured ' + timer.samples.map(duration).join(', ')));
    return card;
  }));
  $('add-timer').querySelector('button').disabled = state.timers.length >= 12;
  tick();
}
function tick() {
  const now = Date.now();
  for (const output of document.querySelectorAll('[data-timer]')) {
    const timer = state.timers.find(item => item.id === output.dataset.timer);
    if (timer) output.textContent = timerStatus(timer, now);
  }
}
$('add-timer').addEventListener('submit', event => {
  event.preventDefault();
  const name = event.currentTarget.elements.namedItem('name').value.trim();
  if (!name || state.timers.length >= 12) return;
  state.timers.push({ name, id: crypto.randomUUID(), estimate: null, startedAt: null, samples: [] });
  save();
  renderTimers();
  event.currentTarget.reset();
});

function renderGear() {
  const baseline = state.baselines.find(item => item.name === state.selected);
  $('baseline').replaceChildren(new Option('Choose baseline', ''),
    ...state.baselines.map(({ name }) => new Option(name, name)));
  $('baseline').value = state.selected;
  $('baseline').disabled = !state.baselines.length;
  $('remove-gear').disabled = !baseline;
  $('save-gear-button').disabled = !latest;
  $('gear-table').hidden = !latest && !baseline;
  drawRows('gear-rows', compareEquipment(latest, baseline?.stats));
}
$('read-gear').addEventListener('click', async () => {
  $('read-gear').disabled = true;
  try {
    const reading = await desktop.equipment();
    if (reading) latest = reading;
    $('gear-status').textContent = reading ? 'Read current equipment.' : 'Open Equipment Stats in the game and try again.';
  } catch { $('gear-status').textContent = 'Unable to read equipment.'; }
  $('read-gear').disabled = false;
  renderGear();
});
$('save-gear').addEventListener('submit', event => {
  event.preventDefault();
  const field = event.currentTarget.elements.namedItem('name'), name = field.value.trim();
  if (!latest || !name) return;
  const baseline = state.baselines.find(item => item.name.toLowerCase() === name.toLowerCase());
  if (baseline) baseline.stats = latest;
  else {
    if (state.baselines.length >= 5) { $('gear-status').textContent = 'Remove a baseline to save another.'; return; }
    state.baselines.push({ name, stats: latest });
  }
  state.selected = baseline?.name ?? name;
  save();
  renderGear();
  $('gear-status').textContent = baseline ? 'Baseline replaced.' : 'Baseline saved.';
  field.value = '';
});
$('baseline').addEventListener('change', event => {
  state.selected = event.target.value;
  save();
  renderGear();
});
$('remove-gear').addEventListener('click', () => {
  state.baselines = state.baselines.filter(item => item.name !== state.selected);
  state.selected = state.baselines[0]?.name ?? '';
  save();
  renderGear();
  $('gear-status').textContent = 'Baseline removed.';
});

function renderSupplies() {
  $('read-supplies').disabled = !state.targets.length;
  $('supply-table').hidden = !state.targets.length;
  drawRows('supply-rows', state.targets.map(({ name, target }) => {
    const reading = counts?.find(item => item.name === name);
    return [name, target.toLocaleString(), reading ? (reading.minimum ? '≥' : '') + reading.count.toLocaleString() : '—',
      shortage(target, reading), button('×', () => {
        state.targets = state.targets.filter(item => item.name !== name);
        save();
        renderSupplies();
      }, 'Remove · ' + name)];
  }));
}
$('add-supply').addEventListener('submit', event => {
  event.preventDefault();
  const fields = event.currentTarget.elements;
  const name = fields.namedItem('item').value.trim();
  const quantity = fields.namedItem('target').valueAsNumber;
  if (!name || !Number.isInteger(quantity) || quantity < 1 || quantity > 100000) return;
  const old = state.targets.find(item => item.name.toLowerCase() === name.toLowerCase());
  if (old) old.target = quantity;
  else {
    if (state.targets.length >= 8) { $('supplies-status').textContent = 'Remove a target to add another.'; return; }
    state.targets.push({ name, target: quantity });
  }
  save();
  renderSupplies();
  event.currentTarget.reset();
});
$('read-supplies').addEventListener('click', async () => {
  const names = state.targets.map(({ name }) => name);
  if (!names.length) return;
  $('read-supplies').disabled = true;
  try { counts = await desktop.supplies(names); } catch { counts = null; }
  $('supplies-status').textContent = counts ? 'Read inventory at ' + new Date().toLocaleTimeString() + '.' :
    'Open Inventory in the game and finish any item drag, then try again.';
  renderSupplies();
});

for (const tab of document.querySelectorAll('[data-tab]')) {
  tab.addEventListener('click', () => {
    for (const other of document.querySelectorAll('[data-tab]')) {
      other.setAttribute('aria-pressed', String(tab === other));
      $(other.dataset.tab).hidden = tab !== other;
    }
  });
}
$('collapse').addEventListener('click', async () => {
  const collapsed = !document.body.classList.contains('collapsed');
  await desktop.collapse(collapsed);
  document.body.classList.toggle('collapsed', collapsed);
  $('collapse').setAttribute('aria-expanded', String(!collapsed));
  $('collapse').setAttribute('aria-label', collapsed ? 'Expand sidebar' : 'Collapse sidebar');
  $('collapse').textContent = collapsed ? '‹' : '›';
  $('sidebar').hidden = collapsed;
});
$('reload-game').addEventListener('click', async () => {
  $('reload-game').disabled = true;
  try {
    $('app-status').textContent = await desktop.reload() ? '' : 'The game could not be reached. Try again or open it in your browser.';
  } finally { $('reload-game').disabled = false; }
});
$('open-browser').addEventListener('click', () => desktop.browser());
renderTimers();
renderGear();
renderSupplies();
setInterval(tick, 1000);
