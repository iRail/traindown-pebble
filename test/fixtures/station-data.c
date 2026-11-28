#include "station-data.h"
#include <stdio.h>
#include <string.h>

static size_t read_file(void *context, uint32_t offset, uint8_t *buffer, size_t size) {
  FILE *file = context;
  if (size > 5 * STATION_TEXT_MAX || fseek(file, offset, SEEK_SET) != 0) return 0;
  return fread(buffer, 1, size, file);
}

int main(int argc, char **argv) {
  if (argc != 3) return 1;
  FILE *file = fopen(argv[1], "rb");
  if (!file) return 1;
  fseek(file, 0, SEEK_END);
  size_t size = ftell(file);
  StationCatalog catalog;
  if (!station_catalog_open(&catalog, read_file, file, size, argv[2])) { fclose(file); return 2; }
  for (uint16_t i = 0; i < catalog.count; i++) {
    char name[STATION_TEXT_MAX], label[STATION_TEXT_MAX];
    if (!station_catalog_get(&catalog, i, name, label)) { fclose(file); return 2; }
    if (i % 100 == 0 || i + 1 == catalog.count) {
      char recent[STATION_TEXT_MAX];
      if (!station_catalog_find(&catalog, name, recent) || strcmp(recent, label) != 0) { fclose(file); return 3; }
    }
    printf("%s\t%s\n", name, label);
  }
  char missing[STATION_TEXT_MAX];
  if (station_catalog_find(&catalog, "~No such station~", missing)) { fclose(file); return 3; }
  fclose(file);
  return 0;
}
