#include "ui-catalog.h"
#include <string.h>

bool ui_catalog_parse(const char *bytes, size_t size, const char **strings) {
  size_t position = 0;
  for (int i = 0; i < UI_COUNT; i++) {
    if (position >= size) return false;
    const char *end = memchr(bytes + position, 0, size - position);
    if (!end || end == bytes + position) return false;
    if (strings) strings[i] = bytes + position;
    position = (size_t)(end - bytes) + 1;
  }
  return position == size;
}
