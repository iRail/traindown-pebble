// Station-name languages currently published by iRail. Other locales use the
// bundled default names, keeping providers without translations usable.
var LANGUAGES = ['nl', 'fr', 'en', 'de'];
var DEFAULT_LANGUAGE = 'nl';

function localeLanguage(value) {
  return String(value || '').trim().toLowerCase().split(/[-_]/)[0];
}

function languagePreference(value) {
  if (value === undefined || value === null || value === '' || value === 'auto') return 'auto';
  var language = localeLanguage(value);
  return LANGUAGES.indexOf(language) !== -1 ? language : null;
}

function resolveLanguage(preference, watchLocale) {
  var selected = languagePreference(preference);
  if (selected && selected !== 'auto') return selected;
  var language = localeLanguage(watchLocale);
  return LANGUAGES.indexOf(language) !== -1 ? language : DEFAULT_LANGUAGE;
}

module.exports = { LANGUAGES: LANGUAGES, DEFAULT_LANGUAGE: DEFAULT_LANGUAGE,
  languagePreference: languagePreference, resolveLanguage: resolveLanguage };
