function noticeDayKey(dateStr) {
  if (!dateStr) return null;
  const key = String(dateStr).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(key) ? key : null;
}

export function effectiveEndDayKey(notice) {
  const start = noticeDayKey(notice?.eventDate ?? notice?.event_date);
  if (!start) return null;
  const end = noticeDayKey(notice?.eventEndDate ?? notice?.event_end_date);
  return end ?? start;
}

function todayDayKey(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function parseClockTime(timeStr) {
  if (!timeStr) return null;
  const parts = String(timeStr).trim().split(":");
  const hour = Number(parts[0]);
  const minute = Number(String(parts[1] ?? "0").slice(0, 2));
  if (!Number.isFinite(hour) || hour < 0 || hour > 23) return null;
  if (!Number.isFinite(minute) || minute < 0 || minute > 59) return null;
  return { hour, minute };
}

function localDayKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function publishedDayKey(notice) {
  const raw = notice?.publishedAt ?? notice?.published_at ?? notice?.createdAt ?? notice?.created_at;
  if (!raw) return null;
  if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? null : localDayKey(raw);

  const str = String(raw).trim();
  if (!str) return null;

  let date = null;
  if (/[zZ]|[+-]\d{2}:?\d{2}$/.test(str)) {
    date = new Date(str);
  } else {
    const mysql = str.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
    date = mysql
      ? new Date(Date.UTC(Number(mysql[1]), Number(mysql[2]) - 1, Number(mysql[3]), Number(mysql[4]), Number(mysql[5]), 0))
      : new Date(str);
  }

  return date && !Number.isNaN(date.getTime()) ? localDayKey(date) : null;
}

/**
 * Home hero only. A notice with no schedule date still shows the day it was
 * published. Once that day is over, it leaves the carousel and stays in the
 * notices list.
 */
export function isPastUndatedNoticeForHome(notice, now = new Date()) {
  if (noticeDayKey(notice?.eventDate ?? notice?.event_date)) return false;
  const published = publishedDayKey(notice);
  if (!published) return false;
  return published < todayDayKey(now);
}

/**
 * True when a notice should leave Home after its schedule window ends.
 * A notice with no start date is an ongoing announcement on the notices list.
 * The home carousel also drops those once their publish day has passed.
 */
export function isNoticeExpiredForHome(notice, now = new Date()) {
  const dayKey = noticeDayKey(notice?.eventDate ?? notice?.event_date);
  if (!dayKey) return false;

  const endDayKey = effectiveEndDayKey(notice);
  const todayKey = todayDayKey(now);
  if (endDayKey < todayKey) return true;
  if (endDayKey > todayKey) return false;

  const endTime = notice.eventTimeEnd ?? notice.event_time_end;
  const clock = parseClockTime(endTime);
  if (clock) {
    const end = new Date(now);
    end.setHours(clock.hour, clock.minute, 0, 0);
    return now > end;
  }

  return false;
}

/**
 * True when the event start date/time has passed.
 * Used to drop events from the home Happening Soon carousel while lists
 * can still show them until the full schedule window ends.
 */
export function isEventStartPassed(notice, now = new Date()) {
  const dayKey = noticeDayKey(notice?.eventDate ?? notice?.event_date);
  if (!dayKey) return false;

  const todayKey = todayDayKey(now);
  if (dayKey < todayKey) return true;
  if (dayKey > todayKey) return false;

  const startTime = notice.eventTime ?? notice.event_time;
  const clock = parseClockTime(startTime);
  if (!clock) return false;

  const start = new Date(now);
  start.setHours(clock.hour, clock.minute, 0, 0);
  return now >= start;
}

export function isEventNotice(notice) {
  const category = String(notice?.category ?? "").trim().toLowerCase();
  return category === "event" || notice?.isEvent === true;
}

export function isAlertNotice(notice) {
  const category = String(notice?.category ?? "").trim().toLowerCase();
  return category === "emergency" || notice?.isAlert === true;
}

export function isFinanceNotice(notice) {
  const category = String(notice?.category ?? "").trim().toLowerCase();
  return category === "finance";
}

export function isCarouselNotice(notice) {
  // Home hero: notices + alerts only. Events belong in Happening Soon.
  // Pin-to-top for notices/alerts is applied in pickNeighborhoodCarousel.
  return Boolean(notice) && !isEventNotice(notice);
}
