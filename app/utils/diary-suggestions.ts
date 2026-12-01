import type {
  FitnessLog,
  NutritionItemType,
  NutritionMacros,
} from '../types/fitness';

export type IngredientDefinition = {
  id: string;
  name: string;
  variant?: string;
  defaultGrams: number;
  macrosPer100Grams: Required<NutritionMacros>;
};

export type RecipeIngredient = {
  ingredientId: string;
  amountGrams: number;
};

export type RecipeTemplate = {
  id: string;
  name: string;
  itemType: NutritionItemType;
  mealTime: string;
  description: string;
  ingredients: RecipeIngredient[];
  macros?: NutritionMacros;
  aliases: string[];
};

export type NutritionSuggestion =
  | {
      id: string;
      name: string;
      itemType: NutritionItemType;
      description: string;
      source: 'Your history';
      log: FitnessLog;
    }
  | {
      id: string;
      name: string;
      itemType: NutritionItemType;
      description: string;
      source: 'Recipe bank';
      template: RecipeTemplate;
    };

export const ingredientLibrary: IngredientDefinition[] = [
  { id: 'egg', name: 'Egg', defaultGrams: 50, macrosPer100Grams: { calories: 143, protein: 13, carbs: 0.7, fat: 9.5, fiber: 0 } },
  { id: 'wholegrain-bread', name: 'Whole-grain bread', defaultGrams: 35, macrosPer100Grams: { calories: 247, protein: 13, carbs: 41, fat: 4.2, fiber: 7 } },
  { id: 'butter', name: 'Butter', defaultGrams: 5, macrosPer100Grams: { calories: 717, protein: 0.9, carbs: 0.1, fat: 81, fiber: 0 } },
  { id: 'peanut-butter', name: 'Peanut butter', defaultGrams: 15, macrosPer100Grams: { calories: 588, protein: 25, carbs: 20, fat: 50, fiber: 6 },
  },
  { id: 'lettuce', name: 'Lettuce', defaultGrams: 15, macrosPer100Grams: { calories: 15, protein: 1.4, carbs: 2.9, fat: 0.2, fiber: 1.3 } },
  { id: 'jam', name: 'Jam', defaultGrams: 15, macrosPer100Grams: { calories: 250, protein: 0.3, carbs: 65, fat: 0.1, fiber: 1 } },
  { id: 'banana', name: 'Banana', defaultGrams: 90, macrosPer100Grams: { calories: 89, protein: 1.1, carbs: 22.8, fat: 0.3, fiber: 2.6 } },
  { id: 'greek-yogurt', name: 'Greek yogurt', defaultGrams: 150, macrosPer100Grams: { calories: 73, protein: 10, carbs: 3.9, fat: 2, fiber: 0 } },
  { id: 'blueberries', name: 'Blueberries', defaultGrams: 60, macrosPer100Grams: { calories: 57, protein: 0.7, carbs: 14.5, fat: 0.3, fiber: 2.4 } },
  { id: 'oats', name: 'Rolled oats', defaultGrams: 45, macrosPer100Grams: { calories: 389, protein: 16.9, carbs: 66.3, fat: 6.9, fiber: 10.6 } },
  { id: 'milk', name: 'Milk', defaultGrams: 150, macrosPer100Grams: { calories: 61, protein: 3.2, carbs: 4.8, fat: 3.3, fiber: 0 } },
  { id: 'whey-protein', name: 'Whey protein', defaultGrams: 20, macrosPer100Grams: { calories: 400, protein: 80, carbs: 8, fat: 6, fiber: 0 } },
  { id: 'chicken-breast', name: 'Chicken breast', defaultGrams: 120, macrosPer100Grams: { calories: 165, protein: 31, carbs: 0, fat: 3.6, fiber: 0 } },
  { id: 'cooked-rice', name: 'Cooked rice', defaultGrams: 150, macrosPer100Grams: { calories: 130, protein: 2.7, carbs: 28, fat: 0.3, fiber: 0.4 } },
  { id: 'spinach', name: 'Spinach', defaultGrams: 40, macrosPer100Grams: { calories: 23, protein: 2.9, carbs: 3.6, fat: 0.4, fiber: 2.2 } },
  { id: 'olive-oil', name: 'Olive oil', defaultGrams: 5, macrosPer100Grams: { calories: 884, protein: 0, carbs: 0, fat: 100, fiber: 0 } },
  { id: 'honey', name: 'Honey', defaultGrams: 7, macrosPer100Grams: { calories: 304, protein: 0.3, carbs: 82, fat: 0, fiber: 0 } },
];

