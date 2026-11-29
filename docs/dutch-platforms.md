# Dutch platform investigation

Checked on 29 November 2026 with `gtfs2lc` 2.5.0 and `@irail/planner` 0.3.0. No networking changes are needed for this finding.

The original [OVapi Dutch GTFS](https://gtfs.ovapi.nl/nl/gtfs-nl.zip) contains `platform_code` in `stops.txt`, as defined by the [GTFS reference](https://gtfs.org/documentation/schedule/reference/#stopstxt). Examples read directly from the archive:

| Station | Raw stop ID | Parent station | Platform code |
| --- | --- | --- | --- |
| Amsterdam Centraal | `2992168` | `stoparea:18188` | `1` |
| Amsterdam Centraal | `2992169` | `stoparea:18188` | `10` |
| Amsterdam Centraal | `2992170` | `stoparea:18188` | `10a` |
| Amsterdam Centraal | `2992171` | `stoparea:18188` | `10b` |

The archive was inspected with HTTP range requests (about 1.6 MB transferred). Platform codes must remain strings: suffixes such as `a` and `b` matter.

The [published Dutch manifest](https://irail.github.io/traindown-pebble/nl-rail/manifest.jsonld) pointed to release `nl-rail-20261128T171826000Z-8ab0676d7e6d`. Its `stops.arrow` has only `name`, `lat`, `lon`, `parentIdx`, `minTransferTime`, `iri` and `regionIri`. Stop `2992170`, for example, retains its name, position and parent but loses `platform_code=10a`.

The loss happens in the converter: `gtfs2lc` 2.5.0 reads `stop.platform_code` into `platformCode` in `lib/arrow/dictionaries.js`, but `lib/arrow/definitions.json` omits that field from the serialized stops schema. This repository's `prepareRailGtfs()` preserves the raw stop rows; it does not remove the platform column. `trimRelease()` clips connection pages, not stop metadata.

There is a second limitation in planner 0.3.0. `src/realtime.mjs` derives platform labels from a known station ID followed by an underscore and suffix, such as the Belgian stop convention. Numeric Dutch IDs such as `2992170` are opaque and have no such suffix. `src/planner-service.mjs` obtains ride-end platforms from that real-time overlay; scheduled platforms have no generic lookup either. The public connection API resolves platform stops to their parent station, so the app cannot reconstruct the missing platform from a station name.

The companion copies `ride.from.platform` and `ride.to.platform` to the watch board and trip details. It substitutes `?` for unknown values. The display layer is not discarding available codes.

A locally retained GTFS-RT snapshot from 28 November also names numeric platform-level stop IDs: for example `2992195`, which maps to platform `7b` at Amsterdam Centraal in the source GTFS. Thus the real-time assignment can be resolved through the stop-code lookup once that metadata is retained; it must not be guessed from the numeric ID.

The latest npm releases checked on 29 November are still converter 2.5.0 and planner 0.3.0; there is no newer published version to upgrade to for this fix.

The required fix is upstream of the watch:

1. Preserve an optional string `platformCode` in the converter's stop table (or an agreed stop-platform extension).
2. Have the planner load this metadata and use the scheduled boarding/alighting stop's code when available.
3. For a real-time reassignment, resolve the updated stop ID and use that stop's platform code, taking priority over the scheduled platform. Retain the Belgian suffix fallback for older datasets.
4. Republish the datasets and test a Dutch timetable-only preview, live platform changes and both departure/arrival labels.

Do not rename raw Dutch stop IDs to encode platform labels: that would break matching against the public GTFS-RT feed. Do not infer a platform from an arbitrary numeric ID or substitute the planned platform when a real-time reassignment cannot be resolved.
