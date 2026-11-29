#include <pebble.h>
#include "ui-catalog.h"
#include "ui-i18n.h"

static char *s_bytes;
static const char *s_strings[UI_COUNT];
static char s_language[3];

bool ui_set_language(const char *language) {
  const char *selected = "en";
  uint32_t id = RESOURCE_ID_UI_EN;
  if (language && strncmp(language, "nl", 2) == 0) { selected = "nl"; id = RESOURCE_ID_UI_NL; }
  else if (language && strncmp(language, "fr", 2) == 0) { selected = "fr"; id = RESOURCE_ID_UI_FR; }
  else if (language && strncmp(language, "de", 2) == 0) { selected = "de"; id = RESOURCE_ID_UI_DE; }
  if (strcmp(s_language, selected) == 0) return false;
  ResHandle resource = resource_get_handle(id);
  size_t size = resource_size(resource);
  char *bytes = malloc(size);
  if (!bytes) return false;
  if (resource_load(resource, (uint8_t *)bytes, size) != size || !ui_catalog_parse(bytes, size, NULL)) {
    free(bytes);
    return false;
  }
  free(s_bytes);
  s_bytes = bytes;
  ui_catalog_parse(s_bytes, size, s_strings);
  snprintf(s_language, sizeof(s_language), "%s", selected);
  return true;
}

const char *ui_text(UiText key) { return s_bytes && key < UI_COUNT ? s_strings[key] : ""; }
void ui_deinit(void) { free(s_bytes); s_bytes = NULL; }
