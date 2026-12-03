'use strict';

const assert = require('node:assert/strict');
const { clipboard } = require('electron');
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
  gameSession.protocol.handle('https', request => new URL(request.url).origin === gameOrigin
    ? new Response('<!doctype html><main id="fixture"><div data-inventory-slot><img alt="Bronze Arrow"><span>2K</span></div>' +
       '<section role="dialog" aria-label="Equipment stats"><div>' + markup + '</div></section></main>',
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
    return;
  }
  const wait = async (js) => {
    for (let tries = 0; tries < 40; tries++) {
      if (await command(js)) return;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw new Error('Expected UI condition: ' + js);
  };
  assert.equal(await game.webContents.executeJavaScript("window.open('https://example.invalid/') === null"), true);
  const width = game.getBounds().width;
  await command("document.querySelector('#collapse').click()");
  await wait("document.body.classList.contains('collapsed')");
  assert.equal(game.getBounds().width, width + 316);
  await command("document.querySelector('#collapse').click()");
  await wait("!document.body.classList.contains('collapsed')");
  assert.equal(await command("document.querySelectorAll('.timer').length"), 5);
  await command("const interval = document.querySelector('.timer form'); interval.querySelector('input').value = 120; interval.requestSubmit()");
  assert.equal(await command("document.querySelector('.timer output').textContent"), 'Estimate 2:00');
  await command("document.querySelector('.timer button').click()");
  assert.equal(await command("document.querySelector('.timer button').textContent"), 'Mark back');
  assert.match(await command("document.querySelector('.timer output').textContent"), /^1:59$|^2:00$/);
  await command("document.querySelector('[data-tab=gear]').click(); document.querySelector('#read-gear').click()");
  await wait("document.querySelector('#gear-rows').textContent.includes('+8')");
  await command("const gearForm = document.querySelector('#save-gear'); gearForm.elements.namedItem('name').value = 'Cave'; gearForm.requestSubmit()");
  assert.equal(await command("document.querySelector('#baseline').value"), 'Cave');
  await command("document.querySelector('[data-tab=supplies]').click(); const supplyForm = document.querySelector('#add-supply'); supplyForm.elements.namedItem('item').value = 'Bronze Arrow'; supplyForm.elements.namedItem('target').value = 2500; supplyForm.requestSubmit(); document.querySelector('#read-supplies').click()");
  await wait("document.querySelector('#supply-rows').textContent.includes('Up to 500')");
  await command("document.querySelector('#copy-restock').click()");
  await wait("document.querySelector('#supplies-status').textContent === 'Restock list copied.'");
  assert.equal(await clipboard.readText(), 'Up to 500 × Bronze Arrow');
  assert.equal(await command("desktop.copyRestock([{name:'Arrow', quantity:-1, minimum:false}])"), false);
  const reloaded = new Promise(resolve => page.once('did-finish-load', resolve));
  page.reload();
  await reloaded;
  await wait("document.querySelector('#baseline').value === 'Cave'");
  assert.equal(await command("document.querySelector('.timer button').textContent"), 'Mark back');
  assert.match(await command("document.querySelector('#supply-rows').textContent"), /Bronze Arrow/);
  console.log('Electron fixture passed: sandbox, sidebar sizing, timers, gear, supplies and persistence.');
}

module.exports = { fixture, run };
