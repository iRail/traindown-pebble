import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { fold, stationNames, stationTable, stationCsv } from '../scripts/build-stations.mjs';

const table = JSON.parse(readFileSync(new URL('../src/pkjs/station-names.json', import.meta.url), 'utf8'));
const names = table.rows.map(row => row[0]);

test('the embedded station list is sorted by folded name, which the watch relies on', () => {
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

test('the native watch parser sorts every language, preserves route keys and handles CSV escaping', async t => {
  const exec = promisify(execFile);
  const dir = await mkdtemp(path.join(os.tmpdir(), 'traindown-stations-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const binary = path.join(dir, 'stations');
  await exec(process.env.CC || 'cc', ['-std=c99', '-Wall', '-Wextra', '-Werror', '-I', 'src/c',
    'src/c/station-data.c', 'test/fixtures/station-data.c', '-o', binary]);
  for (const language of ['nl', 'fr', 'en', 'de', 'fr_FR', 'en-US', 'es']) {
    const column = Math.max(0, table.columns.indexOf(language.split(/[-_]/)[0]));
    const expected = table.rows.map(row => [row[0], row[column] || row[0]]).sort((a, b) => {
      const x = fold(a[1]), y = fold(b[1]);
      return x < y ? -1 : x > y ? 1 : a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0;
    });
    const { stdout } = await exec(binary, ['resources/stations.csv', language]);
    assert.deepEqual(stdout.trimEnd().split('\n').map(line => line.split('\t')), expected, language);
  }
  const csv = path.join(dir, 'quoted.csv');
  await writeFile(csv, 'name,fr\r\n"B, C","A ""B"""\r\nA,');
  assert.equal((await exec(binary, [csv, 'fr'])).stdout, 'A\tA\nB, C\tA "B"\n');
  await writeFile(csv, 'name,fr\nA,"unterminated');
  await assert.rejects(exec(binary, [csv, 'fr']));
  await writeFile(csv, 'name,fr\nA,B,Extra\n');
  await assert.rejects(exec(binary, [csv, 'fr']));
});
