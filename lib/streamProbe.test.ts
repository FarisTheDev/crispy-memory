/**
 * Checks for keepPlayable — the function that caused the "1 verified server"
 * dead end. Run with: npx tsx lib/streamProbe.test.ts
 */
import { keepPlayable, type Probe } from "./streamProbe";

let pass = 0;
const failures: string[] = [];

function assert(name: string, cond: boolean, detail = "") {
  if (cond) pass++;
  else failures.push(`✗ ${name}${detail ? `\n    ${detail}` : ""}`);
}

const mk = (server: string, status: Probe["status"], playableUrl?: string) => ({
  server,
  link: `https://x/${server}`,
  probe: { status, reason: status, playableUrl } as Probe,
});

/* The exact regression: one verified server, several unverified ones.
   Previously the unverified ones were discarded, so a single failure left
   the viewer with nothing. They must now survive as fallbacks. */
const oneAlive = keepPlayable([
  mk("Moly", "alive", "https://cdn/a.m3u8"),
  mk("Watch/DL", "unknown"),
  mk("Play", "unknown"),
  mk("Broken", "dead"),
]);

assert("verified server kept", oneAlive.playable.some((s) => s.server === "Moly"));
assert(
  "unverified servers kept as fallbacks",
  oneAlive.playable.filter((s) => s.probe.status === "unknown").length === 2,
  `got ${oneAlive.playable.length} playable`,
);
assert("dead server dropped", !oneAlive.playable.some((s) => s.server === "Broken"));
assert("verified counted correctly", oneAlive.verifiedCount === 1);
assert("verified flag true", oneAlive.verified === true);
assert("dropped counted", oneAlive.dropped === 1);

/* Verified must come first so the default choice is the good one. */
assert("verified server is first", oneAlive.playable[0].server === "Moly");

/* Nothing verified: fallbacks still shown, flagged as unverified. */
const noneAlive = keepPlayable([mk("A", "unknown"), mk("B", "unknown"), mk("C", "dead")]);
assert("falls back when nothing verifies", noneAlive.playable.length === 2);
assert("verified flag false", noneAlive.verified === false);
assert("verifiedCount zero", noneAlive.verifiedCount === 0);

/* Everything dead: nothing playable, and that is honest. */
const allDead = keepPlayable([mk("A", "dead"), mk("B", "dead")]);
assert("all dead leaves nothing", allDead.playable.length === 0);

/* Empty input must not throw. */
const empty = keepPlayable([]);
assert("empty input safe", empty.playable.length === 0 && empty.dropped === 0);

if (failures.length) {
  console.error(failures.join("\n"));
  console.error(`\n${failures.length} failed, ${pass} passed`);
  process.exit(1);
}
console.log(`all ${pass} checks passed`);
