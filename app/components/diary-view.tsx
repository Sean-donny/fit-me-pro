'use client';

import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import type {
  ActivityLogDetails,
  ActivityMetric,
  DiaryNote,
  ExerciseLogDetails,
  ExerciseSet,
  FitnessGoal,
  FitnessLog,
  FitnessLogSnapshot,
  GoalCheckIn,
  LogKind,
  NutritionIngredientLog,
  NutritionGoalMode,
  NutritionItemType,
  NutritionLogDetails,
  NutritionMacros,
  UserIngredient,
} from '../types/fitness';
import {
  activityTemplates,
  exerciseTemplates,
  rankNutritionSuggestions,
  searchTokens,
  type IngredientDefinition,
  type RecipeTemplate,
} from '../utils/diary-suggestions';
import { getGoalProgress } from '../utils/fitness-progress';
import { getDailyNutritionTotals } from '../utils/health-metrics';
import { Icon, type IconName } from './app-icon';
import NutritionSummaryCard from './nutrition-summary';
import DeleteEntryControl from './delete-entry-control';

type DiarySection = 'nutrition' | 'activity' | 'exercise' | 'goals' | 'notes';
type NutritionMode = 'name' | 'ingredients' | 'manual';
type WeightUnit = 'kg' | 'lb';
type LogDraft = Omit<FitnessLogSnapshot, 'id' | 'createdAt' | 'date'>;
type IngredientRow = {
  key: string;
  ingredientId: string;
  name: string;
  variant: string;
  amount: string;
};
type MacroFields = {
  calories: string;
  protein: string;
  carbs: string;
  fat: string;
  fiber: string;
};
type SetDraft = {
  id: string;
  setType: ExerciseSet['setType'];
  reps: string;
  repRange: string;
  weight: string;
  weightUnit: WeightUnit;
  justBar: boolean;
  restSeconds: string;
  toFailure: boolean;
  feel: string;
  rir: string;
  spotter: boolean;
};

const emptyMacros: MacroFields = {
  calories: '',
  protein: '',
  carbs: '',
  fat: '',
  fiber: '',
};

const notePrompts = [
  'What felt surprisingly easy today?',
  'What would your future self thank you for?',
  'A small win counts. What was yours?',
  'How did your energy change through the day?',
  'What did your body ask for today?',
];

