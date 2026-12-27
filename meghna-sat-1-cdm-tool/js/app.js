// ═══════════════════════════════════════════════════════════════════
//  app.js — SCREEN CODE (reads the form, renders cards, draws visual)
//  ───────────────────────────────────────────────────────────────────
//  Data flow:  scenarios.js (presets) → fills the form →
//              logic.js decide()      → verdict + test results →
//              app.js renders cards 02–06 and the encounter canvas.
//  The canvas redraws every animation frame from the CURRENT form
//  values, so miss / uncertainty / heading changes show instantly,
//  before you even press "Analyze".
// ═══════════════════════════════════════════════════════════════════

(function () {
  "use strict";
  const L = window.CDMLogic;            // js/logic.js
  const SCEN = window.CDM_SCENARIOS;    // js/scenarios.js
  const $ = (id) => document.getElementById(id);

  // Escape user-typed text before inserting into innerHTML (injection-proof)
  function esc(s) {
    return String(s ?? "").replace(/[&<>"']/g, c =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  const OFFICIAL_FIELDS = ["cdm", "sat", "intruder", "tca", "miss", "unc",
                           "pc", "fuel", "deadline", "radar", "mission"];

  // ── Reading the form ───────────────────────────────────────────────
  function rawValues() {                       // typed strings (for validation)
    const o = {};
    for (const id of OFFICIAL_FIELDS) o[id] = $(id).value;
    return o;
  }
  function num(id) {                           // numeric reading (garbage → 0)
    return parseFloat($(id).value) || 0;
  }
  function values() {                          // the 8 decision numbers
    return {
      tca: num("tca"), miss: num("miss"), unc: num("unc"), pc: num("pc"),
      fuel: num("fuel"), deadline: num("deadline"), radar: num("radar"),
      mission: num("mission"),
    };
  }

  // ── Scenario presets → fill the form → analyze ─────────────────────
  function loadScenario(name) {
    const s = SCEN[name] || SCEN.common;
    for (const id of OFFICIAL_FIELDS) $(id).value = s[id];
    $("speed").value = s.speed;
    $("heading").value = s.heading;
    updateSliderLabels();
    document.querySelectorAll(".chip").forEach(chip => {
      chip.classList.toggle("active", chip.dataset.scenario === name);
    });
    analyze();
  }

  // ── Slider labels (visual-only controls) ───────────────────────────
  function updateSliderLabels() {
    $("speed-out").textContent = Number($("speed").value).toFixed(1) + " km/s";
    $("heading-out").textContent = $("heading").value + "°";
  }

  // ── analyze() — validate → decide (logic.js) → render cards ────────
  function analyze() {
    // STEP A · validate first — never decide on impossible numbers
    const errors = L.validate(rawValues());
    if (errors.length) {
      $("out-verdict").innerHTML = `
        <div class="verdict red">
          <span class="tag">● INVALID INPUT</span>
          <h3>Check these fields</h3>
          <p>The tool only runs on physically valid alert values. Fix the following, then press
          <b>▶ Analyze Alert</b> again:</p>
          <ul class="checks" style="margin-top:12px">
            ${errors.map(e => `<li>${e}</li>`).join("")}
          </ul>
        </div>`;
      const fixMsg = `<div class="empty">Fix the inputs in card 01 to update this section.</div>`;
      ["out-stats", "out-logic", "out-checks", "out-notes"].forEach(id => {
        $(id).innerHTML = fixMsg;
      });
      return;   // stop: nothing else runs until inputs are fixed
    }

    // STEP B · read numbers + ask the decision engine (logic.js)
    const v = values();
    const r = L.decide(v);
    const cdm = esc($("cdm").value || "CDM-2026-884");
    const sat = esc($("sat").value);
    const intruder = esc($("intruder").value);

    // ── Supporting notes (card 06) ───────────────────────────────────
    const fuelNote = r.fuelOk
      ? "Fuel at " + v.fuel + "% — an avoidance burn is feasible but each burn cuts ~2 months of mission life."
      : "Fuel at " + v.fuel + "% — below " + L.FUEL_MIN + "%; a burn is very costly. Justify carefully before committing.";

    const missionNote = r.missionBeforeTca
      ? "Coastal flood-mapping pass in " + v.mission + " h conflicts with the " + v.tca +
        " h TCA window — expect the pass to be affected if a burn is ordered."
      : "Scheduled mission task occurs after TCA; no direct conflict in this scenario.";

    // ── Next checks (card 05) ────────────────────────────────────────
    const nextChecks = [];
    if (r.radarBeforeDeadline && r.level !== "red") {
      nextChecks.push("Receive the fresh radar update at <b>T+" + v.radar + " h</b> and re-enter the new miss distance, uncertainty and Pc.");
      nextChecks.push("If uncertainty still overlaps the miss distance and Pc stays ≥ " + L.fmtSci(L.PC_THRESHOLD) +
                      ", switch to <b>Immediate Avoidance Burn</b> before T+" + v.deadline + " h.");
      nextChecks.push("Upload the burn command no later than <b>" + v.deadline + " h from now</b> (12 h before TCA).");
    } else {
      nextChecks.push("Stage the avoidance burn immediately — upload window closes in <b>" + v.deadline + " h</b>.");
      nextChecks.push("Confirm thruster health and fuel margin before committing the burn (ΔV cost ~2 months mission life).");
    }
    nextChecks.push("Log the decision, inputs and timestamp in the shift handover for the next operator.");
    if (r.fuelOk) nextChecks.push("Notify the mission-planning desk that the " + v.mission + " h flood-mapping pass may need re-scheduling.");

    // ── Card 02 · the verdict ────────────────────────────────────────
    $("out-verdict").innerHTML = `
      <div class="verdict ${r.level}">
        <span class="tag">${r.level === "green" ? "● LOW RISK" : r.level === "amber" ? "● ELEVATED RISK" : "● HIGH RISK"}</span>
        <h3>${r.title}</h3>
        <p>${r.why}</p>
      </div>`;

    // ── Card 03 · the numbers ────────────────────────────────────────
    const pcClass = r.pcAbove ? "bad" : "ok";
    const uncClass = r.overlap ? "bad" : "ok";
    const radarClass = r.radarBeforeDeadline && !r.timeCritical ? "ok" : "bad";
    $("out-stats").innerHTML = `
      <div class="stats">
        <div class="stat">
          <div class="k">Collision probability</div>
          <div class="v ${pcClass}">${L.fmtSci(v.pc)}</div>
          <div class="s">${L.ratio(v.pc)} · threshold ${L.fmtSci(L.PC_THRESHOLD)}</div>
        </div>
        <div class="stat">
          <div class="k">Uncertainty vs miss</div>
          <div class="v ${uncClass}">${r.overlap ? "OVERLAP" : "CLEAR"}</div>
          <div class="s">miss ${v.miss} m vs ±${v.unc} m</div>
        </div>
        <div class="stat">
          <div class="k">Time to TCA</div>
          <div class="v">${v.tca} h</div>
          <div class="s">burn deadline in ${v.deadline} h</div>
        </div>
        <div class="stat">
          <div class="k">Fresh radar window</div>
          <div class="v ${radarClass}">${v.radar} h</div>
          <div class="s">${r.radarMargin >= 0 ? r.radarMargin.toFixed(1) + " h spare before deadline" : "radar arrives AFTER deadline"}</div>
        </div>
        <div class="stat">
          <div class="k">Fuel remaining</div>
          <div class="v ${r.fuelOk ? "ok" : "warn"}">${v.fuel}%</div>
          <div class="s">burn ≈ −2 months life</div>
        </div>
        <div class="stat">
          <div class="k">Risk level</div>
          <div class="v ${r.level === "green" ? "ok" : r.level === "amber" ? "warn" : "bad"}">${r.level.toUpperCase()}</div>
          <div class="s">${sat.split("(")[0].trim()}</div>
        </div>
      </div>`;

    // ── Card 04 · how the decision was made (+ flow strip) ───────────
    $("out-logic").innerHTML = `
      <div class="logic">
        <h4>Decision trace · Input → Logic → Recommendation</h4>
        <div class="step"><div class="num">1</div><div class="txt">
          <b>Input:</b> ${cdm} on ${sat}. Intruder ${intruder}. Miss distance <b>${v.miss} m</b>, uncertainty
          <b>±${v.unc} m</b>, Pc <b>${L.fmtSci(v.pc)}</b>, fuel <b>${v.fuel}%</b>, TCA in <b>${v.tca} h</b>,
          next radar in <b>${v.radar} h</b>, burn upload deadline in <b>${v.deadline} h</b>.
        </div></div>
        <div class="step"><div class="num">2</div><div class="txt">
          <b>Overlap test:</b> ${v.miss} m &lt; ±${v.unc} m → the predicted paths <b>${r.overlap ? "overlap" : "do not overlap"}</b>
          (uncertainty ${r.overlap ? "is wider than" : "fits inside"} the miss distance).
          Screening overlap alone does not give a collision chance — Pc is tested next.
        </div></div>
        <div class="step"><div class="num">3</div><div class="txt">
          <b>Threshold test:</b> Pc ${L.fmtSci(v.pc)} ${r.pcAbove ? "≥" : "&lt;"} 1 in 10,000 → maneuver planning
          ${r.pcAbove ? "<b>required</b>" : "<b>not required</b>"}${r.extremePc ? " — and Pc is <b>EXTREME</b> (≥ 1 in 100): escalate straight to burn" : ""}.
        </div></div>
        <div class="step"><div class="num">4</div><div class="txt">
          <b>Timing test:</b> fresh radar at T+${v.radar} h vs upload deadline T+${v.deadline} h →
          radar margin <b>${r.radarMargin.toFixed(1)} h</b>${r.radarMargin < 0 ? " (radar too late)" : r.timeCritical ? " (critical pressure)" : r.radarMargin < L.RADAR_MARGIN_MIN ? " (thin margin)" : " (adequate)"}.
        </div></div>
        <div class="step"><div class="num">5</div><div class="txt">
          <b>Recommendation:</b> <b>${r.title}</b>. ${fuelNote}
        </div></div>
      </div>

      <div class="tree">
        <span class="node">Overlap?</span><span class="arrow">→</span>
        <span class="node">Pc ≥ 10⁻⁴?</span><span class="arrow">→</span>
        <span class="node">Pc ≥ 1%?</span><span class="arrow">→</span>
        <span class="node">Radar before deadline?</span><span class="arrow">→</span>
        <span class="node out-green">Monitor Only</span>
        <span class="node out-amber">Prep &amp; Wait</span>
        <span class="node out-red">Immediate Burn</span>
      </div>`;

    // ── Card 05 · the operator's to-do list ──────────────────────────
    $("out-checks").innerHTML = `
      <ul class="checks">
        ${nextChecks.map(c => `<li>${c}</li>`).join("")}
      </ul>`;

    // ── Card 06 · scenario notes + stated assumptions ────────────────
    $("out-notes").innerHTML = `
      <div class="section-label">Scenario notes</div>
      <div class="limits">
        <b>Fuel:</b> ${fuelNote}<br/>
        <b>Mission task:</b> ${missionNote}<br/>
        <b>Radar physics:</b> Position uncertainty shrinks as newer ground-radar scans arrive closer to TCA;
        fresh passes typically reduce the ±${v.unc} m bubble significantly, which can drop Pc below threshold and
        allow a Monitor-Only decision instead of a costly burn.
      </div>

      <div class="section-label">Stated assumptions &amp; limits</div>
      <div class="limits">
        • Assumes Pc and ±${v.unc} m uncertainty from the CDM are current and Gaussian-distributed around the predicted trajectory.<br/>
        • Overlap is only geometric screening (miss inside the uncertainty region). It does not by itself give a collision chance — Pc estimates that, using encounter geometry and object sizes this simplified model does not compute; real assessments use full covariance data.<br/>
        • The ≈2-month fuel cost of one burn is a Starter Pack scenario value, not a universal constant — real ΔV cost depends on the maneuver.<br/>
        • The 1-in-100 escalation line is this team's chosen safety margin above the Starter Pack threshold, not a universal rule for all operators.<br/>
        • Fuel and the scheduled mission affect cost, justification and planning — they do not override the safety verdict: a needed burn is not cancelled because fuel is low, and a mission pass is never a reason to ignore collision risk.<br/>
        • Does <b>not</b> model thruster pointing error, second-order gravitational perturbations, or
        conjunction with other tracked objects in the same window.<br/>
        • Recommendation is decision-support only — final authority rests with the flight-dynamics supervisor.<br/>
        • Radar-update benefit is assumed, not guaranteed: if the fresh pass fails to shrink uncertainty,
        escalate to Immediate Avoidance Burn before the upload deadline.
      </div>`;

    // Scroll the recommendation into view
    $("out-verdict").scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  // ═════════════════════════════════════════════════════════════════
  //  ENCOUNTER VISUAL — top-down "B-plane" picture on <canvas>
  //  Satellite at the centre inside its uncertainty circle; debris
  //  flies a straight path offset by the miss distance, at the
  //  heading angle, its speed set by the speed slider. Everything
  //  is read live from the form each frame — type a new miss or
  //  uncertainty and the picture changes immediately.
  //  (Illustrative geometry only — the DECISION never reads this.)
  // ═════════════════════════════════════════════════════════════════
  const canvas = $("encounter");
  const ctx = canvas.getContext("2d");
  const W = canvas.width, H = canvas.height, CX = W / 2, CY = H / 2;

  // Fixed star field (deterministic pseudo-random positions)
  const stars = [];
  for (let i = 0; i < 110; i++) {
    const x = ((Math.sin(i * 127.1) * 43758.5) % 1 + 1) % 1;
    const y = ((Math.sin(i * 311.7) * 28001.8) % 1 + 1) % 1;
    stars.push({ x: x * W, y: y * H, r: 0.8 + (i % 3) * 0.6, a: 0.30 + (i % 5) * 0.13, ph: i * 1.37 });
  }

  let debrisPx = -780;        // debris position along its path (px)
  let lastT = performance.now();
  // Pause the animation while the canvas is off-screen (saves CPU/battery)
  let canvasVisible = true;
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(entries => {
      canvasVisible = entries[0].isIntersecting;
    }, { threshold: 0.05 }).observe(canvas);
  }

  function drawEncounter(now) {
    if (!canvasVisible || document.hidden) {
      lastT = now;
      requestAnimationFrame(drawEncounter);
      return;
    }
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;

    // Read live values (clamped so the picture is always drawable)
    const miss = Math.max(0, num("miss"));
    const unc = Math.max(0, num("unc"));
    const speed = parseFloat($("speed").value) || 7.5;
    const headingDeg = parseFloat($("heading").value) || 0;
    const overlap = miss < unc;

    // Debris motion: crosses the frame, speed slider sets the pace
    debrisPx += dt * (30 + speed * 24);
    if (debrisPx > 780) debrisPx = -780;

    // Geometry: scale so the bigger of (miss, uncertainty) fits nicely
    const rangeM = Math.max(miss, unc, 200) * 1.45;
    const scale = (Math.min(W, H) / 2 - 46) / rangeM;   // px per metre

    const a = headingDeg * Math.PI / 180;
    const dir = { x: Math.cos(a), y: Math.sin(a) };     // along debris path
    const nrm = { x: -Math.sin(a), y: Math.cos(a) };    // across the path
    const closest = { x: CX + nrm.x * miss * scale, y: CY + nrm.y * miss * scale };
    const R = unc * scale;

    // ── Background + stars ───────────────────────────────────────
    ctx.clearRect(0, 0, W, H);
    for (const s of stars) {
      ctx.globalAlpha = s.a * (0.65 + 0.35 * Math.sin(now / 650 + s.ph));   // twinkle
      ctx.fillStyle = "#d6ecff";
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;

    // ── Finder-chart grid + range rings (250 m steps) ────────────
    ctx.strokeStyle = "rgba(160,200,255,.07)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let gx = 0; gx <= W; gx += 92) { ctx.moveTo(gx, 0); ctx.lineTo(gx, H); }
    for (let gy = 0; gy <= H; gy += 92) { ctx.moveTo(0, gy); ctx.lineTo(W, gy); }
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,.06)";
    for (let rr = 250 * scale; rr < Math.max(W, H); rr += 250 * scale) {
      ctx.beginPath(); ctx.arc(CX, CY, rr, 0, Math.PI * 2); ctx.stroke();
    }

    // ── Earth's limb along the bottom (we are in LEO, 540 km up) ──
    const earthR = 720, earthCY = H + 640;
    const eg = ctx.createLinearGradient(0, H - 90, 0, H);
    eg.addColorStop(0, "#1d63c4"); eg.addColorStop(1, "#0b2f6e");
    ctx.beginPath(); ctx.arc(CX, earthCY, earthR, Math.PI, 2 * Math.PI);
    ctx.closePath();
    ctx.fillStyle = eg; ctx.fill();
    ctx.beginPath(); ctx.arc(CX, earthCY, earthR, Math.PI, 2 * Math.PI);
    ctx.strokeStyle = "rgba(140,210,255,.85)"; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = "rgba(230,244,255,.9)";
    ctx.font = "600 12px 'Segoe UI', sans-serif";
    ctx.fillText("EARTH · satellite altitude 540 km", CX - 105, H - 30);

    // ── Uncertainty circle around our satellite ──────────────────
    ctx.beginPath();
    ctx.arc(CX, CY, R, 0, Math.PI * 2);
    ctx.fillStyle = overlap ? "rgba(255,93,108,.13)" : "rgba(47,224,139,.12)";
    ctx.fill();
    ctx.strokeStyle = overlap ? "#ff7684" : "#3fe0a0";
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.stroke();
    ctx.setLineDash([]);

    // ── Debris path line (straight pass, offset by the miss) ─────
    ctx.strokeStyle = "rgba(255,170,80,.85)";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(closest.x - dir.x * 760, closest.y - dir.y * 760);
    ctx.lineTo(closest.x + dir.x * 760, closest.y + dir.y * 760);
    ctx.stroke();

    // ── Predicted miss distance (dashed, satellite → closest point)
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.beginPath(); ctx.moveTo(CX, CY); ctx.lineTo(closest.x, closest.y); ctx.stroke();
    ctx.setLineDash([]);

    // ── Our satellite (centre, glowing dot + crosshair) ──────────
    const glow = ctx.createRadialGradient(CX, CY, 0, CX, CY, 22);
    glow.addColorStop(0, "rgba(120,200,255,.9)");
    glow.addColorStop(1, "rgba(120,200,255,0)");
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(CX, CY, 22, 0, Math.PI * 2); ctx.fill();
    // Solar panels either side of the satellite body
    ctx.fillStyle = "#2b7de0";
    ctx.strokeStyle = "rgba(191,227,255,.9)";
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.rect(CX - 32, CY - 4, 22, 8); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.rect(CX + 10, CY - 4, 22, 8); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath(); ctx.arc(CX, CY, 6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,.55)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(CX - 16, CY); ctx.lineTo(CX + 16, CY);
    ctx.moveTo(CX, CY - 16); ctx.lineTo(CX, CY + 16);
    ctx.stroke();

    // ── Debris dot (moving along its path; hidden while off-frame) ──
    const dx = closest.x + dir.x * debrisPx;
    const dy = closest.y + dir.y * debrisPx;
    const onScreen = dx >= -25 && dx <= W + 25 && dy >= -25 && dy <= H + 25;
    if (onScreen) {
      const dGlow = ctx.createRadialGradient(dx, dy, 0, dx, dy, 16);
      dGlow.addColorStop(0, "rgba(255,170,80,.85)");
      dGlow.addColorStop(1, "rgba(255,170,80,0)");
      ctx.fillStyle = dGlow;
      ctx.beginPath(); ctx.arc(dx, dy, 16, 0, Math.PI * 2); ctx.fill();
      // Tumbling debris fragment (irregular polygon, spins as it flies)
      const rot = debrisPx * 0.02;
      ctx.fillStyle = "#ffb545";
      ctx.strokeStyle = "#ff8a3d";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const ang = rot + k * Math.PI / 3;
        const rad = (k % 2) ? 4.2 : 6.4;
        const px2 = dx + Math.cos(ang) * rad, py2 = dy + Math.sin(ang) * rad;
        if (k) ctx.lineTo(px2, py2); else ctx.moveTo(px2, py2);
      }
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }

    // ── Labels ───────────────────────────────────────────────────
    ctx.font = "600 16px 'Segoe UI', sans-serif";
    ctx.fillStyle = "#eaf3ff";
    ctx.fillText("Meghna-Sat 1", CX + 14, CY - 12);
    ctx.font = "500 14px 'Segoe UI', sans-serif";
    ctx.fillStyle = overlap ? "#ffb3ba" : "#9ff0cd";
    ctx.fillText("±" + Math.round(unc) + " m uncertainty" + (overlap ? " — overlaps path" : ""), CX + 16, CY + R + 22);
    ctx.fillStyle = "#ffffff";
    // Miss label sits beside the dashed line, away from the centre labels
    const missLabelX = (CX + closest.x) / 2 - dir.x * 58 - 34;
    const missLabelY = (CY + closest.y) / 2 - dir.y * 58 + 18;
    ctx.fillText("miss " + Math.round(miss) + " m",
                 Math.min(W - 120, Math.max(8, missLabelX)),
                 Math.min(H - 10, Math.max(18, missLabelY)));
    ctx.fillStyle = "#ffcf99";
    if (onScreen) {
      const labelX = Math.min(W - 150, Math.max(10, dx + 14));
      const labelY = Math.min(H - 12, Math.max(18, dy - 14));
      ctx.fillText("SL-16 DEB", labelX, labelY);
    }

    // ── Scale bar (bottom-left) ──────────────────────────────────
    const unit = rangeM > 1800 ? 1000 : rangeM > 900 ? 500 : 250;
    const unitPx = unit * scale;
    ctx.strokeStyle = "rgba(255,255,255,.75)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(18, H - 26); ctx.lineTo(18 + unitPx, H - 26);
    ctx.moveTo(18, H - 32); ctx.lineTo(18, H - 20);
    ctx.moveTo(18 + unitPx, H - 32); ctx.lineTo(18 + unitPx, H - 20);
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,.8)";
    ctx.font = "500 13px 'Segoe UI', sans-serif";
    ctx.fillText(unit + " m", 18, H - 38);

    // ── Compass (top-right, finder-chart style) ──────────────────
    ctx.strokeStyle = "rgba(255,255,255,.5)";
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(W - 40, 42, 17, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(W - 40, 54); ctx.lineTo(W - 40, 33);
    ctx.moveTo(W - 45, 39); ctx.lineTo(W - 40, 32); ctx.lineTo(W - 35, 39);
    ctx.stroke();
    ctx.fillStyle = "#eaf3ff";
    ctx.font = "700 13px 'Segoe UI', sans-serif";
    ctx.fillText("N", W - 45, 18);

    requestAnimationFrame(drawEncounter);
  }

  // ── Wiring ─────────────────────────────────────────────────────────
  $("btn-analyze").addEventListener("click", analyze);
  $("btn-reset").addEventListener("click", () => loadScenario("common"));
  document.querySelectorAll(".chip").forEach(chip => {
    chip.addEventListener("click", () => loadScenario(chip.dataset.scenario));
  });
  // Typing in an official field clears the preset highlight (custom values)
  OFFICIAL_FIELDS.forEach(id => {
    $(id).addEventListener("input", () => {
      document.querySelectorAll(".chip").forEach(c => c.classList.remove("active"));
    });
  });
  ["speed", "heading"].forEach(id => {
    $(id).addEventListener("input", updateSliderLabels);
  });

  // Exposed for teammates/testing: window.CDMApp.loadScenario('burn') etc.
  window.CDMApp = { analyze, loadScenario };

  // ── Start: official common case on screen, visual running ──────────
  loadScenario("common");
  requestAnimationFrame(drawEncounter);
})();
