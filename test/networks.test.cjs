const assert = require('node:assert/strict');
const test = require('node:test');
const { guessNetwork, NETWORKS } = require('../src/pkjs/networks');
const { createTransport } = require('../src/pkjs/transport');
const other = require('../src/pkjs/network-stations.json');
const belgium = require('../src/pkjs/station-names.json');
const { stationLabel } = require('../src/pkjs/station-names');

test('country guesses prefer explicit regions and handle both nl-BE and be-nl', () => {
  for (const locale of ['nl-BE', 'fr_BE', 'be-nl', 'en-Latn-BE']) assert.equal(guessNetwork(locale), 'be-sncb');
  for (const [locale, network] of [['nl-NL', 'nl-rail'], ['en_FI', 'fi-rail'], ['fr-FR', 'fr-sncf'],
    ['nl', 'nl-rail'], ['fi', 'fi-rail'], ['fr', 'fr-sncf'], ['en-US', 'be-sncb']]) {
    assert.equal(guessNetwork(locale), network);
  }
  assert.equal(guessNetwork(['fr', 'nl-BE']), 'be-sncb', 'A language alone must not override a region');
  assert.equal(guessNetwork(['nl-BE', 'fr-FR']), 'be-sncb');
  assert.equal(guessNetwork([]), 'be-sncb');
});

test('every system has a published manifest and an offline default route', () => {
  const config = require('../src/pkjs/config.json').find(item => item.type === 'section').items;
  assert.deepEqual(config.find(item => item.messageKey === 'network').options.map(option => option.value), NETWORKS.map(n => n.id));
  for (const network of NETWORKS) {
    assert.match(network.manifest, /^https:\/\/irail.github.io\//);
    const names = (other[network.id] || belgium).rows.map(row => row[0]);
    assert(names.includes(network.defaultRoute.from), network.defaultRoute.from);
    assert(names.includes(network.defaultRoute.to), network.defaultRoute.to);
  }
  assert.equal(stationLabel('Leuven', 'fr', 'nl-rail'), 'Leuven', 'Do not mix another system’s translations');
});

function harness({ saved, locale = 'fi-FI' } = {}) {
  const values = new Map(saved ? [['route', JSON.stringify(saved)]] : []), requests = [], messages = [];
  let guesses = 0;
  const transport = createTransport({
    storage: { getItem: k => values.get(k), setItem: (k, v) => values.set(k, v) },
    defaultNetwork: () => { guesses++; return guessNetwork(locale); },
    request: (route, done, preview) => requests.push({ route, done, preview }),
    send: (message, ok) => { messages.push(message); ok(); }
  });
  return { transport, values, requests, messages, guesses: () => guesses };
}

test('new installs guess once, while an existing route remains Belgian regardless of locale', () => {
  const h = harness();
  h.transport.refresh(false);
  assert.deepEqual(h.requests[0].route, { network: 'fi-rail', from: 'Helsinki', to: 'Tampere', language: 'nl' });
  assert.equal(h.messages.find(m => m.Kind === 9).Network, 'fi-rail');
  h.requests[0].done(null, { updated: 1, journeys: [] });
  h.transport.refresh(false);
  assert.equal(h.guesses(), 1);
  const old = harness({ saved: { from: 'Leuven', to: 'Brussel-Zuid' } });
  old.transport.refresh(false);
  assert.equal(old.requests[0].route.network, 'be-sncb');
  assert.equal(old.requests[0].route.from, 'Leuven');
  assert.equal(old.guesses(), 0);
});

test('each system retains its route and stale watch picks cannot change the new system', () => {
  const h = harness({ locale: 'nl-BE' });
  h.transport.configure({ from: 'Leuven', to: 'Brussel-Zuid', language: 'fr' });
  h.transport.configure({ network: 'fi-rail' });
  assert.equal(h.transport.configuration().from, 'Helsinki');
  h.transport.select('Tampere', 'Oulu', 'fi-rail');
  h.requests[0].done(null, { updated: 1, journeys: [] });
  h.transport.configure({ network: 'be-sncb' });
  assert.equal(h.transport.configuration().from, 'Leuven');
  h.transport.configure({ network: 'fi-rail' });
  assert.equal(h.transport.configuration().to, 'Oulu');
  h.transport.select('Gent-Sint-Pieters', 'Brussel-Zuid', 'be-sncb');
  assert.equal(h.transport.configuration().network, 'fi-rail');
  assert.equal(h.transport.configuration().from, 'Tampere');
  assert.equal(h.transport.preference(), 'fr');
  const before = new Map(h.values);
  assert.throws(() => h.transport.configure({ network: 'unknown', from: 'A', to: 'B' }), /supported railway/);
  assert.deepEqual(h.values, before);
});

test('switching systems drops the old request even if station names are identical', async () => {
  const h = harness({ locale: 'nl-BE' });
  h.transport.configure({ from: 'Leuven', to: 'Brussel-Zuid' });
  h.transport.refresh(false);
  h.transport.configure({ network: 'nl-rail', from: 'Leuven', to: 'Brussel-Zuid' });
  h.transport.refresh(false);
  assert.equal(await h.requests[0].preview({ updated: 0, updating: true, journeys: [] }), false);
  h.requests[0].done(null, { updated: 1, journeys: [] });
  assert.equal(h.requests[1].route.network, 'nl-rail');
  h.requests[1].done(null, { updated: 2, journeys: [] });
  assert.deepEqual(h.messages.filter(m => m.Kind === 1).map(m => m.Network), ['nl-rail']);
});
