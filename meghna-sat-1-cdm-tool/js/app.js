import { SCENARIOS } from "./scenarios.js";
import { evaluateCDM, RECOMMENDATIONS, PROCESSING_BUFFER_H } from "./logic.js";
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
  { id: "ageH", label: "CDM data age", min: 0 },
];

const BN_STRINGS = {
  brandSub: "সিডিএম ওয়াচ",
  navMission: "মিশন",
  navAnalyze: "নতুন সতর্কতা",
  navDecision: "সিদ্ধান্ত",
  navLab: "স্টার্টার কেস",
  navNotes: "অনুমান ও সীমাবদ্ধতা",
  h1: "ক্লোজ-অ্যাপ্রোচ পর্যবেক্ষণ",
  topNew: "নতুন সতর্কতা",
  msHead: "আজকের সতর্কতা",
  mkSat: "সুরক্ষিত স্যাটেলাইট",
  mkIntr: "অনুপ্রবেশকারী বস্তু",
  mkTca: "সর্বনিম্ন দূরত্বের সময়",
  mkStatus: "অবস্থা",
  msBtn1: "নতুন সতর্কতা খুলুন",
  msBtn2: "স্টার্টার কেস",
  anHead: "নতুন সতর্কতা — CDM মান লিখুন",
  btnAnalyze: "সতর্কতা বিশ্লেষণ করুন",
  decHead: "সিদ্ধান্ত",
  labHead: "প্রয়োজনীয় কেস (স্টার্টার প্যাক)",
  notesHead: "অনুমান, সীমাবদ্ধতা ও তথ্য",
};

let currentLang = "en";
const enCache = {};
let scene3d = null;

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
  );
}

function switchView(viewId) {
  document.querySelectorAll(".view").forEach((el) => {
    el.classList.toggle("active", el.id === viewId);
  });
  document.querySelectorAll(".side-nav a[data-view]").forEach((a) => {
    a.classList.toggle("active", a.dataset.view === viewId);
  });
  if (viewId === "risk" && scene3d) {
    requestAnimationFrame(() => scene3d._onResize());
  }
}

function toggleLanguage() {
  currentLang = currentLang === "en" ? "bn" : "en";
  const btn = $("btn-lang");
  if (btn) btn.textContent = currentLang === "en" ? "বাংলা" : "English";

  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.dataset.i18n;
    if (!(key in enCache)) enCache[key] = el.textContent;
    el.textContent = currentLang === "bn" && BN_STRINGS[key] ? BN_STRINGS[key] : enCache[key];
  });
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
    ageH: Number($("ageH")?.value ?? 4),
    radarEtaH: radarRaw === "" ? null : Number(radarRaw),
    deadlineH: Number($("deadline")?.value),
    fuelPct: Number($("fuel")?.value),
    missionTask: Number.isFinite(missionH) ? `Scheduled pass in ${missionH}h` : "",
    conflict: $("conflict")?.value === "true",
  };
}

function updateSliderLabels() {
  if ($("speed-out")) $("speed-out").textContent = Number($("speed").value).toFixed(1) + " km/s";
  if ($("heading-out")) $("heading-out").textContent = $("heading").value + "°";
}

