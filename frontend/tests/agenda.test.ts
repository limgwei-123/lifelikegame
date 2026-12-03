import assert from 'node:assert/strict';
import { test } from 'node:test';
import { agendaGroups } from '../src/features/home/agenda.ts';
import type { Task, TaskInstance } from '../src/api/tasks.ts';

test('agenda groups unique pending active occurrences from the selected date, including later months', () => {
  const tasks = [{ id: 1, is_active: true }, { id: 2, is_active: false }] as Task[];
  const item = (id: number, date: string, change = {}) => ({ id, task_id: 1, date_instance: date, status: 'todo', deleted_at: null, ...change }) as TaskInstance;
  const later = item(5, '2027-01-02');
  const groups = agendaGroups([later, item(1, '2026-12-30'), item(2, '2026-12-29'), item(3, '2026-12-31', { status: 'done' }),
    item(4, '2026-12-31', { task_id: 2 }), later, item(6, '2026-12-31', { deleted_at: 'deleted' }), item(7, '2026-12-31', { task_id: 99 })], tasks, '2026-12-30');
  assert.deepEqual(groups.map(g => [g.date, g.items.map(i => i.id)]), [['2026-12-30', [1]], ['2027-01-02', [5]]]);
});
