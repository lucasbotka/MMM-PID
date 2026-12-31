/* MagicMirror²
 * Module: MMM-PID
 *
 * By Lukas Botka
 * MIT Licensed.
 */

// Floor for updateInterval - a typo like 60 (meant as seconds) would otherwise poll hundreds of times a second
const MIN_UPDATE_INTERVAL = 30000
// Browser timers hold a signed 32-bit delay - anything above it fires immediately and would poll nonstop
const MAX_UPDATE_INTERVAL = 2 ** 31 - 1
// API cap (3 days), higher values are rejected with HTTP 400
const MAX_MINUTES_AFTER = 4320
const DEFAULT_MAX_DEPARTURES = 5
// Local redraw between polls - keeps countdowns moving and drops departed rows without touching the API
const RENDER_INTERVAL = 20000
// A stop falls back to an error once its data is this many update intervals old or this many polls went unanswered
const STALE_AFTER_INTERVALS = 3
// Keeps notices from pushing other modules off the mirror - the API sends the most severe ones first
const MAX_INFOTEXTS = 2
// Hlavní nádraží has over 20 platforms - listing them all would push the notice itself past its line limit
const MAX_PLATFORMS = 10
const DEPARTURE_TIME_MODES = ["predicted", "scheduled"]
// Pinned to Prague - a mirror running in UTC (e.g. Docker) would otherwise shift every departure time
const TIME_FORMAT = new Intl.DateTimeFormat("cs-CZ", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Prague" })

Module.register("MMM-PID", {
  defaults: {
    apiKey: "YOUR_GOLEMIO_API_KEY",
    stops: [
      {
        aswIds: "1973_2",
        allowed_routes: [],
        maxDepartures: DEFAULT_MAX_DEPARTURES,
      },
    ],
    minutesAfter: 160,
    updateInterval: 60000, // 1 minute
    departureTime: "predicted",
    showIcons: true,
    showWheelchairIcon: false,
    showAirConditionedIcon: false,
    showInfotexts: true,
  },

  start: function () {
    this.departures = {}
    this.errors = {}
    this.fetchedAt = {}
    this.unanswered = {}
    this.authError = null
    this.lastFetch = 0
    this.config.updateInterval = this.sanitizedUpdateInterval()
    this.config.departureTime = this.sanitizedDepartureTime()
    this.config.minutesAfter = this.sanitizedMinutesAfter()
    if (!this.config.apiKey || this.config.apiKey === "YOUR_GOLEMIO_API_KEY") {
      this.configError = "NO_API_KEY"
      return
    }
    const stops = this.sanitizedStops()
    if (stops.length === 0) {
      this.configError = "NO_STOPS"
      return
    }
    // maxDepartures 0 hides a stop - do not spend requests on it or show its errors
    this.config.stops = stops.filter(stop => stop.maxDepartures > 0)
    if (this.config.stops.length === 0) {
      this.configError = "NO_DEPARTURES"
      return
    }
    this.getDepartures()
    this.scheduleUpdates()
  },

  sanitizedUpdateInterval: function () {
    const interval = Number(this.config.updateInterval)
    if (!Number.isFinite(interval)) {
      Log.warn(`${this.name}: updateInterval is not a number, falling back to ${this.defaults.updateInterval} ms`)
      return this.defaults.updateInterval
    }
    if (interval < MIN_UPDATE_INTERVAL) {
      Log.warn(`${this.name}: updateInterval ${this.config.updateInterval} is below the ${MIN_UPDATE_INTERVAL} ms minimum, clamping`)
      return MIN_UPDATE_INTERVAL
    }
    if (interval > MAX_UPDATE_INTERVAL) {
      Log.warn(`${this.name}: updateInterval ${this.config.updateInterval} is above the ${MAX_UPDATE_INTERVAL} ms maximum, clamping`)
      return MAX_UPDATE_INTERVAL
    }
    return interval
  },

  sanitizedMinutesAfter: function () {
    // parseFloat, not Number - null and "" would otherwise turn into 0
    const minutes = Math.floor(Number.parseFloat(this.config.minutesAfter))
    if (!Number.isFinite(minutes) || minutes < 0) {
      Log.warn(`${this.name}: minutesAfter is not a positive number, falling back to ${this.defaults.minutesAfter}`)
      return this.defaults.minutesAfter
    }
    if (minutes > MAX_MINUTES_AFTER) {
      Log.warn(`${this.name}: minutesAfter ${this.config.minutesAfter} is above the API maximum of ${MAX_MINUTES_AFTER}, clamping`)
      return MAX_MINUTES_AFTER
    }
    return minutes
  },

  sanitizedDepartureTime: function () {
    const mode = String(this.config.departureTime ?? "").trim().toLowerCase()
    if (!DEPARTURE_TIME_MODES.includes(mode)) {
      Log.warn(`${this.name}: departureTime must be one of ${DEPARTURE_TIME_MODES.join(", ")}, falling back to ${this.defaults.departureTime}`)
      return this.defaults.departureTime
    }
    return mode
  },

  // Poll-ready copies of the configured stops - getDom() runs often, so normalize once here
  sanitizedStops: function () {
    const raw = Array.isArray(this.config.stops) ? this.config.stops : []
    const stops = raw
      .filter(s => s && typeof s === "object" && String(s.aswIds ?? "").trim())
      .map(s => ({ ...s, aswIds: String(s.aswIds).trim(), maxDepartures: this.sanitizedMaxDepartures(s) }))
    if (stops.length < raw.length) {
      Log.warn(`${this.name}: dropped ${raw.length - stops.length} stops without a usable aswIds`)
    }
    return stops
  },

  // 0 hides the stop on purpose, anything below it is a config mistake
  sanitizedMaxDepartures: function (stop) {
    if (stop.maxDepartures === undefined || stop.maxDepartures === null) {
      return DEFAULT_MAX_DEPARTURES
    }
    const max = Math.floor(Number(stop.maxDepartures))
    if (!Number.isFinite(max) || max < 0) {
      Log.warn(`${this.name}: maxDepartures for ${stop.aswIds} is not a positive number, using ${DEFAULT_MAX_DEPARTURES}`)
      return DEFAULT_MAX_DEPARTURES
    }
    return max
  },

  scheduleUpdates: function (delay) {
    this.updateTimer = setTimeout(() => {
      this.getDepartures()
      this.scheduleUpdates()
    }, delay ?? this.config.updateInterval)
    if (!this.renderTimer) {
      this.renderTimer = setInterval(() => this.updateDom(), RENDER_INTERVAL)
    }
  },

  stopUpdates: function () {
    clearTimeout(this.updateTimer)
    this.updateTimer = null
    clearInterval(this.renderTimer)
    this.renderTimer = null
  },

  suspend: function () {
    this.stopUpdates()
  },

  resume: function () {
    if (this.configError || this.authError) {
      return
    }
    this.stopUpdates()
    // show() fires resume() even on a module that was never hidden - refetch only stale data
    const age = Date.now() - this.lastFetch
    // Negative after the system clock was set back - waiting it out could take hours
    if (age < 0 || age >= this.config.updateInterval) {
      this.getDepartures()
      this.scheduleUpdates()
    } else {
      this.scheduleUpdates(this.config.updateInterval - age)
    }
    // Countdowns froze while the module was hidden
    this.updateDom()
  },

  getStyles: function () {
    return ["pid.css", "font-awesome.css"]
  },

  getTranslations: function () {
    // MagicMirror falls back to the first entry for languages missing here
    return {
      "en": "translations/en.json",
      "cs": "translations/cs.json",
      "cs-cz": "translations/cs.json"
    }
  },

  getDepartures: function () {
    this.lastFetch = Date.now()
    // Stops sharing an aswIds also share the response - one request per interval is enough
    new Set(this.config.stops.map(stop => stop.aswIds)).forEach((aswIds) => {
      // Reset by any reply - keeps growing only while the helper stays silent
      this.unanswered[aswIds] = (this.unanswered[aswIds] ?? 0) + 1
      this.sendSocketNotification("GET_DEPARTURES", {
        identifier: this.identifier,
        apiKey: this.config.apiKey,
        aswIds: aswIds,
        minutesAfter: this.config.minutesAfter,
      })
    })
  },

  socketNotificationReceived: function (notification, payload) {
    // The node helper broadcasts to every instance of this module, so drop
    // anything that was not requested by this one.
    if (!payload || payload.identifier !== this.identifier) {
      return
    }

    if (notification === "DEPARTURES_DATA" || notification === "FETCH_ERROR") {
      this.unanswered[payload.aswIds] = 0
    }

    if (notification === "DEPARTURES_DATA") {
      const board = this.sanitizeBoard(payload.data)
      if (board) {
        delete this.errors[payload.aswIds]
        this.departures[payload.aswIds] = board
        this.fetchedAt[payload.aswIds] = Date.now()
      } else {
        this.errors[payload.aswIds] = this.translate("BAD_RESPONSE")
      }
      this.updateDom()
    } else if (notification === "FETCH_ERROR") {
      if (payload.status === 401 || payload.status === 403 || payload.invalidKey) {
        // The key is shared by every stop, so retrying cannot help - stop polling.
        this.authError = payload.invalidKey ? this.translate("INVALID_API_KEY") : this.translate("AUTH_ERROR", { status: payload.status })
        this.stopUpdates()
      } else if (payload.status === 404) {
        this.errors[payload.aswIds] = this.translate("STOP_NOT_FOUND", { aswIds: payload.aswIds })
      } else {
        this.errors[payload.aswIds] = this.translate("API_ERROR") + payload.error
      }
      this.updateDom()
    }
  },

  // Third-party input: keep only departures carrying every object getDom() dereferences
  sanitizeBoard: function (data) {
    const raw = Array.isArray(data?.departures) ? data.departures : null
    if (!raw) {
      return null
    }
    const departures = raw.filter(d => d && d.route && d.trip && d.delay && d.departure_timestamp)
    if (raw.length > 0 && departures.length === 0) {
      return null
    }
    if (departures.length < raw.length) {
      Log.warn(`${this.name}: dropped ${raw.length - departures.length} malformed departures`)
    }
    const stops = Array.isArray(data.stops) ? data.stops.filter(s => s && s.stop_name) : []
    return { stops, departures, infotexts: this.sanitizeInfotexts(data.infotexts, stops) }
  },

  sanitizeInfotexts: function (raw, stops) {
    const isText = text => typeof text === "string" && text.trim() !== ""
    // Same rule as the module's own texts - anything but Czech gets English
    // Bare config, not globalThis.config - MagicMirror up to 2.34 declares it with let, which never lands on globalThis
    const language = typeof config === "undefined" ? "" : config.language
    const czech = /^cs\b/i.test(language ?? "")
    return (Array.isArray(raw) ? raw : [])
      .filter(i => i && isText(i.text))
      .map(i => ({
        text: (!czech && isText(i.text_en) ? i.text_en : i.text).trim(),
        scope: this.infotextScope(i.related_stops, stops),
        validTo: Date.parse(i.valid_to),
      }))
  },

  // Whole-node query: a notice may cover only some platforms, "this stop is closed" would then read as the entire node
  infotextScope: function (relatedStops, stops) {
    const related = new Set(Array.isArray(relatedStops) ? relatedStops : [])
    // Railway stations list an extra code-less post (U474Z301) next to their platforms - it stands for the whole station
    const isPost = s => !s.platform_code && s.parent_station && stops.some(o => o.platform_code && o.parent_station === s.parent_station)
    const stations = new Set(stops.filter(s => related.has(s.stop_id) && isPost(s)).map(s => s.parent_station))
    const platforms = stops.filter(s => !isPost(s))
    const affected = platforms.filter(s => related.has(s.stop_id) || stations.has(s.parent_station))

    // One platform can be listed under several stop IDs, metro platforms often have no code at all
    const key = s => s.platform_code ? `${s.stop_name}/${s.platform_code}` : s.stop_id
    const affectedKeys = new Set(affected.map(key))
    const isCovered = s => affectedKeys.has(key(s))
    if (affected.length === 0 || platforms.every(isCovered)) {
      return ""
    }

    if (platforms.every(s => s.stop_name === platforms[0].stop_name) && affected.some(s => s.platform_code)) {
      return this.translate("PLATFORMS", { platforms: this.joinPlatforms(affected) })
    }
    // Several stops in one node can share platform numbers (train and metro in Vysočany) - name the stop as well
    const names = [...new Set(affected.map(s => s.stop_name))]
    return names.map((name) => {
      const isNamed = s => s.stop_name === name
      return platforms.filter(isNamed).every(isCovered) ? name : `${name} (${this.joinPlatforms(affected.filter(isNamed)) || this.translate("PARTIAL")})`
    }).join(", ") + ":"
  },

  // Platforms 15, 11, 13, 14 -> "11, 13–15", a trailing "…" stands for those without a code or over the limit
  joinPlatforms: function (stops) {
    const codes = [...new Set(stops.filter(s => s.platform_code).map(s => String(s.platform_code)))]
    const runs = []
    codes.sort((a, b) => a.localeCompare(b, "en", { numeric: true })).forEach((code) => {
      const run = runs.at(-1)
      if (run && /^\d+$/.test(code) && Number(code) === Number(run.at(-1)) + 1) {
        run.push(code)
      } else {
        runs.push([code])
      }
    })
    const labels = runs.map(run => run.length > 2 ? `${run[0]}–${run.at(-1)}` : run.join(", "))
    if (labels.length > MAX_PLATFORMS || (labels.length > 0 && stops.some(s => !s.platform_code))) {
      labels.splice(MAX_PLATFORMS, Infinity, "…")
    }
    return labels.join(", ")
  },

  getIconForRouteType: function (routeType) {
    switch (routeType) {
      case 0:
        return "fas fa-train-tram" // Tram
      case 1:
        return "fas fa-train-subway" // Metro
      case 2:
        return "fas fa-train" // Train
      case 3:
        return "fas fa-bus-simple" // Bus
      case 4:
        return "fas fa-ferry" // Ferry
      case 7:
        return "fas fa-cable-car" // Funicular
      case 11:
        // Font Awesome has no trolleybus glyph - the detailed bus stands in for the plain one used by buses
        return "fas fa-bus" // Trolleybus
      default:
        return "fas fa-bus" // Unknown
    }
  },

  getDom: function () {
    const wrapper = document.createElement("div")
    wrapper.className = "pid-departures"

    if (this.configError) {
      wrapper.appendChild(this.renderMessage(this.translate(this.configError)))
      return wrapper
    }

    if (this.authError) {
      wrapper.appendChild(this.renderMessage(this.authError))
      return wrapper
    }

    // No reply at all (helper down, socket lost) - unlike a failed fetch nothing ever reports it
    const silent = stop => this.unanswered[stop.aswIds] > STALE_AFTER_INTERVALS
    if (this.config.stops.every(silent)) {
      wrapper.appendChild(this.renderMessage(this.translate("NO_RESPONSE")))
      return wrapper
    }

    if (Object.keys(this.departures).length === 0 && Object.keys(this.errors).length === 0) {
      wrapper.appendChild(this.renderMessage(this.translate("LOADING")))
      return wrapper
    }

    let somethingRendered = false
    const now = Date.now()
    const staleBefore = now - STALE_AFTER_INTERVALS * this.config.updateInterval
    const noticed = new Set()

    this.config.stops.forEach((stop) => {
      if (silent(stop)) {
        wrapper.appendChild(this.renderMessage(this.translate("NO_RESPONSE")))
        somethingRendered = true
        return
      }

      // Timestamps are absolute, so the last good board outlives a transient failure
      if (this.errors[stop.aswIds] && !(this.fetchedAt[stop.aswIds] > staleBefore)) {
        wrapper.appendChild(this.renderMessage(this.errors[stop.aswIds]))
        somethingRendered = true
        return
      }

      const stopData = this.departures[stop.aswIds]
      if (stopData && stopData.departures) {
        let filteredDepartures = stopData.departures
        // Config may hold numbers, a bare string or stray whitespace - compare as normalized text
        const routes = [].concat(stop.allowed_routes ?? []).map(r => String(r).trim().toUpperCase()).filter(Boolean)
        if (routes.length > 0) {
          filteredDepartures = filteredDepartures.filter(dep => routes.includes(String(dep.route.short_name).toUpperCase()))
        }

        // Already gone - the API drops these on the next poll, do the same between polls
        filteredDepartures = filteredDepartures.filter(dep => !(Date.parse(dep.departure_timestamp.predicted || dep.departure_timestamp.scheduled) < now))

        filteredDepartures = filteredDepartures.slice(0, stop.maxDepartures)

        // Shown even with every departure filtered out - the notice is often the reason they are missing
        // Entries sharing an aswIds share the notices too - only the first one shows them
        const infotexts = this.config.showInfotexts && !noticed.has(stop.aswIds)
          ? stopData.infotexts.filter(i => !(i.validTo < now)).slice(0, MAX_INFOTEXTS)
          : []
        noticed.add(stop.aswIds)

        if (filteredDepartures.length > 0 || infotexts.length > 0) {
          somethingRendered = true
          wrapper.appendChild(this.renderStop(stop, stopData, filteredDepartures, infotexts))
        }
      }
    })

    if (!somethingRendered) {
      wrapper.appendChild(this.renderMessage(this.translate("NO_DEPARTURES")))
    }

    return wrapper
  },

  // Always inside .pid-departures - a bare message would resize the whole region
  renderMessage: function (text) {
    const message = document.createElement("div")
    message.className = "dimmed light small"
    message.textContent = text
    return message
  },

  renderStop: function (stop, stopData, departures, infotexts) {
    const stopWrapper = document.createElement("div")
    stopWrapper.className = "pid-stop"

    const stopName = document.createElement("div")
    stopName.className = "pid-stop-name"
    // One mode icon per stop - on a single platform every departure shares it
    const iconSource = departures[0] ?? stopData.departures[0]
    if (this.config.showIcons && iconSource) {
      stopName.appendChild(this.createIcon(this.getIconForRouteType(iconSource.route.type)))
    }
    // GTFS names are heavily abbreviated - customName lets the user override them, blank falls back to the API
    const customName = typeof stop.customName === "string" ? stop.customName.trim() : ""
    stopName.appendChild(document.createTextNode(customName || (stopData.stops.length > 0 ? stopData.stops[0].stop_name : stop.aswIds)))
    stopWrapper.appendChild(stopName)

    infotexts.forEach((infotext) => {
      stopWrapper.appendChild(this.renderInfotext(infotext))
    })

    departures.forEach((departure) => {
      stopWrapper.appendChild(this.renderDeparture(departure))
    })

    if (departures.length === 0) {
      const empty = document.createElement("div")
      empty.className = "pid-stop-empty"
      empty.textContent = this.translate("STOP_NO_DEPARTURES")
      stopWrapper.appendChild(empty)
    }
    return stopWrapper
  },

  renderInfotext: function (infotext) {
    const row = document.createElement("div")
    row.className = "pid-infotext"
    row.appendChild(this.createIcon("fas fa-triangle-exclamation"))

    const text = document.createElement("div")
    text.className = "pid-infotext-text"
    if (infotext.scope) {
      const scope = document.createElement("span")
      scope.className = "pid-infotext-platforms"
      scope.textContent = infotext.scope
      text.appendChild(scope)
      text.appendChild(document.createTextNode(" "))
    }
    text.appendChild(document.createTextNode(infotext.text))
    row.appendChild(text)
    return row
  },

  renderDeparture: function (departure) {
    const row = document.createElement("div")
    row.className = "pid-departure"

    const lineCell = document.createElement("div")
    lineCell.className = "pid-line-name"
    lineCell.textContent = departure.route.short_name
    row.appendChild(lineCell)

    const destinationCell = document.createElement("div")
    destinationCell.className = "pid-destination-cell"
    const destination = document.createElement("span")
    destination.className = "pid-destination"
    destination.textContent = departure.trip.headsign ?? ""
    destinationCell.appendChild(destination)

    if (this.config.showWheelchairIcon && departure.trip.is_wheelchair_accessible) {
      destinationCell.appendChild(this.createIcon("fas fa-wheelchair"))
    }
    if (this.config.showAirConditionedIcon && departure.trip.is_air_conditioned) {
      destinationCell.appendChild(this.createIcon("fas fa-snowflake"))
    }
    row.appendChild(destinationCell)

    // Countdown always follows the prediction - only the clock column switches to the timetable
    const timestamp = departure.departure_timestamp
    const departsAt = new Date(timestamp.predicted || timestamp.scheduled)
    const shownAt = this.config.departureTime === "scheduled" ? new Date(timestamp.scheduled || timestamp.predicted) : departsAt

    const timeCell = document.createElement("div")
    timeCell.className = "pid-time"
    timeCell.textContent = Number.isNaN(shownAt.getTime()) ? "" : TIME_FORMAT.format(shownAt)
    row.appendChild(timeCell)

    const minutesCell = document.createElement("div")
    minutesCell.className = "pid-minutes"
    const minutesValue = document.createElement("span")
    minutesValue.className = "pid-minutes-value"
    // Same rounding as the API's own minutes field, which reports "<1" under 30 seconds
    const minutesLeft = Math.round((departsAt.getTime() - Date.now()) / 60000)
    minutesValue.textContent = Number.isNaN(minutesLeft) ? timestamp.minutes : minutesLeft < 1 ? "<1" : minutesLeft
    minutesCell.appendChild(minutesValue)
    const minutesUnit = document.createElement("span")
    minutesUnit.className = "pid-minutes-unit"
    minutesUnit.textContent = this.translate("MINUTES")
    minutesCell.appendChild(minutesUnit)
    row.appendChild(minutesCell)

    // Empty slot on rows without delay keeps the columns aligned
    const delayCell = document.createElement("div")
    delayCell.className = "pid-delay"
    const delayMinutes = departure.delay.is_available ? Math.round(departure.delay.minutes) : 0
    if (delayMinutes > 0) {
      delayCell.textContent = this.translate("DELAY", { minutes: delayMinutes })
    }
    row.appendChild(delayCell)

    return row
  },

  createIcon: function (className) {
    const icon = document.createElement("i")
    icon.className = className
    return icon
  },
})
