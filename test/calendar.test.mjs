import assert from 'node:assert/strict';
import test from 'node:test';
import { findCurrentOrUpcomingLesson } from '../dist/main/calendar.js';

const emptyStudents = [];
const feed = (...events) => `BEGIN:VCALENDAR\r\n${events.join('\r\n')}\r\nEND:VCALENDAR`;
const event = (lines) => `BEGIN:VEVENT\r\n${lines.join('\r\n')}\r\nEND:VEVENT`;

async function lookup(ics, now, students = emptyStudents) {
  globalThis.fetch = async () => new Response(ics);
  return findCurrentOrUpcomingLesson('https://calendar.test/secret.ics', students, undefined, now);
}

test('returns active and future lessons, skips already ended lessons', async () => {
  const now = new Date('2026-11-28T12:00:00Z');
  const results = await lookup(feed(
    event(['SUMMARY:Russian lesson with Ana', 'DTSTART:20261128T113000Z', 'DTEND:20261128T115000Z']),
    event(['SUMMARY:Russian lesson with Ben', 'DTSTART:20261128T120500Z', 'DTEND:20261128T125500Z']),
    event(['SUMMARY:Russian lesson with Cam', 'DTSTART:20261128T121000Z', 'DTEND:20261128T125000Z']),
  ), now);
  assert.equal(results.status, 'upcoming');
  assert.equal(results.extractedName, 'Ben');
});

test('matches calendar keywords as whole words', async () => {
  const result = await lookup(feed(
    event(['SUMMARY:NotRussian unrelated meeting', 'DTSTART:20261128T120500Z']),
  ), new Date('2026-11-28T12:00:00Z'));
  assert.equal(result, null);
});

test('keeps weekly lesson at the same local time across DST', async () => {
  const result = await lookup(feed(event([
    'UID:weekly', 'SUMMARY:Russian lesson with Ana',
    'DTSTART;TZID=America/New_York:20261025T060000',
    'DTEND;TZID=America/New_York:20261025T063000',
    'RRULE:FREQ=WEEKLY;BYDAY=SU;COUNT=4',
  ])), new Date('2026-11-01T10:45:00Z'));
  assert.equal(result.start.toISOString(), '2026-11-01T11:00:00.000Z');
});

test('converts local times correctly when the offset changes that day', async () => {
  const result = await lookup(feed(event([
    'SUMMARY:Russian lesson with Ana',
    'DTSTART;TZID=America/New_York:20270314T060000',
    'DTEND;TZID=America/New_York:20270314T063000',
  ])), new Date('2027-03-14T09:50:00Z'));
  assert.equal(result.start.toISOString(), '2027-03-14T10:00:00.000Z');
});

test('applies EXDATE in the recurrence timezone', async () => {
  const result = await lookup(feed(event([
    'UID:weekly', 'SUMMARY:Russian lesson with Ana',
    'DTSTART;TZID=America/New_York:20261025T060000',
    'DTEND;TZID=America/New_York:20261025T063000',
    'RRULE:FREQ=WEEKLY;COUNT=4',
    'EXDATE;TZID=America/New_York:20261101T060000',
  ])), new Date('2026-11-01T10:45:00Z'));
  assert.equal(result, null);
});

test('applies moved and canceled recurring-instance overrides', async () => {
  const series = event([
    'UID:weekly', 'SUMMARY:Russian lesson with Ana',
    'DTSTART:20261128T120000Z', 'DTEND:20261128T125000Z',
    'RRULE:FREQ=WEEKLY;COUNT=3',
  ]);
  const moved = event([
    'UID:weekly', 'RECURRENCE-ID:20261128T120000Z', 'SUMMARY:Russian lesson with Ana',
    'DTSTART:20261128T131500Z', 'DTEND:20261128T140500Z',
    'DESCRIPTION:Перенесено на 13:15',
  ]);
  const canceled = event([
    'UID:weekly', 'RECURRENCE-ID:20261128T120000Z', 'STATUS:CANCELLED',
    'DTSTART:20261128T120000Z', 'DTEND:20261128T125000Z',
  ]);
  let result = await lookup(feed(series, moved), new Date('2026-11-28T13:00:00Z'));
  assert.equal(result.start.toISOString(), '2026-11-28T13:15:00.000Z');
  assert.equal(result.description, 'Перенесено на 13:15');
  result = await lookup(feed(series, canceled), new Date('2026-11-28T12:10:00Z'));
  assert.equal(result, null);
});

