// Builds the multilingual CSV embedded in the watch and the matching phone lookup.
//
// The names come from @irail/planner's stations() (the iRail CDN's station
// table). Dutch names remain stable route keys; language columns contain only
// labels that differ. Usage (needs internet): node scripts/build-stations.mjs
//
// Rows are sorted by the default name. The binary pack includes a sorted index
// for each language, so typed prefixes always match contiguous ranges.
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createPlanner } from '@irail/planner';
import languages from '../src/pkjs/language.js';
import networks from '../src/pkjs/networks.js';

const DATA_URL = 'https://irail.github.io/iRail-cdn/manifest.jsonld';

// Must match station_fold_next() in src/c/station-data.c: ASCII letters lower-cased and each
// Latin-1 letter (U+00C0..U+00FF) reduced to a base letter.
const LATIN1_BASE = 'aaaaaaaceeeeiiiidnoooooxouuuuyts';
export function fold(name) {
  return [...name].map((char) => {
    const code = char.charCodeAt(0);
    if (code >= 0xc0 && code <= 0xff) return LATIN1_BASE[(code - 0xc0) & 31];
    return char >= 'A' && char <= 'Z' ? char.toLowerCase() : char;
  }).join('');
}

// Names the watch can store and draw: printable ASCII and Latin-1 letters.
const SUPPORTED = /^[\x20-\x7eÀ-ÿ]{1,40}$/;

export function stationNames(stations) {
  const names = new Set();
  const skipped = [];
  for (const station of stations) {
    const name = String(station.name).trim();
    if (SUPPORTED.test(name) && Buffer.byteLength(name) < 44) names.add(name); else skipped.push(name);
  }
  const keyed = [...names].map((name) => ({ name, key: fold(name) }));
  keyed.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : a.name < b.name ? -1 : 1));
  return { names: keyed.map((entry) => entry.name), skipped };
}

export function stationTable(lists) {
  const { names, skipped } = stationNames(lists.nl);
  const kept = new Set(names);
  const columns = ['name', ...languages.LANGUAGES];
  const localized = Object.fromEntries(languages.LANGUAGES.map(language =>
    [language, new Map(lists[language].map(station => [station.id, station]))]));
  const defaults = new Map(lists.nl.filter(station => kept.has(station.name)).map(station => [station.name, station]));
  const aliases = {};
  const addAlias = (label, name) => {
    if (Object.hasOwn(aliases, label) && aliases[label] !== name) aliases[label] = null;
    else aliases[label] = name;
  };
  const rows = names.map(name => {
    const station = defaults.get(name);
    const values = languages.LANGUAGES.map(language => {
      const label = localized[language].get(station.id)?.name || name;
      if (label !== name) addAlias(label, name);
      return label !== name && SUPPORTED.test(label) && Buffer.byteLength(label) < 44 ? label : '';
    });
    if (station.standardName && station.standardName !== name) addAlias(station.standardName, name);
    return [name, ...values];
  });
  return { table: { columns, rows, aliases: Object.fromEntries(Object.entries(aliases).filter(([, name]) => name)) }, skipped };
}

export function stationCsv(table) {
  const field = value => /[,"\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
  return [table.columns, ...table.rows].map(row => row.map(field).join(',')).join('\n') + '\n';
}

// Five sorted offset indexes followed by NUL-terminated CSV fields. The watch
// reads one record at a time instead of allocating France's complete list.
export function stationPack(table) {
  const count = table.rows.length, columns = table.columns.length;
  if (count > 65535 || columns !== 5) throw new Error('Invalid station table');
  const header = Buffer.alloc(8 + count * columns * 4);
  header.write('TDS1'); header.writeUInt16LE(count, 4); header[6] = columns;
  const records = table.rows.map(row => Buffer.from(row.join('\0') + '\0'));
  let offset = header.length;
  const offsets = records.map(record => { const start = offset; offset += record.length; return start; });
  for (let language = 0; language < columns; language++) {
    const sorted = table.rows.map((row, index) => ({ index, key: fold(row[language] || row[0]), name: row[0] }));
    sorted.sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    sorted.forEach((entry, index) => header.writeUInt32LE(offsets[entry.index], 8 + (language * count + index) * 4));
  }
  return Buffer.concat([header, ...records]);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const planner = createPlanner({ dataUrl: DATA_URL });
  await planner.init(undefined, { realtime: false });
  const lists = Object.fromEntries(await Promise.all(languages.LANGUAGES.map(async language =>
    [language, await planner.stations({ language })])));
  const { table, skipped } = stationTable(lists);
  const csv = stationCsv(table);
  if (Buffer.byteLength(csv) >= 65536) throw new Error('Station CSV exceeds the watch offset range');
  await writeFile('resources/stations.csv', csv, 'utf8');
  await writeFile('resources/stations.bin', stationPack(table));
  await writeFile('src/pkjs/station-names.json', JSON.stringify(table) + '\n', 'utf8');
  console.log(`Wrote ${table.rows.length} stations in ${languages.LANGUAGES.length} languages (${Buffer.byteLength(csv)} CSV bytes); skipped ${skipped.length}: ${skipped.join(', ')}`);
  const otherTables = {};
  for (const network of networks.NETWORKS.filter(network => network.id !== networks.DEFAULT_NETWORK)) {
    const other = createPlanner({ dataUrl: network.manifest });
    await other.init(undefined, { realtime: false });
    const list = await other.stations({ language: 'en' });
    const { names, skipped } = stationNames(list);
    const otherTable = { columns: table.columns, rows: names.map(name => [name, '', '', '', '']), aliases: {} };
    otherTables[network.id] = otherTable;
    await writeFile(`resources/stations-${network.id}.csv`, stationCsv(otherTable));
    await writeFile(`resources/stations-${network.id}.bin`, stationPack(otherTable));
    console.log(`Wrote ${network.id}: ${names.length} stations; skipped ${skipped.length}: ${skipped.join(', ')}`);
  }
  await writeFile('src/pkjs/network-stations.json', JSON.stringify(otherTables) + '\n');
  process.exit(0); // the planner keeps worker threads alive
}
