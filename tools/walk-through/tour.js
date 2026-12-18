const path = require('path');
const { parseArgs } = require('util');
const api = require('./api.js');
const scenes = require('./scenes.js');

const root = path.resolve(__dirname, '..', '..');
const places = [path.join(root, 'frontend'), __dirname];

function playwright() {
  for (const name of ['playwright', 'playwright-core']) {
    try {
      return require(require.resolve(name, { paths: places }));
    } catch {}
  }
  throw new Error('Playwright is missing. Run: npm ci --prefix tools/walk-through');
}

function options(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      base: { type: 'string', default: 'http://localhost:8080' },
      project: { type: 'string' },
      headless: { type: 'boolean', default: false },
      size: { type: 'string', default: '1920x1080' },
      shots: { type: 'string' },
    },
  });
  const [width, height] = values.size.split('x').map(Number);
  return { ...values, size: { width, height } };
}

async function launch(chromium, headless) {
  try {
    return await chromium.launch({ channel: 'chrome', headless });
  } catch {
    return chromium.launch({ headless });
  }
}

async function main() {
  const o = options(process.argv.slice(2));
  api.useBase(o.base + '/api');
  const { chromium } = playwright();
  const browser = await launch(chromium, o.headless);
  await api.seed();
  try {
    for (const name of Object.keys(scenes)) {
      console.log(`Tour: ${name}`);
      await scenes[name](browser, o);
    }
  } finally {
    await browser.close();
  }
  console.log('Tour done. The schedule now holds the day that the tour made.');
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
