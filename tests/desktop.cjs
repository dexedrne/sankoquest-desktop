'use strict';

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { mkdtemp, readFile, rm, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { app, BrowserWindow, clipboard, dialog, net, session, shell } = require('electron');
const { gameOrigin } = require('../app/readers.cjs');

function fixture(gameSession) {
  const groups = {
    'Attack Bonuses': ['Stab', 'Slash', 'Crush', 'Ranged', 'Magic'],
    'Defence Bonuses': ['Stab', 'Slash', 'Crush', 'Light', 'Standard', 'Heavy', 'Magic', 'Dragon protection'],
    'Other Bonuses': ['Melee Str', 'Ranged Str', 'Magic Dmg', 'Range'],
  };
  const values = { Slash: '+8', 'Dragon protection': '20%', 'Magic Dmg': '2.5%', Range: '2 tiles' };
  const markup = Object.entries(groups).map(([title, labels]) => '<div>' + title + '</div>' +
    labels.map(label => '<div><span>' + label + ':</span><span>' + (values[label] ?? '0') + '</span></div>').join('')).join('');
  const equipmentSlots = '<div>' +
    '<button type="button" class="bg-cover cursor-pointer"><img alt="Bronze full helm"></button>' +
    '<button type="button" class="bg-cover cursor-pointer"><img alt="Iron platebody"></button>' +
    '<button type="button" class="bg-cover cursor-pointer"><img alt="Item 9001"></button>' +
    '<button type="button" class="bg-cover cursor-default"></button></div>';
  gameSession.protocol.handle('https', request => new URL(request.url).origin === gameOrigin
    ? new Response('<!doctype html><main id="fixture"><div data-inventory-slot><img alt="Bronze Arrow"><span>9K</span></div>' +
       '<div class="hud-inventory"><div id="inventory-fixture" hidden><div data-inventory-slot><img alt="Bronze Arrow"><span>2K</span></div></div>' +
       '<button id="equipment-info" hidden onclick="setTimeout(() => document.querySelector(\'#stats-fixture\').hidden = false, 30)">i</button>' +
       '<div role="group" aria-label="Game tabs"><button title="Equipment" ' +
       'onclick="setTimeout(() => document.querySelector(\'#equipment-info\').hidden = false, 30)">Equipment</button>' +
       '<button title="Inventory" onclick="setTimeout(() => document.querySelector(\'#inventory-fixture\').hidden = false, 30)">Inventory</button></div></div>' +
       '<section role="dialog" aria-label="Equipment stats" id="stats-fixture" hidden>' + equipmentSlots + '<div>' + markup + '</div></section>' +
       '<section role="dialog" aria-label="Bank" id="bank-fixture" hidden>Bank</section></main>',
      { headers: { 'Content-Type': 'text/html' } })
    : new Response(null, { status: 404 }));
}

async function run({ win, game, live }) {
  const page = win.webContents;
  const command = js => page.executeJavaScript(js);
  assert.equal(await command("document.title"), 'SankoQuest Desktop');
  assert.equal(await command("typeof desktop.equipment"), 'function');
  assert.equal(await game.webContents.executeJavaScript("typeof require + ':' + typeof desktop"), 'undefined:undefined');
  assert.equal(new URL(game.webContents.getURL()).origin, gameOrigin);
  if (live) {
    let info;
    for (let tries = 0; tries < 80; tries++) {
      info = await game.webContents.executeJavaScript("({title: document.title, text: document.body?.innerText.trim().length, scripts: document.scripts.length})");
      if (info.text > 0) break;
      await new Promise(resolve => setTimeout(resolve, 250));
    }
    assert.ok(info.text > 0, JSON.stringify(info));
    console.log('Live game rendered in Electron:', info.title);
    await verifyWalletQr(game.webContents);
    return;
  }
  const wait = async (js, timeout = 2000) => {
    const deadline = Date.now() + timeout;
    do {
      if (await command(js)) return;
      await new Promise(resolve => setTimeout(resolve, 50));
    } while (Date.now() < deadline);
    throw new Error('Expected UI condition: ' + js);
  };
  win.hide();
  const activation = once(app, 'second-instance', { signal: AbortSignal.timeout(4500) });
  const duplicate = spawn(process.execPath, [app.getAppPath(), '--user-data-dir=' + app.getPath('userData')], { stdio: 'ignore' });
  try {
    const [exit] = await Promise.all([
      once(duplicate, 'exit', { signal: AbortSignal.timeout(4500) }),
      activation,
    ]);
    assert.deepEqual(exit, [0, null]);
    assert.equal(win.isVisible(), true);
    assert.deepEqual(BrowserWindow.getAllWindows(), [win]);
  } finally {
    if (duplicate.exitCode === null && duplicate.signalCode === null) duplicate.kill();
    win.show();
  }
  assert.equal(await game.webContents.executeJavaScript("window.open('https://example.invalid/') === null"), true);
  const originalSize = win.getContentSize();
  win.setContentSize(1024, 520);
  await wait("window.innerWidth === 1024");
  const sidebarWidth = await command("document.querySelector('aside').getBoundingClientRect().width");
  assert.equal(sidebarWidth, 324);
  assert.equal(game.getBounds().width + sidebarWidth, 1024);
  const navTop = await command("document.querySelector('nav').getBoundingClientRect().top");
  await command("document.querySelector('aside').scrollTop = document.querySelector('aside').scrollHeight");
  assert.ok(await command("document.querySelector('aside').scrollTop > 0"));
  assert.equal(await command("document.querySelector('nav').getBoundingClientRect().top"), navTop);
  await command("document.querySelector('[data-tab=gear]').click()");
  assert.equal(await command("document.querySelector('aside').scrollTop"), 0);
  await command("document.querySelector('[data-tab=caves]').click()");
  win.setContentSize(...originalSize);
  await wait(`window.innerWidth === ${originalSize[0]}`);
  const width = game.getBounds().width;
  const expandedWidth = await command("document.querySelector('aside').getBoundingClientRect().width");
  const commandKey = process.platform === 'darwin' ? 'meta' : 'control';
  const shortcut = (contents, keyCode, modifiers) => {
    contents.focus();
    contents.sendInputEvent({ type: 'keyDown', keyCode, modifiers });
    contents.sendInputEvent({ type: 'keyUp', keyCode, modifiers });
  };
  await game.webContents.executeJavaScript("window.sawSidebarShortcut = false; addEventListener('keydown', event => { if(event.key.toLowerCase() === 'b') window.sawSidebarShortcut = true })");
  shortcut(game.webContents, 'B', [commandKey, 'shift']);
  await wait("document.body.classList.contains('collapsed')");
  assert.equal(game.getBounds().width, width + expandedWidth - 64);
  assert.equal(await game.webContents.executeJavaScript('window.sawSidebarShortcut'), false);
  shortcut(game.webContents, 'K', [commandKey]);
  await wait("!document.body.classList.contains('collapsed')");
  await wait("document.activeElement === document.querySelector('#search-wiki input')");
  shortcut(page, 'B', [commandKey, 'shift']);
  await wait("document.body.classList.contains('collapsed')");
  await command("document.querySelector('#collapse').click()");
  await wait("!document.body.classList.contains('collapsed')");
  assert.equal(await command("document.querySelectorAll('.timer').length"), 5);
  await command("const interval = document.querySelector('.timer form'); interval.querySelector('input[type=number]').value = 120; interval.requestSubmit()");
  assert.equal(await command("document.querySelector('.timer output').textContent"), 'Estimate 2:00');
  await command("document.querySelector('.timer button').click()");
  assert.equal(await command("document.querySelector('.timer button').textContent"), 'Mark back');
  assert.match(await command("document.querySelector('.timer output').textContent"), /^1:59$|^2:00$/);
  await command(`
    const getYeti = () => [...document.querySelectorAll('.timer')].find(card => card.querySelector('h3').textContent === 'Yeti');
    const intervalForm = getYeti().querySelector('form');
    intervalForm.querySelector('input[type=number]').value = 1;
    intervalForm.requestSubmit();
    document.querySelector('#respawn-alerts').click();
    getYeti().querySelector('.timer-actions button').click();
    getYeti().querySelector('[aria-label="Cancel · Yeti"]').click();
  `);
  await new Promise(resolve => setTimeout(resolve, 1150));
  assert.equal(await command("document.querySelector('#respawn-alert-status').textContent"), '');
  const renameKeptDeadline = await command(`
    getYeti().querySelector('.timer-actions button').click();
    const readTimers = () => JSON.parse(localStorage.getItem('sankoquest-desktop-v1')).timers;
    const beforeRename = readTimers().find(timer => timer.name === 'Yeti');
    const editTimer = getYeti().querySelector('form');
    editTimer.elements.namedItem('name').value = 'North Yeti';
    editTimer.requestSubmit();
    const afterRename = readTimers().find(timer => timer.name === 'North Yeti');
    document.querySelector('#collapse').click();
    afterRename.startedAt === beforeRename.startedAt && afterRename.estimate === beforeRename.estimate;
  `);
  assert.equal(renameKeptDeadline, true);
  await wait("document.body.classList.contains('collapsed')");
  await wait("document.querySelector('#respawn-alert-status').textContent.includes('North Yeti')");
  assert.equal(await command("document.querySelector('#collapse').hasAttribute('data-respawn-due')"), true);
  await command("document.querySelector('#collapse').click()");
  await wait("!document.body.classList.contains('collapsed')");
  await command(`
    const getRime = () => [...document.querySelectorAll('.timer')].find(card => card.querySelector('h3').textContent === 'Rime Colossus');
    const rimeForm = getRime().querySelector('form');
    rimeForm.elements.namedItem('interval').value = 1;
    rimeForm.requestSubmit();
    getRime().querySelector('.timer-actions button').click();
  `);
  win.hide();
  await new Promise(resolve => setTimeout(resolve, 1150));
  win.show();
  await wait("document.querySelector('#respawn-alert-status').textContent.includes('Rime Colossus')");
  assert.match(await command("document.querySelector('#respawn-alert-status').textContent"), /North Yeti/);
  await command("getRime().querySelector('[aria-label=\"Cancel · Rime Colossus\"]').click()");
  assert.equal(await command("document.querySelector('#respawn-alert-status').textContent"), 'Check spawn · North Yeti');
  await command("document.querySelector('#respawn-alerts').click()");
  assert.equal(await command("document.querySelector('#collapse').hasAttribute('data-respawn-due')"), false);
  await command(`
    const getFrost = () => [...document.querySelectorAll('.timer')].find(card => card.querySelector('h3').textContent === 'Frost Wight');
    const setFrost = getFrost().querySelector('form');
    setFrost.querySelector('input[type=number]').value = 75;
    setFrost.requestSubmit();
  `);
  assert.equal(await command("getFrost().querySelector('output').textContent"), 'Estimate 1:15');
  await command(`
    const realNow = Date.now;
    try {
      Date.now = () => 1000000;
      getFrost().querySelector('.timer-actions button').click();
      Date.now = () => 1300000;
      getFrost().querySelector('.timer-actions button').click();
    } finally { Date.now = realNow; }
  `);
  assert.equal(await command("getFrost().querySelector('output').textContent"), 'Estimate 5:00');
  await command("getFrost().querySelector('[aria-label=\"Undo reading · Frost Wight\"]').click()");
  assert.equal(await command("getFrost().querySelector('output').textContent"), 'Estimate 1:15');
  assert.deepEqual(await command("readTimers().find(timer => timer.name === 'Frost Wight').samples"), []);
  assert.equal(await command("Boolean(getFrost().querySelector('[aria-label=\"Undo reading · Frost Wight\"]'))"), false);
  await command("const clearFrost = getFrost().querySelector('form'); clearFrost.querySelector('input[type=number]').value = ''; clearFrost.requestSubmit()");
  assert.equal(await command("getFrost().querySelector('output').textContent"), 'Ready to measure');
  await command("document.querySelector('[data-tab=gear]').click(); document.querySelector('#read-gear').click()");
  await wait("document.querySelector('#gear-rows').textContent.includes('+8')");
  assert.deepEqual(await command("Array.from(document.querySelectorAll('#equipped-items li'), row => row.textContent)"),
    ['Bronze full helm', 'Iron platebody', 'Unknown item']);
  await command("document.querySelector('#equipped-items-summary').click()");
  assert.equal(await command("document.querySelector('#equipped-items').open"), true);
  assert.equal(await command("document.querySelector('#equipped-items-list li:last-child').querySelector('button')"), null);
  session.fromPartition('sankoquest-wiki').protocol.handle('https', request =>
    new URL(request.url).hostname === 'sankoquest.wiki' ? new Response('<title>Wiki fixture</title>') : new Response(null, { status: 400 }));
  await command("document.querySelector('[aria-label=\"Search Wiki for Bronze full helm\"]').click()");
  await wait("!document.querySelector('#search-wiki button').disabled");
  const itemWiki = BrowserWindow.getAllWindows().find(candidate => candidate !== win);
  assert.equal(new URL(itemWiki.webContents.getURL()).searchParams.get('search'), 'Bronze full helm');
  assert.equal(await game.webContents.executeJavaScript("document.querySelector('#stats-fixture').hidden"), false);
  await command("const gearForm = document.querySelector('#save-gear'); gearForm.elements.namedItem('name').value = 'Cave'; gearForm.requestSubmit()");
  assert.equal(await command("document.querySelector('#baseline').value"), 'Cave');
  await game.webContents.executeJavaScript("document.querySelector('#stats-fixture').hidden = true; document.querySelector('#bank-fixture').hidden = false");
  assert.equal(await command("document.querySelector('#read-gear').click(); document.querySelector('#save-gear-button').disabled"), true);
  await wait("!document.querySelector('#read-gear').disabled");
  assert.equal(await command("document.querySelector('#save-gear-button').disabled"), true);
  assert.equal(await command("document.querySelector('#equipped-items').hidden"), true);
  assert.equal(await game.webContents.executeJavaScript("document.querySelector('#stats-fixture').hidden"), true);
  const slashStats = "[...document.querySelector('#gear-rows').rows].find(row => row.cells[0].textContent === 'Slash attack').cells";
  assert.deepEqual(await command(`Array.from(${slashStats}, cell => cell.textContent)`), ['Slash attack', '—', '+8', '—']);
  await game.webContents.executeJavaScript("document.querySelector('#bank-fixture').hidden = true; document.querySelector('#stats-fixture').hidden = false");
  await command("document.querySelector('#read-gear').click()");
  await wait("!document.querySelector('#save-gear-button').disabled");
  assert.deepEqual(await command(`Array.from(${slashStats}, cell => cell.textContent)`), ['Slash attack', '+8', '+8', '0']);
  await game.webContents.executeJavaScript("document.querySelectorAll('#stats-fixture .bg-cover').forEach(slot => slot.className = 'bg-cover cursor-default')");
  await command("document.querySelector('#read-gear').click()");
  await wait("document.querySelector('#equipped-items-list').textContent === 'No items equipped.'");
  await game.webContents.executeJavaScript("document.querySelectorAll('#stats-fixture .bg-cover').forEach(slot => slot.classList.remove('bg-cover'))");
  await command("document.querySelector('#read-gear').click()");
  await wait("document.querySelector('#equipped-items-list').textContent === 'Item names are unavailable.'");
  assert.deepEqual(await command(`Array.from(${slashStats}, cell => cell.textContent)`), ['Slash attack', '+8', '+8', '0']);
  await game.webContents.executeJavaScript("document.querySelector('#stats-fixture').hidden = true; document.querySelector('#bank-fixture').hidden = false");
  await command("document.querySelector('[data-tab=supplies]').click(); const supplyForm = document.querySelector('#add-supply'); supplyForm.elements.namedItem('item').value = 'Bronze Arrow'; supplyForm.elements.namedItem('target').value = 2500; supplyForm.requestSubmit(); document.querySelector('#read-supplies').click()");
  await wait("!document.querySelector('#read-supplies').disabled");
  assert.equal(await game.webContents.executeJavaScript("document.querySelector('#inventory-fixture').hidden"), true);
  assert.equal(await command("document.querySelector('#supply-rows tr').cells[2].textContent"), '—');
  await game.webContents.executeJavaScript("document.querySelector('#bank-fixture').hidden = true");
  await command("document.querySelector('#read-supplies').click()");
  await wait("document.querySelector('#supply-rows').textContent.includes('Up to 500')");
  assert.equal(await game.webContents.executeJavaScript("document.querySelector('#inventory-fixture').hidden"), false);
  await command("document.querySelector('#copy-restock').click()");
  await wait("document.querySelector('#supplies-status').textContent === 'Restock list copied.'");
  assert.equal(await clipboard.readText(), 'Up to 500 × Bronze Arrow');
  assert.equal(await command("desktop.copyRestock([{name:'Arrow', quantity:-1, minimum:false}])"), false);
  await command("document.querySelector('#reload-game').click()");
  await wait("!document.querySelector('#reload-game').disabled");
  assert.equal(await command("document.querySelector('#baseline').value"), 'Cave');
  assert.equal(await command("document.querySelector('#save-gear-button').disabled"), true);
  assert.deepEqual(await command(`Array.from(${slashStats}, cell => cell.textContent)`), ['Slash attack', '—', '+8', '—']);
  assert.equal(await command("document.querySelector('#copy-restock').disabled"), true);
  assert.deepEqual(await command("Array.from(document.querySelector('#supply-rows tr').cells, cell => cell.textContent).slice(0,4)"),
    ['Bronze Arrow', (2500).toLocaleString(), '—', '—']);
  await command("document.querySelector('#read-supplies').click()");
  await wait("!document.querySelector('#copy-restock').disabled");
  assert.equal(await command("desktop.wiki({query:'Frost Wight'})"), false);
  await command("const wikiForm = document.querySelector('#search-wiki'); wikiForm.elements.namedItem('query').value = 'Frost Wight & Yeti'; wikiForm.requestSubmit()");
  await wait("!document.querySelector('#search-wiki button').disabled");
  const wiki = BrowserWindow.getAllWindows().find(candidate => candidate !== win);
  assert.ok(wiki);
  const wikiResult = new URL(wiki.webContents.getURL());
  assert.equal(wikiResult.origin, 'https://sankoquest.wiki');
  assert.equal(wikiResult.searchParams.get('search'), 'Frost Wight & Yeti');
  assert.equal(await wiki.webContents.executeJavaScript("typeof desktop"), 'undefined');
  assert.equal(await command("desktop.wiki('Fishing')"), true);
  assert.equal(new URL(wiki.webContents.getURL()).searchParams.get('search'), 'Fishing');
  wiki.close();
  await command("document.querySelector('#respawn-alerts').click()");
  await command("document.querySelector('#collapse').click()");
  await wait("document.body.classList.contains('collapsed')");
  const reloaded = new Promise(resolve => page.once('did-finish-load', resolve));
  page.reload();
  await reloaded;
  await wait("document.querySelector('#baseline').value === 'Cave'");
  await wait("document.body.classList.contains('collapsed')");
  assert.equal(await command("document.querySelector('#respawn-alert-status').textContent"), 'Check spawn · North Yeti');
  assert.equal(game.getBounds().width, originalSize[0] - 64);
  await command("document.querySelector('#collapse').click()");
  await wait("!document.body.classList.contains('collapsed')");
  await command("document.querySelector('#respawn-alerts').click()");
  assert.equal(await command("document.querySelector('[data-tab=supplies]').getAttribute('aria-pressed')"), 'true');
  assert.equal(await command("document.querySelector('#supplies').hidden"), false);
  assert.equal(await command("document.querySelector('.timer button').textContent"), 'Mark back');
  assert.equal(await command("[...document.querySelectorAll('.timer h3')].some(heading => heading.textContent === 'North Yeti')"), true);
  assert.match(await command("document.querySelector('#supply-rows').textContent"), /Bronze Arrow/);
  const directory = await mkdtemp(join(tmpdir(), 'sanko-backup-test-'));
  const file = join(directory, 'backup.json');
  const { showSaveDialog, showOpenDialog, showMessageBox } = dialog;
  try {
    let confirmation = 0;
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: file });
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
    dialog.showMessageBox = async () => ({ response: confirmation });
    await command("document.querySelector('#export-backup').click()");
    await wait("document.querySelector('#backup-status').textContent === 'Backup saved.'");
    const backup = JSON.parse(await readFile(file, 'utf8'));
    assert.equal(backup.version, 1);
    assert.equal(backup.data.baselines[0].name, 'Cave');
    assert.deepEqual(backup.data.targets, [{ name: 'Bronze Arrow', target: 2500 }]);
    assert.ok(backup.data.timers.every(timer => timer.startedAt === null));
    assert.deepEqual(Object.keys(backup.data).sort(), ['baselines', 'selected', 'targets', 'timers']);
    assert.equal(await command("document.querySelector('.timer button').textContent"), 'Mark back');

    const restore = () => command("document.querySelector('#restore-backup').click()");
    await writeFile(file, JSON.stringify({ ...backup, version: 99 }));
    await restore();
    await wait("document.querySelector('#backup-status').textContent.includes('valid SankoQuest backup')");
    assert.equal(await command("document.querySelector('#baseline').value"), 'Cave');

    backup.data.timers[0].name = 'Imported snail';
    await writeFile(file, JSON.stringify(backup));
    await restore();
    await wait("document.querySelector('#backup-status').textContent === 'Restore canceled.'");
    assert.doesNotMatch(await command("document.querySelector('.timer h3').textContent"), /Imported/);
    confirmation = 1;
    await restore();
    await wait("document.querySelector('#backup-status').textContent === 'Backup restored.'");
    assert.equal(await command("document.querySelector('.timer h3').textContent"), 'Imported snail');
    assert.equal(await command("document.querySelector('.timer button').textContent"), 'Mark down');
    assert.equal(await command("document.querySelector('#baseline').value"), 'Cave');
    assert.equal(await command("JSON.parse(localStorage.getItem('sankoquest-desktop-v1')).activeTab"), 'supplies');
    assert.equal(await command("JSON.parse(localStorage.getItem('sankoquest-desktop-v1')).timers[0].name"), 'Imported snail');
    assert.match(await command("document.querySelector('#supply-rows').textContent"), /Bronze Arrow/);
  } finally {
    Object.assign(dialog, { showSaveDialog, showOpenDialog, showMessageBox });
    await rm(directory, { recursive: true, force: true });
  }
  const { fetch } = net;
  const { openExternal } = shell;
  const major = Number(app.getVersion().split('.')[0]);
  const newest = 'v' + (major + 10) + '.0.0';
  const suffix = process.platform === 'linux' ? 'linux-x64.tar.gz' :
    process.platform === 'win32' ? 'win-x64.zip' : 'mac-' + process.arch + '.zip';
  const release = (tag, draft = false, platform = suffix) => ({
    tag_name: tag, draft, assets: [{ name: 'SankoQuest-Desktop-' + tag.slice(1) + '-' + platform, state: 'uploaded' }],
  });
  let reply = () => Response.json([
    release('v' + (major + 9) + '.0.0'),
    { ...release(newest), body: 'New cave timer options.\n<em>Plain text</em>' },
    release('v' + (major + 11) + '.0.0', true),
    release('v' + (major + 12) + '.0.0', false, 'wrong-platform.zip'),
  ]);
  const opened = [];
  try {
    net.fetch = async (url, options) => url === 'https://api.github.com/repos/dexedrne/sankoquest-desktop/releases?per_page=20'
      ? reply() : fetch(url, options);
    shell.openExternal = async url => { opened.push(url); };
    const check = () => command("document.querySelector('#check-update').click()");
    await check();
    await wait(`document.querySelector('#update-status').textContent.includes('${newest}')`);
    assert.equal(await command("document.querySelector('#update-notes').hidden"), false);
    await command("document.querySelector('#update-notes summary').click()");
    assert.equal(await command("document.querySelector('#update-notes').open"), true);
    assert.equal(await command("document.querySelector('#update-notes-text').textContent"), 'New cave timer options.\n<em>Plain text</em>');
    assert.equal(await command("document.querySelector('#update-notes-text').children.length"), 0);
    await command("document.querySelector('#open-update').click()");
    for (let i = 0; i < 20 && !opened.length; i++) await new Promise(resolve => setTimeout(resolve, 50));
    assert.deepEqual(opened, ['https://github.com/dexedrne/sankoquest-desktop/releases/tag/' + newest]);
    reply = () => Response.json([{ ...release('v' + app.getVersion()), body: 'Installed release notes.' }]);
    await check();
    await wait("document.querySelector('#update-status').textContent.includes('up to date')");
    assert.equal(await command("document.querySelector('#open-update').hidden"), true);
    assert.equal(await command("document.querySelector('#update-notes').hidden"), false);
    assert.equal(await command("document.querySelector('#update-notes-text').textContent"), 'Installed release notes.');
    reply = () => new Response(null, { status: 503 });
    await check();
    await wait("document.querySelector('#update-status').textContent.includes('Could not check')");
    assert.equal(await command("document.querySelector('#check-update').disabled"), false);
    assert.equal(await command("document.querySelector('#update-notes').hidden"), true);
  } finally {
    net.fetch = fetch;
    shell.openExternal = openExternal;
  }
  const gameProtocol = game.webContents.session.protocol;
  gameProtocol.unhandle('https');
  gameProtocol.handle('https', () => Response.error());
  await command("document.querySelector('#reload-game').click()");
  await wait("!document.querySelector('#game-recovery').hidden && !document.querySelector('#retry-game').disabled");
  assert.equal(game.getVisible(), false);
  gameProtocol.unhandle('https');
  fixture(game.webContents.session);
  await command("document.querySelector('#retry-game').click()");
  await wait("document.querySelector('#game-recovery').hidden");
  assert.equal(game.getVisible(), true);

  await command("document.querySelector('#collapse').click()");
  await wait("document.body.classList.contains('collapsed')");
  const crashed = once(game.webContents, 'render-process-gone', { signal: AbortSignal.timeout(15000) });
  game.webContents.forcefullyCrashRenderer();
  await crashed;
  await wait("!document.querySelector('#game-recovery').hidden");
  assert.equal(game.getVisible(), false);
  assert.equal(await command("document.querySelector('#sidebar').hidden"), true);
  await command("document.querySelector('#retry-game').click()");
  await wait("document.querySelector('#game-recovery').hidden");
  assert.equal(game.getVisible(), true);
  assert.equal(await game.webContents.executeJavaScript("Boolean(document.querySelector('#fixture'))"), true);
  assert.equal(await command("document.querySelector('#baseline').value"), 'Cave');
  const freezeGame = duration => game.webContents.executeJavaScript(`
    window.fixtureFreezeMarker = 'same page';
    setTimeout(() => {
      const end = performance.now() + ${duration};
      while (performance.now() < end) {}
    }, 25);
  `);
  await freezeGame(9000);
  await wait("!document.querySelector('#game-recovery').hidden", 12000);
  await wait("document.querySelector('#game-recovery').hidden", 12000);
  assert.equal(game.getVisible(), true);
  assert.equal(await game.webContents.executeJavaScript('window.fixtureFreezeMarker'), 'same page');

  await freezeGame(25000);
  await wait("!document.querySelector('#game-recovery').hidden && !document.querySelector('#retry-game').disabled", 12000);
  assert.equal(game.getVisible(), false);
  await command("document.querySelector('#retry-game').click()");
  await wait("document.querySelector('#game-recovery').hidden", 15000);
  assert.equal(game.getVisible(), true);
  assert.equal(await game.webContents.executeJavaScript("Boolean(document.querySelector('#fixture'))"), true);
  assert.equal(await game.webContents.executeJavaScript('typeof window.fixtureFreezeMarker'), 'undefined');
  win.setSize(1020, 640);
  const { width: savedWidth, height: savedHeight } = win.getNormalBounds();
  const maximized = win.isMaximized();
  win.emit('close');
  const savedWindow = JSON.parse(await readFile(join(app.getPath('userData'), 'window-state.json'), 'utf8'));
  assert.deepEqual(savedWindow, { width: savedWidth, height: savedHeight, maximized });
  console.log('Electron fixture passed: single instance, sandbox, shortcuts, timers, gear, supplies, reload, wiki, persistence, backups, updates and game recovery.');
}

