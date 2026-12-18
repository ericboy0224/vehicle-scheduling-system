const twoDigits = (value: number) => String(value).padStart(2, '0');

export function clock(seconds: number): string {
  return [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60]
    .map(twoDigits)
    .join(':');
}

export function hourMinute(seconds: number): string {
  return clock(seconds).slice(0, 5);
}

export function intervalText(seconds: number): string {
  return `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
}

export function duration(seconds: number): string {
  const rest = seconds % 60;
  const minutes = `${Math.floor(seconds / 60)}m`;
  return rest ? `${minutes} ${twoDigits(rest)}s` : minutes;
}

export function secondsOfDay(time: Date | null): number | null {
  if (time === null || Number.isNaN(time.getTime())) {
    return null;
  }
  return time.getHours() * 3600 + time.getMinutes() * 60 + time.getSeconds();
}

export function minuteOfDay(time: Date | null): number | null {
  const seconds = secondsOfDay(time);
  return seconds === null ? null : seconds - (seconds % 60);
}

export function timeOfDay(seconds: number): Date {
  const time = new Date();
  time.setHours(Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60, 0);
  return time;
}
