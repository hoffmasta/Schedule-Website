// Quick check that rotating-week schedules parse and rotate correctly.
// Run with: npm run verify   (Node 22.18+ runs TypeScript directly)
import { parseMainSchedule, parseSpecialDays, ScheduleCalendar } from "../src/schedule/model.ts";

const csv = [
	"Campus,Grade Level Category/Group,Day/s of the Week(M,T,W,Th, and/or F),Week,Hour/Period,Start Time (24 hr),End Time (24 hr)",
	"Vinland,High School,\"M, T, Th\",A,1,8:15,8:58",
	"Vinland,High School,\"M, T, Th\",B,1,8:30,9:13",
	"Vinland,High School,\"W, F\",A,1,8:59,9:40",
	"Vinland,High School,\"W, F\",B,1,9:10,9:51",
	"Vinland,High School,\"M, T, W, Th, F\",All,ZH,8:00,8:15"
].join("\n");

function expect(actual: unknown, expected: unknown, label: string): void {
	if (actual !== expected) throw new Error(`${label}: expected ${String(expected)}, got ${String(actual)}`);
}

const main = parseMainSchedule(csv, "");
const special = parseSpecialDays("Name,Campus,Grade,Dates\n", "", null);
const calendar = new ScheduleCalendar(main, special);

expect(main.weeks.a?.mtth["1"], "08:15-08:58", "Week A parse");
expect(main.weeks.b?.mtth["1"], "08:30-09:13", "Week B parse");
expect(main.weeks.b?.mtth.ZH, "08:00-08:15", "All-weeks rows merge into every week");

// Rotation follows the ISO week number: ISO week 3 -> first week (A), ISO week 2 -> second week (B).
const mondayA = calendar.regularScheduleForDate(new Date("2026-01-12T12:00:00"));
const mondayB = calendar.regularScheduleForDate(new Date("2026-01-05T12:00:00"));
expect(mondayA?.["1"], "08:15-08:58", "Week A selection");
expect(mondayB?.["1"], "08:30-09:13", "Week B selection");

const forcedB = new ScheduleCalendar(main, special, "b").regularScheduleForDate(new Date("2026-01-12T12:00:00"));
expect(forcedB?.["1"], "08:30-09:13", "Manual week selection");

// A day with its own periods uses them even if another row marks the day "Normal".
const mixedDay = parseSpecialDays([
	"Name,Campus,Grade,Dates,Hour/Period,Start,End,Name in Spanish",
	"Finals,Vinland,High School,01/12/2026-01/13/2026,Normal,,,",
	"Finals,Vinland,High School,01/12/2026,7 + Spanish 3,10:25,12:25,"
].join("\n"), "", null);
const mixedCalendar = new ScheduleCalendar(main, mixedDay);
expect(JSON.stringify(mixedCalendar.scheduleForDate(new Date("2026-01-12T12:00:00"))), '{"7 + Spanish 3":"10:25-12:25"}', "Special periods beat Normal");
expect(mixedCalendar.scheduleForDate(new Date("2026-01-13T12:00:00"))?.ZH, "08:00-08:15", "Normal keeps the regular schedule");

console.log(JSON.stringify({
	weekA: main.weeks.a.mtth["1"],
	weekB: main.weeks.b.mtth["1"],
	selectedA: mondayA?.["1"],
	selectedB: mondayB?.["1"]
}));
