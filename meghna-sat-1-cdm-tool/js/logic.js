/**
 * Meghna-Sat 1 — CDM Decision-Support Logic Engine (Educational Prototype)
 *
 * Pure, deterministic, side-effect-free rule engine.
 * Evaluates a 10-field CDM input object and returns:
 *  - One of the 3 exact prescribed labels:
 *      "Monitor Only"
 *      "Prep & Wait for Fresh Radar"
 *      "Immediate Avoidance Burn"
 *  - Confidence score (0–100) & level ("HIGH" | "MEDIUM" | "LOW")
 *  - Uncertainty overlap analysis (blocks "safe miss distance" trap)
 *  - Pc formatting (scientific notation + plain-language odds + caveat)
 *  - Radar timing vs. burn upload deadline analysis
 *  - Fuel trade-off assessment
 *  - Transparent step-by-step reasonTrace and prioritized nextChecks
 */

export const RECOMMENDATIONS = Object.freeze({
  MONITOR: "Monitor Only",
  WAIT_RADAR: "Prep & Wait for Fresh Radar",
  IMMEDIATE_BURN: "Immediate Avoidance Burn",
  INVALID: "Incomplete / Invalid Input",
});

export const PROCESSING_BUFFER_H = 1.5; // Hours needed after radar update to plan & uplink burn

/**
 * Safely parse a numeric field, returning fallback if missing/NaN/Infinity.
 */
