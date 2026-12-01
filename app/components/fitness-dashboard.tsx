'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react';
import Image from 'next/image';
import { FirebaseError } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  linkWithCredential,
  onAuthStateChanged,
  signInAnonymously,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
  updateProfile,
  verifyBeforeUpdateEmail,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  setDoc,
  writeBatch,
  type Firestore,
  type DocumentData,
} from 'firebase/firestore';
import { getDownloadURL, ref as storageRef, uploadBytes } from 'firebase/storage';
import { handleDialogKeyDown, useDialogFocus } from '../hooks/use-dialog-focus';
import {
  colorPaletteOptions,
  type BodyMeasurement,
  type DiaryNote,
  type ColorPalette,
  type FitnessGoal,
  type FitnessLog,
  type FitnessLogSnapshot,
  type GoalCheckIn,
  type LogKind,
  type NutritionGoalMode,
  type Section,
  type UserIngredient,
  type UserProfile,
  type WeightMeasurement,
} from '../types/fitness';
import { initialGoals } from '../utils/demo-data';
import { getGoalPeriodKey, getGoalProgress, getWeightGoalProgress } from '../utils/fitness-progress';
import {
  getBmiAssessment,
  getNutritionMacroValue,
  nutritionGoalModeLabels,
  type NutritionMacroKey,
} from '../utils/health-metrics';
import {
  getFirebaseServices,
  isFirebaseConfigured,
  missingFirebaseConfig,
  prepareFirebaseAuth,
} from '../lib/firebase';
import { ingredientLibrary } from '../utils/diary-suggestions';
import { AccountAccessView, ProfileDialog } from './account-views';
import DiaryView from './diary-view';
import NutritionSummaryCard from './nutrition-summary';
import { Icon, type IconName } from './app-icon';
import DeleteEntryControl from './delete-entry-control';

const sections: { name: Section; icon: IconName; label: string }[] = [
  { name: 'Home', icon: 'home', label: 'Overview' },
  { name: 'Diary', icon: 'diary', label: 'Diary' },
  { name: 'Goals', icon: 'goals', label: 'Goals' },
  { name: 'Archive', icon: 'archive', label: 'Archive' },
];

type ActivityPeriod = 'week' | 'month' | 'year';
type WeightUnit = 'kg' | 'lb';
type WeightDraftField = 'current' | 'goal';
type BodyMeasurementKey = 'waistCm' | 'hipCm' | 'chestCm' | 'neckCm' | 'upperArmCm' | 'thighCm' | 'bodyFatPercent' | 'leanMassKg';

const bodyMeasurementMetrics: { key: BodyMeasurementKey; label: string; unit: 'length' | 'weight' | 'percent' }[] = [
  { key: 'waistCm', label: 'Waist', unit: 'length' },
  { key: 'hipCm', label: 'Hip', unit: 'length' },
  { key: 'chestCm', label: 'Chest', unit: 'length' },
  { key: 'neckCm', label: 'Neck', unit: 'length' },
  { key: 'upperArmCm', label: 'Upper arm', unit: 'length' },
  { key: 'thighCm', label: 'Thigh', unit: 'length' },
  { key: 'bodyFatPercent', label: 'Body fat', unit: 'percent' },
  { key: 'leanMassKg', label: 'Lean mass', unit: 'weight' },
];

const activityPeriods: Record<
  ActivityPeriod,
  {
    label: string;
    title: string;
    summary: string;
    change: string;
    goal: string;
    group: string;
    buckets: { label: string; minutes: number }[];
  }
> = {
  week: {
    label: 'This week',
    title: "This week's activity",
    summary: '3h 48m',
    change: '+18%',
    goal: '5 hrs',
    group: 'day',
    buckets: [
      { label: 'M', minutes: 42 },
      { label: 'T', minutes: 18 },
      { label: 'W', minutes: 55 },
      { label: 'T', minutes: 26 },
      { label: 'F', minutes: 48 },
      { label: 'S', minutes: 25 },
      { label: 'S', minutes: 14 },
    ],
  },
  month: {
    label: 'This month',
    title: "This month's activity",
    summary: '16h 22m',
    change: '+12%',
    goal: '20 hrs',
    group: 'week',
    buckets: [
      { label: 'W1', minutes: 160 },
      { label: 'W2', minutes: 210 },
      { label: 'W3', minutes: 174 },
      { label: 'W4', minutes: 280 },
      { label: 'W5', minutes: 158 },
    ],
  },
  year: {
    label: 'This year',
    title: "This year's activity",
    summary: '168 hrs',
    change: '+14%',
    goal: '220 hrs',
    group: 'month',
    buckets: [
      { label: 'Jan', minutes: 740 },
      { label: 'Feb', minutes: 780 },
      { label: 'Mar', minutes: 830 },
      { label: 'Apr', minutes: 860 },
      { label: 'May', minutes: 900 },
      { label: 'Jun', minutes: 920 },
      { label: 'Jul', minutes: 950 },
      { label: 'Aug', minutes: 980 },
      { label: 'Sep', minutes: 1010 },
      { label: 'Oct', minutes: 1040 },
      { label: 'Nov', minutes: 1080 },
    ],
  },
};

const monthLabels = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function localDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatActivityMinutes(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return hours > 0 ? `${hours}h ${remainder}m` : `${remainder} min`;
}

function getActivityPeriodData(period: ActivityPeriod, logs: FitnessLog[], todayDate: string) {
  const template = activityPeriods[period];
  if (!todayDate) {
    return {
      ...template,
      summary: '0 min',
      change: '0 active days',
      buckets: template.buckets.map((bucket) => ({ ...bucket, minutes: 0 })),
    };
  }

  const today = new Date(`${todayDate}T12:00:00`);
  if (Number.isNaN(today.getTime())) {
    return {
      ...template,
      summary: '0 min',
      change: '0 active days',
      buckets: template.buckets.map((bucket) => ({ ...bucket, minutes: 0 })),
    };
  }

  let buckets: { label: string; key: string; minutes: number }[];
  if (period === 'week') {
    const firstDay = new Date(today);
    firstDay.setDate(today.getDate() - ((today.getDay() + 6) % 7));
    buckets = Array.from({ length: 7 }, (_, index) => {
      const date = new Date(firstDay);
      date.setDate(firstDay.getDate() + index);
      return {
        label: new Intl.DateTimeFormat('en', { weekday: 'short' }).format(date),
        key: localDateKey(date),
        minutes: 0,
      };
    });
  } else if (period === 'month') {
    const numberOfWeeks = Math.ceil(new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate() / 7);
    buckets = Array.from({ length: numberOfWeeks }, (_, index) => ({
      label: `W${index + 1}`,
      key: String(index + 1),
      minutes: 0,
    }));
  } else {
    buckets = monthLabels.slice(0, today.getMonth() + 1).map((label, index) => ({
      label,
      key: String(index),
      minutes: 0,
    }));
  }

  logs.forEach((log) => {
    if (!log.date || typeof log.activity?.durationMinutes !== 'number') return;
    const loggedDate = new Date(`${log.date}T12:00:00`);
    if (Number.isNaN(loggedDate.getTime())) return;

    let key: string;
    if (period === 'week') {
      key = log.date;
    } else if (period === 'month') {
      if (loggedDate.getFullYear() !== today.getFullYear() || loggedDate.getMonth() !== today.getMonth()) return;
      key = String(Math.floor((loggedDate.getDate() - 1) / 7) + 1);
    } else {
      if (loggedDate.getFullYear() !== today.getFullYear()) return;
      key = String(loggedDate.getMonth());
    }

    const bucket = buckets.find((item) => item.key === key);
    if (bucket) bucket.minutes += log.activity.durationMinutes;
  });

  const totalMinutes = buckets.reduce((total, bucket) => total + bucket.minutes, 0);
  const activeDays = new Set(
    logs
      .filter(hasLogDate)
      .filter((log) => (log.activity?.durationMinutes ?? 0) > 0)
      .filter((log) => period === 'week'
        ? buckets.some((bucket) => bucket.key === log.date)
        : period === 'month'
          ? log.date.slice(0, 7) === todayDate.slice(0, 7)
          : log.date.slice(0, 4) === todayDate.slice(0, 4))
      .map((log) => log.date),
  ).size;

  return {
    ...template,
    summary: formatActivityMinutes(totalMinutes),
    change: `${activeDays} active ${activeDays === 1 ? 'day' : 'days'}`,
    buckets: buckets.map(({ label, minutes }) => ({ label, minutes })),
  };
}

