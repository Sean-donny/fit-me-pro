import type { FitnessLog, NutritionMacros } from '../types/fitness';

export type NutritionMacroKey = keyof Required<NutritionMacros>;

export type DailyNutritionTotals = {
  totals: Required<NutritionMacros>;
  trackedEntries: Record<NutritionMacroKey, number>;
  entries: number;
};

const macroKeys: NutritionMacroKey[] = ['calories', 'protein', 'carbs', 'fat', 'fiber'];

export const nutritionGoalModeLabels = {
  cut: 'Cut · fat loss',
  maintain: 'Maintain',
  bulk: 'Bulk · muscle gain',
} as const;

export function getNutritionMacroValue(log: FitnessLog, key: NutritionMacroKey): number | undefined {
  if (log.kind !== 'Nutrition' || !log.nutrition) return undefined;
  const loggedValue = log.nutrition.macros?.[key];
  if (typeof loggedValue === 'number' && Number.isFinite(loggedValue) && loggedValue >= 0) {
    return loggedValue;
  }

  const ingredientValues = (log.nutrition.ingredients ?? [])
    .map((ingredient) => ingredient.macros?.[key])
    .filter((value): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0);
  return ingredientValues.length > 0
    ? ingredientValues.reduce((total, value) => total + value, 0)
    : undefined;
}

export function getDailyNutritionTotals(
  logs: FitnessLog[],
  date: string,
  todayDate: string,
): DailyNutritionTotals {
  const totals: Required<NutritionMacros> = {
    calories: 0,
    protein: 0,
    carbs: 0,
    fat: 0,
    fiber: 0,
  };
  const trackedEntries: Record<NutritionMacroKey, number> = {
    calories: 0,
    protein: 0,
    carbs: 0,
    fat: 0,
    fiber: 0,
  };
  const dayLogs = logs.filter(
    (log) => log.kind === 'Nutrition' && (log.date === date || (!log.date && date === todayDate)),
  );

  dayLogs.forEach((log) => {
    macroKeys.forEach((key) => {
      const value = getNutritionMacroValue(log, key);
      if (value === undefined) return;
      totals[key] += value;
      trackedEntries[key] += 1;
    });
  });

  return { totals, trackedEntries, entries: dayLogs.length };
}

export function getCalorieBalance(consumed: number, target: number | null) {
  if (target === null || !Number.isFinite(target) || target <= 0) {
    return { status: 'no-target' as const, progress: 0, message: 'Set a daily target to see your allowance.' };
  }
  const roundedConsumed = Math.max(0, Math.round(consumed));
  const roundedTarget = Math.round(target);
  if (roundedConsumed <= 0) {
    return {
      status: 'no-intake' as const,
      progress: 0,
      message: `${roundedTarget.toLocaleString()} kcal daily target`,
    };
  }
  if (roundedConsumed < roundedTarget) {
    return {
      status: 'under' as const,
      progress: Math.min(100, roundedConsumed / roundedTarget * 100),
      message: `${(roundedTarget - roundedConsumed).toLocaleString()} kcal remaining today`,
    };
  }
  if (roundedConsumed === roundedTarget) {
    return { status: 'met' as const, progress: 100, message: 'Daily target reached' };
  }
  return {
    status: 'over' as const,
    progress: Math.min(100, roundedConsumed / roundedTarget * 100),
    message: `${(roundedConsumed - roundedTarget).toLocaleString()} kcal over target`,
  };
}

export function getBmiAssessment(weightKg: number | null, heightCm: number | null) {
  if (
    weightKg === null
    || heightCm === null
    || !Number.isFinite(weightKg)
    || !Number.isFinite(heightCm)
    || weightKg <= 0
    || heightCm <= 0
  ) return null;
  const heightM = heightCm / 100;
  const bmi = weightKg / (heightM * heightM);
  let category: string;
  if (bmi < 18.5) category = 'Underweight';
  else if (bmi < 25) category = 'Healthy weight range';
  else if (bmi < 30) category = 'Overweight';
  else if (bmi < 35) category = 'Obesity class I';
  else if (bmi < 40) category = 'Obesity class II';
  else category = 'Obesity class III';
  return { value: Math.round(bmi * 10) / 10, category };
}
