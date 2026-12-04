'use strict';

const { randomUUID } = require('node:crypto');
const { O_NONBLOCK, O_RDONLY } = require('node:fs').constants;
const { open, rename, unlink } = require('node:fs/promises');
const { basename, dirname, join } = require('node:path');
const { LIMIT } = require('./model.js');
const { validEquipment } = require('./readers.cjs');

const FORMAT = 'sankoquest-desktop-backup';
const MAX_BYTES = 64 * 1024;
const integer = (value, max) => Number.isInteger(value) && value >= 1 && value <= max;
const label = (value, max) => typeof value === 'string' && value === value.trim() &&
  value.length > 0 && value.length <= max && !/[\u0000-\u001f\u007f\u0085\u2028\u2029]/u.test(value);
const bounded = (items, max, valid, key) => Array.isArray(items) && items.length <= max &&
  items.every(valid) && new Set(items.map(key)).size === items.length;

function backupData(data) {
  if (!data || !bounded(data.timers, 12, timer =>
    typeof timer?.id === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(timer.id) &&
    label(timer.name, 32) && Array.isArray(timer.samples) && timer.samples.length <= 5 &&
    timer.samples.every(seconds => integer(seconds, LIMIT)) &&
    (timer.estimate === null || integer(timer.estimate, LIMIT)), timer => timer.id)) return null;
  if (!bounded(data.baselines, 5, baseline => label(baseline?.name, 32) &&
    validEquipment(baseline.stats), baseline => baseline.name.toLowerCase())) return null;
  if (!bounded(data.targets, 8, target => label(target?.name, 60) &&
    integer(target.target, 100000), target => target.name.toLowerCase())) return null;

  return {
    timers: data.timers.map(({ id, name, samples, estimate }) => ({ id, name, samples, estimate, startedAt: null })),
    baselines: data.baselines.map(({ name, stats }) => ({ name, stats })),
    targets: data.targets.map(({ name, target }) => ({ name, target })),
    selected: data.baselines.some(baseline => baseline.name === data.selected) ? data.selected : '',
  };
}

async function writeBackup(path, data) {
  const temporary = join(dirname(path), '.' + basename(path) + '.' + randomUUID());
  const file = await open(temporary, 'wx', 0o600);
  try {
    const contents = JSON.stringify({ format: FORMAT, version: 1, data }, null, 2) + '\n';
    try { await file.writeFile(contents); } finally { await file.close(); }
    await rename(temporary, path);
  } finally {
    await unlink(temporary).catch(() => {});
  }
}

async function readBackup(path) {
  const file = await open(path, O_RDONLY | O_NONBLOCK);
  try {
    const stats = await file.stat();
    if (!stats.isFile() || stats.size > MAX_BYTES) return null;
    const buffer = Buffer.alloc(MAX_BYTES + 1);
    let length = 0;
    while (length < buffer.length) {
      const { bytesRead } = await file.read(buffer, length, buffer.length - length);
      if (bytesRead === 0) break;
      length += bytesRead;
    }
    if (length > MAX_BYTES) return null;
    let parsed;
    try { parsed = JSON.parse(buffer.toString('utf8', 0, length)); } catch { return null; }
    return parsed?.format === FORMAT && parsed.version === 1 ? backupData(parsed.data) : null;
  } finally {
    await file.close();
  }
}

module.exports = { backupData, readBackup, writeBackup };
