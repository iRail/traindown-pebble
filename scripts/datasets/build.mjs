import { spawn } from 'node:child_process';
import { appendFile, cp, mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { parseArgs } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';
import bindings from 'gtfs-realtime-bindings';
import { extractGtfs, prepareRailGtfs } from './gtfs.mjs';
import { readJson, releasePath, sha256File, trimRelease, validateRelease, writeJson, writeStations } from './release.mjs';

const require = createRequire(import.meta.url);
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const converter = require('gtfs2lc/package.json');
const CONVERTER_CLI = path.join(path.dirname(require.resolve('gtfs2lc/package.json')), 'bin/gtfs2lc.js');
const USER_AGENT = 'Traindown datasets (+https://github.com/iRail/traindown-pebble)';
const HOURS = 48;

export function validateRegistry(registry) {
  const ids = new Set(), sources = new Set();
  const https = value => {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || [...url.searchParams.keys()].some(key => /key|token|secret/i.test(key))) {
      throw new Error(`Only public HTTPS endpoints are supported: ${value}`);
    }
  };
  https(registry.identityBase);
  if (!Array.isArray(registry.networks) || !registry.networks.length) throw new Error('Empty network registry');
  for (const network of registry.networks) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(network.id) || ids.has(network.id)) throw new Error(`Invalid or duplicate network ID: ${network.id}`);
    ids.add(network.id);
    if (!network.name || !/^[A-Z]{2}$/.test(network.country)) throw new Error(`Missing name or country: ${network.id}`);
    https(network.documentation);
    if (network.manifest) { https(network.manifest); continue; }
    if (!/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/.test(network.sourceId) || sources.has(network.sourceId)) throw new Error(`Invalid or duplicate source ID: ${network.sourceId}`);
    sources.add(network.sourceId);
    new Intl.DateTimeFormat('en', { timeZone: network.timeZone });
    for (const key of ['gtfs', 'tripUpdates', 'license']) https(network[key]);
    if (!network.rights) throw new Error(`Missing attribution: ${network.id}`);
    for (const header of Object.keys(network.headers ?? {})) {
      if (!['digitraffic-user', 'user-agent', 'accept', 'accept-encoding'].includes(header.toLowerCase())) throw new Error(`Authenticated feeds are not supported: ${header}`);
    }
  }
  if (converter.version !== '2.5.0') throw new Error(`Expected gtfs2lc 2.5.0, found ${converter.version}`);
}

export async function download(url, destination, { headers = {}, maxBytes = 1024 ** 3, timeoutMs = 300000, fetcher = fetch } = {}) {
  await mkdir(path.dirname(destination), { recursive: true });
  let lastError;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetcher(url, { headers: { 'User-Agent': USER_AGENT, 'Accept-Encoding': 'gzip', ...headers },
        signal: AbortSignal.timeout(timeoutMs), redirect: 'follow' });
      if (!response.ok || !response.body) {
        await response.body?.cancel();
        throw new Error(`Download returned HTTP ${response.status}: ${url}`);
      }
      let bytes = 0;
      const limit = new Transform({ transform(chunk, encoding, callback) {
        bytes += chunk.length;
        callback(bytes > maxBytes ? new Error(`Download exceeds ${maxBytes} bytes`) : null, chunk);
      } });
      await pipeline(Readable.fromWeb(response.body), limit, createWriteStream(`${destination}.part`));
      if (!bytes) throw new Error('Empty download');
      await rm(destination, { force: true });
      await rename(`${destination}.part`, destination);
      return { bytes, fetchedAt: new Date().toISOString() };
    } catch (error) {
      lastError = error;
      await rm(`${destination}.part`, { force: true });
      if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 1000 * 2 ** attempt));
    }
  }
  throw lastError;
}

export function checkRealtime(bytes, tripIds) {
  const feed = bindings.transit_realtime.FeedMessage.decode(bytes);
  if (!feed.header?.gtfsRealtimeVersion) throw new Error('Invalid GTFS-RT header');
  const entities = feed.entity ?? [];
  const updates = entities.filter(entity => entity.tripUpdate).map(entity => entity.tripUpdate);
  if (entities.length && !updates.length) throw new Error('Realtime feed contains no TripUpdates');
  const matched = updates.filter(update => tripIds.has(update.trip?.tripId)).length;
  if (updates.length && !matched) throw new Error('GTFS-RT trip IDs do not match any retained rail trips');
  return { updates: updates.length, matched, timestamp: Number(feed.header.timestamp ?? 0),
    note: updates.length ? 'A matching TripUpdates snapshot was verified; realtime coverage can vary.' : 'Empty TripUpdates snapshot; no active trains could be checked.' };
}

