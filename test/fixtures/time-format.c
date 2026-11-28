#include "time-format.h"
#include <stdlib.h>

int main(int argc, char **argv) {
  if (argc != 3) return 1;
  uint32_t departure = (uint32_t)strtoul(argv[1], NULL, 10);
  uint32_t now = (uint32_t)strtoul(argv[2], NULL, 10);
  char clock[16], countdown[32];
  clock_text(departure, clock, sizeof(clock));
  countdown_text((int32_t)departure - (int32_t)now, countdown, sizeof(countdown));
  printf("%s\n%s\n", clock, countdown);
  return 0;
}
