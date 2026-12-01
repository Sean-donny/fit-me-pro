'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { handleDialogKeyDown, useDialogFocus } from '../hooks/use-dialog-focus';
import { colorPaletteOptions, type ColorPalette, type UserProfile } from '../types/fitness';
import { Icon } from './app-icon';

function messageFromError(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.';
}

export function AccountAccessView({
  theme,
  colorPalette,
  initialError,
  onSignIn,
  onCreateAccount,
  onGuest,
}: {
  theme: 'dark' | 'light';
  colorPalette: ColorPalette;
  initialError: string;
  onSignIn: (email: string, password: string) => Promise<void>;
  onCreateAccount: (email: string, password: string) => Promise<void>;
  onGuest: () => Promise<void>;
}) {
  const [mode, setMode] = useState<'sign-in' | 'create'>('sign-in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'sign-in') await onSignIn(email.trim(), password);
      else await onCreateAccount(email.trim(), password);
    } catch (caught) {
      setError(messageFromError(caught));
    } finally {
      setBusy(false);
    }
  }

  async function continueAsGuest() {
    setError('');
    setBusy(true);
    try {
      await onGuest();
    } catch (caught) {
      setError(messageFromError(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="app-shell account-access-shell" data-theme={theme} data-palette={colorPalette}>
      <section className="account-access-card">
        <Link className="brand account-access-brand" href="/">
          <span className="brand-mark" aria-hidden="true">m</span>
          <span>maintaining<span className="brand-light">me</span></span>
        </Link>
        <p className="eyebrow">A LITTLE PROGRESS, EVERY DAY</p>
        <h1>{mode === 'sign-in' ? 'Welcome back' : 'Create your space'}</h1>
        <p className="heading-subtitle">
          Your diary, goals, and progress stay together in your personal wellness space.
        </p>
        {initialError && <p className="account-form-error" role="alert">{initialError}</p>}
        <form className="account-form" onSubmit={submit}>
          <label className="diary-field">
            Email
            <input
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </label>
          <label className="diary-field">
            Password
            <input
              type="password"
              autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'}
              minLength={6}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </label>
          {error && <p className="account-form-error" role="alert">{error}</p>}
          <button className="primary-button account-submit" type="submit" disabled={busy}>
            {busy ? 'Please wait…' : mode === 'sign-in' ? 'Sign in' : 'Create account'}
          </button>
        </form>
        <button
          type="button"
          className="account-mode-button"
          onClick={() => {
            setMode((current) => current === 'sign-in' ? 'create' : 'sign-in');
            setError('');
          }}
        >
          {mode === 'sign-in' ? 'New here? Create an account' : 'Already have an account? Sign in'}
        </button>
        <div className="account-access-divider"><span>OR</span></div>
        <button type="button" className="secondary-button account-guest" onClick={continueAsGuest} disabled={busy}>
          Continue as guest
        </button>
        <p className="account-access-footnote">Create an account to keep your progress available when you change devices.</p>
      </section>
    </main>
  );
}

export function ProfileDialog({
  mode,
  profile,
  email,
  isAnonymous,
  onSave,
  onClose,
  returnFocusRef,
  onPhotoUpload,
  onCreateAccount,
  onAccountUpdate,
  onSignOut,
}: {
  mode: 'onboarding' | 'settings';
  profile: UserProfile;
  email: string | null;
  isAnonymous: boolean;
  onSave: (profile: UserProfile) => Promise<void>;
  onClose?: () => void;
  returnFocusRef?: { current: HTMLElement | null };
  onPhotoUpload: (file: File) => Promise<void>;
  onCreateAccount: (email: string, password: string) => Promise<void>;
  onAccountUpdate: (email: string, password: string) => Promise<void>;
  onSignOut: () => Promise<void>;
}) {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [unitSystem, setUnitSystem] = useState(profile.preferences.unitSystem);
  const [theme, setTheme] = useState(profile.preferences.theme);
  const [colorPalette, setColorPalette] = useState(profile.preferences.colorPalette);
  const [currentWeight, setCurrentWeight] = useState(
    profile.currentWeightKg === null ? '' : formatWeightValue(profile.currentWeightKg, unitSystem),
  );
  const [goalWeight, setGoalWeight] = useState(
    profile.goalWeightKg === null ? '' : formatWeightValue(profile.goalWeightKg, unitSystem),
  );
  const [height, setHeight] = useState(
    profile.heightCm === null ? '' : formatHeightValue(profile.heightCm, unitSystem),
  );
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const dialogRef = useDialogFocus<HTMLElement>(returnFocusRef);

  function changeUnitSystem(next: 'metric' | 'imperial') {
    if (next === unitSystem) return;
    const from = unitSystem === 'metric' ? 'kg' : 'lb';
    const to = next === 'metric' ? 'kg' : 'lb';
    const current = Number(currentWeight);
    const goal = Number(goalWeight);
    const heightValue = Number(height);
    if (Number.isFinite(current) && current > 0) setCurrentWeight(convertWeight(current, from, to).toFixed(1));
    if (Number.isFinite(goal) && goal > 0) setGoalWeight(convertWeight(goal, from, to).toFixed(1));
    if (Number.isFinite(heightValue) && heightValue > 0) {
      setHeight(convertHeight(heightValue, unitSystem, next).toFixed(1));
    }
    setUnitSystem(next);
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setMessage('');
    const currentValue = optionalPositiveNumber(currentWeight);
    const goalValue = optionalPositiveNumber(goalWeight);
    const heightValue = optionalPositiveNumber(height);
    if (currentWeight.trim() && currentValue === null) {
      setError('Enter a current weight greater than zero, or leave it blank.');
      return;
    }
    if (goalWeight.trim() && goalValue === null) {
      setError('Enter a goal weight greater than zero, or leave it blank.');
      return;
    }
    if (height.trim() && heightValue === null) {
      setError('Enter a height greater than zero, or leave it blank.');
      return;
    }
    if (!displayName.trim()) {
      setError('Add a name so your space feels like yours.');
      return;
    }

    const currentWeightKg = currentValue === null ? null : toKilograms(currentValue, unitSystem);
    const goalWeightKg = goalValue === null ? null : toKilograms(goalValue, unitSystem);
    const heightCm = heightValue === null ? null : toCentimeters(heightValue, unitSystem);
    const nextProfile: UserProfile = {
      ...profile,
      displayName: displayName.trim(),
      currentWeightKg,
      goalWeightKg,
      goalStartWeightKg: goalWeightKg !== profile.goalWeightKg
        ? currentWeightKg
        : profile.goalStartWeightKg,
      heightCm,
      onboardingComplete: true,
      preferences: { theme, colorPalette, unitSystem },
    };

    setBusy(true);
    try {
      await onSave(nextProfile);
      setMessage(mode === 'onboarding' ? 'Your space is ready.' : 'Profile saved.');
      if (mode === 'settings') onClose?.();
    } catch (caught) {
      setError(messageFromError(caught));
    } finally {
      setBusy(false);
    }
  }

  async function handlePhotoChange(file?: File) {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Choose an image file for your profile photo.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Choose an image smaller than 5 MB.');
      return;
    }
    setError('');
    setMessage('');
    setBusy(true);
    try {
      await onPhotoUpload(file);
      setMessage('Profile photo updated.');
    } catch (caught) {
      setError(messageFromError(caught));
    } finally {
      setBusy(false);
    }
  }

  async function submitAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setMessage('');
    if (!isAnonymous && !newEmail.trim() && !newPassword) {
      setError('Enter a new email address or password to continue.');
      return;
    }
    setBusy(true);
    try {
      if (isAnonymous) await onCreateAccount(newEmail.trim(), newPassword);
      else await onAccountUpdate(newEmail.trim(), newPassword);
      setNewEmail('');
      setNewPassword('');
      setMessage(isAnonymous
        ? 'Your guest progress is now linked to your account.'
        : 'Sign-in changes saved. If you changed your email, check your inbox to verify it.');
    } catch (caught) {
      setError(messageFromError(caught));
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    setError('');
    setBusy(true);
    try {
      await onSignOut();
    } catch (caught) {
      setError(messageFromError(caught));
      setBusy(false);
    }
  }

  const isOnboarding = mode === 'onboarding';

  return (
    <div className="account-modal-layer">
      {isOnboarding
        ? <div className="account-modal-backdrop" />
        : <button className="account-modal-backdrop" type="button" aria-label="Close settings" onClick={onClose} />}
      <section
        ref={dialogRef}
        className={`account-modal ${isOnboarding ? 'onboarding-modal' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="account-modal-title"
        aria-describedby="account-modal-description"
        tabIndex={-1}
        onKeyDown={(event) => handleDialogKeyDown(event, onClose)}
      >
        <div className="account-modal-heading">
          <div>
            <p className="eyebrow">{isOnboarding ? 'MAKE IT YOURS' : 'YOUR ACCOUNT'}</p>
            <h2 id="account-modal-title">{isOnboarding ? 'Welcome to your space' : 'Profile & settings'}</h2>
            <p id="account-modal-description">{isOnboarding ? 'A few details help make your progress meaningful. You can change them any time.' : 'Update your profile, stats, and appearance.'}</p>
          </div>
          {!isOnboarding && <button type="button" className="icon-button" aria-label="Close settings" onClick={onClose}><Icon name="close" size={17} /></button>}
        </div>

        {!isOnboarding && (
          <div className="profile-photo-row">
            {profile.photoURL
              ? <span className="profile-photo-preview profile-photo-image" role="img" aria-label="Profile photo" style={{ backgroundImage: `url("${profile.photoURL}")` }} />
              : <Image
                  className="profile-photo-preview profile-photo-default"
                  src="/default%20profile%20pic/user-default-profile-pic.webp"
                  alt=""
                  width={48}
                  height={48}
                />}
            <div>
              <strong>Profile photo</strong>
              <small>JPG, PNG, GIF or WebP · up to 5 MB</small>
            </div>
            <label className="secondary-button photo-upload-button">
              {busy ? 'Uploading…' : 'Upload'}
              <input type="file" accept="image/*" disabled={busy} onChange={(event) => void handlePhotoChange(event.target.files?.[0])} />
            </label>
          </div>
        )}

        <form className="profile-form" onSubmit={saveProfile}>
          <label className="diary-field">
            Display name
            <input value={displayName} onChange={(event) => setDisplayName(event.target.value)} autoComplete="name" required />
          </label>
          <div className="profile-form-grid">
            <label className="diary-field">
              Units
              <select value={unitSystem} onChange={(event) => changeUnitSystem(event.target.value as 'metric' | 'imperial')}>
                <option value="metric">Metric · kg / cm</option>
                <option value="imperial">Imperial · lb / in</option>
              </select>
            </label>
            <label className="diary-field">
              Appearance
              <select value={theme} onChange={(event) => setTheme(event.target.value as 'dark' | 'light')}>
                <option value="dark">Dark</option>
                <option value="light">Light</option>
              </select>
            </label>
            <label className="diary-field">
              Color palette
              <select value={colorPalette} onChange={(event) => setColorPalette(event.target.value as ColorPalette)}>
                {colorPaletteOptions.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </label>
            <label className="diary-field">
              Current weight ({unitSystem === 'metric' ? 'kg' : 'lb'})
              <input type="number" min="0.1" step="0.1" value={currentWeight} onChange={(event) => setCurrentWeight(event.target.value)} placeholder="Optional" />
            </label>
            <label className="diary-field">
              Goal weight ({unitSystem === 'metric' ? 'kg' : 'lb'})
              <input type="number" min="0.1" step="0.1" value={goalWeight} onChange={(event) => setGoalWeight(event.target.value)} placeholder="Optional" />
            </label>
            <label className="diary-field">
              Height ({unitSystem === 'metric' ? 'cm' : 'in'})
              <input type="number" min="1" step="0.1" value={height} onChange={(event) => setHeight(event.target.value)} placeholder="Optional" />
            </label>
          </div>
          {error && <p className="account-form-error" role="alert">{error}</p>}
          {message && <p className="account-form-message" role="status">{message}</p>}
          <div className="account-modal-actions">
            {!isOnboarding && <button type="button" className="secondary-button" onClick={onClose}>Cancel</button>}
            <button type="submit" className="primary-button" disabled={busy}>{busy ? 'Saving…' : isOnboarding ? 'Continue to your diary' : 'Save profile'}</button>
          </div>
        </form>

        {!isOnboarding && (
          <div className="account-management">
            <div>
              <p className="eyebrow">SIGN-IN DETAILS</p>
              <strong>{isAnonymous ? 'Guest profile' : email ?? 'Account'}</strong>
              <small>{isAnonymous ? 'Create an account to keep your guest progress across devices.' : 'Change your sign-in details only when you need to.'}</small>
            </div>
            {isAnonymous ? (
              <form className="account-form account-update-form" onSubmit={submitAccount}>
                <label className="diary-field">
                  Email
                  <input type="email" autoComplete="email" value={newEmail} onChange={(event) => setNewEmail(event.target.value)} required />
                </label>
                <label className="diary-field">
                  Password
                  <input type="password" autoComplete="new-password" minLength={6} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} required />
                </label>
                <button className="secondary-button" type="submit" disabled={busy}>{busy ? 'Creating account…' : 'Create account & keep progress'}</button>
              </form>
            ) : (
              <details className="account-update-details">
                <summary>Update email or password</summary>
                <form className="account-form account-update-form" onSubmit={submitAccount}>
                  <label className="diary-field">
                    New email
                    <input type="email" autoComplete="email" value={newEmail} onChange={(event) => setNewEmail(event.target.value)} />
                  </label>
                  <label className="diary-field">
                    New password
                    <input type="password" autoComplete="new-password" minLength={6} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} />
                  </label>
                  <button className="secondary-button" type="submit" disabled={busy}>{busy ? 'Updating…' : 'Save sign-in changes'}</button>
                </form>
              </details>
            )}
            {isAnonymous && <p className="account-warning">To use an existing account, sign out below and choose Sign in on the welcome screen. Guest data does not merge automatically; create an account here to keep this diary.</p>}
            <div className="account-signout">
              {isAnonymous && confirmSignOut && <p className="account-warning">Guest progress is tied to this browser profile. Create an account first to keep it. Sign out anyway?</p>}
              <button
                type="button"
                className="text-button signout-button"
                disabled={busy}
                onClick={() => isAnonymous && !confirmSignOut ? setConfirmSignOut(true) : void signOut()}
              >
                {confirmSignOut ? 'Confirm sign out' : 'Sign out'}
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

function optionalPositiveNumber(value: string) {
  if (!value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function convertWeight(value: number, from: 'kg' | 'lb', to: 'kg' | 'lb') {
  if (from === to) return value;
  return from === 'kg' ? value * 2.2046226218 : value / 2.2046226218;
}

function formatWeightValue(kilograms: number, unit: 'metric' | 'imperial') {
  return (unit === 'metric' ? kilograms : convertWeight(kilograms, 'kg', 'lb')).toFixed(1);
}

function toKilograms(value: number, unit: 'metric' | 'imperial') {
  return unit === 'metric' ? value : convertWeight(value, 'lb', 'kg');
}

function formatHeightValue(centimeters: number, unit: 'metric' | 'imperial') {
  return (unit === 'metric' ? centimeters : centimeters / 2.54).toFixed(1);
}

function convertHeight(value: number, from: 'metric' | 'imperial', to: 'metric' | 'imperial') {
  if (from === to) return value;
  return from === 'metric' ? value / 2.54 : value * 2.54;
}

function toCentimeters(value: number, unit: 'metric' | 'imperial') {
  return unit === 'metric' ? value : value * 2.54;
}