function runConverter(args, logFile, timeoutMs = 30 * 60 * 1000) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--max-old-space-size=4096', CONVERTER_CLI, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
    const log = createWriteStream(logFile);
    let tail = '';
    const keep = chunk => { log.write(chunk); tail = (tail + chunk.toString()).slice(-4000); };
    child.stdout.on('data', keep); child.stderr.on('data', keep);
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGTERM'); }, timeoutMs);
    child.on('error', error => { clearTimeout(timer); log.end(); reject(error); });
    child.on('close', code => {
      clearTimeout(timer); log.end();
      if (code === 0 && !timedOut) resolve();
      else reject(new Error(`gtfs2lc ${timedOut ? 'timed out' : `exited ${code}`}\n${tail}`));
    });
  });
}

async function sizeOf(directory) {
  let bytes = 0;
  for (const item of await readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, item.name);
    if (item.isSymbolicLink()) throw new Error(`Symlink in published dataset: ${file}`);
    bytes += item.isDirectory() ? await sizeOf(file) : (await stat(file)).size;
  }
  return bytes;
}

async function previousRelease(previousDirectory, prefix, now) {
  try { await stat(path.join(previousDirectory, 'manifest.jsonld')); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  const report = await validateRelease(previousDirectory, prefix);
  if (Date.parse(report.manifest.coverageEnd) <= now.getTime()) return null;
  const buildFile = path.join(previousDirectory, 'releases', report.manifest.releaseId, 'build.json');
  const build = await readJson(buildFile);
  const stations = `${prefix}/releases/${report.manifest.releaseId}/stations.json`;
  const list = await readJson(releasePath(previousDirectory, stations, prefix));
  if (list.releaseId !== report.manifest.releaseId || !list.stations.length) throw new Error('Invalid retained station list');
  return { report, build, stations };
}

async function copyPrevious(previousDirectory, directory, manifest) {
  await mkdir(path.join(directory, 'releases'), { recursive: true });
  await cp(path.join(previousDirectory, 'releases', manifest.releaseId), path.join(directory, 'releases', manifest.releaseId), { recursive: true, errorOnExist: true, force: false });
}

async function buildNetwork(network, options) {
  const { out, work, baseUrl, identityBase, windowStart, windowEnd, archives, realtimeDir } = options;
  const directory = path.join(out, network.id);
  const workspace = path.join(work, network.id);
  const prefix = `${baseUrl.pathname.replace(/\/$/, '')}/${network.id}`;
  await mkdir(workspace, { recursive: true });
  const archive = archives ? path.join(archives, `${network.id}.zip`) : path.join(workspace, 'gtfs.zip');
  if (!archives) await download(network.gtfs, archive, { headers: network.headers });
  const archiveSha256 = await sha256File(archive);
  const gtfs = path.join(workspace, 'gtfs');
  await extractGtfs(archive, gtfs);
  const prepared = await prepareRailGtfs(gtfs, network, windowStart, windowEnd);
  const realtimeFile = realtimeDir ? path.join(realtimeDir, `${network.id}.pb`) : path.join(workspace, 'trip-updates.pb');
  if (!realtimeDir) await download(network.tripUpdates, realtimeFile, { headers: network.headers, maxBytes: 32 * 1024 ** 2, timeoutMs: 60000 });
  const realtime = checkRealtime(await readFile(realtimeFile), prepared.tripIds);
  const idBase = identityBase.replace(/\/$/, '');
  const templates = Object.fromEntries(['trip', 'stop', 'route'].map(kind => [`${kind}Template`, `${idBase}/${network.sourceId}/${kind}s/{${kind}_id}`]));
  const realtimeFeeds = [{ '@type': 'GtfsRealtimeFeed', '@id': network.tripUpdates, ...templates }];
  const descriptor = path.join(workspace, 'realtime.json');
  await writeJson(descriptor, realtimeFeeds);
  const releaseId = `${network.id}-${windowStart.toISOString().replace(/[-:.]/g, '')}-${archiveSha256.slice(0, 12)}`;
  await runConverter([gtfs, '--format', 'arrow', '--source-id', network.sourceId, '--id-base', idBase,
    '--start-date', prepared.startDate, '--end-date', prepared.endDate, '--release-id', releaseId,
    '--url-prefix', prefix, '--regions', '4', '--license', network.license, '--rights', network.rights,
    '--realtime', descriptor, '--output', directory], path.join(workspace, 'converter.log'));
  const manifest = await trimRelease(directory, prefix, windowStart, windowEnd);
  const report = await validateRelease(directory, prefix, { windowStart, windowEnd });
  const stations = await writeStations(directory, prefix, manifest);
  const build = {
    network: network.id, generatedAt: new Date().toISOString(), windowStart: windowStart.toISOString(), windowEnd: windowEnd.toISOString(),
    converter: { name: 'gtfs2lc', version: converter.version },
    source: { gtfs: network.gtfs, sha256: archiveSha256, bytes: (await stat(archive)).size, documentation: network.documentation,
      license: network.license, rights: network.rights, feedInfo: prepared.feedInfo },
    serviceDays: { start: prepared.startDate, end: prepared.endDate, maxServiceSeconds: prepared.maxServiceSeconds },
    realtime: { url: network.tripUpdates, ...realtime },
    counts: Object.fromEntries(['connections', 'pages', 'stops', 'trips', 'routes', 'transfers'].map(key => [key, report[key]])),
  };
  await writeJson(path.join(directory, 'releases', releaseId, 'build.json'), build);
  // Downloaded timetables and converter intermediates never enter the Pages artifact.
  await rm(gtfs, { recursive: true, force: true });
  if (!archives) await rm(archive, { force: true });
  return { manifest, stations, build };
}

export async function buildSite(options = {}) {
  const registry = options.registry ?? await readJson(path.join(ROOT, 'datasets/networks.json'));
  validateRegistry(registry);
  const baseUrl = new URL(options.baseUrl ?? 'https://irail.github.io/traindown-pebble/');
  if (baseUrl.protocol !== 'https:' || baseUrl.search || baseUrl.hash) throw new Error('base-url must be an HTTPS site URL');
  const out = path.resolve(options.out ?? path.join(ROOT, 'build/datasets-site'));
  const work = path.resolve(options.work ?? path.join(ROOT, 'build/datasets-work'));
  const previous = options.previous ? path.resolve(options.previous) : null;
  const directories = [out, work, previous].filter(Boolean);
  const inside = (root, directory) => {
    const relative = path.relative(root, directory);
    return relative && !relative.startsWith('..') && !path.isAbsolute(relative);
  };
  for (const directory of [out, work]) {
    if (!inside(path.join(ROOT, 'build'), directory) && !inside(os.tmpdir(), directory)) {
      throw new Error('Generated directories must be beneath build/ or the system temporary directory');
    }
    for (const input of [options.archives, options.realtimeDir].filter(Boolean).map(value => path.resolve(value))) {
      if (directory === input || inside(directory, input)) throw new Error('Generated directories must not contain input archives or realtime snapshots');
    }
  }
  for (const directory of directories) {
    const toRoot = path.relative(directory, ROOT);
    if (!toRoot || (!toRoot.startsWith('..') && !path.isAbsolute(toRoot))) throw new Error('Build directory must not contain the repository');
    for (const other of directories.filter(other => other !== directory)) {
      const relative = path.relative(directory, other);
      if (!relative || (!relative.startsWith('..') && !path.isAbsolute(relative))) throw new Error('Build, work and previous directories must not overlap');
    }
  }
  if (out === work || out === previous || work === previous) throw new Error('Build directories must differ');
  const requested = new Date(options.now ?? Date.now());
  if (!Number.isFinite(requested.getTime())) throw new Error('Invalid build time');
  const windowStart = new Date(Math.floor(requested.getTime() / 1000) * 1000);
  const windowEnd = new Date(windowStart.getTime() + HOURS * 3600000);
  await rm(out, { recursive: true, force: true });
  await rm(work, { recursive: true, force: true });
  await mkdir(out, { recursive: true }); await mkdir(work, { recursive: true });
  const networks = [], failures = [];
  for (const network of registry.networks) {
    const entry = { id: network.id, name: network.name, country: network.country, documentation: network.documentation };
    if (network.manifest) {
      networks.push({ ...entry, status: 'external', manifest: network.manifest });
      continue;
    }
    Object.assign(entry, { license: network.license, rights: network.rights });
    const directory = path.join(out, network.id);
    const prefix = `${baseUrl.pathname.replace(/\/$/, '')}/${network.id}`;
    const previousDirectory = previous && path.join(previous, network.id);
    let retained = null;
    if (previousDirectory) {
      try { retained = await previousRelease(previousDirectory, prefix, windowStart); }
      catch (error) { console.warn(`${network.id}: previous release rejected: ${error.message}`); }
    }
    console.log(`${network.id}: building ${windowStart.toISOString()} .. ${windowEnd.toISOString()}`);
    try {
      const result = await buildNetwork(network, { ...options, identityBase: registry.identityBase, baseUrl, out, work, windowStart, windowEnd });
      if (retained && retained.report.manifest.releaseId !== result.manifest.releaseId) await copyPrevious(previousDirectory, directory, retained.report.manifest);
      networks.push({ ...entry, status: 'ready', manifest: `${network.id}/manifest.jsonld`,
        stations: result.stations, releaseId: result.manifest.releaseId, coverageStart: result.manifest.coverageStart,
        coverageEnd: result.manifest.coverageEnd, generatedAt: result.build.generatedAt, counts: result.build.counts });
      console.log(`${network.id}: ${result.build.counts.connections} connections, ${result.build.counts.pages} pages`);
    } catch (error) {
      const message = error.message.slice(0, 5000);
      console.error(`${network.id}: ${message}`);
      failures.push({ network: network.id, error: message });
      await rm(directory, { recursive: true, force: true });
      if (retained) {
        await copyPrevious(previousDirectory, directory, retained.report.manifest);
        await writeJson(path.join(directory, 'manifest.jsonld'), retained.report.manifest);
        networks.push({ ...entry, license: retained.build.source.license, rights: retained.build.source.rights,
          status: 'retained', manifest: `${network.id}/manifest.jsonld`,
          stations: retained.stations, releaseId: retained.report.manifest.releaseId, generatedAt: retained.build.generatedAt,
          coverageStart: retained.report.manifest.coverageStart, coverageEnd: retained.report.manifest.coverageEnd, counts: retained.build.counts,
          error: message });
      } else networks.push({ ...entry, status: 'unavailable', error: message });
    }
  }
  if (!networks.some(network => ['ready', 'retained'].includes(network.status))) throw new Error('No usable generated datasets; leaving the existing deployment untouched');
  const catalog = { generatedAt: new Date().toISOString(), windowStart: windowStart.toISOString(), windowEnd: windowEnd.toISOString(),
    converter: { name: 'gtfs2lc', version: converter.version }, networks };
  await writeJson(path.join(out, 'networks.json'), catalog);
  await writeJson(path.join(out, 'sources.json'), { sources: networks.filter(network => network.manifest).map(({ id, name, manifest }) => ({ id, name, manifest })) });
  await writeJson(path.join(out, 'failures.json'), failures);
  await writeFile(path.join(out, '.nojekyll'), '');
  const bytes = await sizeOf(out);
  if (bytes > (options.maxBytes ?? 900_000_000)) throw new Error(`Pages site exceeds size budget: ${bytes} bytes`);
  const summary = ['## Railway datasets', '', `gtfs2lc ${converter.version}; window ${windowStart.toISOString()} → ${windowEnd.toISOString()}.`, '',
    '| Network | State | Connections | Coverage end |', '| --- | --- | ---: | --- |',
    ...networks.map(network => `| ${network.name} | ${network.status} | ${network.counts?.connections ?? '—'} | ${network.coverageEnd ?? (network.status === 'external' ? 'External manifest' : '—')} |`),
    '', `Published size: ${(bytes / 1024 ** 2).toFixed(1)} MiB.`,
    ...(failures.length ? ['', 'Feed failures are recorded in `failures.json`; retained releases keep their original coverage and generation time.'] : [])].join('\n') + '\n';
  await writeFile(path.join(work, 'summary.md'), summary);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, summary);
  return { ...catalog, bytes, failures };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({ options: Object.fromEntries(['base-url', 'out', 'work', 'previous', 'archives', 'realtime-dir', 'registry', 'now'].map(name => [name, { type: 'string' }])) });
  try {
    const result = await buildSite({ baseUrl: values['base-url'], out: values.out, work: values.work, previous: values.previous,
      archives: values.archives && path.resolve(values.archives), realtimeDir: values['realtime-dir'] && path.resolve(values['realtime-dir']),
      registry: values.registry ? await readJson(values.registry) : undefined, now: values.now });
    console.log(`Prepared ${(result.bytes / 1024 ** 2).toFixed(1)} MiB for Pages (${result.failures.length} failed feed(s)).`);
    if (process.env.GITHUB_ACTIONS === 'true') {
      for (const failure of result.failures) console.log(`::warning::${failure.network}: build failed; see dataset build logs and failures.json`);
    }
  } catch (error) { console.error(error.stack ?? error); process.exitCode = 1; }
}
