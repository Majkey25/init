import assert from 'node:assert/strict';
import test from 'node:test';
import { careerArrows, careerRange, careerWindow, getExperience } from '../src/data/career.ts';

test('arrows follow the visible window and distinguish clipped from ongoing work', () => {
  const job = { start: 100, end: 200, ongoing: false };
  const none = { earlier: false, later: false };
  const forward = { earlier: false, later: true };
  assert.deepEqual(careerArrows(job, 0, 150, 14), forward);
  assert.deepEqual(careerArrows(job, 100, 200, 14), none);
  assert.deepEqual(careerArrows(job, 150, 250, 14), { earlier: true, later: false });
  assert.deepEqual(careerArrows({ ...job, ongoing: true }, 0, 200, 14), forward);
  assert.deepEqual(careerArrows(job, 0, 113, 14), none);
  assert.deepEqual(careerArrows(job, 0, 114, 14), forward);
  assert.deepEqual(careerArrows(job, 201, 301, 14), none);
  assert.deepEqual(careerArrows(job, 100.4, 199.6, 14), none);
});

test('career bars include the end month and bound ongoing periods to the chart', () => {
  const school = careerRange('2021-09', '2025-05');
  const stc = careerRange('2022-11', '2025-02');
  const ongoing = careerRange('2025-09', null);
  assert.ok(stc.start + stc.duration < school.start + school.duration);
  assert.equal(stc.duration, (28 / 84) * 100);
  assert.equal(ongoing.start + ongoing.duration, 100);
  assert.deepEqual(careerRange('2020-01', '2030-01'), { start: 0, duration: 100, clipped: true });
});

test('both languages use the same completed and ongoing career periods', () => {
  const periods = (lang: 'en' | 'cs') =>
    getExperience(lang).map(({ start, end }) => ({ start, end }));
  assert.deepEqual(periods('en'), periods('cs'));
  assert.deepEqual(periods('en')[1], { start: '2022-11', end: '2025-02' });
  assert.equal(periods('en')[3]?.end, null);
});

test('the five visible years clip earlier starts without changing the source dates', () => {
  const { recent, end } = careerWindow;
  assert.equal(recent, 2023);
  assert.equal(end - recent, 5);
  const rows = getExperience('en');
  const visible = rows.map((row) => careerRange(row.start, row.end, recent));
  assert.deepEqual(
    visible.filter((bar) => bar.clipped).map((bar) => bar.start),
    [0, 0],
  );
  assert.equal(visible[0]?.duration, (29 / 60) * 100);
  assert.equal(visible[5]?.start, (49 / 60) * 100);
  assert.equal(careerRange('2023-01', null, recent).clipped, false);
  assert.equal(careerRange('2021-09', '2025-05').clipped, false);
});

test('OKsystem ends where Seznam starts, with the rest of 2027 visible', () => {
  for (const lang of ['en', 'cs'] as const) {
    const rows = getExperience(lang);
    const ok = rows.find((row) => row.label.includes('OKsystem'));
    const seznam = rows.find((row) => row.label.includes('Seznam.cz'));
    assert.ok(ok && seznam);
    assert.equal(ok.end, '2027-01');
    assert.equal(seznam.start, '2027-02');
    assert.equal(seznam.logo, 'seznam');
    assert.equal(seznam.end, null);
    assert.equal(ok.when, lang === 'cs' ? 'červen 2025 – únor 2027' : 'Jun 2025 – Feb 2027');
    assert.equal(seznam.when, lang === 'cs' ? 'Od února 2027' : 'From Feb 2027');
    const previous = careerRange(ok.start, ok.end);
    const next = careerRange(seznam.start, seznam.end);
    assert.ok(Math.abs(previous.start + previous.duration - next.start) < 1e-10);
    assert.equal(next.start, (73 / 84) * 100);
    assert.equal(next.start + next.duration, 100);
  }
});
