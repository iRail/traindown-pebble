#pragma once
#include <pebble.h>

#define STATION_NAME_MAX 44

typedef void (*StationPickedHandler)(const char *name, const char *label, void *context);

void station_picker_set_network(const char *network);
void station_picker_set_language(const char *language);

// Pushes the drill-down station picker. `current` (may be NULL) is listed first
// under "Recent". After closing, `handler` receives the stable route name and
// its localized label. Back steps up one level and closes from the top.
void station_picker_push(const char *title, const char *current, StationPickedHandler handler, void *context);
