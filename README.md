# Meghna-Sat 1 — Conjunction Data Message (CDM) Decision-Support Tool

An educational decision-support tool to assist a junior satellite operator in making sense of a Low Earth Orbit (LEO) close-approach warning for **Meghna-Sat 1 (`CDM-2026-884`)** using transparent, explainable rules and an interactive 3D schematic encounter view.

> **Disclaimer:** This is an educational prototype only. It does NOT track real space debris, it does NOT simulate orbital mechanics, and it does NOT issue commands to any real spacecraft.

---

## How to Run on a Fresh PC

Because the app uses modern JavaScript ES Modules (`type="module"`), **do not double-click `index.html` directly** (`file://` URLs are blocked by browser CORS rules). Run it through a local HTTP server in under 30 seconds:

### Step 1: Download / Clone the Repository
```bash
git clone https://github.com/not-Raid/APHELION-16.git
cd APHELION-16/meghna-sat-1-cdm-tool
```
*(Or click **Code → Download ZIP** on GitHub, extract it, and open a terminal inside the `meghna-sat-1-cdm-tool` folder.)*

### Step 2: Start a Local Web Server (Pick Any One Option)

* **Option A — Python (Built into most PCs / Macs):**
  ```bash
  python -m http.server 8080
  ```
  *(On some Windows setups, use `py -m http.server 8080`; on Linux/Mac, `python3 -m http.server 8080`.)*

* **Option B — Node.js:**
  ```bash
  npx serve . -p 8080
  ```

* **Option C — VS Code:**
  Install the **Live Server** extension, right-click `meghna-sat-1-cdm-tool/index.html`, and click **Open with Live Server**.

### Step 3: Open in Your Browser
Open **http://localhost:8080** (requires an internet connection for the Three.js CDN on first load; all decision logic runs locally in your browser).

---

## How to Use the Tool & 3D Encounter Model

1. **Load a Preset or Edit Inputs (`01 · Alert inputs`):**
   * Click **`CDM-2026-884 · official case`** (loaded automatically on startup) or try the **`Example → Monitor Only`** and **`Example → Immediate Burn`** chips.
   * Edit any parameter (Miss Distance, Position Uncertainty `±σ`, Collision Probability $P_c$, TCA, Fuel %, Burn Upload Deadline, Next Fresh Radar, Scheduled Mission) to see live updates.
2. **Read the Recommendation (`02 · Final recommendation`):**
   * Outputs one of three exact verdicts:
     * **`Monitor Only`** (Green)
     * **`Prep & Wait for Fresh Radar`** (Amber)
     * **`Immediate Avoidance Burn`** (Red)
   * Includes a plain-language explanation and a 3-step **Operator Quick-Action Guide**.
3. **Explore the 3D Schematic View (`03 · Risk snapshot · encounter view`):**
   * **Drag** to orbit around Meghna-Sat 1, **scroll** to zoom.
   * **Red sphere** = `±σ` uncertainty overlaps the satellite (`miss < unc`); **Amber** = tight margin; **Green** = clear.
   * **Cyan dashed curve** = schematic avoidance burn trajectory.
   * Use the **Debris relative speed** and **Debris heading** sliders to inspect approach geometry (*visualization only — does not alter the decision*).
4. **Verify Reasoning & Limits (`04` & `05`):**
   * Review the step-by-step **Decision Trace**, **Next Checks**, and **Educational Assumptions & Limits**.

---

## Common Case Scenario: `CDM-2026-884`

* **Protected Satellite:** Meghna-Sat 1 (Active Earth-Observation Satellite, 540 km LEO)
* **Intruder Object:** Dead Rocket Fragment `SL-16 DEB` (~0.4 m, uncontrollable)
* **Orbital Environment:** LEO (~7.5 km/s relative debris speed)
* **Time to Closest Approach (TCA):** 26 hours
* **Miss Distance vs. Uncertainty:** `420 m` predicted miss distance with `±650 m` position uncertainty (flagged as overlapping so operators never treat `420 m` as "safe")
* **Collision Probability ($P_c$):** `8.5 × 10⁻⁴` (~1 in 1,176 — above NASA's `1 in 10,000` reference threshold)
* **Next Fresh Radar vs. Burn Upload Deadline:** Radar arrives in `5 hours`, leaving a `9-hour` buffer before the `14-hour` upload deadline
* **Fuel & Mission Trade-off:** `18%` remaining fuel (a burn costs ~2 months of mission life) and a scheduled coastal flood-mapping pass over southern Bangladesh in `18 hours`

---

## Project Structure

```text
APHELION-16/
├── README.md
└── meghna-sat-1-cdm-tool/
    ├── index.html          # Page layout, SVG space backdrop & Three.js importmap
    ├── styles.css          # Astronomy dark-glass theme & responsive cards
    └── js/
        ├── scenarios.js    # CDM-2026-884 Starter Pack case & example presets
        ├── logic.js        # Pure decision-support engine (rules, Pc, timing, fuel)
        ├── scene3d.js      # Three.js 3D schematic encounter visualizer
        └── app.js          # DOM wiring, input validation & live rendering
```

---

## AI & Tool Disclosure

* **Technologies Used:** Vanilla HTML5, CSS3, JavaScript (ES Modules), and Three.js for the schematic 3D encounter view.
* **AI Assistance:** AI coding assistance (Gemini) was used to help structure the modular JS architecture, refine edge-case validation, and build the Three.js 3D visualization. All orbital thresholds, `CDM-2026-884` parameters, and decision rules were verified against the 3rd BSCF National Astronomy Camp-26 Secondary Starter Pack.
