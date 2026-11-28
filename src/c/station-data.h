#pragma once
#include <stddef.h>
#include <stdint.h>

typedef struct { uint16_t name, label; } StationEntry;

// Parses and compacts the CSV in place, then sorts entries by the localized
// label. data needs size + 1 bytes. Missing/unsupported languages use defaults.
size_t station_data_parse(char *data, size_t size, StationEntry *entries, size_t capacity, const char *locale);
char station_fold_next(const char **text);