function toFiniteNumber(value, fallback = null) {
  if (value === null || value === undefined || value === "") return fallback;
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

/**
 * Clamp a number between min and max.
 */
function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/**
 * Normalize and sanitize raw inputs so bad/edge-case values never crash the engine.
 */
export function normalizeInput(raw = {}) {
  const missingFields = [];

  const missM = toFiniteNumber(raw.missM);
  if (missM === null || missM < 0) missingFields.push("missM");

  const sigmaM = toFiniteNumber(raw.sigmaM);
  if (sigmaM === null || sigmaM < 0) missingFields.push("sigmaM");

  const velocityKmS = toFiniteNumber(raw.velocityKmS);
  if (velocityKmS === null || velocityKmS <= 0) missingFields.push("velocityKmS");

  const pc = toFiniteNumber(raw.pc);
  if (pc === null || pc < 0 || pc > 1) missingFields.push("pc");

  const tcaH = toFiniteNumber(raw.tcaH);
  if (tcaH === null || tcaH < 0) missingFields.push("tcaH");

  const ageH = toFiniteNumber(raw.ageH);
  if (ageH === null || ageH < 0) missingFields.push("ageH");

  // radarEtaH can legitimately be null/empty (means no radar update expected)
  const rawRadar = toFiniteNumber(raw.radarEtaH);
  const radarEtaH = rawRadar !== null && rawRadar >= 0 ? rawRadar : null;

  const deadlineH = toFiniteNumber(raw.deadlineH);
  if (deadlineH === null) missingFields.push("deadlineH");

  const fuelPct = toFiniteNumber(raw.fuelPct);
  if (fuelPct === null || fuelPct < 0 || fuelPct > 100) missingFields.push("fuelPct");

  const missionTask = raw.missionTask ? String(raw.missionTask).trim() : "";
  const conflict = Boolean(raw.conflict);

  return {
    cdmId: raw.cdmId ? String(raw.cdmId) : "CUSTOM-CDM",
    missM: missM !== null && missM >= 0 ? missM : 0,
    sigmaM: sigmaM !== null && sigmaM >= 0 ? sigmaM : 0,
    velocityKmS: velocityKmS !== null && velocityKmS > 0 ? velocityKmS : 7.5,
    pc: pc !== null ? clamp(pc, 0, 1) : 0,
    tcaH: tcaH !== null && tcaH >= 0 ? tcaH : 0,
    ageH: ageH !== null && ageH >= 0 ? ageH : 0,
    radarEtaH,
    deadlineH: deadlineH !== null ? deadlineH : 0,
    fuelPct: fuelPct !== null ? clamp(fuelPct, 0, 100) : 0,
    missionTask,
    conflict,
    missingFields,
  };
}

/**
 * Format Collision Probability (Pc) into scientific notation, plain-language odds, and risk tier.
 */
export function interpretPc(pc) {
  let scientific = "0.00e+0";
  let oddsText = "Negligible (< 1 in 1,000,000,000)";

  if (pc >= 1) {
    scientific = "1.00e+0";
    oddsText = "~1 in 1 (Verify input — extreme value)";
  } else if (pc > 0) {
    scientific = pc.toExponential(2);
    const denom = Math.max(1, Math.round(1 / pc));
    oddsText = `~1 in ${denom.toLocaleString("en-US")}`;
  }

  let tier = "LOW";
  if (pc >= 1e-3) tier = "CRITICAL";
  else if (pc >= 1e-4) tier = "HIGH";
  else if (pc >= 1e-5) tier = "MODERATE";

  const aboveNasaThreshold = pc >= 1e-4;

  return {
    value: pc,
    scientific,
    oddsText,
    tier,
    aboveNasaThreshold,
    caveat:
      "Pc is supplied directly as a CDM input and classified against educational reference thresholds (1e-4); this prototype does NOT calculate Pc from miss distance, uncertainty, or velocity.",
  };
}

/**
 * Main CDM evaluation entry point.
 */
export function evaluateCDM(rawInput) {
  const input = normalizeInput(rawInput);
  const {
    cdmId,
    missM,
    sigmaM,
    velocityKmS,
    pc,
    tcaH,
    ageH,
    radarEtaH,
    deadlineH,
    fuelPct,
    missionTask,
    conflict,
    missingFields,
  } = input;

  // Guard: when called directly with missing/invalid required inputs, return an explicit invalid state
  if (missingFields.length > 0) {
    const pcInfo = interpretPc(pc);
    return {
      isValid: false,
      cdmId,
      input,
      recommendation: RECOMMENDATIONS.INVALID,
      recommendationWhy: `Cannot evaluate ${cdmId} because required fields are missing or invalid: ${missingFields.join(", ")}.`,
      confidence: {
        score: 0,
        level: "LOW",
        label: "Data Quality Indicator (Heuristic)",
        penalties: [`missing/invalid fields: ${missingFields.join(", ")}`],
      },
      overlap: {
        hasOverlap: false,
        uncertaintyRatio: 0,
        summary: "Unavailable until valid miss distance and ±1σ uncertainty are provided.",
      },
      pcInfo,
      timing: {
        deadlinePassed: false,
        radarAvailable: false,
        radarInTime: false,
        bufferH: null,
        requiredBufferH: PROCESSING_BUFFER_H,
        summary: "Timing check skipped due to incomplete/invalid input.",
      },
      fuel: {
        fuelPct,
        tier: "UNKNOWN",
        isLow: false,
        summary: "Fuel check skipped due to incomplete/invalid input.",
      },
      reasonTrace: [
        `Input Validation Failed: Missing or invalid fields (${missingFields.join(", ")}).`,
      ],
      nextChecks: [
        `Provide valid values for: ${missingFields.join(", ")}.`,
        "Re-run the evaluation after correcting the input fields.",
      ],
    };
  }

  // 1. UNCERTAINTY & OVERLAP CHECK (Simplified scalar indicator)
  const hasOverlap = sigmaM >= missM;
  const uncertaintyRatio = missM > 0 ? sigmaM / missM : Infinity;
  const covarianceDilution = hasOverlap && pc < 1e-4;

  const overlapSummary = hasOverlap
    ? `Simplified scalar check: position uncertainty (±${sigmaM} m) is ≥ predicted miss distance (${missM} m), so the error band overlaps zero separation—do NOT treat ${missM} m as safe. (Note: single-scalar ±1σ is a teaching warning indicator, not a full 3D covariance ellipsoid or Pc calculation.)${covarianceDilution ? " Large uncertainty can also dilute Pc." : ""}`
    : uncertaintyRatio >= 0.5
      ? `Simplified scalar check: position uncertainty (±${sigmaM} m) is ${(uncertaintyRatio * 100).toFixed(0)}% of the ${missM} m miss distance. Margin exists, but uncertainty remains significant.`
      : `Simplified scalar check: position uncertainty (±${sigmaM} m) stays well within the ${missM} m miss distance.`;

  // 2. DATA CONFIDENCE SCORE (0–100)
  let score = 100;
  const confidencePenalties = [];

  if (hasOverlap) {
    score -= 30;
    confidencePenalties.push("uncertainty overlaps miss distance (-30)");
  } else if (uncertaintyRatio >= 0.5) {
    score -= 10;
    confidencePenalties.push("uncertainty > 50% of miss distance (-10)");
  }

  if (ageH > 12) {
    score -= 25;
    confidencePenalties.push(`CDM data is ${ageH}h old (>12h, -25)`);
  } else if (ageH > 6) {
    score -= 15;
    confidencePenalties.push(`CDM data is ${ageH}h old (>6h, -15)`);
  } else if (ageH > 3) {
    score -= 5;
    confidencePenalties.push(`CDM data is ${ageH}h old (>3h, -5)`);
  }

  if (conflict) {
    score -= 25;
    confidencePenalties.push("conflicting recent CDM updates (-25)");
  }

  if (missingFields.length > 0) {
    const penalty = missingFields.length * 15;
    score -= penalty;
    confidencePenalties.push(`missing/invalid fields: ${missingFields.join(", ")} (-${penalty})`);
  }

  score = clamp(score, 0, 100);
  const confidenceLevel = score >= 75 ? "HIGH" : score >= 45 ? "MEDIUM" : "LOW";

  // 3. COLLISION PROBABILITY (Pc) INTERPRETATION
  const pcInfo = interpretPc(pc);

  // 4. TIMING CHECK (Radar ETA vs. Burn Upload Deadline vs. TCA)
  const tcaPassed = tcaH <= 0;
  const deadlineAfterTca = deadlineH > tcaH;
  const effectiveDeadlineH = Math.min(deadlineH, tcaH);
  const deadlinePassed = effectiveDeadlineH <= 0 || tcaPassed;
  const radarAvailable = radarEtaH !== null && radarEtaH < tcaH;
  const bufferH = radarAvailable ? Number((effectiveDeadlineH - radarEtaH).toFixed(2)) : null;
  const radarInTime = radarAvailable && !deadlinePassed && bufferH >= PROCESSING_BUFFER_H;

  let timingSummary;
  if (tcaPassed) {
    timingSummary = `Time to Closest Approach (TCA) is ${tcaH}h—the encounter window has already elapsed.`;
  } else if (deadlinePassed) {
    timingSummary = `Burn upload deadline has passed or is immediate (${deadlineH}h). No time remains to wait for new tracking.`;
  } else if (deadlineAfterTca) {
    timingSummary = `Entered burn upload deadline (${deadlineH}h) is after TCA (${tcaH}h); clamped effective cutoff to ${effectiveDeadlineH}h. ${radarInTime ? `Next radar (${radarEtaH}h) still leaves a ${bufferH}h buffer.` : "Radar update cannot arrive in time."}`;
  } else if (!radarAvailable) {
    timingSummary = `No radar update arrives before TCA (${tcaH}h) / burn upload deadline (${effectiveDeadlineH}h).`;
  } else if (radarInTime) {
    timingSummary = `Next radar update arrives in ${radarEtaH}h—leaving a ${bufferH}h buffer before the ${effectiveDeadlineH}h burn upload deadline (meets ${PROCESSING_BUFFER_H}h minimum buffer).`;
  } else {
    timingSummary = `Next radar update (${radarEtaH}h) arrives too close to or after the ${effectiveDeadlineH}h burn upload deadline (buffer: ${bufferH}h < ${PROCESSING_BUFFER_H}h required).`;
  }

  // 5. FUEL CHECK
  let fuelTier = "NOMINAL";
  if (fuelPct <= 2) fuelTier = "EXHAUSTED";
  else if (fuelPct < 20) fuelTier = "CRITICAL";
  else if (fuelPct < 35) fuelTier = "LOW";

  const fuelSummary =
    fuelTier === "EXHAUSTED"
      ? `Remaining fuel is effectively exhausted (${fuelPct}%). Avoidance maneuvers are not feasible.`
      : fuelTier === "CRITICAL"
        ? `Remaining fuel is critically low (${fuelPct}%). Precautionary burns are strongly discouraged unless collision risk is HIGH/CRITICAL or uncertainty overlaps.`
        : fuelTier === "LOW"
          ? `Remaining fuel is limited (${fuelPct}%). Avoid burning without strong justification if safe radar refinement is available.`
          : `Remaining fuel is healthy (${fuelPct}%), supporting an avoidance maneuver if risk warrants it.`;

  // 6. FINAL RECOMMENDATION MAPPING (Exact 3 Prescribed Labels)
  const severeRisk =
    pcInfo.tier === "CRITICAL" ||
    pcInfo.tier === "HIGH" ||
    hasOverlap ||
    conflict;

  const moderateOrUncertain =
    severeRisk ||
    pcInfo.tier === "MODERATE" ||
    confidenceLevel === "LOW";

  // Low/critical fuel discourages a precautionary burn when risk is only MODERATE (not HIGH/CRITICAL and no overlap/conflict)
  const fuelDiscouragesBurn =
    (fuelTier === "CRITICAL" || fuelTier === "EXHAUSTED") && !severeRisk;

  let recommendation;
  let recommendationWhy;

  if (!moderateOrUncertain) {
    // Low Pc, no overlap, no conflict, and Medium/High confidence
    recommendation = RECOMMENDATIONS.MONITOR;
    recommendationWhy = `Collision probability is low (${pcInfo.oddsText}), position uncertainty (±${sigmaM} m) does not overlap the ${missM} m miss distance, and data confidence is ${confidenceLevel} (${score}/100). Continue routine tracking without spending fuel.`;
  } else if (fuelTier === "EXHAUSTED" && !radarInTime) {
    recommendation = RECOMMENDATIONS.MONITOR;
    recommendationWhy = `Fuel is exhausted (${fuelPct}%) and no timely radar update is available before the ${deadlineH}h deadline. Maneuvering is not possible—continue tracking and escalate to Flight Dynamics.`;
  } else if (fuelDiscouragesBurn && !radarInTime) {
    recommendation = RECOMMENDATIONS.MONITOR;
    recommendationWhy = `Risk is ${pcInfo.tier} (${pcInfo.oddsText}) with no uncertainty overlap (±${sigmaM} m < ${missM} m), and remaining fuel is critically low (${fuelPct}%). A precautionary burn is discouraged to preserve mission life—continue close monitoring.`;
  } else if (deadlinePassed || !radarInTime) {
    // Elevated/uncertain risk AND we cannot safely wait for fresh radar
    if (pcInfo.tier === "LOW" && !hasOverlap && !conflict) {
      // Edge case: only confidence was slightly low due to age, but Pc is tiny and no overlap
      recommendation = RECOMMENDATIONS.MONITOR;
      recommendationWhy = `Although no timely radar update is available before the ${deadlineH}h deadline, Pc remains low (${pcInfo.oddsText}) with no uncertainty overlap (±${sigmaM} m < ${missM} m). Continue close monitoring.`;
    } else {
      recommendation = RECOMMENDATIONS.IMMEDIATE_BURN;
      recommendationWhy = `Risk cannot be dismissed (${pcInfo.tier} Pc at ${pcInfo.oddsText}${hasOverlap ? ", uncertainty overlaps miss distance" : ""}${conflict ? ", conflicting updates" : ""}), and fresh radar will not arrive with a ${PROCESSING_BUFFER_H}h buffer before the ${deadlineH}h burn upload deadline. Waiting risks losing maneuver authority.${fuelTier === "CRITICAL" || fuelTier === "LOW" ? ` (Note: ${fuelPct}% fuel is tight, but collision risk overrides fuel conservation.)` : ""}`;
    }
  } else {
    // Elevated/uncertain risk, BUT fresh radar arrives in time before upload deadline
    recommendation = RECOMMENDATIONS.WAIT_RADAR;
    recommendationWhy =
      fuelTier === "EXHAUSTED"
        ? `Current data is not safe to dismiss (${pcInfo.tier} Pc at ${pcInfo.oddsText}), and fuel is exhausted (${fuelPct}%). Wait for the ${radarEtaH}h radar update to reassess risk and coordinate with Flight Dynamics.`
        : `Current data is not safe to dismiss (${pcInfo.tier} Pc at ${pcInfo.oddsText}${hasOverlap ? `, ±${sigmaM} m uncertainty overlaps ${missM} m miss distance` : ""}${conflict ? ", conflicting updates" : ""}), but fresh radar arrives in ${radarEtaH}h with a ${bufferH}h buffer before the ${effectiveDeadlineH}h upload deadline. Prepare the burn plan now and decide on the updated solution to protect ${fuelPct}% remaining fuel.`;
  }

  // 7. STEP-BY-STEP REASON TRACE (For DECISION LOGIC panel)
  const velocityNote =
    velocityKmS >= 10
      ? " (high-energy encounter >10 km/s; tighter reaction margin)"
      : velocityKmS < 2
        ? " (low relative speed <2 km/s)"
        : "";

  const reasonTrace = [
    `1. Uncertainty Check (Simplified Indicator): ${overlapSummary}`,
    `2. Data Quality Indicator (Heuristic): ${confidenceLevel} (${score}/100) — educational scoring model, not a calibrated statistical probability${confidencePenalties.length ? ` (penalties: ${confidencePenalties.join("; ")})` : " (no penalties)"}.`,
    `3. Pc Classification (Input-Only): Supplied Pc = ${pcInfo.scientific} (${pcInfo.oddsText}, ${pcInfo.tier} tier${pcInfo.aboveNasaThreshold ? " — exceeds 1e-4 educational reference threshold" : ""}) at ~${velocityKmS} km/s relative LEO speed${velocityNote}. ${pcInfo.caveat}`,
    `4. Timing Check: ${timingSummary}`,
    `5. Fuel & Mission Trade-off: ${fuelSummary}${missionTask ? ` Scheduled mission ("${missionTask}") may be disrupted if a maneuver is recommended.` : " (Maneuvers also pause scheduled imaging passes.)"}`,
  ];

  // 8. PRIORITIZED NEXT CHECKS (Educational decision-support wording)
  const nextChecks = [];

  if (recommendation === RECOMMENDATIONS.IMMEDIATE_BURN) {
    nextChecks.push(`Escalate ${cdmId} to the flight-dynamics / operations team for urgent review before the ${effectiveDeadlineH}h cutoff.`);
    nextChecks.push(`Review the ${fuelPct}% remaining fuel budget and mission-disruption trade-offs for this hypothetical maneuver.`);
    nextChecks.push("Verify post-event conjunction screening requirements once updated orbit solutions arrive.");
  } else if (recommendation === RECOMMENDATIONS.WAIT_RADAR) {
    if (fuelTier === "EXHAUSTED") {
      nextChecks.push(`Note in the review brief that remaining fuel is exhausted (${fuelPct}%)—a maneuver option is not available.`);
    } else {
      nextChecks.push(`Review the hypothetical maneuver timeline now so any decision can be finalized before the ${effectiveDeadlineH}h deadline.`);
    }
    nextChecks.push(`Inspect the ${radarEtaH}h radar update when available and re-run ${cdmId} to see whether ±${sigmaM} m uncertainty shrinks.`);
    if (conflict) {
      nextChecks.push("Compare conflicting CDM updates with the tracking source before drawing a final conclusion.");
    }
    if (fuelTier !== "NOMINAL") {
      nextChecks.push(`Highlight the ${fuelPct}% remaining fuel constraint in the operator handoff brief.`);
    }
  } else {
    nextChecks.push(`Continue routine tracking review of ${cdmId} through TCA (${tcaH}h) and log the next CDM update.`);
    if (radarAvailable) {
      nextChecks.push(`Check the ${radarEtaH}h radar update to confirm predicted miss distance remains outside ±${sigmaM} m uncertainty.`);
    }
    nextChecks.push("Explain assumptions and keep monitoring unless supplied Pc rises or uncertainty overlaps miss distance.");
  }

  return {
    isValid: true,
    cdmId,
    input,
    recommendation,
    recommendationWhy,
    confidence: {
      score,
      level: confidenceLevel,
      label: "Data Quality Indicator (Heuristic)",
      penalties: confidencePenalties,
    },
    overlap: {
      hasOverlap,
      uncertaintyRatio,
      summary: overlapSummary,
    },
    pcInfo,
    timing: {
      deadlinePassed,
      radarAvailable,
      radarInTime,
      bufferH,
      requiredBufferH: PROCESSING_BUFFER_H,
      summary: timingSummary,
    },
    fuel: {
      fuelPct,
      tier: fuelTier,
      isLow: fuelTier !== "NOMINAL",
      summary: fuelSummary,
    },
    reasonTrace,
    nextChecks,
  };
}
