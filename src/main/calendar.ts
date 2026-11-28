import { CalendarLesson, StudentProfile } from '../shared/types.js'
import { AppMessageError } from '../shared/i18n.cjs'

interface RawEvent {
  uid: string;
  summary: string;
  description: string;
  status: string;
  dtstartRaw: string;
  dtstartTz?: string;
  dtendRaw: string;
  dtendTz?: string;
  rrule?: string;
  exdates: Array<{ value: string; tzid?: string }>;
  recurrenceIdRaw?: string;
  recurrenceIdTz?: string;
}

function unescapeIcsText(text: string): string {
  return text
    .replace(/\\n/gi, '\n')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .trim();
}

/**
 * Converts wall time in an IANA zone (TZID) to an instant.
 */
function zonedWallTimeToDate(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  timeZone: string,
): Date {
  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, second);
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  let candidate = utcGuess;
  for (let attempt = 0; attempt < 4; attempt++) {
    const parts = fmt.formatToParts(new Date(candidate));
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
    const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
    const next = utcGuess - (asUtc - candidate);
    if (next === candidate) break;
    candidate = next;
  }
  return new Date(candidate);
}

function parseIcsDate(raw: string, tzid?: string): Date | null {
  const clean = raw.trim();
  const match = clean.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = match[4] ? Number(match[4]) : 0;
  const minute = match[5] ? Number(match[5]) : 0;
  const second = match[6] ? Number(match[6]) : 0;
  const isUtc = Boolean(match[7]);

  if (isUtc) {
    return new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  }
  if (tzid) {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: tzid });
      return zonedWallTimeToDate(year, month, day, hour, minute, second, tzid);
    } catch {
      return null;
    }
  }
  return new Date(year, month - 1, day, hour, minute, second);
}

function parseIcsEvents(icsText: string): RawEvent[] {
  // Unfold continued iCalendar lines before parsing (RFC 5545).
  const unfolded = icsText.replace(/\r?\n[ \t]/g, '');
  const lines = unfolded.split(/\r?\n/);

  const events: RawEvent[] = [];
  let current: RawEvent | null = null;

  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') {
      current = {
        uid: '',
        summary: '',
        description: '',
        status: '',
        dtstartRaw: '',
        dtendRaw: '',
        exdates: [],
      };
      continue;
    }
    if (line === 'END:VEVENT') {
      if (current && (current.dtstartRaw || current.recurrenceIdRaw)) {
        events.push(current);
      }
      current = null;
      continue;
    }
    if (!current) continue;

    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;

    const left = line.slice(0, colonIdx);
    const value = line.slice(colonIdx + 1);
    const [propNameRaw, ...params] = left.split(';');
    const propName = propNameRaw.toUpperCase();

    let tzid: string | undefined;
    for (const p of params) {
      const [k, v] = p.split('=');
      if (k?.toUpperCase() === 'TZID' && v) {
        tzid = v.replace(/^"|"$/g, '');
      }
    }

    switch (propName) {
      case 'UID':
        current.uid = value.trim();
        break;
      case 'SUMMARY':
        current.summary = unescapeIcsText(value);
        break;
      case 'DESCRIPTION':
        current.description = unescapeIcsText(value);
        break;
      case 'STATUS':
        current.status = value.trim().toUpperCase();
        break;
      case 'DTSTART':
        current.dtstartRaw = value.trim();
        current.dtstartTz = tzid;
        break;
      case 'DTEND':
        current.dtendRaw = value.trim();
        current.dtendTz = tzid;
        break;
      case 'RRULE':
        current.rrule = value.trim();
        break;
      case 'EXDATE':
        current.exdates.push(...value.split(',').map((v) => ({ value: v.trim(), tzid })));
        break;
      case 'RECURRENCE-ID':
        current.recurrenceIdRaw = value.trim();
        current.recurrenceIdTz = tzid;
        break;
    }
  }

  return events;
}

const WEEKDAY_CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

