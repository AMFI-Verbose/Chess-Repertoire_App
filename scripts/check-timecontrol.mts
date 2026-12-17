/**
 * Verifies time-control classification and labels. Untimed games come from two
 * sources — the engine's "unlimited" and a challenge's "correspondence" — and
 * both must land in correspondence and read "No clock" instead of leaking the
 * raw id onto the profile or game list.
 *
 * Run with: npx tsx scripts/check-timecontrol.mts
 */
import {
  timeControlCategory,
} from "../src/lib/player-ratings";
import {
  TIME_CONTROLS,
  isUntimedTimeControl,
  timeControlLabel,
} from "../src/lib/gameOptions";

let failures = 0;
const fail = (message: string) => {
  console.error(`✗ ${message}`);
  failures += 1;
};

const categoryCases: [string, string][] = [
  ["unlimited", "correspondence"],
  ["correspondence", "correspondence"],
  ["1+0", "bullet"],
  ["2+1", "bullet"],
  ["3+0", "blitz"],
  ["3+2", "blitz"],
  ["5+0", "blitz"],
  ["10+0", "rapid"],
  ["10+5", "rapid"],
  ["15+10", "rapid"],
  ["30+0", "classical"],
  ["30+20", "classical"],
];

for (const [raw, expected] of categoryCases) {
  const actual = timeControlCategory(raw);
  if (actual !== expected) fail(`${raw}: classified ${actual}, expected ${expected}`);
}

for (const raw of ["unlimited", "correspondence"]) {
  if (!isUntimedTimeControl(raw)) fail(`${raw}: should be untimed`);
  if (timeControlLabel(raw) !== "No clock") fail(`${raw}: label should be "No clock"`);
}

for (const control of TIME_CONTROLS) {
  if (control.id === "unlimited") continue;
  if (isUntimedTimeControl(control.id)) fail(`${control.id}: clocked control marked untimed`);
  if (timeControlLabel(control.id) !== control.label) {
    fail(`${control.id}: label ${timeControlLabel(control.id)} !== ${control.label}`);
  }
}

if (failures > 0) {
  console.error(`${failures} problem(s)`);
  process.exit(1);
}
console.log("Time-control categories and labels are correct.");