function updateMissionClock(input, res) {
  const track = $("clock-track");
  const markers = $("clock-markers");
  const caption = $("clock-caption");
  if (!track || !markers || !caption) return;

  const totalH = Math.max(input.tcaH, input.deadlineH, input.radarEtaH ?? 0, 1);
  const pct = (h) => Math.min(100, Math.max(0, (h / totalH) * 100));

  const effectiveDeadline = Math.min(input.deadlineH, input.tcaH);
  const safeCutoffH = Math.max(0, effectiveDeadline - PROCESSING_BUFFER_H);
  track.style.setProperty("--margin-pct", `${pct(safeCutoffH).toFixed(1)}%`);
  track.style.setProperty("--deadline-pct", `${pct(effectiveDeadline).toFixed(1)}%`);

  const missionH = Number($("mission")?.value);
  const pts = [
    { cls: "deadline", h: input.deadlineH, label: `Deadline ${input.deadlineH}h` },
    { cls: "tca", h: input.tcaH, label: `TCA ${input.tcaH}h` },
  ];
  if (input.radarEtaH !== null) {
    pts.push({ cls: "radar", h: input.radarEtaH, label: `Radar ${input.radarEtaH}h` });
  }
  if (Number.isFinite(missionH)) {
    pts.push({ cls: "mission", h: missionH, label: `Mission ${missionH}h` });
  }

  markers.innerHTML = pts
    .map((p) => {
      const x = pct(p.h);
      const edgeCls = x > 84 ? " edge" : "";
      return `<div class="clock-marker ${p.cls}${edgeCls}" style="left:${x.toFixed(1)}%">
        <span class="cm-label">${esc(p.label)}</span>
        <span class="cm-dot"></span>
      </div>`;
    })
    .join("");

  caption.className = res.timing.radarInTime ? "ok" : "bad";
  caption.textContent = res.timing.summary;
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
  if ($("ageH")) $("ageH").value = s.ageH ?? 4;
  if ($("conflict")) $("conflict").value = String(Boolean(s.conflict));

  $("speed").value = s.velocityKmS ?? 7.5;
  $("heading").value = 35;
  updateSliderLabels();

  document.querySelectorAll(".chip[data-scenario]").forEach((chip) => {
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
  const fixMsg = `<div class="empty">Fix the inputs in New Alert to update this section.</div>`;
  ["out-stats", "out-logic", "out-next-checks", "out-notes"].forEach((id) => {
    if ($(id)) $(id).innerHTML = fixMsg;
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

  // Sync Overview summary
  if ($("ms-sat")) $("ms-sat").textContent = $("sat")?.value || "Meghna-Sat 1 (LEO 540 km)";
  if ($("ms-intruder")) $("ms-intruder").textContent = $("intruder")?.value || "Debris";
  if ($("ms-tca")) $("ms-tca").textContent = `T+${input.tcaH} h to closest approach`;

  updateMissionClock(input, res);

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
      ? "Hypothetical escalation: review maneuver timeline and fuel trade-offs with the operations team before the cutoff."
      : colorClass === "amber"
        ? "Hold & review: prepare the hypothetical timeline, wait for fresh radar, and re-run before the deadline."
        : "Routine tracking: no maneuver indicated right now—continue monitoring through TCA.";

  // Verdict card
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

  // Stats tiles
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
        <div class="k">Supplied Pc (Classified)</div>
        <div class="v ${pcClass}">${esc(res.pcInfo.scientific)}</div>
        <div class="s">${esc(res.pcInfo.oddsText)} (${res.pcInfo.tier} · input only)</div>
      </div>
      <div class="stat">
        <div class="k">Radar Buffer</div>
        <div class="v ${timingClass}">${res.timing.bufferH !== null ? res.timing.bufferH + " h" : "No radar"}</div>
        <div class="s">${res.timing.radarInTime ? "Meets ≥1.5h buffer" : "Too late / unavailable"}</div>
      </div>
      <div class="stat">
        <div class="k">Fuel &amp; Data Quality</div>
        <div class="v ${fuelClass}">${res.fuel.fuelPct}%</div>
        <div class="s">Quality (Heuristic): ${res.confidence.level} (${res.confidence.score}/100)</div>
      </div>
    </div>`;

  // Decision logic trace + tree
  $("out-logic").innerHTML = `
    <div class="logic" style="margin-top:16px">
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

  // Next checks
  if ($("out-next-checks")) {
    $("out-next-checks").innerHTML = `
      <div class="section-label">Prioritized Next Checks</div>
      <ul class="checks">
        ${res.nextChecks.map((c) => `<li>${esc(c)}</li>`).join("")}
      </ul>`;
  }

  // Notes & limits view
  if ($("out-notes")) {
    $("out-notes").innerHTML = `
      <div class="section-label">Educational Assumptions &amp; Limits</div>
      <div class="limits">
        <b>Important:</b> This is an educational decision-support prototype—it does NOT track real space debris,
        simulate orbital mechanics, or issue commands to any spacecraft. <b>Pc is supplied as an input</b> and classified
        against an educational <b>1e-4 reference threshold</b> (not calculated from miss distance or ±σ).
        It uses a <b>heuristic Data Quality Indicator</b> (hand-designed penalties, not a statistical probability),
        a simplified scalar <b>±1σ overlap check</b> (not a 3D covariance ellipsoid), and a <b>${PROCESSING_BUFFER_H}h radar-to-uplink buffer</b>.
      </div>
      <div class="section-label">Active Scenario Checks</div>
      <ul class="checks">
        ${res.nextChecks.map((c) => `<li>${esc(c)}</li>`).join("")}
      </ul>`;
  }

  // Update 3D scene
  if (scene3d) {
    scene3d.update({
      ...res,
      headingDeg: Number($("heading")?.value ?? 35),
    });
  }
}

function runPcSweep() {
  const errors = validateForm();
  if (errors.length) return;
  const base = readEvaluationInput();
  const samples = [1e-6, 5e-6, 1e-5, 5e-5, 1e-4, 5e-4, 8.5e-4, 1e-3, 5e-3, 1e-2];
  const lines = [];
  let prev = null;
  for (const pc of samples) {
    const r = evaluateCDM({ ...base, pc });
    if (r.recommendation !== prev) {
      const note =
        r.overlap.hasOverlap && pc < 1e-4
          ? ` (held at ${esc(r.recommendation)} because ±σ still overlaps miss distance)`
          : "";
      lines.push(
        `<div class="flip-line">At <b>Pc = ${esc(r.pcInfo.scientific)}</b> (${esc(r.pcInfo.oddsText)}) <span class="flip-arrow">→</span> <b>${esc(r.recommendation)}</b>${note}</div>`
      );
      prev = r.recommendation;
    }
  }
  $("flip-out").innerHTML = lines.join("");
}

function runRadarSweep() {
  const errors = validateForm();
  if (errors.length) return;
  const base = readEvaluationInput();
  const lines = [];
  let prev = null;
  const maxH = Math.max(base.tcaH, base.deadlineH + 4, 24);
  for (let h = 1; h <= maxH; h += 1) {
    const r = evaluateCDM({ ...base, radarEtaH: h });
    if (r.recommendation !== prev) {
      lines.push(
        `<div class="flip-line">At <b>Radar ETA = ${h} h</b> (buffer: ${r.timing.bufferH ?? "—"} h) <span class="flip-arrow">→</span> <b>${esc(r.recommendation)}</b></div>`
      );
      prev = r.recommendation;
    }
  }
  $("flip-out").innerHTML = lines.join("");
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

  document.querySelectorAll("[data-view]").forEach((el) => {
    el.addEventListener("click", (e) => {
      e.preventDefault();
      switchView(el.dataset.view);
    });
  });

  document.querySelectorAll(".chip[data-scenario]").forEach((chip) => {
    chip.addEventListener("click", () => loadScenario(chip.dataset.scenario));
  });

  $("btn-lang")?.addEventListener("click", toggleLanguage);
  $("btn-analyze")?.addEventListener("click", () => {
    analyze();
    switchView("risk");
  });
  $("btn-reset")?.addEventListener("click", () => loadScenario("common"));
  $("btn-top-reset")?.addEventListener("click", () => loadScenario("common"));
  $("btn-flip-pc")?.addEventListener("click", runPcSweep);
  $("btn-flip-radar")?.addEventListener("click", runRadarSweep);

  for (const r of VALIDATION_RULES) {
    $(r.id)?.addEventListener("input", analyze);
  }
  $("conflict")?.addEventListener("change", analyze);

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
