# Kinetic: F1 Live Timing Dashboard

A live Formula 1 pit wall that runs in your browser. It shows timing, a moving track map, team radio and race control in one page, with no build step.

## Features

- **Timing tower:** positions, gaps, intervals, lap times, sectors, mini sectors and tyres
- **Track map:** live car positions with zoom, rotate and driver focus, plus safety car and medical car icons
- **Telemetry HUD:** speed, gear, RPM, braking and an estimated overtake/boost mode
- **Battles:** cars running close together, compared lap by lap and sector by sector
- **Team radio:** clips with transcripts, filtered by driver
- **Stats:** tyre strategy, speed trap and flying lap views
- **Race control:** messages filtered by flags, penalties and blue flags
- **Session info:** lap count, session clock, weather and track status colours

## Getting started

The app is plain HTML, CSS and JavaScript. Serve the folder with any static web server:

```bash
git clone https://github.com/incnexios/kineticf1html.git
cd kineticf1html
python -m http.server 8000
```

Then open `http://localhost:8000` and choose the timing page. Live data only appears while the feeds are sending it, usually during a race weekend.

Phones are redirected to `/mobile-timing.html`, so keep that file at the site root.

## Data sources

| Source | Used for |
| --- | --- |
| Kinetic worker (Cloudflare) | Timing, session, weather, race control |
| pitwall.me | Car positions and telemetry |
| f1pedia.com | Team radio and backup positions/telemetry |
| MultiViewer API | Circuit maps |
| OpenF1 | Backup circuit and session data |

These are external services and may change or stop working at any time.

## Track map options

Add these to the page URL:

| Option | Effect |
| --- | --- |
| `?src=main` or `?src=fp` | Force the position source |
| `?buf=1500` | Set the playback delay in milliseconds |
| `?circuit=KEY` | Force a circuit key |

## Notes

The overtake and boost indicator is an estimate calculated from telemetry, not official data.

## Disclaimer

This is an unofficial fan project. It is not affiliated with Formula 1, the FIA or any team. F1 and related marks belong to their respective owners.
