#include "ui-catalog.h"
#include <stdio.h>
#include <stdlib.h>

int main(int argc, char **argv) {
  if (argc != 2) return 1;
  FILE *file = fopen(argv[1], "rb");
  if (!file) return 1;
  fseek(file, 0, SEEK_END);
  size_t size = ftell(file);
  rewind(file);
  char *bytes = malloc(size ? size : 1);
  const char *strings[UI_COUNT];
  if (!bytes || fread(bytes, 1, size, file) != size) return 1;
  fclose(file);
  if (!ui_catalog_parse(bytes, size, strings)) { free(bytes); return 2; }
  char platform[44];
  snprintf(platform, sizeof(platform), strings[UI_PLATFORM], "10a");
  printf("%s\n%s\n%s\n", strings[UI_DEPARTS_IN], platform, strings[UI_SAVE_CONFIGURATION]);
  free(bytes);
  return 0;
}