test('finds a moved lesson when its original time is outside the search window', async () => {
  const series = event([
    'UID:weekly', 'SUMMARY:Russian lesson with Ana',
    'DTSTART:20261121T120000Z', 'DTEND:20261121T123000Z',
    'RRULE:FREQ=WEEKLY',
  ]);
  const moved = event([
    'UID:weekly', 'RECURRENCE-ID:20261128T120000Z',
    'SUMMARY:Russian lesson with Zoe',
    'DTSTART:20261128T131500Z', 'DTEND:20261128T134500Z',
  ]);
  const result = await lookup(feed(series, moved), new Date('2026-11-28T13:00:00Z'));
  assert.equal(result.title, 'Russian lesson with Zoe');
  assert.equal(result.extractedName, 'Zoe');
});

test('skips invalid timezones and recurrence intervals', async () => {
  const result = await lookup(feed(
    event([
      'SUMMARY:Russian lesson with Ana',
      'DTSTART;TZID=Not/A_Zone:20261128T131500',
      'RRULE:FREQ=WEEKLY',
    ]),
    event([
      'SUMMARY:Russian lesson with Ben',
      'DTSTART:20261121T120000Z',
      'RRULE:FREQ=WEEKLY;INTERVAL=oops',
    ]),
  ), new Date('2026-11-28T13:00:00Z'));
  assert.equal(result, null);
});

test('finds an open weekly series that started more than 520 weeks ago', async () => {
  const result = await lookup(feed(event([
    'UID:old-weekly', 'SUMMARY:Russian lesson with Ana',
    'DTSTART:20000101T120000Z',
    'RRULE:FREQ=WEEKLY',
  ])), new Date('2026-11-28T12:00:00Z'));
  assert.equal(result.start.toISOString(), '2026-11-28T12:00:00.000Z');
});

test('honors WKST and COUNT across a multi-day, multi-week recurrence', async () => {
  const ics = feed(event([
    'UID:weekly', 'SUMMARY:Russian lesson with Ana',
    'DTSTART:20261104T100000Z',
    'RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=SU,WE;WKST=SU;COUNT=4',
  ]));
  const result = await lookup(ics, new Date('2026-11-29T09:50:00Z'));
  assert.equal(result.start.toISOString(), '2026-11-29T10:00:00.000Z');
  const exhausted = await lookup(ics, new Date('2026-12-02T09:50:00Z'));
  assert.equal(exhausted, null);
});

test('UTC recurrence dates do not depend on the host timezone', async () => {
  const oldTimezone = process.env.TZ;
  process.env.TZ = 'America/Los_Angeles';
  try {
    const result = await lookup(feed(event([
      'SUMMARY:Russian lesson with Ana',
      'DTSTART:20261121T120000Z',
      'RRULE:FREQ=WEEKLY;COUNT=3',
    ])), new Date('2026-11-28T12:00:00Z'));
    assert.equal(result.start.toISOString(), '2026-11-28T12:00:00.000Z');
  } finally {
    if (oldTimezone === undefined) delete process.env.TZ;
    else process.env.TZ = oldTimezone;
  }
});

test('rejects malformed iCalendar responses', async () => {
  await assert.rejects(
    lookup('<html>login required</html>', new Date('2026-11-28T12:00:00Z')),
    /APP_MESSAGE:/,
  );
});

test('recognizes a programming lesson and a German tutoring session', async () => {
  const now = new Date('2026-11-28T12:00:00Z');
  const english = await lookup(feed(event([
    'SUMMARY:Python tutoring with Jamie', 'DTSTART:20261128T120500Z',
  ])), now);
  assert.equal(english.extractedName, 'Jamie');
  const german = await lookup(feed(event([
    'SUMMARY:Informatik Nachhilfe mit Morgan', 'DTSTART:20261128T120500Z',
  ])), now);
  assert.equal(german.extractedName, 'Morgan');
});

test('does not suggest a canceled recurrence whose record omits DTSTART', async () => {
  const series = event([
    'UID:weekly', 'SUMMARY:Python tutoring with Jamie', 'DTSTART:20261128T120000Z', 'RRULE:FREQ=WEEKLY',
  ]);
  const canceled = event([
    'UID:weekly', 'RECURRENCE-ID:20261128T120000Z', 'STATUS:CANCELLED',
  ]);
  assert.equal(await lookup(feed(series, canceled), new Date('2026-11-28T12:05:00Z')), null);
});
