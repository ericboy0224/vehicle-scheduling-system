export function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;
}

export function isNarrowScreen(): boolean {
  return typeof window.matchMedia === 'function'
    ? window.matchMedia('(max-width: 600px)').matches
    : false;
}
