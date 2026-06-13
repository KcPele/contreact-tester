import { create } from "zustand";

export type LiveMember = {
  userId: string;
  name: string;
  email: string;
};

export type PresenceMember = LiveMember & {
  online: boolean;
  route: string | null;
  sessionId: string | null;
};

export type LiveSession = {
  id: string;
  ownerId: string;
  members: LiveMember[];
};

type EndedReason = "left" | "removed" | "ended";

type LiveSessionState = {
  /** My own userId (from the SSE hello) — null until connected. */
  myUserId: string | null;
  /** Online team members (includes me). */
  roster: PresenceMember[];
  /** The session I'm currently in, if any. */
  session: LiveSession | null;
  /**
   * Set when I exit a session (leave/kick/end) — drives the Keep-or-Clear
   * dialog. Cleared once the user chooses.
   */
  exited: { reason: EndedReason; byName?: string } | null;

  setMyUserId: (id: string) => void;
  setRoster: (roster: PresenceMember[]) => void;
  setSession: (session: LiveSession | null) => void;
  setExited: (exited: LiveSessionState["exited"]) => void;
};

export const useLiveSessionStore = create<LiveSessionState>()((set) => ({
  myUserId: null,
  roster: [],
  session: null,
  exited: null,
  setMyUserId: (myUserId) => set({ myUserId }),
  setRoster: (roster) => set({ roster }),
  setSession: (session) => set({ session }),
  setExited: (exited) => set({ exited }),
}));

export function inLiveSession(): boolean {
  return useLiveSessionStore.getState().session !== null;
}
