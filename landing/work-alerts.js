(function workAlertsFactory(root, factory) {
  const reminderDomain = typeof module === "object" && module.exports
    ? require("./reminder-domain.js") : root?.DuckReminderDomain;
  const api = factory(reminderDomain);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.DuckWorkAlerts = api;
})(typeof window !== "undefined" ? window : globalThis, function buildWorkAlerts(ReminderDomain) {
  "use strict";

  const CHANNELS = ["alarm", "notification"];
  const MAX_AHEAD_MS = 366 * 86400000;
  const MIN_AHEAD_MS = 5000;
  const SOUNDS = ["system", "gentle", "bright"];
  const SNOOZE_MINUTES = [0, 5, 10, 15];
  const MAX_EXTRA_ALERTS = 4;
  const MAX_MINUTES_BEFORE = 4 * 7 * 24 * 60;
  const EXTRA_ALERT_ID = /^[a-zA-Z0-9_-]{1,64}$/;
  const validZones = new Set();
  const wallTimeFormatters = new Map();

  function invalid(field, message, code = "invalid-alert") {
    const error = new Error(message);
    error.field = field;
    error.code = code;
    return error;
  }

  function object(value) { return value !== null && typeof value === "object" && !Array.isArray(value); }
  function timeField(channel) { return channel === "alarm" ? "alarmAt" : "notificationAt"; }
  function validWallTime(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/.test(value)) return false;
    const [year, month, day] = value.slice(0, 10).split("-").map(Number);
    const date = new Date(0);
    date.setUTCHours(0, 0, 0, 0);
    date.setUTCFullYear(year, month - 1, day);
    return year >= 1 && date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  }
  function timeZone(value) {
    const zone = value ?? ReminderDomain?.browserTimeZone?.() ?? "UTC";
    if (typeof zone !== "string" || !zone || zone.length > 100) throw invalid("workAlertTimeZone", "Choose a valid notification time zone.", "invalid-time-zone");
    if (validZones.has(zone)) return zone;
    try { new Intl.DateTimeFormat("en", { timeZone: zone }).format(0); }
    catch { throw invalid("workAlertTimeZone", "Choose a valid notification time zone.", "invalid-time-zone"); }
    validZones.add(zone);
    return zone;
  }
  function keys(value, allowed, field) {
    if (!object(value) || Object.keys(value).some(key => !allowed.includes(key))) throw invalid(field, "Choose valid task alert settings.");
  }
  function channelName(channel) {
    if (!CHANNELS.includes(channel)) throw invalid("workAlerts", "Choose an alarm or notification channel.");
    return channel;
  }

  function leadTime(value, field) {
    if (!Number.isInteger(value) || value < 0 || value > MAX_MINUTES_BEFORE) {
      throw invalid(field, "Choose an alert lead time from 0 to 40,320 minutes.", "invalid-lead");
    }
    return value;
  }

  function defaults({ timeZone: zone } = {}) {
    return {
      version: 1,
      timeZone: timeZone(zone),
      alarm: { enabled: true, mode: "work", at: null, sound: "system", snoozeMinutes: 5 },
      notification: { enabled: true, mode: "alarm", at: null },
    };
  }

  function normalizeExtras(value) {
    keys(value, CHANNELS, "workAlerts");
    const result = { alarm: [], notification: [] };
    for (const channel of CHANNELS) {
      const entries = value[channel] ?? [];
      const field = timeField(channel);
      if (!Array.isArray(entries) || entries.length > MAX_EXTRA_ALERTS) {
        throw invalid(field, "A task can have up to five alerts of each kind.");
      }
      const ids = new Set();
      for (const entry of entries) {
        keys(entry, channel === "alarm" ? ["id", "at", "minutesBefore", "sound", "snoozeMinutes"] : ["id", "at", "minutesBefore"], field);
        if (typeof entry.id !== "string" || entry.id === "primary" || !EXTRA_ALERT_ID.test(entry.id) || ids.has(entry.id)) {
          throw invalid(field, "Choose valid task alert settings.");
        }
        const entryField = `${field}:${entry.id}`;
        const next = { id: entry.id, at: entry.at };
        if (Object.hasOwn(entry, "minutesBefore")) {
          if (entry.at !== null) throw invalid(entryField, "Choose an alert lead time or an exact date and time.");
          next.minutesBefore = leadTime(entry.minutesBefore, entryField);
        } else if (!validWallTime(entry.at)) {
          throw invalid(entryField, "Choose a valid alert date and time.", "invalid-wall-time");
        }
        if (channel === "alarm") {
          const sound = entry.sound ?? "system", snoozeMinutes = entry.snoozeMinutes ?? 5;
          if (!SOUNDS.includes(sound) || !SNOOZE_MINUTES.includes(snoozeMinutes)) throw invalid(entryField, "Choose a valid alarm sound and snooze time.");
          Object.assign(next, { sound, snoozeMinutes });
        }
        ids.add(entry.id);
        result[channel].push(next);
      }
    }
    return result;
  }

  function normalize(value, { timeZone: zone } = {}) {
    if (value == null) return defaults({ timeZone: zone });
    keys(value, ["version", "timeZone", "alarm", "notification", "extras"], "workAlerts");
    if (value.version !== 1) throw invalid("workAlerts", "This task uses an unsupported alert version.");
    const result = defaults({ timeZone: value.timeZone ?? zone });
    for (const channel of CHANNELS) {
      const source = value[channel];
      const field = timeField(channel);
      const allowed = channel === "alarm" ? ["enabled", "mode", "at", "minutesBefore", "sound", "snoozeMinutes"] : ["enabled", "mode", "at", "minutesBefore"];
      keys(source, allowed, field);
      const followMode = channel === "alarm" ? "work" : "alarm";
      const beforeWork = source.mode === "before-work";
      if (typeof source.enabled !== "boolean" || ![followMode, "manual", "before-work"].includes(source.mode)) {
        throw invalid(field, "Choose valid task alert settings.");
      }
      const at = source.at ?? null;
      if (at !== null && !validWallTime(at)) throw invalid(field, "Choose a valid alert date and time.", "invalid-wall-time");
      if (source.mode === "manual" && source.enabled && at === null) throw invalid(field, "Choose an alert time or turn this alert off.", "missing-time");
      result[channel] = { enabled: source.enabled, mode: source.mode, at: source.mode === "manual" ? at : null };
      if (beforeWork) {
        if (at !== null) throw invalid(field, "Choose an alert lead time or an exact date and time.");
        result[channel].minutesBefore = leadTime(source.minutesBefore, field);
      } else if (Object.hasOwn(source, "minutesBefore")) throw invalid(field, "Choose valid task alert settings.");
      if (channel === "alarm") {
        const sound = source.sound ?? "system", snoozeMinutes = source.snoozeMinutes ?? 5;
        if (!SOUNDS.includes(sound) || !SNOOZE_MINUTES.includes(snoozeMinutes)) throw invalid("alarmSound", "Choose a valid alarm sound and snooze time.");
        Object.assign(result.alarm, { sound, snoozeMinutes });
      }
    }
    if (value.extras != null) {
      const extras = normalizeExtras(value.extras);
      if (extras.alarm.length || extras.notification.length) result.extras = extras;
    }
    return result;
  }

  function preferences(task = {}, options = {}) {
    if (task.workAlerts != null) return normalize(task.workAlerts, options);
    const result = defaults(options);
    if (options.legacyAlarmAt) {
      if (!validWallTime(options.legacyAlarmAt)) throw invalid("alarmAt", "Choose a valid alarm date and time.", "invalid-wall-time");
      Object.assign(result.alarm, {
        mode: "manual", at: options.legacyAlarmAt,
        sound: options.legacySound ?? "system", snoozeMinutes: options.legacySnoozeMinutes ?? 5,
      });
    }
    if (options.legacyNotificationAt) {
      if (!validWallTime(options.legacyNotificationAt)) throw invalid("notificationAt", "Choose a valid notification date and time.", "invalid-wall-time");
      Object.assign(result.notification, { mode: "manual", at: options.legacyNotificationAt });
    }
    return normalize(result);
  }

  function wallTimeAt(epoch, zone) {
    if (!wallTimeFormatters.has(zone)) {
      wallTimeFormatters.set(zone, new Intl.DateTimeFormat("en-CA", {
        timeZone: zone, calendar: "gregory", numberingSystem: "latn", year: "numeric", month: "2-digit",
        day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
      }));
    }
    const fields = Object.fromEntries(wallTimeFormatters.get(zone).formatToParts(new Date(epoch)).map(part => [part.type, part.value]));
    return `${fields.year.padStart(4, "0")}-${fields.month}-${fields.day}T${fields.hour}:${fields.minute}`;
  }

  function relativeWorkTargets(task, zone, resolveWall = ReminderDomain?.wallTimeToEpoch) {
    let anchor;
    const start = task.workAllDay ? null : task.scheduledStart;
    const invalidTime = { ok: false, reason: "invalid-wall-time" };
    return minutes => {
      if (!start) return { wallTime: null };
      if (!validWallTime(start) || typeof resolveWall !== "function") return { wallTime: null, resolution: invalidTime };
      anchor ??= resolveWall(start.slice(0, 10), start.slice(11), zone) ?? invalidTime;
      if (!anchor.ok) return { wallTime: null, resolution: anchor };
      if (!Number.isFinite(anchor.epoch)) return { wallTime: null, resolution: invalidTime };

      // Keep the exact instant for delivery. A clock label can occur twice during a DST overlap.
      const epoch = anchor.epoch - minutes * 60_000;
      return {
        wallTime: minutes === 0 ? start : wallTimeAt(epoch, zone),
        resolution: { ok: true, epoch, ambiguous: minutes === 0 && anchor.ambiguous },
      };
    };
  }

  function beforeWorkAt(task, minutes, zone = ReminderDomain?.browserTimeZone?.() || "UTC") {
    return relativeWorkTargets(task, timeZone(zone))(leadTime(minutes, "workAlerts")).wallTime;
  }

  function primaryTargets(task, prefs, resolveWall) {
    const { alarm, notification, timeZone: zone } = prefs;
    const beforeWork = relativeWorkTargets(task, zone, resolveWall);
    const alarmTarget = alarm.mode === "before-work" ? beforeWork(alarm.minutesBefore)
      : { wallTime: alarm.mode === "manual" ? alarm.at : task.workAllDay ? null : task.scheduledStart || null };
    const notificationTarget = notification.mode === "before-work" ? beforeWork(notification.minutesBefore)
      : notification.mode === "manual" ? { wallTime: notification.at } : alarmTarget;
    return { alarm: alarmTarget, notification: notificationTarget };
  }

  function resolve(task = {}, value = preferences(task)) {
    const prefs = normalize(value), targets = primaryTargets(task, prefs);
    return { alarmAt: targets.alarm.wallTime, notificationAt: targets.notification.wallTime, timeZone: prefs.timeZone };
  }

  function editTime(value, channel, at) {
    channelName(channel);
    const prefs = normalize(value);
    if (at === "" || at == null) Object.assign(prefs[channel], { enabled: false, mode: "manual", at: null });
    else {
      if (!validWallTime(at)) throw invalid(timeField(channel), "Choose a valid alert date and time.", "invalid-wall-time");
      Object.assign(prefs[channel], { mode: "manual", at });
    }
    delete prefs[channel].minutesBefore;
    return prefs;
  }

  function setBeforeWork(value, channel, minutes) {
    channelName(channel);
    const prefs = normalize(value);
    Object.assign(prefs[channel], { mode: "before-work", at: null, minutesBefore: leadTime(minutes, timeField(channel)) });
    return prefs;
  }

  function follow(value, channel) {
    channelName(channel);
    const prefs = normalize(value);
    Object.assign(prefs[channel], { mode: channel === "alarm" ? "work" : "alarm", at: null });
    delete prefs[channel].minutesBefore;
    return prefs;
  }

  function setEnabled(value, channel, enabled) {
    channelName(channel);
    if (typeof enabled !== "boolean") throw invalid(timeField(channel), "Choose whether this alert is enabled.");
    const prefs = normalize(value);
    if (enabled && prefs[channel].mode === "manual" && prefs[channel].at === null) {
      Object.assign(prefs[channel], { mode: channel === "alarm" ? "work" : "alarm", at: null });
    }
    prefs[channel].enabled = enabled;
    return prefs;
  }

  function forSave(task, options = {}) {
    return { ...task, workAlerts: preferences(task, options) };
  }

  // resolveWall uses the existing reminder-domain signature (date, time, IANA zone).
  function evaluateDelivery(task, { wallTime, resolution }, timeZone, enabled, { now = Date.now(), resolveWall = ReminderDomain?.wallTimeToEpoch } = {}) {
    const state = { status: "pending", eligible: false, wallTime, fireAt: null, timeZone };
    if (task.workAlerts == null) state.status = "unconfigured";
    else if (task.deleted || task.deleted_at) state.status = "deleted";
    else if (task.completed) state.status = "completed";
    else if (!enabled) state.status = "disabled";
    else if (!wallTime) state.status = resolution?.reason || "missing-time";
    else if (!validWallTime(wallTime)) state.status = "invalid-wall-time";
    else if (!Number.isFinite(now)) state.status = "invalid-evaluation-time";
    else {
      const resolved = resolution ?? (typeof resolveWall === "function"
        ? resolveWall(wallTime.slice(0, 10), wallTime.slice(11, 16), timeZone) : { ok: false, reason: "unavailable-resolver" });
      if (!resolved?.ok || !Number.isFinite(resolved.epoch)) state.status = resolved?.reason || "invalid-wall-time";
      else {
        state.fireAt = resolved.epoch;
        state.ambiguousWallTime = Boolean(resolved.ambiguous);
        if (state.fireAt <= now) state.status = "past";
        else if (state.fireAt < now + MIN_AHEAD_MS) state.status = "too-soon";
        else if (state.fireAt > now + MAX_AHEAD_MS) state.status = "too-far";
        else { state.status = "ready"; state.eligible = true; }
      }
    }
    return state;
  }

  // Loading a task without explicit preferences never activates legacy work automatically.
  function deliveries(task = {}, options = {}) {
    const prefs = preferences(task), targets = primaryTargets(task, prefs, options.resolveWall), result = {};
    for (const channel of CHANNELS) {
      const state = evaluateDelivery(task, targets[channel], prefs.timeZone, prefs[channel].enabled, options);
      if (channel === "alarm") Object.assign(state, { sound: prefs.alarm.sound, snoozeMinutes: prefs.alarm.snoozeMinutes });
      result[channel] = state;
    }
    return result;
  }

  function extraDeliveries(task = {}, options = {}) {
    const prefs = preferences(task);
    const beforeWork = relativeWorkTargets(task, prefs.timeZone, options.resolveWall);
    return Object.fromEntries(CHANNELS.map(channel => [channel, (prefs.extras?.[channel] ?? []).map(({ id, at, minutesBefore, ...optionsForAlert }) => {
      const target = minutesBefore === undefined ? { wallTime: at } : beforeWork(minutesBefore);
      return { id, ...evaluateDelivery(task, target, prefs.timeZone, true, options), ...optionsForAlert,
        ...(minutesBefore === undefined ? {} : { minutesBefore }) };
    })]));
  }

  function deliveryError(field, status) {
    const message = status === "past" || status === "too-soon" ? "Choose an alert time at least five seconds in the future."
      : status === "too-far" ? "Choose an alert time within the next year."
      : status === "nonexistent-wall-time" ? "That alert time does not exist in your time zone."
      : "Choose a valid alert date, time and time zone.";
    return invalid(field, message, status);
  }

  function validate(task, options = {}) {
    const prefs = preferences(task), result = deliveries(task, options);
    for (const channel of CHANNELS) {
      if (!prefs[channel].enabled) continue;
      const source = channel === "notification" && prefs.notification.mode === "alarm" ? "alarm" : channel;
      if (prefs[source].mode !== "manual") continue;
      const status = result[channel].status;
      if (status === "missing-time" && prefs[channel].mode !== "manual") continue;
      if (["ready", "disabled", "completed", "deleted", "unconfigured"].includes(status)) continue;
      throw deliveryError(timeField(source), status);
    }
    const previous = options.previous?.extras;
    const extra = extraDeliveries(task, options);
    for (const channel of CHANNELS) {
      for (const delivery of extra[channel]) {
        if (delivery.minutesBefore !== undefined) continue;
        if (["ready", "completed", "deleted", "unconfigured"].includes(delivery.status)) continue;
        if ((delivery.status === "past" || delivery.status === "too-soon") &&
            previous?.[channel]?.some(entry => entry.id === delivery.id && entry.at === delivery.wallTime)) continue;
        throw deliveryError(`${timeField(channel)}:${delivery.id}`, delivery.status);
      }
    }
    return result;
  }

  return Object.freeze({ defaults, normalize, normalizeExtras, preferences, resolve, beforeWorkAt, editTime, setBeforeWork, follow, setEnabled, forSave, deliveries, extraDeliveries, validate, validWallTime, MAX_EXTRA_ALERTS, MAX_MINUTES_BEFORE, MIN_AHEAD_MS, MAX_AHEAD_MS });
});
