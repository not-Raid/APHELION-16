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
  //  ENCOUNTER VISUAL — interactive 3D schematic (custom renderer)
  //  ─────────────────────────────────────────────────────────────────
  //  A small software 3D engine on a 2D canvas: world points are
  //  rotated (azimuth/elevation) and perspective-projected to screen.
  //  Drag to orbit · scroll to zoom · it slowly auto-rotates when idle.
  //  Satellite at origin, uncertainty = wireframe sphere, debris flies
  //  a straight pass offset by the miss distance. ILLUSTRATIVE
  //  GEOMETRY ONLY — the decision never reads this picture, and it is
  //  not an orbital-mechanics simulation. No external libraries.
  // ═════════════════════════════════════════════════════════════════
  const canvas = $("encounter");
  const ctx = canvas.getContext("2d");
  const W = canvas.width, H = canvas.height, CX = W / 2, CY = H / 2;

  // Fixed star field background (deterministic pseudo-random positions)
  const stars = [];
  for (let i = 0; i < 110; i++) {
    const x = ((Math.sin(i * 127.1) * 43758.5) % 1 + 1) % 1;
    const y = ((Math.sin(i * 311.7) * 28001.8) % 1 + 1) % 1;
    stars.push({ x: x * W, y: y * H, r: 0.8 + (i % 3) * 0.6, a: 0.30 + (i % 5) * 0.13, ph: i * 1.37 });
  }

  // ── Camera state (drag to orbit, wheel to zoom) ───────────────────
  let azimuth = -0.7, elevation = 0.48, zoomF = 1;
  let dragging = false, lastPX = 0, lastPY = 0;
  canvas.addEventListener("pointerdown", e => {
    dragging = true; lastPX = e.clientX; lastPY = e.clientY;
    try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* partially supported */ }
  });
  canvas.addEventListener("pointermove", e => {
    if (!dragging) return;
    azimuth += (e.clientX - lastPX) * 0.005;
    elevation = Math.max(-1.25, Math.min(1.25, elevation + (e.clientY - lastPY) * 0.005));
    lastPX = e.clientX; lastPY = e.clientY;
  });
  const endDrag = () => { dragging = false; };
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);
  canvas.addEventListener("wheel", e => {
    e.preventDefault();
    zoomF = Math.max(0.5, Math.min(2.6, zoomF * Math.exp(-e.deltaY * 0.001)));
  }, { passive: false });

  // Pause the animation while the canvas is off-screen (saves CPU/battery)
  let canvasVisible = true;
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(entries => {
      canvasVisible = entries[0].isIntersecting;
    }, { threshold: 0.05 }).observe(canvas);
  }

  // ── Tiny 3D math helpers ───────────────────────────────────────────
  function rotY(p, a) { const c = Math.cos(a), s = Math.sin(a); return { x: p.x * c + p.z * s, y: p.y, z: -p.x * s + p.z * c }; }
  function rotX(p, a) { const c = Math.cos(a), s = Math.sin(a); return { x: p.x, y: p.y * c - p.z * s, z: p.y * s + p.z * c }; }
  function project(p, baseScale) {
    const q = rotX(rotY(p, azimuth), elevation);
    const persp = 4200 / Math.max(900, 4200 - q.z);
    return { x: CX + q.x * baseScale * persp, y: CY - q.y * baseScale * persp, depth: q.z, persp };
  }
  function line3d(pts, baseScale, close) {
    ctx.beginPath();
    pts.forEach((p, i) => {
      const s = project(p, baseScale);
      if (i === 0) ctx.moveTo(s.x, s.y); else ctx.lineTo(s.x, s.y);
    });
    if (close) ctx.closePath();
    ctx.stroke();
  }
  function poly3d(pts, baseScale) {
    ctx.beginPath();
    pts.forEach((p, i) => {
      const s = project(p, baseScale);
      if (i === 0) ctx.moveTo(s.x, s.y); else ctx.lineTo(s.x, s.y);
    });
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }

  let debrisS = -900;         // debris position along its path (metres)
  let lastT = performance.now();

  function drawEncounter(now) {
    if (!canvasVisible || document.hidden) {
      lastT = now;
      requestAnimationFrame(drawEncounter);
      return;
    }
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    if (!dragging) azimuth += dt * 0.12;   // gentle auto-orbit when idle

    // Read live values (clamped so the picture is always drawable)
    const miss = Math.max(0, num("miss"));
    const unc = Math.max(0, num("unc"));
    const speed = parseFloat($("speed").value) || 7.5;
    const headingDeg = parseFloat($("heading").value) || 0;
    const overlap = miss < unc;

    // Fit: whole uncertainty sphere + path should fit the canvas
    const rangeM = Math.max(miss, unc, 200) * 1.45;
    const baseScale = ((Math.min(W, H) / 2 - 46) / rangeM) * zoomF;

    // Debris motion along its straight path (metres, wraps around)
    debrisS += dt * speed * 45;
    const sLimit = rangeM * 1.7;
    if (debrisS > sLimit) debrisS = -sLimit;

    const hRad = headingDeg * Math.PI / 180;
    const dirH = { x: Math.cos(hRad), z: Math.sin(hRad) };        // along path
    const nrmH = { x: -Math.sin(hRad), z: Math.cos(hRad) };       // across path
    const closest = { x: nrmH.x * miss, y: 0, z: nrmH.z * miss }; // miss point
    const debrisPos = {
      x: closest.x + dirH.x * debrisS, y: 0, z: closest.z + dirH.z * debrisS
    };

    // ── Background + twinkling stars ─────────────────────────────
    ctx.clearRect(0, 0, W, H);
    for (const s of stars) {
      ctx.globalAlpha = s.a * (0.65 + 0.35 * Math.sin(now / 650 + s.ph));
      ctx.fillStyle = "#d6ecff";
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;

    // ── Earth below the encounter plane (big limb disc) ──────────
    const earthC = project({ x: 0, y: -rangeM * 2.45, z: 0 }, baseScale);
    const earthRpx = rangeM * 2.0 * baseScale * earthC.persp;
    // Ocean base with spherical shading (light top-left -> deep bottom-right)
    const eg = ctx.createLinearGradient(0, earthC.y - earthRpx, 0, earthC.y + earthRpx);
    eg.addColorStop(0, "#2f7fe0"); eg.addColorStop(0.5, "#155bb5"); eg.addColorStop(1, "#0a2c66");
    ctx.fillStyle = eg;
    ctx.beginPath(); ctx.arc(earthC.x, earthC.y, earthRpx, 0, Math.PI * 2); ctx.fill();
    ctx.save();
    ctx.beginPath(); ctx.arc(earthC.x, earthC.y, earthRpx, 0, Math.PI * 2); ctx.clip();
    // Continents: clustered green/tan landmasses on the visible limb cap
    const lands = [
      [-0.52, -0.62, 0.30, 0.13, -0.5, "#4da35a"], [-0.38, -0.52, 0.22, 0.11, -0.3, "#6db35c"],
      [-0.62, -0.48, 0.16, 0.09, -0.7, "#57a863"], [-0.30, -0.68, 0.18, 0.09, 0.3, "#8fae54"],
      [-0.08, -0.78, 0.34, 0.15, -0.2, "#c9a86a"], [0.10, -0.66, 0.24, 0.12, 0.4, "#7ab648"],
      [0.02, -0.58, 0.18, 0.09, -0.5, "#55995a"], [0.28, -0.82, 0.20, 0.10, 0.2, "#6db35c"],
      [0.42, -0.62, 0.26, 0.13, -0.4, "#4da35a"], [0.55, -0.74, 0.15, 0.08, 0.5, "#a8a35a"],
      [-0.18, -0.52, 0.26, 0.11, -0.3, "#67a84e"], [0.22, -0.50, 0.20, 0.09, 0.3, "#86b45a"]
    ];
    for (const [lx, ly, lw, lh, lr, lf] of lands) {
      ctx.fillStyle = lf;
      ctx.beginPath();
      ctx.ellipse(earthC.x + lx * earthRpx, earthC.y + ly * earthRpx, lw * earthRpx, lh * earthRpx, lr, 0, Math.PI * 2);
      ctx.fill();
    }
    // Polar ice cap along the top limb
    ctx.fillStyle = "rgba(245,250,255,.88)";
    ctx.beginPath();
    ctx.ellipse(earthC.x - earthRpx * 0.18, earthC.y - earthRpx * 0.99, earthRpx * 0.34, earthRpx * 0.11, 0, 0, Math.PI * 2);
    ctx.fill();
    // Cloud swirls (soft white streaks over land and ocean)
    const clouds = [[-0.40, -0.70, 0.30, 0.05, -0.45], [0.05, -0.88, 0.36, 0.05, -0.15], [0.45, -0.66, 0.28, 0.05, -0.5], [-0.15, -0.58, 0.34, 0.045, -0.25], [0.30, -0.55, 0.26, 0.045, -0.35], [-0.55, -0.52, 0.22, 0.04, -0.3]];
    ctx.fillStyle = "rgba(255,255,255,.28)";
    for (const [clx, cly, cw, ch, cr] of clouds) {
      ctx.beginPath();
      ctx.ellipse(earthC.x + clx * earthRpx, earthC.y + cly * earthRpx, cw * earthRpx, ch * earthRpx, cr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "rgba(255,255,255,.16)";
    for (const [clx, cly, cw, ch, cr] of clouds) {
      ctx.beginPath();
      ctx.ellipse(earthC.x + clx * earthRpx * 1.05, earthC.y + cly * earthRpx - 7, cw * earthRpx * 0.65, ch * earthRpx * 0.6, cr, 0, Math.PI * 2);
      ctx.fill();
    }
    // Night shading: darken the lower-right of the disc (sphere depth)
    const shade = ctx.createRadialGradient(
      earthC.x - earthRpx * 0.35, earthC.y - earthRpx * 0.45, earthRpx * 0.2,
      earthC.x, earthC.y, earthRpx * 1.05);
    shade.addColorStop(0, "rgba(2,8,28,0)");
    shade.addColorStop(0.65, "rgba(2,8,28,.06)");
    shade.addColorStop(1, "rgba(2,8,28,.42)");
    ctx.fillStyle = shade;
    ctx.fillRect(earthC.x - earthRpx, earthC.y - earthRpx, earthRpx * 2, earthRpx * 2);
    ctx.restore();
    // Atmosphere rim glow
    ctx.strokeStyle = "rgba(125,211,252,.35)"; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.arc(earthC.x, earthC.y, earthRpx, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = "rgba(186,230,253,.9)"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(earthC.x, earthC.y, earthRpx, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = "rgba(230,244,255,.9)";
    ctx.font = "700 12px 'Segoe UI', sans-serif";
    ctx.fillText("E A R T H",
                 Math.min(W - 90, Math.max(10, earthC.x - earthRpx * 0.62)),
                 Math.min(H - 10, Math.max(18, earthC.y - earthRpx * 0.38)));

    // ── Encounter-plane grid (every 250 m, faint) ────────────────
    ctx.strokeStyle = "rgba(160,200,255,.13)";
    ctx.lineWidth = 1;
    for (let g = -rangeM; g <= rangeM; g += 250) {
      line3d([{ x: g, y: 0, z: -rangeM }, { x: g, y: 0, z: rangeM }], baseScale);
      line3d([{ x: -rangeM, y: 0, z: g }, { x: rangeM, y: 0, z: g }], baseScale);
    }

    // ── Uncertainty wireframe sphere (red = overlaps path) ───────
    const R = Math.max(unc, 1);
    const sphereColor = overlap ? "rgba(255,110,125,.45)" : "rgba(63,224,160,.42)";
    ctx.strokeStyle = sphereColor;
    ctx.lineWidth = 1.2;
    // Soft filled volume behind the wireframe (reads as a sphere)
    const sphereC = project({ x: 0, y: 0, z: 0 }, baseScale);
    const sphereRpx = R * baseScale;
    const sg = ctx.createRadialGradient(sphereC.x - sphereRpx * 0.35, sphereC.y - sphereRpx * 0.35, sphereRpx * 0.15, sphereC.x, sphereC.y, sphereRpx);
    if (overlap) { sg.addColorStop(0, "rgba(255,110,125,.20)"); sg.addColorStop(1, "rgba(255,110,125,.05)"); }
    else { sg.addColorStop(0, "rgba(63,224,160,.16)"); sg.addColorStop(1, "rgba(63,224,160,.04)"); }
    ctx.fillStyle = sg;
    ctx.beginPath(); ctx.arc(sphereC.x, sphereC.y, sphereRpx, 0, Math.PI * 2); ctx.fill();
    // Latitude circles (sparse = cleaner)
    for (const latDeg of [-35, 0, 35]) {
      const phi = latDeg * Math.PI / 180, ringR = R * Math.cos(phi), yy = R * Math.sin(phi);
      const pts = [];
      for (let k = 0; k <= 28; k++) {
        const t = k / 28 * Math.PI * 2;
        pts.push({ x: ringR * Math.cos(t), y: yy, z: ringR * Math.sin(t) });
      }
      line3d(pts, baseScale);
    }
    // Meridians
    for (const lonDeg of [0, 60, 120]) {
      const lam = lonDeg * Math.PI / 180, pts = [];
      for (let k = 0; k <= 20; k++) {
        const t = -Math.PI / 2 + k / 20 * Math.PI;
        pts.push({ x: R * Math.cos(t) * Math.cos(lam), y: R * Math.sin(t), z: R * Math.cos(t) * Math.sin(lam) });
      }
      line3d(pts, baseScale);
    }

    // ── Debris trajectory (straight line through closest point) ──
    ctx.strokeStyle = "rgba(255,170,80,.85)";
    ctx.lineWidth = 2.5;
    line3d([
      { x: closest.x - dirH.x * sLimit, y: 0, z: closest.z - dirH.z * sLimit },
      { x: closest.x + dirH.x * sLimit, y: 0, z: closest.z + dirH.z * sLimit }
    ], baseScale);

    // ── Predicted miss distance (dashed: satellite → closest) ────
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    line3d([{ x: 0, y: 0, z: 0 }, closest], baseScale);
    ctx.setLineDash([]);

    // ── Our satellite at origin: glow + solar panels + body box ────
    const satScreen = project({ x: 0, y: 0, z: 0 }, baseScale);
    const satGlow = ctx.createRadialGradient(satScreen.x, satScreen.y, 0, satScreen.x, satScreen.y, 42);
    satGlow.addColorStop(0, "rgba(180,225,255,.55)");
    satGlow.addColorStop(1, "rgba(180,225,255,0)");
    ctx.fillStyle = satGlow;
    ctx.beginPath(); ctx.arc(satScreen.x, satScreen.y, 42, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "rgba(43,125,224,.9)";
    ctx.strokeStyle = "rgba(191,227,255,.9)";
    ctx.lineWidth = 1;
    poly3d([{ x: -265, y: -34, z: 0 }, { x: -72, y: -34, z: 0 }, { x: -72, y: 34, z: 0 }, { x: -265, y: 34, z: 0 }], baseScale);
    poly3d([{ x: 72, y: -34, z: 0 }, { x: 265, y: -34, z: 0 }, { x: 265, y: 34, z: 0 }, { x: 72, y: 34, z: 0 }], baseScale);
    const boxHalf = 68;
    const corners = [];
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      corners.push({ x: sx * boxHalf, y: sy * boxHalf * 0.7, z: sz * boxHalf });
    }
    // corners index: (x,y,z) binary — edges differ in exactly one coordinate
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.8;
    for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) {
      const a = corners[i], b = corners[j];
      const diffs = (a.x !== b.x) + (a.y !== b.y) + (a.z !== b.z);
      if (diffs === 1) line3d([a, b], baseScale);
    }

    // ── Debris fragment: tumbling octahedron ─────────────────────
    const tumble = debrisS * 0.01;
    const verts = [
      { x: 98, y: 0, z: 0 }, { x: -98, y: 0, z: 0 },
      { x: 0, y: 76, z: 0 }, { x: 0, y: -76, z: 0 },
      { x: 0, y: 0, z: 98 }, { x: 0, y: 0, z: -98 }
    ].map(p => {
      const q = rotY(rotX(p, tumble * 0.7), tumble);
      return { x: q.x + debrisPos.x, y: q.y + debrisPos.y, z: q.z + debrisPos.z };
    });
    ctx.strokeStyle = "#ff8a3d";
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) {
      if (j === i + 1 && i % 2 === 0) continue;   // skip opposite pairs (0-1, 2-3, 4-5)
      line3d([verts[i], verts[j]], baseScale);
    }
    const dScreen = project(debrisPos, baseScale);
    ctx.fillStyle = "#ffb545";
    ctx.beginPath(); ctx.arc(dScreen.x, dScreen.y, 5, 0, Math.PI * 2); ctx.fill();

    // ── Labels at projected positions ────────────────────────────
    const satLabel = project({ x: 150, y: 155, z: 0 }, baseScale);
    const missMid = project({ x: closest.x / 2, y: 0, z: closest.z / 2 }, baseScale);
    const uncLabel = project({ x: R * 0.72, y: R * 0.72, z: 0 }, baseScale);
    ctx.font = "600 16px 'Segoe UI', sans-serif";
    ctx.fillStyle = "#eaf3ff";
    ctx.fillText("Meghna-Sat 1", satLabel.x + 8, satLabel.y);
    ctx.font = "500 14px 'Segoe UI', sans-serif";
    ctx.fillStyle = overlap ? "#ffb3ba" : "#9ff0cd";
    ctx.fillText("±" + Math.round(unc) + " m uncertainty" + (overlap ? " — overlaps path" : ""), uncLabel.x + 10, uncLabel.y + 16);
    ctx.fillStyle = "#ffffff";
    ctx.fillText("miss " + Math.round(miss) + " m",
                 Math.min(W - 120, Math.max(8, missMid.x - 115)),
                 Math.min(H - 10, Math.max(18, missMid.y + 24)));
    ctx.fillStyle = "#ffcf99";
    ctx.fillText("SL-16 DEB",
                 Math.min(W - 110, Math.max(8, dScreen.x + 12)),
                 Math.min(H - 10, Math.max(18, dScreen.y - 12)));

    // ── Scale bar (bottom-left, screen-space metres) ─────────────
    const unit = rangeM > 1800 ? 1000 : rangeM > 900 ? 500 : 250;
    const unitPx = unit * baseScale;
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

    // ── Compass (top-right, screen up) ───────────────────────────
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
