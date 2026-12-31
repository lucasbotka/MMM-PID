# MMM-PID

[![Lint](https://github.com/lucasbotka/MMM-PID/actions/workflows/lint.yml/badge.svg)](https://github.com/lucasbotka/MMM-PID/actions/workflows/lint.yml)

*MMM-PID* is a module for [MagicMirror²](https://github.com/MagicMirrorOrg/MagicMirror) that displays real-time departure boards for public transport stops within the [PID](https://pid.cz/) system. Using the free Golemio API, it shows departure times, including any current delays, for Prague and the surrounding region in the Czech Republic.


## Screenshots

Departures|With a service notice
:---:|:---:
![Departure board with three stops, two departures are delayed](./pid_module_screenshot.png)|![Departure board with a service notice under one of the stops](./pid_module_notices.png)

## Installation

Requires MagicMirror² 2.25 (October 2023) or newer. Tested with 2.25, 2.34 and 2.38 - the other versions in between should work too, but older ones are not guaranteed.

Go to the modules directory and clone the repository:

```bash
cd ~/MagicMirror/modules
git clone https://github.com/lucasbotka/MMM-PID.git
```

### Update

Go to the MMM-PID directory and pull the update:

```bash
cd ~/MagicMirror/modules/MMM-PID
git pull
```

Then restart MagicMirror.

## Configuration

*MMM-PID* uses the Golemio [API](https://api.golemio.cz/docs/openapi/). You can obtain your key for free [here](https://api.golemio.cz/api-keys/auth/sign-in).

To use this module, you have to add a configuration object to the modules array in the `config/config.js` file.

In order to display departure boards for specific stops, you need to find their ID [here](https://pid.cz/en/opendata/) in the PID stop list (XML or JSON file). To ensure you have the correct direction and platform, you can use this [map](https://pid.cz/zastavky-pid/).

### Example configuration


```js
{
			module: 'MMM-PID',
			position: 'top_right',
			header: "Departure board",
			config: {
				apiKey: "YOUR_GOLEMIO_API_KEY", 
				stops: [
					{
						aswIds: '897/101', //Černý most - Metro
						allowed_routes: [ ], 
						maxDepartures: 3
					},
					{
						aswIds: '1827_2', // Brandýs nad Labem náměstí
						customName: 'Brandýs náměstí',
						allowed_routes: [ '367' , '375' ],
						maxDepartures: 3
					},
					{
						aswIds: '474/3', // Nádraží Vysočany
						allowed_routes: [ ],
						maxDepartures: 3
					}
				],
				minutesAfter: 160,
				updateInterval: 60000, // 1 min
				departureTime: "predicted",
				showIcons: true,
				showWheelchairIcon: false,
				showAirConditionedIcon: false,
				showInfotexts: true
			}
		},
```
### Configuration options

Option|Description
------|-----------
`apiKey`| Your Golemio API [key](https://api.golemio.cz/api-keys/auth/sign-in)
`stops`| Array of stop objects (see below)
`minutesAfter`| How many minutes ahead departures should be fetched (default: `160`, maximum: `4320`, i.e. 3 days)
`updateInterval`| How often to refresh departures in milliseconds (default: `60000`, minimum: `30000`)
`departureTime`| Which time the clock column shows: `"predicted"` - expected departure with the delay already included, or `"scheduled"` - timetable time. See [How to read the board](#how-to-read-the-board) (default: `"predicted"`)
`showIcons`| Show a transport type icon next to each stop name (default: `true`)
`showWheelchairIcon`| Show a wheelchair icon after the destination of accessible trips (default: `false`)
`showAirConditionedIcon`| Show a snowflake icon after the destination of air-conditioned trips (default: `false`)
`showInfotexts`| Show PID service notices (closures, route changes) under the name of the stop they concern. See [Service notices](#service-notices) (default: `true`)

Each object in the `stops` array supports the following options:

Option|Description
------|-----------
`aswIds`| Stop ID from the PID stop list. Required - entries without it are skipped
`customName`| Replace the stop name coming from the API with your own text. Omit it to keep the API name (default)
`allowed_routes`| Only show these line numbers. Empty array means all lines. Eg. `[ '375', '367' ]`. On large interchanges use an `aswIds` with the platform number (`897/101`, not `897`) - the API caps a response at 100 departures, so a whole-node query can run out before a less frequent line shows up
`maxDepartures`| Maximum number of departures to display for this stop. Set it to `0` to hide the stop without removing it from the config - no requests are sent for it either (default: `5`)

> **Note:** Canceled trips and vehicles currently standing at the stop are not displayed.

The module comes with Czech and English texts and follows the `language` set in your MagicMirror config. Any other language gets the English ones, except for the loading message, which MagicMirror translates itself.

### Keeping the API key out of the browser

MagicMirror sends `config.js` to every browser that opens the mirror, including the keys in it. With MagicMirror 2.38.0 or newer you can leave yours out. Put it into a `config/config.env` file in your MagicMirror folder:

```bash
SECRET_GOLEMIO=your_key
```

and refer to it in `config/config.js`. The name has to start with `SECRET_`:

```js
apiKey: "${SECRET_GOLEMIO}",
```

Older MagicMirror versions do not hide the key this way by default, and it does not work with `cors: "allowAll"`. It keeps the key out of the browser, but it is no protection against someone on your network deliberately looking for it - limit who can open the mirror with `ipWhitelist`.

## How to read the board

Each row shows the line, destination, departure time, countdown and, for delayed trips, a red `+X` with the delay in whole minutes.

The countdown is always the real expected time until departure, with the delay included. Under 30 seconds it shows `<1`. The `departureTime` option only changes the clock column. For a tram scheduled at 21:49 that runs 1 minute late:

`departureTime`|Row|Meaning
------|------|------
`"predicted"` (default)|`21:50  2 min  +1`|Expected to leave at 21:50. The delay is already included in the time - `+1` only tells you the trip is late, do not add it again
`"scheduled"`|`21:49  2 min  +1`|Timetable says 21:49, the trip is 1 minute late, so it leaves around 21:50

Trips without live vehicle tracking show the timetable time in both modes and no delay.

### Service notices

When PID publishes a notice for one of your stops, it appears under the stop name with a yellow warning triangle, for example "Today there is no service here from 4:30 until 7:00". Notices come with the departures, so they cost no extra API requests.

- A notice is shown even when the stop has no departures to list, or when `allowed_routes` filters all of them out - it is often the reason they are missing. It may therefore concern a line you don't follow: the API only says which stop a notice belongs to, not which line.
- If your `aswIds` covers a whole node (`897`) and the notice only some of its platforms, their numbers come first: "Platf. 11, 13–17: ...". When the node contains several stops, their names are added: "Praha-Vysočany (1): ...". Platforms without a number, mostly metro, read as "Muzeum (part): ...".
- When several entries in `stops` share one `aswIds`, only the first one shows the notice. The others stay hidden while they have no departures.
- At most two notices per stop are shown, each cut after four lines.
- Mirrors set to Czech get the Czech text, others the English one if PID provides it.
- Only notices tied to a stop are available. Incidents reported for a whole line, such as a broken-down train, are not shown.

Set `showInfotexts: false` to turn them off.

## Styling

Add these to `config/custom.css` in your MagicMirror folder.

**Board size.** Everything on the board is sized relative to one font size, so a single line scales text, icons, spacing and width together:

```css
.pid-departures {
  font-size: 0.75rem;
}
```

**Board width.** The board keeps a fixed width so the modules around it don't move when destinations change. To make it only as wide as its content:

```css
.pid-departures::before {
  content: none;
}
```

**Weather forecast sticks to the left (MagicMirror 2.38.0 only).** In a right region, the forecast doesn't line up with the other modules. This is a bug in MagicMirror 2.38.0, already fixed in its development version. Until you update, add the following. You can remove it afterwards:

```css
.region.right .weather .weather-forecast,
.region.right .weather .weather-hourly {
  margin-left: auto;
}
```

## Developer commands

- `npm install` - Install all dependencies.
- `node --run lint` - Run linting and formatter checks.
- `node --run lint:fix` - Fix linting and formatter issues.
- `node --run test` - Run linting and formatter checks.


## Contributing

If you find any problems, bugs or have questions, please [open a GitHub issue](https://github.com/lucasbotka/MMM-PID/issues) in this repository.

Pull requests are of course also very welcome 🙂

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE.md) file for details.
