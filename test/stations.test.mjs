import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { fold, stationNames, stationTable, stationCsv, stationPack } from '../scripts/build-stations.mjs';

const table = JSON.parse(readFileSync(new URL('../src/pkjs/station-names.json', import.meta.url), 'utf8'));
const names = table.rows.map(row => row[0]);

test('the default station table has a deterministic folded order', () => {
  const keys = names.map(fold);
  assert.deepEqual(keys, [...keys].sort());
  assert.equal(new Set(names).size, names.length);
});

test('the default route and typical stations are in the list and fit the watch buffers', () => {
  for (const name of ['Gent-Sint-Pieters', 'Brussel-Zuid', 'Leuven', 'Luik-Guillemins']) assert.ok(names.includes(name), name);
  assert.ok(names.every((name) => Buffer.byteLength(name) <= 43));
  assert.ok(Buffer.byteLength(stationCsv(table)) < 65536);
});

test('folding drops accents the way the watch does', () => {
  assert.equal(fold('Liège'), 'liege');
  assert.equal(fold("'s Gravenbrakel"), "'s gravenbrakel");
});

test('stations the watch fonts cannot draw are skipped', () => {
  const { names: kept, skipped } = stationNames([{ name: 'Leuven' }, { name: 'Ville-Pommerœul' }]);
  assert.deepEqual(kept, ['Leuven']);
  assert.deepEqual(skipped, ['Ville-Pommerœul']);
});

test('the watch CSV and phone translation table stay in sync', () => {
  assert.equal(readFileSync('resources/stations.csv', 'utf8'), stationCsv(table));
  assert.deepEqual(table.columns, ['name', 'nl', 'fr', 'en', 'de']);
  for (const row of table.rows) {
    assert.equal(row.length, table.columns.length);
    for (const label of row) assert(Buffer.byteLength(label) < 44);
    for (const label of row.slice(1)) assert.notEqual(label, row[0]);
  }
});

test('generation joins translations by station ID and falls back for missing or unusable names', () => {
  const lists = {
    nl: [{ id: '1', name: 'Gent' }, { id: '2', name: 'Leuven' }],
    fr: [{ id: '2', name: 'Louvain' }, { id: '1', name: 'Gand' }],
    en: [{ id: '1', name: 'Ghent' }],
    de: [{ id: '2', name: 'x'.repeat(45) }]
  };
  const result = stationTable(lists).table;
  assert.deepEqual(result.rows, [['Gent', '', 'Gand', 'Ghent', ''], ['Leuven', '', 'Louvain', '', '']]);
  assert.equal(result.aliases.Ghent, 'Gent');
  assert.equal(stationCsv({ columns: ['name', 'fr'], rows: [['A, B', 'A "B"']] }), 'name,fr\n"A, B","A ""B"""\n');
});

test('the native watch index reads each system and language with bounded memory and stable route keys', async t => {
  const exec = promisify(execFile);
  const dir = await mkdtemp(path.join(os.tmpdir(), 'traindown-stations-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const binary = path.join(dir, 'stations');
  await exec(process.env.CC || 'cc', ['-std=c99', '-Wall', '-Wextra', '-Werror', '-I', 'src/c',
    'src/c/station-data.c', 'test/fixtures/station-data.c', '-o', binary]);
  const foreign = JSON.parse(readFileSync('src/pkjs/network-stations.json', 'utf8'));
  for (const [network, data] of Object.entries({ 'be-sncb': table, ...foreign })) {
    const stem = network === 'be-sncb' ? 'resources/stations' : `resources/stations-${network}`;
    assert.equal(readFileSync(`${stem}.csv`, 'utf8'), stationCsv(data));
    assert.deepEqual(readFileSync(`${stem}.bin`), stationPack(data));
    for (const language of ['nl', 'fr', 'en', 'de', 'fr_FR', 'en-US', 'es']) {
      const column = Math.max(0, data.columns.indexOf(language.split(/[-_]/)[0]));
      const expected = data.rows.map(row => [row[0], row[column] || row[0]]).sort((a, b) => {
        const x = fold(a[1]), y = fold(b[1]);
        return x < y ? -1 : x > y ? 1 : a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0;
      });
      const { stdout } = await exec(binary, [`${stem}.bin`, language]);
      assert.deepEqual(stdout.trimEnd().split('\n').map(line => line.split('\t')), expected, `${network}/${language}`);
    }
  }
  const malformed = path.join(dir, 'broken.bin');
  await writeFile(malformed, Buffer.from('TDS1'));
  await assert.rejects(exec(binary, [malformed, 'fr']));
  const corrupt = Buffer.from(stationPack(table));
  corrupt.writeUInt32LE(corrupt.length + 1, 8);
  await writeFile(malformed, corrupt);
  await assert.rejects(exec(binary, [malformed, 'es']));
  // Every read in the fixture is capped at 220 bytes, even for the >100 KB
  // French resource; no list-sized allocation is needed on the watch.
  const total = ['resources/stations.bin', ...Object.keys(foreign).map(id => `resources/stations-${id}.bin`)]
    .reduce((sum, file) => sum + readFileSync(file).length, 0);
  assert(total < 240 * 1024, 'Leave room for the menu icon in the 256 KB resource limit');
});
