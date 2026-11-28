import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { tableFromIPC } from 'apache-arrow';
import bindings from 'gtfs-realtime-bindings';
import { strToU8, zipSync } from 'fflate';
import { buildSite, checkRealtime, download, validateRegistry } from '../build.mjs';
import { activeServiceIds, extractGtfs, isRail, localDate } from '../gtfs.mjs';
import { readJson, releasePath, validateRelease } from '../release.mjs';

const NOW = '2026-11-28T00:00:00Z';
const NETWORK = {
  id: 'test-rail', sourceId: 'test.rail', name: 'Test railway', country: 'BE', timeZone: 'Europe/Brussels',
  gtfs: 'https://example.org/rail.zip', tripUpdates: 'https://example.org/updates.pb',
  documentation: 'https://example.org/data', license: 'https://creativecommons.org/licenses/by/4.0/', rights: 'Test operator',
};
const EXTERNAL = { id: 'be-sncb', name: 'SNCB/NMBS', country: 'BE', manifest: 'https://irail.github.io/iRail-cdn/manifest.jsonld', documentation: 'https://github.com/iRail/iRail-cdn' };
const registry = networks => ({ identityBase: 'https://example.org/id', networks });

function fixtureZip() {
  const files = {
    'agency.txt': 'agency_id,agency_name,agency_url,agency_timezone\nrail,Test Rail,https://example.org,Europe/Brussels\n',
    'routes.txt': 'route_id,agency_id,route_short_name,route_type\nrail-route,rail,R,2\nbus-route,rail,B,3\n',
    'trips.txt': 'route_id,service_id,trip_id,trip_headsign\nrail-route,daily,day,Central\nrail-route,daily,overnight,Central\nrail-route,daily,edge,Central\nbus-route,daily,bus,Bus Stop\n',
    'stops.txt': '\uFEFFstop_id,stop_name,stop_lat,stop_lon,location_type,parent_station\nstation-A,"Zürich, Central",50.0,4.0,1,\nA:1,Zürich Platform,50.0,4.0,0,station-A\nstation-B,Beta,50.1,4.1,1,\nB:2,Beta Platform,50.1,4.1,0,station-B\nbus-stop,Bus Stop,50.2,4.2,0,\n',
    'stop_times.txt': 'trip_id,arrival_time,departure_time,stop_id,stop_sequence\nday,10:00:00,10:00:00,A:1,0\nday,10:20:00,10:20:00,B:2,1\novernight,25:30:00,25:30:00,A:1,0\novernight,25:50:00,25:50:00,B:2,1\nedge,01:00:00,01:00:00,A:1,0\nedge,01:10:00,01:10:00,B:2,1\nbus,08:00:00,08:00:00,A:1,0\nbus,08:20:00,08:20:00,bus-stop,1\n',
    'calendar.txt': 'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\ndaily,1,1,1,1,1,1,1,20260101,20261231\n',
    'calendar_dates.txt': 'service_id,date,exception_type\n',
    'transfers.txt': 'from_stop_id,to_stop_id,transfer_type,min_transfer_time\nstation-A,A:1,2,120\nA:1,bus-stop,2,60\n',
    // Bus-only unsupported features must not prevent a rail export.
    'frequencies.txt': 'trip_id,start_time,end_time,headway_secs\nbus,07:00:00,08:00:00,600\n',
    'pathways.txt': 'pathway_id,from_stop_id,to_stop_id,pathway_mode,is_bidirectional\nbus-path,bus-stop,bus-stop,1,1\n',
  };
  return zipSync(Object.fromEntries(Object.entries(files).map(([name, value]) => [`feed/${name}`, strToU8(value)])), { level: 0 });
}

function realtime(tripId = 'day') {
  return bindings.transit_realtime.FeedMessage.encode({
    header: { gtfsRealtimeVersion: '2.0', timestamp: Date.parse(NOW) / 1000 },
    entity: [{ id: 'update', tripUpdate: { trip: { tripId, startDate: '20261128' },
      stopTimeUpdate: [{ stopId: 'A:1', stopSequence: 0, departure: { delay: 60 } }] } }],
  }).finish();
}

