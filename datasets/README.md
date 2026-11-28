# Railway dataset publishing

The [daily workflow](../.github/workflows/publish-datasets.yml) publishes public railway schedules as Linked Connections **2.0-alpha** using the npm release **gtfs2lc 2.5.0**. The registry is [networks.json](networks.json).

The initial networks are:

| Network | Static timetable | Live TripUpdates | Attribution and coverage |
| --- | --- | --- | --- |
| Belgium · SNCB/NMBS | Existing iRail-cdn manifest | Advertised by iRail-cdn | [iRail-cdn](https://github.com/iRail/iRail-cdn); no Belgian data is copied or converted here. |
| Netherlands · NS and regional rail | OVapi national GTFS, reduced to rail | OVapi `trainUpdates.pb` | [Source README](https://gtfs.ovapi.nl/README); contributing operator licences apply. |
| France · SNCF TGV, Intercités and TER | SNCF national GTFS, reduced to rail | French national access point proxy | [Source dataset](https://transport.data.gouv.fr/datasets/horaires-sncf); ODbL and particular SNCF conditions. TER realtime coverage varies. |
| Finland · passenger rail | Digitraffic `gtfs-passenger-stops.zip` | Digitraffic `gtfs-rt-updates` | [Digitraffic](https://www.digitraffic.fi/en/railway-traffic/), CC BY 4.0. This static archive matches realtime stop sequences. |

All configured endpoints are public and require no API credentials. The builder verifies that a current TripUpdates snapshot decodes and that its trip IDs match the retained rail timetable. A valid empty snapshot is accepted, since a railway can have no active trains. Snapshot match counts and timestamps are recorded in each release's `build.json`; this check does not establish realtime coverage for every train or validate the phone planner's overlay behavior.

## Enable publishing

1. Push the workflow and build scripts to `main`.
2. In repository **Settings → Pages → Build and deployment**, select **GitHub Actions**.
3. Run **Actions → Publish railway datasets → Run workflow** for the first publication.

The workflow subsequently runs daily at **08:37 UTC**, and when its inputs change on `main`. Pull requests run offline fixture tests. GitHub can delay scheduled jobs; the published coverage times are authoritative.

Node **24.22.3 or newer** is required for the isolated build tools. Their dependencies and lockfile live in `scripts/datasets/`, separately from the watch application's dependencies. The workflow installs with `npm ci --ignore-scripts`.

The default project Pages URLs are:

- `https://irail.github.io/traindown-pebble/networks.json` — network selection catalogue, status, coverage, station-list URLs and attribution.
- `https://irail.github.io/traindown-pebble/sources.json` — planner-compatible source index containing usable networks, including the external Belgian manifest.
- `https://irail.github.io/traindown-pebble/<network-id>/manifest.jsonld` — current LC2 timetable for a generated network.
- `https://irail.github.io/traindown-pebble/<network-id>/releases/<release-id>/` — immutable Arrow tables, connection pages, `manifest.jsonld`, `stations.json` and `build.json`.
- `https://irail.github.io/traindown-pebble/failures.json` — feed failures from the latest build.

The workflow obtains the delivery URL from Pages, including custom domains and project subpaths. The stable identity namespace is configured separately as `identityBase` in the registry; changing the delivery URL does not change entity identifiers.

## Time window and rail filtering

Each run publishes connections **departing in `[build start, build start + 48 hours)`**. Arrivals may occur after the cutoff when their connection departs inside the window. The converter selects whole service days; the publisher derives the necessary lookback from GTFS times, includes overnight trips from previous service days, and trims the Arrow pages to the exact UTC window. It updates both manifests, page bounds and Arrow metadata, and removes empty pages. Agency timezones determine service dates, including daylight-saving changes.

Only GTFS rail routes (`route_type=2` or extended types `100–199`) are retained. Bus replacement routes, metros, trams, buses and ferries are excluded. Trips without service in the conversion horizon, unrelated stops and unrelated transfers are removed before conversion. Parent stations and raw GTFS identifiers are preserved. Relevant frequency-based services and pathways currently fail conversion rather than being silently dropped, because the pinned converter does not implement them.

The exported station JSON preserves station IDs, full Unicode names and coordinates. It is sorted for discovery. The phone uses `@irail/planner` 0.3.0 and loads the manifest selected in the settings system picker. `node scripts/build-stations.mjs` generates compact offline watch indexes for the same four systems, with font and buffer limits applied; rebuild the app to ship station changes. New installs guess a system from the phone/watch locale, while existing saved Belgian routes remain unchanged.

A daily refresh of a 48-hour export leaves roughly 24 hours of future coverage just before the next run. A failed run consumes that margin. Clients must inspect `coverageStart` and `coverageEnd` instead of assuming the dataset always extends 48 hours ahead.

## Validation and failure recovery

Before publishing, the builder checks LC2 schemas and release metadata, stop hierarchies, dictionary references, connection ordering, exact departure bounds, manifests, and realtime identifier templates. Upstream ZIPs, GTFS CSVs, logs and raw realtime snapshots are excluded from the Pages artifact. The source archive checksum, converter version, requested window, retained row counts and source licences are recorded in `build.json`.

After a successful deployment, Actions caches that deployed site. A later build can carry forward a validated, unexpired dataset when its source fails, retaining its original generation time and coverage and marking it `retained`. Expired data is not offered in the source index. If a network has no usable previous release, it is marked `unavailable`; other networks can still publish. If every generated network fails without a usable previous release, deployment is blocked and the existing site stays in place. Feed failures appear as workflow warnings, in the job summary and in `failures.json`.

Actions caches can be evicted; recovery is best effort when a cache is unavailable. A successful rebuild also retains the preceding unexpired release so clients using cached manifests can finish loading its files. Retention is bounded to the new release and one preceding release per network. The complete site must remain below the **900 MB** build budget, leaving headroom under GitHub Pages' 1 GB limit. Generated datasets are uploaded as a Pages artifact, not committed to Git.

## Local use

From the repository root:

```sh
npm ci --prefix scripts/datasets --ignore-scripts
npm test --prefix scripts/datasets
node scripts/datasets/build.mjs
```

The default output is `build/datasets-site/`; temporary files and converter logs are in `build/datasets-work/`. To use a different delivery URL or a previous deployment:

```sh
node scripts/datasets/build.mjs \
  --base-url https://example.org/my-project/ \
  --previous build/datasets-previous
```

For a reproducible offline build, use `--archives <directory>` with `<network-id>.zip` files, `--realtime-dir <directory>` with `<network-id>.pb` snapshots, and `--now <ISO timestamp>`. `--registry <file>` selects a different registry; `--out` and `--work` select separate generated directories. Outputs and work directories must be beneath the repository's `build/` directory or the system temporary directory.

To add a network, provide its persistent `id` and `sourceId`, display name, country, single agency timezone, matching public static and TripUpdates URLs, documentation, licence and attribution. Build it locally and inspect both the converter log and realtime match counts before enabling it. Feeds requiring API keys or non-GTFS realtime adapters are outside the current publisher's scope.
