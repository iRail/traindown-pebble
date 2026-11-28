#include "station-data.h"
#include <stdio.h>
#include <stdlib.h>

int main(int argc, char **argv) {
  if (argc != 3) return 1;
  FILE *file = fopen(argv[1], "rb");
  if (!file) return 1;
  fseek(file, 0, SEEK_END);
  size_t size = ftell(file);
  rewind(file);
  char *data = malloc(size + 1);
  StationEntry *entries = malloc(sizeof(*entries) * (size + 1));
  if (!data || !entries) return 1;
  if (fread(data, 1, size, file) != size) return 1;
  fclose(file);
  size_t count = station_data_parse(data, size, entries, size + 1, argv[2]);
  for (size_t i = 0; i < count; i++) printf("%s\t%s\n", data + entries[i].name, data + entries[i].label);
  free(entries);
  free(data);
  return count ? 0 : 2;
}