function getCurrentActivityStreak(logs: FitnessLog[], todayDate: string) {
  if (!todayDate) return 0;
  const activeDates = new Set(
    logs
      .filter(hasLogDate)
      .filter((log) => log.kind === 'Strength' || log.kind === 'Cardio')
      .map((log) => log.date),
  );
  const cursor = new Date(`${todayDate}T12:00:00`);
  if (Number.isNaN(cursor.getTime())) return 0;
  if (!activeDates.has(todayDate)) cursor.setDate(cursor.getDate() - 1);

  let streak = 0;
  while (activeDates.has(localDateKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

function getActivityDaysThisWeek(logs: FitnessLog[], todayDate: string) {
  if (!todayDate) return 0;
  const today = new Date(`${todayDate}T12:00:00`);
  if (Number.isNaN(today.getTime())) return 0;
  const firstDay = new Date(today);
  firstDay.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  const firstKey = localDateKey(firstDay);
  const lastDay = new Date(firstDay);
  lastDay.setDate(firstDay.getDate() + 6);
  const lastKey = localDateKey(lastDay);
  return new Set(
    logs
      .filter(hasLogDate)
      .filter((log) => log.kind === 'Strength' || log.kind === 'Cardio')
      .map((log) => log.date)
      .filter((date) => date >= firstKey && date <= lastKey),
  ).size;
}

function getLongestActivityStreak(logs: FitnessLog[]) {
  const activeDates = [...new Set(
    logs
      .filter(hasLogDate)
      .filter((log) => log.kind === 'Strength' || log.kind === 'Cardio')
      .map((log) => log.date),
  )].sort();
  let longest = 0;
  let current = 0;
  let previousDate: Date | null = null;

  activeDates.forEach((dateKey) => {
    const date = new Date(`${dateKey}T12:00:00`);
    if (Number.isNaN(date.getTime())) return;
    if (previousDate) {
      const nextDate = new Date(previousDate);
      nextDate.setDate(previousDate.getDate() + 1);
      current = localDateKey(nextDate) === dateKey ? current + 1 : 1;
    } else {
      current = 1;
    }
    longest = Math.max(longest, current);
    previousDate = date;
  });
  return longest;
}

const poundsPerKilogram = 2.2046226218;

function convertWeight(value: number, from: WeightUnit, to: WeightUnit) {
  if (from === to) return value;
  return from === 'kg' ? value * poundsPerKilogram : value / poundsPerKilogram;
}

function formatWeight(kilograms: number, unit: WeightUnit) {
  const value = unit === 'kg' ? kilograms : kilograms * poundsPerKilogram;
  return value.toFixed(1);
}

function writeWeightMeasurement(db: Firestore, userId: string, weightKg: number) {
  const now = new Date();
  const id = `weight-${now.getTime()}-${Math.random().toString(36).slice(2, 6)}`;
  return setDoc(doc(db, 'users', userId, 'weights', id), {
    date: localDateKey(now),
    weightKg,
    createdAt: now.toISOString(),
  });
}

const kindIcons: Record<LogKind, IconName> = {
  Strength: 'dumbbell',
  Cardio: 'run',
  Nutrition: 'apple',
  Recovery: 'heart',
};

function getCloudErrorMessage(error: unknown) {
  const code = error instanceof FirebaseError ? error.code : '';
  if (code === 'auth/operation-not-allowed' || code === 'auth/admin-restricted-operation') {
    return 'This sign-in option is unavailable. Check the account setup and try again.';
  }
  if (code === 'auth/configuration-not-found') {
    return 'Sign-in is not ready yet. Please try again later.';
  }
  if (code === 'permission-denied') {
    return 'Your saved data could not be accessed. Check your connection or contact support.';
  }
  if (code === 'auth/invalid-api-key' || code === 'auth/invalid-oauth-client-id') {
    return 'This app is not configured correctly yet. Please try again later.';
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'Email or password is not correct.';
  }
  if (code === 'auth/email-already-in-use') return 'An account already uses this email. Try signing in instead.';
  if (code === 'auth/weak-password') return 'Use a password with at least 6 characters.';
  if (code === 'auth/requires-recent-login') return 'For your security, sign in again before changing these details.';
  if (code === 'storage/unauthorized') return 'Your profile photo could not be saved. Check your account permissions.';
  return 'Your change could not be saved. Check your connection and try again.';
}

function isLogKind(value: unknown): value is LogKind {
  return value === 'Strength' || value === 'Cardio' || value === 'Nutrition' || value === 'Recovery';
}

function readFitnessLog(id: string, data: DocumentData): FitnessLog | null {
  if (
    typeof data.name !== 'string'
    || !isLogKind(data.kind)
    || typeof data.detail !== 'string'
    || typeof data.time !== 'string'
  ) {
    return null;
  }
  return { ...data, id } as FitnessLog;
}

function readFitnessGoal(id: string, data: DocumentData): FitnessGoal | null {
  if (typeof data.label !== 'string' || typeof data.detail !== 'string') return null;
  const parsedTarget = Number(data.targetCount ?? data.detail.match(/\d+/)?.[0] ?? 1);
  return {
    id,
    label: data.label,
    detail: data.detail,
    cadence: data.cadence === 'month' || data.cadence === 'year' ? data.cadence : 'week',
    targetCount: Number.isFinite(parsedTarget) && parsedTarget > 0 ? Math.floor(parsedTarget) : 1,
    ...(typeof data.complete === 'boolean' ? { complete: data.complete } : {}),
  };
}

function readDiaryNote(id: string, data: DocumentData): DiaryNote | null {
  const date = typeof data.date === 'string' ? data.date : id;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || typeof data.text !== 'string' || !data.text.trim()) return null;
  return {
    id,
    date,
    time: typeof data.time === 'string' && /^\d{2}:\d{2}$/.test(data.time) ? data.time : '12:00',
    text: data.text,
    updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : '',
  };
}

function readGoalCheckIn(id: string, data: DocumentData): GoalCheckIn | null {
  if (typeof data.goalId !== 'string' || typeof data.date !== 'string') return null;
  return {
    id,
    goalId: data.goalId,
    date: data.date,
    createdAt: typeof data.createdAt === 'string' ? data.createdAt : '',
  };
}

function readWeightMeasurement(id: string, data: DocumentData): WeightMeasurement | null {
  if (typeof data.date !== 'string' || typeof data.weightKg !== 'number' || data.weightKg <= 0) return null;
  return {
    id,
    date: data.date,
    weightKg: data.weightKg,
    createdAt: typeof data.createdAt === 'string' ? data.createdAt : '',
  };
}

function readBodyMeasurement(id: string, data: DocumentData): BodyMeasurement | null {
  if (typeof data.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(data.date)) return null;
  const measurementKeys = ['waistCm', 'hipCm', 'chestCm', 'neckCm', 'upperArmCm', 'thighCm', 'leanMassKg'] as const;
  const measurements: Partial<Pick<BodyMeasurement, (typeof measurementKeys)[number] | 'bodyFatPercent'>> = {};
  for (const key of measurementKeys) {
    const value = data[key];
    if (value === undefined || value === null) continue;
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null;
    measurements[key] = value;
  }
  if (data.bodyFatPercent !== undefined && data.bodyFatPercent !== null) {
    if (
      typeof data.bodyFatPercent !== 'number'
      || !Number.isFinite(data.bodyFatPercent)
      || data.bodyFatPercent < 0
      || data.bodyFatPercent > 100
    ) return null;
    measurements.bodyFatPercent = data.bodyFatPercent;
  }
  if (Object.keys(measurements).length === 0) return null;
  return {
    id,
    date: data.date,
    ...measurements,
    createdAt: typeof data.createdAt === 'string' ? data.createdAt : '',
  };
}

function readUserIngredient(id: string, data: DocumentData): UserIngredient | null {
  const macros = data.macrosPer100Grams;
  if (
    typeof data.name !== 'string'
    || !macros
    || !['calories', 'protein', 'carbs', 'fat', 'fiber'].every(
      (key) => typeof macros[key] === 'number' && Number.isFinite(macros[key]) && macros[key] >= 0,
    )
  ) return null;
  return {
    id,
    name: data.name,
    ...(typeof data.variant === 'string' && data.variant ? { variant: data.variant } : {}),
    defaultGrams: typeof data.defaultGrams === 'number' && data.defaultGrams > 0 ? data.defaultGrams : 100,
    macrosPer100Grams: macros,
    createdAt: typeof data.createdAt === 'string' ? data.createdAt : '',
  };
}

function hasLogDate(log: FitnessLog): log is FitnessLog & { date: string } {
  return typeof log.date === 'string' && log.date.length > 0;
}

function formatToday() {
  return new Intl.DateTimeFormat('en', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  }).format(new Date());
}

function formatTodayDate() {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function snapshotLog(log: FitnessLog): FitnessLogSnapshot {
  return {
    id: log.id,
    name: log.name,
    kind: log.kind,
    detail: log.detail,
    time: log.time,
    ...(log.date ? { date: log.date } : {}),
    ...(log.createdAt ? { createdAt: log.createdAt } : {}),
    ...(log.nutrition ? { nutrition: log.nutrition } : {}),
    ...(log.activity ? { activity: log.activity } : {}),
    ...(log.exercise ? { exercise: log.exercise } : {}),
  };
}

function subscribeToTheme(onChange: () => void) {
  window.addEventListener('storage', onChange);
  window.addEventListener('maintaining-me-theme-change', onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener('maintaining-me-theme-change', onChange);
  };
}

function subscribeToColorPalette(onChange: () => void) {
  window.addEventListener('storage', onChange);
  window.addEventListener('maintaining-me-palette-change', onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener('maintaining-me-palette-change', onChange);
  };
}

function isColorPalette(value: unknown): value is ColorPalette {
  return colorPaletteOptions.some((option) => option.value === value);
}

function getThemeSnapshot(): 'dark' | 'light' {
  return window.localStorage.getItem('maintaining-me-theme') === 'light' ? 'light' : 'dark';
}

function getServerThemeSnapshot(): 'dark' {
  return 'dark';
}

function getColorPaletteSnapshot(): ColorPalette {
  const savedPalette = window.localStorage.getItem('maintaining-me-palette');
  return isColorPalette(savedPalette) ? savedPalette : 'neon';
}

function getServerColorPaletteSnapshot(): ColorPalette {
  return 'neon';
}

function createDefaultProfile(user: User | null): UserProfile {
  return {
    displayName: user?.displayName ?? '',
    photoURL: user?.photoURL ?? '',
    currentWeightKg: null,
    goalWeightKg: null,
    goalStartWeightKg: null,
    heightCm: null,
    nutritionGoalMode: null,
    dailyCalorieTarget: null,
    onboardingComplete: false,
    preferences: { theme: 'dark', colorPalette: 'neon', unitSystem: 'metric' },
  };
}

type FitnessAward = {
  id: string;
  title: string;
  image: string;
  detail: string;
  progress: number;
  target: number;
  unit: string;
};

function getFitnessAwards({
  logs,
  goalCheckIns,
  notesCount,
  profile,
}: {
  logs: FitnessLog[];
  goalCheckIns: GoalCheckIn[];
  notesCount: number;
  profile: UserProfile;
}): FitnessAward[] {
  const strengthSessions = logs.filter((log) => log.kind === 'Strength').length;
  const weightedSets = logs.reduce(
    (total, log) => total + (log.exercise?.sets.filter((set) => typeof set.weight === 'number' && set.weight > 0).length ?? 0),
    0,
  );
  const diaryEntries = logs.length + notesCount;
  const distinctExercises = new Set(
    logs.filter((log) => log.kind === 'Strength' && log.exercise).map((log) => log.name.trim().toLowerCase()),
  ).size;
  const tiers = [
    { count: 1, numeral: 'I' },
    { count: 2, numeral: 'II' },
    { count: 10, numeral: 'X' },
    { count: 30, numeral: 'XXX' },
    { count: 60, numeral: 'LX' },
    { count: 100, numeral: 'C' },
  ];
  const tieredAwards = [
    { id: 'body-sculptor', label: 'Body Sculptor', progress: strengthSessions, unit: 'strength sessions', imagePrefix: 'marble-sculpture' },
    { id: 'heavy', label: 'Heavy', progress: weightedSets, unit: 'weighted sets', imagePrefix: 'sisyphus' },
    { id: 'historian', label: 'Historian', progress: diaryEntries, unit: 'diary entries', imagePrefix: 'stone-tablet-award' },
  ];
  const levelAwards = tieredAwards.flatMap((group) => tiers.map((tier) => ({
    id: `${group.id}-${tier.count}`,
    title: `${group.label} ${tier.numeral}`,
    image: `/awards/${group.imagePrefix}-${tier.count}.webp`,
    detail: `Reach ${tier.count} ${tier.count === 1 ? group.unit.replace(/s$/, '') : group.unit}`,
    progress: group.progress,
    target: tier.count,
    unit: group.unit,
  })));
  const specialAwards: FitnessAward[] = [
    {
      id: 'cut-marble',
      title: 'Cut Marble',
      image: '/awards/scultor-apprentice.webp',
      detail: 'Log your first weighted exercise set',
      progress: weightedSets,
      target: 1,
      unit: 'weighted sets',
    },
    {
      id: 'stone-carver',
      title: 'Stone Carver',
      image: '/awards/stone-carver.webp',
      detail: 'Write your first timed diary note',
      progress: notesCount,
      target: 1,
      unit: 'timed notes',
    },
    {
      id: 'marble-sculpture',
      title: 'Marble Sculpture',
      image: '/awards/sculptor.webp',
      detail: 'Check in to a goal for the first time',
      progress: goalCheckIns.length,
      target: 1,
      unit: 'goal check-ins',
    },
    {
      id: 'grandmaster-sculptor',
      title: 'Grandmaster Sculptor',
      image: '/awards/megasculptor.webp',
      detail: 'Log three different strength exercises',
      progress: distinctExercises,
      target: 3,
      unit: 'different exercises',
    },
    {
      id: 'newbie',
      title: 'Newbie',
      image: '/awards/mm-heart-lattice.webp',
      detail: 'Finish setting up your profile',
      progress: Number(profile.onboardingComplete),
      target: 1,
      unit: 'profile setup',
    },
    {
      id: 'climber',
      title: 'Climber',
      image: '/awards/mm-sisyphus-award.webp',
      detail: 'Log activity on seven consecutive days',
      progress: getLongestActivityStreak(logs),
      target: 7,
      unit: 'day streak',
    },
  ];

  return [...levelAwards.slice(0, 6), ...specialAwards, ...levelAwards.slice(6)];
}

export default function FitnessDashboard() {
  const [section, setSection] = useState<Section>('Home');
  const theme = useSyncExternalStore(
    subscribeToTheme,
    getThemeSnapshot,
    getServerThemeSnapshot,
  );
  const colorPalette = useSyncExternalStore(
    subscribeToColorPalette,
    getColorPaletteSnapshot,
    getServerColorPaletteSnapshot,
  );
  const [today, setToday] = useState('');
  const [todayDate, setTodayDate] = useState('');
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileDialogOpen, setProfileDialogOpen] = useState(false);
  const profileButtonRef = useRef<HTMLButtonElement>(null);
  const [logs, setLogs] = useState<FitnessLog[]>([]);
  const [goals, setGoals] = useState<FitnessGoal[]>([]);
  const [notesByDate, setNotesByDate] = useState<Record<string, DiaryNote[]>>({});
  const [goalCheckIns, setGoalCheckIns] = useState<GoalCheckIn[]>([]);
  const [userIngredients, setUserIngredients] = useState<UserIngredient[]>([]);
  const [weightHistory, setWeightHistory] = useState<WeightMeasurement[]>([]);
  const [bodyMeasurements, setBodyMeasurements] = useState<BodyMeasurement[]>([]);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [profileUserId, setProfileUserId] = useState<string | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(!isFirebaseConfigured);
  const [weightKg, setWeightKg] = useState<number | null>(null);
  const [weightUnit, setWeightUnit] = useState<WeightUnit>('kg');
  const [weightModalOpen, setWeightModalOpen] = useState(false);
  const [weightDraft, setWeightDraft] = useState('');
  const [goalWeightDraft, setGoalWeightDraft] = useState('');
  const [weightDraftUnit, setWeightDraftUnit] = useState<WeightUnit>('kg');
  const [weightModalInitialField, setWeightModalInitialField] = useState<WeightDraftField>('current');
  const [weightError, setWeightError] = useState('');
  const [activityPeriod, setActivityPeriod] = useState<ActivityPeriod>('week');
  const [search, setSearch] = useState('');
  const [archiveKind, setArchiveKind] = useState<LogKind | 'All'>('All');
  const [archiveFromDate, setArchiveFromDate] = useState('');
  const [archiveToDate, setArchiveToDate] = useState('');
  const [requestedEditLog, setRequestedEditLog] = useState<FitnessLog | null>(null);
  const [celebrationMessage, setCelebrationMessage] = useState('');
  const firebaseUid = firebaseUser?.uid ?? null;
  const [cloudStatus, setCloudStatus] = useState<'connecting' | 'ready' | 'error'>(
    isFirebaseConfigured ? 'connecting' : 'error',
  );
  const [cloudError, setCloudError] = useState(
    isFirebaseConfigured
      ? ''
      : `The app is not fully configured yet. Missing settings: ${missingFirebaseConfig.join(', ')}`,
  );
  const celebratedPeriods = useRef(new Set<string>());
  const awardBaseline = useRef<{ userId: string; unlockedIds: Set<string> } | null>(null);
  const notesCount = useMemo(
    () => Object.values(notesByDate).reduce((total, items) => total + items.length, 0),
    [notesByDate],
  );
  const awards = useMemo(
    () => userProfile ? getFitnessAwards({ logs, goalCheckIns, notesCount, profile: userProfile }) : [],
    [goalCheckIns, logs, notesCount, userProfile],
  );
  const nextAward = awards.find((award) => award.progress < award.target);

  const celebrate = useCallback((message: string) => {
    setCelebrationMessage(message);
    window.setTimeout(() => setCelebrationMessage(''), 3600);
  }, []);

  useEffect(() => {
    if (!firebaseUid || !profileLoaded || profileUserId !== firebaseUid || cloudStatus !== 'ready') {
      awardBaseline.current = null;
      return;
    }

    const unlockedIds = new Set(awards.filter((award) => award.progress >= award.target).map((award) => award.id));
    const previous = awardBaseline.current;
    awardBaseline.current = { userId: firebaseUid, unlockedIds };
    if (!previous || previous.userId !== firebaseUid) return;

    const newlyUnlocked = awards.filter((award) => unlockedIds.has(award.id) && !previous.unlockedIds.has(award.id));
    if (newlyUnlocked.length) {
      celebrate(`Award${newlyUnlocked.length === 1 ? '' : 's'} unlocked: ${newlyUnlocked.map((award) => award.title).join(', ')}`);
    }
  }, [awards, celebrate, cloudStatus, firebaseUid, profileLoaded, profileUserId]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setToday(formatToday());
      setTodayDate(formatTodayDate());
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [section]);

  useEffect(() => {
    let active = true;
    if (!isFirebaseConfigured) {
      return;
    }

    let stopListening = () => {};
    async function listenForAuth() {
      try {
        const { auth } = getFirebaseServices();
        await prepareFirebaseAuth(auth);
        await auth.authStateReady();
        if (!active) return;
        stopListening = onAuthStateChanged(
          auth,
          (user) => {
            if (!active) return;
            setFirebaseUser(user);
            setAuthReady(true);
          },
          (error) => {
            if (!active) return;
            setAuthReady(true);
            setCloudStatus('error');
            setCloudError(getCloudErrorMessage(error));
          },
        );
      } catch (error) {
        if (!active) return;
        setAuthReady(true);
        setCloudStatus('error');
        setCloudError(getCloudErrorMessage(error));
      }
    }

    void listenForAuth();
    return () => {
      active = false;
      stopListening();
    };
  }, []);

  useEffect(() => {
    if (!authReady) return;
    if (!firebaseUser) return;

    let active = true;
    const unsubscribe: (() => void)[] = [];
    const userId = firebaseUser.uid;
    const { db } = getFirebaseServices();
    const loaded = new Set<string>();
    const markLoaded = (key: string) => {
      loaded.add(key);
      if (loaded.size === 8 && active) {
        setCloudStatus('ready');
        setCloudError('');
      }
    };
    const reportError = (error: unknown) => {
      if (!active) return;
      setCloudStatus('error');
      setCloudError(getCloudErrorMessage(error));
    };

    unsubscribe.push(onSnapshot(
      collection(db, 'users', userId, 'logs'),
      (snapshot) => {
        if (!active) return;
        const nextLogs = snapshot.docs
          .map((record) => readFitnessLog(record.id, record.data()))
          .filter((entry): entry is FitnessLog => entry !== null)
          .sort((left, right) => (right.createdAt ?? '').localeCompare(left.createdAt ?? ''));
        setLogs(nextLogs);
        markLoaded('logs');
      },
      reportError,
    ));

    let requestedGoalSeed = false;
    unsubscribe.push(onSnapshot(
      collection(db, 'users', userId, 'goals'),
      (snapshot) => {
        if (!active) return;
        const nextGoals = snapshot.docs
          .map((record) => readFitnessGoal(record.id, record.data()))
          .filter((goal): goal is FitnessGoal => goal !== null);
        setGoals(nextGoals);
        if (snapshot.empty && !requestedGoalSeed) {
          requestedGoalSeed = true;
          const batch = writeBatch(db);
          initialGoals.forEach((goal) => {
            batch.set(doc(db, 'users', userId, 'goals', goal.id), goal);
          });
          void batch.commit().catch(reportError);
        }
        markLoaded('goals');
      },
      reportError,
    ));

    unsubscribe.push(onSnapshot(
      collection(db, 'users', userId, 'notes'),
      (snapshot) => {
        if (!active) return;
        const nextNotes = snapshot.docs
          .map((record) => readDiaryNote(record.id, record.data()))
          .filter((note): note is DiaryNote => note !== null)
          .reduce<Record<string, DiaryNote[]>>((grouped, note) => {
            grouped[note.date] = [...(grouped[note.date] ?? []), note];
            return grouped;
          }, {});
        Object.values(nextNotes).forEach((items) => items.sort((left, right) => left.time.localeCompare(right.time)));
        setNotesByDate(nextNotes);
        markLoaded('notes');
      },
      reportError,
    ));

    unsubscribe.push(onSnapshot(
      doc(db, 'users', userId, 'profile', 'settings'),
      (snapshot) => {
        if (!active) return;
        const saved = snapshot.data() ?? {};
        const currentWeight = typeof saved.currentWeightKg === 'number' && saved.currentWeightKg > 0
          ? saved.currentWeightKg
          : null;
        const nextProfile: UserProfile = {
          displayName: typeof saved.displayName === 'string' ? saved.displayName : firebaseUser.displayName ?? '',
          photoURL: typeof saved.photoURL === 'string' ? saved.photoURL : firebaseUser.photoURL ?? '',
          currentWeightKg: currentWeight,
          goalWeightKg: typeof saved.goalWeightKg === 'number' && saved.goalWeightKg > 0 ? saved.goalWeightKg : null,
          goalStartWeightKg: typeof saved.goalStartWeightKg === 'number' && saved.goalStartWeightKg > 0
            ? saved.goalStartWeightKg
            : currentWeight,
          heightCm: typeof saved.heightCm === 'number' && saved.heightCm > 0 ? saved.heightCm : null,
          nutritionGoalMode: saved.nutritionGoalMode === 'cut'
            || saved.nutritionGoalMode === 'maintain'
            || saved.nutritionGoalMode === 'bulk'
            ? saved.nutritionGoalMode
            : null,
          dailyCalorieTarget: typeof saved.dailyCalorieTarget === 'number'
            && Number.isFinite(saved.dailyCalorieTarget)
            && saved.dailyCalorieTarget > 0
            && saved.dailyCalorieTarget <= 10000
            ? Math.round(saved.dailyCalorieTarget)
            : null,
          onboardingComplete: saved.onboardingComplete === true,
          preferences: {
            theme: saved.preferences?.theme === 'light' ? 'light' : 'dark',
            colorPalette: isColorPalette(saved.preferences?.colorPalette) ? saved.preferences.colorPalette : 'neon',
            unitSystem: saved.preferences?.unitSystem === 'imperial' ? 'imperial' : 'metric',
          },
        };
        setUserProfile(nextProfile);
        setProfileLoaded(true);
        setProfileUserId(userId);
        setWeightKg(currentWeight);
        setWeightUnit(nextProfile.preferences.unitSystem === 'imperial' ? 'lb' : 'kg');
        window.localStorage.setItem('maintaining-me-theme', nextProfile.preferences.theme);
        window.dispatchEvent(new Event('maintaining-me-theme-change'));
        window.localStorage.setItem('maintaining-me-palette', nextProfile.preferences.colorPalette);
        window.dispatchEvent(new Event('maintaining-me-palette-change'));
        markLoaded('profile');
      },
      (error) => {
        if (!active) return;
        setUserProfile(createDefaultProfile(firebaseUser));
        setProfileLoaded(true);
        setProfileUserId(userId);
        reportError(error);
      },
    ));

    unsubscribe.push(onSnapshot(
      collection(db, 'users', userId, 'goalCheckIns'),
      (snapshot) => {
        if (!active) return;
        setGoalCheckIns(snapshot.docs
          .map((record) => readGoalCheckIn(record.id, record.data()))
          .filter((item): item is GoalCheckIn => item !== null));
        markLoaded('check-ins');
      },
      reportError,
    ));

    unsubscribe.push(onSnapshot(
      collection(db, 'users', userId, 'ingredients'),
      (snapshot) => {
        if (!active) return;
        setUserIngredients(snapshot.docs
          .map((record) => readUserIngredient(record.id, record.data()))
          .filter((item): item is UserIngredient => item !== null));
        markLoaded('ingredients');
      },
      reportError,
    ));

    unsubscribe.push(onSnapshot(
      collection(db, 'users', userId, 'weights'),
      (snapshot) => {
        if (!active) return;
        setWeightHistory(snapshot.docs
          .map((record) => readWeightMeasurement(record.id, record.data()))
          .filter((item): item is WeightMeasurement => item !== null)
          .sort((left, right) => left.date.localeCompare(right.date) || left.createdAt.localeCompare(right.createdAt)));
        markLoaded('weights');
      },
      reportError,
    ));

    unsubscribe.push(onSnapshot(
      collection(db, 'users', userId, 'measurements'),
      (snapshot) => {
        if (!active) return;
        setBodyMeasurements(snapshot.docs
          .map((record) => readBodyMeasurement(record.id, record.data()))
          .filter((item): item is BodyMeasurement => item !== null)
          .sort((left, right) => left.date.localeCompare(right.date) || left.createdAt.localeCompare(right.createdAt)));
        markLoaded('measurements');
      },
      reportError,
    ));

    return () => {
      active = false;
      unsubscribe.forEach((stop) => stop());
    };
  }, [authReady, firebaseUser]);

  function changeTheme() {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    window.localStorage.setItem('maintaining-me-theme', nextTheme);
    window.dispatchEvent(new Event('maintaining-me-theme-change'));
    if (userProfile) {
      void saveUserProfile({
        ...userProfile,
        preferences: { ...userProfile.preferences, theme: nextTheme },
      }).catch(reportCloudError);
    }
  }

  function reportCloudError(error: unknown) {
    setCloudStatus('error');
    setCloudError(getCloudErrorMessage(error));
  }

  async function signIn(email: string, password: string) {
    const { auth } = getFirebaseServices();
    await prepareFirebaseAuth(auth);
    await signInWithEmailAndPassword(auth, email, password);
  }

  async function createAccount(email: string, password: string) {
    const { auth } = getFirebaseServices();
    await prepareFirebaseAuth(auth);
    if (auth.currentUser?.isAnonymous) {
      const credential = EmailAuthProvider.credential(email, password);
      await linkWithCredential(auth.currentUser, credential);
      return;
    }
    await createUserWithEmailAndPassword(auth, email, password);
  }

  async function continueAsGuest() {
    const { auth } = getFirebaseServices();
    await prepareFirebaseAuth(auth);
    await signInAnonymously(auth);
  }

  async function signOutAccount() {
    const { auth } = getFirebaseServices();
    await signOut(auth);
  }

  async function saveUserProfile(nextProfile: UserProfile) {
    if (!firebaseUid || !firebaseUser) throw new Error('Your account is not ready yet.');
    const { auth, db } = getFirebaseServices();
    const updatedProfile = { ...nextProfile, updatedAt: new Date().toISOString() };
    await setDoc(doc(db, 'users', firebaseUid, 'profile', 'settings'), updatedProfile, { merge: true });
    window.localStorage.setItem('maintaining-me-theme', updatedProfile.preferences.theme);
    window.dispatchEvent(new Event('maintaining-me-theme-change'));
    window.localStorage.setItem('maintaining-me-palette', updatedProfile.preferences.colorPalette);
    window.dispatchEvent(new Event('maintaining-me-palette-change'));
    if (auth.currentUser && auth.currentUser.displayName !== updatedProfile.displayName) {
      await updateProfile(auth.currentUser, { displayName: updatedProfile.displayName });
    }
    setUserProfile(updatedProfile);
    setWeightKg(updatedProfile.currentWeightKg);
    setWeightUnit(updatedProfile.preferences.unitSystem === 'imperial' ? 'lb' : 'kg');
    window.localStorage.setItem('maintaining-me-theme', updatedProfile.preferences.theme);
    window.dispatchEvent(new Event('maintaining-me-theme-change'));
    if (
      updatedProfile.currentWeightKg !== null
      && updatedProfile.currentWeightKg !== userProfile?.currentWeightKg
    ) {
      await writeWeightMeasurement(db, firebaseUid, updatedProfile.currentWeightKg);
    }
    setCloudError('');
  }

  async function uploadProfilePhoto(file: File) {
    if (!firebaseUid || !firebaseUser) throw new Error('Your account is not ready yet.');
    const { db, storage, auth } = getFirebaseServices();
    const imageRef = storageRef(storage, `users/${firebaseUid}/profile/avatar`);
    const uploadResult = await uploadBytes(imageRef, file, { contentType: file.type });
    const photoURL = await getDownloadURL(uploadResult.ref);
    if (auth.currentUser) await updateProfile(auth.currentUser, { photoURL });
    const updatedProfile: UserProfile = {
      ...(userProfile ?? createDefaultProfile(firebaseUser)),
      photoURL,
      updatedAt: new Date().toISOString(),
    };
    await setDoc(doc(db, 'users', firebaseUid, 'profile', 'settings'), updatedProfile, { merge: true });
    setUserProfile(updatedProfile);
  }

  async function updateAccountDetails(email: string, password: string) {
    const { auth } = getFirebaseServices();
    const currentUser = auth.currentUser;
    if (!currentUser || currentUser.isAnonymous) throw new Error('Create an account to manage sign-in details.');
    if (email && email !== currentUser.email) await verifyBeforeUpdateEmail(currentUser, email);
    if (password) await updatePassword(currentUser, password);
  }

  async function addDiaryLog(entry: FitnessLog) {
    try {
      if (!firebaseUid) throw new Error('Your account is not ready yet.');
      const { db } = getFirebaseServices();
      await setDoc(doc(db, 'users', firebaseUid, 'logs', entry.id), entry);
      setCloudError('');
    } catch (error) {
      reportCloudError(error);
      throw error;
    }
  }

  async function updateDiaryLog(entry: FitnessLog) {
    try {
      if (!firebaseUid) throw new Error('Your account is not ready yet.');
      const existing = logs.find((log) => log.id === entry.id);
      if (!existing) throw new Error('This diary entry could not be found.');
      const { db } = getFirebaseServices();
      const updatedEntry: FitnessLog = {
        ...entry,
        history: [
          ...(existing.history ?? []),
          {
            editedAt: new Date().toISOString(),
            summary: 'Updated diary entry',
            snapshot: snapshotLog(existing),
          },
        ],
      };
      await setDoc(doc(db, 'users', firebaseUid, 'logs', entry.id), updatedEntry);
      setRequestedEditLog(null);
      setCloudError('');
    } catch (error) {
      reportCloudError(error);
      throw error;
    }
  }

  async function deleteDiaryLog(entry: FitnessLog) {
    try {
      if (!firebaseUid) throw new Error('Your account is not ready yet.');
      const { db } = getFirebaseServices();
      await deleteDoc(doc(db, 'users', firebaseUid, 'logs', entry.id));
      if (requestedEditLog?.id === entry.id) setRequestedEditLog(null);
      setCloudError('');
    } catch (error) {
      reportCloudError(error);
      throw new Error(getCloudErrorMessage(error));
    }
  }

  async function addDiaryNote(date: string, time: string, text: string) {
    if (!firebaseUid) throw new Error('Your account is not ready yet.');
    const { db } = getFirebaseServices();
    const note: DiaryNote = {
      id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      date,
      time,
      text: text.trim(),
      updatedAt: new Date().toISOString(),
    };
    await setDoc(doc(db, 'users', firebaseUid, 'notes', note.id), note);
    setCloudError('');
    return note;
  }

  async function updateDiaryNote(note: DiaryNote) {
    if (!firebaseUid) throw new Error('Your account is not ready yet.');
    const { db } = getFirebaseServices();
    await setDoc(doc(db, 'users', firebaseUid, 'notes', note.id), {
      ...note,
      updatedAt: new Date().toISOString(),
    });
    setCloudError('');
  }

  async function deleteDiaryNote(note: DiaryNote) {
    if (!firebaseUid) throw new Error('Your account is not ready yet.');
    const { db } = getFirebaseServices();
    await deleteDoc(doc(db, 'users', firebaseUid, 'notes', note.id));
    setCloudError('');
  }

  async function toggleGoalCheckIn(goalId: string, date: string) {
    if (!firebaseUid) throw new Error('Your account is not ready yet.');
    const goal = goals.find((item) => item.id === goalId);
    if (!goal) return;
    const currentCheckIn = goalCheckIns.find((item) => item.goalId === goalId && item.date === date);
    const { db } = getFirebaseServices();
    const id = `${goalId}__${date}`;
    if (currentCheckIn) {
      await deleteDoc(doc(db, 'users', firebaseUid, 'goalCheckIns', currentCheckIn.id));
      setCloudError('');
      return;
    }

    const currentPeriod = getGoalPeriodKey(date, goal.cadence);
    const countBefore = goalCheckIns.filter(
      (item) => item.goalId === goalId && getGoalPeriodKey(item.date, goal.cadence) === currentPeriod,
    ).length;
    await setDoc(doc(db, 'users', firebaseUid, 'goalCheckIns', id), {
      goalId,
      date,
      createdAt: new Date().toISOString(),
    });
    setCloudError('');
    const celebrationKey = `${goalId}-${currentPeriod}`;
    if (countBefore < goal.targetCount && countBefore + 1 >= goal.targetCount && !celebratedPeriods.current.has(celebrationKey)) {
      celebratedPeriods.current.add(celebrationKey);
      celebrate(`You reached your ${goal.cadence} goal: ${goal.label}`);
    }
  }

  async function addGoal(label: string, cadence: FitnessGoal['cadence'], targetCount: number) {
    if (!firebaseUid) throw new Error('Your account is not ready yet.');
    const detail = `${targetCount} ${targetCount === 1 ? 'check-in' : 'check-ins'} per ${cadence}`;
    const goal: FitnessGoal = {
      id: `goal-${Date.now()}`,
      label,
      detail,
      cadence,
      targetCount,
    };
    const { db } = getFirebaseServices();
    await setDoc(doc(db, 'users', firebaseUid, 'goals', goal.id), goal);
    setCloudError('');
  }

  async function saveNutritionGoal(mode: NutritionGoalMode | null, dailyCalorieTarget: number | null) {
    if (!userProfile) throw new Error('Your profile is not ready yet.');
    if (
      dailyCalorieTarget !== null
      && (!Number.isInteger(dailyCalorieTarget) || dailyCalorieTarget < 1 || dailyCalorieTarget > 10000)
    ) {
      throw new Error('Enter a daily calorie target from 1 to 10,000 kcal, or leave it blank.');
    }
    await saveUserProfile({ ...userProfile, nutritionGoalMode: mode, dailyCalorieTarget });
  }

  async function addBodyMeasurement(measurement: Omit<BodyMeasurement, 'id' | 'createdAt'>) {
    try {
      if (!firebaseUid) throw new Error('Your account is not ready yet.');
      const { db } = getFirebaseServices();
      const saved: BodyMeasurement = {
        ...measurement,
        id: `measurement-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        createdAt: new Date().toISOString(),
      };
      await setDoc(doc(db, 'users', firebaseUid, 'measurements', saved.id), saved);
      setCloudError('');
      return saved;
    } catch (error) {
      reportCloudError(error);
      throw error;
    }
  }

  async function addUserIngredient(ingredient: Omit<UserIngredient, 'id' | 'createdAt'>) {
    if (!firebaseUid) throw new Error('Your account is not ready yet.');
    const { db } = getFirebaseServices();
    const saved: UserIngredient = {
      ...ingredient,
      id: `ingredient-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: new Date().toISOString(),
    };
    await setDoc(doc(db, 'users', firebaseUid, 'ingredients', saved.id), saved);
    setCloudError('');
    return saved;
  }

  const filteredLogs = useMemo(() => {
    const query = search.trim().toLowerCase();
    return logs.filter(
      (log) => {
        const matchesQuery = !query
          || log.name.toLowerCase().includes(query)
          || log.kind.toLowerCase().includes(query)
          || log.detail.toLowerCase().includes(query);
        const matchesKind = archiveKind === 'All' || log.kind === archiveKind;
        const logDate = log.date ?? '';
        const matchesFrom = !archiveFromDate || logDate >= archiveFromDate;
        const matchesTo = !archiveToDate || logDate <= archiveToDate;
        return matchesQuery && matchesKind && matchesFrom && matchesTo;
      },
    );
  }, [archiveFromDate, archiveKind, archiveToDate, logs, search]);

  function openWeightEditor(initialField: WeightDraftField = 'current') {
    const currentWeightKg = userProfile?.currentWeightKg ?? weightKg;
    setWeightDraft(currentWeightKg === null ? '' : formatWeight(currentWeightKg, weightUnit));
    setGoalWeightDraft(userProfile?.goalWeightKg == null ? '' : formatWeight(userProfile.goalWeightKg, weightUnit));
    setWeightDraftUnit(weightUnit);
    setWeightModalInitialField(initialField);
    setWeightError('');
    setWeightModalOpen(true);
  }

  function changeWeightUnit(nextUnit: WeightUnit) {
    const convertDraft = (currentValue: string) => {
      const currentWeight = Number(currentValue);
      if (!currentValue.trim() || !Number.isFinite(currentWeight) || currentWeight <= 0) return currentValue;
      return convertWeight(currentWeight, weightDraftUnit, nextUnit).toFixed(1);
    };
    setWeightDraft(convertDraft);
    setGoalWeightDraft(convertDraft);
    setWeightDraftUnit(nextUnit);
    setWeightError('');
  }

  async function saveWeight(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const currentValue = weightDraft.trim() ? Number(weightDraft) : null;
    const goalValue = goalWeightDraft.trim() ? Number(goalWeightDraft) : null;
    if (currentValue !== null && (!Number.isFinite(currentValue) || currentValue <= 0)) {
      setWeightError('Enter a current weight greater than zero, or leave it blank.');
      return;
    }
    if (goalValue !== null && (!Number.isFinite(goalValue) || goalValue <= 0)) {
      setWeightError('Enter a goal weight greater than zero, or leave it blank.');
      return;
    }
    if (currentValue === null && goalValue === null) {
      setWeightError('Enter a current or goal weight to save.');
      return;
    }

    try {
      if (!firebaseUid || !userProfile) throw new Error('Your account is not ready yet.');
      const { db } = getFirebaseServices();
      const nextWeightKg = currentValue === null
        ? userProfile.currentWeightKg
        : convertWeight(currentValue, weightDraftUnit, 'kg');
      const nextGoalWeightKg = goalValue === null
        ? userProfile.goalWeightKg
        : convertWeight(goalValue, weightDraftUnit, 'kg');
      const goalWeightChanged = nextGoalWeightKg !== userProfile.goalWeightKg;
      const updatedProfile: UserProfile = {
        ...userProfile,
        currentWeightKg: nextWeightKg,
        goalWeightKg: nextGoalWeightKg,
        goalStartWeightKg: goalWeightChanged
          ? nextWeightKg
          : userProfile.goalWeightKg !== null && userProfile.goalStartWeightKg === null
            ? nextWeightKg
            : userProfile.goalStartWeightKg,
        preferences: {
          ...userProfile.preferences,
          unitSystem: weightDraftUnit === 'lb' ? 'imperial' : 'metric',
        },
        updatedAt: new Date().toISOString(),
      };
      await setDoc(doc(db, 'users', firebaseUid, 'profile', 'settings'), updatedProfile, { merge: true });
      if (nextWeightKg !== null && nextWeightKg !== userProfile.currentWeightKg) {
        await writeWeightMeasurement(db, firebaseUid, nextWeightKg);
      }
      setUserProfile(updatedProfile);
      setWeightKg(nextWeightKg);
      setWeightUnit(weightDraftUnit);
      window.localStorage.setItem('maintaining-me-theme', updatedProfile.preferences.theme);
      window.dispatchEvent(new Event('maintaining-me-theme-change'));
      setWeightModalOpen(false);
      setCloudError('');
    } catch (error) {
      reportCloudError(error);
      setWeightError(getCloudErrorMessage(error));
    }
  }

  const displayName = userProfile?.displayName || firebaseUser?.displayName || firebaseUser?.email?.split('@')[0] || 'Your profile';
  const displayFirstName = userProfile?.displayName || firebaseUser?.displayName || firebaseUser?.email
    ? displayName.split(/\s+/)[0]
    : 'there';

  if (!authReady) {
    return (
      <main className="app-shell" data-theme={theme} data-palette={colorPalette}>
        <div className="account-loading" role="status" aria-live="polite"><span className="status-dot" /> Getting your space ready…</div>
      </main>
    );
  }

  if (!firebaseUser) {
    return (
      <AccountAccessView
        theme={theme}
        colorPalette={colorPalette}
        initialError={cloudError}
        onSignIn={signIn}
        onCreateAccount={createAccount}
        onGuest={continueAsGuest}
      />
    );
  }

  if (!profileLoaded || profileUserId !== firebaseUser.uid || !userProfile) {
    return (
      <main className="app-shell" data-theme={theme} data-palette={colorPalette}>
        <div className="account-loading" role="status" aria-live="polite"><span className="status-dot" /> Loading your progress…</div>
        {cloudError && <p className="account-loading-error" role="alert">{cloudError}</p>}
      </main>
    );
  }

  return (
    <div className="app-shell" data-theme={theme} data-palette={userProfile.preferences.colorPalette}>
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <aside className="sidebar" aria-label="Your space">
        <button className="brand" type="button" onClick={() => { setRequestedEditLog(null); setSection('Home'); }}>
          <span className="brand-mark" aria-hidden="true">m</span>
          <span>maintaining<span className="brand-light">me</span></span>
        </button>

        <div className="sidebar-label">YOUR SPACE</div>
        <nav className="side-nav" aria-label="Main navigation">
          {sections.map((item) => (
            <button
              className={`nav-item ${section === item.name ? 'active' : ''}`}
              key={item.name}
              aria-current={section === item.name ? 'page' : undefined}
              onClick={() => {
                if (item.name !== 'Diary') setRequestedEditLog(null);
                setSection(item.name);
              }}
              type="button"
            >
              <Icon name={item.icon} size={19} />
              <span>{item.label}</span>
              {item.name === 'Diary' && <span className="nav-count">{logs.length}</span>}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-nudge">
            <div className="nudge-icon"><Icon name="sparkle" size={18} /></div>
            <p className="nudge-title">Small steps count.</p>
            <p className="nudge-copy">You showed up {getActivityDaysThisWeek(logs, todayDate)} days this week. Keep your own pace.</p>
            <button type="button" className="text-button" onClick={() => setSection('Goals')}>
              See your progress <Icon name="arrow" size={15} />
            </button>
          </div>
          <div className="sidebar-foot">
            <span className="status-dot" /> YOUR PRIVATE SPACE
          </div>
        </div>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <button
            type="button"
            className="icon-button theme-toggle"
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            onClick={changeTheme}
          >
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={18} />
          </button>
          <span className="topbar-date" suppressHydrationWarning>{today}</span>
          <div
            className="profile-wrap"
            onKeyDown={(event) => {
              if (event.key === 'Escape' && profileOpen) {
                event.preventDefault();
                setProfileOpen(false);
                profileButtonRef.current?.focus();
              }
            }}
          >
            <button
              ref={profileButtonRef}
              type="button"
              className="profile-button"
              aria-expanded={profileOpen}
              aria-controls={profileOpen ? 'profile-menu' : undefined}
              aria-label={`Open account menu for ${displayName}`}
              onClick={() => setProfileOpen((open) => !open)}
            >
              {userProfile.photoURL
                ? <span className="avatar profile-avatar-image" role="img" aria-label="Profile photo" style={{ backgroundImage: `url("${userProfile.photoURL}")` }} />
                : <Image
                    className="avatar profile-avatar-image profile-avatar-default"
                    src="/default%20profile%20pic/user-default-profile-pic.webp"
                    alt=""
                    width={30}
                    height={30}
                  />}
              <span className="profile-name">{displayName}</span>
              <Icon name="chevron" size={16} />
            </button>
            {profileOpen && (
              <div className="profile-menu" id="profile-menu" role="group" aria-label="Account options">
                <div className="profile-menu-heading">
                  <strong>{displayName}</strong>
                  <span>{firebaseUser.isAnonymous ? 'Guest profile' : firebaseUser.email}</span>
                </div>
                {['Profile & settings', 'Sign out'].map((label) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      profileButtonRef.current?.focus();
                      if (label === 'Sign out') void signOutAccount().catch(reportCloudError);
                      else setProfileDialogOpen(true);
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </header>

        <main className="page-content" id="main-content" tabIndex={-1}>
          {cloudStatus === 'connecting' && (
            <div className="inline-notice" role="status">Getting your saved progress ready…</div>
          )}
          {cloudError && (
            <div className="inline-notice" role="alert">
              <span>{cloudError}</span>
              <button type="button" aria-label="Dismiss message" onClick={() => setCloudError('')}>
                <Icon name="close" size={16} />
              </button>
            </div>
          )}
          {section === 'Home' && (
            <DashboardView
              goals={goals}
              logs={logs}
              goalCheckIns={goalCheckIns}
              todayDate={todayDate}
              profile={userProfile}
              displayName={displayFirstName}
              onNavigate={(nextSection) => {
                if (nextSection !== 'Diary') setRequestedEditLog(null);
                setSection(nextSection);
              }}
              weightValue={weightKg === null ? '—' : formatWeight(weightKg, weightUnit)}
              weightUnit={weightUnit}
              weightChange={userProfile.goalWeightKg === null
                ? 'Add a goal weight in profile'
                : `Goal: ${formatWeight(userProfile.goalWeightKg, weightUnit)} ${weightUnit}`}
              onEditWeight={openWeightEditor}
              onEditProfile={() => setProfileDialogOpen(true)}
              activityPeriod={activityPeriod}
              onActivityPeriodChange={setActivityPeriod}
              nextAward={nextAward}
              awardCount={awards.filter((award) => award.progress >= award.target).length}
              awardTotal={awards.length}
            />
          )}
          {section === 'Diary' && (
            <DiaryView
              logs={logs}
              todayDate={todayDate}
              notesByDate={notesByDate}
              goals={goals}
              goalCheckIns={goalCheckIns}
              nutritionGoalMode={userProfile.nutritionGoalMode}
              dailyCalorieTarget={userProfile.dailyCalorieTarget}
              userIngredients={[...ingredientLibrary, ...userIngredients]}
              initialEditingEntry={requestedEditLog}
              onToggleGoalCheckIn={toggleGoalCheckIn}
              onAddNote={addDiaryNote}
              onUpdateNote={updateDiaryNote}
              onDeleteNote={deleteDiaryNote}
              onAddIngredient={addUserIngredient}
              onAddLog={addDiaryLog}
              onUpdateLog={updateDiaryLog}
              onDeleteLog={deleteDiaryLog}
              onOpenGoals={() => setSection('Goals')}
            />
          )}
          {section === 'Goals' && (
            <GoalsView
              goals={goals}
              logs={logs}
              goalCheckIns={goalCheckIns}
              awards={awards}
              todayDate={todayDate}
              profile={userProfile}
              weightUnit={weightUnit}
              onToggleGoalCheckIn={toggleGoalCheckIn}
              onAddGoal={addGoal}
              onEditProfile={() => setProfileDialogOpen(true)}
              onSaveNutritionGoal={saveNutritionGoal}
            />
          )}
          {section === 'Archive' && (
            <ArchiveView
              logs={filteredLogs}
              allLogs={logs}
              search={search}
              today={today}
              todayDate={todayDate}
              onSearchChange={setSearch}
              kind={archiveKind}
              onKindChange={setArchiveKind}
              fromDate={archiveFromDate}
              toDate={archiveToDate}
              onFromDateChange={setArchiveFromDate}
              onToDateChange={setArchiveToDate}
              weightHistory={weightHistory}
              bodyMeasurements={bodyMeasurements}
              weightUnit={weightUnit}
              unitSystem={userProfile.preferences.unitSystem}
              dailyCalorieTarget={userProfile.dailyCalorieTarget}
              onAddBodyMeasurement={addBodyMeasurement}
              onDeleteLog={deleteDiaryLog}
              onEditLog={(entry) => {
                setRequestedEditLog(entry);
                setSection('Diary');
              }}
            />
          )}
        </main>
        {weightModalOpen && (
          <WeightModal
            value={weightDraft}
            goalValue={goalWeightDraft}
            unit={weightDraftUnit}
            initialFocus={weightModalInitialField}
            error={weightError}
            onCurrentValueChange={(value) => {
              setWeightDraft(value);
              setWeightError('');
            }}
            onGoalValueChange={(value) => {
              setGoalWeightDraft(value);
              setWeightError('');
            }}
            onUnitChange={changeWeightUnit}
            onClose={() => setWeightModalOpen(false)}
            onSubmit={saveWeight}
          />
        )}
        {(profileDialogOpen || !userProfile.onboardingComplete) && (
          <ProfileDialog
            key={`${firebaseUser.uid}-${userProfile.onboardingComplete ? 'settings' : 'onboarding'}`}
            mode={userProfile.onboardingComplete ? 'settings' : 'onboarding'}
            profile={userProfile}
            email={firebaseUser.email}
            isAnonymous={firebaseUser.isAnonymous}
            onSave={saveUserProfile}
            onClose={() => setProfileDialogOpen(false)}
            returnFocusRef={profileButtonRef}
            onPhotoUpload={uploadProfilePhoto}
            onCreateAccount={createAccount}
            onAccountUpdate={updateAccountDetails}
            onSignOut={signOutAccount}
          />
        )}
        {celebrationMessage && <ConfettiCelebration message={celebrationMessage} />}
        <nav className="mobile-footer" aria-label="Mobile navigation">
          {sections.map((item) => (
            <button
              className={section === item.name ? 'mobile-active' : ''}
              key={item.name}
              aria-current={section === item.name ? 'page' : undefined}
              onClick={() => {
                if (item.name !== 'Diary') setRequestedEditLog(null);
                setSection(item.name);
              }}
              type="button"
            >
              <Icon name={item.icon} size={20} />
              <span>{item.label}</span>
            </button>
          ))}
        </nav>
      </div>
    </div>
  );
}

function DashboardView({
  goals,
  logs,
  goalCheckIns,
  todayDate,
  profile,
  displayName,
  onNavigate,
  weightValue,
  weightUnit,
  weightChange,
  onEditWeight,
  onEditProfile,
  activityPeriod,
  onActivityPeriodChange,
  nextAward,
  awardCount,
  awardTotal,
}: {
  goals: FitnessGoal[];
  logs: FitnessLog[];
  goalCheckIns: GoalCheckIn[];
  todayDate: string;
  profile: UserProfile;
  displayName: string;
  onNavigate: (section: Section) => void;
  weightValue: string;
  weightUnit: WeightUnit;
  weightChange: string;
  onEditWeight: (field: WeightDraftField) => void;
  onEditProfile: () => void;
  activityPeriod: ActivityPeriod;
  onActivityPeriodChange: (period: ActivityPeriod) => void;
  nextAward?: FitnessAward;
  awardCount: number;
  awardTotal: number;
}) {
  const completedGoals = goals.filter((goal) => getGoalProgress(goal, goalCheckIns, todayDate).count >= goal.targetCount).length;
  const weightProgress = getWeightGoalProgress(profile);
  const activity = getActivityPeriodData(activityPeriod, logs, todayDate);
  const weeklyActivity = getActivityPeriodData('week', logs, todayDate);
  const weeklyMinutes = weeklyActivity.buckets.reduce((total, bucket) => total + bucket.minutes, 0);
  const weeklyActiveDays = getActivityDaysThisWeek(logs, todayDate);
  const currentStreak = getCurrentActivityStreak(logs, todayDate);
  const highestActivity = Math.max(1, ...activity.buckets.map((bucket) => bucket.minutes));
  const nextAwardRemaining = nextAward ? Math.max(0, nextAward.target - nextAward.progress) : 0;

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">YOUR WELLNESS, YOUR WAY</p>
          <h1>Welcome back, {displayName}<span className="wave" aria-hidden="true">✳</span></h1>
          <p className="heading-subtitle">A little progress is still progress. Here&apos;s your week so far.</p>
        </div>
        <button className="primary-button" type="button" onClick={() => onNavigate('Diary')}>
          <Icon name="plus" size={18} /> Log your day
        </button>
      </div>

      <section className="hero-card">
        <div className="hero-copy">
          <span className="hero-kicker"><span className="status-dot" /> YOUR WEEK IN MOTION</span>
          <h2>You&apos;re building<span className="hero-title-break"><br /></span>{' '}something good.</h2>
          <p>{weeklyActiveDays > 0 ? `You logged activity on ${weeklyActiveDays} ${weeklyActiveDays === 1 ? 'day' : 'days'} this week.` : 'No activity logged yet this week. Start whenever you like.'}</p>
          <button type="button" className="hero-link" onClick={() => onNavigate('Goals')}>
            See your weekly progress <Icon name="arrow" size={16} />
          </button>
        </div>
        <div className="hero-progress" role="img" aria-label={`${weeklyActiveDays} of 5 active days this week`}>
          <div className="progress-ring">
            <strong>{weeklyActiveDays}<span>/5</span></strong>
            <small>ACTIVE DAYS</small>
          </div>
          <span className="ring-caption">weekly movement goal</span>
        </div>
        <div className="hero-decoration hero-decoration-one" />
        <div className="hero-decoration hero-decoration-two" />
      </section>

      <section className="stat-grid" aria-label="Your current stats">
        <StatCard
          label="CURRENT WEIGHT"
          value={weightValue}
          unit={weightUnit}
          change={weightChange}
          icon="heart"
          tone="mint"
          onClick={() => onEditWeight('current')}
          actionLabel="Edit current weight"
        />
        <StatCard
          label="GOAL WEIGHT"
          value={profile.goalWeightKg === null ? '—' : formatWeight(profile.goalWeightKg, weightUnit)}
          unit={profile.goalWeightKg === null ? '' : weightUnit}
          change={profile.goalWeightKg === null ? 'Tap to set a target' : 'Tap to update target'}
          icon="goals"
          tone="mint"
          onClick={() => onEditWeight('goal')}
          actionLabel="Edit goal weight"
        />
        <StatCard
          label="GOAL PROGRESS"
          value={weightProgress === null ? '—' : `${weightProgress}%`}
          unit=""
          change={weightProgress === null ? 'Add current & goal weights' : 'Toward your target'}
          icon="sparkle"
          tone="orange"
          onClick={() => onEditWeight('goal')}
          actionLabel="Edit weight goal"
        />
        <StatCard
          label="ACTIVITY THIS WEEK"
          value={(weeklyMinutes / 60).toFixed(1)}
          unit="hrs"
          change="Logged this week"
          icon="run"
          tone="blue"
        />
        <StatCard
          label="CURRENT STREAK"
          value={String(currentStreak)}
          unit="days"
          change="Current active streak"
          icon="fire"
          tone="orange"
        />
      </section>

      <div className="home-health-grid">
        <NutritionSummaryCard
          logs={logs}
          date={todayDate}
          todayDate={todayDate}
          goalMode={profile.nutritionGoalMode}
          dailyTarget={profile.dailyCalorieTarget}
          onOpenGoals={() => onNavigate('Goals')}
        />
        <BmiSummaryCard profile={profile} onEditProfile={onEditProfile} />
      </div>

      <div className="dashboard-grid">
        <section className="panel activity-panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">KEEP YOUR RHYTHM</p>
              <h2>{activity.title}</h2>
            </div>
            <label className="period-select">
              <span className="visually-hidden">Activity time period</span>
              <select
                className="subtle-select"
                aria-label="Activity time period"
                value={activityPeriod}
                onChange={(event) => onActivityPeriodChange(event.target.value as ActivityPeriod)}
              >
                {Object.entries(activityPeriods).map(([period, data]) => (
                  <option key={period} value={period}>{data.label}</option>
                ))}
              </select>
              <Icon name="chevron" size={15} />
            </label>
          </div>
          <div className="chart-summary"><strong>{activity.summary}</strong><span>total movement</span><span className="positive-pill">{activity.change}</span></div>
          <div
            className="bar-chart"
            role="img"
            aria-label={`Activity minutes by ${activity.group} for ${activity.label.toLowerCase()}: ${activity.buckets.map((bucket) => `${bucket.label}, ${bucket.minutes} minutes`).join('; ')}`}
          >
            {activity.buckets.map((bucket, index) => (
              <div className="bar-column" key={`${activityPeriod}-${bucket.label}-${index}`}>
                <div className="bar-track">
                  <div
                    className={`bar-fill ${bucket.minutes === highestActivity ? 'bar-highlight' : ''}`}
                    style={{ height: `${Math.max(12, Math.round((bucket.minutes / highestActivity) * 100))}%` }}
                    title={`${bucket.minutes} active minutes`}
                  />
                </div>
                <span>{bucket.label}</span>
              </div>
            ))}
          </div>
          <div className="chart-caption"><span><span className="legend-dot" /> Active minutes</span><span>Goal: {activity.goal}</span></div>
        </section>

        <section className="panel goals-panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">ONE DAY AT A TIME</p>
              <h2>Your goals this period</h2>
            </div>
            <button className="round-arrow" type="button" aria-label="View all goals" onClick={() => onNavigate('Goals')}>
              <Icon name="arrow" size={17} />
            </button>
          </div>
          <div className="goal-progress-line">
            <div className="goal-track"><span style={{ width: `${goals.length ? (completedGoals / goals.length) * 100 : 0}%` }} /></div>
            <span>{completedGoals}/{goals.length}</span>
          </div>
          <div className="goal-list">
            {goals.map((goal) => (
              <button
                type="button"
                key={goal.id}
                className={`goal-row ${getGoalProgress(goal, goalCheckIns, todayDate).count >= goal.targetCount ? 'goal-complete' : ''}`}
                onClick={() => onNavigate('Diary')}
              >
                <span className="goal-check">{getGoalProgress(goal, goalCheckIns, todayDate).count >= goal.targetCount && <Icon name="check" size={14} />}</span>
                <span className="goal-text"><strong>{goal.label}</strong><small>{getGoalProgress(goal, goalCheckIns, todayDate).count}/{goal.targetCount} check-ins · {goal.cadence}</small></span>
                <span className="goal-row-end"><Icon name="arrow" size={15} /></span>
              </button>
            ))}
          </div>
        </section>
      </div>

      <div className="bottom-grid">
        <section className="panel recent-panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">LITTLE THINGS ADD UP</p>
              <h2>Recent activity</h2>
            </div>
            <button className="text-button" type="button" onClick={() => onNavigate('Diary')}>
              Open diary <Icon name="arrow" size={15} />
            </button>
          </div>
          {logs.slice(0, 2).map((log) => (
            <div className="recent-row" key={log.id}>
              <span className={`log-icon ${log.kind === 'Cardio' ? 'icon-blue' : log.kind === 'Nutrition' ? 'icon-green' : log.kind === 'Recovery' ? 'icon-pink' : 'icon-purple'}`}>
                <Icon name={kindIcons[log.kind]} size={18} />
              </span>
              <span className="recent-copy"><strong>{log.name}</strong><small>{log.detail} · {log.time}</small></span>
              <span className="recent-tag">{log.kind.toUpperCase()}</span>
            </div>
          ))}
          {logs.length === 0 && <p className="empty-search">Your recent logs will show here.</p>}
        </section>
        <section className="achievement-card">
          <div className="achievement-topline"><span><Icon name="sparkle" size={15} /> UP NEXT</span><span>{awardCount} / {awardTotal} unlocked</span></div>
          {nextAward ? (
            <>
              <Image className="achievement-card-art" src={nextAward.image} alt="" width={80} height={110} />
              <p className="eyebrow">YOUR NEXT AWARD</p>
              <h2>{nextAward.title}</h2>
              <p>{nextAward.detail}.</p>
              <div className="achievement-track"><span style={{ width: `${Math.min(100, nextAward.progress / nextAward.target * 100)}%` }} /></div>
              <span className="achievement-caption">
                {nextAwardRemaining} {nextAwardRemaining === 1 ? nextAward.unit.replace(/s$/, '') : nextAward.unit} to go
              </span>
            </>
          ) : (
            <>
              <Image className="achievement-card-art" src="/awards/mm-sisyphus-award.webp" alt="" width={80} height={110} />
              <p className="eyebrow">YOUR AWARD COLLECTION</p>
              <h2>Every award unlocked</h2>
              <p>You have earned every award in your collection. Keep logging to build your history.</p>
            </>
          )}
          <button type="button" className="achievement-view-all" onClick={() => onNavigate('Goals')}>
            View award gallery <Icon name="arrow" size={14} />
          </button>
        </section>
      </div>
    </>
  );
}

function BmiSummaryCard({
  profile,
  onEditProfile,
}: {
  profile: UserProfile;
  onEditProfile: () => void;
}) {
  const assessment = getBmiAssessment(profile.currentWeightKg, profile.heightCm);

  return (
    <section className="panel bmi-summary-card" aria-label="BMI estimate">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">BODY COMPOSITION SNAPSHOT</p>
          <h2>Estimated BMI</h2>
        </div>
        {assessment && <strong className="bmi-value">{assessment.value}</strong>}
      </div>
      {assessment ? (
        <p className="bmi-category">{assessment.category}</p>
      ) : (
        <p className="bmi-category">Add your current weight and height to see an estimate.</p>
      )}
      <p className="bmi-note">
        For adults only: BMI is a screening estimate, not a diagnosis. It cannot distinguish muscle from fat and may overestimate for muscular builds; people under 20 need age-specific interpretation. Use body-measurement trends for more context.
      </p>
      <button type="button" className="text-button" onClick={onEditProfile}>Update height or weight</button>
    </section>
  );
}

function StatCard({
  label,
  value,
  unit,
  change,
  icon,
  tone,
  onClick,
  actionLabel,
}: {
  label: string;
  value: string;
  unit: string;
  change: string;
  icon: IconName;
  tone: string;
  onClick?: () => void;
  actionLabel?: string;
}) {
  const content = (
    <>
      <div className="stat-top"><span className="eyebrow">{label}</span><span className={`stat-icon ${tone}`}><Icon name={icon} size={17} /></span></div>
      <div className="stat-value">{value}<span>{unit}</span></div>
      <p className="stat-change">{change}</p>
    </>
  );

  if (onClick) {
    return (
      <button
        className="stat-card stat-card-button"
        type="button"
        aria-label={actionLabel ?? `${label.toLowerCase()}: ${value} ${unit}`}
        onClick={onClick}
      >
        {content}
      </button>
    );
  }

  return <article className="stat-card">{content}</article>;
}

function WeightModal({
  value,
  goalValue,
  unit,
  initialFocus,
  error,
  onCurrentValueChange,
  onGoalValueChange,
  onUnitChange,
  onClose,
  onSubmit,
}: {
  value: string;
  goalValue: string;
  unit: WeightUnit;
  initialFocus: WeightDraftField;
  error: string;
  onCurrentValueChange: (value: string) => void;
  onGoalValueChange: (value: string) => void;
  onUnitChange: (unit: WeightUnit) => void;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const dialogRef = useDialogFocus<HTMLElement>();

  return (
    <div className="weight-modal-layer">
      <div className="weight-modal-backdrop" />
      <section
        ref={dialogRef}
        className="weight-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="weight-modal-title"
        aria-describedby="weight-modal-description"
        tabIndex={-1}
        onKeyDown={(event) => {
          handleDialogKeyDown(event, onClose);
        }}
      >
        <div className="weight-modal-heading">
          <div>
            <p className="eyebrow">CURRENT & GOAL WEIGHT</p>
            <h2 id="weight-modal-title">Update your weights</h2>
          </div>
          <button type="button" className="icon-button" aria-label="Close weight editor" onClick={onClose}>
            <Icon name="close" size={17} />
          </button>
        </div>
        <form onSubmit={onSubmit}>
          <div className="weight-unit-row">
            <label className="weight-field-label" htmlFor="weight-unit">Units</label>
            <select
              id="weight-unit"
              value={unit}
              onChange={(event) => onUnitChange(event.target.value as WeightUnit)}
            >
              <option value="kg">kg</option>
              <option value="lb">lb</option>
            </select>
          </div>
          <div className="weight-modal-fields">
            <label className="weight-field-label" htmlFor="weight-value">
              Current weight ({unit})
              <input
                className="weight-modal-input"
                id="weight-value"
                type="number"
                inputMode="decimal"
                min="0.1"
                step="0.1"
                value={value}
                onChange={(event) => onCurrentValueChange(event.target.value)}
                autoFocus={initialFocus === 'current'}
              />
            </label>
            <label className="weight-field-label" htmlFor="goal-weight-value">
              Goal weight ({unit})
              <input
                className="weight-modal-input"
                id="goal-weight-value"
                type="number"
                inputMode="decimal"
                min="0.1"
                step="0.1"
                value={goalValue}
                onChange={(event) => onGoalValueChange(event.target.value)}
                autoFocus={initialFocus === 'goal'}
              />
            </label>
          </div>
          <p className="weight-modal-note" id="weight-modal-description">Leave a field blank to keep that weight unchanged. Changing units converts both values.</p>
          {error && <p className="weight-modal-error" role="alert">{error}</p>}
          <div className="weight-modal-actions">
            <button type="button" className="secondary-button" onClick={onClose}>Cancel</button>
            <button type="submit" className="primary-button">Save changes</button>
          </div>
        </form>
      </section>
    </div>
  );
}

function NutritionGoalPanel({
  profile,
  onSave,
}: {
  profile: UserProfile;
  onSave: (mode: NutritionGoalMode | null, dailyCalorieTarget: number | null) => Promise<void>;
}) {
  const [mode, setMode] = useState<NutritionGoalMode | ''>(profile.nutritionGoalMode ?? '');
  const [targetDraft, setTargetDraft] = useState(profile.dailyCalorieTarget?.toString() ?? '');
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const shouldFocusSummary = useRef(false);
  const summaryRef = useRef<HTMLDivElement>(null);
  const hasSavedSettings = profile.nutritionGoalMode !== null || profile.dailyCalorieTarget !== null;

  useEffect(() => {
    if (!editing && shouldFocusSummary.current) {
      summaryRef.current?.focus();
      shouldFocusSummary.current = false;
    }
  }, [editing]);

  function startEditing() {
    setMode(profile.nutritionGoalMode ?? '');
    setTargetDraft(profile.dailyCalorieTarget?.toString() ?? '');
    setError('');
    setEditing(true);
  }

  function cancelEditing() {
    setMode(profile.nutritionGoalMode ?? '');
    setTargetDraft(profile.dailyCalorieTarget?.toString() ?? '');
    setError('');
    setEditing(false);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    const targetValue = targetDraft.trim() ? Number(targetDraft) : null;
    if (
      targetValue !== null
      && (!Number.isInteger(targetValue) || targetValue < 1 || targetValue > 10000)
    ) {
      setError('Enter a whole-number target from 1 to 10,000 kcal, or leave it blank.');
      return;
    }

    setSaving(true);
    try {
      await onSave(mode || null, targetValue);
      shouldFocusSummary.current = true;
      setEditing(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The nutrition goal could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="panel nutrition-goal-panel">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">NUTRITION DIRECTION</p>
          <h2>{editing ? hasSavedSettings ? 'Edit your focus' : 'Choose your focus' : 'Nutrition focus'}</h2>
        </div>
      </div>
      {editing ? (
        <>
          <p className="nutrition-goal-intro">
            Choose cutting, maintaining, or bulking and set a daily calorie target if you want one.
            Targets are user-defined; the app does not prescribe or calculate calorie needs.
          </p>
          <form className="nutrition-goal-form" onSubmit={(event) => void submit(event)}>
            <label className="diary-field">
              Nutrition focus
              <select value={mode} onChange={(event) => setMode(event.target.value as NutritionGoalMode | '')}>
                <option value="">No focus selected</option>
                <option value="cut">Cut · fat loss</option>
                <option value="maintain">Maintain</option>
                <option value="bulk">Bulk · muscle gain</option>
              </select>
            </label>
            <label className="diary-field">
              Daily calorie target (optional)
              <input
                type="number"
                min="1"
                max="10000"
                step="1"
                inputMode="numeric"
                value={targetDraft}
                onChange={(event) => setTargetDraft(event.target.value)}
                placeholder="Set your own target"
              />
            </label>
            <div className="nutrition-goal-form-actions">
              <button type="button" className="secondary-button" disabled={saving} onClick={cancelEditing}>
                Cancel
              </button>
              <button className="primary-button" type="submit" disabled={saving}>
                {saving ? 'Saving…' : hasSavedSettings ? 'Save changes' : 'Save nutrition goal'}
              </button>
            </div>
          </form>
          {error && <p className="account-form-error" role="alert">{error}</p>}
        </>
      ) : (
        <div
          ref={summaryRef}
          className="nutrition-goal-saved-state"
          tabIndex={-1}
          role="group"
          aria-label={hasSavedSettings ? 'Saved nutrition setup' : 'Nutrition setup not set'}
        >
          <div className="nutrition-goal-saved-copy">
            <p className="eyebrow">{hasSavedSettings ? 'SAVED SETUP' : 'NO SETUP SAVED'}</p>
            <strong>
              {profile.nutritionGoalMode
                ? nutritionGoalModeLabels[profile.nutritionGoalMode]
                : 'No focus selected'}
            </strong>
            <span>
              {profile.dailyCalorieTarget !== null
                ? `${profile.dailyCalorieTarget.toLocaleString()} kcal daily target`
                : 'No daily calorie target set'}
            </span>
          </div>
          <button type="button" className="secondary-button" onClick={startEditing}>
            {hasSavedSettings ? 'Edit nutrition goals' : 'Choose a focus'}
          </button>
        </div>
      )}
      <p className="nutrition-estimate-note">Food and macro values are estimates, not medical advice.</p>
    </section>
  );
}

function GoalsView({
  goals,
  logs,
  goalCheckIns,
  awards,
  todayDate,
  profile,
  weightUnit,
  onToggleGoalCheckIn,
  onAddGoal,
  onEditProfile,
  onSaveNutritionGoal,
}: {
  goals: FitnessGoal[];
  logs: FitnessLog[];
  goalCheckIns: GoalCheckIn[];
  awards: FitnessAward[];
  todayDate: string;
  profile: UserProfile;
  weightUnit: WeightUnit;
  onToggleGoalCheckIn: (goalId: string, date: string) => Promise<void>;
  onAddGoal: (label: string, cadence: FitnessGoal['cadence'], targetCount: number) => Promise<void>;
  onEditProfile: () => void;
  onSaveNutritionGoal: (mode: NutritionGoalMode | null, dailyCalorieTarget: number | null) => Promise<void>;
}) {
  const [addingGoal, setAddingGoal] = useState(false);
  const [goalName, setGoalName] = useState('');
  const [goalTarget, setGoalTarget] = useState('3');
  const [goalCadence, setGoalCadence] = useState<FitnessGoal['cadence']>('week');
  const [notice, setNotice] = useState('');
  const completed = goals.filter((goal) => getGoalProgress(goal, goalCheckIns, todayDate).count >= goal.targetCount).length;
  const weightProgress = getWeightGoalProgress(profile);
  const records = new Map<string, { weightKg: number; reps: number; date: string }>();

  logs.forEach((log) => {
    if (!log.exercise) return;
    log.exercise.sets.forEach((set) => {
      const current = records.get(log.name) ?? { weightKg: 0, reps: 0, date: log.date ?? '' };
      if (typeof set.weight === 'number' && set.weight > 0) {
        const weightKgValue = set.weightUnit === 'lb' ? convertWeight(set.weight, 'lb', 'kg') : set.weight;
        if (weightKgValue > current.weightKg) {
          current.weightKg = weightKgValue;
          current.date = log.date ?? current.date;
        }
      }
      if (typeof set.reps === 'number') current.reps = Math.max(current.reps, set.reps);
      records.set(log.name, current);
    });
  });
  const recordList = [...records.entries()]
    .filter(([, record]) => record.weightKg > 0 || record.reps > 0)
    .sort((left, right) => right[1].weightKg - left[1].weightKg)
    .slice(0, 5);
  async function submitGoal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const label = goalName.trim();
    const targetCount = Number(goalTarget);
    if (!label || !Number.isInteger(targetCount) || targetCount < 1 || targetCount > 366) return;
    setNotice('');
    try {
      await onAddGoal(label, goalCadence, targetCount);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'The goal could not be saved.');
      return;
    }
    setGoalName('');
    setGoalTarget('3');
    setAddingGoal(false);
  }

  return (
    <>
      <PageTitle eyebrow="PROGRESS WITHOUT PRESSURE" title="Your goals" subtitle="Choose a rhythm that fits your life, and count each step toward it." />
      <section className="goals-hero panel">
        <div className="goals-hero-copy"><p className="eyebrow">CURRENT PERIOD</p><h2>{goals.length ? `${completed} of ${goals.length} goals on target` : 'Start with one small intention'}</h2><p>Check in as you go. Progress stays attached to the week, month, or year you chose.</p></div>
        <div className="goals-score"><strong>{completed}<span>/{goals.length}</span></strong><small>GOALS ON TARGET</small></div>
      </section>
      <section className="panel weight-goal-panel">
        <div className="panel-heading">
          <div><p className="eyebrow">WEIGHT JOURNEY</p><h2>Current weight to goal</h2></div>
          <button type="button" className="secondary-button" onClick={onEditProfile}>Edit stats</button>
        </div>
        {profile.currentWeightKg !== null && profile.goalWeightKg !== null ? (
          <>
            <div className="weight-goal-values">
              <span><small>CURRENT</small><strong>{formatWeight(profile.currentWeightKg, weightUnit)} {weightUnit}</strong></span>
              <span className="weight-goal-arrow"><Icon name="arrow" size={18} /></span>
              <span><small>GOAL</small><strong>{formatWeight(profile.goalWeightKg, weightUnit)} {weightUnit}</strong></span>
              <b>{weightProgress ?? 0}%</b>
            </div>
            <div className="weight-goal-track"><span style={{ width: `${weightProgress ?? 0}%` }} /></div>
          </>
        ) : <p className="weight-goal-empty">Add your current weight and a goal weight in profile settings to see progress here.</p>}
      </section>
      <NutritionGoalPanel profile={profile} onSave={onSaveNutritionGoal} />
      <section className="panel all-goals-panel">
        <div className="panel-heading"><div><p className="eyebrow">WEEKLY, MONTHLY & YEARLY</p><h2>Goals you can check in on</h2></div><button className="subtle-select" type="button" onClick={() => setAddingGoal((open) => !open)}><Icon name="plus" size={15} /> Add a goal</button></div>
        {addingGoal && (
          <form className="goal-create-form" onSubmit={submitGoal}>
            <label>Goal<input value={goalName} onChange={(event) => setGoalName(event.target.value)} placeholder="e.g. Stretch after work" required /></label>
            <label>Check-ins per period<input type="number" min="1" max="366" value={goalTarget} onChange={(event) => setGoalTarget(event.target.value)} required /></label>
            <label>Period<select value={goalCadence} onChange={(event) => setGoalCadence(event.target.value as FitnessGoal['cadence'])}><option value="week">Week</option><option value="month">Month</option><option value="year">Year</option></select></label>
            <button className="primary-button" type="submit">Save goal</button>
          </form>
        )}
        {notice && <p className="account-form-error" role="alert">{notice}</p>}
        <div className="large-goal-list">
          {goals.map((goal, index) => (
            <GoalProgressRow
              key={goal.id}
              goal={goal}
              number={index + 1}
              date={todayDate}
              checkIns={goalCheckIns}
              onToggle={onToggleGoalCheckIn}
              onError={setNotice}
            />
          ))}
          {goals.length === 0 && <p className="empty-search">Add a goal to start tracking progress here.</p>}
        </div>
      </section>
      <div className="goals-detail-grid">
        <section className="panel records-panel">
          <div className="panel-heading"><div><p className="eyebrow">FROM YOUR LOGS</p><h2>Personal bests & records</h2></div></div>
          {recordList.length > 0 ? recordList.map(([name, record]) => (
            <article className="record-row" key={name}>
              <span className="stat-icon blue"><Icon name="dumbbell" size={16} /></span>
              <span><strong>{name}</strong><small>{record.date || 'Date not recorded'}</small></span>
              <b>{record.weightKg > 0 ? `${formatWeight(record.weightKg, weightUnit)} ${weightUnit}` : `${record.reps} reps`}</b>
            </article>
          )) : <p className="empty-search">Exercise records will appear here as you log sets with weight or reps.</p>}
        </section>
        <BmiSummaryCard profile={profile} onEditProfile={onEditProfile} />
      </div>
      <section className="panel awards-gallery-panel">
        <div className="panel-heading">
          <div><p className="eyebrow">A LITTLE PROGRESS, REMEMBERED</p><h2>Your award gallery</h2></div>
          <span className="award-gallery-count">{awards.filter((award) => award.progress >= award.target).length} / {awards.length} unlocked</span>
        </div>
        <div className="award-gallery-grid">
          {awards.map((award) => {
            const unlocked = award.progress >= award.target;
            const progress = Math.min(award.progress, award.target);
            return (
              <article className={`award-card ${unlocked ? 'award-unlocked' : ''}`} key={award.id}>
                <span className="award-artwork">
                  <Image src={award.image} alt={award.title} width={400} height={400} unoptimized />
                  {unlocked && <span className="award-unlocked-mark" aria-hidden="true"><Icon name="check" size={13} /></span>}
                </span>
                <strong>{award.title}</strong>
                <small>{unlocked ? 'Unlocked' : award.detail}</small>
                <span className="award-progress">{progress}/{award.target} {award.unit}</span>
                <span className="award-progress-track"><span style={{ width: `${progress / award.target * 100}%` }} /></span>
              </article>
            );
          })}
        </div>
      </section>
    </>
  );
}

function GoalProgressRow({
  goal,
  number,
  date,
  checkIns,
  onToggle,
  onError,
}: {
  goal: FitnessGoal;
  number: number;
  date: string;
  checkIns: GoalCheckIn[];
  onToggle: (goalId: string, date: string) => Promise<void>;
  onError: (message: string) => void;
}) {
  const progress = getGoalProgress(goal, checkIns, date);
  const percentage = Math.min(100, Math.round((progress.count / goal.targetCount) * 100));
  return (
    <article className={`goal-progress-row ${progress.count >= goal.targetCount ? 'goal-complete' : ''}`}>
      <span className={`goal-number ${progress.count >= goal.targetCount ? 'number-complete' : ''}`}>{String(number).padStart(2, '0')}</span>
      <div className="large-goal-copy">
        <strong>{goal.label}</strong>
        <small>{progress.count}/{goal.targetCount} check-ins this {goal.cadence}</small>
        <div className="goal-track"><span style={{ width: `${percentage}%` }} /></div>
      </div>
      <button
        type="button"
        className={`goal-check-button ${progress.checkedForDate ? 'goal-check-button-active' : ''}`}
        aria-label={`${progress.checkedForDate ? 'Undo' : 'Check in for'} ${goal.label} on ${date}`}
        onClick={() => {
          onError('');
          void onToggle(goal.id, date).catch((error: unknown) => onError(error instanceof Error ? error.message : 'Could not save this check-in.'));
        }}
      >
        {progress.checkedForDate ? <Icon name="check" size={15} /> : <Icon name="plus" size={15} />}
        <span>{progress.checkedForDate ? 'Checked in' : 'Check in today'}</span>
      </button>
    </article>
  );
}

function ArchiveView({
  logs,
  allLogs,
  search,
  today,
  todayDate,
  onSearchChange,
  kind,
  onKindChange,
  fromDate,
  toDate,
  onFromDateChange,
  onToDateChange,
  weightHistory,
  bodyMeasurements,
  weightUnit,
  unitSystem,
  dailyCalorieTarget,
  onAddBodyMeasurement,
  onDeleteLog,
  onEditLog,
}: {
  logs: FitnessLog[];
  allLogs: FitnessLog[];
  search: string;
  today: string;
  todayDate: string;
  onSearchChange: (value: string) => void;
  kind: LogKind | 'All';
  onKindChange: (kind: LogKind | 'All') => void;
  fromDate: string;
  toDate: string;
  onFromDateChange: (date: string) => void;
  onToDateChange: (date: string) => void;
  weightHistory: WeightMeasurement[];
  bodyMeasurements: BodyMeasurement[];
  weightUnit: WeightUnit;
  unitSystem: UserProfile['preferences']['unitSystem'];
  dailyCalorieTarget: number | null;
  onAddBodyMeasurement: (measurement: Omit<BodyMeasurement, 'id' | 'createdAt'>) => Promise<BodyMeasurement>;
  onDeleteLog: (entry: FitnessLog) => Promise<void>;
  onEditLog: (entry: FitnessLog) => void;
}) {
  const [period, setPeriod] = useState<ActivityPeriod | 'all'>('year');
  const [nutritionMetric, setNutritionMetric] = useState<NutritionMacroKey>('calories');
  const [bodyMetric, setBodyMetric] = useState<BodyMeasurementKey>('waistCm');
  const [deleteNotice, setDeleteNotice] = useState('');
  const currentMonthLogs = allLogs.filter((log) => log.date?.slice(0, 7) === todayDate.slice(0, 7));
  const daysLoggedThisMonth = new Set(currentMonthLogs.map((log) => log.date)).size;
  const activeMinutesThisMonth = currentMonthLogs.reduce(
    (total, log) => total + (log.activity?.durationMinutes ?? 0),
    0,
  );
  const longestActivityStreak = getLongestActivityStreak(allLogs);
  const activitySeries = getArchiveActivitySeries(allLogs, period, todayDate);
  const weightSeries = getArchiveWeightSeries(weightHistory, period, todayDate);
  const nutritionSeries = getArchiveNutritionSeries(allLogs, period, todayDate, nutritionMetric);
  const measurementSeries = getArchiveMeasurementSeries(bodyMeasurements, period, todayDate, bodyMetric);
  const selectedBodyMetric = bodyMeasurementMetrics.find((metric) => metric.key === bodyMetric) ?? bodyMeasurementMetrics[0];
  const nutritionMetricLabels: Record<NutritionMacroKey, string> = {
    calories: 'Calories',
    protein: 'Protein',
    carbs: 'Carbohydrates',
    fat: 'Fat',
    fiber: 'Fiber',
  };
  const nutritionUnit = nutritionMetric === 'calories' ? 'kcal/day' : 'g/day';
  const bodyMetricUnit = selectedBodyMetric.unit === 'length'
    ? unitSystem === 'imperial' ? 'in' : 'cm'
    : selectedBodyMetric.unit === 'weight' ? weightUnit : '%';
  const displayedMeasurementSeries = measurementSeries.map((point) => ({
    label: point.label,
    value: selectedBodyMetric.unit === 'length' && unitSystem === 'imperial'
      ? point.value / 2.54
      : selectedBodyMetric.unit === 'weight' && weightUnit === 'lb'
        ? convertWeight(point.value, 'kg', 'lb')
        : point.value,
  }));

  async function deleteLog(entry: FitnessLog) {
    await onDeleteLog(entry);
    setDeleteNotice(`${entry.name} and its saved details were deleted.`);
  }

  return (
    <>
      <PageTitle eyebrow="LOOK HOW FAR YOU'VE COME" title="Your archive" subtitle="Explore movement, nutrition, weight, and body-measurement trends." />
      {deleteNotice && <p className="inline-notice" role="status">{deleteNotice}</p>}
      <section className="archive-highlights">
        <article className="archive-highlight"><span className="stat-icon mint"><Icon name="diary" size={18} /></span><p className="eyebrow">DAYS LOGGED</p><strong>{daysLoggedThisMonth}</strong><small>this month</small></article>
        <article className="archive-highlight"><span className="stat-icon blue"><Icon name="run" size={18} /></span><p className="eyebrow">ACTIVE TIME</p><strong>{(activeMinutesThisMonth / 60).toFixed(1)}<span>h</span></strong><small>this month</small></article>
        <article className="archive-highlight"><span className="stat-icon orange"><Icon name="fire" size={18} /></span><p className="eyebrow">LONGEST STREAK</p><strong>{longestActivityStreak}</strong><small>days in a row</small></article>
      </section>
      <div className="archive-period-control">
        <span>VIEW TREND</span>
        {([
          ['week', 'Week'],
          ['month', 'Month'],
          ['year', 'Year'],
          ['all', 'All time'],
        ] as const).map(([value, label]) => (
          <button type="button" className={period === value ? 'period-active' : ''} key={value} onClick={() => setPeriod(value)} aria-pressed={period === value}>{label}</button>
        ))}
      </div>
      <div className="archive-chart-grid">
        <ArchiveChart
          title="Weight trend"
          subtitle="Recorded measurements"
          values={weightSeries.map((point) => ({
            label: point.label,
            value: weightUnit === 'kg' ? point.weightKg : convertWeight(point.weightKg, 'kg', 'lb'),
          }))}
          unit={weightUnit}
          emptyText="Log a weight measurement to start your trend."
        />
        <ArchiveChart
          title="Activity over time"
          subtitle="Logged active minutes"
          values={activitySeries}
          unit="min"
          emptyText="Activity minutes will appear as you log movement."
        />
        <ArchiveChart
          title="Nutrition trends"
          subtitle={period === 'year' || period === 'all' ? 'Monthly average on logged days' : 'Daily intake from logged meals'}
          values={nutritionSeries}
          unit={nutritionUnit}
          emptyText="Log meals with nutrition details to start this trend."
          targetValue={nutritionMetric === 'calories' ? dailyCalorieTarget ?? undefined : undefined}
          controls={(
            <label className="archive-chart-select">
              <span className="visually-hidden">Nutrition trend metric</span>
              <select value={nutritionMetric} onChange={(event) => setNutritionMetric(event.target.value as NutritionMacroKey)}>
                {Object.entries(nutritionMetricLabels).map(([key, label]) => (
                  <option key={key} value={key}>{label}</option>
                ))}
              </select>
            </label>
          )}
        />
        <ArchiveChart
          title="Body measurements"
          subtitle="Recorded over time"
          values={displayedMeasurementSeries}
          unit={bodyMetricUnit}
          emptyText="Record waist, lean mass, or another measurement to start this trend."
          controls={(
            <label className="archive-chart-select">
              <span className="visually-hidden">Body measurement trend</span>
              <select value={bodyMetric} onChange={(event) => setBodyMetric(event.target.value as BodyMeasurementKey)}>
                {bodyMeasurementMetrics.map((metric) => (
                  <option key={metric.key} value={metric.key}>{metric.label}</option>
                ))}
              </select>
            </label>
          )}
        />
      </div>
      <BodyMeasurementForm
        measurements={bodyMeasurements}
        todayDate={todayDate}
        unitSystem={unitSystem}
        weightUnit={weightUnit}
        onSave={onAddBodyMeasurement}
      />
      <section className="panel archive-panel">
        <div className="panel-heading archive-heading">
          <div><p className="eyebrow">YOUR HISTORY</p><h2>Find and edit entries</h2></div>
          <label className="archive-search"><Icon name="search" size={17} /><input value={search} onChange={(event) => onSearchChange(event.target.value)} placeholder="Search your logs" aria-label="Search archive entries" /></label>
        </div>
        <div className="archive-filters">
          <label>Type<select value={kind} onChange={(event) => onKindChange(event.target.value as LogKind | 'All')}><option>All</option><option>Nutrition</option><option>Cardio</option><option>Strength</option><option>Recovery</option></select></label>
          <label>From<input type="date" value={fromDate} onChange={(event) => onFromDateChange(event.target.value)} /></label>
          <label>To<input type="date" value={toDate} onChange={(event) => onToDateChange(event.target.value)} /></label>
          {(fromDate || toDate || kind !== 'All') && <button className="text-button" type="button" onClick={() => { onFromDateChange(''); onToDateChange(''); onKindChange('All'); }}>Clear filters</button>}
        </div>
        <div className="archive-date-heading"><span className="archive-date-dot" />{logs.length} MATCHING {logs.length === 1 ? 'ENTRY' : 'ENTRIES'} <span suppressHydrationWarning>{today.toUpperCase()}</span></div>
        <div className="diary-entries">
          {logs.length > 0 ? logs.map((log) => (
            <article className="diary-entry" key={log.id}>
              <span className={`log-icon ${log.kind === 'Cardio' ? 'icon-blue' : log.kind === 'Nutrition' ? 'icon-green' : log.kind === 'Recovery' ? 'icon-pink' : 'icon-purple'}`}><Icon name={kindIcons[log.kind]} size={18} /></span>
              <button type="button" className="entry-main archive-entry-button" onClick={() => onEditLog(log)}><strong>{log.name}</strong><span>{log.date ?? 'Date not recorded'} · {log.kind} · {log.detail}</span></button>
              <span className="entry-time"><Icon name="clock" size={14} />{log.time}</span>
              <div className="archive-entry-actions">
                <button type="button" className="secondary-button archive-edit-button" onClick={() => onEditLog(log)}>Edit</button>
                <DeleteEntryControl entryId={log.id} name={log.name} onDelete={() => deleteLog(log)} />
              </div>
            </article>
          )) : <p className="empty-search">No entries match that search. Try another word.</p>}
        </div>
        <p className="archive-load-more">Showing all matching entries</p>
      </section>
    </>
  );
}

function formatBodyMeasurementValue(
  value: number,
  metric: (typeof bodyMeasurementMetrics)[number],
  unitSystem: UserProfile['preferences']['unitSystem'],
  weightUnit: WeightUnit,
) {
  if (metric.unit === 'length') {
    const converted = unitSystem === 'imperial' ? value / 2.54 : value;
    return `${converted.toFixed(1)} ${unitSystem === 'imperial' ? 'in' : 'cm'}`;
  }
  if (metric.unit === 'weight') return `${formatWeight(value, weightUnit)} ${weightUnit}`;
  return `${value.toFixed(1)}%`;
}

function BodyMeasurementForm({
  measurements,
  todayDate,
  unitSystem,
  weightUnit,
  onSave,
}: {
  measurements: BodyMeasurement[];
  todayDate: string;
  unitSystem: UserProfile['preferences']['unitSystem'];
  weightUnit: WeightUnit;
  onSave: (measurement: Omit<BodyMeasurement, 'id' | 'createdAt'>) => Promise<BodyMeasurement>;
}) {
  type Draft = {
    date: string;
    waist: string;
    hip: string;
    chest: string;
    neck: string;
    upperArm: string;
    thigh: string;
    bodyFatPercent: string;
    leanMass: string;
  };
  const [draft, setDraft] = useState<Draft>({
    date: todayDate,
    waist: '',
    hip: '',
    chest: '',
    neck: '',
    upperArm: '',
    thigh: '',
    bodyFatPercent: '',
    leanMass: '',
  });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);

  function updateDraft(key: keyof Draft, value: string) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    const optionalValue = (value: string) => value.trim() ? Number(value) : null;
    const waist = optionalValue(draft.waist);
    const hip = optionalValue(draft.hip);
    const chest = optionalValue(draft.chest);
    const neck = optionalValue(draft.neck);
    const upperArm = optionalValue(draft.upperArm);
    const thigh = optionalValue(draft.thigh);
    const bodyFatPercent = optionalValue(draft.bodyFatPercent);
    const leanMass = optionalValue(draft.leanMass);
    const circumferenceValues = [waist, hip, chest, neck, upperArm, thigh];

    const measurementDate = draft.date || todayDate;
    if (!measurementDate || !/^\d{4}-\d{2}-\d{2}$/.test(measurementDate) || (todayDate && measurementDate > todayDate)) {
      setError('Choose a valid measurement date, no later than today.');
      return;
    }
    if (circumferenceValues.some((value) => value !== null && (!Number.isFinite(value) || value <= 0))) {
      setError('Measurements must be greater than zero.');
      return;
    }
    if (bodyFatPercent !== null && (!Number.isFinite(bodyFatPercent) || bodyFatPercent < 0 || bodyFatPercent > 100)) {
      setError('Body fat must be between 0 and 100 percent.');
      return;
    }
    if (leanMass !== null && (!Number.isFinite(leanMass) || leanMass <= 0)) {
      setError('Lean mass must be greater than zero.');
      return;
    }
    if ([...circumferenceValues, bodyFatPercent, leanMass].every((value) => value === null)) {
      setError('Enter at least one measurement to save.');
      return;
    }

    const toCentimeters = (value: number | null) => value === null
      ? undefined
      : unitSystem === 'imperial' ? value * 2.54 : value;
    const toKilograms = (value: number | null) => value === null
      ? undefined
      : weightUnit === 'lb' ? convertWeight(value, 'lb', 'kg') : value;
    const waistCm = toCentimeters(waist);
    const hipCm = toCentimeters(hip);
    const chestCm = toCentimeters(chest);
    const neckCm = toCentimeters(neck);
    const upperArmCm = toCentimeters(upperArm);
    const thighCm = toCentimeters(thigh);
    const leanMassKg = toKilograms(leanMass);

    setSaving(true);
    try {
      await onSave({
        date: measurementDate,
        ...(waistCm !== undefined ? { waistCm } : {}),
        ...(hipCm !== undefined ? { hipCm } : {}),
        ...(chestCm !== undefined ? { chestCm } : {}),
        ...(neckCm !== undefined ? { neckCm } : {}),
        ...(upperArmCm !== undefined ? { upperArmCm } : {}),
        ...(thighCm !== undefined ? { thighCm } : {}),
        ...(bodyFatPercent !== null ? { bodyFatPercent } : {}),
        ...(leanMassKg !== undefined ? { leanMassKg } : {}),
      });
      setDraft((current) => ({
        ...current,
        waist: '',
        hip: '',
        chest: '',
        neck: '',
        upperArm: '',
        thigh: '',
        bodyFatPercent: '',
        leanMass: '',
      }));
      setNotice('Body measurements saved.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The measurements could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  const recentMeasurements = [...measurements]
    .sort((left, right) => right.date.localeCompare(left.date) || right.createdAt.localeCompare(left.createdAt))
    .slice(0, 5);

  return (
    <section className="panel body-measurements-panel">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">TRACK MORE THAN WEIGHT</p>
          <h2>Body measurements</h2>
        </div>
      </div>
      <p className="body-measurement-note">
        Log only what you want to track. Lean mass and body-fat readings depend on the measurement method and are not direct muscle measurements.
      </p>
      <details className="body-measurement-details">
        <summary>Record measurements</summary>
        <form className="body-measurement-form" onSubmit={(event) => void submit(event)}>
          <label className="diary-field">
            Date
            <input type="date" value={draft.date || todayDate} max={todayDate || undefined} onChange={(event) => updateDraft('date', event.target.value)} required />
          </label>
          {([
            ['waist', `Waist (${unitSystem === 'imperial' ? 'in' : 'cm'})`],
            ['hip', `Hip (${unitSystem === 'imperial' ? 'in' : 'cm'})`],
            ['chest', `Chest (${unitSystem === 'imperial' ? 'in' : 'cm'})`],
            ['neck', `Neck (${unitSystem === 'imperial' ? 'in' : 'cm'})`],
            ['upperArm', `Upper arm (${unitSystem === 'imperial' ? 'in' : 'cm'})`],
            ['thigh', `Thigh (${unitSystem === 'imperial' ? 'in' : 'cm'})`],
            ['bodyFatPercent', 'Body fat (%)'],
            ['leanMass', `Lean mass (${weightUnit})`],
          ] as const).map(([key, label]) => (
            <label className="diary-field" key={key}>
              {label}
              <input
                type="number"
                min={key === 'bodyFatPercent' ? '0' : '0.1'}
                max={key === 'bodyFatPercent' ? '100' : undefined}
                step="any"
                inputMode="decimal"
                value={draft[key]}
                onChange={(event) => updateDraft(key, event.target.value)}
              />
            </label>
          ))}
          {error && <p className="account-form-error" role="alert">{error}</p>}
          {notice && <p className="account-form-message" role="status">{notice}</p>}
          <button type="submit" className="primary-button" disabled={saving}>{saving ? 'Saving…' : 'Save measurements'}</button>
        </form>
      </details>
      <div className="body-measurement-history" aria-label="Recent body measurements">
        {recentMeasurements.length > 0 ? recentMeasurements.map((measurement) => (
          <article className="body-measurement-row" key={measurement.id}>
            <strong>{measurement.date}</strong>
            <div>
              {bodyMeasurementMetrics.map((metric) => {
                const value = measurement[metric.key];
                return typeof value === 'number'
                  ? <span key={metric.key}>{metric.label}: {formatBodyMeasurementValue(value, metric, unitSystem, weightUnit)}</span>
                  : null;
              })}
            </div>
          </article>
        )) : <p className="empty-search">Your saved measurements will appear here.</p>}
      </div>
    </section>
  );
}

function getArchiveActivitySeries(logs: FitnessLog[], period: ActivityPeriod | 'all', todayDate: string) {
  const today = new Date(`${todayDate}T12:00:00`);
  const hasActivity = logs.some((log) => {
    if ((log.activity?.durationMinutes ?? 0) <= 0 || !log.date) return false;
    if (period === 'all') return true;
    const loggedDate = new Date(`${log.date}T12:00:00`);
    if (Number.isNaN(today.getTime()) || Number.isNaN(loggedDate.getTime())) return false;
    if (period === 'year') return loggedDate.getFullYear() === today.getFullYear();
    if (period === 'month') return log.date.slice(0, 7) === todayDate.slice(0, 7);
    const start = new Date(today);
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    const end = new Date(start);
    end.setDate(end.getDate() + 6);
    return log.date >= localDateKey(start) && log.date <= localDateKey(end);
  });
  if (!hasActivity) return [];
  if (period !== 'all') {
    return getActivityPeriodData(period, logs, todayDate).buckets.map((bucket) => ({
      label: bucket.label,
      value: bucket.minutes,
    }));
  }
  const totals = new Map<string, number>();
  logs.forEach((log) => {
    if (!log.date || typeof log.activity?.durationMinutes !== 'number') return;
    const month = log.date.slice(0, 7);
    totals.set(month, (totals.get(month) ?? 0) + log.activity.durationMinutes);
  });
  return [...totals.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([month, value]) => ({
    label: new Intl.DateTimeFormat('en', { month: 'short', year: '2-digit' }).format(new Date(`${month}-15T12:00:00`)),
    value,
  }));
}

function getArchiveWeightSeries(history: WeightMeasurement[], period: ActivityPeriod | 'all', todayDate: string) {
  const today = new Date(`${todayDate}T12:00:00`);
  if (Number.isNaN(today.getTime())) return [];
  let startDate: string | null = null;
  if (period === 'week') {
    const start = new Date(today);
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    startDate = localDateKey(start);
  } else if (period === 'month') {
    startDate = `${todayDate.slice(0, 7)}-01`;
  } else if (period === 'year') {
    startDate = `${today.getFullYear()}-01-01`;
  }
  const relevant = history.filter((item) => item.date <= todayDate && (!startDate || item.date >= startDate));
  const latestByDay = new Map<string, WeightMeasurement>();
  relevant.forEach((item) => {
    const current = latestByDay.get(item.date);
    if (!current || item.createdAt >= current.createdAt) latestByDay.set(item.date, item);
  });
  return [...latestByDay.values()].sort((left, right) => left.date.localeCompare(right.date)).map((item) => ({
    label: new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(new Date(`${item.date}T12:00:00`)),
    weightKg: item.weightKg,
  }));
}

function getArchiveDateStart(period: ActivityPeriod | 'all', todayDate: string) {
  if (period === 'all') return null;
  const today = new Date(`${todayDate}T12:00:00`);
  if (Number.isNaN(today.getTime())) return null;
  if (period === 'week') {
    today.setDate(today.getDate() - ((today.getDay() + 6) % 7));
    return localDateKey(today);
  }
  if (period === 'month') return `${todayDate.slice(0, 7)}-01`;
  return `${today.getFullYear()}-01-01`;
}

function getArchiveNutritionSeries(
  logs: FitnessLog[],
  period: ActivityPeriod | 'all',
  todayDate: string,
  metric: NutritionMacroKey,
) {
  if (Number.isNaN(new Date(`${todayDate}T12:00:00`).getTime())) return [];
  const startDate = getArchiveDateStart(period, todayDate);
  const totalsByDay = new Map<string, number>();

  logs.forEach((log) => {
    if (!log.date || log.date > todayDate || (startDate && log.date < startDate)) return;
    const value = getNutritionMacroValue(log, metric);
    if (value === undefined) return;
    totalsByDay.set(log.date, (totalsByDay.get(log.date) ?? 0) + value);
  });

  const days = [...totalsByDay.entries()].sort(([left], [right]) => left.localeCompare(right));
  if (period !== 'year' && period !== 'all') {
    return days.map(([date, value]) => ({
      label: period === 'week'
        ? new Intl.DateTimeFormat('en', { weekday: 'short' }).format(new Date(`${date}T12:00:00`))
        : new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(new Date(`${date}T12:00:00`)),
      value,
    }));
  }

  const totalsByMonth = new Map<string, { total: number; days: number }>();
  days.forEach(([date, value]) => {
    const month = date.slice(0, 7);
    const current = totalsByMonth.get(month) ?? { total: 0, days: 0 };
    current.total += value;
    current.days += 1;
    totalsByMonth.set(month, current);
  });
  return [...totalsByMonth.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([month, data]) => ({
    label: new Intl.DateTimeFormat('en', { month: 'short', year: '2-digit' }).format(new Date(`${month}-15T12:00:00`)),
    value: data.total / data.days,
  }));
}

function getArchiveMeasurementSeries(
  measurements: BodyMeasurement[],
  period: ActivityPeriod | 'all',
  todayDate: string,
  metric: BodyMeasurementKey,
) {
  if (Number.isNaN(new Date(`${todayDate}T12:00:00`).getTime())) return [];
  const startDate = getArchiveDateStart(period, todayDate);
  const latestByDay = new Map<string, { value: number; createdAt: string }>();

  measurements.forEach((measurement) => {
    const value = measurement[metric];
    if (
      typeof value !== 'number'
      || measurement.date > todayDate
      || (startDate && measurement.date < startDate)
    ) return;
    const current = latestByDay.get(measurement.date);
    if (!current || measurement.createdAt >= current.createdAt) {
      latestByDay.set(measurement.date, { value, createdAt: measurement.createdAt });
    }
  });

  return [...latestByDay.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([date, item]) => ({
    label: period === 'all'
      ? new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: '2-digit' }).format(new Date(`${date}T12:00:00`))
      : new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(new Date(`${date}T12:00:00`)),
    value: item.value,
  }));
}

function ArchiveChart({
  title,
  subtitle,
  values,
  unit,
  emptyText,
  controls,
  targetValue,
}: {
  title: string;
  subtitle: string;
  values: { label: string; value: number }[];
  unit: string;
  emptyText: string;
  controls?: ReactNode;
  targetValue?: number;
}) {
  const width = 620;
  const height = 190;
  const padding = 22;
  const numbers = values.map((point) => point.value);
  const allNumbers = targetValue === undefined ? numbers : [...numbers, targetValue];
  const minimum = allNumbers.length ? Math.min(...allNumbers) : 0;
  const maximum = allNumbers.length ? Math.max(...allNumbers) : 0;
  const range = maximum - minimum || Math.max(maximum * 0.1, 1);
  const getY = (value: number) => height - padding - ((value - minimum) / range) * (height - padding * 2);
  const plotted = values.map((point, index) => ({
    ...point,
    x: values.length === 1 ? width / 2 : padding + index * (width - padding * 2) / (values.length - 1),
    y: getY(point.value),
  }));
  const path = plotted.map((point) => `${point.x},${point.y}`).join(' ');

  return (
    <section className="panel archive-chart-panel">
      <div className="panel-heading">
        <div><p className="eyebrow">{subtitle}</p><h2>{title}</h2></div>
        {controls}
      </div>
      {values.length > 0 ? (
        <>
          <div className="archive-chart-summary"><strong>{values[values.length - 1].value.toFixed(1)} <small>{unit}</small></strong><span>latest point</span></div>
          <svg
            className="archive-line-chart"
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label={`${title} chart: ${values.map((point) => `${point.label}, ${point.value.toFixed(1)} ${unit}`).join('; ')}${targetValue === undefined ? '' : `; current daily target ${targetValue} ${unit}`}`}
          >
            <line x1={padding} y1={height - padding} x2={width - padding} y2={height - padding} />
            {targetValue !== undefined && (
              <line className="archive-target-line" x1={padding} y1={getY(targetValue)} x2={width - padding} y2={getY(targetValue)}>
                <title>Current daily target: {targetValue} {unit}</title>
              </line>
            )}
            {plotted.length > 1 && <polyline points={path} />}
            {plotted.map((point) => <circle key={`${point.label}-${point.x}`} cx={point.x} cy={point.y} r="4"><title>{point.label}: {point.value.toFixed(1)} {unit}</title></circle>)}
          </svg>
          <div className="archive-chart-labels"><span>{values[0].label}</span><span>{values[values.length - 1].label}</span></div>
          {targetValue !== undefined && <p className="archive-chart-reference">Dashed line: current daily target</p>}
        </>
      ) : <p className="chart-empty-state">{emptyText}</p>}
    </section>
  );
}

function ConfettiCelebration({ message }: { message: string }) {
  const colors = ['var(--lime)', '#8bd8cb', '#91b8ff', '#ffd083', '#f1a4c7'];
  return (
    <div className="confetti-celebration" role="status" aria-live="polite">
      <div className="confetti-backdrop" />
      <section className="confetti-card">
        <div className="confetti-pieces" aria-hidden="true">
          {Array.from({ length: 28 }, (_, index) => (
            <i
              key={index}
              style={{
                left: `${(index * 37) % 100}%`,
                animationDelay: `${(index % 9) * 0.07}s`,
                backgroundColor: colors[index % colors.length],
              }}
            />
          ))}
        </div>
        <span className="nudge-icon"><Icon name="sparkle" size={20} /></span>
        <p className="eyebrow">MILESTONE REACHED</p>
        <h2>{message}</h2>
        <p>Every check-in counted. Take a moment to enjoy this win.</p>
      </section>
    </div>
  );
}

function PageTitle({
  eyebrow,
  title,
  subtitle,
}: {
  eyebrow: string;
  title: string;
  subtitle: string;
}) {
  return (
    <div className="page-heading simple-heading">
      <div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p className="heading-subtitle">{subtitle}</p></div>
    </div>
  );
}
