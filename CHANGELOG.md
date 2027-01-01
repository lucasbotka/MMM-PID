# Changelog

All notable changes to this project are documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed

- README: removed the weather forecast workaround. MagicMirror 2.39.0 fixes the bug, so you can delete it from your `custom.css` after updating.

## [1.3.1] - 2026-12-31

### Changed

- README: the module requires MagicMirror 2.25 or newer.

### Fixed

- Mirrors set to Czech no longer get service notices in English on MagicMirror 2.34 and older.
- A service notice that concerns only part of a whole-node stop no longer reads as if the entire node were affected. At Můstek, a closed tram stop looked like a closed metro station.
- In nodes with several stops, a service notice now names the stop as well as the platform. In Vysočany, both the railway and the metro station have a platform 1.
- Two entries in `stops` with the same `aswIds` no longer show the same service notice twice.
- When the system clock is set back while the module is hidden, departures are refreshed right after it is shown again. The next refresh used to wait for as long as the clock had moved.

## [1.3.0] - 2026-12-31

### Added

- PID service notices (closures, route changes) are now shown under the name of the stop they concern, even when no departures are left to list. No extra API requests. Turn them off with the new `showInfotexts: false` option.

### Fixed

- A crafted request could still get around the 1.2.0 protection and read back an API key stored in a `SECRET_` variable. Such requests are now ignored.
- Carons and accents on capital letters in destination names are no longer cut off ("Českomoravská" looked like "Ceskomoravská").

## [1.2.0] - 2026-12-28

### Added

- README: how to keep the API key out of the browser with a `SECRET_` variable (MagicMirror 2.38.0 or newer).

### Changed

- The board now has a fixed width, so the modules around it no longer move when destinations change. The README shows how to bring back the old behaviour in `custom.css`.
- Messages (loading, errors, no departures) keep the width of the board and line up with its left edge. A long error used to stretch the whole region across the mirror.
- A stop with `maxDepartures: 0` no longer sends API requests and no longer shows its errors.
- README: the weather forecast sticking to the left is a bug in MagicMirror 2.38.0, the workaround can be removed after updating.

### Fixed

- An API key containing a line break is no longer printed on the mirror and in the log. The board says the key contains invalid characters and stops polling.
- A crafted request from another device can no longer make the module send back an API key stored in a `SECRET_` variable.
- Mirrors set to a language other than Czech or English now get the English texts instead of the Czech ones.
- `minutesAfter` above the API maximum of 4320 is lowered to it instead of ending with "HTTP 400". Values that are not a number fall back to the default.
- An `updateInterval` above about 24 days no longer makes the module poll nonstop.
- A delay of 100+ minutes no longer sticks out past the edge of the board.

## [1.1.0] - 2026-12-08

### Added

- New `departureTime` option. The default `"predicted"` keeps the current behaviour (departure time with the delay already included), `"scheduled"` shows the timetable time instead, so the red `+X` reads as an addition to it. The countdown always includes the delay.
- README section "How to read the board" explaining the time, countdown and delay columns.

### Changed

- Departures less than 30 seconds away show `<1 min` instead of `0 min`, the same way official PID boards do.

### Fixed

- The countdown no longer freezes between two data refreshes. The board redraws itself every 20 seconds without extra API requests, and departures that have already left disappear right away instead of waiting for the next refresh.
- A single failed request (short network outage, timeout) no longer replaces a stop with an error message. The last loaded departures stay on the board and the error is shown only after three update intervals without fresh data.
- When the MagicMirror server stops answering altogether, the board now says "No response from the server" instead of slowly emptying and ending with "No departures matching your criteria".
- Two entries in `stops` with the same `aswIds` no longer send the same API request twice.

## [1.0.1] - 2026-11-18

### Fixed

- The departure time no longer shifts out of its column for departures 100 or more minutes away, and a delay of 100+ minutes no longer overflows past the edge of the board.

## [1.0.0] - 2026-11-09

### Changed

- Redesigned departure board: one compact line per departure (line, destination, departure time, countdown) grouped under each stop. The time already includes the delay, which is shown as a red `+X` after the countdown.

### Note

- CSS classes changed (`.pid-departures-table`, `.departs-in-text` and `.pid-departure-time` were removed). If you restyled the module in `custom.css`, update your selectors. The configuration is unchanged.

[Unreleased]: https://github.com/lucasbotka/MMM-PID/compare/v1.3.1...HEAD
[1.3.1]: https://github.com/lucasbotka/MMM-PID/compare/v1.3.0...v1.3.1
[1.3.0]: https://github.com/lucasbotka/MMM-PID/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/lucasbotka/MMM-PID/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/lucasbotka/MMM-PID/compare/v1.0.1...v1.1.0
[1.0.1]: https://github.com/lucasbotka/MMM-PID/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/lucasbotka/MMM-PID/releases/tag/v1.0.0
