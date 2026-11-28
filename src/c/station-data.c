#include "station-data.h"
#include <stdbool.h>
#include <stdlib.h>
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

// Both pointers advance through the same buffer; unescaping never grows it.
// Return the delimiter before replacing it with a NUL.
static int field(char **read, char **write, char **value) {
  char *r = *read, *w = *write;
  *value = w;
  bool quoted = *r == '"';
  if (quoted) r++;
  while (*r) {
    if (quoted && *r == '"') {
      r++;
      if (*r == '"') { *w++ = *r++; continue; }
      quoted = false;
      break;
    }
    if (!quoted && (*r == ',' || *r == '\r' || *r == '\n')) break;
    *w++ = *r++;
  }
  if (quoted) return -1;
  int delimiter = (unsigned char)*r;
  if (delimiter && delimiter != ',' && delimiter != '\r' && delimiter != '\n') return -1;
  if (*r) { if (*r++ == '\r' && *r == '\n') r++; }
  *w++ = 0;
  *read = r;
  *write = w;
  return delimiter;
}

static const char *sort_data;
static int compare(const void *left, const void *right) {
  const StationEntry *a = left, *b = right;
  const char *x = sort_data + a->label, *y = sort_data + b->label;
  for (;;) {
    unsigned char cx = station_fold_next(&x), cy = station_fold_next(&y);
    if (cx != cy) return cx < cy ? -1 : 1;
    if (!cx) return strcmp(sort_data + a->name, sort_data + b->name);
  }
}

size_t station_data_parse(char *data, size_t size, StationEntry *entries, size_t capacity, const char *locale) {
  if (!size || size >= 65536) return 0;
  data[size] = 0;
  char *read = data, *write = data, *value;
  size_t column = 0, selected = 0, columns = 0, count = 0;
  bool header = true;
  char *name = NULL, *label = NULL;
  do {
    int delimiter = field(&read, &write, &value);
    if (delimiter < 0) return 0;
    if (header) {
      if (column == 0 && strcmp(value, "name") != 0) return 0;
      if (locale && strlen(value) == 2 && strncmp(value, locale, 2) == 0 &&
          (!locale[2] || locale[2] == '_' || locale[2] == '-')) selected = column;
    } else {
      if (column == 0) name = value;
      if (column == selected) label = value;
    }
    column++;
    if (delimiter != ',') {
      if (header) { columns = column; header = false; }
      else {
        if (column != columns || !name || !*name || strlen(name) >= 44 || count >= capacity) return 0;
        if (!label || !*label || strlen(label) >= 44) label = name;
        entries[count++] = (StationEntry){ (uint16_t)(name - data), (uint16_t)(label - data) };
      }
      column = 0;
      name = label = NULL;
    }
    if (!delimiter || (!*read && delimiter != ',')) break;
  } while (true);
  sort_data = data;
  qsort(entries, count, sizeof(*entries), compare);
  sort_data = NULL;
  return count;
}
