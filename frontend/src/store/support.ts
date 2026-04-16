import { create } from 'zustand';

interface SupportState {
  isOpen: boolean;
  // Whether to go straight to "new ticket" form after opening (used for guests
  // and explicit "new request" triggers).
  startInNew: boolean;
  open: (opts?: { startInNew?: boolean }) => void;
  close: () => void;
}

export const useSupportStore = create<SupportState>((set) => ({
  isOpen: false,
  startInNew: false,
  open: (opts) => set({ isOpen: true, startInNew: !!opts?.startInNew }),
  close: () => set({ isOpen: false, startInNew: false }),
}));
