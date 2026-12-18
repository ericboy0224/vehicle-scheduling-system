const widths = new Map<string, number>();
let context: CanvasRenderingContext2D | null | undefined;

export function textWidth(text: string, font: string): number {
  const key = `${font}|${text}`;
  const known = widths.get(key);
  if (known !== undefined) {
    return known;
  }
  context ??= document.createElement('canvas').getContext('2d');
  if (!context) {
    return Number.POSITIVE_INFINITY;
  }
  context.font = font;
  const width = context.measureText(text).width;
  widths.set(key, width);
  return width;
}
