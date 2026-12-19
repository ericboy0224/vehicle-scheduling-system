let base = 'http://localhost:8080/api';

const useBase = (url) => {
  base = url;
};

async function call(method, path, body) {
  const r = await fetch(base + path, {
    method,
    headers: body ? { 'content-type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: r.status, json, version: r.headers.get('schedule-version') };
}

const sec = (t) =>
  t.split(':').reduce((a, v) => a * 60 + Number(v), 0) * (t.split(':').length === 2 ? 60 : 1);
const pathOf = (ids, stop = 60) =>
  ids.map((id) => (/^P/.test(id) ? { node_id: id, stop_time_s: stop } : { node_id: id }));
const loop = [
  'P1A',
  'B3',
  'B5',
  'P2A',
  'B6',
  'B7',
  'P3A',
  'B10',
  'B11',
  'P2B',
  'B12',
  'B13',
  'P1A',
];

async function generate(interval_s = 300, start_s = 8 * 3600, end_s = 18 * 3600) {
  const preview = await call('POST', '/schedule-generations/dry-run', {
    interval_s,
    start_s,
    end_s,
  });
  return call('POST', '/schedule-generations', {
    interval_s,
    start_s,
    end_s,
    schedule_version: preview.version,
  });
}

async function seed() {
  const applied = await generate();
  if (applied.status !== 201)
    throw new Error(
      `schedule generation answered ${applied.status}: ${JSON.stringify(applied.json)}`,
    );
  const three = [...loop, ...loop.slice(1), ...loop.slice(1)];
  const evening = (start) => ({
    vehicle_id: 'V4',
    start_s: sec(start),
    path: pathOf(three).map((p, i) => (i === 0 ? { ...p, stop_time_s: 0 } : p)),
  });
  const hand = [
    { vehicle_id: 'V4', start_s: sec('18:09:30'), path: pathOf(['Y', 'B1', 'P1A'], 0) },
    evening('18:10:00'),
    evening('18:40:00'),
    { vehicle_id: 'V4', start_s: sec('19:25:00'), path: pathOf(['P1A', 'B1', 'Y'], 0) },
  ];
  for (const service of hand) {
    const r = await call('POST', '/services', service);
    if (r.status !== 201)
      throw new Error(`a seed service answered ${r.status}: ${JSON.stringify(r.json)}`);
  }
}

module.exports = { useBase, call, sec, loop, seed };
