# MaintainingMe

A mobile-first wellness journal built with Next.js, TypeScript, React, Tailwind CSS, and Firebase. It supports guest or email/password accounts, first-run profile setup, editable stats and preferences, and user-scoped Firestore data.

## Run locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Diary demo

The Diary supports date-specific nutrition, activity, exercise, goal check-ins, and multiple timed notes per day. Nutrition entries can be logged by name, with manual totals, or by ingredients; snacks support their own calorie and macro totals. The daily intake card compares logged calories with the user's optional target and shows remaining or over-target amounts. Static macro estimates and recipes are provided, and users can save reusable ingredients with their own macros. Past entries can be reused and edited, with previous versions available in their history. Users can remove individual ingredients, activity details, or exercise sets, and delete whole logs from the Diary or Archive. Activity logs support duration, effort, and custom metrics; exercise logs capture sets, reps, weight, and optional effort details.

Nutrition direction supports cutting, maintaining, or bulking. Calorie targets are user-defined; the app does not calculate or prescribe energy needs. Nutrition values are estimates, not verified product data or medical advice. Guest profiles are tied to their anonymous account; create an email/password account from Profile & settings to link and preserve guest progress. Signing out of an unlinked guest profile may make it difficult to recover. Archive visualizations use recorded weight, nutrition, and body-measurement data; no measurements are fabricated for an empty history.

## Awards and appearance

The Goals page includes a persistent award gallery. Tiered awards track strength sessions, weighted exercise sets, and diary entries; one-off awards are based on recorded goal check-ins, timed notes, exercise variety, profile setup, and activity streaks. Locked art is shown in grayscale, progress is displayed on each award, and new unlocks trigger confetti. The Home page highlights the next award. These awards use personal app data only; no rankings or world-record claims are made.

Light/dark appearance and accent color are separate profile preferences. Choose Jade, Ocean blue, Sport neon, Rustic clay, Matte charcoal, Pink, Purple, Red, Yellow, Cyan, or Cobalt in Profile & settings. Signed-in users can expand “Update email or password” when they want to change sign-in details.

## Firebase setup

The app's data shapes are in [`app/types/fitness.ts`](./app/types/fitness.ts), and Firebase initialization is isolated in `app/lib/firebase.ts`. Set up the Firebase project before running the app:

1. In the [Firebase Console](https://console.firebase.google.com/), create a project and register a **Web app**.
2. Enable **Cloud Firestore** and enable **Anonymous** and **Email/Password** in Firebase Authentication → Sign-in method.
3. Check that the six `NEXT_PUBLIC_FIREBASE_*` Web app settings in `.env.local` match the Firebase app config. These are client config values, not Admin credentials; never put a service-account key in a `NEXT_PUBLIC_` variable. Restart the dev server after changing them.
4. Publish [`firestore.rules`](./firestore.rules) in Firestore → Rules. It restricts reads and writes to the authenticated user's own `users/{uid}/...` documents. Do not switch to open rules.
5. Enable Firebase Storage and publish [`storage.rules`](./storage.rules) in Storage → Rules. These rules restrict profile-photo access to the matching signed-in user and limit uploads to images under 5 MB.

Data is scoped by UID: logs in `users/{uid}/logs`, timed notes in `users/{uid}/notes`, goals in `users/{uid}/goals`, goal check-ins in `users/{uid}/goalCheckIns`, profile settings in `users/{uid}/profile/settings`, weight measurements in `users/{uid}/weights`, body measurements in `users/{uid}/measurements`, and reusable ingredients in `users/{uid}/ingredients`. The profile photo is stored under `users/{uid}/profile/` in Firebase Storage. Existing date-keyed note documents are still read by the app.

Email changes request verification and may require a recent sign-in; password changes can also require a recent sign-in. Review your Firebase security, privacy, and regulatory requirements before entering sensitive health information; this demo does not claim health-data compliance.

## Design boundaries

- Personal bests are calculated from the user's own exercise logs. Bodyweight-normalized rankings and world-record percentiles are intentionally not shown until a verified benchmark dataset and source are selected.
- Archive charts cover weight, activity, daily calorie and macro intake, plus waist, hip, chest, neck, arm, thigh, body-fat, and lean-mass measurements when recorded.
- BMI is shown as an adult screening estimate with category ranges; it is not a diagnosis and cannot distinguish muscle from fat. The app does not infer a user's muscularity or prescribe nutrition targets.
- Exercises are logged individually; workout templates/splits and structured multi-exercise sessions are not implemented. Superset pairing is currently a free-text detail.
- The personal-best card shows a small, unfiltered set of the user's strongest logged values; it does not yet offer a selectable history period.
- Archive charts cover weight and active minutes, not nutrition or macro trends. The static food and recipe bank is a curated starter set rather than a comprehensive nutrition catalog.
- Cycle or hormone tracking is not enabled by default. Add it only as an explicit, optional feature with its own privacy review and clear user consent.
- No live food-data or workout APIs are used. Static suggestions and user-saved ingredients remain editable.

## First-deployment checklist

Before deploying, add the production and preview hostnames to Firebase Authentication's authorized domains, publish the Firestore and Storage rules above, and confirm the six Firebase Web app configuration values are set in Vercel for the intended environments. Keep `.env.local` private and never use Firebase Admin/service-account credentials in browser-visible variables. Test sign-in, guest-to-email account linking, profile-photo upload, and user-data isolation with separate accounts. Review privacy, health-data, and regulatory requirements before accepting sensitive information.

Import the repository into [Vercel](https://vercel.com/new) and deploy with the detected Next.js defaults. Vercel does not require an app-specific key for this setup.

## Project checks

```bash
npm run lint
npm run build
```
