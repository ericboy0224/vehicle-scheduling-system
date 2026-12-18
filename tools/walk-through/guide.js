const path = require('path');
const callout = require('./callout.js');
const steps = require('./steps.js');

const cursor = () => {
  const install = () => {
    if (document.getElementById('tour-cursor')) return;
    const style = document.createElement('style');
    style.textContent = `
      #tour-cursor { position: fixed; left: 0; top: 0; width: 28px; height: 28px; z-index: 2147483647; pointer-events: none;
        transform: translate(-3px, -2px); filter: drop-shadow(0 2px 3px rgba(0,0,0,.45)); }
      .tour-ripple { position: fixed; z-index: 2147483646; pointer-events: none; width: 44px; height: 44px; margin: -22px 0 0 -22px;
        border-radius: 50%; border: 3px solid rgba(255, 152, 0, .95); background: rgba(255, 152, 0, .25);
        animation: tour-ripple .6s ease-out forwards; }
      @keyframes tour-ripple { from { transform: scale(.3); opacity: 1; } to { transform: scale(1.6); opacity: 0; } }`;
    document.documentElement.appendChild(style);
    const arrow = document.createElement('div');
    arrow.id = 'tour-cursor';
    arrow.innerHTML =
      '<svg width="28" height="28" viewBox="0 0 28 28"><path d="M3 2 L3 22 L8.5 17 L12.5 26 L16 24.5 L12 15.8 L19.5 15.8 Z" fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    const saved = JSON.parse(sessionStorage.getItem('tour-cursor') || '[480,360]');
    arrow.style.left = saved[0] + 'px';
    arrow.style.top = saved[1] + 'px';
    document.documentElement.appendChild(arrow);
    window.addEventListener(
      'mousemove',
      (e) => {
        arrow.style.left = e.clientX + 'px';
        arrow.style.top = e.clientY + 'px';
        sessionStorage.setItem('tour-cursor', JSON.stringify([e.clientX, e.clientY]));
      },
      true,
    );
    window.addEventListener(
      'mousedown',
      (e) => {
        const ripple = document.createElement('div');
        ripple.className = 'tour-ripple';
        ripple.style.left = e.clientX + 'px';
        ripple.style.top = e.clientY + 'px';
        document.documentElement.appendChild(ripple);
        setTimeout(() => ripple.remove(), 700);
      },
      true,
    );
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install);
  else install();
};

const readingMs = (step) => 1200 + 300 * `${step.title} ${step.body}`.split(/\s+/).length;

class Guide {
  constructor(browser, options, name) {
    this.browser = browser;
    this.options = options;
    this.name = name;
    this.lastStep = null;
    this.lastAction = 0;
    this.count = 0;
    this.scene = steps.find((s) => s.id === name);
  }

  async start(halves = ['main'], setup) {
    this.pages = {};
    this.contexts = [];
    for (const [index, id] of halves.entries()) {
      const split = halves.length > 1;
      const size = this.options.size;
      const viewport = this.options.headless
        ? { width: split ? size.width / 2 : size.width, height: size.height }
        : null;
      const context = await this.browser.newContext({ viewport });
      await context.addInitScript(cursor);
      await context.addInitScript(callout);
      const page = await context.newPage();
      if (!this.options.headless) await this.place(context, page, index, halves.length);
      if (setup) await setup(page, id);
      const inner = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
      page.mouseAt = { x: inner.width / 2, y: inner.height / 2 };
      page.on('pageerror', (e) => console.log(`[${id}] page error`, e.message));
      this.pages[id] = page;
      this.contexts.push(context);
    }
    this.page = this.pages[halves[0]];
    return this.page;
  }