function getDateParts(date: Date, timeZone?: string) {
  if (!timeZone) {
    return {
      year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate(),
      hour: date.getHours(), minute: date.getMinutes(), second: date.getSeconds(),
      weekday: date.getDay(),
    };
  }
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23', weekday: 'short',
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return {
    year: Number(get('year')), month: Number(get('month')), day: Number(get('day')),
    hour: Number(get('hour')), minute: Number(get('minute')), second: Number(get('second')),
    weekday: WEEKDAY_CODES.indexOf(get('weekday').slice(0, 2).toUpperCase()),
  };
}

function addCalendarDays(start: Date, days: number, timeZone?: string): Date {
  const parts = getDateParts(start, timeZone);
  if (timeZone === 'UTC') {
    return new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days, parts.hour, parts.minute, parts.second));
  }
  if (timeZone) {
    const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days));
    return zonedWallTimeToDate(
      date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate(),
      parts.hour, parts.minute, parts.second, timeZone,
    );
  }
  return new Date(parts.year, parts.month - 1, parts.day + days, parts.hour, parts.minute, parts.second);
}

/**
 * Expands a single or weekly event within the search window.
 */
function expandEventInWindow(
  ev: RawEvent,
  windowStart: Date,
  windowEnd: Date,
): Array<{ start: Date; end: Date }> {
  if (ev.status === 'CANCELLED' || !ev.dtstartRaw.includes('T')) return [];

  const start = parseIcsDate(ev.dtstartRaw, ev.dtstartTz);
  if (!start) return [];

  const parsedEnd = ev.dtendRaw ? parseIcsDate(ev.dtendRaw, ev.dtendTz) : null;
  const durationMs =
    parsedEnd && parsedEnd.getTime() > start.getTime()
      ? parsedEnd.getTime() - start.getTime()
      : 50 * 60 * 1000; // Default duration for feeds that omit the end time.

  // Non-recurring event.
  if (!ev.rrule) {
    const end = new Date(start.getTime() + durationMs);
    if (end >= windowStart && start <= windowEnd) {
      return [{ start, end }];
    }
    return [];
  }

  // Weekly recurrence.
  const ruleMap = new Map<string, string>();
  for (const part of ev.rrule.split(';')) {
    const [k, v] = part.split('=');
    if (k && v) ruleMap.set(k.toUpperCase(), v);
  }
  if (ruleMap.get('FREQ') !== 'WEEKLY' || [...ruleMap.keys()].some((key) => !['FREQ', 'INTERVAL', 'COUNT', 'UNTIL', 'BYDAY', 'WKST'].includes(key))) return [];

  const interval = Number(ruleMap.get('INTERVAL') || 1);
  if (!Number.isSafeInteger(interval) || interval < 1) return [];
  const weekdays = ruleMap.has('BYDAY')
    ? ruleMap.get('BYDAY')!.split(',').map((code) => WEEKDAY_CODES.indexOf(code))
    : [];
  const startZone = ev.dtstartTz || (ev.dtstartRaw.endsWith('Z') ? 'UTC' : undefined);
  const startParts = getDateParts(start, startZone);
  const recurrenceWeekdays = ruleMap.has('BYDAY') ? weekdays : [startParts.weekday];
  if (!recurrenceWeekdays.length || recurrenceWeekdays.some((day) => day < 0)) return [];
  const weekStart = ruleMap.has('WKST')
    ? WEEKDAY_CODES.indexOf(ruleMap.get('WKST')!)
    : 1;
  if (weekStart < 0) return [];
  const weekdaysInWeek = [...new Set(recurrenceWeekdays)]
    .sort((a, b) => ((a - weekStart + 7) % 7) - ((b - weekStart + 7) % 7));
  const firstWeekOffset = (startParts.weekday - weekStart + 7) % 7;
  const untilRaw = ruleMap.get('UNTIL');
  const until = untilRaw ? parseIcsDate(untilRaw, startZone) : null;
  if (untilRaw && !until) return [];
  const countLimit = ruleMap.has('COUNT') ? Number(ruleMap.get('COUNT')) : Infinity;
  if (!(countLimit === Infinity || (Number.isSafeInteger(countLimit) && countLimit > 0))) return [];
  const exTimestamps = new Set(
    ev.exdates
      .map(({ value, tzid }) => parseIcsDate(value, tzid || ev.dtstartTz)?.getTime())
      .filter((t): t is number => typeof t === 'number'),
  );

  const results: Array<{ start: Date; end: Date }> = [];
  const firstWeekDays = [...new Set([
    startParts.weekday,
    ...weekdaysInWeek.filter((weekday) => ((weekday - weekStart + 7) % 7) >= firstWeekOffset),
  ])].sort((a, b) => ((a - weekStart + 7) % 7) - ((b - weekStart + 7) % 7));
  const weekMs = interval * 7 * 24 * 60 * 60 * 1000;
  const approximatePeriod = Math.max(0, Math.floor(
    (windowStart.getTime() - start.getTime() + firstWeekOffset * 24 * 60 * 60 * 1000 - durationMs) / weekMs,
  ) - 2);
  let period = approximatePeriod;
  let occurrences = period === 0 ? 0 : firstWeekDays.length + (period - 1) * weekdaysInWeek.length;
  if (occurrences >= countLimit) return [];

  while (occurrences < countLimit) {
    if (!Number.isSafeInteger(period * interval * 7)) break;
    const periodDays = period === 0 ? firstWeekDays : weekdaysInWeek;
    let passedWindow = false;
    for (const weekday of periodDays) {
      const dayOffset = (weekday - weekStart + 7) % 7;
      const occurrenceStart = period === 0 && weekday === startParts.weekday
        ? start
        : addCalendarDays(start, period * interval * 7 + dayOffset - firstWeekOffset, startZone);
      if (occurrenceStart < start) continue;
      const curStart = occurrenceStart.getTime();
      if (until && curStart > until.getTime()) return results;
      if (curStart > windowEnd.getTime()) {
        passedWindow = true;
        break;
      }
      const curEnd = curStart + durationMs;
      if (curEnd >= windowStart.getTime() && !exTimestamps.has(curStart)) {
        results.push({ start: occurrenceStart, end: new Date(curEnd) });
      }
      occurrences++;
      if (occurrences >= countLimit) break;
    }
    if (passedWindow || occurrences >= countLimit) break;
    period++;
  }

  return results;
}

