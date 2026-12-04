'use strict';

(() => {
const LIMIT = 86400;
const presets = ['Oasis snail', 'Frost Wight', 'Rime Colossus', 'Yeti', 'Plasma Spider'];
function duration(seconds) {
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}
function median(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  return Math.round((sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2);
}
function switchTimer(timer, now) {
  if (timer.startedAt == null) return { ...timer, startedAt: now, previousMeasurement: null };
  const reading = Math.round((now - timer.startedAt) / 1000);
  if (reading < 1 || reading > LIMIT) return { ...timer, startedAt: null };
  const samples = [...timer.samples, reading].slice(-5);
  const previousMeasurement = { samples: timer.samples, estimate: timer.estimate };
  return { ...timer, startedAt: null, samples, estimate: median(samples), previousMeasurement };
}
function timerStatus(timer, now) {
  if (timer.startedAt == null) return timer.estimate ? 'Estimate ' + duration(timer.estimate) : 'Ready to measure';
  const elapsed = Math.max(0, (now - timer.startedAt) / 1000);
  if (!timer.estimate) return 'Measuring ' + duration(Math.floor(elapsed));
  return elapsed < timer.estimate ? duration(Math.ceil(timer.estimate - elapsed)) : 'Check spawn';
}
function compareEquipment(latest, baseline) {
  return [...new Set([...Object.keys(latest ?? {}), ...Object.keys(baseline ?? {})])].sort().map(name => {
    const first = latest && (latest[name] ?? '0%');
    const second = baseline && (baseline[name] ?? '0%');
    const delta = first && second ? Number((parseFloat(first) - parseFloat(second)).toFixed(6)) : null;
    const unit = name === 'Weapon range' ? ' tiles' : name === 'Magic damage' || name === 'Dragon protection' ? ' pp' : '';
    return [name, first ?? '—', second ?? '—', delta == null ? '—' : (delta > 0 ? '+' : '') + delta + unit];
  });
}
function shortage(target, reading) {
  if (!reading) return '—';
  const remaining = target - reading.count;
  if (remaining <= 0) return 'Ready';
  return (reading.minimum ? 'Up to ' : '') + remaining.toLocaleString();
}
const model = { LIMIT, presets, duration, switchTimer, timerStatus, compareEquipment, shortage };
if (typeof module === 'object') module.exports = model;
else globalThis.sankoModel = model;

})();
