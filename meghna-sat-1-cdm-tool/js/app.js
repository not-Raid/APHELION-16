import { SCENARIOS } from "./scenarios.js";
import { evaluateCDM, RECOMMENDATIONS } from "./logic.js";
import { EncounterScene3D } from "./scene3d.js";

const $ = (id) => document.getElementById(id);

const PRESET_MAP = {
  common: "CDM-2026-884",
  monitor: "LOW-RISK-MONITOR",
  burn: "IMMEDIATE-BURN",
};

const VALIDATION_RULES = [
  { id: "cdm", label: "Alert ID", type: "text" },
  { id: "sat", label: "Protected satellite", type: "text" },
  { id: "intruder", label: "Intruder object", type: "text" },
  { id: "tca", label: "Time to TCA", min: 0 },
  { id: "miss", label: "Predicted miss", min: 0 },
  { id: "unc", label: "Position uncertainty", min: 0 },
  { id: "pc", label: "Collision probability", min: 0, max: 1 },
  { id: "fuel", label: "Fuel remaining", min: 0, max: 100 },
  { id: "deadline", label: "Burn upload deadline", min: 0 },
  { id: "radar", label: "Next fresh radar", min: 0, optional: true },
  { id: "mission", label: "Scheduled mission", min: 0 },
];

let scene3d = null;

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
  );
}

function validateForm() {
  const errors = [];
  for (const r of VALIDATION_RULES) {
    const raw = String($(r.id)?.value ?? "").trim();
    if (r.type === "text") {
      if (raw === "") errors.push(`<b>${r.label}:</b> cannot be empty`);
      continue;
    }
    if (raw === "") {
      if (r.optional) continue;
      errors.push(`<b>${r.label}:</b> enter a number`);
      continue;
    }
    if (!/^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(raw)) {
      errors.push(`<b>${r.label}:</b> "${esc(raw)}" is not a valid number`);
      continue;
    }
    const v = Number(raw);
    if (r.min !== undefined && v < r.min) {
      errors.push(`<b>${r.label}:</b> must be ${r.min} or more (entered ${v})`);
    } else if (r.max !== undefined && v > r.max) {
      errors.push(`<b>${r.label}:</b> must be between ${r.min} and ${r.max} (entered ${v})`);
    }
  }
  return errors;
}

function readEvaluationInput() {
  const radarRaw = String($("radar")?.value ?? "").trim();
  const missionH = Number($("mission")?.value);
  return {
    cdmId: $("cdm")?.value.trim() || "CDM-2026-884",
    missM: Number($("miss")?.value),
    sigmaM: Number($("unc")?.value),
    velocityKmS: Number($("speed")?.value) || 7.5,
    pc: Number($("pc")?.value),
    tcaH: Number($("tca")?.value),
    ageH: 4,
    radarEtaH: radarRaw === "" ? null : Number(radarRaw),
    deadlineH: Number($("deadline")?.value),
    fuelPct: Number($("fuel")?.value),
    missionTask: Number.isFinite(missionH)
      ? `Scheduled pass in ${missionH}h`
      : "",
    conflict: false,
  };
}

function updateSliderLabels() {
  if ($("speed-out")) $("speed-out").textContent = Number($("speed").value).toFixed(1) + " km/s";
  if ($("heading-out")) $("heading-out").textContent = $("heading").value + "°";
}

function loadScenario(presetKey) {
  const scenarioId = PRESET_MAP[presetKey] || "CDM-2026-884";
  const s = SCENARIOS[scenarioId];
  if (!s) return;

  $("cdm").value = s.cdmId;
  $("sat").value = s.satellite || "Meghna-Sat 1 (LEO 540 km)";
  $("intruder").value = s.intruder || "Catalogued debris fragment";
  $("tca").value = s.tcaH;
  $("miss").value = s.missM;
  $("unc").value = s.sigmaM;
  $("pc").value = s.pc;
  $("fuel").value = s.fuelPct;
  $("deadline").value = s.deadlineH;
  $("radar").value = s.radarEtaH ?? "";
  $("mission").value = s.missionTask?.match(/(\d+(?:\.\d+)?)h/)?.[1] ?? 18;

  $("speed").value = s.velocityKmS ?? 7.5;
  $("heading").value = 35;
  updateSliderLabels();

  document.querySelectorAll(".chip").forEach((chip) => {
    chip.classList.toggle("active", chip.dataset.scenario === presetKey);
  });

  analyze();
}

function renderErrors(errors) {
  $("out-verdict").innerHTML = `
    <div class="verdict red">
      <span class="tag">● INVALID INPUT</span>
      <h3>Check these fields</h3>
      <p>The tool only runs on physically valid alert values. Fix the following, then press <b>▶ Analyze Alert</b> again:</p>
      <ul class="checks" style="margin-top:12px">
        ${errors.map((e) => `<li>${e}</li>`).join("")}
      </ul>
    </div>`;
  const fixMsg = `<div class="empty">Fix the inputs in card 01 to update this section.</div>`;
  ["out-stats", "out-logic", "out-notes"].forEach((id) => {
    $(id).innerHTML = fixMsg;
  });
}

