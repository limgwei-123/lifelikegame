export function goalRows<T extends { task_id: number }>(rows: T[], tasks: { id: number; goal_id: number | null }[], goal: number | null): T[] {
  if (goal === null) return rows;
  const ids = new Set(tasks.filter(t => t.goal_id === goal).map(t => t.id));
  return rows.filter(row => ids.has(row.task_id));
}
export function goalCounts(rows: { id: number; task_id: number; status: string }[], tasks: { id: number; goal_id: number | null }[], goal: number) {
  const unique = [...new Map(goalRows(rows, tasks, goal).map(row => [row.id, row])).values()];
  return { done: unique.filter(row => row.status === 'done').length, total: unique.length };
}
