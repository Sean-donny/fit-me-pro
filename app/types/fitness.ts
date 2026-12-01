export type Section = 'Home' | 'Diary' | 'Goals' | 'Archive';

export type LogKind = 'Strength' | 'Cardio' | 'Nutrition' | 'Recovery';

export type FitnessGoal = {
  id: string;
  label: string;
  detail: string;
  cadence: 'week' | 'month' | 'year';
  targetCount: number;
  complete?: boolean;
};

export type GoalCheckIn = {
  id: string;
  goalId: string;
  date: string;
  createdAt: string;
};

export const colorPaletteOptions = [
  { value: 'jade', label: 'Jade · green' },
  { value: 'blue', label: 'Ocean · blue' },
  { value: 'neon', label: 'Sport neon' },
  { value: 'rustic', label: 'Rustic · clay' },
  { value: 'matte', label: 'Matte · charcoal' },
  { value: 'pink', label: 'Pink' },
  { value: 'purple', label: 'Purple' },
  { value: 'red', label: 'Red' },
  { value: 'yellow', label: 'Yellow' },
  { value: 'cyan', label: 'Cyan' },
  { value: 'cobalt', label: 'Cobalt' },
] as const;

export type ColorPalette = (typeof colorPaletteOptions)[number]['value'];

export type NutritionItemType =
  | 'Meal'
  | 'Snack'
  | 'Drink'
  | 'Supplement'
  | 'Medication';

export type NutritionMacros = {
  calories?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  fiber?: number;
};

export type NutritionGoalMode = 'cut' | 'maintain' | 'bulk';

export type NutritionIngredientLog = {
  ingredientId?: string;
  name: string;
  variant?: string;
  amountGrams: number;
  macros?: NutritionMacros;
};

export type NutritionLogDetails = {
  itemType: NutritionItemType;
  mealTime?: string;
  weightGrams?: number;
  portionAmount?: number;
  portionUnit?: 'g' | 'ml';
  dose?: number;
  doseUnit?: string;
  macros?: NutritionMacros;
  ingredients?: NutritionIngredientLog[];
  detailsMode: 'ingredients' | 'manual' | 'name';
};

export type ActivityMetric = {
  label: string;
  value: number;
  unit: string;
};

export type ActivityLogDetails = {
  activityType: string;
  durationMinutes?: number;
  distance?: number;
  distanceUnit?: 'km' | 'mi';
  pace?: string;
  cadence?: number;
  elevation?: number;
  intensity?: string;
  customMetrics?: ActivityMetric[];
};

export type ExerciseSet = {
  id: string;
  setType: 'Warm-up' | 'Working' | 'Top';
  reps?: number;
  repRange?: string;
  weight?: number;
  weightUnit?: 'kg' | 'lb';
  justBar?: boolean;
  restSeconds?: number;
  toFailure?: boolean;
  feel?: string;
  rir?: number;
  spotter?: boolean;
};

export type ExerciseLogDetails = {
  exerciseType: 'Compound' | 'Isolation' | 'Bodyweight' | 'Stretch';
  muscleGroups: string[];
  equipment?: string;
  sets: ExerciseSet[];
  supersetWith?: string;
  notes?: string;
};

export type FitnessLogSnapshot = {
  id: string;
  name: string;
  kind: LogKind;
  detail: string;
  time: string;
  date?: string;
  createdAt?: string;
  nutrition?: NutritionLogDetails;
  activity?: ActivityLogDetails;
  exercise?: ExerciseLogDetails;
};

export type FitnessLogRevision = {
  editedAt: string;
  summary: string;
  snapshot: FitnessLogSnapshot;
};

export type FitnessLog = FitnessLogSnapshot & {
  history?: FitnessLogRevision[];
};

export type DiaryNote = {
  id: string;
  date: string;
  time: string;
  text: string;
  updatedAt: string;
};

export type UserIngredient = {
  id: string;
  name: string;
  variant?: string;
  defaultGrams: number;
  macrosPer100Grams: Required<NutritionMacros>;
  createdAt: string;
};

export type UserProfile = {
  displayName: string;
  photoURL: string;
  currentWeightKg: number | null;
  goalWeightKg: number | null;
  goalStartWeightKg: number | null;
  heightCm: number | null;
  nutritionGoalMode: NutritionGoalMode | null;
  dailyCalorieTarget: number | null;
  onboardingComplete: boolean;
  preferences: {
    theme: 'dark' | 'light';
    colorPalette: ColorPalette;
    unitSystem: 'metric' | 'imperial';
  };
  updatedAt?: string;
};

export type WeightMeasurement = {
  id: string;
  date: string;
  weightKg: number;
  createdAt: string;
};

export type BodyMeasurement = {
  id: string;
  date: string;
  waistCm?: number;
  hipCm?: number;
  chestCm?: number;
  neckCm?: number;
  upperArmCm?: number;
  thighCm?: number;
  bodyFatPercent?: number;
  leanMassKg?: number;
  createdAt: string;
};

export type FirestoreProfile = {
  currentWeightKg: number | null;
  createdAt?: string;
  updatedAt: string;
  preferences?: {
    theme?: 'dark' | 'light';
    colorPalette?: ColorPalette;
    unitSystem: 'metric' | 'imperial';
  };
};

export type FirestoreDayLog = {
  date: string;
  entries: FitnessLog[];
  notes?: DiaryNote[];
  updatedAt: string;
};
