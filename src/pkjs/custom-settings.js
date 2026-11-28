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
  });
};
