import { HttpError } from "./http.js";

const WALL_TIME = /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/;
export const EXTRA_ALERT_LIMIT = 4;
const MAX_MINUTES_BEFORE = 40320;
export const BEFORE_WORK_MODE = "before-work";
export const validExtraAlertId = id => typeof id === "string" && id !== "primary" && /^[a-zA-Z0-9_-]{1,64}$/.test(id);

function invalid() { throw new HttpError(400, "Work alert settings aren't valid."); }
function keys(value, required, optional = []) {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).some(key => !required.includes(key) && !optional.includes(key)) || required.some(key => !Object.hasOwn(value, key))) invalid();
}
function beforeWorkLead(value, beforeWork) {
  if (!beforeWork) {
    if (Object.hasOwn(value, "minutesBefore")) invalid();
    return {};
  }
  if (value.at !== null || !Number.isInteger(value.minutesBefore) || value.minutesBefore < 0 ||
      value.minutesBefore > MAX_MINUTES_BEFORE) invalid();
  return { minutesBefore: value.minutesBefore };
}
function wallTime(value) {
  if (value === null) return null;
  if (typeof value !== "string" || !WALL_TIME.test(value)) invalid();
  const day = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  if (!Number(value.slice(0, 4)) || !Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== value.slice(0, 10)) invalid();
  return value;
}

// Preferences only: resolving future instants and DST belongs to the device scheduler.
export function cleanWorkAlerts(value) {
  if (value === null) return null;
  if (typeof value === "string") {
    if (value.length > 2048) invalid();
    try { value = JSON.parse(value); } catch { invalid(); }
  }
  keys(value, ["version", "timeZone", "alarm", "notification"]);
  if (value.version !== 1 || typeof value.timeZone !== "string" || value.timeZone.length > 100) invalid();
  try { new Intl.DateTimeFormat("en", { timeZone: value.timeZone }).format(0); } catch { invalid(); }
  keys(value.alarm, ["enabled", "mode", "at", "sound", "snoozeMinutes"], ["minutesBefore"]);
  keys(value.notification, ["enabled", "mode", "at"], ["minutesBefore"]);
  const { alarm, notification } = value;
  if (typeof alarm.enabled !== "boolean" || !["work", "manual", BEFORE_WORK_MODE].includes(alarm.mode) || !["system", "gentle", "bright"].includes(alarm.sound) || ![0, 5, 10, 15].includes(alarm.snoozeMinutes)) invalid();
  if (typeof notification.enabled !== "boolean" || !["alarm", "manual", BEFORE_WORK_MODE].includes(notification.mode)) invalid();
  const alarmAt = wallTime(alarm.at), notificationAt = wallTime(notification.at);
  if ((alarm.mode === "work" && alarmAt !== null) || (alarm.mode === "manual" && alarm.enabled && alarmAt === null)) invalid();
  if ((notification.mode === "alarm" && notificationAt !== null) || (notification.mode === "manual" && notification.enabled && notificationAt === null)) invalid();
  return { version: 1, timeZone: value.timeZone,
    alarm: { enabled: alarm.enabled, mode: alarm.mode, at: alarmAt, sound: alarm.sound, snoozeMinutes: alarm.snoozeMinutes,
      ...beforeWorkLead(alarm, alarm.mode === BEFORE_WORK_MODE) },
    notification: { enabled: notification.enabled, mode: notification.mode, at: notificationAt,
      ...beforeWorkLead(notification, notification.mode === BEFORE_WORK_MODE) } };
}

export function cleanAdditionalWorkAlerts(value) {
  if (value === null) return null;
  if (typeof value === "string") {
    if (value.length > 2048) invalid();
    try { value = JSON.parse(value); } catch { invalid(); }
  }
  const channels = ["alarm", "notification"];
  keys(value, channels);
  const result = {};
  for (const channel of channels) {
    const entries = value[channel], ids = new Set();
    if (!Array.isArray(entries) || entries.length > EXTRA_ALERT_LIMIT) invalid();
    result[channel] = entries.map(entry => {
      keys(entry, channel === "alarm" ? ["id", "at", "sound", "snoozeMinutes"] : ["id", "at"], ["minutesBefore"]);
      const relative = Object.hasOwn(entry, "minutesBefore");
      if (!validExtraAlertId(entry.id) || ids.has(entry.id) || (!relative && wallTime(entry.at) === null)) invalid();
      ids.add(entry.id);
      const next = { id: entry.id, at: entry.at, ...beforeWorkLead(entry, relative) };
      if (channel === "alarm") {
        if (!["system", "gentle", "bright"].includes(entry.sound) || ![0, 5, 10, 15].includes(entry.snoozeMinutes)) invalid();
        Object.assign(next, { sound: entry.sound, snoozeMinutes: entry.snoozeMinutes });
      }
      return next;
    });
  }
  return result.alarm.length || result.notification.length ? result : null;
}

export function acceptsBeforeWorkAlerts(query) {
  return query.get("before_work_alerts") === "1";
}

export function primaryNotificationUsesWorkOffset(prefs) {
  return prefs?.notification?.mode === BEFORE_WORK_MODE ||
    (prefs?.notification?.mode === "alarm" && prefs?.alarm?.mode === BEFORE_WORK_MODE);
}

// Offset settings use new modes that older browsers and native clients do not
// understand. They must never substitute work start for a before-work time.
export function legacyBeforeWorkAlerts(row) {
  if (!row || row.deleted_at) return row;
  let response = row;
  if (row.work_alerts?.includes(BEFORE_WORK_MODE)) {
    const prefs = JSON.parse(row.work_alerts);
    if (primaryNotificationUsesWorkOffset(prefs)) {
      delete prefs.notification.minutesBefore;
      Object.assign(prefs.notification, { enabled: false, mode: "alarm", at: null });
    }
    if (prefs.alarm.mode === BEFORE_WORK_MODE) {
      delete prefs.alarm.minutesBefore;
      Object.assign(prefs.alarm, { enabled: false, mode: "work", at: null });
    }
    response = { ...response, work_alerts: JSON.stringify(prefs) };
  }
  if (row.additional_work_alerts?.includes('"minutesBefore"')) {
    const extras = JSON.parse(row.additional_work_alerts);
    const alarm = extras.alarm.filter(entry => !Object.hasOwn(entry, "minutesBefore"));
    const notification = extras.notification.filter(entry => !Object.hasOwn(entry, "minutesBefore"));
    response = { ...response, additional_work_alerts: alarm.length || notification.length
      ? JSON.stringify({ alarm, notification }) : null };
  }
  return response;
}
