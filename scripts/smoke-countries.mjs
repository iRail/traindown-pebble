// Opt-in live checks against the published data, in Chromium and the iOS-shaped XHR bridge.
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import vm from 'node:vm';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import plannerPackage from '@irail/planner/package.json' with { type: 'json' };

const { values } = parseArgs({ options: {
  'base-url': { type: 'string', default: 'https://irail.github.io/traindown-pebble/' },
  at: { type: 'string' }, 'browser-only': { type: 'boolean' }, 'ios-only': { type: 'boolean' },
  network: { type: 'string' },
} });
assert(!(values['browser-only'] && values['ios-only']), 'Select at most one runtime restriction');
const baseUrl = new URL(values['base-url']);
const at = values.at ? Date.parse(values.at) : Date.now();
assert(Number.isFinite(at), 'Invalid --at timestamp');
const ROUTES = {
  'be-sncb': { from: 'Gent-Sint-Pieters', to: 'Brussel-Centraal' },
  'nl-rail': { from: 'Amsterdam Centraal', to: 'Utrecht Centraal' },
  'fr-sncf': { from: 'Paris Gare de Lyon Hall 1 - 2', to: 'Lyon Part Dieu' },
  'fi-rail': { from: 'Helsinki', to: 'Tampere' },
};
const catalogResponse = await fetch(new URL('networks.json', baseUrl), { signal: AbortSignal.timeout(30000) });
assert(catalogResponse.ok, `Catalogue returned HTTP ${catalogResponse.status}`);
const catalog = await catalogResponse.json();
const networks = catalog.networks.filter(network => ROUTES[network.id] && (!values.network || network.id === values.network));
assert.equal(networks.length, values.network ? 1 : 4, 'Expected the requested networks in the catalogue');
for (const network of networks) assert(network.manifest, `${network.id} is unavailable`);

await mkdir('build', { recursive: true });
await build({ entryPoints: ['test/fixtures/country-companion.mjs'], outfile: 'build/country-companion.js',
  bundle: true, platform: 'browser', format: 'iife', target: ['chrome100', 'safari15'], minify: true });
const bundle = await readFile('build/country-companion.js', 'utf8');
const summary = [];
const failures = [];
let lastDutchFeedRequest = 0;

function failed(network, runtime, error) {
  const failure = { network: network.id, runtime, error: error.message,
    ...(error.previewJourneys !== undefined ? { previewJourneys: error.previewJourneys } : {}) };
  failures.push(failure);
  console.error(JSON.stringify(failure));
}

function check(result, network, runtime, timezone, elapsed) {
  assert(result.previews.length, `${network.id}: expected a timetable preview`);
  if (result.error) {
    assert(result.previews[0].journeys.length, `${network.id}: no timetable preview journeys`);
    throw Object.assign(new Error(result.error), { previewJourneys: result.previews[0].journeys.length });
  }
  assert(result.board.journeys.length, `${network.id}: no journeys`);
  assert(result.statuses.some(status => status.supported && status.loaded && status.matched > 0), `${network.id}: no applied matching live trip updates`);
  const starts = result.messages.filter(message => message.Kind === 1);
  assert.equal(starts[0].Freshness, 2, 'Timetable board must precede realtime');
  for (const start of starts) assert(result.messages.some(message => message.Kind === 3 && message.Token === start.Token), 'Incomplete watch board');
  const token = starts.at(-1).Token;
  const rows = result.messages.filter(message => message.Kind === 2 && message.Token === token);
  assert.equal(rows.length, result.raw.length);
  rows.forEach((row, index) => {
    const raw = result.raw[index];
    assert.equal(row.Departure, Date.parse(raw.departure) / 1000 + (raw.departureDelay || 0), 'Departure shifted or delay added twice');
    assert.equal(row.Arrival, Date.parse(raw.arrival) / 1000 + (raw.arrivalDelay || 0), 'Arrival shifted or delay added twice');
    assert(row.Arrival >= row.Departure);
  });
  const leg = result.messages.find(message => message.Kind === 5 && message.Token === token);
  assert(leg, `${network.id}: trip details did not reach the watch`);
  assert.equal(leg.Departure, rows[0].Departure, 'Overview and board disagree');
  const zone = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const record = { network: network.id, runtime, phoneTimezone: timezone, journeys: rows.length,
    elapsedMs: Math.round(elapsed), departureUtc: new Date(rows[0].Departure * 1000).toISOString(),
    departureLocal: zone.format(new Date(rows[0].Departure * 1000)),
    statuses: result.statuses.map(({ sourceId, loaded, timestamp, matched, unmatched, delayed, canceled }) =>
      ({ sourceId, loaded, timestamp, matched, unmatched, delayed, canceled })) };
  summary.push(record);
  console.log(JSON.stringify(record));
}