function analyze() {
  const errors = validateForm();
  if (errors.length) {
    renderErrors(errors);
    return;
  }

  const input = readEvaluationInput();
  const res = evaluateCDM(input);

  const colorClass =
    res.recommendation === RECOMMENDATIONS.IMMEDIATE_BURN
      ? "red"
      : res.recommendation === RECOMMENDATIONS.WAIT_RADAR
        ? "amber"
        : "green";

  const tagText =
    colorClass === "red"
      ? "● HIGH / IMMEDIATE ACTION"
      : colorClass === "amber"
        ? "● HOLD & VERIFY WITH RADAR"
        : "● ROUTINE TRACKING";

  const tldrText =
    colorClass === "red"
      ? "Escalation required: prepare and uplink an avoidance burn before the cutoff."
      : colorClass === "amber"
        ? "Stage the burn plan now, wait for fresh radar, and re-run before the upload deadline."
        : "No avoidance burn needed right now—continue routine monitoring through TCA.";

  // Card 02: Final Recommendation
  $("out-verdict").innerHTML = `
    <div class="verdict ${colorClass}">
      <span class="tag">${tagText}</span>
      <h3>${esc(res.recommendation)}</h3>
      <p>${esc(res.recommendationWhy)}</p>
      <div class="verdict-guide">
        <div class="guide-label">Operator Quick-Action Guide</div>
        <div class="guide-tldr">${esc(tldrText)}</div>
        <ol class="guide-steps">
          ${res.nextChecks
            .slice(0, 3)
            .map((chk, idx) => `<li><span class="gnum">${idx + 1}</span><span>${esc(chk)}</span></li>`)
            .join("")}
        </ol>
      </div>
    </div>`;

  // Card 03: Risk Snapshot
  const overlapClass = res.overlap.hasOverlap ? "bad" : "ok";
  const pcClass = res.pcInfo.aboveNasaThreshold ? "bad" : "ok";
  const timingClass = res.timing.radarInTime ? "ok" : "bad";
  const fuelClass = res.fuel.tier === "NOMINAL" ? "ok" : res.fuel.tier === "LOW" ? "warn" : "bad";

  $("out-stats").innerHTML = `
    <div class="stats">
      <div class="stat">
        <div class="k">Miss vs. ±σ</div>
        <div class="v ${overlapClass}">${res.input.missM} m / ±${res.input.sigmaM} m</div>
        <div class="s">${res.overlap.hasOverlap ? "Overlap: cannot treat as safe" : "Clear of ±1σ bubble"}</div>
      </div>
      <div class="stat">
        <div class="k">Collision Prob. (Pc)</div>
        <div class="v ${pcClass}">${esc(res.pcInfo.scientific)}</div>
        <div class="s">${esc(res.pcInfo.oddsText)} (${res.pcInfo.tier})</div>
      </div>
      <div class="stat">
        <div class="k">Radar Buffer</div>
        <div class="v ${timingClass}">${res.timing.bufferH !== null ? res.timing.bufferH + " h" : "No radar"}</div>
        <div class="s">${res.timing.radarInTime ? "Meets ≥1.5h buffer" : "Too late / unavailable"}</div>
      </div>
      <div class="stat">
        <div class="k">Remaining Fuel</div>
        <div class="v ${fuelClass}">${res.fuel.fuelPct}%</div>
        <div class="s">Confidence: ${res.confidence.level} (${res.confidence.score}/100)</div>
      </div>
    </div>`;

  // Card 04: Decision Logic
  $("out-logic").innerHTML = `
    <div class="logic">
      <h4>Step-by-Step Decision Trace (${esc(res.cdmId)})</h4>
      ${res.reasonTrace
        .map(
          (step, i) => `
        <div class="step">
          <div class="num">${i + 1}</div>
          <div class="txt">${esc(step.replace(/^\d+\.\s*/, ""))}</div>
        </div>`
        )
        .join("")}
    </div>
    <div class="tree">
      <span class="node">${esc(res.cdmId)}</span>
      <span class="arrow">→</span>
      <span class="node">${res.overlap.hasOverlap ? "±σ Overlaps Miss" : "Clear Margin"}</span>
      <span class="arrow">→</span>
      <span class="node">Pc ${esc(res.pcInfo.tier)}</span>
      <span class="arrow">→</span>
      <span class="node">${res.timing.radarInTime ? "Radar In Time" : "No Timely Radar"}</span>
      <span class="arrow">→</span>
      <span class="node out-${colorClass}">${esc(res.recommendation)}</span>
    </div>`;

  // Card 05: Next Checks, Notes & Limits
  $("out-notes").innerHTML = `
    <div class="section-label">Prioritized Next Checks</div>
    <ul class="checks">
      ${res.nextChecks.map((c) => `<li>${esc(c)}</li>`).join("")}
    </ul>
    <div class="section-label">Educational Assumptions &amp; Limits</div>
    <div class="limits">
      <b>Important:</b> This is an educational decision-support prototype—it does NOT track real space debris,
      simulate orbital mechanics, or issue commands to any spacecraft. It assumes a <b>1.5h radar-to-uplink buffer</b>,
      single-scalar <b>±σ uncertainty</b> (not a full 3D covariance ellipsoid), and simplified fuel tiers.
    </div>`;

  // Update 3D Scene
  const sceneState = {
    ...res,
    headingDeg: Number($("heading")?.value ?? 35),
  };
  if (scene3d) {
    scene3d.update(sceneState);
  }
}

document.addEventListener("DOMContentLoaded", () => {
  const container = $("scene-3d");
  if (container) {
    try {
      scene3d = new EncounterScene3D(container);
    } catch {
      container.innerHTML =
        '<div class="scene-fallback">WebGL could not initialize in this browser. Decision logic above still works.</div>';
    }
  }

  document.querySelectorAll(".chip").forEach((chip) => {
    chip.addEventListener("click", () => loadScenario(chip.dataset.scenario));
  });

  $("btn-analyze")?.addEventListener("click", analyze);
  $("btn-reset")?.addEventListener("click", () => loadScenario("common"));

  for (const r of VALIDATION_RULES) {
    $(r.id)?.addEventListener("input", analyze);
  }

  $("speed")?.addEventListener("input", () => {
    updateSliderLabels();
    analyze();
  });
  $("heading")?.addEventListener("input", () => {
    updateSliderLabels();
    analyze();
  });

  loadScenario("common");
});
