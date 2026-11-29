import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import os from 'node:os';
import path from 'node:path';
import { translationArtifacts } from '../scripts/build-translations.mjs';
import i18n from '../src/pkjs/i18n.js';
import { createTransport } from '../src/pkjs/transport.js';
import { normalizeConnection } from '../src/pkjs/journeys.mjs';

test('all four UI catalogs are complete and their native resources match the shared translations', async () => {
  for (const [file, bytes] of Object.entries(await translationArtifacts())) assert.deepEqual(await readFile(file), bytes, file);
  assert.equal(i18n.text('saveConfiguration', 'en'), 'Save configuration');
  assert.equal(i18n.translate('Cannot load trains; check internet', 'fr'), 'Trains indisponibles ; vérifier internet');
  assert.equal(i18n.translate('Provider-specific diagnostic', 'fr'), 'Provider-specific diagnostic');
  for (const catalog of Object.values(i18n.catalogs)) assert(Buffer.byteLength(catalog.tripUnavailableRefresh) <= 63);
});

test('Dutch platform strings reach the board and overview unchanged when supplied by the planner', () => {
  const station = name => ({ name });
  const data = { departure: '2026-11-29T13:00:00Z', arrival: '2026-11-29T13:30:00Z', legs: [{ type: 'ride',
    from: { station: station('Amsterdam Centraal'), time: '2026-11-29T13:00:00Z', platform: '10a' },
    to: { station: station('Utrecht Centraal'), time: '2026-11-29T13:30:00Z', platform: '7b' }, stops: [] }] };
  const journey = normalizeConnection(data, 'de');
  assert.equal(journey.platform, '10a');
  assert.equal(journey.legs[0].toPlatform, '7b');
  assert.equal(journey.train, 'Zug');
  const messages = [], values = new Map();
  const transport = createTransport({
    storage: { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) },
    send: (message, ok) => { messages.push(message); ok(); },
    request: (route, done) => done(null, { updated: 1, journeys: [journey] })
  });
  transport.configure({ network: 'nl-rail', from: 'Amsterdam Centraal', to: 'Utrecht Centraal', language: 'de' });
  transport.refresh(false);
  const board = messages.find(message => message.Kind === 1);
  assert.equal(messages.find(message => message.Kind === 2).Platform, '10a');
  transport.details(board.Token, 0);
  const leg = messages.find(message => message.Kind === 5);
  assert.equal(leg.Platform, '10a');
  assert.equal(leg.ToPlatform, '7b');
});

test('the native catalog loads accents and formatted labels for each language and rejects truncated data', async t => {
  const exec = promisify(execFile);
  const directory = await mkdtemp(path.join(os.tmpdir(), 'traindown-ui-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const binary = path.join(directory, 'ui');
  await exec(process.env.CC || 'cc', ['-std=c99', '-Wall', '-Wextra', '-Werror', '-I', 'src/c',
    'src/c/ui-catalog.c', 'test/fixtures/ui-catalog.c', '-o', binary]);
  for (const language of ['en', 'nl', 'fr', 'de']) {
    const texts = i18n.catalogs[language];
    assert.equal((await exec(binary, [`resources/ui-${language}.bin`])).stdout,
      `${texts.departsIn}\n${texts.platform.replace('%s', '10a')}\n${texts.saveConfiguration}\n`);
  }
  const broken = path.join(directory, 'broken.bin');
  await writeFile(broken, (await readFile('resources/ui-fr.bin')).subarray(0, -1));
  await assert.rejects(exec(binary, [broken]));
});

test('localized status uses an explicit loading flag and language changes reach the watch before replanning finishes', () => {
  const values = new Map(), messages = [], requests = [];
  const transport = createTransport({
    storage: { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) },
    send: (message, ok) => { messages.push(message); ok(); },
    request: (route, done) => requests.push({ route, done })
  });
  transport.configure({ from: 'Leuven', to: 'Brussel-Zuid', language: 'fr' });
  transport.refresh(false);
  assert.equal(messages[0].Status, 'Mise à jour...');
  assert.equal(messages[0].Loading, 1);
  assert.equal(messages[0].Language, 'fr');
  requests[0].done(null, { updated: 1, journeys: [] });
  messages.length = 0;
  transport.configure({ from: 'Leuven', to: 'Brussel-Zuid', language: 'de' });
  transport.refresh(false);
  assert.equal(messages.find(message => message.Kind === 9).Language, 'de');
  requests[1].done(new Error('Cannot load trains; check internet'));
  assert.equal(messages.at(-1).Status, 'Züge nicht geladen; Internet prüfen');
  assert.equal(messages.at(-1).Loading, 0);
});
