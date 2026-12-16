import { create } from 'zustand';
import type { Session } from '@supabase/supabase-js';

type AuthState = {
  session: Session | null;
  /** True once the persisted session has been read on launch. */
  initialized: boolean;
  /** Set when the user arrived via a password-recovery link. */
  recovering: boolean;
  setSession: (s: Session | null) => void;
  setInitialized: () => void;
  setRecovering: (v: boolean) => void;
};

export const useAuthStore = create<AuthState>((set) => ({
  session: null,
  initialized: false,
  recovering: false,
  setSession: (session) => set({ session }),
  setInitialized: () => set({ initialized: true }),
  setRecovering: (recovering) => set({ recovering }),
}));
