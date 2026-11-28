var registry = require('../../datasets/networks.json');
var PAGE_URL = 'https://irail.github.io/traindown-pebble/';
var DEFAULT_NETWORK = 'be-sncb';
var NETWORKS = registry.networks.map(function (network) {
  return { id: network.id, name: network.name, country: network.country,
    manifest: network.manifest || PAGE_URL + network.id + '/manifest.jsonld',
    defaultRoute: network.defaultRoute };
});
function networkById(id) {
  return NETWORKS.filter(function (network) { return network.id === id; })[0];
}
// Prefer an explicit region over a language guess. Accept legacy be-nl as
// well as standard nl-BE, including locales with script subtags (en-Latn-BE).
function guessNetwork(locales) {
  locales = (Array.isArray(locales) ? locales : [locales]).filter(Boolean);
  for (var i = 0; i < locales.length; i++) {
    var parts = String(locales[i]).toUpperCase().split(/[-_]/);
    var regions = parts.length > 1 ? parts.slice(1) : [];
    if (parts[0] === 'BE') regions.unshift('BE');
    for (var j = 0; j < regions.length; j++) {
      var network = NETWORKS.filter(function (entry) { return entry.country === regions[j]; })[0];
      if (network) return network.id;
    }
  }
  var languages = { nl: 'nl-rail', fr: 'fr-sncf', fi: 'fi-rail' };
  for (var k = 0; k < locales.length; k++) {
    var guessed = languages[String(locales[k]).toLowerCase().split(/[-_]/)[0]];
    if (guessed) return guessed;
  }
  return DEFAULT_NETWORK;
}
module.exports = { NETWORKS: NETWORKS, DEFAULT_NETWORK: DEFAULT_NETWORK,
  networkById: networkById, guessNetwork: guessNetwork };
