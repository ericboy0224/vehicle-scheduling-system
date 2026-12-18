module.exports = () => {
  const install = () => {
    if (window.__tour || !document.body) return;
    const style = document.createElement('style');
    style.textContent = `
      #tour-layer { position: fixed; inset: 0; z-index: 2147483600; pointer-events: none; }
      #tour-layer * { box-sizing: border-box; }
      .tour-ring { position: fixed; border: 3px solid #7c3aed; border-radius: 12px; opacity: 0; transition: opacity .4s ease;
        box-shadow: 0 0 0 4px rgba(124, 58, 237, .18), 0 0 18px 4px rgba(124, 58, 237, .45); }
      .tour-ring.dim { box-shadow: 0 0 0 4px rgba(124, 58, 237, .18), 0 0 18px 4px rgba(124, 58, 237, .45), 0 0 0 200vmax rgba(15, 23, 42, .38); }
      .tour-ring.pulse { animation: tour-pulse .9s ease-out; }
      @keyframes tour-pulse { 0% { transform: scale(1.18); } 60% { transform: scale(.98); } 100% { transform: scale(1); } }
      .tour-svg { position: fixed; inset: 0; width: 100vw; height: 100vh; opacity: 0; transition: opacity .4s ease; overflow: visible; }
      .tour-card { position: fixed; width: 400px; background: #ffffff; color: #111827; border-radius: 14px; border-left: 7px solid #7c3aed;
        box-shadow: 0 14px 38px rgba(15, 23, 42, .30), 0 3px 10px rgba(15, 23, 42, .18); padding: 18px 22px 18px 20px;
        font-family: "Helvetica Neue", Arial, sans-serif; opacity: 0; transform: translateY(6px); transition: opacity .45s ease, transform .45s ease; }
      .tour-card.on, .tour-ring.on, .tour-svg.on { opacity: 1; transform: none; }
      .tour-head { display: flex; align-items: center; gap: 12px; margin-bottom: 8px; }
      .tour-badge { flex: none; width: 34px; height: 34px; border-radius: 50%; background: #7c3aed; color: #fff; font-weight: 700; font-size: 18px;
        display: flex; align-items: center; justify-content: center; }
      .tour-title { font-weight: 700; font-size: 25px; line-height: 1.2; }
      .tour-body { font-size: 20px; line-height: 1.42; color: #374151; }
      .tour-intro { position: fixed; left: 50%; top: 50%; width: 640px; transform: translate(-50%, -46%); opacity: 0; transition: opacity .45s ease, transform .45s ease;
        background: #ffffff; color: #111827; border-radius: 18px; border-top: 8px solid #7c3aed; padding: 30px 36px;
        box-shadow: 0 0 0 200vmax rgba(15, 23, 42, .45), 0 18px 48px rgba(15, 23, 42, .35); font-family: "Helvetica Neue", Arial, sans-serif; }
      .tour-intro.on { opacity: 1; transform: translate(-50%, -50%); }
      .tour-intro .tour-title { display: block; font-size: 34px; margin-bottom: 12px; }
      .tour-intro .tour-body { font-size: 23px; }`;
    document.head.appendChild(style);
    const layer = document.createElement('div');
    layer.id = 'tour-layer';
    layer.innerHTML =
      '<svg class="tour-svg"><line stroke="#7c3aed" stroke-width="3" stroke-linecap="round"/><circle r="7" fill="#7c3aed" stroke="#fff" stroke-width="2.5"/></svg><div class="tour-ring"></div><div class="tour-card"><div class="tour-head"><span class="tour-badge"></span><span class="tour-title"></span></div><div class="tour-body"></div></div><div class="tour-intro"><span class="tour-title"></span><div class="tour-body"></div></div>';
    document.body.appendChild(layer);
    const card = layer.querySelector('.tour-card');
    const intro = layer.querySelector('.tour-intro');
    const ring = layer.querySelector('.tour-ring');
    const svg = layer.querySelector('.tour-svg');
    const line = svg.querySelector('line');
    const dot = svg.querySelector('circle');
    const gap = 64;
    const margin = 14;
    let state = null;

    const rectOf = (el) => {
      if (!el || !el.isConnected) return null;
      const r = el.getBoundingClientRect();
      return r.width === 0 && r.height === 0
        ? null
        : {
            left: r.left,
            top: r.top,
            right: r.right,
            bottom: r.bottom,
            width: r.width,
            height: r.height,
          };
    };
    const grow = (r, d) => ({
      left: r.left - d,
      top: r.top - d,
      right: r.right + d,
      bottom: r.bottom + d,
    });
    const hits = (a, b) =>
      a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

    const candidate = (side, t, w, h, shift, push = 0) => {
      const vw = innerWidth;
      const vh = innerHeight;
      const g = gap + push;
      let x;
      let y;
      if (side === 'right') {
        x = t.right + g;
        y = t.top + t.height / 2 - h / 2 + shift;
      }
      if (side === 'left') {
        x = t.left - g - w;
        y = t.top + t.height / 2 - h / 2 + shift;
      }
      if (side === 'below') {
        y = t.bottom + g;
        x = t.left + t.width / 2 - w / 2 + shift;
      }
      if (side === 'above') {
        y = t.top - g - h;
        x = t.left + t.width / 2 - w / 2 + shift;
      }
      if (side === 'right' || side === 'left') y = clamp(y, margin, vh - h - margin);
      else x = clamp(x, margin, vw - w - margin);
      return { left: x, top: y, right: x + w, bottom: y + h };
    };

    const fitter = (t) => {
      const avoid = [
        grow(t, 10),
        ...state.avoid
          .map(rectOf)
          .filter(Boolean)
          .map((r) => grow(r, 10)),
        ...(state.opts.keep || []),
      ];
      return (c) =>
        c.left >= margin - 1 &&
        c.top >= margin - 1 &&
        c.right <= innerWidth - margin + 1 &&
        c.bottom <= innerHeight - margin + 1 &&
        !avoid.some((a) => hits(c, a));
    };

    const place = (t) => {
      const w = card.offsetWidth;
      const h = card.offsetHeight;
      const room = {
        right: innerWidth - t.right,
        left: t.left,
        below: innerHeight - t.bottom,
        above: t.top,
      };
      const sides = state.opts.side
        ? [state.opts.side]
        : Object.keys(room).sort((a, b) => room[b] - room[a]);
      const fits = fitter(t);
      const avoid = [
        ...state.avoid
          .map(rectOf)
          .filter(Boolean)
          .map((r) => grow(r, 10)),
        ...(state.opts.keep || []),
      ];
      for (const side of sides) {
        for (const shift of [0, 60, -60, 120, -120, 200, -200, 300, -300, 420, -420]) {
          const c = candidate(side, t, w, h, shift);
          if (fits(c)) return { side, shift };
        }
      }
      for (const side of sides) {
        for (const shift of [0, 120, -120, 300, -300]) {
          let push = 0;
          for (let i = 0; i < 8; i++) {
            const c = candidate(side, t, w, h, shift, push);
            if (fits(c)) return { side, shift, push };
            const a = avoid.find((r) => hits(c, r));
            if (!a) break;
            if (side === 'below') push += a.bottom + 6 - c.top;
            if (side === 'above') push += c.bottom - (a.top - 6);
            if (side === 'right') push += a.right + 6 - c.left;
            if (side === 'left') push += c.right - (a.left - 6);
          }
        }
      }
      return { side: sides[0], shift: 0, forced: true };
    };

    const edgePoint = (r, px, py) => ({
      x: clamp(px, r.left, r.right),
      y: clamp(py, r.top, r.bottom),
    });

    const frame = () => {
      if (!state) return;
      const t = rectOf(state.target);
      if (!t) {
        ring.classList.remove('on');
        svg.classList.remove('on');
        requestAnimationFrame(frame);
        return;
      }
      let c =
        state.spot &&
        candidate(
          state.spot.side,
          t,
          card.offsetWidth,
          card.offsetHeight,
          state.spot.shift,
          state.spot.push,
        );
      if (!c || (!state.spot.forced && state.moved(t) && !fitter(t)(c))) {
        state.spot = place(t);
        c = candidate(
          state.spot.side,
          t,
          card.offsetWidth,
          card.offsetHeight,
          state.spot.shift,
          state.spot.push,
        );
      }
      state.last = t;
      card.style.left = c.left + 'px';
      card.style.top = c.top + 'px';
      const pad = state.opts.pad ?? 6;
      ring.style.left = t.left - pad + 'px';
      ring.style.top = t.top - pad + 'px';
      ring.style.width = t.width + pad * 2 + 'px';
      ring.style.height = t.height + pad * 2 + 'px';
      ring.style.borderRadius = Math.min(14, (t.height + pad * 2) / 2) + 'px';
      const ringBox = grow(t, pad);
      const cx = (c.left + c.right) / 2;
      const cy = (c.top + c.bottom) / 2;
      const end = edgePoint(ringBox, cx, cy);
      const start = edgePoint(c, end.x, end.y);
      line.setAttribute('x1', start.x);
      line.setAttribute('y1', start.y);
      line.setAttribute('x2', end.x);
      line.setAttribute('y2', end.y);
      dot.setAttribute('cx', end.x);
      dot.setAttribute('cy', end.y);
      state.geometry = { target: t, card: c, start, end, forced: !!state.spot.forced };
      ring.classList.add('on');
      svg.classList.add('on');
      requestAnimationFrame(frame);
    };

    const aim = (target, avoid) => {
      state.target = target;
      state.avoid = avoid || [];
      state.spot = null;
      state.last = null;
      ring.classList.remove('pulse');
      void ring.offsetWidth;
      ring.classList.add('pulse');
    };

    window.__tour = {
      show(target, avoid, opts) {
        state = {
          opts,
          moved: (t) =>
            !state.last ||
            Math.abs(t.left - state.last.left) > 3 ||
            Math.abs(t.top - state.last.top) > 3 ||
            Math.abs(t.width - state.last.width) > 3,
        };
        card.querySelector('.tour-badge').textContent = opts.n;
        card.querySelector('.tour-title').textContent = opts.title;
        card.querySelector('.tour-body').textContent = opts.body;
        ring.classList.toggle('dim', !!opts.dim);
        aim(target, avoid);
        card.classList.add('on');
        requestAnimationFrame(frame);
      },
      retarget(target, avoid, dim) {
        if (!state) return;
        aim(target, avoid);
        ring.classList.toggle('dim', !!dim);
      },
      intro(title, text) {
        intro.querySelector('.tour-title').textContent = title;
        intro.querySelector('.tour-body').textContent = text;
        intro.classList.toggle('on', !!title);
      },
      hide() {
        state = null;
        card.classList.remove('on');
        ring.classList.remove('on');
        svg.classList.remove('on');
      },
      geometry() {
        return state ? state.geometry : null;
      },
    };
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install);
  else install();
};
