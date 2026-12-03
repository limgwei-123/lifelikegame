export interface Activity {
  timezone: string; today: string; year: number; month: number; active_dates: string[];
  current_streak: number; longest_streak: number; current_streak_started_on: string | null;
}
