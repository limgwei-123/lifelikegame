import assert from 'node:assert/strict';
import { test } from 'node:test';
import { goalRows, goalCounts } from '../src/features/home/goals.ts';
import { cutoutRect, tooltipTop, tooltipSpace } from '../src/features/onboarding/geometry.ts';

test('goal filtering uses task ownership links and counts unique displayed occurrences only', () => {
  const tasks = [{ id: 1, goal_id: 7 }, { id: 2, goal_id: null }, { id: 3, goal_id: 9 }];
  const rows = [{ id: 10, task_id: 1, status: 'done' }, { id: 11, task_id: 1, status: 'todo' }, { id: 12, task_id: 2, status: 'done' }, { id: 13, task_id: 3, status: 'todo' }];
  assert.deepEqual(goalRows(rows, tasks, 7).map(x => x.id), [10, 11]);
  assert.deepEqual(goalCounts([...rows, rows[0]], tasks, 7), { done: 1, total: 2 });
  assert.equal(goalRows(rows, tasks, null).length, 4);
  assert.equal(goalCounts(rows, tasks, 99).total, 0);
});
test('spotlight clips offscreen targets and keeps tooltip inside a small viewport', () => {
  assert.deepEqual(cutoutRect({ x: 5, y: 110, width: 80, height: 40 }, { x: 10, y: 100, width: 320, height: 640 }), { x: 0, y: 4, width: 81, height: 52 });
  assert.equal(cutoutRect({ x: 0, y: 800, width: 80, height: 40 }, { x: 0, y: 0, width: 320, height: 640 }), null);
  const bottom = tooltipTop({ x: 0, y: 570, width: 80, height: 50 }, 640, 210);
  assert.ok(bottom >= 16 && bottom + 210 <= 624); assert.ok(bottom + 210 <= 558);
});
test('constrained tooltip uses only free space above or below its real target', () => {
  const hole = { x: 0, y: 160, width: 200, height: 80 };
  const available = tooltipSpace(hole, 400), top = tooltipTop(hole, 400, available);
  assert.equal(available, 132);
  assert.ok(top + available <= hole.y - 12 || top >= hole.y + hole.height + 12);
});
