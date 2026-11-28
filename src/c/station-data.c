#include "station-data.h"
#include <stdbool.h>
#include <string.h>

char station_fold_next(const char **text) {
  static const char base[] = "aaaaaaaceeeeiiiidnoooooxouuuuyts";
  unsigned char c = (unsigned char)**text;
  if (!c) return 0;
  if (c == 0xC3 && (*text)[1]) {
    unsigned char d = (unsigned char)(*text)[1];
    *text += 2;
    return base[(d + 0x40 - 0xC0) & 31];
  }
  (*text)++;
  return c >= 'A' && c <= 'Z' ? (char)(c + 32) : (char)c;
}

static uint32_t uint32_le(const uint8_t *bytes) {
  return (uint32_t)bytes[0] | ((uint32_t)bytes[1] << 8) | ((uint32_t)bytes[2] << 16) | ((uint32_t)bytes[3] << 24);
}

bool station_catalog_open(StationCatalog *catalog, StationRead read, void *context, uint32_t size, const char *locale) {
  uint8_t header[8];
  if (size < sizeof(header) || read(context, 0, header, sizeof(header)) != sizeof(header) ||
      memcmp(header, "TDS1", 4) != 0 || header[6] != 5) return false;
  uint16_t count = header[4] | ((uint16_t)header[5] << 8);
  if (!count || size < 8 + (uint32_t)count * 5 * 4) return false;
  uint8_t language = 0;
  static const char *codes[] = { "", "nl", "fr", "en", "de" };
  for (int i = 1; i < 5; i++) {
    if (locale && strncmp(locale, codes[i], 2) == 0 &&
        (!locale[2] || locale[2] == '-' || locale[2] == '_')) language = i;
  }
  *catalog = (StationCatalog){ read, context, size, count, language };
  return true;
}

static bool read_record(const StationCatalog *catalog, uint16_t index, uint8_t order, char *name, char *label) {
  name[0] = label[0] = 0;
  if (index >= catalog->count) return false;
  uint8_t bytes[4];
  uint32_t position = 8 + ((uint32_t)order * catalog->count + index) * 4;
  if (catalog->read(catalog->context, position, bytes, sizeof(bytes)) != sizeof(bytes)) return false;
  uint32_t offset = uint32_le(bytes);
  if (offset < 8 + (uint32_t)catalog->count * 5 * 4 || offset >= catalog->size) return false;
  char record[5 * STATION_TEXT_MAX];
  size_t size = catalog->size - offset;
  if (size > sizeof(record)) size = sizeof(record);
  if (catalog->read(catalog->context, offset, (uint8_t *)record, size) != size) return false;
  const char *value = record, *end = record + size, *selected = record;
  for (int i = 0; i < 5; i++) {
    const char *zero = memchr(value, 0, end - value);
    if (!zero || zero - value >= STATION_TEXT_MAX) return false;
    if (i == catalog->language && *value) selected = value;
    value = zero + 1;
  }
  if (!record[0]) return false;
  strcpy(name, record);
  strcpy(label, selected);
  return true;
}

bool station_catalog_get(const StationCatalog *catalog, uint16_t index, char *name, char *label) {
  return read_record(catalog, index, catalog->language, name, label);
}

static int compare_names(const char *a, const char *b) {
  const char *x = a, *y = b;
  for (;;) {
    unsigned char cx = station_fold_next(&x), cy = station_fold_next(&y);
    if (cx != cy) return cx < cy ? -1 : 1;
    if (!cx) return strcmp(a, b);
  }
}

bool station_catalog_find(const StationCatalog *catalog, const char *name, char *label) {
  uint16_t first = 0, last = catalog->count;
  while (first < last) {
    uint16_t middle = first + (last - first) / 2;
    char found[STATION_TEXT_MAX];
    if (!read_record(catalog, middle, 0, found, label)) return false;
    int compared = compare_names(found, name);
    if (compared == 0) return true;
    if (compared < 0) first = middle + 1;
    else last = middle;
  }
  label[0] = 0;
  return false;
}
