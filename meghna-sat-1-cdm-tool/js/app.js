/* ===== js/app.js (inlined) ===== */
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
  function loadScenario(name, opts) {
    const s = SCEN[name] || SCEN.common;
    for (const id of OFFICIAL_FIELDS) $(id).value = s[id];
    $("speed").value = s.speed;
    $("heading").value = s.heading;
    updateSliderLabels();
    document.querySelectorAll(".chip").forEach(chip => {
      chip.classList.toggle("active", chip.dataset.scenario === name);
    });
    analyze();
    if (!opts || !opts.stay) showView("risk");
  }

  // ── Slider labels (visual-only controls) ───────────────────────────
  function updateSliderLabels() {
    $("speed-out").textContent = Number($("speed").value).toFixed(1) + " km/s";
    $("heading-out").textContent = $("heading").value + "°";
  }

  // ── analyze() — validate → decide (logic.js) → render cards ────────
  function analyze(opts) {
    updateClock();
    updateMissionPanel();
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
      ["out-stats", "out-logic", "out-next-checks", "out-notes"].forEach(id => {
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

    // ── Supporting notes (card 05) ───────────────────────────────────
    const fuelNote = r.fuelOk
      ? "Fuel at " + v.fuel + "% — an avoidance burn is feasible but each burn cuts ~2 months of mission life."
      : "Fuel at " + v.fuel + "% — below " + L.FUEL_MIN + "%; a burn is very costly. Justify carefully before committing.";

    const missionNote = r.missionBeforeTca
      ? "Coastal flood-mapping pass in " + v.mission + " h conflicts with the " + v.tca +
        " h TCA window — expect the pass to be affected if a burn is ordered."
      : "Scheduled mission task occurs after TCA; no direct conflict in this scenario.";

    // ── Plain-language "What to do" guide (inside card 03) ───────────
    let guideTldr, guideSteps;
    if (r.level === "green") {
      guideTldr = tr("No dodge needed — keep watching and save your fuel.", "এড়ানোর দরকার নেই — পর্যবেক্ষণ চালিয়ে যান, জ্বালানি বাঁচান।");
      guideSteps = [
        tr("<b>Leave the thrusters off.</b> The collision chance is below the <b>1-in-10,000</b> safety line, so spending fuel (~2 months of mission life) is not needed.",
           "<b>থ্রাস্টার বন্ধ রাখুন।</b> সংঘর্ষের সম্ভাবনা <b>1-in-10,000</b> নিরাপত্তা রেখার নিচে, তাই জ্বালানি খরচ (প্রায় 2 মাস মিশন আয়ু) দরকার নেই।"),
        tr("<b>Keep tracking the debris.</b> Check the next radar update at <b>T+" + v.radar + " h</b> to make sure the path stays clear" +
          (r.overlap ? " (the uncertainty bubble still overlaps, but the estimated chance is low)." : "."),
          "<b>ধ্বংসাবশেষ ট্র্যাক করা চালিয়ে যান।</b> পথ পরিষ্কার আছে কি না নিশ্চিত হতে <b>T+" + v.radar + " h</b>-এ পরবর্তী রাডার আপডেট দেখুন" +
          (r.overlap ? " (অনিশ্চয়তার বুদবুদ এখনো ওভারল্যাপ করে, কিন্তু আনুমানিক সম্ভাবনা কম)।" : "।")),
        tr("<b>Continue the normal mission.</b> Only re-run this check if a newer alert raises the collision probability.",
           "<b>স্বাভাবিক মিশন চালিয়ে যান।</b> শুধু নতুন অ্যালার্টে সংঘর্ষ সম্ভাবনা বাড়লেই এই চেক আবার চালান।"),
        tr("<b>Write down the decision.</b> Save these numbers and the time in the shift handover for the next operator.",
           "<b>সিদ্ধান্ত লিখে রাখুন।</b> এই সংখ্যা আর সময় শিফট হ্যান্ডওভারে পরবর্তী অপারেটরের জন্য সংরক্ষণ করুন।")
      ];
    } else if (r.level === "amber") {
      guideTldr = tr("Don't fire the thrusters yet — get ready, wait for better radar, then decide.", "এখনই থ্রাস্টার চালাবেন না — প্রস্তুত হোন, ভালো রাডারের জন্য অপেক্ষা করুন, তারপর সিদ্ধান্ত নিন।");
      guideSteps = [
        tr("<b>Hold the burn for now.</b> Wait for the fresh radar scan arriving in <b>T+" + v.radar + " h</b> — newer data usually shrinks the ±" + v.unc + " m uncertainty bubble.",
           "<b>আপাতত বার্ন আটকে রাখুন।</b> <b>T+" + v.radar + " h</b>-এ আসা তাজা রাডার স্ক্যানের জন্য অপেক্ষা করুন — নতুন ডেটা সাধারণত ±" + v.unc + " m অনিশ্চয়তার বুদবুদ ছোট করে।"),
        tr("<b>Get the burn plan ready early.</b> Stage the maneuver now so your team can move fast if the risk does not drop.",
           "<b>বার্ন পরিকল্পনা আগেভাগে তৈরি রাখুন।</b> ম্যানুভার এখনই সাজিয়ে রাখুন যাতে ঝুঁকি না কমলে দ্রুত সিদ্ধান্ত নেওয়া যায়।"),
        tr("<b>Re-run this tool after the radar arrives.</b> Enter the updated numbers before the <b>T+" + v.deadline + " h</b> upload deadline (you have <b>" + r.radarMargin.toFixed(1) + " h</b> of spare time).",
           "<b>রাডার এলেই এই টুল আবার চালান।</b> <b>T+" + v.deadline + " h</b> আপলোড ডেডলাইনের আগে আপডেট সংখ্যা বসান (আপনার হাতে <b>" + r.radarMargin.toFixed(1) + " h</b> বাড়তি সময় আছে)।"),
        tr("<b>Burn only if risk stays high.</b> If collision probability stays ≥ <b>1 in 10,000</b>" +
          (r.overlap ? " and paths still overlap" : "") + ", switch to <b>Immediate Avoidance Burn</b>.",
          "<b>শুধু ঝুঁকি বেশি থাকলেই বার্ন করুন।</b> সংঘর্ষ সম্ভাবনা <b>1 in 10,000</b>-এর উপরে থাকলে" +
          (r.overlap ? " এবং পথ এখনো ওভারল্যাপ করলে" : "") + ", <b>Immediate Avoidance Burn</b>-এ বদলে যান।")
      ];
    } else {
      guideTldr = r.extremePc
        ? tr("Burn now — the collision risk is far too high to wait.", "এখনই বার্ন করুন — সংঘর্ষের ঝুঁকি অপেক্ষা করার জন্য অনেক বেশি।")
        : tr("Burn now — there isn't enough time to safely wait for new radar.", "এখনই বার্ন করুন — নতুন রাডারের জন্য নিরাপদে অপেক্ষা করার সময় নেই।");
      guideSteps = [
        tr("<b>Start the avoidance burn plan right away.</b> Do not wait for the next radar pass; the upload window closes in <b>T+" + v.deadline + " h</b>.",
           "<b>এভয়েড্যান্স বার্ন পরিকল্পনা এখনই শুরু করুন।</b> পরবর্তী রাডার পাসের অপেক্ষা করবেন না; আপলোড জানালা <b>T+" + v.deadline + " h</b>-এ বন্ধ হয়ে যাবে।"),
        tr("<b>Confirm satellite health and fuel.</b> Check thrusters and fuel (<b>" + v.fuel + "%</b> left; one burn costs ~2 months of mission life) with the flight-dynamics supervisor.",
           "<b>স্যাটেলাইটের অবস্থা ও জ্বালানি নিশ্চিত করুন।</b> ফ্লাইট-ডাইনামিক্স সুপারভাইজারের সাথে থ্রাস্টার ও জ্বালানি (<b>" + v.fuel + "%</b> বাকি; একটি বার্নে ~2 মাস মিশন আয়ু কমে) যাচাই করুন।"),
        tr("<b>Upload the burn command on time.</b> Send the maneuver before <b>T+" + v.deadline + " h</b> so the satellite moves safely out of the debris path.",
           "<b>সময়মতো বার্ন কমান্ড আপলোড করুন।</b> স্যাটেলাইট ধ্বংসাবশেষের পথ থেকে নিরাপদে সরে যেতে <b>T+" + v.deadline + " h</b>-এর আগে ম্যানুভার পাঠান।"),
        tr("<b>Warn the mission team &amp; log it.</b> Let them know the <b>T+" + v.mission + " h</b> mission pass may be affected, and record the action for the next shift.",
           "<b>মিশন দলকে জানান ও লগ করুন।</b> জানান <b>T+" + v.mission + " h</b> মিশন পাস প্রভাবিত হতে পারে, আর পরবর্তী শিফটের জন্য কাজটি রেকর্ড করুন।")
      ];
    }

    // ── Card 03 · the verdict ────────────────────────────────────────
    $("out-verdict").innerHTML = `
      <div class="verdict ${r.level}">
        <span class="tag">${r.level === "green" ? "● LOW RISK" : r.level === "amber" ? "● ELEVATED RISK" : "● HIGH RISK"}</span>
        <h3>${r.title}</h3>
        <p>${r.why}</p>
        <div class="verdict-guide">
          <div class="guide-label">${tr("What to do right now — in plain words", "এখনই কী করবেন — সহজ ভাষায়")}</div>
          <div class="guide-tldr">${guideTldr}</div>
          <ol class="guide-steps">
            ${guideSteps.map((s, i) => `<li><span class="gnum">${i + 1}</span><span>${s}</span></li>`).join("")}
          </ol>
        </div>
      </div>`;

    // ── Card 02 · the numbers ────────────────────────────────────────
    const pcClass = r.pcAbove ? "bad" : "ok";
    const uncClass = r.overlap ? "bad" : "ok";
    const radarClass = r.radarBeforeDeadline && !r.timeCritical ? "ok" : "bad";
    $("out-stats").innerHTML = `
      <div class="stats">
        <div class="stat">
          <div class="k">${tr("Collision probability", "সংঘর্ষ সম্ভাবনা")}</div>
          <div class="v ${pcClass}">${L.fmtSci(v.pc)}</div>
          <div class="s">${L.ratio(v.pc)} · ${tr("threshold", "থ্রেশহোল্ড")} ${L.fmtSci(L.PC_THRESHOLD)}</div>
        </div>
        <div class="stat">
          <div class="k">${tr("Uncertainty vs miss", "দূরত্ব বনাম অনিশ্চয়তা")}</div>
          <div class="v ${uncClass}">${r.overlap ? "OVERLAP" : "CLEAR"}</div>
          <div class="s">${tr("miss", "দূরত্ব")} ${v.miss} m vs ±${v.unc} m</div>
        </div>
        <div class="stat">
          <div class="k">${tr("Time to TCA", "TCA পর্যন্ত")}</div>
          <div class="v">${v.tca} h</div>
          <div class="s">${tr("burn deadline in", "বার্ন ডেডলাইন")} ${v.deadline} h</div>
        </div>
        <div class="stat">
          <div class="k">${tr("Fresh radar window", "তাজা রাডার জানালা")}</div>
          <div class="v ${radarClass}">${v.radar} h</div>
          <div class="s">${r.radarMargin >= 0 ? r.radarMargin.toFixed(1) + tr(" h spare before deadline", " h ডেডলাইনের আগে বাকি") : tr("radar arrives AFTER deadline", "রাডার ডেডলাইনের পরে আসে")}</div>
        </div>
        <div class="stat">
          <div class="k">${tr("Fuel remaining", "অবশিষ্ট জ্বালানি")}</div>
          <div class="v ${r.fuelOk ? "ok" : "warn"}">${v.fuel}%</div>
          <div class="s">${tr("burn ≈ −2 months life", "বার্নে ≈ −2 মাস আয়ু কমে")}</div>
        </div>
        <div class="stat">
          <div class="k">${tr("Risk level", "ঝুঁকির মাত্রা")}</div>
          <div class="v ${r.level === "green" ? "ok" : r.level === "amber" ? "warn" : "bad"}">${r.level.toUpperCase()}</div>
          <div class="s">${sat.split("(")[0].trim()}</div>
        </div>
      </div>`;

    // ── Card 04 · how the decision was made (+ flow strip) ───────────
    $("out-logic").innerHTML = `
      <div class="logic">
        <h4>${tr("Decision trace · Input → Logic → Recommendation", "সিদ্ধান্তের ট্রেস · ইনপুট → লজিক → সুপারিশ")}</h4>
        <div class="step"><div class="num">1</div><div class="txt">
          <b>${tr("Input:", "ইনপুট:")}</b> ${cdm} on ${sat}. Intruder ${intruder}. Miss distance <b>${v.miss} m</b>, uncertainty
          <b>±${v.unc} m</b>, Pc <b>${L.fmtSci(v.pc)}</b>, fuel <b>${v.fuel}%</b>, TCA in <b>${v.tca} h</b>,
          next radar in <b>${v.radar} h</b>, burn upload deadline in <b>${v.deadline} h</b>.
        </div></div>
        <div class="step"><div class="num">2</div><div class="txt">
          <b>${tr("Overlap test:", "ওভারল্যাপ পরীক্ষা:")}</b> ${v.miss} m &lt; ±${v.unc} m → the predicted paths <b>${r.overlap ? "overlap" : "do not overlap"}</b>
          (uncertainty ${r.overlap ? "is wider than" : "fits inside"} the miss distance).
          Screening overlap alone does not give a collision chance — Pc is tested next.
        </div></div>
        <div class="step"><div class="num">3</div><div class="txt">
          <b>${tr("Threshold test:", "থ্রেশহোল্ড পরীক্ষা:")}</b> Pc ${L.fmtSci(v.pc)} ${r.pcAbove ? "≥" : "&lt;"} 1 in 10,000 → maneuver planning
          ${r.pcAbove ? "<b>required</b>" : "<b>not required</b>"}${r.extremePc ? " — and Pc is <b>EXTREME</b> (≥ 1 in 100): escalate straight to burn" : ""}.
        </div></div>
        <div class="step"><div class="num">4</div><div class="txt">
          <b>${tr("Timing test:", "টাইমিং পরীক্ষা:")}</b> fresh radar at T+${v.radar} h vs upload deadline T+${v.deadline} h →
          radar margin <b>${r.radarMargin.toFixed(1)} h</b>${r.radarMargin < 0 ? " (radar too late)" : r.timeCritical ? " (critical pressure)" : r.radarMargin < L.RADAR_MARGIN_MIN ? " (thin margin)" : " (adequate)"}.
        </div></div>
        <div class="step"><div class="num">5</div><div class="txt">
          <b>${tr("Recommendation:", "সুপারিশ:")}</b> <b>${r.title}</b>. ${fuelNote}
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

    // ── Next checks (Part A chain: ... → Recommendation → Next Checks) ──
    let nextChecks;
    if (r.level === "green") {
      nextChecks = [
        tr("Re-check Pc at the next radar pass (T+" + v.radar + " h) — escalate if it rises to ≥ 1 in 10,000.", "পরবর্তী রাডার পাসে (T+" + v.radar + " h) Pc আবার দেখুন — 10,000-এ 1 বা তার বেশি হলে এসক্যালেট করুন।"),
        tr("Confirm the miss distance still sits outside the ±" + v.unc + " m uncertainty bubble with fresh data.", "তাজা ডেটা দিয়ে নিশ্চিত করুন মিস দূরত্ব এখনো ±" + v.unc + " m অনিশ্চয়তা বুদবুদের বাইরে আছে।"),
        tr("Log the decision, numbers and time in the shift handover.", "সিদ্ধান্ত, সংখ্যা আর সময় শিফট হ্যান্ডওভারে লগ করুন।"),
      ];
    } else if (r.level === "amber") {
      nextChecks = [
        tr("Stage the burn plan now; confirm the upload window closes at T+" + v.deadline + " h.", "বার্ন পরিকল্পনা এখন সাজান; নিশ্চিত করুন আপলোড জানালা T+" + v.deadline + " h-এ বন্ধ হবে।"),
        tr("Re-run this tool with the fresh radar numbers at T+" + v.radar + " h.", "T+" + v.radar + " h-এ তাজা রাডার সংখ্যা দিয়ে এই টুল আবার চালান।"),
        tr("If Pc stays ≥ 1 in 10,000 after radar, switch to Immediate Avoidance Burn before the deadline.", "রাডারের পরেও Pc ≥ 1 in 10,000 থাকলে ডেডলাইনের আগে Immediate Avoidance Burn-এ বদলে যান।"),
        tr("Confirm satellite health and fuel status (" + v.fuel + "%) with the flight-dynamics supervisor.", "ফ্লাইট-ডাইনামিক্স সুপারভাইজারের সাথে স্যাটেলাইটের অবস্থা ও জ্বালানি (" + v.fuel + "%) নিশ্চিত করুন।"),
      ];
    } else {
      nextChecks = [
        tr("Start the burn plan immediately — the upload window closes at T+" + v.deadline + " h.", "বার্ন পরিকল্পনা এখনই শুরু করুন — আপলোড জানালা T+" + v.deadline + " h-এ বন্ধ হবে।"),
        tr("Confirm thruster health and fuel status (" + v.fuel + "%) with the flight-dynamics supervisor now.", "ফ্লাইট-ডাইনামিক্স সুপারভাইজারের সাথে এখনই থ্রাস্টারের অবস্থা ও জ্বালানি (" + v.fuel + "%) নিশ্চিত করুন।"),
        tr("Warn the mission team that the T+" + v.mission + " h mission pass may be affected.", "মিশন দলকে জানান T+" + v.mission + " h মিশন পাস প্রভাবিত হতে পারে।"),
        tr("Log the burn order and time for the next shift.", "পরবর্তী শিফটের জন্য বার্নের নির্দেশ ও সময় লগ করুন।"),
      ];
    }
    $("out-next-checks").innerHTML = `
      <div class="logic" style="margin-top:16px">
        <h4>${tr("Next checks — after this recommendation", "পরবর্তী চেক — এই সুপারিশের পরে")}</h4>
        <ul class="checks">${nextChecks.map(s => `<li>${s}</li>`).join("")}</ul>
      </div>`;

    // ── Card 05 · scenario notes + stated assumptions ────────────────
    $("out-notes").innerHTML = `
      <div class="section-label">${tr("Scenario notes", "পরিস্থিতির নোট")}</div>
      <div class="limits">
        <b>Fuel:</b> ${fuelNote}<br/>
        <b>Mission task:</b> ${missionNote}<br/>
        <b>Radar physics:</b> Position uncertainty shrinks as newer ground-radar scans arrive closer to TCA;
        fresh passes typically reduce the ±${v.unc} m bubble significantly, which can drop Pc below threshold and
        allow a Monitor-Only decision instead of a costly burn.
      </div>

      <div class="section-label">${tr("Stated assumptions &amp; limits", "ঘোষিত অনুমান ও সীমাবদ্ধতা")}</div>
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



    // Scroll the recommendation into view (suppressed during Flip Finder sweeps)
    if (!opts || opts.scroll !== false) {
      const ov = $("out-verdict");
      if (ov && ov.offsetParent !== null) ov.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }

  // ── Language toggle (English / বাংলা) ─────────────────────────────
  // Official verdict strings (MONITOR ONLY / PREP & WAIT... / IMMEDIATE
  // BURN) and the detailed trace/notes body stay in English by design —
  // they are the submission language. All UI chrome switches language.
  let LANG = "en";
  const BN = {
    brandSub: "সিডিএম ওয়াচ",
    navMission: "মিশন", navAnalyze: "নতুন অ্যালার্ট", navDecision: "সিদ্ধান্ত",
    navLab: "স্টার্টার কেস", navNotes: "অনুমান ও সীমাবদ্ধতা",
    badge: "● ডেমো মোড<small>লোকাল প্রোটোটাইপ · লাইভ ফিড নেই · একটি ফাইলেই অফলাইন চলে</small>",
    h1: "ক্লোজ-অ্যাপ্রোচ ওয়াচ",
    topSub: "Meghna-Sat 1 · CDM-2026-884 — অ্যালার্ট বসানো, ঝুঁকি মাপা, আর পরবর্তী পদক্ষেপ বেছে নেওয়ার এক কনসোল।",
    topNew: "নতুন অ্যালার্ট",
    msHead: "আজকের অ্যালার্ট",
    mkSat: "সুরক্ষিত স্যাটেলাইট", mkIntr: "অনুপ্রবেশকারী বস্তু", mkTca: "সবচেয়ে কাছের পন্থা", mkStatus: "অবস্থা",
    msStatusTxt: "ডেমো কনসোল — মান নতুন অ্যালার্টে, রায় সিদ্ধান্ত পেজে।",
    step1: '<span class="n">1</span> <b>নতুন অ্যালার্ট</b><br>CDM মান বসান (বা অফিসিয়াল কেস লোড করুন)।',
    step2: '<span class="n">2</span> <b>সিদ্ধান্ত</b><br>রায় পড়ুন, লজিকের ট্রেস দেখুন, 3D এনকাউন্টার ঘোরান।',
    step3: '<span class="n">3</span> <b>স্টার্টার কেস</b><br>প্রয়োজনীয় CDM-2026-884 নম্বর দিয়ে অনুশীলন করুন।',
    msBtn1: "নতুন অ্যালার্ট খুলুন", msBtn2: "স্টার্টার কেস",
    anHead: "নতুন অ্যালার্ট — CDM মান বসান", anTag: "কনসোল",
    chipCommon: "CDM-2026-884 · অফিসিয়াল কেস",
    chipMonitor: "উদাহরণ → শুধু পর্যবেক্ষণ",
    chipBurn: "উদাহরণ → তাৎক্ষণিক বার্ন",
    lbCdm: "অ্যালার্ট আইডি", lbSat: "সুরক্ষিত স্যাটেলাইট", lbIntr: "অনুপ্রবেশকারী বস্তু",
    lbTca: "TCA পর্যন্ত সময়", lbMiss: "পূর্বাভাস দূরত্ব", lbUnc: "অবস্থান অনিশ্চয়তা",
    lbPc: "সংঘর্ষ সম্ভাবনা Pc", lbFuel: "অবশিষ্ট জ্বালানি", lbDeadline: "বার্ন আপলোড ডেডলাইন",
    lbRadar: "পরবর্তী তাজা রাডার", lbMission: "নির্ধারিত মিশন",
    helpTca: "দুটি বস্তু সবচেয়ে কাছাকাছি পৌঁছাতে বাকি ঘণ্টা — বাকি সবকিছু যার সাথে মাপা হয়।",
    helpMiss: "সবচেয়ে কাছের পন্থায় পূর্বাভাস ফাঁক। ছোট মানে কাছের পাস।",
    helpUnc: "পূর্বাভাসের চারপাশে ত্রুটির পরিমাণ (±)। এই বুদবুদ মিস দূরত্বের চেয়ে বড় হলে পথগুলো ওভারল্যাপ করতে পারে।",
    helpPc: "আনুমানিক সংঘর্ষের সম্ভাবনা। 0.0001 = 10,000-এ 1 — স্টার্টার প্যাকের আমাদের সতর্কতা রেখা।",
    helpFuel: "একটি এভয়েড্যান্স বার্নে প্রায় 2 মাস মিশন আয়ু কমে (স্টার্টার প্যাকের পরিস্থিতি মান)।",
    helpDeadline: "বার্ন কমান্ড আপলোড করার শেষ ঘণ্টা। এর পরে — খুব দেরি।",
    helpRadar: "তাজা ট্র্যাকিং ডেটা কখন আসবে। নতুন ডেটা সাধারণত অনিশ্চয়তার বুদবুদ ছোট করে।",
    helpMission: "উপকূলীয় বন্যা-ম্যাপিং পাস। বার্নে তা ব্যাহত হতে পারে — কিন্তু নিরাপত্তাই আগে।",
    btnAnalyze: "অ্যালার্ট বিশ্লেষণ করুন",
    formNote: "↺ স্টার্টার প্যাকের অফিসিয়াল CDM-2026-884 মান ফিরিয়ে আনে। টাইপ করলেই রায়, ঘড়ি আর এনকাউন্টার ছবি লাইভ আপডেট হয়।",
    clockH: "🕐 মিশন ঘড়ি — এক নজরে আপনার নাইট শিফট",
    clockSub: "সব সময় এখন থেকে ঘণ্টায় (T+)। সবুজ = নিরাপদ অপেক্ষার জানালা · অ্যাম্বার = ডেডলাইনের শেষ 2 ঘণ্টা · লাল = আপলোড করা খুব দেরি।",
    decHead: "সিদ্ধান্ত", decTag: "রায় + ট্রেস + 3D",
    flipH: "🔍 রায় ফ্লিপ ফাইন্ডার — ঠিক টিপিং পয়েন্ট খুঁজুন",
    flipP: "একটি বোতাম চাপুন আর দেখুন: ইনপুট ধাপে ধাপে <b>আমাদের নিজের সিদ্ধান্ত লজিকের</b> মধ্য দিয়ে সুইপ হয় (কিছুই সাজানো নয় — প্রতিটি ধাপ আসল নিয়ম আবার চালায়)। রায় বদলানো মুহূর্তটাই ফ্লিপ পয়েন্ট। পরে আপনার আসল নম্বর ফিরিয়ে আনা হয়।",
    flipBtnPc: "Pc সুইপ — মনিটর → প্রস্তুতি → বার্ন",
    flipBtnRadar: "রাডার বিলম্ব সুইপ — প্রস্তুতি → বার্ন",
    flipDim: "এখনো সুইপ হয়নি। বিচারকদের টিপ: এটি চেষ্টা করুন, তারপর যেকোনো ইনপুট বদলে আবার সুইপ করুন — ফ্লিপ পয়েন্ট আপনার সংখ্যার সাথে বদলাবে।",
    encHead: "3D-তে এনকাউন্টার — ঘোরাতে টানুন · জুম করতে স্ক্রল করুন",
    vizNote: "ইন্টারঅ্যাক্টিভ 3D এনকাউন্টার ভিউ (ঘোরাতে টানুন · জুম করতে স্ক্রল করুন): সোলার প্যানেলসহ বিস্তারিত Meghna-Sat 1, ট্রেইলসহ ঘূর্ণায়মান ধ্বংসাবশেষ টুকরো, ±1σ অনিশ্চয়তা গোলক, এবং স্কিম্যাটিক এভয়েড্যান্স বার্ন পথ। গতি ও হেডিং স্লাইডার <b>শুধু ভিজ্যুয়াল</b> — সিদ্ধান্ত বদলায় না। জ্যামিতি ব্যাখ্যামূলক, অরবিটাল সিমুলেশন নয়।",
    leg1: '<i class="dot dot-sat"></i> Meghna-Sat 1',
    leg2: '<i class="dot dot-debris"></i> ধ্বংসাবশেষ + অ্যাপ্রোচ ট্রেইল',
    leg3: '<i class="dot dot-miss"></i> হলুদ রেখা = মিস দূরত্ব',
    leg4: '<i class="dot dot-red"></i> ±σ গোলক (লাল = স্যাটেলাইটের সাথে ওভারল্যাপ, অ্যাম্বার = আঁটসাঁট, সবুজ = পরিষ্কার)',
    leg5: '<i class="dot dot-burn"></i> সায়ান ড্যাশ = স্কিম্যাটিক এভয়েড্যান্স পথ',
    labHead: "প্রয়োজনীয় কেস (স্টার্টার প্যাক)", labTag: "আবশ্যক কেস · স্টার্টার প্যাক",
    labIntro: "সেকেন্ডারি স্টার্টার প্যাকের অফিসিয়াল নমুনা কেস দিয়ে অনুশীলন করুন — <b>CDM-2026-884 · Meghna-Sat 1</b> বনাম মৃত রকেট টুকরো SL-16 DEB, সবচেয়ে কাছের পন্থার 26 ঘণ্টা আগে।",
    th1: "প্যারামিটার", th2: "নমুনা মান", th3: "সহজ অর্থ",
    r1p: "মিস দূরত্ব", r1m: "সবচেয়ে কাছের পন্থায় পূর্বাভাস ফাঁক",
    r2p: "অবস্থান অনিশ্চয়তা", r2m: "অনুমানের চারপাশে ত্রুটির পরিমাণ",
    r3p: "সংঘর্ষ সম্ভাবনা", r3m: "প্রায় 1,176-এ 1",
    r4p: "পরবর্তী রাডার আপডেট", r4m: "প্রত্যাশিত নতুন পর্যবেক্ষণ",
    r5p: "রিভিউ ডেডলাইন", r5m: "উল্লেখিত ডেডলাইন পর্যন্ত বাকি সময়",
    r6p: "অবশিষ্ট জ্বালানি", r6m: "উপলব্ধ মিশন জ্বালানি",
    r7p: "নির্ধারিত মিশন কাজ", r7m: "উপকূলীয় বন্যা-ম্যাপিং পাস",
    labBtnCommon: "অফিসিয়াল কেস লোড করুন",
    labBtnMonitor: "মনিটর উদাহরণ লোড করুন",
    labBtnBurn: "তাৎক্ষণিক বার্ন উদাহরণ লোড করুন",
    notesHead: "অনুমান, সীমাবদ্ধতা ও পরিচিতি", notesTag: "শিক্ষামূলক প্রোটোটাইপ",
    aboutP: "Meghna-Sat 1 · CDM সিদ্ধান্ত-সহায়ক টুল — ক্লোজ-অ্যাপ্রোচ অ্যালার্টের জন্য একটি সিদ্ধান্ত-সহায়ক ডেমো। কোনো লাইভ স্যাটেলাইট ক্যাটালগ, TLE/OMM ফিড, SGP4 প্রোপাগেশন, রাডার ইন্টিগ্রেশন, ব্যাকএন্ড স্টোরেজ বা ম্যানুভার-কম্যান্ড ক্ষমতা সংযুক্ত নয়। আসল মহাকাশযান পরিচালনায় এই ডেমো ব্যবহার করবেন না।",
    footer: "Track A-এর জন্য তৈরি · 3rd BSCF জাতীয় জ্যোতির্বিজ্ঞান ক্যাম্প-26 (মাধ্যমিক) · পাবলিক রিপো আবশ্যক · AI/টুল প্রকাশ README.md-তে",
  };
  const tr = (en, bn) => LANG === "bn" ? bn : en;
  function savedLang() {
    try { return localStorage.getItem("ms-lang") || "en"; } catch (_) { return "en"; }
  }
  function setLang(lang) {
    LANG = lang === "bn" ? "bn" : "en";
    document.querySelectorAll("[data-i18n]").forEach(el => {
      if (el.dataset.en === undefined) el.dataset.en = el.textContent;
      el.textContent = LANG === "bn" ? (BN[el.dataset.i18n] || el.dataset.en) : el.dataset.en;
    });
    document.querySelectorAll("[data-i18n-html]").forEach(el => {
      if (el.dataset.enHtml === undefined) el.dataset.enHtml = el.innerHTML;
      el.innerHTML = LANG === "bn" ? (BN[el.dataset.i18nHtml] || el.dataset.enHtml) : el.dataset.enHtml;
    });
    const bl = $("btn-lang");
    if (bl) bl.textContent = LANG === "bn" ? "EN" : "বাংলা";
    try { localStorage.setItem("ms-lang", LANG); } catch (_) { /* storage unavailable */ }
    updateClock();
    updateMissionPanel();
    analyze({ scroll: false, noHistory: true });
  }

  // ── Mission clock (card 01): all hour-values on one T+ timeline ────
  // Display only — it never feeds the decision. Pure arithmetic on the
  // form values, redrawn on every keystroke and every analyze().
  function updateClock() {
    const wrap = $("clock-markers");
    if (!wrap) return;
    const v = values();
    const fmtH = (h) => String(Math.round(h * 10) / 10);
    const maxH = Math.max(v.tca, v.mission, v.deadline, v.radar, 1) * 1.08;
    const marks = [
      { h: 0,         label: tr("NOW", "এখন"),                       cls: "now" },
      { h: v.radar,   label: tr("📡 Radar T+", "📡 রাডার T+") + fmtH(v.radar) + "h",     cls: "radar" },
      { h: v.deadline,label: tr("⏰ Deadline T+", "⏰ ডেডলাইন T+") + fmtH(v.deadline) + "h", cls: "deadline" },
      { h: v.mission, label: tr("🛰 Mission T+", "🛰 মিশন T+") + fmtH(v.mission) + "h",  cls: "mission" },
      { h: v.tca,     label: "💥 TCA T+" + fmtH(v.tca) + "h",          cls: "tca" },
    ];
    wrap.innerHTML = marks.map(m => {
      const pct = Math.min(100, Math.max(0, m.h / maxH * 100));
      const edge = pct > 86 ? " edge" : "";
      return `<div class="clock-marker ${m.cls}${edge}" style="left:${pct.toFixed(1)}%">` +
             `<span class="cm-label">${m.label}</span><span class="cm-dot"></span></div>`;
    }).join("");

    const track = $("clock-track");
    if (track) {
      const marginPct = Math.max(0, (v.deadline - L.RADAR_MARGIN_MIN) / maxH * 100);
      const deadlinePct = Math.min(100, v.deadline / maxH * 100);
      track.style.setProperty("--margin-pct", marginPct.toFixed(1) + "%");
      track.style.setProperty("--deadline-pct", deadlinePct.toFixed(1) + "%");
    }

    const cap = $("clock-caption");
    if (cap) {
      const margin = v.deadline - v.radar;
      if (margin < 0) {
        cap.textContent = tr("⚠️ Fresh radar (T+" + fmtH(v.radar) + "h) arrives AFTER the deadline (T+" +
          fmtH(v.deadline) + "h) — too late to wait for it.",
          "⚠️ তাজা রাডার (T+" + fmtH(v.radar) + "h) ডেডলাইনের (T+" + fmtH(v.deadline) + "h) পরে আসে — অপেক্ষা করা খুব দেরি হয়ে যাবে।");
        cap.className = "bad";
      } else if (margin < L.RADAR_MARGIN_MIN) {
        cap.textContent = tr("⚠️ Only " + margin.toFixed(1) + "h spare after the radar — inside our " +
          L.RADAR_MARGIN_MIN + "h safety margin before the deadline.",
          "⚠️ রাডারের পর মাত্র " + margin.toFixed(1) + "h বাকি — আমাদের " + L.RADAR_MARGIN_MIN + "h নিরাপত্তা মার্জিনের ভেতরে।");
        cap.className = "bad";
      } else {
        cap.textContent = tr("✅ Fresh radar at T+" + fmtH(v.radar) + "h leaves " + margin.toFixed(1) +
          "h spare before the T+" + fmtH(v.deadline) + "h deadline (we want ≥" + L.RADAR_MARGIN_MIN + "h).",
          "✅ T+" + fmtH(v.radar) + "h-এ তাজা রাডার T+" + fmtH(v.deadline) + "h ডেডলাইনের আগে " + margin.toFixed(1) + "h সময় বাঁচিয়ে রাখে (আমরা ≥" + L.RADAR_MARGIN_MIN + "h চাই)।");
        cap.className = "ok";
      }
    }
  }

  // ── Verdict Flip Finder (card 04) ───────────────────────────────────
  // Sweeps ONE input through the real decide() logic in small steps,
  // re-rendering the page each step, and reports every value where the
  // recommendation level changes. Nothing is pre-computed answers —
  // the flip points genuinely move when the other inputs change.
  const waitMs = (ms) => new Promise(res => setTimeout(res, ms));
  let sweeping = false;

  function setFlipBusy(busy) {
    ["btn-flip-pc", "btn-flip-radar"].forEach(id => { const b = $(id); if (b) b.disabled = busy; });
  }
  function flipBad(msg) {
    $("flip-out").innerHTML = `<div class="flip-line bad">⚠️ ${msg}</div>`;
    return [];
  }

  async function sweepPc() {
    if (sweeping) return [];
    if (L.validate(rawValues()).length) {
      return flipBad(tr("Fix the inputs in card 01 first — the sweep needs valid numbers to run.", "আগে কার্ড ০১-এর ইনপুট ঠিক করুন — সুইপ চালাতে বৈধ সংখ্যা লাগবে।"));
    }
    sweeping = true; setFlipBusy(true);
    const original = $("pc").value;
    const flips = [];
    let prev = null, lastPc = null;
    const steps = 70;
    for (let i = 0; i <= steps; i++) {
      const pc = Math.pow(10, -6 + (Math.log10(0.02) + 6) * i / steps);
      $("pc").value = String(Number(pc.toPrecision(4)));
      analyze({ scroll: false, noHistory: true });
      const now = L.decide(values());
      if (prev === null) {
        prev = now;                       // first step sets the baseline — not a flip
      } else if (now.level !== prev.level) {
        // Bisect between lastPc and pc to pinpoint the exact crossing
        const base = values();
        let lo = lastPc, hi = pc;
        for (let k = 0; k < 18; k++) {
          const mid = Math.sqrt(lo * hi);
          if (L.decide({ ...base, pc: mid }).level === prev.level) lo = mid; else hi = mid;
        }
        flips.push({ value: hi, fromTitle: prev.title, toTitle: now.title, toLevel: now.level });
        prev = now;
      }
      lastPc = pc;
      await waitMs(35);
    }
    $("pc").value = original;
    analyze({ scroll: false, noHistory: true });
    sweeping = false; setFlipBusy(false);

    if (!flips.length) {
      $("flip-out").innerHTML =
        `<div class="flip-line">No flip found while sweeping Pc from 1×10⁻⁶ to 2×10⁻² — the verdict stayed <b>${prev.title}</b> the whole way. Try the radar sweep below instead.</div>` +
        `<div class="flip-line dim">Inputs restored to Pc = ${esc(original)}.</div>`;
      return flips;
    }
    const lines = flips.map(f => {
      let why;
      if (f.toLevel === "amber") why = tr("Test ② threshold: the Starter Pack 1-in-10,000 maneuver-planning line.", "পরীক্ষা ② থ্রেশহোল্ড: স্টার্টার প্যাকের 10,000-এ 1 ম্যানুভার-পরিকল্পনা রেখা।");
      else if (f.value >= L.EXTREME_PC) why = tr("Our 1-in-100 escalation line: extreme risk — burn now, don't wait for radar.", "আমাদের 100-এ 1 এসক্যালেশন রেখা: চরম ঝুঁকি — এখনই বার্ন করুন, রাডারের অপেক্ষা নয়।");
      else why = tr("Pc crossed the planning threshold while radar timing is already bad, so Test ③ skips Prep and goes straight to Burn.", "রাডার টাইমিং ইতিমধ্যে খারাপ থাকায় Pc পরিকল্পনা থ্রেশহোল্ড ছাড়ানো মাত্রই পরীক্ষা ③ প্রস্তুতি এড়িয়ে সরাসরি বার্নে যায়।");
      return `<div class="flip-line">🎯 <b>${tr("FLIP", "ফ্লিপ")}</b> — <b>${f.fromTitle}</b> <span class="flip-arrow">→</span> <b>${f.toTitle}</b> at Pc = <b>${L.fmtSci(f.value)}</b> (${L.ratio(f.value)}).<br/>${why}</div>`;
    }).join("");
    $("flip-out").innerHTML = lines +
      `<div class="flip-line dim">Swept 71 live steps through the real logic · inputs restored to Pc = ${esc(original)}.</div>`;
    return flips;
  }

  async function sweepRadar() {
    if (sweeping) return [];
    if (L.validate(rawValues()).length) {
      return flipBad(tr("Fix the inputs in card 01 first — the sweep needs valid numbers to run.", "আগে কার্ড ০১-এর ইনপুট ঠিক করুন — সুইপ চালাতে বৈধ সংখ্যা লাগবে।"));
    }
    sweeping = true; setFlipBusy(true);
    const original = $("radar").value;
    const deadline = num("deadline");
    const upper = Math.max(deadline + 8, 18);
    const flips = [];
    let prev = null, lastR = 0;
    for (let r = 0; r <= upper + 0.001; r += 0.5) {
      $("radar").value = String(Math.round(r * 10) / 10);
      analyze({ scroll: false, noHistory: true });
      const now = L.decide(values());
      if (prev === null) {
        prev = now;                       // first step sets the baseline — not a flip
      } else if (now.level !== prev.level) {
        // Bisect between lastR and r to pinpoint the exact crossing hour
        const base = values();
        let lo = lastR, hi = r;
        for (let k = 0; k < 14; k++) {
          const mid = (lo + hi) / 2;
          if (L.decide({ ...base, radar: mid }).level === prev.level) lo = mid; else hi = mid;
        }
        flips.push({ value: Math.round(hi * 10) / 10, fromTitle: prev.title, toTitle: now.title, toLevel: now.level });
        prev = now;
      }
      lastR = r;
      await waitMs(55);
    }
    $("radar").value = original;
    analyze({ scroll: false, noHistory: true });
    sweeping = false; setFlipBusy(false);

    if (!flips.length) {
      const hint = prev.level === "green"
        ? "Pc is below the 1-in-10,000 threshold, so radar timing never changes the verdict — Monitor Only stands no matter how late the radar is. Raise Pc above 0.0001 and sweep again."
        : "The verdict never changed — check whether Pc is extreme (≥ 1 in 100), which forces Immediate Burn regardless of timing.";
      $("flip-out").innerHTML =
        `<div class="flip-line">No flip found while delaying the radar from T+0h to T+${upper}h — the verdict stayed <b>${prev.title}</b> the whole way.<br/>${hint}</div>` +
        `<div class="flip-line dim">Inputs restored to radar = T+${esc(original)}h.</div>`;
      return flips;
    }
    const lines = flips.map(f =>
      `<div class="flip-line">🎯 <b>${tr("FLIP", "ফ্লিপ")}</b> — <b>${f.fromTitle}</b> <span class="flip-arrow">→</span> <b>${f.toTitle}</b> ${tr("when radar slips past", "রাডার ছাড়িয়ে গেলে")} <b>T+${f.value}h</b>.<br/>` +
      `Deadline is T+${deadline}h minus our ${L.RADAR_MARGIN_MIN}h safety margin = T+${Math.max(0, deadline - L.RADAR_MARGIN_MIN)}h — Test ③ timing.</div>`
    ).join("");
    $("flip-out").innerHTML = lines +
      `<div class="flip-line dim">Swept live through the real logic · inputs restored to radar = T+${esc(original)}h.</div>`;
    return flips;
  }

  // ── Page switching (one view at a time) + Mission panel ──────────
  function showView(name) {
    const el = document.getElementById(name);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "start" });
    document.querySelectorAll(".side-nav a[data-view]").forEach(a => {
      a.classList.toggle("active", a.dataset.view === name);
    });
    if (name === "risk" && window.CDMScene3D && typeof window.CDMScene3D._onResize === "function") {
      window.CDMScene3D._onResize();
    }
  }
  function updateMissionPanel() {
    const set = (id, txt) => { const el = $(id); if (el) el.textContent = txt; };
    set("ms-sat", $("sat").value || "—");
    set("ms-intruder", $("intruder").value || "—");
    set("ms-tca", tr("T+" + (Math.round(num("tca") * 10) / 10) + " h to closest approach", "সবচেয়ে কাছের পন্থা T+" + (Math.round(num("tca") * 10) / 10) + " ঘণ্টা দূরে"));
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
  $("btn-analyze").addEventListener("click", () => { analyze(); showView("risk"); });
  $("btn-reset").addEventListener("click", () => loadScenario("common"));
  const topReset = $("btn-top-reset");
  if (topReset) topReset.addEventListener("click", () => loadScenario("common"));
  const langBtn = $("btn-lang");
  if (langBtn) langBtn.addEventListener("click", () => setLang(LANG === "bn" ? "en" : "bn"));
  document.querySelectorAll("[data-view]").forEach(el => {
    el.addEventListener("click", (e) => { e.preventDefault(); showView(el.dataset.view); });
  });
  $("btn-flip-pc").addEventListener("click", () => { sweepPc(); });
  $("btn-flip-radar").addEventListener("click", () => { sweepRadar(); });
  document.querySelectorAll(".chip").forEach(chip => {
    chip.addEventListener("click", () => loadScenario(chip.dataset.scenario));
  });
  // Typing in an official field clears the preset highlight (custom values)
  OFFICIAL_FIELDS.forEach(id => {
    $(id).addEventListener("input", () => {
      document.querySelectorAll(".chip").forEach(c => c.classList.remove("active"));
      updateClock();
      updateMissionPanel();
    });
  });
  ["speed", "heading"].forEach(id => {
    $(id).addEventListener("input", () => {
      updateSliderLabels();
    });
  });

  // Exposed for teammates/testing: window.CDMApp.loadScenario('burn') etc.
  window.CDMApp = { analyze, loadScenario, sweepPc, sweepRadar, updateClock, showView, updateMissionPanel, setLang };

  // ── Start: official common case on screen ──────────────────────────
  requestAnimationFrame(drawEncounter);
  setLang(savedLang());
  loadScenario("common", { stay: true });
})();
