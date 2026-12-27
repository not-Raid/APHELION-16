/**
 * Preloaded CDM scenarios for Meghna-Sat 1 (Educational Prototype).
 * Uses the locked 10-input schema:
 *  - missM       : Predicted miss distance (meters)
 *  - sigmaM      : Position uncertainty ±1σ (meters)
 *  - velocityKmS : Relative debris velocity (km/s)
 *  - pc          : Collision probability (0 to 1)
 *  - tcaH        : Time to Closest Approach (hours)
 *  - ageH        : Age of current CDM data (hours)
 *  - radarEtaH   : Next radar update ETA (hours, null if none expected)
 *  - deadlineH   : Burn upload deadline (hours)
 *  - fuelPct     : Remaining spacecraft fuel (%)
 *  - conflict    : Conflicting CDM updates flag (boolean)
 */

export const SCENARIOS = {
  "CDM-2026-884": {
    cdmId: "CDM-2026-884",
    title: "Common Sample Case — Meghna-Sat 1 vs. SL-16 DEB",
    satellite: "Meghna-Sat 1 (Active EO Satellite, 540 km LEO)",
    intruder: "Dead Rocket Fragment SL-16 DEB (~0.4 m, Uncontrollable)",
    missionTask: "Coastal flood-mapping pass over southern Bangladesh in 18h",
    missM: 420,
    sigmaM: 650,
    velocityKmS: 7.5,
    pc: 8.5e-4,
    tcaH: 26,
    ageH: 4,
    radarEtaH: 5,
    deadlineH: 14,
    fuelPct: 18,
    conflict: false,
  },
  "LOW-RISK-MONITOR": {
    cdmId: "CDM-2026-881",
    title: "Low Risk — Fresh Data & Wide Miss Margin",
    missM: 2800,
    sigmaM: 320,
    velocityKmS: 7.2,
    pc: 3.2e-6,
    tcaH: 24,
    ageH: 1.5,
    radarEtaH: 5,
    deadlineH: 10,
    fuelPct: 68,
    conflict: false,
  },
  "WAIT-FOR-RADAR": {
    cdmId: "CDM-2026-890",
    title: "Uncertain & Conflicting — Radar Arrives Before Deadline",
    missM: 510,
    sigmaM: 780,
    velocityKmS: 7.8,
    pc: 2.1e-4,
    tcaH: 16,
    ageH: 8,
    radarEtaH: 3,
    deadlineH: 7.5,
    fuelPct: 18,
    conflict: true,
  },
  "IMMEDIATE-BURN": {
    cdmId: "CDM-2026-895",
    title: "Critical Risk — Radar Too Late Before Upload Deadline",
    missM: 180,
    sigmaM: 450,
    velocityKmS: 7.6,
    pc: 2.4e-3,
    tcaH: 9,
    ageH: 5,
    radarEtaH: 6.5,
    deadlineH: 4,
    fuelPct: 35,
    conflict: false,
  },
};
