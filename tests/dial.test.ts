import assert from "node:assert/strict";
import test from "node:test";

import { DIAL_BURST, dialHeat, needleAngle, overrunTime } from "../lib/ui/dial";

test("the needle reaches the end at the goal and then runs on round the dial", () => {
  assert.equal(needleAngle(0), 0);
  assert.equal(needleAngle(1), 180);
  assert.equal(needleAngle(2), 360);
  let last = -1;
  for (let share = 0; share < 40; share += 0.1) {
    const angle = needleAngle(share);
    assert.ok(angle > last && angle - last < 19, `jump at ${share}`);
    last = angle;
  }
  assert.ok(needleAngle(1e9) <= 360 * 12);
});

test("the dial overheats in steps and bursts from three goals on", () => {
  assert.deepEqual([0.99, 1, 1.5, 2, 3, 6, 12, 1e9].map(dialHeat), [0, 1, 2, 3, 4, 5, 6, 6]);
  assert.equal(dialHeat(3), DIAL_BURST);
  assert.equal(overrunTime(1), 0);
  assert.ok(overrunTime(1e9) <= 900);
});
