const emPerChar = 0.6;

const measuringContext = {
  font: '',
  measureText(text: string) {
    const fontPx = Number(/([\d.]+)px/.exec(this.font)?.[1] ?? 10);
    return { width: text.length * fontPx * emPerChar };
  },
};

const canvas = HTMLCanvasElement.prototype as unknown as { getContext: { measuring?: boolean } };
if (!canvas.getContext.measuring) {
  canvas.getContext = Object.assign(() => measuringContext, { measuring: true });
}
