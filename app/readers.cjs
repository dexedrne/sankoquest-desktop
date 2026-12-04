'use strict';

const gameOrigin = 'https://sigma.sankoquest.com';

function isVisible(element) {
  return element?.getClientRects().length && getComputedStyle(element).visibility !== 'hidden';
}

function gameDialogOpen() {
  return [...document.querySelectorAll('[role="dialog"]')].some(isVisible);
}

function openGameTab(title) {
  const tab = document.querySelector('[role="group"][aria-label="Game tabs"] button[title="' + CSS.escape(title) + '"]');
  if (!isVisible(tab) || tab.disabled) return false;
  if (!tab.querySelector('img[src$="/tab_stone_middle_selected.png"]')) tab.click();
  return true;
}

async function waitFor(find) {
  for (let attempt = 0; attempt < 14; attempt++) {
    const match = find();
    if (match) return match;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
}

async function readInventory(names) {
  const getSlots = () => {
    const visible = [...document.querySelectorAll('.hud-inventory [data-inventory-slot]')].filter(isVisible);
    return visible.length ? visible : null;
  };
  let slots = getSlots();
  if (!slots && !gameDialogOpen() && openGameTab('Inventory')) slots = await waitFor(getSlots);
  if (!slots || slots.length > 64) return null;

  const items = new Map(names.map(name => [name.toLowerCase(), { count: 0, minimum: false }]));
  for (const slot of slots) {
    const icons = slot.querySelectorAll('img[alt]');
    if (icons.length > 1) return null;
    if (!icons[0]) continue;
    const label = icons[0].alt.trim();
    if (!label || /^Item \d+$/.test(label)) return null;
    const item = items.get(label.toLowerCase());
    if (!item) continue;

    const quantity = icons[0].nextElementSibling?.textContent.trim() || '1';
    const short = /^([1-9]\d{0,6})([KM])$/.exec(quantity);
    if (!short && !/^\d{1,3}$/.test(quantity)) return null;
    item.count += short ? Number(short[1]) * (short[2] === 'K' ? 1000 : 1000000) : Number(quantity);
    item.minimum ||= Boolean(short);
  }
  return names.map(name => ({ name, ...items.get(name.toLowerCase()) }));
}

const groups = {
  'Attack Bonuses': Object.fromEntries(['Stab', 'Slash', 'Crush', 'Ranged', 'Magic'].map(s => [s, s + ' attack'])),
  'Defence Bonuses': Object.fromEntries(['Stab', 'Slash', 'Crush', 'Light', 'Standard', 'Heavy', 'Magic'].map(s => [s, s + ' defence'])),
  'Other Bonuses': { 'Melee Str': 'Melee strength', 'Ranged Str': 'Ranged strength', 'Magic Dmg': 'Magic damage', Range: 'Weapon range' },
};
const bonusNames = Object.values(groups).flatMap(Object.values);

async function readEquipment(groups, bonusNames) {
  const getStats = () => [...document.querySelectorAll('[role="dialog"][aria-label="Equipment stats"]')].find(isVisible);
  const getInfoButton = () => [...document.querySelectorAll('.hud-inventory button')]
    .find(button => button.textContent.trim() === 'i' && !button.disabled && isVisible(button));
  let dialog = getStats();
  if (!dialog) {
    if (gameDialogOpen()) return null;
    let info = getInfoButton();
    if (!info) {
      if (!openGameTab('Equipment')) return null;
      info = await waitFor(getInfoButton);
    }
    if (!info || gameDialogOpen()) return null;
    info.click();
    dialog = await waitFor(getStats);
    if (!dialog) return null;
  }
  const first = [...dialog.querySelectorAll('div')].find(node =>
    !node.childElementCount && node.textContent.trim() === 'Attack Bonuses');
  if (!first) return null;

  const stats = {};
  let group;
  for (const row of first.parentElement.children) {
    const heading = row.textContent.trim();
    if (Object.hasOwn(groups, heading)) { group = groups[heading]; continue; }
    if (!group || row.children.length !== 2) continue;
    const label = row.children[0].textContent.trim().replace(/:$/, '');
    const key = Object.hasOwn(group, label) ? group[label] :
      group === groups['Defence Bonuses'] && label === 'Dragon protection' ? label : null;
    if (!key) continue;
    const value = row.children[1].textContent.trim();
    if (value.length > 18 || Object.hasOwn(stats, key) || !/^[+-]?\d+(?:\.\d+)?(?:%| tiles?)?$/.test(value)) return null;
    stats[key] = value;
  }
  if (!bonusNames.every(name => Object.hasOwn(stats, name))) return null;

  const slots = [...dialog.querySelectorAll('button[type="button"].bg-cover')].filter(isVisible);
  const items = slots.length && slots.length <= 16 ? slots
    .filter(slot => slot.classList.contains('cursor-pointer'))
    .map(slot => {
      const name = slot.querySelector('img[alt]')?.alt.trim();
      return name && name.length <= 100 && !/^Item #?\d+$/i.test(name) ? name : null;
    }) : null;
  return { stats, items };
}

const equipmentScript = () => script(readEquipment, [groups, bonusNames]);
const inventoryScript = names => script(readInventory, [names]);

function script(reader, args) {
  return `(() => { if (location.origin !== ${JSON.stringify(gameOrigin)}) return null;
    ${isVisible}
    ${gameDialogOpen}
    ${openGameTab}
    ${waitFor}
    return (${reader})(...${JSON.stringify(args)});
  })()`;
}

function validEquipment(stats) {
  if (!stats || !bonusNames.every(name => Object.hasOwn(stats, name))) return false;
  return Object.entries(stats).every(([name, value]) => {
    if (!bonusNames.includes(name) && name !== 'Dragon protection') return false;
    if (typeof value !== 'string' || value.length > 18) return false;
    const suffix = name === 'Weapon range' ? ' tiles?' : ['Magic damage', 'Dragon protection'].includes(name) ? '%' : '';
    return new RegExp('^[+-]?\\d+(?:\\.\\d+)?' + suffix + '$').test(value);
  });
}

module.exports = { gameOrigin, equipmentScript, inventoryScript, validEquipment };
