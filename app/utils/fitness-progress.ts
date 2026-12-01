import type { FitnessGoal, GoalCheckIn, UserProfile } from '../types/fitness';

function localDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getGoalPeriodKey(date: string, cadence: FitnessGoal['cadence']) {
  if (cadence === 'month') return date.slice(0, 7);
  if (cadence === 'year') return date.slice(0, 4);
  const parsed = new Date(`${date}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return date;
  parsed.setDate(parsed.getDate() - ((parsed.getDay() + 6) % 7));
  return localDateKey(parsed);
}

export function getGoalProgress(goal: FitnessGoal, checkIns: GoalCheckIn[], date: string) {
  const periodKey = getGoalPeriodKey(date, goal.cadence);
  const matching = checkIns.filter(
    (item) => item.goalId === goal.id && getGoalPeriodKey(item.date, goal.cadence) === periodKey,
  );
  return {
    count: matching.length,
    checkedForDate: matching.some((item) => item.date === date),
  };
}

export function getWeightGoalProgress(profile: UserProfile) {
  if (profile.currentWeightKg === null || profile.goalWeightKg === null) return null;
  if (profile.currentWeightKg === profile.goalWeightKg) return 100;
  const start = profile.goalStartWeightKg ?? profile.currentWeightKg;
  if (start === profile.goalWeightKg) return 0;
  const progress = (profile.currentWeightKg - start) / (profile.goalWeightKg - start);
  return Math.max(0, Math.min(100, Math.round(progress * 100)));
}