test('registry accepts only public feeds with unique IDs and explicit attribution', async () => {
  const current = await readJson(new URL('../../../datasets/networks.json', import.meta.url));
  validateRegistry(current);
  assert.throws(() => validateRegistry(registry([NETWORK, NETWORK])), /duplicate network/);
  assert.throws(() => validateRegistry(registry([{ ...NETWORK, headers: { Authorization: 'key' } }])), /Authenticated/);
  assert.throws(() => validateRegistry(registry([{ ...NETWORK, tripUpdates: 'https://example.org/live?api_key=secret' }])), /public HTTPS/);
  assert.equal(isRail('2'), true);
  assert.equal(isRail('106'), true);
  assert.equal(isRail('3'), false);
  assert.equal(isRail('401'), false);
});

test('service calendars apply removed days and exception-only services', () => {
  const calendar = [{ service_id: 'weekly', start_date: '20261101', end_date: '20261130', saturday: '1' }];
  const exceptions = [{ service_id: 'weekly', date: '20261128', exception_type: '2' },
    { service_id: 'extra', date: '20261128', exception_type: '1' }];
  assert.deepEqual([...activeServiceIds(calendar, exceptions, '20261128', '20261129')], ['extra']);
  assert.equal(localDate(new Date('2026-03-28T23:30:00Z'), 'Europe/Brussels'), '20260329');
  assert.equal(localDate(new Date('2026-10-24T22:30:00Z'), 'Europe/Brussels'), '20261025');
});

test('archive extraction rejects traversal and duplicate GTFS members', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'traindown-zip-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  for (const [name, files, pattern] of [
    ['traversal', { '../agency.txt': strToU8('bad') }, /Unsafe/],
    ['duplicate', { 'one/agency.txt': strToU8('a'), 'two/agency.txt': strToU8('b') }, /Duplicate/],
  ]) {
    const archive = path.join(directory, `${name}.zip`);
    await writeFile(archive, zipSync(files));
    await assert.rejects(extractGtfs(archive, path.join(directory, name)), pattern);
  }
});

test('realtime validation detects incompatible static feeds', () => {
  assert.equal(checkRealtime(realtime(), new Set(['day'])).matched, 1);
  assert.throws(() => checkRealtime(realtime('different-release'), new Set(['day'])), /do not match/);
  assert.throws(() => checkRealtime(Buffer.from('<html>error</html>'), new Set(['day'])));
});

test('downloader requests gzip and streams a bounded response', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'traindown-fetch-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = path.join(directory, 'download.zip');
  await download('https://example.org/feed', file, { fetcher: async (url, options) => {
    assert.equal(options.headers['Accept-Encoding'], 'gzip');
    assert(options.signal);
    return new Response('GTFS fixture');
  } });
  assert.equal(await readFile(file, 'utf8'), 'GTFS fixture');
  await assert.rejects(download('https://example.org/feed', file, { maxBytes: 3,
    fetcher: async () => new Response('oversized') }), /exceeds/);
  assert(!(await readdir(directory)).some(name => name.endsWith('.part')));
});

