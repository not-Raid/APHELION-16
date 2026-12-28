// ═══════════════════════════════════════════════════════════════════
//  logic.js — THE DECISION ENGINE (pure logic, no page/DOM code here)
//  ───────────────────────────────────────────────────────────────────
//  This file only answers questions like "does the path overlap?" and
//  "which verdict does that lead to?". It never touches the screen.
//  app.js asks questions here; scenarios.js supplies data here.
//
//  RULES THE TEAM CHOSE (config block below):
//    • Pc threshold  1×10⁻⁴ (1 in 10,000) — Starter Pack / NASA reference
//    • Extreme Pc    1×10⁻² (1 in 100)    — our escalation line: burn now
//    • Radar margin  ≥ 2 h spare after fresh radar, before the deadline
//    • Critical time deadline ≤ 6 h away counts as critical pressure
//    • Fuel floor    below 10% a burn is very costly
// ═══════════════════════════════════════════════════════════════════

window.CDMLogic = (() => {
  "use strict";

  // ── 1 · CONFIG — the team's threshold choices ─────────────────────
  const PC_THRESHOLD = 1e-4;     // 1 in 10,000 → maneuver planning begins
  const EXTREME_PC = 1e-2;       // 1 in 100 → burn without waiting
  const RADAR_MARGIN_MIN = 2;    // min spare hours needed after radar arrives
  const CRITICAL_DEADLINE = 6;   // hours: deadline this close = critical pressure
  const FUEL_MIN = 10;           // % fuel below which a burn is very costly

  // ── 2 · VALIDATION RULES — physically possible ranges per field ───
  // A judge can type anything; we refuse impossible values (negative
  // uncertainty, Pc > 1, fuel > 100%, empty) instead of deciding on them.
  const RULES = [
    { id: "cdm",      label: "Alert ID",              type: "text" },
    { id: "sat",      label: "Protected satellite",   type: "text" },
    { id: "intruder", label: "Intruder object",       type: "text" },
    { id: "tca",      label: "Time to TCA",           min: 0 },
    { id: "miss",     label: "Predicted miss",        min: 0 },
    { id: "unc",      label: "Position uncertainty",  min: 0 },
    { id: "pc",       label: "Collision probability", min: 0, max: 1 },
    { id: "fuel",     label: "Fuel remaining",        min: 0, max: 100 },
    { id: "deadline", label: "Burn upload deadline",  min: 0 },
    { id: "radar",    label: "Next fresh radar",      min: 0 },
    { id: "mission",  label: "Scheduled mission",     min: 0 },
  ];

  // Escape user-typed text before it is shown via innerHTML (injection-proof).
  function escapeHtml(s) {
    return String(s ?? "").replace(/[&<>"']/g, c =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  // validate(rawValues) → array of human-readable error strings.
  // Empty array = every input is physically valid.
  // rawValues is { fieldId: "typed string", ... } straight from the form.
  function validate(rawValues) {
    const errors = [];
    for (const r of RULES) {
      const raw = String(rawValues[r.id] ?? "").trim();
      if (r.type === "text") {
        if (raw === "") errors.push(`<b>${r.label}:</b> cannot be empty`);
        continue;
      }
      if (raw === "") { errors.push(`<b>${r.label}:</b> enter a number`); continue; }
      // Strict whole-string number: rejects "12abc", "0x10", "1,000", "--5"
      // (parseFloat alone would silently accept "12abc" as 12).
      if (!/^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(raw)) {
        errors.push(`<b>${r.label}:</b> "${escapeHtml(raw)}" is not a valid number`);
        continue;
      }
      const v = Number(raw);
      if (r.min !== undefined && v < r.min) {
        errors.push(`<b>${r.label}:</b> must be ${r.min === 0 ? "0 or more" : r.min + " or more"} — you entered ${v}`);
        continue;
      }
      if (r.max !== undefined && v > r.max) {
        errors.push(`<b>${r.label}:</b> must be between ${r.min} and ${r.max} — you entered ${v}`);
        continue;
      }
    }
    return errors;
  }

  // ── 3 · HELPERS — number formatting for display only ──────────────
  // 0.00085 → "8.50 × 10⁻⁴" (scientific notation for tiny probabilities)
  function fmtSci(x) {
    if (x === 0) return "0";
    const e = Math.floor(Math.log10(Math.abs(x)));
    const m = (x / Math.pow(10, e)).toFixed(2);
    return m + " × 10" + sup(e);
  }
  function sup(n) {
    const map = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴",
                  "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
    return String(n).split("").map(c => map[c] || c).join("");
  }
  // 0.00085 → "1 in 1,176" (plain-language odds)
  function ratio(x) {
    if (x <= 0) return "no risk";
    return "1 in " + Math.round(1 / x).toLocaleString();
  }

  // ── 4 · decide(v) — THE 3 TESTS + VERDICT TABLE ───────────────────
  // v = numbers read from the form:
  //   { tca, miss, unc, pc, fuel, deadline, radar, mission }
  // Returns everything the screen needs: the verdict (green/amber/red),
  // plus each test's result so the decision trace can explain itself.
  //
  // Test ① overlap?      miss < uncertainty  (paths may intersect)
  // Test ② threshold?    Pc ≥ 1×10⁻⁴         (planning required?)
  //        extreme?      Pc ≥ 1×10⁻²         (1 in 100 → burn at once)
  // Test ③ timing?       radar before deadline, margin ≥ 2 h, not critical
  //
  // Verdict table (first match wins, top to bottom):
  //   extreme Pc                    → RED    burn now
  //   Pc above + timing bad         → RED    burn now (no time to wait)
  //   Pc below threshold            → GREEN  monitor only
  //   Pc above + timing OK          → AMBER  prep & wait for fresh radar
  function decide(v) {
    const { tca, miss, unc, pc, fuel, deadline, radar, mission } = v;

    // Test ① — do the predicted paths overlap within the uncertainty?
    const overlap = miss < unc;

    // Test ② — is Pc above the maneuver-planning threshold?
    const pcAbove = pc >= PC_THRESHOLD;
    const extremePc = pc >= EXTREME_PC;

    // Test ③ — will fresh radar arrive safely before the deadline?
    const radarBeforeDeadline = radar < deadline;
    const radarMargin = deadline - radar;               // spare hours after radar
    const timeCritical = deadline <= CRITICAL_DEADLINE; // deadline dangerously close
    const timingBad = !radarBeforeDeadline ||
                      radarMargin < RADAR_MARGIN_MIN ||
                      timeCritical;

    const fuelOk = fuel >= FUEL_MIN;
    const missionBeforeTca = mission < tca;

    // ── Verdict table ────────────────────────────────────────────────
    let level, title, why;
    if (extremePc) {
      level = "red";
      title = "Immediate Avoidance Burn";
      why = "Collision probability is <b>extreme</b> — " + fmtSci(pc) + " (" + ratio(pc) +
            "), at or above our 1-in-100 escalation line. At this risk level the chance of losing " +
            "the satellite outweighs the fuel cost of burning now, so do not wait for fresh radar.";
    } else if (pcAbove && timingBad) {
      level = "red";
      title = "Immediate Avoidance Burn";
      why = "Pc is above threshold" +
            (overlap ? " <i>and</i> the uncertainty bubble overlaps the predicted miss" : "") +
            ", but fresh radar will not arrive safely before the burn upload deadline" +
            (timeCritical ? " and time pressure is critical" : "") +
            ". Waiting risks missing the upload window — plan the avoidance burn now.";
    } else if (!pcAbove) {
      level = "green";
      title = "Monitor Only";
      why = overlap
        ? "Pc is <b>below</b> the 1-in-10,000 maneuver-planning threshold, so no avoidance action is " +
          "warranted even though the uncertainty bubble still overlaps the predicted miss. Overlap only " +
          "means a collision cannot be ruled out geometrically; in this simplified model the estimated " +
          "probability governs the action. Keep tracking — the next radar pass will refine both numbers."
        : "The predicted miss distance sits outside the uncertainty bubble and Pc is below the " +
          "1-in-10,000 maneuver-planning threshold. No avoidance action is warranted; keep tracking.";
    } else {
      level = "amber";
      title = "Prep & Wait for Fresh Radar";
      why = "Pc is above threshold" +
            (overlap ? " and the uncertainty bubble overlaps the predicted miss" : "") +
            ", but the next fresh radar update arrives with <b>" + radarMargin.toFixed(1) +
            " hours to spare</b> before the burn upload deadline. Stage the maneuver, wait for the " +
            "radar pass to shrink uncertainty, then re-run this tool before the deadline.";
    }

    return {
      level, title, why,
      overlap, pcAbove, extremePc,
      radarBeforeDeadline, radarMargin, timeCritical, timingBad,
      fuelOk, missionBeforeTca,
    };
  }

  return { PC_THRESHOLD, EXTREME_PC, RADAR_MARGIN_MIN, CRITICAL_DEADLINE, FUEL_MIN,
           RULES, validate, fmtSci, ratio, decide };
})();
