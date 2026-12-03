import type { Task, TaskInstance } from '../../api/tasks';

export function agendaGroups(rows: TaskInstance[], tasks: Task[], start: string) {
  const active = new Set(tasks.filter(t => t.is_active).map(t => t.id));
  const pending = [...new Map(rows.filter(i => !i.deleted_at && i.status === 'todo' && active.has(i.task_id)
    && i.date_instance >= start).map(i => [i.id, i])).values()]
    .sort((a, b) => a.date_instance.localeCompare(b.date_instance) || a.id - b.id);
  const groups: { date: string; items: TaskInstance[] }[] = [];
  for (const item of pending) {
    if (groups.at(-1)?.date !== item.date_instance) groups.push({ date: item.date_instance, items: [] });
    groups.at(-1)!.items.push(item);
  }
  return groups;
}
