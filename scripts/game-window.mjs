// When scores should refresh about once a minute: the NFL game windows, in Eastern time,
// with a little room for late finishes. Shared by next-run.mjs (which chains one update to
// the next) and keeper.mjs (which restarts the chain whenever it stops).
//
// Saturday NFL games only happen late in the season, so a Saturday counts as a game window
// only when this week's lineups (data/lineups.json) have a player whose game kicks off that
// Saturday, Eastern time. Before Nov 21, 2026 every Saturday afternoon ran once a minute with
// no games on. With no lineups to go on, Saturday afternoons count, to be safe.

const etDate = (ms) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date(ms));

function gameOn(date, lineupsText) {
  if (!lineupsText) return null; // unknown
  return [...lineupsText.matchAll(/"k":(\d{12,})/g)].some((m) => etDate(Number(m[1])) === date);
}

export function gameWindow(now = new Date(), lineupsText = "", { unknownSaturday = false } = {}) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", hour: "numeric", minute: "numeric", hourCycle: "h23" })
      .formatToParts(now)
      .map((p) => [p.type, p.value])
  );
  const day = parts.weekday; // Sun, Mon, ...
  const mins = Number(parts.hour) * 60 + Number(parts.minute);
  const at = (h, m = 0) => h * 60 + m;
  const ms = now.getTime();
  const saturdayGame = (date) => {
    const on = gameOn(date, lineupsText);
    return on === null ? unknownSaturday : on;
  };

  const live =
    (day === "Thu" && mins >= at(19, 45)) ||
    (day === "Fri" && mins < at(1, 15)) ||
    (day === "Sun" && mins >= at(9, 15)) || // includes the London morning games
    (day === "Mon" && (mins < at(1, 15) || mins >= at(19, 45))) ||
    (day === "Tue" && mins < at(1, 15)) ||
    (day === "Sat" && mins >= at(12, 45) && saturdayGame(etDate(ms))) ||
    (day === "Sun" && mins < at(1, 15) && saturdayGame(etDate(ms - 3 * 3600e3)));

  return { live, label: `${day} ${parts.hour}:${parts.minute} ET` };
}
