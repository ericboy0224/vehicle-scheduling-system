import { textWidth } from './text-width';

describe('textWidth', () => {
  it('should measure a text in its font once and keep the result', () => {
    const context = document.createElement('canvas').getContext('2d') as CanvasRenderingContext2D;
    const measure = vi.spyOn(context, 'measureText');
    expect(textWidth('#4711', '10px monospace')).toBe(30);
    expect(textWidth('#4711', '10px monospace')).toBe(30);
    expect(textWidth('#4711', '20px monospace')).toBe(60);
    expect(measure).toHaveBeenCalledTimes(2);
  });
});