export const recipeTemplates: RecipeTemplate[] = [
  {
    id: 'egg-toast',
    name: 'Eggs & toast',
    itemType: 'Meal',
    mealTime: '08:00',
    description: 'A quick, classic breakfast',
    ingredients: [
      { ingredientId: 'egg', amountGrams: 100 },
      { ingredientId: 'wholegrain-bread', amountGrams: 70 },
      { ingredientId: 'butter', amountGrams: 5 },
    ],
    aliases: ['eggs toast breakfast'],
  },
  {
    id: 'bread-egg-sandwich',
    name: 'Bread & eggs sandwich',
    itemType: 'Meal',
    mealTime: '08:00',
    description: 'Egg, lettuce & butter on whole-grain bread',
    ingredients: [
      { ingredientId: 'egg', amountGrams: 100 },
      { ingredientId: 'wholegrain-bread', amountGrams: 70 },
      { ingredientId: 'butter', amountGrams: 5 },
      { ingredientId: 'lettuce', amountGrams: 15 },
    ],
    aliases: ['egg sandwich bread breakfast'],
  },
  {
    id: 'toast-jam',
    name: 'Toast & jam',
    itemType: 'Meal',
    mealTime: '08:00',
    description: 'Toast with a little butter and jam',
    ingredients: [
      { ingredientId: 'wholegrain-bread', amountGrams: 70 },
      { ingredientId: 'butter', amountGrams: 4 },
      { ingredientId: 'jam', amountGrams: 20 },
    ],
    aliases: ['bread jam toast'],
  },
  {
    id: 'yogurt-berries',
    name: 'Greek yogurt & berries',
    itemType: 'Meal',
    mealTime: '08:30',
    description: 'Yogurt, blueberries & honey',
    ingredients: [
      { ingredientId: 'greek-yogurt', amountGrams: 170 },
      { ingredientId: 'blueberries', amountGrams: 60 },
      { ingredientId: 'honey', amountGrams: 7 },
    ],
    aliases: ['yogurt yoghurt blueberry fruit breakfast'],
  },
  {
    id: 'overnight-oats',
    name: 'Overnight oats',
    itemType: 'Meal',
    mealTime: '08:00',
    description: 'Oats, milk, yogurt & berries',
    ingredients: [
      { ingredientId: 'oats', amountGrams: 45 },
      { ingredientId: 'milk', amountGrams: 150 },
      { ingredientId: 'greek-yogurt', amountGrams: 80 },
      { ingredientId: 'blueberries', amountGrams: 40 },
    ],
    aliases: ['oatmeal oats porridge breakfast'],
  },
  {
    id: 'protein-pudding-banana',
    name: 'Protein pudding & banana',
    itemType: 'Snack',
    mealTime: '15:00',
    description: 'Greek yogurt, whey & banana',
    ingredients: [
      { ingredientId: 'greek-yogurt', amountGrams: 150 },
      { ingredientId: 'whey-protein', amountGrams: 20 },
      { ingredientId: 'banana', amountGrams: 90 },
    ],
    aliases: ['protein snack pudding fruit'],
  },
  {
    id: 'chicken-rice-bowl',
    name: 'Chicken & rice bowl',
    itemType: 'Meal',
    mealTime: '12:30',
    description: 'Chicken, rice, spinach & olive oil',
    ingredients: [
      { ingredientId: 'chicken-breast', amountGrams: 120 },
      { ingredientId: 'cooked-rice', amountGrams: 150 },
      { ingredientId: 'spinach', amountGrams: 40 },
      { ingredientId: 'olive-oil', amountGrams: 5 },
    ],
    aliases: ['chicken rice lunch dinner bowl'],
  },
  {
    id: 'peanut-banana-toast',
    name: 'Peanut butter & banana toast',
    itemType: 'Snack',
    mealTime: '15:00',
    description: 'Whole-grain toast, peanut butter & banana',
    ingredients: [
      { ingredientId: 'wholegrain-bread', amountGrams: 35 },
      { ingredientId: 'peanut-butter', amountGrams: 15 },
      { ingredientId: 'banana', amountGrams: 45 },
    ],
    aliases: ['pb banana toast snack'],
  },
  {
    id: 'chocolate-bar',
    name: 'Chocolate caramel bar',
    itemType: 'Snack',
    mealTime: '15:00',
    description: 'Packaged snack · editable estimate',
    ingredients: [],
    macros: { calories: 250, protein: 3, carbs: 34, fat: 12, fiber: 1 },
    aliases: ['chocolate candy bar sweet'],
  },
];