function optionalNumber(value: string) {
  if (!value.trim()) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function parseMacros(fields: MacroFields): NutritionMacros | undefined {
  const macros: NutritionMacros = {
    ...(optionalNumber(fields.calories) !== undefined ? { calories: optionalNumber(fields.calories) } : {}),
    ...(optionalNumber(fields.protein) !== undefined ? { protein: optionalNumber(fields.protein) } : {}),
    ...(optionalNumber(fields.carbs) !== undefined ? { carbs: optionalNumber(fields.carbs) } : {}),
    ...(optionalNumber(fields.fat) !== undefined ? { fat: optionalNumber(fields.fat) } : {}),
    ...(optionalNumber(fields.fiber) !== undefined ? { fiber: optionalNumber(fields.fiber) } : {}),
  };
  return Object.keys(macros).length > 0 ? macros : undefined;
}

function macrosToFields(macros?: NutritionMacros): MacroFields {
  return {
    calories: macros?.calories?.toString() ?? '',
    protein: macros?.protein?.toString() ?? '',
    carbs: macros?.carbs?.toString() ?? '',
    fat: macros?.fat?.toString() ?? '',
    fiber: macros?.fiber?.toString() ?? '',
  };
}

function calculateIngredientMacros(rows: IngredientRow[], ingredients: IngredientDefinition[]): Required<NutritionMacros> {
  return rows.reduce<Required<NutritionMacros>>((totals, row) => {
    const definition = ingredients.find((item) => item.id === row.ingredientId);
    const amount = optionalNumber(row.amount);
    if (!definition || amount === undefined || amount <= 0) return totals;
    const macros = definition.macrosPer100Grams;
    const portion = amount / 100;
    return {
      calories: totals.calories + macros.calories * portion,
      protein: totals.protein + macros.protein * portion,
      carbs: totals.carbs + macros.carbs * portion,
      fat: totals.fat + macros.fat * portion,
      fiber: totals.fiber + macros.fiber * portion,
    };
  }, { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 });
}

function ingredientMacros(definition: IngredientDefinition | undefined, amount: number): NutritionMacros | undefined {
  if (!definition || amount <= 0) return undefined;
  const factor = amount / 100;
  return {
    calories: Math.round(definition.macrosPer100Grams.calories * factor),
    protein: Math.round(definition.macrosPer100Grams.protein * factor * 10) / 10,
    carbs: Math.round(definition.macrosPer100Grams.carbs * factor * 10) / 10,
    fat: Math.round(definition.macrosPer100Grams.fat * factor * 10) / 10,
    fiber: Math.round(definition.macrosPer100Grams.fiber * factor * 10) / 10,
  };
}

function formatTime(now: Date, selectedTime: string) {
  if (selectedTime) return selectedTime;
  return new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit' }).format(now);
}

function getLogSection(log: FitnessLog): DiarySection {
  if (log.nutrition || log.kind === 'Nutrition') return 'nutrition';
  if (log.exercise || log.kind === 'Strength') return 'exercise';
  if (log.kind === 'Recovery' && !log.activity) return 'notes';
  return 'activity';
}

function rankNameChoices(
  query: string,
  history: FitnessLog[],
  kinds: LogKind[],
  staticNames: string[],
) {
  const candidates = [
    ...history
      .filter((entry) => kinds.includes(entry.kind))
      .map((entry) => ({ name: entry.name, source: 'Your history' as const, log: entry })),
    ...staticNames.map((name) => ({ name, source: 'Suggestions' as const, log: undefined })),
  ];
  const seen = new Set<string>();

  return candidates
    .map((candidate) => {
      const key = candidate.name.toLowerCase();
      if (seen.has(key)) return null;
      seen.add(key);
      const tokens = searchTokens(query);
      const words = searchTokens(candidate.name);
      const score = tokens.reduce(
        (total, token) => total + (words.some((word) => word === token) ? 3 : words.some((word) => word.startsWith(token)) ? 1 : 0),
        0,
      );
      const frequency = history.filter((entry) => entry.name.toLowerCase() === key).length;
      return { ...candidate, score: score + Math.min(frequency, 4) };
    })
    .filter((candidate): candidate is NonNullable<typeof candidate> => candidate !== null)
    .filter((candidate) => !query.trim() || candidate.score > 0)
    .sort((left, right) => right.score - left.score)
    .slice(0, 5);
}

function getActivityTemplate(name: string) {
  return activityTemplates.find((template) => template.name.toLowerCase() === name.toLowerCase());
}

function getExerciseTemplate(name: string) {
  return exerciseTemplates.find((template) => template.name.toLowerCase() === name.toLowerCase());
}

function makeIngredientRows(recipe: RecipeTemplate, ingredients: IngredientDefinition[]): IngredientRow[] {
  return recipe.ingredients.map((item, index) => {
    const definition = ingredients.find((ingredient) => ingredient.id === item.ingredientId);
    return {
      key: `${recipe.id}-${index}-${Date.now()}`,
      ingredientId: item.ingredientId,
      name: definition?.name ?? '',
      variant: definition?.variant ?? '',
      amount: String(item.amountGrams),
    };
  });
}

function makeSetDraft(set?: ExerciseSet): SetDraft {
  return {
    id: set?.id ?? `set-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    setType: set?.setType ?? 'Working',
    reps: set?.reps?.toString() ?? '',
    repRange: set?.repRange ?? '',
    weight: set?.weight?.toString() ?? '',
    weightUnit: set?.weightUnit ?? 'kg',
    justBar: set?.justBar ?? false,
    restSeconds: set?.restSeconds?.toString() ?? '',
    toFailure: set?.toFailure ?? false,
    feel: set?.feel ?? '',
    rir: set?.rir?.toString() ?? '',
    spotter: set?.spotter ?? false,
  };
}

export default function DiaryView({
  logs,
  todayDate,
  notesByDate,
  goals,
  goalCheckIns,
  nutritionGoalMode,
  dailyCalorieTarget,
  userIngredients,
  initialEditingEntry,
  onToggleGoalCheckIn,
  onAddNote,
  onUpdateNote,
  onDeleteNote,
  onAddIngredient,
  onAddLog,
  onUpdateLog,
  onDeleteLog,
  onOpenGoals,
}: {
  logs: FitnessLog[];
  todayDate: string;
  notesByDate: Record<string, DiaryNote[]>;
  goals: FitnessGoal[];
  goalCheckIns: GoalCheckIn[];
  nutritionGoalMode: NutritionGoalMode | null;
  dailyCalorieTarget: number | null;
  userIngredients: IngredientDefinition[];
  initialEditingEntry: FitnessLog | null;
  onToggleGoalCheckIn: (goalId: string, date: string) => Promise<void>;
  onAddNote: (date: string, time: string, text: string) => Promise<DiaryNote>;
  onUpdateNote: (note: DiaryNote) => Promise<void>;
  onDeleteNote: (note: DiaryNote) => Promise<void>;
  onAddIngredient: (ingredient: Omit<UserIngredient, 'id' | 'createdAt'>) => Promise<UserIngredient>;
  onAddLog: (entry: FitnessLog) => Promise<void>;
  onUpdateLog: (entry: FitnessLog) => Promise<void>;
  onDeleteLog: (entry: FitnessLog) => Promise<void>;
  onOpenGoals: () => void;
}) {
  const [pickedDate, setPickedDate] = useState(initialEditingEntry?.date ?? '');
  const [openSection, setOpenSection] = useState<DiarySection | null>(
    initialEditingEntry ? getLogSection(initialEditingEntry) : 'nutrition',
  );
  const [editingEntry, setEditingEntry] = useState<FitnessLog | null>(initialEditingEntry);
  const [saveNotice, setSaveNotice] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [noteDraftTime, setNoteDraftTime] = useState('12:00');
  const [editingNote, setEditingNote] = useState<DiaryNote | null>(null);
  const [noteEditText, setNoteEditText] = useState('');
  const [noteEditTime, setNoteEditTime] = useState('');
  const date = pickedDate || todayDate;
  const isToday = !todayDate || date === todayDate;
  const dayNotes = notesByDate[date] ?? [];

  const dayLogs = useMemo(
    () => logs
      .filter((entry) => entry.date === date || (!entry.date && isToday))
      .sort((left, right) => (right.createdAt ?? '').localeCompare(left.createdAt ?? '')),
    [date, isToday, logs],
  );
  const nutritionCount = dayLogs.filter((entry) => entry.kind === 'Nutrition').length;
  const activityCount = dayLogs.filter((entry) => entry.activity || entry.kind === 'Cardio').length;
  const exerciseCount = dayLogs.filter((entry) => entry.exercise || entry.kind === 'Strength').length;
  const nutritionTotals = getDailyNutritionTotals(logs, date, todayDate);

  function toggleSection(section: DiarySection) {
    setOpenSection((current) => current === section ? null : section);
    setEditingEntry(null);
    setSaveNotice('');
  }

  function selectDate(nextDate: string) {
    setPickedDate(nextDate);
    setEditingEntry(null);
    setEditingNote(null);
    setNoteDraft('');
    setSaveNotice('');
  }

  function beginEdit(entry: FitnessLog) {
    const section = getLogSection(entry);
    setPickedDate(entry.date ?? todayDate);
    setOpenSection(section);
    setEditingEntry(entry);
    setSaveNotice('');
  }

  async function saveEntry(draft: LogDraft): Promise<boolean> {
    const now = new Date();
    const nowIso = now.toISOString();
    const id = editingEntry?.id ?? `diary-${now.getTime()}`;
    const savedEntry: FitnessLog = {
      ...draft,
      id,
      date,
      createdAt: editingEntry?.createdAt ?? nowIso,
      history: editingEntry?.history ?? [
        {
          editedAt: nowIso,
          summary: 'Entry created',
          snapshot: { ...draft, id, date, createdAt: nowIso },
        },
      ],
    };

    try {
      if (editingEntry) {
        await onUpdateLog(savedEntry);
        setSaveNotice('Changes saved. The previous version is available in entry history.');
      } else {
        await onAddLog(savedEntry);
        setSaveNotice('Added to your diary. You can edit it or reuse it next time.');
      }
      setEditingEntry(null);
      return true;
    } catch {
      setSaveNotice('Could not save this entry. Check your connection and try again.');
      return false;
    }
  }

  async function addNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = noteDraft.trim();
    if (!text) return;
    try {
      await onAddNote(date, noteDraftTime, text);
      setNoteDraft('');
      setSaveNotice('Note added to your day.');
    } catch {
      setSaveNotice('Could not save this note. Check your connection and try again.');
    }
  }

  async function saveNote(note: DiaryNote) {
    if (!noteEditText.trim()) {
      setSaveNotice('A note needs text. Remove it instead if you no longer want to keep it.');
      return;
    }
    try {
      await onUpdateNote({ ...note, time: noteEditTime, text: noteEditText.trim() });
      setEditingNote(null);
      setSaveNotice('Note updated.');
    } catch {
      setSaveNotice('Could not update this note. Check your connection and try again.');
    }
  }

  async function deleteLog(entry: FitnessLog) {
    try {
      await onDeleteLog(entry);
      if (editingEntry?.id === entry.id) setEditingEntry(null);
      setSaveNotice(`${entry.name} and its saved details were deleted.`);
    } catch (error) {
      setSaveNotice(error instanceof Error ? error.message : 'Could not delete this log. Please try again.');
      throw error;
    }
  }

  async function deleteNote(note: DiaryNote) {
    try {
      await onDeleteNote(note);
      setEditingNote(null);
      setSaveNotice('Note removed from your day.');
    } catch {
      setSaveNotice('Could not remove this note. Please try again.');
    }
  }

  const notePromptIndex = date ? Number(date.slice(-2)) % notePrompts.length : 0;

  return (
    <>
      <div className="page-heading diary-page-heading">
        <div>
          <p className="eyebrow">YOUR DAILY CHECK-IN</p>
          <h1>Your diary</h1>
          <p className="heading-subtitle">Log as much or as little as you like. Your entries build a library you can reuse.</p>
        </div>
        <span className="diary-private-note"><Icon name="heart" size={15} /> Just for you</span>
      </div>

      <div className="diary-date-panel panel">
        <div>
          <p className="eyebrow">CHOOSE A DAY</p>
          <h2>{isToday ? 'Today, at your pace' : 'A day worth remembering'}</h2>
        </div>
        <div className="diary-date-actions">
          <label className="date-input-wrap">
            <Icon name="diary" size={17} />
            <span className="visually-hidden">Diary date</span>
            <input
              type="date"
              aria-label="Diary date"
              value={date}
              max={todayDate || undefined}
              onChange={(event) => selectDate(event.target.value)}
            />
          </label>
          {!isToday && (
            <button type="button" className="secondary-button" onClick={() => selectDate(todayDate)}>
              Back to today
            </button>
          )}
        </div>
      </div>

      {saveNotice && (
        <div className="diary-save-notice" role="status">
          <span>{saveNotice}</span>
          <button type="button" aria-label="Dismiss message" onClick={() => setSaveNotice('')}>
            <Icon name="close" size={15} />
          </button>
        </div>
      )}

      <div className="diary-summary-strip" role="group" aria-label="Entries for this day">
        <span><strong>{dayLogs.length}</strong> {dayLogs.length === 1 ? 'entry' : 'entries'}</span>
        <span><strong>{nutritionCount}</strong> nutrition</span>
        <span><strong>{activityCount}</strong> activities</span>
        <span><strong>{exerciseCount}</strong> exercises</span>
        <span><strong>{dayNotes.length}</strong> {dayNotes.length === 1 ? 'note' : 'notes'}</span>
        {nutritionTotals.trackedEntries.calories > 0 && (
          <span><strong>{Math.round(nutritionTotals.totals.calories).toLocaleString()}</strong> kcal logged</span>
        )}
      </div>

      <NutritionSummaryCard
        logs={logs}
        date={date}
        todayDate={todayDate}
        goalMode={nutritionGoalMode}
        dailyTarget={dailyCalorieTarget}
        onOpenGoals={onOpenGoals}
      />

      <div className="diary-workspace">
        <div className="diary-accordions">
          <Accordion
            id="nutrition"
            title="Nutrition"
            subtitle="Meals, snacks, drinks, supplements & medication"
            icon="apple"
            expanded={openSection === 'nutrition'}
            onToggle={() => toggleSection('nutrition')}
          >
            {openSection === 'nutrition' && (
              <NutritionLogger
                key={`nutrition-${editingEntry?.id ?? 'new'}`}
                date={date}
                history={logs}
                ingredients={userIngredients}
                onAddIngredient={onAddIngredient}
                editingEntry={editingEntry?.nutrition || editingEntry?.kind === 'Nutrition' ? editingEntry : null}
                onSave={saveEntry}
                onCancelEdit={() => setEditingEntry(null)}
              />
            )}
          </Accordion>

          <Accordion
            id="activity"
            title="Activity"
            subtitle="Walks, runs, sports, movement & custom activities"
            icon="run"
            expanded={openSection === 'activity'}
            onToggle={() => toggleSection('activity')}
          >
            {openSection === 'activity' && (
              <ActivityLogger
                key={`activity-${editingEntry?.id ?? 'new'}`}
                history={logs}
                editingEntry={editingEntry?.activity || editingEntry?.kind === 'Cardio' ? editingEntry : null}
                onSave={saveEntry}
                onCancelEdit={() => setEditingEntry(null)}
              />
            )}
          </Accordion>

          <Accordion
            id="exercise"
            title="Exercise"
            subtitle="Exercises, sets, reps, effort & workout pairings"
            icon="dumbbell"
            expanded={openSection === 'exercise'}
            onToggle={() => toggleSection('exercise')}
          >
            {openSection === 'exercise' && (
              <ExerciseLogger
                key={`exercise-${editingEntry?.id ?? 'new'}`}
                history={logs}
                editingEntry={editingEntry?.exercise || editingEntry?.kind === 'Strength' ? editingEntry : null}
                onSave={saveEntry}
                onCancelEdit={() => setEditingEntry(null)}
              />
            )}
          </Accordion>

          <Accordion
            id="goals"
            title="Goal check-ins"
            subtitle="Mark each step toward your weekly, monthly, or yearly goals"
            icon="goals"
            expanded={openSection === 'goals'}
            onToggle={() => toggleSection('goals')}
          >
            {openSection === 'goals' && (
              <div className="diary-goal-list">
                {goals.map((goal) => {
                  const progress = getGoalProgress(goal, goalCheckIns, date);
                  const percentage = Math.min(100, Math.round((progress.count / goal.targetCount) * 100));
                  return (
                    <article className="diary-goal-row" key={goal.id}>
                      <div className="diary-goal-copy">
                        <strong>{goal.label}</strong>
                        <small>{progress.count}/{goal.targetCount} check-ins this {goal.cadence}</small>
                        <div className="goal-track"><span style={{ width: `${percentage}%` }} /></div>
                      </div>
                      <button
                        type="button"
                        className={`goal-check-button ${progress.checkedForDate ? 'goal-check-button-active' : ''}`}
                        aria-label={`${progress.checkedForDate ? 'Undo' : 'Check in for'} ${goal.label} on ${date}`}
                        onClick={() => {
                          setSaveNotice('');
                          void onToggleGoalCheckIn(goal.id, date).catch((error: unknown) => {
                            setSaveNotice(error instanceof Error ? error.message : 'Could not save this check-in.');
                          });
                        }}
                      >
                        {progress.checkedForDate ? <Icon name="check" size={15} /> : <Icon name="plus" size={15} />}
                        <span>{progress.checkedForDate ? 'Checked in' : 'Check in'}</span>
                      </button>
                    </article>
                  );
                })}
                {goals.length === 0 && <p className="empty-search">Add a goal on the Goals page to track check-ins here.</p>}
              </div>
            )}
          </Accordion>

          <Accordion
            id="notes"
            title="Notes & how you feel"
            subtitle="A little context for the day"
            icon="heart"
            expanded={openSection === 'notes'}
            onToggle={() => toggleSection('notes')}
          >
            {openSection === 'notes' && (
              <div className="diary-notes-content">
                <p>There&apos;s no score for today. What would you like to remember?</p>
                <div className="diary-note-list">
                  {dayNotes.map((note) => (
                    <article className="diary-note-card" key={note.id}>
                      <div className="diary-note-time"><Icon name="clock" size={14} />{note.time}</div>
                      {editingNote?.id === note.id ? (
                        <div className="diary-note-editor">
                          <label className="diary-field">Time<input type="time" value={noteEditTime} onChange={(event) => setNoteEditTime(event.target.value)} /></label>
                          <label className="diary-field">Note<textarea value={noteEditText} onChange={(event) => setNoteEditText(event.target.value)} /></label>
                        </div>
                      ) : <p>{note.text}</p>}
                      <div className="diary-note-actions">
                        {editingNote?.id === note.id ? (
                          <>
                            <button type="button" className="text-button" onClick={() => void saveNote(note)}>Save changes</button>
                            <button type="button" className="text-button" onClick={() => setEditingNote(null)}>Cancel</button>
                          </>
                        ) : (
                          <button type="button" className="text-button" onClick={() => { setEditingNote(note); setNoteEditText(note.text); setNoteEditTime(note.time); }}>Edit</button>
                        )}
                        <button type="button" className="text-button note-delete-button" onClick={() => void deleteNote(note)}>Remove</button>
                      </div>
                    </article>
                  ))}
                </div>
                <form className="diary-note-form" onSubmit={addNote}>
                  <label className="diary-field">
                    Time
                    <input type="time" value={noteDraftTime} onChange={(event) => setNoteDraftTime(event.target.value)} required />
                  </label>
                  <label className="diary-field">
                    Note
                    <textarea
                      aria-label="Note for this day"
                      placeholder={notePrompts[notePromptIndex]}
                      value={noteDraft}
                      onChange={(event) => setNoteDraft(event.target.value)}
                      required
                    />
                  </label>
                  <button className="primary-button" type="submit"><Icon name="plus" size={15} /> Add note</button>
                </form>
                <span>Add notes throughout your day. Each one keeps its own time and date.</span>
              </div>
            )}
          </Accordion>
        </div>

        <aside className="diary-sidebar">
          <DayTimeline entries={dayLogs} onEdit={beginEdit} onDelete={deleteLog} />
        </aside>
      </div>
    </>
  );
}

function Accordion({
  id,
  title,
  subtitle,
  icon,
  expanded,
  onToggle,
  children,
}: {
  id: DiarySection;
  title: string;
  subtitle: string;
  icon: IconName;
  expanded: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <section className={`diary-accordion ${expanded ? 'accordion-expanded' : ''}`}>
      <button
        type="button"
        className="diary-accordion-trigger"
        aria-expanded={expanded}
        aria-controls={`diary-panel-${id}`}
        onClick={onToggle}
      >
        <span className="diary-accordion-icon"><Icon name={icon} size={19} /></span>
        <span className="diary-accordion-title">
          <strong>{title}</strong>
          <small>{subtitle}</small>
        </span>
        <Icon name="chevron" size={18} className={expanded ? 'accordion-chevron-open' : 'accordion-chevron'} />
      </button>
      {expanded && <div id={`diary-panel-${id}`} className="diary-accordion-panel">{children}</div>}
    </section>
  );
}

function NutritionLogger({
  date,
  history,
  ingredients,
  onAddIngredient,
  editingEntry,
  onSave,
  onCancelEdit,
}: {
  date: string;
  history: FitnessLog[];
  ingredients: IngredientDefinition[];
  onAddIngredient: (ingredient: Omit<UserIngredient, 'id' | 'createdAt'>) => Promise<UserIngredient>;
  editingEntry: FitnessLog | null;
  onSave: (draft: LogDraft) => Promise<boolean>;
  onCancelEdit: () => void;
}) {
  const initialDetails = editingEntry?.nutrition;
  const [createdIngredients, setCreatedIngredients] = useState<IngredientDefinition[]>([]);
  const availableIngredients = useMemo(
    () => [...ingredients, ...createdIngredients.filter((item) => !ingredients.some((saved) => saved.id === item.id))],
    [createdIngredients, ingredients],
  );
  const [name, setName] = useState(editingEntry?.name ?? '');
  const [itemType, setItemType] = useState<NutritionItemType>(initialDetails?.itemType ?? 'Meal');
  const [mealTime, setMealTime] = useState(initialDetails?.mealTime ?? '');
  const [mode, setMode] = useState<NutritionMode>(initialDetails?.detailsMode ?? 'name');
  const [ingredientRows, setIngredientRows] = useState<IngredientRow[]>(
    initialDetails?.ingredients?.map((ingredient, index) => {
      const definition = ingredients.find((item) => item.id === ingredient.ingredientId)
        ?? ingredients.find((item) => item.name === ingredient.name && item.variant === ingredient.variant);
      return {
        key: `${editingEntry?.id ?? 'edit'}-${index}`,
        ingredientId: definition?.id ?? 'custom',
        name: definition?.name ?? ingredient.name,
        variant: definition?.variant ?? ingredient.variant ?? '',
        amount: String(ingredient.amountGrams),
      };
    }) ?? [],
  );
  const [macros, setMacros] = useState<MacroFields>(macrosToFields(initialDetails?.macros));
  const [portionAmount, setPortionAmount] = useState(initialDetails?.portionAmount?.toString() ?? '');
  const [portionUnit, setPortionUnit] = useState<'g' | 'ml'>(initialDetails?.portionUnit ?? 'g');
  const [dose, setDose] = useState(initialDetails?.dose?.toString() ?? '');
  const [doseUnit, setDoseUnit] = useState(initialDetails?.doseUnit ?? 'mg');
  const [suggestionsOpen, setSuggestionsOpen] = useState(true);
  const [creatingIngredient, setCreatingIngredient] = useState(false);
  const [newIngredientName, setNewIngredientName] = useState('');
  const [newIngredientVariant, setNewIngredientVariant] = useState('');
  const [newIngredientGrams, setNewIngredientGrams] = useState('100');
  const [newIngredientMacros, setNewIngredientMacros] = useState<MacroFields>(emptyMacros);
  const [ingredientError, setIngredientError] = useState('');
  const [savingIngredient, setSavingIngredient] = useState(false);

  const { suggestions, showingFallbackSuggestions } = useMemo(() => {
    const matches = rankNutritionSuggestions(name, history, itemType, date, mealTime);
    if (!name.trim() || matches.length > 0) {
      return { suggestions: matches.slice(0, 7), showingFallbackSuggestions: false };
    }
    return {
      suggestions: rankNutritionSuggestions('', history, itemType, date, mealTime).slice(0, 7),
      showingFallbackSuggestions: true,
    };
  },
    [date, history, itemType, mealTime, name],
  );
  const estimatedMacros = useMemo(
    () => calculateIngredientMacros(ingredientRows, availableIngredients),
    [availableIngredients, ingredientRows],
  );
  const matchingDefinition = (id: string) => availableIngredients.find((item) => item.id === id);

  function applyRecipe(recipe: RecipeTemplate) {
    setName(recipe.name);
    setItemType(recipe.itemType);
    setMealTime(recipe.mealTime);
    setIngredientRows(makeIngredientRows(recipe, availableIngredients));
    if (recipe.ingredients.length > 0) {
      setMode('ingredients');
      setMacros(emptyMacros);
      setPortionAmount(String(recipe.ingredients.reduce((sum, item) => sum + item.amountGrams, 0)));
      setPortionUnit('g');
    } else {
      setMode('manual');
      setMacros(macrosToFields(recipe.macros));
      setPortionAmount('');
    }
    setSuggestionsOpen(false);
  }

  function applyHistoryEntry(entry: FitnessLog) {
    setName(entry.name);
    const details = entry.nutrition;
    setItemType(details?.itemType ?? 'Meal');
    setMealTime(details?.mealTime ?? '');
    setMode(details?.detailsMode ?? 'name');
    setIngredientRows(details?.ingredients?.map((ingredient, index) => {
      const definition = availableIngredients.find((item) => item.id === ingredient.ingredientId)
        ?? availableIngredients.find((item) => item.name === ingredient.name && item.variant === ingredient.variant);
      return {
        key: `history-${entry.id}-${index}`,
        ingredientId: definition?.id ?? 'custom',
        name: definition?.name ?? ingredient.name,
        variant: definition?.variant ?? ingredient.variant ?? '',
        amount: String(ingredient.amountGrams),
      };
    }) ?? []);
    setMacros(macrosToFields(details?.macros));
    setPortionAmount(details?.portionAmount?.toString() ?? '');
    setPortionUnit(details?.portionUnit ?? 'g');
    setDose(details?.dose?.toString() ?? '');
    setDoseUnit(details?.doseUnit ?? 'mg');
    setSuggestionsOpen(false);
  }

  function addIngredient() {
    const first = availableIngredients[0];
    setIngredientRows((rows) => [
      ...rows,
      {
        key: `ingredient-${Date.now()}-${rows.length}`,
        ingredientId: first.id,
        name: first.name,
        variant: first.variant ?? '',
        amount: String(first.defaultGrams),
      },
    ]);
    setMode('ingredients');
  }

  async function saveNewIngredient() {
    setIngredientError('');
    const grams = optionalNumber(newIngredientGrams);
    const macroValues = {
      calories: optionalNumber(newIngredientMacros.calories),
      protein: optionalNumber(newIngredientMacros.protein),
      carbs: optionalNumber(newIngredientMacros.carbs),
      fat: optionalNumber(newIngredientMacros.fat),
      fiber: optionalNumber(newIngredientMacros.fiber) ?? 0,
    };
    if (!newIngredientName.trim() || !grams || grams <= 0) {
      setIngredientError('Add an ingredient name and a serving weight greater than zero.');
      return;
    }
    if ([macroValues.calories, macroValues.protein, macroValues.carbs, macroValues.fat, macroValues.fiber].some((value) => value === undefined || value < 0)) {
      setIngredientError('Enter calories, protein, carbs, and fat per 100 g. Fiber is optional.');
      return;
    }
    setSavingIngredient(true);
    try {
      const saved = await onAddIngredient({
        name: newIngredientName.trim(),
        ...(newIngredientVariant.trim() ? { variant: newIngredientVariant.trim() } : {}),
        defaultGrams: grams,
        macrosPer100Grams: {
          calories: macroValues.calories ?? 0,
          protein: macroValues.protein ?? 0,
          carbs: macroValues.carbs ?? 0,
          fat: macroValues.fat ?? 0,
          fiber: macroValues.fiber,
        },
      });
      setCreatedIngredients((current) => [...current, saved]);
      setIngredientRows((rows) => [...rows, {
        key: `ingredient-${saved.id}`,
        ingredientId: saved.id,
        name: saved.name,
        variant: saved.variant ?? '',
        amount: String(saved.defaultGrams),
      }]);
      setNewIngredientName('');
      setNewIngredientVariant('');
      setNewIngredientGrams('100');
      setNewIngredientMacros(emptyMacros);
      setCreatingIngredient(false);
      setMode('ingredients');
    } catch (error) {
      setIngredientError(error instanceof Error ? error.message : 'The ingredient could not be saved.');
    } finally {
      setSavingIngredient(false);
    }
  }

  function updateIngredient(key: string, update: Partial<IngredientRow>) {
    setIngredientRows((rows) => rows.map((row) => row.key === key ? { ...row, ...update } : row));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const now = new Date();
    const validRows = mode === 'ingredients'
      ? ingredientRows.filter((row) => row.name.trim() && (optionalNumber(row.amount) ?? 0) > 0)
      : [];
    const ingredients: NutritionIngredientLog[] = validRows.map((row) => {
      const definition = matchingDefinition(row.ingredientId);
      const amountGrams = optionalNumber(row.amount) ?? 0;
      const rowMacros = ingredientMacros(definition, amountGrams);
      return {
        ...(definition ? { ingredientId: definition.id } : {}),
        name: definition?.name ?? row.name.trim(),
        ...(row.variant.trim() ? { variant: row.variant.trim() } : {}),
        amountGrams,
        ...(rowMacros ? { macros: rowMacros } : {}),
      };
    });
    const detailsMacros = mode === 'ingredients'
      ? ingredients.length > 0
        ? {
            calories: Math.round(estimatedMacros.calories),
            protein: Math.round(estimatedMacros.protein * 10) / 10,
            carbs: Math.round(estimatedMacros.carbs * 10) / 10,
            fat: Math.round(estimatedMacros.fat * 10) / 10,
            fiber: Math.round(estimatedMacros.fiber * 10) / 10,
          }
        : undefined
      : mode === 'manual' ? parseMacros(macros) : undefined;
    const doseValue = optionalNumber(dose);
    const details: NutritionLogDetails = {
      itemType,
      detailsMode: mode,
      ...(mealTime ? { mealTime } : {}),
      ...(mode === 'ingredients' && ingredients.length > 0
        ? { weightGrams: ingredients.reduce((sum, ingredient) => sum + ingredient.amountGrams, 0) }
        : {}),
      ...(mode === 'manual' && optionalNumber(portionAmount) !== undefined
        ? { portionAmount: optionalNumber(portionAmount), portionUnit }
        : {}),
      ...((itemType === 'Supplement' || itemType === 'Medication') && doseValue !== undefined
        ? { dose: doseValue, doseUnit }
        : {}),
      ...(detailsMacros ? { macros: detailsMacros } : {}),
      ...(ingredients.length > 0 ? { ingredients } : {}),
    };
    const detailParts = [
      itemType,
      detailsMacros?.calories !== undefined ? `${Math.round(detailsMacros.calories)} kcal` : '',
      ingredients.length > 0 ? `${ingredients.length} ingredients` : '',
    ].filter(Boolean);

    const saved = await onSave({
      name: name.trim(),
      kind: 'Nutrition',
      detail: detailParts.join(' · ') || 'Name only',
      time: formatTime(now, mealTime),
      nutrition: details,
    });
    if (!saved) return;
    setName('');
    setMealTime('');
    setMode('name');
    setIngredientRows([]);
    setMacros(emptyMacros);
    setPortionAmount('');
    setDose('');
    setSuggestionsOpen(true);
  }

  return (
    <form className="diary-entry-form nutrition-form" onSubmit={save}>
      <div className="diary-form-intro">
        <span className="form-step">01</span>
        <div>
          <strong>Log food or nutrition</strong>
          <small>{itemType === 'Snack' ? 'Add snack ingredients or choose calories and macros.' : 'Choose name only, ingredients, or calories and macros.'}</small>
        </div>
      </div>

      <div className="diary-field-grid nutrition-basic-fields">
        <label className="diary-field diary-field-wide">
          What did you have?
          <input
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setSuggestionsOpen(true);
            }}
            onFocus={() => setSuggestionsOpen(true)}
            placeholder="Try “bread & eggs” or “protein…”"
            autoComplete="off"
            required
          />
        </label>
        <label className="diary-field">
          Type
          <select value={itemType} onChange={(event) => setItemType(event.target.value as NutritionItemType)}>
            <option>Meal</option><option>Snack</option><option>Drink</option><option>Supplement</option><option>Medication</option>
          </select>
        </label>
        <label className="diary-field">
          Time eaten (optional)
          <input type="time" value={mealTime} onChange={(event) => setMealTime(event.target.value)} />
        </label>
      </div>

      <div className="diary-form-divider">
        <span>DETAILS ARE OPTIONAL</span>
        <span className="flexible-hint">A name alone is enough</span>
      </div>

      <div className="detail-mode-switch" role="group" aria-label="Nutrition detail style">
        {([
          ['name', 'Name only'],
          ['ingredients', 'Ingredients'],
          ['manual', 'Calories & macros'],
        ] as [NutritionMode, string][]).map(([value, label]) => (
          <button
            key={value}
            type="button"
            className={mode === value ? 'mode-selected' : ''}
            aria-pressed={mode === value}
            onClick={() => setMode(value)}
          >
            {label}
          </button>
        ))}
      </div>

      {mode === 'ingredients' && (
        <div className="ingredient-editor">
          <div className="ingredient-editor-heading">
            <div><strong>Build it from ingredients</strong><small>Static nutrition estimates per 100 g; adjust each amount.</small></div>
            <div className="ingredient-editor-actions">
              <button className="text-button" type="button" onClick={addIngredient}><Icon name="plus" size={15} /> Add existing</button>
              <button className="text-button" type="button" onClick={() => { setCreatingIngredient((open) => !open); setIngredientError(''); }}><Icon name="plus" size={15} /> Create ingredient</button>
            </div>
          </div>
          {creatingIngredient && (
            <div className="custom-ingredient-builder">
              <div className="custom-ingredient-heading"><strong>Save an ingredient for reuse</strong><small>Nutrition values are per 100 g. Add a variant when the values differ by brand or preparation.</small></div>
              <div className="diary-field-grid">
                <label className="diary-field">Ingredient name<input value={newIngredientName} onChange={(event) => setNewIngredientName(event.target.value)} placeholder="e.g. Greek yogurt" /></label>
                <label className="diary-field">Variant (optional)<input value={newIngredientVariant} onChange={(event) => setNewIngredientVariant(event.target.value)} placeholder="e.g. 2% fat, plain" /></label>
                <label className="diary-field">Default amount (g)<input type="number" min="0.1" step="any" value={newIngredientGrams} onChange={(event) => setNewIngredientGrams(event.target.value)} /></label>
              </div>
              <MacroFieldsForm values={newIngredientMacros} onChange={setNewIngredientMacros} />
              {ingredientError && <p className="account-form-error" role="alert">{ingredientError}</p>}
              <div className="custom-ingredient-actions">
                <button type="button" className="secondary-button" onClick={() => setCreatingIngredient(false)}>Cancel</button>
                <button type="button" className="primary-button" disabled={savingIngredient} onClick={() => void saveNewIngredient()}>{savingIngredient ? 'Saving…' : 'Save ingredient'}</button>
              </div>
            </div>
          )}
          {ingredientRows.length === 0 && (
            <div className="ingredient-empty">No ingredients yet. Add one, or switch to name-only logging.</div>
          )}
          <div className="ingredient-rows">
            {ingredientRows.map((row) => {
              const definition = matchingDefinition(row.ingredientId);
              const estimated = ingredientMacros(definition, optionalNumber(row.amount) ?? 0);
              return (
                <div className="ingredient-row" key={row.key}>
                  <label className="diary-field ingredient-name-field">
                    <span className="visually-hidden">Ingredient</span>
                    <select
                      aria-label="Ingredient"
                      value={row.ingredientId}
                      onChange={(event) => {
                        const next = availableIngredients.find((item) => item.id === event.target.value);
                        updateIngredient(row.key, {
                          ingredientId: event.target.value,
                          name: next?.name ?? '',
                          variant: next?.variant ?? '',
                          amount: next ? String(next.defaultGrams) : '',
                        });
                      }}
                    >
                      {availableIngredients.map((ingredient) => <option key={ingredient.id} value={ingredient.id}>{ingredient.name}{ingredient.variant ? ` · ${ingredient.variant}` : ''}</option>)}
                      <option value="custom">Custom / unknown</option>
                    </select>
                    {row.ingredientId === 'custom' && (
                      <input value={row.name} onChange={(event) => updateIngredient(row.key, { name: event.target.value })} placeholder="Ingredient name" aria-label="Custom ingredient name" />
                    )}
                  </label>
                  <label className="diary-field ingredient-amount-field">
                    <span className="visually-hidden">Amount in grams</span>
                    <input type="number" min="0" step="1" value={row.amount} onChange={(event) => updateIngredient(row.key, { amount: event.target.value })} placeholder="g" aria-label="Amount in grams" />
                    <small>g</small>
                  </label>
                  <span className="ingredient-kcal">{estimated ? `${estimated.calories} kcal` : '—'}</span>
                  <button type="button" className="remove-row-button" aria-label={`Remove ${row.name || 'ingredient'}`} onClick={() => setIngredientRows((rows) => rows.filter((item) => item.key !== row.key))}>
                    <Icon name="close" size={15} />
                  </button>
                </div>
              );
            })}
          </div>
          {ingredientRows.length > 0 && (
            <MacroSummary macros={estimatedMacros} label={`Estimated ${itemType.toLowerCase()} totals`} />
          )}
        </div>
      )}

      {mode === 'manual' && (
        <div className="manual-nutrition-editor">
          <div className="diary-field-grid">
            <label className="diary-field">
              Portion size (optional)
              <div className="inline-input-unit">
                <input type="number" min="0" step="1" value={portionAmount} onChange={(event) => setPortionAmount(event.target.value)} placeholder="e.g. 250" />
                <select aria-label="Portion unit" value={portionUnit} onChange={(event) => setPortionUnit(event.target.value as 'g' | 'ml')}><option value="g">g</option><option value="ml">ml</option></select>
              </div>
            </label>
            <p className="manual-hint">Use known label values or leave them empty. No estimate is required.</p>
          </div>
          <MacroFieldsForm values={macros} onChange={setMacros} />
        </div>
      )}

      {suggestionsOpen && (suggestions.length > 0 || name.trim()) && (
        <div className="nutrition-suggestions">
          <div className="suggestion-heading">
            <span>{showingFallbackSuggestions ? 'NO EXACT MATCHES' : name.trim() ? 'MATCHING IDEAS' : 'QUICK PICKS FOR YOU'}</span>
            <small>{showingFallbackSuggestions ? 'Recent and popular options instead' : 'Suggestions you can edit'}</small>
          </div>
          {suggestions.length > 0 ? (
            <div className="suggestion-list" role="group" aria-label="Meal and food suggestions">
              {suggestions.map((suggestion) => (
                <button
                  key={suggestion.id}
                  type="button"
                  className="suggestion-option"
                  onClick={() => suggestion.source === 'Recipe bank'
                    ? applyRecipe(suggestion.template)
                    : applyHistoryEntry(suggestion.log)}
                >
                  <span className={`suggestion-source ${suggestion.source === 'Your history' ? 'history-source' : ''}`}>
                    {suggestion.source === 'Your history' ? <Icon name="clock" size={13} /> : <Icon name="sparkle" size={13} />}
                  </span>
                  <span className="suggestion-copy"><strong>{suggestion.name}</strong><small>{suggestion.description}</small></span>
                  <span className="suggestion-type">{suggestion.itemType}</span>
                </button>
              ))}
            </div>
          ) : (
            <p className="nutrition-suggestion-empty" role="status">No saved or popular options for this type yet. Keep typing to log your own.</p>
          )}
        </div>
      )}

      {(itemType === 'Supplement' || itemType === 'Medication') && (
        <div className="diary-field-grid dose-fields">
          <label className="diary-field">
            Dose (optional)
            <input type="number" min="0" step="any" value={dose} onChange={(event) => setDose(event.target.value)} placeholder="Amount" />
          </label>
          <label className="diary-field">
            Dose unit
            <select value={doseUnit} onChange={(event) => setDoseUnit(event.target.value)}>
              <option value="mg">mg</option><option value="g">g</option><option value="mcg">mcg</option><option value="IU">IU</option><option value="tablet">tablet</option><option value="capsule">capsule</option>
            </select>
          </label>
        </div>
      )}

      <SaveActions
        editing={Boolean(editingEntry)}
        onCancel={onCancelEdit}
        saveLabel={itemType === 'Snack' ? 'Log snack' : itemType === 'Drink' ? 'Log drink' : `Log ${itemType.toLowerCase()}`}
      />
    </form>
  );
}

function MacroSummary({ macros, label }: { macros: NutritionMacros; label: string }) {
  return (
    <div className="macro-summary">
      <span>{label}</span>
      <strong>{Math.round(macros.calories ?? 0)}<small> kcal</small></strong>
      <span>P {Math.round((macros.protein ?? 0) * 10) / 10} g</span>
      <span>C {Math.round((macros.carbs ?? 0) * 10) / 10} g</span>
      <span>F {Math.round((macros.fat ?? 0) * 10) / 10} g</span>
    </div>
  );
}

function MacroFieldsForm({
  values,
  onChange,
}: {
  values: MacroFields;
  onChange: (values: MacroFields) => void;
}) {
  return (
    <div className="macro-fields">
      {([
        ['calories', 'Calories', 'kcal'],
        ['protein', 'Protein', 'g'],
        ['carbs', 'Carbs', 'g'],
        ['fat', 'Fat', 'g'],
        ['fiber', 'Fiber', 'g'],
      ] as [keyof MacroFields, string, string][]).map(([key, label, unit]) => (
        <label className="diary-field" key={key}>
          {label}
          <div className="inline-input-unit">
            <input
              type="number"
              min="0"
              step="any"
              value={values[key]}
              onChange={(event) => onChange({ ...values, [key]: event.target.value })}
              placeholder="—"
            />
            <span>{unit}</span>
          </div>
        </label>
      ))}
    </div>
  );
}

function ActivityLogger({
  history,
  editingEntry,
  onSave,
  onCancelEdit,
}: {
  history: FitnessLog[];
  editingEntry: FitnessLog | null;
  onSave: (draft: LogDraft) => Promise<boolean>;
  onCancelEdit: () => void;
}) {
  const initial = editingEntry?.activity;
  const [name, setName] = useState(initial?.activityType ?? editingEntry?.name ?? '');
  const [duration, setDuration] = useState(initial?.durationMinutes?.toString() ?? '');
  const [distance, setDistance] = useState(initial?.distance?.toString() ?? '');
  const [distanceUnit, setDistanceUnit] = useState<'km' | 'mi'>(initial?.distanceUnit ?? 'km');
  const [pace, setPace] = useState(initial?.pace ?? '');
  const [cadence, setCadence] = useState(initial?.cadence?.toString() ?? '');
  const [elevation, setElevation] = useState(initial?.elevation?.toString() ?? '');
  const [intensity, setIntensity] = useState(initial?.intensity ?? '');
  const [activityTime, setActivityTime] = useState('');
  const [customMetrics, setCustomMetrics] = useState<ActivityMetric[]>(initial?.customMetrics ?? []);
  const [suggestionsOpen, setSuggestionsOpen] = useState(true);
  const template = getActivityTemplate(name);
  const suggestions = useMemo(
    () => rankNameChoices(name, history, ['Cardio', 'Recovery'], activityTemplates.map((item) => item.name)),
    [history, name],
  );
  const templateFields = template?.fields ?? [];

  function applySuggestion(suggestion: ReturnType<typeof rankNameChoices>[number]) {
    setName(suggestion.name);
    if (suggestion.log?.activity) {
      const details = suggestion.log.activity;
      setDuration(details.durationMinutes?.toString() ?? '');
      setDistance(details.distance?.toString() ?? '');
      setDistanceUnit(details.distanceUnit ?? 'km');
      setPace(details.pace ?? '');
      setCadence(details.cadence?.toString() ?? '');
      setElevation(details.elevation?.toString() ?? '');
      setIntensity(details.intensity ?? '');
      setCustomMetrics(details.customMetrics ?? []);
      setActivityTime(suggestion.log.time);
    } else {
      const suggestedTemplate = getActivityTemplate(suggestion.name);
      setDuration(suggestedTemplate?.typicalDuration.toString() ?? '');
      setDistance('');
      setPace('');
      setCadence('');
      setElevation('');
      setIntensity('');
      setCustomMetrics([]);
      setActivityTime('');
    }
    setSuggestionsOpen(false);
  }

  function addCustomMetric() {
    setCustomMetrics((current) => [...current, { label: '', value: 0, unit: '' }]);
  }

  function updateCustomMetric(index: number, update: Partial<ActivityMetric>) {
    setCustomMetrics((current) => current.map((metric, position) => position === index ? { ...metric, ...update } : metric));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const now = new Date();
    const activityName = name.trim();
    const selectedTemplate = getActivityTemplate(activityName);
    const selectedDuration = optionalNumber(duration);
    const selectedDistance = optionalNumber(distance);
    const details: ActivityLogDetails = {
      activityType: activityName,
      ...(selectedDuration !== undefined ? { durationMinutes: selectedDuration } : {}),
      ...(selectedDistance !== undefined ? { distance: selectedDistance, distanceUnit } : {}),
      ...(pace.trim() ? { pace: pace.trim() } : {}),
      ...(optionalNumber(cadence) !== undefined ? { cadence: optionalNumber(cadence) } : {}),
      ...(optionalNumber(elevation) !== undefined ? { elevation: optionalNumber(elevation) } : {}),
      ...(intensity ? { intensity } : {}),
      ...(customMetrics.some((metric) => metric.label.trim() && metric.value > 0)
        ? { customMetrics: customMetrics.filter((metric) => metric.label.trim() && metric.value > 0) }
        : {}),
    };
    const detail = [
      selectedDuration !== undefined ? `${selectedDuration} min` : '',
      selectedDistance !== undefined ? `${selectedDistance} ${distanceUnit}` : '',
      intensity,
    ].filter(Boolean).join(' · ') || 'Activity';

    const saved = await onSave({
      name: activityName,
      kind: selectedTemplate?.kind ?? 'Cardio',
      detail,
      time: formatTime(now, activityTime),
      activity: details,
    });
    if (!saved) return;
    setName('');
    setDuration('');
    setDistance('');
    setPace('');
    setCadence('');
    setElevation('');
    setIntensity('');
    setCustomMetrics([]);
    setActivityTime('');
  }

  return (
    <form className="diary-entry-form" onSubmit={save}>
      <div className="diary-form-intro">
        <span className="form-step">02</span>
        <div><strong>Log movement your way</strong><small>Pick a familiar activity or create your own. Only relevant details appear.</small></div>
      </div>
      <div className="diary-field-grid">
        <label className="diary-field diary-field-wide">
          Activity
          <input
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setSuggestionsOpen(true);
            }}
            onFocus={() => setSuggestionsOpen(true)}
            placeholder="Walk, run, yoga, basketball..."
            autoComplete="off"
            required
          />
        </label>
        <label className="diary-field">
          Time (optional)
          <input type="time" value={activityTime} onChange={(event) => setActivityTime(event.target.value)} />
        </label>
      </div>
      {suggestionsOpen && suggestions.length > 0 && (
        <NameSuggestionList
          title={name.trim() ? 'MATCHING ACTIVITIES' : 'POPULAR & RECENT'}
          suggestions={suggestions}
          onChoose={applySuggestion}
        />
      )}
      <div className="diary-field-grid activity-metrics-grid">
        <label className="diary-field">
          Duration (minutes)
          <input type="number" min="0" step="1" value={duration} onChange={(event) => setDuration(event.target.value)} placeholder="Optional" />
        </label>
        {templateFields.includes('distance') && (
          <label className="diary-field">
            Distance
            <div className="inline-input-unit">
              <input type="number" min="0" step="any" value={distance} onChange={(event) => setDistance(event.target.value)} placeholder="Optional" />
              <select aria-label="Distance unit" value={distanceUnit} onChange={(event) => setDistanceUnit(event.target.value as 'km' | 'mi')}><option value="km">km</option><option value="mi">mi</option></select>
            </div>
          </label>
        )}
        {templateFields.includes('pace') && (
          <label className="diary-field">Pace (optional)<input value={pace} onChange={(event) => setPace(event.target.value)} placeholder={distanceUnit === 'km' ? 'min / km' : 'min / mi'} /></label>
        )}
        {templateFields.includes('cadence') && (
          <label className="diary-field">Cadence (steps/min)<input type="number" min="0" value={cadence} onChange={(event) => setCadence(event.target.value)} placeholder="Optional" /></label>
        )}
        {templateFields.includes('elevation') && (
          <label className="diary-field">Elevation gain (m)<input type="number" min="0" value={elevation} onChange={(event) => setElevation(event.target.value)} placeholder="Optional" /></label>
        )}
        <label className="diary-field">
          Effort
          <select value={intensity} onChange={(event) => setIntensity(event.target.value)}>
            <option value="">Not specified</option><option>Easy</option><option>Steady</option><option>Hard</option><option>Gentle</option>
          </select>
        </label>
      </div>

      <div className="custom-metrics">
        <div className="ingredient-editor-heading">
          <div><strong>Anything else to track?</strong><small>Add your own metric and unit for this activity.</small></div>
          <button type="button" className="text-button" onClick={addCustomMetric}><Icon name="plus" size={15} /> Add detail</button>
        </div>
        {customMetrics.map((metric, index) => (
          <div className="custom-metric-row" key={`metric-${index}`}>
            <input aria-label="Custom detail name" value={metric.label} onChange={(event) => updateCustomMetric(index, { label: event.target.value })} placeholder="e.g. Steps" />
            <input aria-label="Custom detail value" type="number" min="0" step="any" value={metric.value || ''} onChange={(event) => updateCustomMetric(index, { value: optionalNumber(event.target.value) ?? 0 })} placeholder="Value" />
            <input aria-label="Custom detail unit" value={metric.unit} onChange={(event) => updateCustomMetric(index, { unit: event.target.value })} placeholder="Unit" />
            <button type="button" className="remove-row-button" aria-label="Remove custom detail" onClick={() => setCustomMetrics((current) => current.filter((_, position) => position !== index))}><Icon name="close" size={15} /></button>
          </div>
        ))}
      </div>
      <SaveActions editing={Boolean(editingEntry)} onCancel={onCancelEdit} saveLabel="Log activity" />
    </form>
  );
}

function NameSuggestionList({
  title,
  suggestions,
  onChoose,
}: {
  title: string;
  suggestions: ReturnType<typeof rankNameChoices>;
  onChoose: (suggestion: ReturnType<typeof rankNameChoices>[number]) => void;
}) {
  return (
    <div className="name-suggestions">
      <div className="suggestion-heading"><span>{title}</span><small>Tap to use, then adjust</small></div>
      <div className="name-suggestion-list" role="group" aria-label={title}>
        {suggestions.map((suggestion) => (
          <button
            key={`${suggestion.source}-${suggestion.name}`}
            type="button"
            onClick={() => onChoose(suggestion)}
          >
            <span>{suggestion.source === 'Your history' ? <Icon name="clock" size={13} /> : <Icon name="sparkle" size={13} />}</span>
            <strong>{suggestion.name}</strong>
            <small>{suggestion.source}</small>
          </button>
        ))}
      </div>
    </div>
  );
}

function ExerciseLogger({
  history,
  editingEntry,
  onSave,
  onCancelEdit,
}: {
  history: FitnessLog[];
  editingEntry: FitnessLog | null;
  onSave: (draft: LogDraft) => Promise<boolean>;
  onCancelEdit: () => void;
}) {
  const initial = editingEntry?.exercise;
  const [name, setName] = useState(editingEntry?.name ?? '');
  const [exerciseType, setExerciseType] = useState<ExerciseLogDetails['exerciseType']>(initial?.exerciseType ?? 'Compound');
  const [muscleGroups, setMuscleGroups] = useState(initial?.muscleGroups.join(', ') ?? '');
  const [equipment, setEquipment] = useState(initial?.equipment ?? '');
  const [sets, setSets] = useState<SetDraft[]>(initial?.sets.map(makeSetDraft) ?? [makeSetDraft()]);
  const [supersetWith, setSupersetWith] = useState(initial?.supersetWith ?? '');
  const [exerciseTime, setExerciseTime] = useState('');
  const [suggestionsOpen, setSuggestionsOpen] = useState(true);
  const suggestions = useMemo(
    () => rankNameChoices(name, history, ['Strength'], exerciseTemplates.map((item) => item.name)),
    [history, name],
  );

  function applySuggestion(suggestion: ReturnType<typeof rankNameChoices>[number]) {
    setName(suggestion.name);
    if (suggestion.log?.exercise) {
      const details = suggestion.log.exercise;
      setExerciseType(details.exerciseType);
      setMuscleGroups(details.muscleGroups.join(', '));
      setEquipment(details.equipment ?? '');
      setSets(details.sets.map(makeSetDraft));
      setSupersetWith(details.supersetWith ?? '');
      setExerciseTime(suggestion.log.time);
    } else {
      const template = getExerciseTemplate(suggestion.name);
      if (template) {
        setExerciseType(template.exerciseType);
        setMuscleGroups(template.muscleGroups.join(', '));
        setEquipment(template.equipment);
      }
      setSets([makeSetDraft()]);
      setSupersetWith('');
      setExerciseTime('');
    }
    setSuggestionsOpen(false);
  }

  function updateSet(id: string, update: Partial<SetDraft>) {
    setSets((current) => current.map((set) => set.id === id ? { ...set, ...update } : set));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const now = new Date();
    const savedSets: ExerciseSet[] = sets.map((set) => ({
      id: set.id,
      setType: set.setType,
      ...(optionalNumber(set.reps) !== undefined ? { reps: optionalNumber(set.reps) } : {}),
      ...(set.repRange.trim() ? { repRange: set.repRange.trim() } : {}),
      ...(optionalNumber(set.weight) !== undefined ? { weight: optionalNumber(set.weight), weightUnit: set.weightUnit } : {}),
      ...(set.justBar ? { justBar: true } : {}),
      ...(optionalNumber(set.restSeconds) !== undefined ? { restSeconds: optionalNumber(set.restSeconds) } : {}),
      ...(set.toFailure ? { toFailure: true } : {}),
      ...(set.feel ? { feel: set.feel } : {}),
      ...(optionalNumber(set.rir) !== undefined ? { rir: optionalNumber(set.rir) } : {}),
      ...(set.spotter ? { spotter: true } : {}),
    }));
    const groups = muscleGroups.split(',').map((group) => group.trim()).filter(Boolean);
    const details: ExerciseLogDetails = {
      exerciseType,
      muscleGroups: groups,
      ...(equipment.trim() ? { equipment: equipment.trim() } : {}),
      sets: savedSets,
      ...(supersetWith.trim() ? { supersetWith: supersetWith.trim() } : {}),
    };
    const totalReps = savedSets.reduce((sum, set) => sum + (set.reps ?? 0), 0);
    const detail = [
      groups.length > 0 ? groups.join(', ') : exerciseType,
      savedSets.length > 0 ? `${savedSets.length} ${savedSets.length === 1 ? 'set' : 'sets'}` : '',
      totalReps > 0 ? `${totalReps} reps` : '',
    ].filter(Boolean).join(' · ');

    const saved = await onSave({
      name: name.trim(),
      kind: exerciseType === 'Stretch' ? 'Recovery' : 'Strength',
      detail,
      time: formatTime(now, exerciseTime),
      exercise: details,
    });
    if (!saved) return;
    setName('');
    setExerciseType('Compound');
    setMuscleGroups('');
    setEquipment('');
    setSets([makeSetDraft()]);
    setSupersetWith('');
    setExerciseTime('');
  }

  return (
    <form className="diary-entry-form exercise-form" onSubmit={save}>
      <div className="diary-form-intro">
        <span className="form-step">03</span>
        <div><strong>Build an exercise log</strong><small>Keep only what matters today. Sets can be bodyweight, bar-only or weighted.</small></div>
      </div>
      <div className="diary-field-grid">
        <label className="diary-field diary-field-wide">
          Exercise
          <input value={name} onChange={(event) => { setName(event.target.value); setSuggestionsOpen(true); }} onFocus={() => setSuggestionsOpen(true)} placeholder="Bench press, squat, stretch..." autoComplete="off" required />
        </label>
        <label className="diary-field">
          Time (optional)
          <input type="time" value={exerciseTime} onChange={(event) => setExerciseTime(event.target.value)} />
        </label>
      </div>
      {suggestionsOpen && suggestions.length > 0 && (
        <NameSuggestionList title={name.trim() ? 'MATCHING EXERCISES' : 'COMMON & RECENT'} suggestions={suggestions} onChoose={applySuggestion} />
      )}
      <div className="diary-field-grid exercise-meta-grid">
        <label className="diary-field">
          Movement
          <select value={exerciseType} onChange={(event) => setExerciseType(event.target.value as ExerciseLogDetails['exerciseType'])}>
            <option>Compound</option><option>Isolation</option><option>Bodyweight</option><option>Stretch</option>
          </select>
        </label>
        <label className="diary-field">
          Equipment
          <input value={equipment} onChange={(event) => setEquipment(event.target.value)} placeholder="Bodyweight, barbell..." />
        </label>
        <label className="diary-field diary-field-wide">
          Body parts (comma separated)
          <input value={muscleGroups} onChange={(event) => setMuscleGroups(event.target.value)} placeholder="e.g. Chest, triceps" />
        </label>
      </div>

      <div className="sets-editor">
        <div className="ingredient-editor-heading">
          <div><strong>Sets & reps</strong><small>Weight, rest, effort and spotting are all optional.</small></div>
          <button type="button" className="text-button" onClick={() => setSets((current) => [...current, makeSetDraft()])}><Icon name="plus" size={15} /> Add set</button>
        </div>
        <div className="exercise-sets">
          {sets.length === 0 && <p className="exercise-sets-empty">No sets logged. Add one only if you want to track sets and reps.</p>}
          {sets.map((set, index) => (
            <div className="exercise-set-card" key={set.id}>
              <div className="exercise-set-heading">
                <strong>Set {index + 1}</strong>
                <select aria-label={`Set ${index + 1} type`} value={set.setType} onChange={(event) => updateSet(set.id, { setType: event.target.value as ExerciseSet['setType'] })}>
                  <option>Working</option><option>Warm-up</option><option>Top</option>
                </select>
                <button type="button" className="remove-row-button" aria-label={`Remove set ${index + 1}`} onClick={() => setSets((current) => current.filter((item) => item.id !== set.id))}><Icon name="close" size={15} /></button>
              </div>
              <div className="exercise-set-fields">
                <label className="diary-field">Reps<input aria-label={`Set ${index + 1} reps`} type="number" min="0" value={set.reps} onChange={(event) => updateSet(set.id, { reps: event.target.value })} placeholder="—" /></label>
                <label className="diary-field">Rep range<input aria-label={`Set ${index + 1} rep range`} value={set.repRange} onChange={(event) => updateSet(set.id, { repRange: event.target.value })} placeholder="e.g. 8–12" /></label>
                <label className="diary-field">Weight<div className="inline-input-unit"><input aria-label={`Set ${index + 1} weight`} type="number" min="0" step="any" value={set.weight} onChange={(event) => updateSet(set.id, { weight: event.target.value })} placeholder="—" /><select aria-label={`Set ${index + 1} weight unit`} value={set.weightUnit} onChange={(event) => updateSet(set.id, { weightUnit: event.target.value as WeightUnit })}><option>kg</option><option>lb</option></select></div></label>
                <label className="diary-field">Rest (sec)<input aria-label={`Set ${index + 1} rest seconds`} type="number" min="0" value={set.restSeconds} onChange={(event) => updateSet(set.id, { restSeconds: event.target.value })} placeholder="—" /></label>
              </div>
              <div className="exercise-set-extra">
                <label className="check-label"><input type="checkbox" checked={set.justBar} onChange={(event) => updateSet(set.id, { justBar: event.target.checked })} /> Just the bar</label>
                <label className="check-label"><input type="checkbox" checked={set.toFailure} onChange={(event) => updateSet(set.id, { toFailure: event.target.checked })} /> To failure</label>
                <label className="check-label"><input type="checkbox" checked={set.spotter} onChange={(event) => updateSet(set.id, { spotter: event.target.checked })} /> Spotter</label>
                <label className="diary-field set-feel-field">How it felt
                  <select value={set.feel} onChange={(event) => updateSet(set.id, { feel: event.target.value })}>
                    <option value="">Not noted</option><option>Fresh</option><option>Steady</option><option>Tough</option><option>Stiff</option><option>Tired</option><option>Drowsy</option>
                  </select>
                </label>
                <label className="diary-field set-rir-field">Reps in reserve
                  <select value={set.rir} onChange={(event) => updateSet(set.id, { rir: event.target.value })}>
                    <option value="">Not noted</option><option value="0">0 — failure</option><option value="1">1</option><option value="2">2</option><option value="3">3+</option>
                  </select>
                </label>
              </div>
            </div>
          ))}
        </div>
      </div>
      <label className="diary-field superset-field">Superset with (optional)<input value={supersetWith} onChange={(event) => setSupersetWith(event.target.value)} placeholder="Exercise name" /></label>
      <SaveActions editing={Boolean(editingEntry)} onCancel={onCancelEdit} saveLabel="Log exercise" />
    </form>
  );
}

function SaveActions({
  editing,
  onCancel,
  saveLabel,
}: {
  editing: boolean;
  onCancel: () => void;
  saveLabel: string;
}) {
  return (
    <div className="diary-save-actions">
      {editing && <button type="button" className="secondary-button" onClick={onCancel}>Cancel edit</button>}
      <button type="submit" className="primary-button"><Icon name={editing ? 'check' : 'plus'} size={16} />{editing ? 'Save changes' : saveLabel}</button>
    </div>
  );
}

function DayTimeline({
  entries,
  onEdit,
  onDelete,
}: {
  entries: FitnessLog[];
  onEdit: (entry: FitnessLog) => void;
  onDelete: (entry: FitnessLog) => Promise<void>;
}) {
  return (
    <section className="panel day-timeline">
      <div className="panel-heading">
        <div><p className="eyebrow">A GENTLE RECORD</p><h2>Today&apos;s entries</h2></div>
        <span className="entry-count">{entries.length}</span>
      </div>
      {entries.length === 0 ? (
        <div className="timeline-empty"><span className="timeline-empty-mark"><Icon name="sparkle" size={18} /></span><strong>A fresh page</strong><p>Start with one small thing. The rest can wait.</p></div>
      ) : (
        <div className="diary-entries timeline-entries">
          {entries.map((entry) => (
            <article className="diary-entry timeline-entry" key={entry.id}>
              <span className={`log-icon ${entry.kind === 'Cardio' ? 'icon-blue' : entry.kind === 'Nutrition' ? 'icon-green' : entry.kind === 'Recovery' ? 'icon-pink' : 'icon-purple'}`}>
                <Icon name={entry.kind === 'Nutrition' ? 'apple' : entry.kind === 'Cardio' ? 'run' : entry.kind === 'Recovery' ? 'heart' : 'dumbbell'} size={17} />
              </span>
              <div className="entry-main"><strong>{entry.name}</strong><span>{entry.detail}</span></div>
              <span className="entry-time">{entry.time}</span>
              <div className="timeline-entry-actions">
                <button type="button" onClick={() => onEdit(entry)}>Edit</button>
                {entry.history && entry.history.length > 0 && (
                  <details className="entry-history">
                    <summary>History · {entry.history.length}</summary>
                    <div className="entry-history-list">
                      {entry.history.map((revision, index) => (
                        <div key={`${revision.editedAt}-${index}`}><strong>{revision.summary}</strong><span>{revision.snapshot.name} · {revision.snapshot.detail}</span><small>{revision.editedAt.slice(0, 16).replace('T', ' ')}</small></div>
                      ))}
                    </div>
                  </details>
                )}
                <DeleteEntryControl entryId={entry.id} name={entry.name} onDelete={() => onDelete(entry)} />
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
