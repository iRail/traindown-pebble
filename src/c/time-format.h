#pragma once

#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <time.h>

// The phone sends UTC epoch seconds, including any delay exactly once.
// Clock labels use the watch's timezone; countdowns use the unchanged instants.
static inline void clock_text(uint32_t timestamp, char *buffer, size_t size) {
  time_t value = timestamp;
  strftime(buffer, size, "%H:%M", localtime(&value));
}

static inline void countdown_text(int32_t remaining, char *buffer, size_t size) {
  long hours = remaining / 3600, minutes = (remaining % 3600) / 60, seconds = remaining % 60;
  if (hours) snprintf(buffer, size, "%ldh %ldm %lds", hours, minutes, seconds);
  else if (minutes) snprintf(buffer, size, "%ldm %lds", minutes, seconds);
  else snprintf(buffer, size, "%lds", seconds);
}
