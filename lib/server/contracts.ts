/** Shared JSON contracts for the MELTDOWN HTTP API. */

export type GameMode = "standard" | "endless";
export type RunStatus = "active" | "won" | "lost" | "abandoned";
export type JsonPrimitive = string | number | boolean | null;
export type JsonValue =
  | JsonPrimitive
  | JsonValue[]
  | { [key: string]: JsonValue };
export type JsonRecord = Record<string, JsonValue>;

export type ApiErrorCode =
  | "AUTH_REQUIRED"
  | "BAD_JSON"
  | "INVALID_INPUT"
  | "NICKNAME_TAKEN"
  | "NOT_FOUND"
  | "REVISION_CONFLICT"
  | "RUN_UNVERIFIED"
  | "TOO_MANY_REQUESTS"
  | "WRONG_LOGIN"
  | "INTERNAL_ERROR";

export type ApiErrorResponse = {
  error: { code: ApiErrorCode; message: string; details?: JsonRecord };
};

export type UserProfile = { id: string; displayName: string };
/** Unlocks travel with the account; the client checks and merges them. */
export type MeResponse = { user: UserProfile | null; progress: JsonValue };
export type NicknameResponse = { free: boolean };
export type AccountRequest = { nickname: string; password: string };

export type CloudRun = {
  mode: GameMode;
  revision: number;
  snapshot: JsonRecord;
  status: RunStatus;
  updatedAt: string;
};
export type GetRunResponse = { run: CloudRun | null };
export type UpsertRunRequest = {
  expectedRevision: number;
  operationId: string;
  snapshot: JsonRecord;
  score: number;
  ante: number;
  status: RunStatus;
  rulesetVersion: number;
};
export type UpsertRunResponse = { revision: number };

export type GuestbookEntry = {
  id: string;
  authorName: string;
  message: string;
  rating: number;
  createdAt: string;
};
export type ListGuestbookResponse = { entries: GuestbookEntry[]; total: number; average: number | null };
export type CreateGuestbookRequest = { message: string; rating: number };
export type CreateGuestbookResponse = { entry: GuestbookEntry };

export type LeaderboardEntry = {
  rank: number;
  displayName: string;
  mode: GameMode;
  score: number;
  ante: number;
  mine: boolean;
};
export type ListLeaderboardResponse = { mode: GameMode; entries: LeaderboardEntry[] };
/** The server replays the snapshot and reads mode, score, and stage from that. */
export type SubmitLeaderboardRequest = { snapshot: JsonRecord };
export type SubmitLeaderboardResponse = { mode: GameMode; rank: number; improved: boolean };
