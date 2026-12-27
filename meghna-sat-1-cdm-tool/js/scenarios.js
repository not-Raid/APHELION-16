// ═══════════════════════════════════════════════════════════════════
//  scenarios.js — PRESET DATA (the numbers the tool starts from)
//  ───────────────────────────────────────────────────────────────────
//  • "common"  = the OFFICIAL CDM-2026-884 case from the Starter Pack.
//                This is the case every team must demonstrate.
//  • The other two presets exist only so presenters/teammates can show
//    the other two verdicts quickly. They are labeled as examples.
//  • speed / heading are VISUALIZATION controls only (they move the
//    picture, they never change the decision). Speed default 7.5 km/s
//    is the LEO relative speed stated in the Starter Pack.
// ═══════════════════════════════════════════════════════════════════

window.CDM_SCENARIOS = {

  // ── Official common case: CDM-2026-884 (Starter Pack values) ──────
  common: {
    label: "CDM-2026-884 · official common case",
    cdm: "CDM-2026-884",
    sat: "Meghna-Sat 1 (LEO 540 km)",
    intruder: "Dead rocket fragment SL-16 DEB (~0.4 m)",
    tca: 26,          // hours to closest approach
    miss: 420,        // predicted miss distance, metres
    unc: 650,         // position uncertainty, ± metres
    pc: 0.00085,      // collision probability ≈ 1 in 1,176
    fuel: 18,         // % fuel remaining
    deadline: 14,     // burn upload deadline (hours from now)
    radar: 5,         // next fresh radar (hours from now)
    mission: 18,      // coastal flood-mapping pass (hours from now)
    speed: 7.5,       // VISUAL ONLY: debris relative speed, km/s
    heading: 35,      // VISUAL ONLY: debris approach angle, degrees
  },

  // ── Example preset: a clearly safe pass → MONITOR ONLY ────────────
  monitor: {
    label: "Example · safe pass → Monitor Only",
    cdm: "CDM-EXAMPLE-MONITOR",
    sat: "Meghna-Sat 1 (LEO 540 km)",
    intruder: "Catalogued debris fragment",
    tca: 30, miss: 2000, unc: 400, pc: 0.00001,
    fuel: 60, deadline: 16, radar: 6, mission: 20,
    speed: 7.5, heading: 35,
  },

  // ── Example preset: radar too late → IMMEDIATE AVOIDANCE BURN ─────
  burn: {
    label: "Example · radar too late → Immediate Burn",
    cdm: "CDM-EXAMPLE-BURN",
    sat: "Meghna-Sat 1 (LEO 540 km)",
    intruder: "Catalogued debris fragment",
    tca: 26, miss: 420, unc: 650, pc: 0.00085,
    fuel: 18, deadline: 14, radar: 20, mission: 18,
    speed: 7.5, heading: 35,
  },
};
