import assert from 'node:assert/strict';
import test from 'node:test';
import { traceSignal } from '../src/scripts/signal.ts';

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