export const activityTemplates = [
  { name: 'Walk', kind: 'Cardio' as const, fields: ['distance', 'elevation'], typicalDuration: 30 },
  { name: 'Run', kind: 'Cardio' as const, fields: ['distance', 'pace', 'cadence', 'elevation'], typicalDuration: 30 },
  { name: 'Trail run', kind: 'Cardio' as const, fields: ['distance', 'pace', 'elevation'], typicalDuration: 45 },
  { name: 'Cycling', kind: 'Cardio' as const, fields: ['distance', 'elevation'], typicalDuration: 45 },
  { name: 'Swimming', kind: 'Cardio' as const, fields: ['distance', 'pace'], typicalDuration: 30 },
  { name: 'Basketball', kind: 'Cardio' as const, fields: [], typicalDuration: 60 },
  { name: 'Tennis', kind: 'Cardio' as const, fields: [], typicalDuration: 60 },
  { name: 'Yoga', kind: 'Recovery' as const, fields: [], typicalDuration: 30 },
  { name: 'Custom activity', kind: 'Cardio' as const, fields: [], typicalDuration: 30 },
];

export const exerciseTemplates = [
  { name: 'Barbell squat', exerciseType: 'Compound' as const, muscleGroups: ['Quads', 'Glutes'], equipment: 'Barbell' },
  { name: 'Bench press', exerciseType: 'Compound' as const, muscleGroups: ['Chest', 'Triceps'], equipment: 'Barbell' },
  { name: 'Deadlift', exerciseType: 'Compound' as const, muscleGroups: ['Hamstrings', 'Back', 'Glutes'], equipment: 'Barbell' },
  { name: 'Lat pulldown', exerciseType: 'Compound' as const, muscleGroups: ['Back', 'Biceps'], equipment: 'Cable machine' },
  { name: 'Dumbbell row', exerciseType: 'Compound' as const, muscleGroups: ['Back', 'Biceps'], equipment: 'Dumbbell' },
  { name: 'Bicep curl', exerciseType: 'Isolation' as const, muscleGroups: ['Biceps'], equipment: 'Dumbbell' },
  { name: 'Push-up', exerciseType: 'Bodyweight' as const, muscleGroups: ['Chest', 'Triceps'], equipment: 'Bodyweight' },
  { name: 'Hamstring stretch', exerciseType: 'Stretch' as const, muscleGroups: ['Hamstrings'], equipment: 'Bodyweight' },
];

const ignoredSearchWords = new Set(['a', 'an', 'and', 'for', 'in', 'of', 'or', 'the', 'to', 'with']);

export function searchTokens(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 0 && !ignoredSearchWords.has(token));
}

function tokenMatchScore(query: string, candidate: string) {
  const queryTokens = searchTokens(query);
  if (queryTokens.length === 0) return 0;
  const candidateTokens = searchTokens(candidate);
  return queryTokens.reduce((score, token) => {
    const match = candidateTokens.find((word) => word === token);
    if (match) return score + 3;
    return candidateTokens.some((word) => word.startsWith(token) || token.startsWith(word))
      ? score + 1
      : score;
  }, 0);
}

