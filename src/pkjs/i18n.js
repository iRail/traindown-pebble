var catalogs = require('./translations.json');
var languages = require('./language');
var keys = Object.create(null);
Object.keys(catalogs.en).forEach(function (key) { keys[catalogs.en[key]] = key; });
function text(key, language) {
  var catalog = catalogs[languages.resolveLanguage(language)] || catalogs.en;
  return catalog[key] || catalogs.en[key] || key;
}
function translate(message, language) {
  return keys[message] ? text(keys[message], language) : message;
}
module.exports = { catalogs: catalogs, text: text, translate: translate };