  async place(context, page, index, count) {
    const screen = await page.evaluate(() => ({
      x: screen.availLeft || 0,
      y: screen.availTop || 0,
      width: screen.availWidth,
      height: screen.availHeight,
    }));
    const width = Math.floor(screen.width / count);
    const cdp = await context.newCDPSession(page);
    const { windowId } = await cdp.send('Browser.getWindowForTarget');
    await cdp.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } });
    await cdp.send('Browser.setWindowBounds', {
      windowId,
      bounds: { left: screen.x + index * width, top: screen.y, width, height: screen.height },
    });
    await this.wait(400);
  }

  async intro(page = this.page) {
    await page.evaluate(
      ([title, text]) => window.__tour.intro(title, text),
      [this.scene.intro.title, this.scene.intro.text],
    );
    await this.wait(1500 + 300 * this.scene.intro.text.split(/\s+/).length);
    await page.evaluate(() => window.__tour.intro('', ''));
    await this.wait(500);
  }

  async shot(page) {
    if (!this.options.shots) return;
    const file = path.join(
      this.options.shots,
      `${this.name}-${String(this.count).padStart(2, '0')}.png`,
    );
    await page.screenshot({ path: file });
  }

  async step(key, target, opts = {}) {
    const page = opts.page || this.page;
    await this.settle();
    await this.hide();
    const step = this.scene.steps[key];
    if (!step) throw new Error(`${this.name}.${key}: no step text`);
    await target.waitFor({ state: 'visible', timeout: 20000 });
    if (opts.scroll)
      await target.evaluate((el) => el.scrollIntoView({ behavior: 'smooth', block: 'center' }));
    if (opts.scroll) await this.wait(800);
    const handle = await target.elementHandle();
    const avoid = [];
    for (const a of opts.avoid || []) {
      const h = await a.elementHandle({ timeout: 2000 }).catch(() => null);
      if (h) avoid.push(h);
    }
    this.count += 1;
    await page.evaluate(
      ([el, list, o]) => window.__tour.show(el, list, o),
      [
        handle,
        avoid,
        {
          n: this.count,
          title: step.title,
          body: step.body,
          dim: !!opts.dim,
          side: opts.side,
          pad: opts.pad,
          keep: opts.keep,
        },
      ],
    );
    this.calloutPage = page;
    this.lastStep = { at: Date.now(), need: readingMs(step) };
    await this.wait(opts.lead ?? 600);
    await this.shot(page);
  }

  async point(target, opts = {}) {
    const page = opts.page || this.calloutPage || this.page;
    await target.waitFor({ state: 'visible', timeout: 20000 });
    const handle = await target.elementHandle();
    await page.evaluate(([el, dim]) => window.__tour.retarget(el, [], dim), [handle, !!opts.dim]);
  }

  async hide() {
    if (!this.calloutPage) return;
    const page = this.calloutPage;
    this.calloutPage = null;
    await page.evaluate(() => window.__tour && window.__tour.hide()).catch(() => {});
    await this.wait(450);
  }

  async settle(extra = 0) {
    if (!this.lastStep) return;
    const actionHold = this.lastAction ? this.lastAction + 1500 - this.lastStep.at : 0;
    const left = Math.max(this.lastStep.need, actionHold) + extra - (Date.now() - this.lastStep.at);
    if (left > 0) await this.wait(left);
  }

  async wait(ms) {
    await new Promise((r) => setTimeout(r, ms));
  }

  async hidden(target) {
    return target.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return r.top < 80 || r.bottom > innerHeight - 90;
    });
  }

  async moveTo(target, page = this.page, opts = {}) {
    let x, y;
    if (typeof target.x === 'number') ({ x, y } = target);
    else {
      await target.waitFor({ state: 'visible', timeout: 20000 });
      if (opts.scroll !== false && (await this.hidden(target))) {
        await target.evaluate((el) => el.scrollIntoView({ behavior: 'smooth', block: 'center' }));
        await this.wait(800);
      }
      const box = await target.boundingBox();
      x = box.x + box.width * (opts.fx ?? 0.5);
      y = box.y + box.height * (opts.fy ?? 0.5);
    }
    const from = page.mouseAt;
    const dist = Math.hypot(x - from.x, y - from.y);
    const count = Math.max(8, Math.min(40, Math.round(dist / 25)));
    const duration = Math.max(250, Math.min(900, dist * 0.9));
    for (let i = 1; i <= count; i++) {
      const p = i / count;
      const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      await page.mouse.move(from.x + (x - from.x) * e, from.y + (y - from.y) * e);
      await this.wait(duration / count);
    }
    page.mouseAt = { x, y };
    return { x, y };
  }

  async drag(page, to) {
    await page.mouse.down();
    const from = page.mouseAt;
    for (let i = 1; i <= 30; i++) {
      const p = i / 30;
      const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      await page.mouse.move(from.x + (to - from.x) * e, from.y);
      await this.wait(35);
    }
    page.mouseAt = { x: to, y: from.y };
    await page.mouse.up();
    this.lastAction = Date.now();
  }

  async click(target, page = this.page, opts = {}) {
    await this.moveTo(target, page, opts);
    await this.wait(180);
    await page.mouse.down();
    await this.wait(90);
    await page.mouse.up();
    this.lastAction = Date.now();
    await this.wait(opts.after ?? 350);
  }

  async type(target, text, page = this.page, opts = {}) {
    await this.click(target, page, { after: 150, ...opts });
    if (opts.clear !== false) {
      await page.keyboard.press('ControlOrMeta+A');
      await this.wait(120);
    }
    await page.keyboard.type(text, { delay: opts.delay ?? 130 });
    this.lastAction = Date.now();
    await this.wait(300);
  }

  async key(name, page = this.page) {
    await page.keyboard.press(name);
    this.lastAction = Date.now();
    await this.wait(300);
  }

  async until(fn, timeout = 20000) {
    const end = Date.now() + timeout;
    let last;
    while (Date.now() < end) {
      try {
        last = await fn();
        if (last === true) return;
      } catch (e) {
        last = e.message;
      }
      await this.wait(150);
    }
    throw new Error(`${this.name}: timeout waiting, last ${last}`);
  }

  async stop() {
    await this.settle(300);
    await this.hide();
    await this.wait(700);
    for (const c of this.contexts) await c.close();
  }
}

module.exports = { Guide };