function weekdayFromDate(date: string) {
  const [year, month, day] = date.split('-').map(Number);
  if (!year || !month || !day) return -1;
  const parsed = new Date(0);
  parsed.setUTCHours(12, 0, 0, 0);
  parsed.setUTCFullYear(year, month - 1, day);
  return parsed.getUTCDay();
}

export function calculateRecipeMacros(ingredients: RecipeIngredient[]): Required<NutritionMacros> {
  return ingredients.reduce<Required<NutritionMacros>>((totals, item) => {
    const definition = ingredientLibrary.find((ingredient) => ingredient.id === item.ingredientId);
    if (!definition) return totals;
    const factor = item.amountGrams / 100;
    return {
      calories: totals.calories + definition.macrosPer100Grams.calories * factor,
      protein: totals.protein + definition.macrosPer100Grams.protein * factor,
      carbs: totals.carbs + definition.macrosPer100Grams.carbs * factor,
      fat: totals.fat + definition.macrosPer100Grams.fat * factor,
      fiber: totals.fiber + definition.macrosPer100Grams.fiber * factor,
    };
  }, { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 });
}

export function rankNutritionSuggestions(
  query: string,
  history: FitnessLog[],
  itemType: NutritionItemType,
  date: string,
  mealTime: string,
): NutritionSuggestion[] {
  const targetDay = weekdayFromDate(date);
  const historySuggestions = history
    .filter((entry) => entry.kind === 'Nutrition')
    .map((entry) => {
      const score = tokenMatchScore(
        query,
        `${entry.name} ${entry.nutrition?.ingredients?.map((ingredient) => ingredient.name).join(' ') ?? ''}`,
      );
      if (query.trim() && score === 0) return null;

      const frequency = history.filter((candidate) =>
        candidate.kind === 'Nutrition'
        && candidate.name.toLowerCase() === entry.name.toLowerCase(),
      ).length;
      const sameDay = entry.date && targetDay >= 0 && weekdayFromDate(entry.date) === targetDay;
      const sameType = entry.nutrition?.itemType === itemType;
      const timeDifference = entry.nutrition?.mealTime && mealTime
        ? Math.abs(Number(entry.nutrition.mealTime.slice(0, 2)) - Number(mealTime.slice(0, 2)))
        : 24;
      const contextBoost = (sameDay ? 2 : 0) + (sameType ? 2 : 0) + (timeDifference <= 2 ? 2 : 0);

      return {
        score: score + Math.min(frequency, 4) + contextBoost,
        suggestion: {
          id: `history-${entry.id}`,
          name: entry.name,
          itemType: entry.nutrition?.itemType ?? 'Meal',
          description: entry.detail || 'From your diary history',
          source: 'Your history' as const,
          log: entry,
        },
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((left, right) => right.score - left.score)
    .slice(0, 4)
    .map((item) => item.suggestion);

  const recipeSuggestions = recipeTemplates
    .filter((template) => template.itemType === itemType || itemType === 'Meal' || itemType === 'Snack')
    .map((template) => ({
      score: tokenMatchScore(
        query,
        `${template.name} ${template.aliases.join(' ')} ${template.ingredients
          .map(({ ingredientId }) => ingredientLibrary.find((ingredient) => ingredient.id === ingredientId)?.name ?? '')
          .join(' ')}`,
      ),
      template,
    }))
    .filter((item) => !query.trim() || item.score > 0)
    .sort((left, right) => right.score - left.score)
    .slice(0, query.trim() ? 4 : 3)
    .map(({ template }) => {
      const macros = template.macros ?? calculateRecipeMacros(template.ingredients);
      return {
        id: `recipe-${template.id}`,
        name: template.name,
        itemType: template.itemType,
        description: `${template.description} · about ${Math.round(macros.calories ?? 0)} kcal`,
        source: 'Recipe bank' as const,
        template,
      };
    });

  return [...historySuggestions, ...recipeSuggestions];
}
