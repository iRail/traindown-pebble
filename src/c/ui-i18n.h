#pragma once
#include <stdbool.h>
#include "ui-keys.h"

bool ui_set_language(const char *language);
const char *ui_text(UiText key);
void ui_deinit(void);
