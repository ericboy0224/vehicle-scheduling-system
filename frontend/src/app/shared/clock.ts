const twoDigits = (value: number) => String(value).padStart(2, '0');

export function clock(seconds: number): string {
  return [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60]
    .map(twoDigits)
    .join(':');
}

export function secondsNow(): number {
  const now = new Date();
  return now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
}

export function intervalText(seconds: number): string {
  return `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
}
