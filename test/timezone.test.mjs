import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { normalizeConnection } from '../src/pkjs/journeys.mjs';
import { createTransport } from '../src/pkjs/transport.js';

const exec = promisify(execFile);
const cases = [
  { name: 'Finnish winter time with a delay', scheduled: '2026-11-28T12:00:00+02:00', delay: 120,
    now: '2026-11-28T09:50:00Z', countdown: '12m 0s',
    clocks: { UTC: '10:02', 'Europe/Brussels': '11:02', 'Europe/Helsinki': '12:02', 'America/New_York': '05:02' } },
  { name: 'Finnish service after local midnight', scheduled: '2026-11-28T00:15:00+02:00', delay: 0,
    now: '2026-11-27T22:00:00Z', countdown: '15m 0s',
    clocks: { UTC: '22:15', 'Europe/Brussels': '23:15', 'Europe/Helsinki': '00:15', 'America/New_York': '17:15' } },
  { name: 'a delay crossing the spring daylight-saving change', scheduled: '2026-03-29T02:50:00+02:00', delay: 1200,
    now: '2026-03-29T00:40:00Z', countdown: '30m 0s',
    clocks: { UTC: '01:10', 'Europe/Brussels': '03:10', 'Europe/Helsinki': '04:10', 'America/New_York': '21:10' } },
  { name: 'the first occurrence of an autumn clock time', scheduled: '2026-10-25T03:30:00+03:00', delay: 0,
    now: '2026-10-25T00:00:00Z', countdown: '30m 0s',
    clocks: { UTC: '00:30', 'Europe/Brussels': '02:30', 'Europe/Helsinki': '03:30', 'America/New_York': '20:30' } },
  { name: 'the second occurrence of the same autumn clock time', scheduled: '2026-10-25T03:30:00+02:00', delay: 0,
    now: '2026-10-25T00:00:00Z', countdown: '1h 30m 0s',
    clocks: { UTC: '01:30', 'Europe/Brussels': '02:30', 'Europe/Helsinki': '03:30', 'America/New_York': '21:30' } },
];

test('UTC timestamps survive phone messages and the watch formats its own timezone across midnight and DST', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'traindown-timezone-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const binary = path.join(directory, 'time-format');
  await exec(process.env.CC || 'cc', ['-std=c99', '-Wall', '-Wextra', '-Werror', '-I', 'src/c', 'test/fixtures/time-format.c', '-o', binary]);
  for (const [index, example] of cases.entries()) {
    const departure = new Date(example.scheduled);
    const arrival = new Date(departure.getTime() + 1800000);
    const normalized = normalizeConnection({ departure, arrival, departureDelay: example.delay, arrivalDelay: example.delay,
      legs: [{ type: 'ride', vehicle: { name: 'IC 7' }, from: { station: { name: 'Helsinki' }, time: departure, delay: example.delay },
        to: { station: { name: 'Tampere' }, time: arrival, delay: example.delay },
        stops: [{ station: { name: 'Pasila' }, departure: new Date(departure.getTime() + 300000), departureDelay: example.delay }] }] });
    const messages = [];
    const values = new Map();
    const transport = createTransport({
      storage: { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) },
      send: (message, ok) => { messages.push(message); ok(); },
      request: (route, done) => done(null, { ...route, updated: Date.parse(example.now) / 1000, journeys: [normalized] })
    });
    const language = ['nl', 'fr', 'en', 'de'][index % 4];
    transport.configure({ from: 'Helsinki', to: 'Tampere', language });
    transport.refresh(false);
    const board = messages.find(message => message.Kind === 1);
    assert.equal(board.Language, language);
    const row = messages.find(message => message.Kind === 2);
    transport.details(board.Token, 0);
    const leg = messages.find(message => message.Kind === 5);
    const intermediate = messages.find(message => message.Kind === 6);
    assert.equal(row.Departure, departure.getTime() / 1000 + example.delay, example.name);
    assert.equal(leg.Departure, row.Departure);
    assert.equal(leg.Arrival, row.Arrival);
    assert(intermediate.Stops.startsWith(`${row.Departure + 300} `));
    for (const [zone, clock] of Object.entries(example.clocks)) {
      const { stdout } = await exec(binary, [String(row.Departure), String(Date.parse(example.now) / 1000)], { env: { ...process.env, TZ: zone } });
      assert.equal(stdout, `${clock}\n${example.countdown}\n`, `${example.name}, watch timezone ${zone}`);
    }
  }
});
