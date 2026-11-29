// Clay serializes this function into the settings page; use only page globals.
module.exports = function () {
  var page = this;
  page.on(page.EVENTS.AFTER_BUILD, function () {
    var system = page.getItemByMessageKey('network');
    system.on('change', function () {
      var route = page.meta.userData.routes[system.get()];
      if (!route) return;
      page.getItemByMessageKey('from').set(route.from);
      page.getItemByMessageKey('to').set(route.to);
    });
    var language = page.getItemByMessageKey('language');
    function translate() {
      var selected = language.get() === 'auto' ? page.meta.userData.watchLanguage : language.get();
      var texts = page.meta.userData.translations[selected] || page.meta.userData.translations.en;
      ['intro', 'routeTitle', 'settingsHelp', 'feedNote', 'saveConfiguration'].forEach(function (key) {
        page.getItemById(key).set(texts[key]);
      });
      ['networkLabel', 'fromLabel', 'toLabel', 'languageLabel'].forEach(function (key) {
        page.getItemById(key).$element.select('.label').set('textContent', texts[key]);
      });
      var names = { 'be-sncb': 'networkBe', 'nl-rail': 'networkNl', 'fr-sncf': 'networkFr', 'fi-rail': 'networkFi' };
      var select = system.$manipulatorTarget[0];
      for (var i = 0; i < select.options.length; i++) select.options[i].text = texts[names[select.options[i].value]];
      system.$element.select('.value').set('textContent', select.options[select.selectedIndex].text);
      var options = language.$manipulatorTarget[0].options;
      for (var j = 0; j < options.length; j++) if (options[j].value === 'auto') options[j].text = texts.watchLanguage;
      language.$element.select('.value').set('textContent', options[language.$manipulatorTarget[0].selectedIndex].text);
      document.documentElement.lang = selected;
    }
    language.on('change', translate);
    translate();
  });
};
