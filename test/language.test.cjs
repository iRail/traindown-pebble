const assert = require('node:assert/strict');
const test = require('node:test');
const { resolveLanguage, languagePreference } = require('../src/pkjs/language');
const { stationName, stationLabel } = require('../src/pkjs/station-names');

test('auto uses the watch locale, explicit preferences override it and unsupported locales use default names', () => {
  for (const locale of ['fr', 'fr_FR', 'fr-BE']) assert.equal(resolveLanguage('auto', locale), 'fr');
  assert.equal(resolveLanguage('de', 'fr_FR'), 'de');
  assert.equal(resolveLanguage('auto', 'es_ES'), 'nl');
  assert.equal(resolveLanguage(), 'nl');
  assert.equal(languagePreference('en-US'), 'en');
  assert.equal(languagePreference('es'), null);
});

test('station aliases keep canonical routes stable across preferred languages', () => {
  assert.equal(stationName(' Gand-Saint-Pierre '), 'Gent-Sint-Pieters');
  assert.equal(stationName('Bruxelles-Midi'), 'Brussel-Zuid');
  assert.equal(stationName('Liège-Guillemins'), 'Luik-Guillemins');
  assert.equal(stationLabel('Gent-Sint-Pieters', 'fr'), 'Gand-Saint-Pierre');
  assert.equal(stationLabel('Leuven', 'fr'), 'Louvain');
  assert.equal(stationLabel('Leuven', 'en'), 'Leuven');
  assert.equal(stationLabel('Helsinki', 'fr'), 'Helsinki');
  assert.equal(stationLabel('Bruxelles-Midi', 'nl'), 'Brussel-Zuid');
});
