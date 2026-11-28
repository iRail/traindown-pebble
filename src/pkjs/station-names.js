var table = require('./station-names.json');
var otherTables = require('./network-stations.json');
var languages = require('./language');
var indexes = Object.create(null);
function key(value) { return String(value || '').trim().toLowerCase(); }
function buildIndex(table) {
  var names = Object.create(null), aliases = Object.create(null);
  function alias(label, name) {
    var k = key(label);
    if (Object.prototype.hasOwnProperty.call(aliases, k) && aliases[k] !== name) aliases[k] = null;
    else aliases[k] = name;
  }
  table.rows.forEach(function (row) {
    names[key(row[0])] = row;
    row.forEach(function (label) { if (label) alias(label, row[0]); });
  });
  Object.keys(table.aliases).forEach(function (label) { alias(label, table.aliases[label]); });
  return { names: names, aliases: aliases, columns: table.columns };
}
function index(network) {
  network = network || 'be-sncb';
  if (!indexes[network]) indexes[network] = buildIndex(otherTables[network] || table);
  return indexes[network];
}
function stationName(value, network) {
  var lookup = index(network), names = lookup.names, aliases = lookup.aliases;
  var trimmed = String(value || '').trim(), k = key(trimmed);
  return names[k] ? names[k][0] : aliases[k] || trimmed;
}
function stationLabel(value, language, network) {
  var lookup = index(network), name = stationName(value, network), row = lookup.names[key(name)];
  var column = lookup.columns.indexOf(languages.resolveLanguage(language));
  return row ? row[column] || row[0] : name;
}
module.exports = { stationName: stationName, stationLabel: stationLabel };
