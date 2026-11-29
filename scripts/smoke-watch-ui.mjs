// Opt-in native UI check. Feed a complete localized board, allow several
// redraws, then require another ACK: a native crash must fail this check.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile } from 'node:fs/promises';
import { setTimeout } from 'node:timers/promises';
import i18n from '../src/pkjs/i18n.js';
import stations from '../src/pkjs/station-names.js';

const exec = promisify(execFile);
const platform = process.argv[2] || 'flint';
if (!['flint', 'emery', 'chalk', 'gabbro'].includes(platform)) throw new Error('Unknown platform');
const keys = JSON.parse(await readFile('build/js/message_keys.json', 'utf8'));
async function command(...args) { return exec('pebble', args, { timeout: 30000 }); }
async function send(message) {
  const ints = [], strings = [];
  for (const [key, value] of Object.entries(message))
    (typeof value === 'number' ? ints : strings).push(`${keys[key]}=${value}`);
  await command('send-app-message', '--emulator', platform,
    ...(ints.length ? ['--int', ...ints] : []), ...(strings.length ? ['--string', ...strings] : []));
}
await command('install', '--emulator', platform, 'build/pebble.pbw');
for (const [index, language] of ['fr', 'nl', 'de', 'en'].entries()) {
  const route = { Network: 'be-sncb', From: 'Gent-Sint-Pieters', To: 'Brussel-Zuid', Language: language,
    FromLabel: stations.stationLabel('Gent-Sint-Pieters', language), ToLabel: stations.stationLabel('Brussel-Zuid', language) };
  const now = Math.floor(Date.now() / 1000), token = 1100 + index;
  await send({ Kind: 9, ...route });
  await send({ Kind: 1, Token: token, Count: 1, Updated: now, Freshness: 0, ...route });
  await send({ Kind: 2, Token: token, Index: 0, Departure: now + 620, Arrival: now + 2400,
    Delay: 240, Platform: '10a', Train: 'IC 123', Transfers: 0, Canceled: 0 });
  await send({ Kind: 3, Token: token });
  await setTimeout(6000);
  await send({ Kind: 0, Language: language, Loading: 1, Status: i18n.text('updatingStatus', language) });
  await command('screenshot', '--emulator', platform, '--no-open', `build/ui-${language}-${platform}.png`);
  await command('emu-button', '--emulator', platform, 'click', 'select');
  await send({ Kind: 4, Token: token, Index: 0, Count: 2 });
  const via = stations.stationLabel('Brussel-Noord', language);
  await send({ Kind: 5, Token: token, Index: 0, Leg: 0, From: route.FromLabel, To: via,
    Train: 'IC 123', Platform: '10a', ToPlatform: '3', Departure: now + 620, Arrival: now + 1800, Delay: 240 });
  await send({ Kind: 5, Token: token, Index: 0, Leg: 1, From: via, To: route.ToLabel,
    Train: 'IC 456', Platform: '5', ToPlatform: '7b', Departure: now + 1920, Arrival: now + 2400, Delay: 0 });
  await send({ Kind: 7, Token: token, Index: 0 });
  await setTimeout(1500);
  await command('emu-button', '--emulator', platform, 'click', 'down', '--repeat', '3');
  await command('screenshot', '--emulator', platform, '--no-open', `build/ui-detail-${language}-${platform}.png`);
  await command('emu-button', '--emulator', platform, 'click', 'back');
  console.log(`${platform}/${language}: board redraws and localized loading message acknowledged`);
}
