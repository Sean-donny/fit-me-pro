import type { FitnessGoal, FitnessLog } from '../types/fitness';

export const initialLogs: FitnessLog[] = [
  {
    id: 'log-1',
    name: 'Upper body strength',
    kind: 'Strength',
    detail: '45 min · 6 exercises',
    time: '8:24 AM',
  },
  {
    id: 'log-2',
    name: 'Morning walk',
    kind: 'Cardio',
    detail: '2.4 km · 28 min',
    time: '7:10 AM',
  },
  {
    id: 'log-3',
    name: 'Greek yogurt & berries',
    kind: 'Nutrition',
    detail: 'Breakfast · 320 kcal',
    time: '7:42 AM',
  },
];

export const initialGoals: FitnessGoal[] = [
  {
    id: 'goal-1',
    label: 'Move your body',
    detail: '4 days a week',
    cadence: 'week',
    targetCount: 4,
    complete: true,
  },
  {
    id: 'goal-2',
    label: 'Strength sessions',
    detail: '3 this week',
    cadence: 'week',
    targetCount: 3,
    complete: true,
  },
  {
    id: 'goal-3',
    label: 'Take a proper rest',
    detail: '1 recovery day',
    cadence: 'week',
    targetCount: 1,
    complete: false,
  },
];
