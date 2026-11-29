#pragma once
#include <stdbool.h>
#include <stddef.h>
#include "ui-keys.h"

// Pass NULL for strings to validate before replacing the active catalog.
bool ui_catalog_parse(const char *bytes, size_t size, const char **strings);