/** Extracts a student name from a common lesson title. */
export function extractStudentNameFromTitle(title: string): string | null {
  const patterns: RegExp[] = [
    /(?:lesson|class|session|tutoring|russian|unterricht|nachhilfe|stunde|урок(?:\s+русского)?|занятие)\s+(?:with|mit|с)\s+([\p{L}][\p{L}\s.'-]{1,40})/iu,
    /preply\s*[:\-–—]\s*(?:russian\s+(?:with\s+)?)?([\p{L}][\p{L}\s.'-]{1,40})/iu,
    /(?:lesson|tutoring|unterricht|nachhilfe|урок|занятие|рки|russian)\s*[:\-–—]\s*([\p{L}][\p{L}\s.'-]{1,40})/iu,
    /^([\p{L}][\p{L}\s.'-]{1,30})\s*[\-–—]\s*(?:russian|lesson|preply|урок|рки)/iu,
  ];

  for (const re of patterns) {
    const m = title.match(re);
    if (m?.[1]) {
      return (
        m[1]
          .replace(/\b(preply|russian|lesson|online|video|call)\b/gi, '')
          .replace(/[()[\]]/g, '')
          .trim() || null
      );
    }
  }
  return null;
}

function looksLikeLesson(
  title: string,
  description: string,
  keywords: string[],
  students: StudentProfile[],
): boolean {
  const text = `${title} ${description}`.toLowerCase();
  const hasTerm = (term: string) => new RegExp(
    `(^|[^\\p{L}\\p{N}])${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}\\p{N}])`,
    'iu',
  ).test(text);
  if (keywords.some((kw) => kw && hasTerm(kw))) return true;

  for (const s of students) {
    const names = [s.name, ...s.calendarAliases]
      .map((n) => n.toLowerCase().trim())
      .filter((n) => n.length >= 2);
    if (names.some(hasTerm)) return true;
  }
  return false;
}

export async function findCurrentOrUpcomingLesson(
  icalUrl: string,
  students: StudentProfile[],
  keywordsCsv = 'lesson,class,session,tutoring,teaching,unterricht,nachhilfe,stunde,lektion,урок,занятие,преподавание,preply,russian,рки',
  now = new Date(),
): Promise<CalendarLesson | null> {
  let res: Response;
  let icsText: string;
  const deadline = AbortSignal.timeout(10_000);
  try {
    res = await fetch(icalUrl, {
      headers: { 'User-Agent': 'Lesson-Copilot/2.0' },
      signal: deadline,
    });
    if (!res.ok) throw new AppMessageError('calendarHttpError', { status: res.status });
    icsText = await res.text();
  } catch (error) {
    if (error instanceof AppMessageError) throw error;
    throw new AppMessageError(deadline.aborted ? 'calendarTimeout' : 'calendarUnavailable');
  }
  if (!/^BEGIN:VCALENDAR\s*$/m.test(icsText) || !/^END:VCALENDAR\s*$/m.test(icsText)) {
    throw new AppMessageError('calendarInvalidFeed');
  }
  const rawEvents = parseIcsEvents(icsText);
  const keywords = keywordsCsv
    .split(',')
    .map((k) => k.trim().toLowerCase())
    .filter(Boolean);

  // Search ongoing lessons and the next 25 minutes.
  const windowStart = new Date(now.getTime() - 10 * 60 * 1000);
  const windowEnd = new Date(now.getTime() + 25 * 60 * 1000);

  const candidates: CalendarLesson[] = [];
  const overrides = new Map<string, RawEvent>();
  for (const event of rawEvents) {
    if (!event.recurrenceIdRaw) continue;
    const recurrenceStart = parseIcsDate(event.recurrenceIdRaw, event.recurrenceIdTz);
    if (recurrenceStart) overrides.set(`${event.uid}:${recurrenceStart.getTime()}`, event);
  }

  for (const ev of rawEvents) {
    if (ev.recurrenceIdRaw || !looksLikeLesson(ev.summary, ev.description, keywords, students)) {
      continue;
    }
    const occurrences = expandEventInWindow(ev, windowStart, windowEnd);
    for (const occ of occurrences) {
      const override = overrides.get(`${ev.uid}:${occ.start.getTime()}`);
      if (override) continue;
      if (occ.end <= now) continue;
      candidates.push({
        uid: ev.uid,
        title: ev.summary,
        description: ev.description,
        start: occ.start,
        end: occ.end,
        extractedName: extractStudentNameFromTitle(ev.summary),
        status: occ.start <= now ? 'active' : 'upcoming',
      });
    }
  }

  for (const override of overrides.values()) {
    if (override.status === 'CANCELLED') continue;
    const base = rawEvents.find((event) => event.uid === override.uid && !event.recurrenceIdRaw);
    if (!base) continue;
    const recurrenceStart = parseIcsDate(override.recurrenceIdRaw!, override.recurrenceIdTz);
    const start = parseIcsDate(override.dtstartRaw, override.dtstartTz);
    if (!recurrenceStart || !start) continue;
    const original = expandEventInWindow(base, recurrenceStart, recurrenceStart)
      .find((occurrence) => occurrence.start.getTime() === recurrenceStart.getTime());
    if (!original) continue;
    const inheritedContext = {
      summary: override.summary || base.summary,
      description: override.description || base.description,
    };
    if (!looksLikeLesson(inheritedContext.summary, inheritedContext.description, keywords, students)) continue;
    const end = override.dtendRaw
      ? parseIcsDate(override.dtendRaw, override.dtendTz)
      : null;
    const effectiveEnd = end && end > start
      ? end
      : new Date(start.getTime() + original.end.getTime() - original.start.getTime());
    if (effectiveEnd <= now || effectiveEnd < windowStart || start > windowEnd) continue;
    candidates.push({
      uid: override.uid,
      title: inheritedContext.summary,
      description: inheritedContext.description,
      start,
      end: effectiveEnd,
      extractedName: extractStudentNameFromTitle(inheritedContext.summary),
      status: start <= now ? 'active' : 'upcoming',
    });
  }

  if (candidates.length === 0) return null;

  // Prefer ongoing lessons, then the closest upcoming lesson.
  candidates.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
    return a.start.getTime() - b.start.getTime();
  });

  return candidates[0];
}
