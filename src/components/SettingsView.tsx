import React, { useState } from "react";
import { Check, Cloud, LogIn, LogOut, Save, Smartphone } from "lucide-react";
import type { User } from "firebase/auth";
import type { UserSettings } from "../types";
import { PWAInstallButton } from "./PWAInstallButton";
import { usePWAInstall } from "../hooks/usePWAInstall";

interface SettingsViewProps {
  settings: UserSettings;
  user: User | null;
  onSaveSettings: (next: UserSettings) => Promise<void>;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  user,
  onSaveSettings,
  onSignIn,
  onSignOut,
}) => {
  const [draft, setDraft] = useState<UserSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);
  const { isInstalled, isInstallable, isIOS } = usePWAInstall();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    await onSaveSettings(draft);
    setSaving(false);
    setSavedFlag(true);
    setTimeout(() => setSavedFlag(false), 2000);
  };

  return (
    <div className="max-w-3xl mx-auto px-6 py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Workspace Settings</h1>
        <p className="text-sm text-slate-400 mt-1">
          Configure editorial defaults, narrator voice, auto-save, and cloud synchronization.
        </p>
      </div>

      {/* Mobile App (PWA) Installation */}
      <section className="rounded-2xl eren-surface p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Smartphone className="w-5 h-5 text-cyan-400 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-sm font-semibold text-white">
              {isInstalled ? "Installed Mobile App Mode" : "Install EREN AI Mobile App"}
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              {isInstalled
                ? "Running in standalone app mode with offline document caching enabled."
                : isInstallable || isIOS
                ? "Install EREN AI on your home screen for full-screen mobile access and offline document editing."
                : "Open in Chrome (Android) or Safari (iOS) and choose Add to Home Screen to install EREN AI as a mobile app."}
            </p>
          </div>
        </div>
        <PWAInstallButton />
      </section>

      {/* Cloud Sync Account */}
      <section className="rounded-2xl eren-surface p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Cloud className="w-5 h-5 text-cyan-400 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-sm font-semibold text-white">
              {user ? "Cloud Workspace Connected" : "Local Workspace Mode"}
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              {user
                ? `Signed in as ${user.displayName || user.email}. Documents, version snapshots, and quiz scores sync to your cloud library.`
                : "Sign in with Google to synchronize your documents, version history, and exam scores across sessions."}
            </p>
          </div>
        </div>
        {user ? (
          <button
            onClick={onSignOut}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        ) : (
          <button
            onClick={onSignIn}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogIn className="w-3.5 h-3.5" />
            Sign In with Google
          </button>
        )}
      </section>

      {/* Preferences Form */}
      <form onSubmit={handleSubmit} className="rounded-2xl eren-surface p-6 space-y-5 text-sm">
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-slate-300 block">Display Name</label>
          <input
            type="text"
            value={draft.displayName}
            onChange={(e) => setDraft((d) => ({ ...d, displayName: e.target.value }))}
            className="w-full px-3 py-2 rounded-lg bg-[#050A18] border border-slate-700 text-white focus:outline-none focus:border-cyan-500"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300 block">
              Default Editorial Tone
            </label>
            <select
              value={draft.defaultTone}
              onChange={(e) =>
                setDraft((d) => ({
                  ...d,
                  defaultTone: e.target.value as UserSettings["defaultTone"],
                }))
              }
              className="w-full px-3 py-2 rounded-lg bg-[#050A18] border border-slate-700 text-white"
            >
              <option value="Professional">Professional</option>
              <option value="Academic">Academic</option>
              <option value="Executive">Executive</option>
              <option value="Concise">Concise</option>
              <option value="Accessible">Accessible</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300 block">
              Default Summary Length
            </label>
            <select
              value={draft.defaultSummaryLength}
              onChange={(e) =>
                setDraft((d) => ({
                  ...d,
                  defaultSummaryLength: e.target.value as UserSettings["defaultSummaryLength"],
                }))
              }
              className="w-full px-3 py-2 rounded-lg bg-[#050A18] border border-slate-700 text-white"
            >
              <option value="short">Short / Concise</option>
              <option value="medium">Medium / Balanced</option>
              <option value="detailed">Detailed / Comprehensive</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-300 block">
              AI Narrator Voice (TTS)
            </label>
            <select
              value={draft.ttsVoice}
              onChange={(e) =>
                setDraft((d) => ({
                  ...d,
                  ttsVoice: e.target.value as UserSettings["ttsVoice"],
                }))
              }
              className="w-full px-3 py-2 rounded-lg bg-[#050A18] border border-slate-700 text-white"
            >
              <option value="Kore">Kore (Clear Studio)</option>
              <option value="Puck">Puck (Bright Conversational)</option>
              <option value="Charon">Charon (Deep Authoritative)</option>
              <option value="Fenrir">Fenrir (Crisp Technical)</option>
              <option value="Zephyr">Zephyr (Calm Narrative)</option>
            </select>
          </div>

          <div className="flex items-end pb-2">
            <label className="flex items-center gap-2.5 text-xs text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.autoSaveEnabled}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, autoSaveEnabled: e.target.checked }))
                }
              />
              <span>Enable automatic document saving</span>
            </label>
          </div>
        </div>

        <div className="pt-2 flex items-center justify-end gap-3">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-medium text-white transition-colors cursor-pointer"
          >
            {savedFlag ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
            {savedFlag ? "Preferences Saved" : "Save Preferences"}
          </button>
        </div>
      </form>
    </div>
  );
};
