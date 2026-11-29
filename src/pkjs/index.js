require('./phone-runtime');
var Clay = require('@rebble/clay');
var clay = new Clay(require('./config.json'), require('./custom-settings'), { autoHandleEvents: false });
var core = require('./transport');
var networks = require('./networks');
var i18n = require('./i18n');
var languages = require('./language');
var keys = require('message_keys');
var query = require('./planner.mjs').createPhonePlanner();
var transport = core.createTransport({
  defaultNetwork: function () {
    var watch = Pebble.getActiveWatchInfo && Pebble.getActiveWatchInfo();
    var locales = typeof navigator !== 'undefined' ? Array.prototype.slice.call(navigator.languages || [navigator.language]) : [];
    if (watch && watch.language) locales.push(watch.language);
    return networks.guessNetwork(locales);
  },
  watchLanguage: function () {
    var watch = Pebble.getActiveWatchInfo && Pebble.getActiveWatchInfo();
    return watch && watch.language || (typeof navigator !== 'undefined' && navigator.language);
  },
  send: function (message, ok, fail) {
    var payload = {};
    Object.keys(message).forEach(function (key) { payload[keys[key]] = message[key]; });
    Pebble.sendAppMessage(payload, ok, fail);
  },
  cancel: function () { query.cancel(); },
  request: function (route, done, preview) {
    query(route, preview).then(function (board) { done(null, board); }, function (error) {
      console.error('iRail planner:', error);
      var message = error.status === 400 || error.status === 404 || /timed out|Transfer failed/.test(error.message) ?
        error.message : 'Cannot load trains; check internet';
      done(new Error(message));
    });
  },
  storage: localStorage
});

Pebble.addEventListener('ready', function () { transport.refresh(false); });
Pebble.addEventListener('appmessage', function (event) {
  var payload = event.payload;
  // Values arrive under the message key's name or its number, depending on the runtime.
  function value(name) { return payload[name] !== undefined ? payload[name] : payload[keys[name]]; }
  var command = value('Command');
  if (command === 3) transport.select(value('From'), value('To'), value('Network'));
  else if (command === 4) transport.details(value('Token'), value('Index'));
  else if (command) transport.refresh(command === 2);
});
Pebble.addEventListener('showConfiguration', function () {
  // Route reversal also updates the form the next time it is opened.
  try {
    clay.setSettings(transport.configuration());
    var watch = Pebble.getActiveWatchInfo && Pebble.getActiveWatchInfo();
    var locale = watch && watch.language || (typeof navigator !== 'undefined' && navigator.language);
    clay.meta.userData = { routes: transport.routes(), translations: i18n.catalogs,
      watchLanguage: languages.resolveLanguage('auto', locale) };
  } catch (error) {}
  Pebble.openURL(clay.generateUrl());
});
Pebble.addEventListener('webviewclosed', function (event) {
  if (!event.response || event.response === 'CANCELLED') return;
  try {
    var settings = clay.getSettings(event.response, false);
    Object.keys(settings).forEach(function (key) {
      if (settings[key] && typeof settings[key] === 'object') settings[key] = settings[key].value;
    });
    transport.configure({ network: settings.network, from: settings.from, to: settings.to, language: settings.language });
    transport.refresh(false);
  } catch (error) { transport.status(error.message || 'Please check settings'); }
});
