import { create } from 'zustand';

/**
 * Signed-out visitors who open a shared take can read it, but anything that
 * acts (rate, comment, follow, report) or navigates away asks them to sign in.
 * `returnTo` remembers where they were so we can send them back afterwards.
 */
type GuestState = {
  promptReason: string | null;
  returnTo: string | null;
  showPrompt: (reason: string) => void;
  hidePrompt: () => void;
  setReturnTo: (href: string | null) => void;
  /** Read and clear the saved destination. */
  takeReturnTo: () => string | null;
};

export const useGuestStore = create<GuestState>((set, get) => ({
  promptReason: null,
  returnTo: null,
  showPrompt: (promptReason) => set({ promptReason }),
  hidePrompt: () => set({ promptReason: null }),
  setReturnTo: (returnTo) => set({ returnTo }),
  takeReturnTo: () => {
    const href = get().returnTo;
    if (href) set({ returnTo: null });
    return href;
  },
}));
