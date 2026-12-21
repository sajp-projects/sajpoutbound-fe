import { RoleWorkHourWindow } from "@/types/role";

/**
 * Role work hours ("jam kerja") helpers. Mirrors sajpoutbound-be/src/lib/workHours.ts:
 * times are Asia/Jakarta wall-clock, dayOfWeek is ISO (1 = Senin ... 7 = Minggu),
 * and a window with endTime <= startTime runs past midnight into the next day.
 */

/** Days in display order, Senin first. */
export const WORK_DAYS = [
  { dayOfWeek: 1, name: "Senin" },
  { dayOfWeek: 2, name: "Selasa" },
  { dayOfWeek: 3, name: "Rabu" },
  { dayOfWeek: 4, name: "Kamis" },
  { dayOfWeek: 5, name: "Jumat" },
  { dayOfWeek: 6, name: "Sabtu" },
  { dayOfWeek: 7, name: "Minggu" },
] as const;

export const getDayName = (dayOfWeek: number) =>
  WORK_DAYS.find((d) => d.dayOfWeek === dayOfWeek)?.name ?? "-";

/** Start and end of a full day. "24:00" can only be an end time. */
export const FULL_DAY = { startTime: "00:00", endTime: "24:00" } as const;

export const timeToMinutes = (time: string): number => {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
};

export const isOvernight = (window: RoleWorkHourWindow) =>
  timeToMinutes(window.endTime) <= timeToMinutes(window.startTime);

export const isFullDay = (window: RoleWorkHourWindow) =>
  window.startTime === FULL_DAY.startTime && window.endTime === FULL_DAY.endTime;

export const sortWindows = <T extends RoleWorkHourWindow>(windows: T[]): T[] =>
  [...windows].sort(
    (a, b) =>
      a.dayOfWeek - b.dayOfWeek ||
      timeToMinutes(a.startTime) - timeToMinutes(b.startTime)
  );

/** "07:00 - 17:00", with a note for windows that cross midnight. */
export const formatWindow = (window: RoleWorkHourWindow): string => {
  if (isFullDay(window)) return "24 jam";
  if (window.endTime === "00:00") return `${window.startTime} - 24:00`;
  return `${window.startTime} - ${window.endTime}${
    isOvernight(window) ? " (hari berikutnya)" : ""
  }`;
};

/** Current ISO weekday and minute of the day in Asia/Jakarta. */
export const getJakartaNow = (now: Date = new Date()) => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Jakarta",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

  return {
    dayOfWeek: weekdays.indexOf(get("weekday")) + 1,
    minuteOfDay: Number(get("hour")) * 60 + Number(get("minute")),
  };
};

export const isWithinWorkHours = (
  windows: RoleWorkHourWindow[],
  now: Date = new Date()
): boolean => {
  const { dayOfWeek, minuteOfDay } = getJakartaNow(now);
  const previousDay = dayOfWeek === 1 ? 7 : dayOfWeek - 1;

  return windows.some((window) => {
    const start = timeToMinutes(window.startTime);
    const end = timeToMinutes(window.endTime);

    if (!isOvernight(window)) {
      return (
        window.dayOfWeek === dayOfWeek &&
        minuteOfDay >= start &&
        minuteOfDay < end
      );
    }

    if (window.dayOfWeek === dayOfWeek && minuteOfDay >= start) return true;
    if (window.dayOfWeek === previousDay && minuteOfDay < end) return true;
    return false;
  });
};

/** Returns an error message for an invalid schedule, or null when valid. */
export const findWorkHoursProblem = (
  windows: RoleWorkHourWindow[]
): string | null => {
  for (const window of windows) {
    if (!window.startTime || !window.endTime) {
      return `Jam mulai dan jam selesai pada hari ${getDayName(
        window.dayOfWeek
      )} wajib diisi`;
    }
    if (window.startTime === window.endTime) {
      return `Jam mulai dan jam selesai pada hari ${getDayName(
        window.dayOfWeek
      )} tidak boleh sama`;
    }
  }

  const WEEK = 7 * 24 * 60;
  const segments: { start: number; end: number; day: number }[] = [];

  for (const window of windows) {
    const dayStart = (window.dayOfWeek - 1) * 24 * 60;
    const start = dayStart + timeToMinutes(window.startTime);
    let end = dayStart + timeToMinutes(window.endTime);
    if (isOvernight(window)) end += 24 * 60;

    if (end <= WEEK) {
      segments.push({ start, end, day: window.dayOfWeek });
    } else {
      segments.push({ start, end: WEEK, day: window.dayOfWeek });
      segments.push({ start: 0, end: end - WEEK, day: window.dayOfWeek });
    }
  }

  segments.sort((a, b) => a.start - b.start);
  for (let i = 1; i < segments.length; i++) {
    if (segments[i].start < segments[i - 1].end) {
      const first = getDayName(segments[i - 1].day);
      const second = getDayName(segments[i].day);
      return first === second
        ? `Jam kerja pada hari ${first} saling tumpang tindih`
        : `Jam kerja hari ${first} tumpang tindih dengan hari ${second}`;
    }
  }

  return null;
};
