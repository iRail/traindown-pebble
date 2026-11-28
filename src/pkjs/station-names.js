var table = require('./station-names.json');
var languages = require('./language');
var names = Object.create(null), aliases = Object.create(null);
function key(value) { return String(value || '').trim().toLowerCase(); }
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
function stationName(value) {
  var trimmed = String(value || '').trim(), k = key(trimmed);
  return names[k] ? names[k][0] : aliases[k] || trimmed;
}
function stationLabel(value, language) {
  var name = stationName(value), row = names[key(name)];
  var column = table.columns.indexOf(languages.resolveLanguage(language));
  return row ? row[column] || row[0] : name;
}
module.exports = { stationName: stationName, stationLabel: stationLabel };