async function verifyWalletQr(contents) {
  const waitFor = async (expression, failure) => {
    for (let tries = 0; tries < 80; tries++) {
      if (await contents.executeJavaScript(expression)) return;
      await new Promise(resolve => setTimeout(resolve, 250));
    }
    assert.fail(failure);
  };
  for (const label of ['Log In', 'Continue with a wallet', 'MetaMask']) {
    await waitFor(`(() => {
      const button = [...document.querySelectorAll('button')].find(item =>
        !item.disabled && item.innerText.trim() === ${JSON.stringify(label)});
      if (!button) return false;
      button.click();
      return true;
    })()`, 'Could not find the wallet sign-in button: ' + label);
    // The wallet list shows up before it can connect. Clicked at once, the game only says to try again.
    await new Promise(resolve => setTimeout(resolve, 1500));
  }
  // WalletConnect renders the QR matrix as SVG rectangles alongside its logo.
  await waitFor(`(() => {
    const dialog = [...document.querySelectorAll('[role=dialog]')].find(item =>
      item.innerText.includes('Scan code to connect to MetaMask'));
    return dialog && [...dialog.querySelectorAll('svg')].some(image =>
      image.clientWidth >= 100 && image.clientWidth === image.clientHeight &&
      image.querySelectorAll('rect').length >= 100);
  })()`, 'MetaMask WalletConnect QR code did not render');
  console.log('MetaMask WalletConnect QR rendered in Electron.');
}

module.exports = { fixture, run };
