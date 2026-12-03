export interface GoalSelectProps {
  goals: { id: number; title: string }[];
  value: number | null;
  onChange: (id: number | null) => void;
  disabled?: boolean;
}
