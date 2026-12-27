# Meghna-Sat 1 — Conjunction Data Message (CDM) Decision-Support Tool

An ed decision support tool to assist a novice satellite operator in making sense of a LEO close approach warning (Meghna-Sat 1 (CDM-2026-884)) via a transparent and intelligible set of rules.

> **Disclaimer:** this is an educational prototype only. It does not track any real space debris, it does not simulate orbital mechanics and it does not issue any commands to any real spacecraft.

---

## **Project Goal:**

A CDM arriving doesn't constitute a warning that there's been a collision and a predicted close approach doesn't in itself necessitate a manoeuvre. This tool translates technical alert parameters into:

* A readable **risk and uncertainty assessment**
* A **plain-language explanation** of what the parameters mean
* One of the **three prescribed recommendations**:
  * **Monitor Only**
  * **Prep & Wait for Fresh Radar**
  * **Immediate Avoidance Burn**
* A prioritized list of **next checks** for the operator

---

## **Common Case Scenario: CDM-2026-884**

The tool includes a preloaded demonstration for Meghna-Sat 1 highlighting key orbital decision factors:

* **Orbital Environment:** LEO (\~7.5 km/s relative debris speed)
* **Miss Distance vs. Uncertainty:** e.g., 420 m predicted miss distance with ±650 m position uncertainty (explicitly flagged so operators never treat an uncertain miss distance as "safe")
* **Collision Probability ($P_c$):** Displayed with plain-language odds and data-quality caveats
* **Remaining Fuel:** Surfaces maneuver-cost trade-offs alongside risk
* **Radar Update Timing vs. Burn Upload Deadline:** Evaluates whether fresher tracking arrives before the command cutoff window

---

## **Decision Logic Flow**

1. Ingest CDM warning parameters and mission constraints.
2. **UNCERTAINTY CHECK** — Flag if position uncertainty overlaps with miss distance and score data confidence.
3. **$P_c$ INTERPRETATION** — translate the probability into the understandable odds and include the appropriate tracking quality caveats.
4. **TIMING & FUEL CHECK:** Check the next radar ETA against the burn upload deadline and note the impact of the remaining fuel.
5. **FINAL RECOMMENDATION** — Output one of the three prescribed labels complete with a transparent justification and a Next Checks list.

---

## **How to run**

No build step, no server, no install. Either:

- Open `index.html` directly in any browser, or
- Serve this folder statically, e.g. `python -m http.server 8765` inside
  `meghna-sat-1-cdm-tool/`, then visit `http://localhost:8765/`

## **File map**

| File | Role |
|---|---|
| `index.html` | Page structure (numbered cards 01–06) |
| `styles.css` | Theme and layout (bright space theme) |
| `js/logic.js` | Decision engine: validation + 3 tests + verdict table (pure logic, no DOM) |
| `js/scenarios.js` | Preset data (official CDM-2026-884 case + 2 labeled examples) |
| `js/app.js` | Screen code: rendering cards 02–06 + live encounter canvas |

## **AI / Tool disclosure**

An AI coding assistant (vibe-coding) assisted with writing and refactoring
the code and with drafting documentation. The decision logic, thresholds,
interface design choices and all testing were designed and verified by the
team. No backend, database or external API is used; everything runs in the
browser.