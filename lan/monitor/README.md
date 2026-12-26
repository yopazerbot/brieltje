# The server's dashboards on a LAN night

`lan.cmd -Monitor` starts two more containers beside the game: Prometheus, which reads the game server's own numbers
every 2 seconds and keeps them for two days, and Grafana, which shows them. Without `-Monitor` nothing changes.

## On the night

The icon "Brieltje game server" on the desktop starts them with the game, and opens **Game night** in the browser once it
is up. The game never waits for it: when the dashboards don't start, one line in the window says so.

1. Log in as `admin` with the admin password of the game.
2. Move the tab to a second monitor, or leave it behind the host page.
3. After the evening: **After the night** (Dashboards, Brieltje) shows it all again, per minute, for two days.

By hand: `.\lan.cmd -Monitor`, then <http://localhost:3030/d/brieltje-game-night?kiosk> (full screen, no menus).
Another port: `.\lan.cmd -Monitor -MonitorPort 3031`.

## What the colours mean

The tile at the top left is the verdict, from the game's tick and the event loop, the worst of the last 10 seconds
(a spike keeps its colour long enough to be seen, and the tile doesn't flicker).

| Tile | What it means | What to do |
|---|---|---|
| **All good** (green) | The tick's p99 is under 30 ms, the event loop's delay under 50 ms. | Nothing. |
| **Busy** (orange) | The tick's p99 is over 30 ms, or the loop's delay over 50 ms. Players don't feel it yet. | Nothing yet. |
| **Slow** (red) | The tick's p99 is over 45 ms (its budget is 50), or the loop's delay over 100 ms. | Red for more than a few seconds: close the big screen's extra watch views first. Who lags is on the host page. |
| **No answer** (red) | Prometheus could not read the game. | Look at the lan.cmd window. Docker restarts the game after a crash. |

The blue bands across the charts are the games being played (Zombies, Steal the flag...). A spike reads against them.

## What is measured

The game server (`web/server/metrics.mjs`, `web/server/linkQuality.mjs`), counts only. No player's name, address,
session or text is in any number or label.

| Number | What it tells you |
|---|---|
| `brieltje_tick_seconds{stat}` | A game tick's mean, p99 and slowest since the last scrape. Over 50 ms everyone stutters. |
| `brieltje_tick_duration_seconds` | Every tick as a histogram, for the evening's percentiles. |
| `brieltje_ticks_slow_total{over}` | Ticks over 30 ms and over 50 ms since the start. |
| `brieltje_event_loop_delay_seconds{stat}` | How late the server runs anything: a busy loop answers everyone late. |
| `brieltje_event_loop_utilization` | The share of time the server was busy (1 = one core full). |
| `brieltje_players{place}` | Players in the house (the open world), in players' rooms, in the duel's rooms. |
| `brieltje_games{place}`, `brieltje_watchers` | Games running; the admin's watch views open. |
| `brieltje_game_on{place,kind,phase}` | The game being played. It draws the bands. |
| `brieltje_zombies_up{place}`, `brieltje_vehicles_in_use{kind}` | Zombies standing; cars, bikes, horses, helicopters in use. |
| `brieltje_ws_opened_total`, `brieltje_ws_closed_total{why}` | Connections opened and closed: the page left, the server closed it, or it was lost. |
| `brieltje_reconnects_total` | Players back after their connection was lost. |
| `brieltje_link_rtt_seconds{stat}` | The players' round trip to the server: median, p95, slowest. Over 150 ms a player feels it. |
| `brieltje_link_slow_players` | How many players are over 150 ms now. |
| `brieltje_link_pongs_missed_total` | Pings a page did not answer within 2 s: Wi-Fi trouble. |
| `brieltje_messages_in_total{type}` | Messages from the pages, by the server's own list of types. |
| `brieltje_messages_dropped_total` | Messages dropped by the rate limits: a page sends too fast. |
| `brieltje_bytes_in_total`, `brieltje_bytes_out_total`, `brieltje_messages_out_total` | What the game receives and sends. |
| `brieltje_http_requests_total{code}`, `brieltje_static_bytes_total` | HTTP answers by class, and the game's files sent (the first load of 30 phones is the evening's heaviest moment). |
| `process_resident_memory_bytes`, `brieltje_heap_*`, `brieltje_external_bytes`, `brieltje_array_buffers_bytes` | The server's memory. |
| `process_cpu_*_seconds_total` | The server's processor time. |
| `brieltje_gc_total{kind}`, `brieltje_gc_seconds_total{kind}`, `brieltje_gc_pause_max_seconds` | Garbage collections and their pauses. |
| `process_start_time_seconds`, `brieltje_uptime_seconds` | When the server started. |
| `brieltje_metrics_build_seconds` | What the previous scrape cost the server. |

## This PC's own numbers

From inside Docker, Prometheus sees Docker's Linux layer, not Windows. So `lan/start.ps1` reads three things from Windows'
own counters every 2 seconds (`lan/pc.ps1`): the processor, the free memory and the bytes through the players' network
adapter. It writes them to one small file. Caddy hands that file to Prometheus on 127.0.0.1 (`pc.caddy`), and only to
who asks for it as `host.docker.internal`. Nothing is installed.

Each number carries the moment it was read, so when the script stops, the lines in the charts stop too. When something
else already uses port 9182, the window says so and the dashboards go without these numbers.

They have the names that `windows_exporter` gives them. That program (MIT licence, 33 MB) would add temperatures, single
programs and services, and needs a download. The night doesn't need it.

## Where it listens

| What | Where | From the hall's network |
|---|---|---|
| The game (players) | Caddy on this PC, port 443 (or `-Http`'s port) | Yes, as always |
| The game's metrics | port 9464 inside the compose network only (not published) | No |
| Prometheus | port 9090 inside the compose network only (not published) | No |
| Grafana | 127.0.0.1:3030 on this PC | No |
| This PC's own numbers | 127.0.0.1:9182 on this PC | No |

On brieltje.be (Railway) `METRICS_PORT` is not set: no metrics listener runs there.

Grafana: anonymous access off, sign-up off, only `admin` with tonight's password (`start.ps1` sets it again at every
start, through the container's standard input). Nothing phones home and nothing needs the internet on the night:
usage reports, update checks (Grafana's and the plugins'), the plugin catalogue and preinstalled plugins, plugin
signing keys fetched online, gravatar pictures, the news feed, feedback links, external snapshots, public dashboards
and cloud migration are all off (`compose.yaml`). Every panel the dashboards use ships with Grafana. The alerts only
colour the dashboard and fill Grafana's own alert list: no contact point is set up and there is no mail server.

## The versions

| Image | Version | Digest | Licence |
|---|---|---|---|
| `prom/prometheus` | v3.13.5 (long-term support until July 2027) | `sha256:aafa9d694e6a883c02db516d9f6e5b84e14195f49a2a6456a4cca815edda72b9` | Apache-2.0 |
| `grafana/grafana` (OSS) | 13.3.1 | `sha256:0615ec4fbd4072004b7d86b46ded63013a74b7d6eb1119273dd89e8fa25c13cf` | AGPL-3.0 |

Both run unmodified, on this PC, for its owner: nothing of theirs is changed or offered to others, so neither licence
asks for anything to be published. Change a version only together with its digest (`docker buildx imagetools inspect
<image>:<tag>`), after reading its release notes.

## Changing the dashboards

They are made by `node lan/monitor/dashboards.mjs` into `grafana/dashboards/`. Changes made in Grafana's screens are not
kept: change `dashboards.mjs`, run it, and start again.
