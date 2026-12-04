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
let readingGear = false, readingSupplies = false, reloadingGame = false, backupBusy = false;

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

function spawnDeadlines() {
  return state.spawnAlerts === true ? state.timers
    .filter(timer => timer.startedAt != null && Number.isInteger(timer.estimate) && timer.estimate > 0)
    .map(timer => ({ name: timer.name, dueAt: timer.startedAt + timer.estimate * 1000 })) : [];
}
function updateSpawnAlerts() {
  const now = Date.now();
  desktop.spawnAlerts(spawnDeadlines().filter(({ dueAt }) => dueAt > now && dueAt <= now + LIMIT * 1000)).catch(() => {});
}
const respawnAlerts = $('respawn-alerts');
respawnAlerts.checked = state.spawnAlerts === true;
respawnAlerts.addEventListener('change', () => {
  state.spawnAlerts = respawnAlerts.checked;
  save();
  updateSpawnAlerts();
  tick();
});
desktop.onSpawnDue(tick);
window.addEventListener('focus', tick);
document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });

function renderTimers() {
  $('timers').replaceChildren(...state.timers.map((timer, index) => {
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
    if (!active && timer.previousMeasurement) actions.append(button('Undo reading', () => {
      const { samples, estimate } = timer.previousMeasurement;
      Object.assign(timer, { samples, estimate, previousMeasurement: null });
      save();
      renderTimers();
      $('timers').children[index]?.querySelector('.timer-actions button').focus();
    }, 'Undo reading · ' + timer.name));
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
    const details = node('details');
    const summary = node('summary', 'Edit timer');
    summary.setAttribute('aria-label', 'Edit timer · ' + timer.name);
    const form = node('form');
    const nameLabel = node('label', 'Timer name');
    const nameInput = node('input');
    Object.assign(nameInput, { name: 'name', maxLength: 32, required: true, value: timer.name });
    nameLabel.append(nameInput);
    form.append(nameLabel);
    if (!active) {
      const label = node('label', 'Interval in seconds');
      const input = node('input');
      Object.assign(input, {
        name: 'interval', type: 'number', min: 1, max: LIMIT,
        value: timer.estimate ?? '', placeholder: 'Learn from measurements',
      });
      label.append(input);
      form.append(label);
    }
    form.append(node('button', 'Save timer'));
    form.addEventListener('submit', event => {
      event.preventDefault();
      const name = nameInput.value.trim();
      const interval = form.elements.namedItem('interval');
      const seconds = interval?.value ? interval.valueAsNumber : null;
      if (!name || name.length > 32 || (seconds != null && (!Number.isInteger(seconds) || seconds < 1 || seconds > LIMIT))) return;
      timer.name = name;
      if (interval && timer.estimate !== seconds) {
        timer.estimate = seconds;
        timer.previousMeasurement = null;
      }
      save();
      renderTimers();
      $('timers').children[index]?.querySelector('summary').focus();
    });
    details.append(summary, form);
    card.append(details);
    if (timer.samples.length) card.append(node('small', 'Measured ' + timer.samples.map(duration).join(', ')));
    return card;
  }));
  $('add-timer').querySelector('button').disabled = state.timers.length >= 12;
  updateSpawnAlerts();
  tick();
}
function tick() {
  const now = Date.now();
  for (const output of document.querySelectorAll('[data-timer]')) {
    const timer = state.timers.find(item => item.id === output.dataset.timer);
    if (timer) output.textContent = timerStatus(timer, now);
  }
  const due = spawnDeadlines().filter(({ dueAt }) => dueAt <= now).map(({ name }) => name);
  const message = due.length ? (due.length === 1 ? 'Check spawn · ' : 'Check spawns · ') + due.join(', ') : '';
  const status = $('respawn-alert-status');
  if (status.textContent !== message) status.textContent = message;
  $('collapse').toggleAttribute('data-respawn-due', due.length > 0);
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

function updateReadButtons() {
  $('read-gear').disabled = backupBusy || readingGear || reloadingGame;
  $('read-supplies').disabled = backupBusy || readingSupplies || reloadingGame || !state.targets.length;
  $('reload-game').disabled = backupBusy || readingGear || readingSupplies || reloadingGame;
  $('retry-game').disabled = $('reload-game').disabled;
  $('export-backup').disabled = backupBusy;
  $('restore-backup').disabled = $('reload-game').disabled;
}

function renderGear() {
  updateReadButtons();
  const baseline = state.baselines.find(item => item.name === state.selected);
  $('baseline').replaceChildren(new Option('Choose baseline', ''),
    ...state.baselines.map(({ name }) => new Option(name, name)));
  $('baseline').value = state.selected;
  $('baseline').disabled = !state.baselines.length;
  $('remove-gear').disabled = !baseline;
  $('save-gear-button').disabled = !latest;
  $('gear-table').hidden = !latest && !baseline;
  drawRows('gear-rows', compareEquipment(latest?.stats, baseline?.stats));
  const items = latest?.items;
  $('equipped-items').hidden = !latest;
  $('equipped-items-summary').textContent = items ? 'Equipped items (' + items.length + ')' : 'Equipped items';
  const names = items === null ? ['Item names are unavailable.'] :
    items?.length ? items : ['No items equipped.'];
  $('equipped-items-list').replaceChildren(...(latest ? names : []).map(name => {
    const item = document.createElement('li');
    if (items?.length && name) {
      const lookup = button(name, () => openWiki(name, $('gear-status')), 'Search Wiki for ' + name);
      lookup.className = 'item-wiki';
      item.append(lookup);
    } else item.textContent = name ?? 'Unknown item';
    return item;
  }));
}
$('read-gear').addEventListener('click', async () => {
  readingGear = true;
  latest = null;
  renderGear();
  $('gear-status').textContent = 'Reading equipment…';
  try {
    latest = await desktop.equipment();
    $('gear-status').textContent = latest ? 'Read current equipment.' : 'Open Equipment Stats from the game’s Equipment tab and try again.';
  } catch { $('gear-status').textContent = 'Unable to read equipment.'; }
  readingGear = false;
  renderGear();
});
$('save-gear').addEventListener('submit', event => {
  event.preventDefault();
  const field = event.currentTarget.elements.namedItem('name'), name = field.value.trim();
  if (!latest || !name) return;
  const baseline = state.baselines.find(item => item.name.toLowerCase() === name.toLowerCase());
  if (baseline) baseline.stats = latest.stats;
  else {
    if (state.baselines.length >= 5) { $('gear-status').textContent = 'Remove a baseline to save another.'; return; }
    state.baselines.push({ name, stats: latest.stats });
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

function restockItems() {
  return state.targets.flatMap(({ name, target }) => {
    const reading = counts?.find(item => item.name === name);
    return reading && target > reading.count ? [{ name, quantity: target - reading.count, minimum: reading.minimum }] : [];
  });
}

function renderSupplies() {
  updateReadButtons();
  $('copy-restock').disabled = !restockItems().length;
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
  readingSupplies = true;
  counts = null;
  $('supplies-status').textContent = 'Reading inventory…';
  renderSupplies();
  try { counts = await desktop.supplies(names); } catch { counts = null; }
  readingSupplies = false;
  $('supplies-status').textContent = counts ? 'Read inventory at ' + new Date().toLocaleTimeString() + '.' :
    'Close any game dialog and finish moving items, then try again.';
  renderSupplies();
});
$('copy-restock').addEventListener('click', async () => {
  const reading = counts;
  let copied = false;
  try {
    copied = await desktop.copyRestock(restockItems());
  } catch {}
  if (reading === counts) {
    $('supplies-status').textContent = copied ? 'Restock list copied.' : 'Unable to copy the restock list.';
  }
});

const tabs = [...document.querySelectorAll('[data-tab]')];
function showTab(tab) {
  for (const other of tabs) {
    other.setAttribute('aria-pressed', String(tab === other));
    $(other.dataset.tab).hidden = tab !== other;
  }
}
for (const tab of tabs) {
  tab.addEventListener('click', () => {
    showTab(tab);
    tab.closest('aside').scrollTop = 0;
    state.activeTab = tab.dataset.tab;
    save();
  });
}
async function collapseSidebar(collapsed) {
  const toggle = $('collapse');
  toggle.disabled = true;
  try {
    await desktop.collapse(collapsed);
    document.body.classList.toggle('collapsed', collapsed);
    toggle.setAttribute('aria-expanded', String(!collapsed));
    toggle.setAttribute('aria-label', collapsed ? 'Expand sidebar' : 'Collapse sidebar');
    toggle.textContent = collapsed ? '‹' : '›';
    $('sidebar').hidden = collapsed;
    if (state.sidebarCollapsed !== collapsed) {
      state.sidebarCollapsed = collapsed;
      save();
    }
  } catch {
    $('app-status').textContent = 'Could not resize the sidebar. Try again.';
  } finally {
    toggle.disabled = false;
  }
}
$('collapse').addEventListener('click', () => collapseSidebar(!document.body.classList.contains('collapsed')));
const wikiSearchInput = $('search-wiki').elements.namedItem('query');
for (const [control, keys] of [[$('collapse'), 'Shift+B'], [wikiSearchInput, 'K']]) {
  const modifier = desktop.shortcutModifier;
  const label = modifier === 'Meta' ? 'Cmd' : 'Ctrl';
  control.setAttribute('aria-keyshortcuts', modifier + '+' + keys);
  control.title = label + '+' + keys;
}
desktop.onShortcut(async action => {
  if (action === 'sidebar') {
    $('collapse').click();
  } else if (action === 'wiki') {
    if (document.body.classList.contains('collapsed')) await collapseSidebar(false);
    wikiSearchInput.focus();
  }
});
desktop.onGameState(available => {
  $('game-recovery').hidden = available;
});
async function reloadGame() {
  reloadingGame = true;
  $('retry-game').textContent = 'Retrying…';
  latest = null;
  counts = null;
  renderGear();
  renderSupplies();
  $('gear-status').textContent = '';
  $('supplies-status').textContent = '';
  $('app-status').textContent = 'Reloading game…';
  let loaded = false;
  try { loaded = await desktop.reload(); } catch {}
  $('app-status').textContent = loaded ? '' : 'The game could not be reached. Try again or open it in your browser.';
  reloadingGame = false;
  $('retry-game').textContent = 'Retry game';
  updateReadButtons();
}
for (const id of ['reload-game', 'retry-game']) $(id).addEventListener('click', reloadGame);
for (const id of ['open-browser', 'recovery-browser']) $(id).addEventListener('click', () => desktop.browser());
$('check-update').addEventListener('click', async () => {
  const check = $('check-update');
  const status = $('update-status');
  const releaseNotes = $('update-notes');
  check.disabled = true;
  $('open-update').hidden = true;
  releaseNotes.hidden = true;
  releaseNotes.open = false;
  $('update-notes-text').textContent = '';
  status.textContent = 'Checking for updates…';
  try {
    const { current, available, notes } = await desktop.checkUpdate();
    status.textContent = available ? 'Update available · ' + available + ' (installed ' + current + ')' : current + ' is up to date.';
    $('open-update').hidden = !available;
    $('update-notes-text').textContent = notes;
    releaseNotes.hidden = !notes;
  } catch {
    status.textContent = 'Could not check for updates. Try again.';
  } finally {
    check.disabled = false;
  }
});
$('open-update').addEventListener('click', async () => {
  try { await desktop.openUpdate(); } catch { $('update-status').textContent = 'Could not open the release page.'; }
});
for (const [id, restore] of [['export-backup', false], ['restore-backup', true]]) {
  $(id).addEventListener('click', async () => {
    const status = $('backup-status');
    status.textContent = '';
    backupBusy = true;
    updateReadButtons();
    try {
      if (!restore) {
        const { timers, baselines, targets, selected } = state;
        status.textContent = await desktop.exportBackup({ timers, baselines, targets, selected }) ?
          'Backup saved.' : 'Backup canceled.';
      } else {
        const result = await desktop.restoreBackup();
        if (result.status === 'restored') {
          const restored = { ...state, ...result.data };
          localStorage.setItem(storageKey, JSON.stringify(restored));
          state = restored;
          latest = null;
          counts = null;
          for (const message of ['gear-status', 'supplies-status']) $(message).textContent = '';
          renderTimers();
          renderGear();
          renderSupplies();
          status.textContent = 'Backup restored.';
        } else {
          status.textContent = result.status === 'invalid' ? 'Choose a valid SankoQuest backup file.' : 'Restore canceled.';
        }
      }
    } catch {
      status.textContent = restore ? 'Could not restore the backup.' : 'Could not save the backup.';
    } finally {
      backupBusy = false;
      updateReadButtons();
    }
  });
}
async function openWiki(query, status = $('app-status')) {
  const search = $('search-wiki').querySelector('button');
  if (search.disabled) return;
  search.disabled = true;
  $('open-wiki').disabled = true;
  try {
    status.textContent = await desktop.wiki(query) ? '' : 'The wiki could not be reached. Try again.';
  } catch {
    status.textContent = 'The wiki could not be reached. Try again.';
  } finally {
    search.disabled = false;
    $('open-wiki').disabled = false;
  }
}
$('open-wiki').addEventListener('click', () => openWiki());
$('search-wiki').addEventListener('submit', event => {
  event.preventDefault();
  const query = event.currentTarget.elements.namedItem('query').value.trim();
  if (query) openWiki(query);
});
renderTimers();
renderGear();
renderSupplies();
showTab(tabs.find(tab => tab.dataset.tab === state.activeTab) ?? tabs[0]);
if (state.sidebarCollapsed === true) collapseSidebar(true);
setInterval(tick, 1000);
