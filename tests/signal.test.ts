import assert from 'node:assert/strict';
import test from 'node:test';
import { traceSignal } from '../src/scripts/signal.ts';

test('the cached grid preserves mixed wave shapes and phase across resizes', () => {
  for (const cols of [285, 105, 285]) {
    const width = cols === 105 ? 375 : 1425;
    const rows = width < 600 ? 48 : 76;
    const edge = new Float32Array(cols + 1);
    const bends = new Float32Array(cols + 1);
    const start = 0.21,
      kick = 0.48,
      pressure = -0.75;
    const phase = 2.4 * start + kick * 0.28;
    const scale = 0.385 * (1 - start) * (1 - 0.18 * Math.abs(pressure) - 0.1 * kick);
    let row = -1;
    const pen = {
      globalAlpha: 1,
      lineWidth: 1,
      beginPath() {
        row++;
      },
      stroke() {},
      lineTo(x: number, y: number) {
        const col = Math.round((x / width) * cols);
        if (col % 13 !== 0) return;
        const u = col / cols,
          s = u * 2 * Math.PI,
          offset = (2 * row) / rows - 1;
        const strings =
          0.63 * Math.sin(s * 1.65 + offset * 1.12 - phase + 0.12) +
          0.26 * Math.sin(s * 3.1 - offset * 0.68 - phase + 0.45) +
          0.21 * offset;
        const pulse =
          Math.sin(s * 3.2 - offset * 0.88 + phase) * Math.exp(-((u - 0.49) ** 2) * 14) +
          0.16 * offset;
        const echo =
          0.73 * Math.sin(2 * s + phase + offset * 2.7) * Math.sin(s * 0.5) +
          0.28 * Math.cos(4 * s + offset + phase);
        const expected =
          225 * (0.5 + scale * (0.2 * strings + 0.3 * pulse + 0.5 * echo) + bends[col]!);
        assert.ok(Math.abs(y - expected) < 1e-9);
      },
    };
    traceSignal(pen, width, 225, edge, bends, {
      weights: [0.2, 0.3, 0.5],
      start,
      kick,
      pressure,
      pointer: 0.36,
    });
    assert.equal(row, rows);
  }
});

test('the drawn strands stay inside the canvas and determine the landing surface', () => {
  for (const [width, height] of [
    [375, 168],
    [1425, 240],
  ] as const) {
    const cols = Math.max(105, width / 5);
    const edge = new Float32Array(cols + 1);
    const bends = new Float32Array(cols + 1);
    const drawn = new Float32Array(cols + 1);
    const pen = {
      globalAlpha: 1,
      lineWidth: 1,
      beginPath() {},
      stroke() {},
      lineTo(x: number, y: number) {
        assert.ok(y > this.lineWidth / 2 && y < height - this.lineWidth / 2);
        const col = Math.round((x * cols) / width);
        drawn[col] = Math.min(drawn[col]!, y);
      },
    };
    // Pull at the crests and troughs, then switch modes during a ripple.
    for (const [strings, pulse, echo, pointer, pressure, kick] of [
      [1, 0, 0, 0.523, -1, 0],
      [1, 0, 0, 0.072, 1, 0],
      [0, 1, 0, 0.503, -1, 0],
      [0, 1, 0, 0.439, 1, 0],
      [0, 0, 1, 0.383, -1, 0.8],
      [0, 0.4, 0.6, 0.473, 1, 1],
    ] as const) {
      drawn.fill(height);
      traceSignal(pen, width, height, edge, bends, {
        weights: [strings, pulse, echo],
        start: 0,
        pointer,
        pressure,
        kick,
      });
      assert.ok(drawn.every((y) => y < height));
      assert.deepEqual(edge, drawn);
    }
  }
});
