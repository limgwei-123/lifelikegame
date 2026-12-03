export function sortedScoringLevels(levels: Record<string, number> | null | undefined): [string, number][] {
  return Object.entries(levels ?? {}).sort((a, b) => a[1] - b[1]);
}