async function argsFor(network) {
  const dataUrl = new URL(network.manifest, baseUrl).href;
  const response = await fetch(dataUrl, { signal: AbortSignal.timeout(30000) });
  assert(response.ok, `${network.id}: manifest returned HTTP ${response.status}`);
  const manifest = await response.json();
  assert(at >= Date.parse(manifest.coverageStart) && at < Date.parse(manifest.coverageEnd), `${network.id}: --at is outside published coverage`);
  return { dataUrl, route: { ...ROUTES[network.id], network: network.id }, at };
}

const args = new Map();
for (const network of networks) args.set(network.id, await argsFor(network));

if (!values['ios-only']) {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || chromium.executablePath(), headless: true });
  try {
    for (const timezone of ['Europe/Brussels', 'America/New_York']) {
      const context = await browser.newContext({ timezoneId: timezone });
      try {
        for (const network of networks.filter(network => timezone === 'Europe/Brussels' || network.id === 'fi-rail')) {
          const page = await context.newPage();
          try {
            const errors = [];
            page.on('pageerror', error => errors.push(error.message));
            page.on('console', message => { if (message.type() === 'error') console.error(`${network.id}: ${message.text()}`); });
            page.on('requestfailed', request => console.error(`${network.id}: ${request.url()}: ${request.failure()?.errorText}`));
            page.on('request', request => {
              if (request.url() === 'https://gtfs.ovapi.nl/nl/trainUpdates.pb') lastDutchFeedRequest = Date.now();
            });
            page.on('response', response => { if (response.status() >= 400) console.error(`${network.id}: HTTP ${response.status()} ${response.url()}`); });
            await page.goto('about:blank');
            await page.evaluate(() => { globalThis.Worker = function () { throw new Error('The phone companion must not need Workers'); }; });
            await page.addScriptTag({ content: bundle });
            const started = performance.now();
            const result = await page.evaluate(args => runCountryCompanion(args), args.get(network.id));
            assert.deepEqual(errors, []);
            check(result, network, 'chromium', timezone, performance.now() - started);
          } catch (error) { failed(network, `chromium/${timezone}`, error); }
          finally { await page.close(); }
        }
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
}

if (!values['browser-only']) {
  for (const network of networks) {
    try {
      // Pace independent cold runtimes before starting the phone's 45-second deadline.
      if (network.id === 'nl-rail') {
        const wait = Math.max(0, lastDutchFeedRequest + 61000 - Date.now());
        if (wait) {
          console.log(`Waiting ${Math.ceil(wait / 1000)}s before the next Dutch realtime request.`);
          await new Promise(resolve => setTimeout(resolve, wait));
        }
      }
      const context = vm.createContext({ console, setTimeout, clearTimeout, atob, btoa,
        navigator: { language: 'en' },
        fetchBytes: async (url, method, headers) => {
          if (url === 'https://gtfs.ovapi.nl/nl/trainUpdates.pb') lastDutchFeedRequest = Date.now();
          const response = await fetch(url, { method, headers, signal: AbortSignal.timeout(60000) });
          return { status: response.status, url: response.url, headers: Object.fromEntries(response.headers),
            body: Buffer.from(await response.arrayBuffer()).toString('base64') };
        }
      });
      vm.runInContext(`
        globalThis.window = globalThis;
        delete Uint8Array.fromBase64;
        globalThis.XMLHttpRequest = class {
          open(method, url) { this.method = method; this.url = url; this.requestHeaders = {}; }
          setRequestHeader(key, value) { this.requestHeaders[key] = value; }
          abort() { this.aborted = true; this.onabort?.(); }
          getResponseHeader(key) { return this.headers[key.toLowerCase()] ?? null; }
          async send() {
            try {
              const reply = await fetchBytes(this.url, this.method, this.requestHeaders);
              if (this.aborted) return;
              this.status = reply.status; this.responseURL = reply.url; this.headers = reply.headers;
              this.response = Uint8Array.fromBase64(reply.body);
              this.onload();
            } catch (error) { if (!this.aborted) this.onerror(); }
          }
        };
      `, context);
      vm.runInContext(bundle, context);
      context.input = args.get(network.id);
      const started = performance.now();
      const result = await vm.runInContext('runCountryCompanion(input)', context);
      check(result, network, 'ios-xhr', Intl.DateTimeFormat().resolvedOptions().timeZone, performance.now() - started);
    } catch (error) { failed(network, 'ios-xhr', error); }
  }
}

await writeFile('build/country-smoke.json', JSON.stringify({ planner: plannerPackage.version, at: new Date(at).toISOString(), results: summary, failures }, null, 2));
assert.equal(failures.length, 0, `Failed ${failures.length} country/runtime checks; see build/country-smoke.json`);
console.log(`Passed ${summary.length} country/runtime checks; report: build/country-smoke.json`);
