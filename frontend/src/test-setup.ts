const emPerChar = 0.6;

const measuringContext = {
  font: '',
  measureText(text: string) {
    const fontPx = Number(/([\d.]+)px/.exec(this.font)?.[1] ?? 10);
    return { width: text.length * fontPx * emPerChar };
  },
};

HTMLCanvasElement.prototype.getContext = function getContext() {
  return measuringContext;
} as unknown as HTMLCanvasElement['getContext'];
