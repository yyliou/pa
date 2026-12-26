// Opening hours of the exercises. Each one opens on the day of the class of its week
// and closes on Friday at 23:59 (UTC+8).

// ---------- Fill in these lines at the start of the semester ----------

const SEMESTER = {
  firstMonday: null, // the Monday of week 1, for example "2027-02-22"
  classDay: null,    // for example "Tuesday"
  classTime: "00:00", // the exercise opens at this time on the day of the class
};

const EXERCISE_WEEKS = { ex1: 1, ex2: 2, ex3: 3, ex4: 4, ex5: 5, ex6: 6, ex7: 7, ex8: 10, ex9: 11, ex10: 12, ex11: 13, ex12: 14 };

// Exercises with other hours, for example because of a holiday:
//   ex7: { opens: "2027-04-06 13:10", closes: "2027-04-09 23:59" },
const EXCEPTIONS = {
};

// ---------- Calculation ----------

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const FRIDAY = WEEKDAYS.indexOf("Friday");

const taipeiDate = (day, time) => new Date(`${day}T${time}:00+08:00`);
const later = (date, days) => new Date(date.getTime() + days * DAY);

// Returns { opens, closes }, or null while the dates are not known.
function openingHours(exercise) {
  const exception = EXCEPTIONS[exercise];
  if (exception) return { opens: taipeiDate(...exception.opens.split(" ")), closes: taipeiDate(...exception.closes.split(" ")) };

  const { firstMonday, classDay, classTime } = SEMESTER;
  if (!firstMonday || !classDay) return null;
  const daysToWeek = 7 * (EXERCISE_WEEKS[exercise] - 1);
  const opens = later(taipeiDate(firstMonday, classTime), daysToWeek + WEEKDAYS.indexOf(classDay));
  const closes = later(taipeiDate(firstMonday, "23:59"), daysToWeek + FRIDAY);
  return { opens, closes: closes > opens ? closes : later(closes, 7) };
}

// The minute 23:59 still belongs to the opening hours.
const isOpenAt = ({ opens, closes }, time) => time >= opens && time < closes.getTime() + MINUTE;

// ---------- Text ----------

const hoursFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Taipei", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
});

const describeHours = (hours, gap = " ") =>
  hours ? `${hoursFormat.format(hours.opens)} –${gap}${hoursFormat.format(hours.closes)}` : "To be announced";

// ---------- Clock ----------
// The web server tells the time, because the clock of a computer can be changed.

let clockError = 0;

async function readServerClock() {
  const response = await fetch(`${location.pathname}?time=${Date.now()}`, { method: "HEAD", cache: "no-store" });
  const serverTime = Date.parse(response.headers.get("Date"));
  if (serverTime) clockError = serverTime - Date.now();
}

const currentTime = () => new Date(Date.now() + clockError);