test('real gtfs2lc conversion publishes only 48 hours, preserves overnight trips, and recovers from failed refreshes', { timeout: 60000 }, async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'traindown-publisher-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const archives = path.join(directory, 'archives'), realtimeDir = path.join(directory, 'rt');
  await mkdir(archives); await mkdir(realtimeDir);
  const archive = path.join(archives, `${NETWORK.id}.zip`);
  const bytes = fixtureZip();
  await writeFile(archive, bytes);
  await writeFile(path.join(realtimeDir, `${NETWORK.id}.pb`), realtime());
  const missing = { ...NETWORK, id: 'missing-rail', sourceId: 'test.missing' };
  const out = path.join(directory, 'first-site');
  const settings = { registry: registry([EXTERNAL, NETWORK, missing]), baseUrl: 'https://example.org/custom/project/',
    now: NOW, archives, realtimeDir };
  const result = await buildSite({ ...settings, out, work: path.join(directory, 'first-work') });
  assert.deepEqual(result.networks.map(network => network.status), ['external', 'ready', 'unavailable']);
  assert.equal(result.networks[0].manifest, EXTERNAL.manifest);
  assert.equal(result.windowEnd, '2026-11-30T00:00:00.000Z');
  assert.deepEqual(await readFile(archive), Buffer.from(bytes), 'the source archive stays unchanged');
  const prefix = '/custom/project/test-rail';
  const networkDirectory = path.join(out, NETWORK.id);
  const report = await validateRelease(networkDirectory, prefix, { windowStart: new Date(NOW), windowEnd: new Date(result.windowEnd) });
  assert.equal(report.routes, 1);
  assert.equal(report.stops, 4);
  assert.equal(report.trips, 3);
  assert.equal(report.transfers, 1);
  assert.equal(report.connections, 6);
  const sources = await readJson(path.join(out, 'sources.json'));
  assert.deepEqual(sources.sources.map(source => source.id), ['be-sncb', 'test-rail']);
  assert(!await statExists(path.join(out, 'be-sncb')), 'Belgium is linked rather than copied');
  const stationList = await readJson(releasePath(networkDirectory, result.networks[1].stations, prefix));
  assert.deepEqual(stationList.stations.map(station => station.name), ['Beta', 'Zürich, Central']);
  assert(stationList.stations.every(station => station.id.startsWith('https://example.org/id/test.rail/stops/')));
  let hasPreviousDay = false, atStart = false;
  for (const page of report.manifest.connections.pages) {
    const table = tableFromIPC(await readFile(releasePath(networkDirectory, page['@id'], prefix)));
    for (const row of table) {
      if (row.serviceDate === 20261127) hasPreviousDay = true;
      if (page.epochSeconds + row.departureTimeOffset === Date.parse(NOW) / 1000) atStart = true;
    }
  }
  assert(hasPreviousDay, 'an overnight train from the previous service day survives');
  assert(atStart, 'the start boundary is inclusive');
  assert.equal(report.manifest.realtime[0].stopTemplate, 'https://example.org/id/test.rail/stops/{stop_id}');

  const updatedOut = path.join(directory, 'updated-site');
  const updated = await buildSite({ ...settings, now: '2026-11-29T00:00:00Z', previous: out,
    out: updatedOut, work: path.join(directory, 'updated-work') });
  assert.equal(updated.networks[1].status, 'ready');
  assert.notEqual(updated.networks[1].releaseId, result.networks[1].releaseId);
  assert.equal((await readdir(path.join(updatedOut, NETWORK.id, 'releases'))).length, 2, 'one preceding unexpired release survives');

  // A failed update uses an unexpired, validated snapshot without relabelling it fresh.
  const retained = await buildSite({ ...settings, now: '2026-11-29T00:00:00Z', archives: path.join(directory, 'missing-archives'),
    previous: out, out: path.join(directory, 'retained-site'), work: path.join(directory, 'retained-work') });
  assert.equal(retained.networks[1].status, 'retained');
  assert.equal(retained.networks[1].releaseId, result.networks[1].releaseId);
  assert.equal(retained.networks[1].generatedAt, result.networks[1].generatedAt);
  assert.equal(retained.networks[1].coverageEnd, result.networks[1].coverageEnd);
  await assert.rejects(buildSite({ ...settings, now: '2026-12-01T00:00:00Z', archives: path.join(directory, 'missing-archives'),
    previous: out, out: path.join(directory, 'expired-site'), work: path.join(directory, 'expired-work') }), /No usable generated datasets/);
  await assert.rejects(buildSite({ ...settings, out: directory, work: path.join(directory, 'nested-work') }), /overlap|contain input/);
});

test('48-hour exports keep exact UTC bounds across both daylight-saving transitions', { timeout: 60000 }, async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'traindown-dst-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const archives = path.join(directory, 'archives'), realtimeDir = path.join(directory, 'rt');
  await mkdir(archives); await mkdir(realtimeDir);
  await writeFile(path.join(archives, `${NETWORK.id}.zip`), fixtureZip());
  await writeFile(path.join(realtimeDir, `${NETWORK.id}.pb`), realtime());
  for (const [name, now] of [['spring', '2026-03-28T23:00:00Z'], ['autumn', '2026-10-24T22:00:00Z']]) {
    const out = path.join(directory, `${name}-site`);
    const result = await buildSite({ registry: registry([NETWORK]), baseUrl: 'https://example.org/project/', now, archives, realtimeDir,
      out, work: path.join(directory, `${name}-work`) });
    assert.equal(Date.parse(result.windowEnd) - Date.parse(result.windowStart), 48 * 3600000);
    await validateRelease(path.join(out, NETWORK.id), '/project/test-rail', {
      windowStart: new Date(result.windowStart), windowEnd: new Date(result.windowEnd),
    });
    assert(result.networks[0].counts.connections > 0);
  }
});

async function statExists(file) {
  try { await readFile(path.join(file, 'manifest.jsonld')); return true; } catch (error) { if (error.code === 'ENOENT') return false; throw error; }
}
