import type { NutritionGoalMode, FitnessLog } from '../types/fitness';
import { getCalorieBalance, getDailyNutritionTotals, nutritionGoalModeLabels } from '../utils/health-metrics';

export default function NutritionSummaryCard({
  logs,
  date,
  todayDate,
  goalMode,
  dailyTarget,
  onOpenGoals,
}: {
  logs: FitnessLog[];
  date: string;
  todayDate: string;
  goalMode: NutritionGoalMode | null;
  dailyTarget: number | null;
  onOpenGoals: () => void;
}) {
  const nutrition = getDailyNutritionTotals(logs, date, todayDate);
  const balance = getCalorieBalance(nutrition.totals.calories, dailyTarget);
  const caloriesUnknown = nutrition.entries > 0 && nutrition.trackedEntries.calories === 0;
  const displayedCalories = caloriesUnknown ? '—' : Math.round(nutrition.totals.calories).toLocaleString();
  const macroSummary = ([
    ['Protein', 'protein'],
    ['Carbs', 'carbs'],
    ['Fat', 'fat'],
  ] as const)
    .filter(([, key]) => nutrition.trackedEntries[key] > 0)
    .map(([label, key]) => `${label} ${Math.round(nutrition.totals[key])} g`);

  return (
    <section className={`daily-nutrition-card panel calorie-status-${balance.status}`} aria-label="Daily nutrition progress">
      <div className="daily-nutrition-copy">
        <p className="eyebrow">DAILY NUTRITION</p>
        <h2>
          {displayedCalories}
          <span> kcal{dailyTarget !== null ? ` / ${dailyTarget.toLocaleString()} target` : ' logged'}</span>
        </h2>
        <p>
          {goalMode
            ? `Focus: ${nutritionGoalModeLabels[goalMode]}`
            : 'Choose a nutrition focus in Goals when you are ready.'}
        </p>
      </div>
      <div className="daily-nutrition-progress">
        {dailyTarget !== null && (
          <div
            className="calorie-progress-track"
            role="progressbar"
            aria-label="Daily calorie target progress"
            aria-valuemin={0}
            aria-valuemax={dailyTarget}
            aria-valuenow={Math.min(nutrition.totals.calories, dailyTarget)}
          >
            <span style={{ width: `${balance.progress}%` }} />
          </div>
        )}
        <p>{balance.message}</p>
        {nutrition.entries > nutrition.trackedEntries.calories && (
          <small>Some entries do not include calorie details.</small>
        )}
        {macroSummary.length > 0 && <small className="daily-macro-summary">{macroSummary.join(' · ')}</small>}
      </div>
      <button type="button" className="text-button" onClick={onOpenGoals}>Nutrition goals</button>
      <small className="nutrition-estimate-note">Nutrition values are estimates, not medical advice.</small>
    </section>
  );
}
