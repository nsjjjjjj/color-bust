import assert from "node:assert/strict";
import test from "node:test";
import { nicknameKey, nicknameProblem, passwordProblem } from "../lib/account-rules";
import { createPlayableRun, discardCards, playHand, startRound } from "../lib/game/engine";
import type { RunState } from "../lib/game/types";
import { CloudConflict, CloudRuns, continues, reconcile, stateKey, type SavedRun } from "../lib/ui/cloud-run";
import { NEW_PROGRESS, mergeProgress } from "../lib/ui/progress";

const begin = (seed: string) => startRound(createPlayableRun("standard", seed, { deckId: "core" }));
const further = (run: RunState) => discardCards(run, [run.hand[0].id]);
const saved = (run: RunState): SavedRun => ({ run, updatedAt: "2026-01-02T00:00:00Z", revision: 1 });
const isRun = (value: unknown): value is RunState => Boolean(value);
const lose = (run: RunState) => {
  let state = run;
  while (state.phase === "playing") state = playHand(state, [state.hand[0].id]).state;
  return state;
};

/** An account like the server keeps it: one slot, saved only over the revision the client knows. */
function fakeServer(initial: RunState | null = null) {
  const slot = { run: initial, revision: initial ? 1 : 0 };
  let inFlight = 0;
  const fetcher = (async (url: string, init?: RequestInit) => {
    assert.equal(++inFlight, 1, "requests must not overlap");
    await new Promise((resolve) => setTimeout(resolve, 2));
    inFlight -= 1;
    assert.match(url, /standard$/);
    if (init?.method !== "PUT") {
      return Response.json({ run: slot.run && { mode: "standard", revision: slot.revision, snapshot: slot.run, status: "active", updatedAt: "2026-01-02T00:00:00Z" } });
    }
    const body = JSON.parse(String(init.body));
    if (body.expectedRevision !== slot.revision) return Response.json({}, { status: 409 });
    slot.run = body.snapshot;
    slot.revision += 1;
    return Response.json({ revision: slot.revision });
  }) as typeof fetch;
  return { slot, fetcher };
}

test("a run is recognised as the continuation of its earlier state only", () => {
  const first = begin("a");
  const second = further(first);
  assert.ok(continues(second, first));
  assert.ok(!continues(first, second));
  assert.ok(!continues(begin("b"), first));
  assert.ok(!continues(discardCards(first, [first.hand[1].id]), second));
});

test("signing in picks the run to go on with, and asks when both could matter", () => {
  const mine = begin("mine");
  const other = begin("other");
  assert.equal(reconcile(mine, null, null), "keep-local");
  assert.equal(reconcile(null, saved(other), null), "take-remote");
  assert.equal(reconcile(null, saved(lose(other)), null), "keep-local");
  assert.equal(reconcile(further(mine), saved(mine), null), "keep-local");
  assert.equal(reconcile(mine, saved(further(mine)), null), "take-remote");
  assert.equal(reconcile(mine, saved(other), null), "ask");
  assert.equal(reconcile(mine, saved(other), stateKey(mine)), "take-remote");
  assert.equal(reconcile(lose(mine), saved(other), null), "keep-local");
});

test("progress made offline is never dropped without asking", () => {
  const start = begin("a");
  const here = further(start);
  const there = discardCards(start, [start.hand[1].id]);
  assert.equal(reconcile(here, saved(there), stateKey(start)), "ask");
  assert.equal(reconcile(here, saved(begin("other")), stateKey(start)), "ask");
});

test("quick saves go out in order and never conflict with themselves", async () => {
  const { slot, fetcher } = fakeServer();
  const cloud = new CloudRuns("p1", isRun, fetcher);
  const first = begin("a");
  const second = further(first);
  await Promise.all([cloud.save(first), cloud.save(second), cloud.save(second)]);
  assert.equal(slot.revision, 2);
  assert.equal(slot.run?.actionLog.length, second.actionLog.length);
});

test("an older copy of the same run is replaced without asking", async () => {
  const first = begin("a");
  const { slot, fetcher } = fakeServer(first);
  await new CloudRuns("p1", isRun, fetcher).save(further(first));
  assert.equal(slot.run?.actionLog.length, first.actionLog.length + 1);
});

test("another unfinished run is only replaced once the player agrees to that one", async () => {
  const other = begin("other");
  const { slot, fetcher } = fakeServer(other);
  const cloud = new CloudRuns("p1", isRun, fetcher);
  const mine = begin("mine");
  // The second save was already waiting when the first one ran into the conflict.
  const waiting = [cloud.save(mine), cloud.save(further(mine))];
  for (const save of waiting) await assert.rejects(save, CloudConflict);
  await assert.rejects(cloud.save(mine, "some-other-run"), CloudConflict);
  assert.equal(slot.run?.runId, other.runId);
  await cloud.save(mine, other.runId);
  assert.equal(slot.run?.runId, mine.runId);
});

test("a run seen at sign-in still needs an answer before a new game replaces it", async () => {
  const other = begin("other");
  const { slot, fetcher } = fakeServer(other);
  const cloud = new CloudRuns("p1", isRun, ((url: string, init?: RequestInit) =>
    url.endsWith("endless") ? Promise.resolve(Response.json({ run: null })) : fetcher(url, init)) as typeof fetch);
  assert.equal((await cloud.latest())?.run.runId, other.runId);
  await assert.rejects(cloud.save(begin("mine")), CloudConflict);
  cloud.adopt(other);
  await cloud.save(begin("mine"));
  assert.notEqual(slot.run?.runId, other.runId);
});

test("unlocks from a device and an account add up", () => {
  const device = { ...NEW_PROGRESS, cleared: ["core"] as const };
  const account = { ...NEW_PROGRESS, cleared: ["coolant"] as const, guideDone: true };
  const both = mergeProgress(device, account);
  assert.deepEqual([...both.cleared].sort(), ["coolant", "core"]);
  assert.equal(both.guideDone, true);
  assert.equal(mergeProgress(both, account), both);
});

test("sign-up rules", () => {
  assert.equal(nicknameProblem("노심_7"), null);
  assert.ok(nicknameProblem("a"));
  assert.ok(nicknameProblem("이름 띄어쓰기"));
  assert.ok(nicknameProblem("<b>x</b>"));
  assert.equal(nicknameKey(" Core "), nicknameKey("cORE"));
  assert.ok(passwordProblem("1234567"));
  assert.ok(passwordProblem("가".repeat(30)));
  assert.equal(passwordProblem("12345678"), null);
});
