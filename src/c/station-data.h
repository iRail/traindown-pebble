#pragma once
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#define STATION_TEXT_MAX 44

typedef size_t (*StationRead)(void *context, uint32_t offset, uint8_t *buffer, size_t size);
typedef struct {
  StationRead read;
  void *context;
  uint32_t size;
  uint16_t count;
  uint8_t language;
} StationCatalog;

// Reads a small sorted index from the resource; the complete list stays in
// flash. All strings are bounded by STATION_TEXT_MAX, including the final NUL.
bool station_catalog_open(StationCatalog *catalog, StationRead read, void *context, uint32_t size, const char *locale);
bool station_catalog_get(const StationCatalog *catalog, uint16_t index, char *name, char *label);
bool station_catalog_find(const StationCatalog *catalog, const char *name, char *label);
char station_fold_next(const char **text);
