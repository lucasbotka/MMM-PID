# Changelog

All notable changes to this project are documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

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

[Unreleased]: https://github.com/lucasbotka/MMM-PID/compare/v1.1.0...HEAD
[1.1.0]: https://github.com/lucasbotka/MMM-PID/compare/v1.0.1...v1.1.0
[1.0.1]: https://github.com/lucasbotka/MMM-PID/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/lucasbotka/MMM-PID/releases/tag/v1.0.0
