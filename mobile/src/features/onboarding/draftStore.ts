import { create } from 'zustand';

type Draft = {
  suggestedName: string | null;
  username: string;
  displayName: string;
  bio: string;
  avatarPath: string | null;
  avatarLocalUri: string | null;
  setSuggestedName: (n: string) => void;
  setProfile: (p: { username: string; displayName: string; bio: string; avatarPath: string | null; avatarLocalUri: string | null }) => void;
  reset: () => void;
};

const initial = { suggestedName: null, username: '', displayName: '', bio: '', avatarPath: null, avatarLocalUri: null };

/** Holds onboarding answers between steps (in memory only). */
export const useOnboardingDraft = create<Draft>((set) => ({
  ...initial,
  setSuggestedName: (suggestedName) => set({ suggestedName }),
  setProfile: (p) => set(p),
  reset: () => set(initial),
}));
