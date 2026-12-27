import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

/**
 * Schematic 3D Encounter Visualizer (Educational Prototype — Not Real Orbital Mechanics).
 * Features detailed low-poly Meghna-Sat 1, composite tumbling debris, fading trajectory
 * trails, Earth horizon backdrop, proportional ±1σ uncertainty sphere, and burn path.
 */
export class EncounterScene3D {
  constructor(container) {
    this.container = container;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x040710);
    this.scene.fog = new THREE.FogExp2(0x040710, 0.012);

    const width = container.clientWidth || 760;
    const height = container.clientHeight || 500;

    this.camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 1000);
    this.camera.position.set(11, 7.5, 14);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.innerHTML = "";
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 4;
    this.controls.maxDistance = 45;

    this.state = {
      missM: 420,
      sigmaM: 650,
      velocityKmS: 7.5,
      hasOverlap: true,
      recommendation: "Prep & Wait for Fresh Radar",
    };

    this._t = 0;
    this._pulse = 0;
    this._debrisTrailPoints = [];
    this._trailLength = 28;

    this._setupLights();
    this._setupStarfield();
    this._setupEarthBackdrop();
    this._setupGrid();
    this._buildSatellite();
    this._buildDebris();
    this._buildUncertaintyAndTrails();

    this._onResize = this._onResize.bind(this);
    window.addEventListener("resize", this._onResize);

    this._animate = this._animate.bind(this);
    this._animate();
  }

  _setupLights() {
    this.scene.add(new THREE.AmbientLight(0x9bb4d8, 0.75));
    const sun = new THREE.DirectionalLight(0xfff7ed, 1.8);
    sun.position.set(18, 22, 14);
    this.scene.add(sun);

    const earthBounce = new THREE.DirectionalLight(0x38bdf8, 0.65);
    earthBounce.position.set(-8, -18, 6);
    this.scene.add(earthBounce);
  }

  _setupStarfield() {
    const starCount = 700;
    const positions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount * 3; i++) {
      positions[i] = (Math.random() - 0.5) * 220;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({ color: 0xe2e8f0, size: 0.24, transparent: true, opacity: 0.75 });
    this.scene.add(new THREE.Points(geo, mat));
  }

  _setupEarthBackdrop() {
    // Subtle curved LEO Earth horizon below the encounter plane
    const earthGeo = new THREE.SphereGeometry(48, 36, 24);
    const earthMat = new THREE.MeshStandardMaterial({
      color: 0x0c4a6e,
      roughness: 0.85,
      metalness: 0.1,
    });
    const earth = new THREE.Mesh(earthGeo, earthMat);
    earth.position.set(0, -54, -10);
    this.scene.add(earth);

    // Thin atmosphere rim glow
    const atmoGeo = new THREE.SphereGeometry(48.6, 36, 24);
    const atmoMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.14,
      side: THREE.BackSide,
    });
    const atmo = new THREE.Mesh(atmoGeo, atmoMat);
    atmo.position.copy(earth.position);
    this.scene.add(atmo);
  }

  _setupGrid() {
    const grid = new THREE.GridHelper(30, 15, 0x1e3a5f, 0x0f172a);
    grid.position.y = -3.8;
    this.scene.add(grid);
  }

  _buildSatellite() {
    // Detailed low-poly Meghna-Sat 1 at (0, 0, 0)
    this.satGroup = new THREE.Group();

    const goldMat = new THREE.MeshStandardMaterial({ color: 0xeab308, metalness: 0.7, roughness: 0.3 });
    const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.75, roughness: 0.35 });
    const silverMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.85, roughness: 0.2 });

    // Octagonal main bus
    const bus = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 1.15, 8), goldMat);
    this.satGroup.add(bus);

    // Top & bottom structural collars
    const topCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 0.12, 8), darkMetalMat);
    topCollar.position.y = 0.58;
    this.satGroup.add(topCollar);

    const botCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 0.12, 8), darkMetalMat);
    botCollar.position.y = -0.58;
    this.satGroup.add(botCollar);

    // High-gain comms dish on top
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.45, 8), silverMat);
    mast.position.set(0.22, 0.82, 0);
    this.satGroup.add(mast);

    const dish = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.18, 14, 1, true), silverMat);
    dish.position.set(0.22, 1.02, 0);
    dish.rotation.x = Math.PI;
    this.satGroup.add(dish);

    // Nadir Earth-observation camera payload
    const lensBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.32, 0.52, 12), darkMetalMat);
    lensBarrel.position.y = -0.82;
    this.satGroup.add(lensBarrel);

    const opticGlass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.21, 0.21, 0.05, 12),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    opticGlass.position.y = -1.07;
    this.satGroup.add(opticGlass);

    // Status beacon on top
    this.beaconMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 10), this.beaconMat);
    beacon.position.set(-0.3, 0.7, 0.25);
    this.satGroup.add(beacon);

    // Solar array booms & segmented panels
    const panelMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, metalness: 0.45, roughness: 0.25 });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.7, roughness: 0.3 });

    for (const side of [-1, 1]) {
      const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.65, 8), silverMat);
      boom.rotation.z = Math.PI / 2;
      boom.position.x = side * 0.92;
      this.satGroup.add(boom);

      const wingFrame = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.08, 0.98), frameMat);
      wingFrame.position.x = side * 2.45;
      this.satGroup.add(wingFrame);

      const wingCells = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.1, 0.86), panelMat);
      wingCells.position.x = side * 2.45;
      this.satGroup.add(wingCells);
    }

    this.scene.add(this.satGroup);
  }

  _buildDebris() {
    // Composite low-poly debris (rocky core + jagged metal shard)
    this.debrisGroup = new THREE.Group();

    const core = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.46, 0),
      new THREE.MeshStandardMaterial({ color: 0xf97316, flatShading: true, roughness: 0.65, metalness: 0.3 })
    );
    this.debrisGroup.add(core);

    const shard = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.06, 0.42),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.75, roughness: 0.35 })
    );
    shard.rotation.set(0.4, 0.3, -0.5);
    shard.position.set(0.25, 0.12, 0);
    this.debrisGroup.add(shard);

    this.scene.add(this.debrisGroup);
  }

  _buildUncertaintyAndTrails() {
    // Satellite nominal trajectory (cyan glowing line + chevron ticks)
    const satCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, -14),
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, 14),
    ]);
    this.satPath = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(satCurve.getPoints(40)),
      new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.6 })
    );
    this.scene.add(this.satPath);

    // Closest-approach anchor
    this.cpaMarker = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0xfacc15 })
    );
    this.scene.add(this.cpaMarker);

    // ±1σ Uncertainty Sphere
    const sphereGeo = new THREE.SphereGeometry(1, 28, 20);
    this.uncertaintyFill = new THREE.Mesh(
      sphereGeo,
      new THREE.MeshBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.18,
        depthWrite: false,
      })
    );
    this.uncertaintyWire = new THREE.Mesh(
      sphereGeo,
      new THREE.MeshBasicMaterial({
        color: 0xf87171,
        wireframe: true,
        transparent: true,
        opacity: 0.3,
      })
    );
    this.scene.add(this.uncertaintyFill);
    this.scene.add(this.uncertaintyWire);

    // Miss distance caliper line
    this.missLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(1, 0, 0)]),
      new THREE.LineBasicMaterial({ color: 0xfacc15 })
    );
    this.scene.add(this.missLine);

    // Full debris trajectory line
    this.debrisTrajLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
      new THREE.LineBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.45 })
    );
    this.scene.add(this.debrisTrajLine);

    // Dynamic fading particle trail behind debris
    const trailPositions = new Float32Array(this._trailLength * 3);
    const trailColors = new Float32Array(this._trailLength * 3);
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute("position", new THREE.BufferAttribute(trailPositions, 3));
    trailGeo.setAttribute("color", new THREE.BufferAttribute(trailColors, 3));
    this.debrisTrail = new THREE.Points(
      trailGeo,
      new THREE.PointsMaterial({
        size: 0.28,
        vertexColors: true,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      })
    );
    this.scene.add(this.debrisTrail);

    // Ghosted avoidance burn trajectory (curved away from debris)
    const burnCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, -10),
      new THREE.Vector3(0, 0, -3),
      new THREE.Vector3(-1.4, 0.35, 3),
      new THREE.Vector3(-4.2, 0.9, 12),
    ]);
    const burnGeo = new THREE.BufferGeometry().setFromPoints(burnCurve.getPoints(40));
    this.burnPath = new THREE.Line(
      burnGeo,
      new THREE.LineDashedMaterial({
        color: 0x22d3ee,
        dashSize: 0.55,
        gapSize: 0.3,
        transparent: true,
        opacity: 0.9,
      })
    );
    this.burnPath.computeLineDistances();
    this.scene.add(this.burnPath);
  }

  update(evalResult) {
    const { input, overlap, fuel, recommendation } = evalResult;
    this.state = {
      missM: input.missM,
      sigmaM: input.sigmaM,
      velocityKmS: input.velocityKmS,
      hasOverlap: overlap.hasOverlap,
      recommendation,
    };

    const maxExtentM = Math.max(input.missM + input.sigmaM, 800);
    const scaleMPerUnit = maxExtentM / 9.5;
    const missUnits = Math.max(0.15, input.missM / scaleMPerUnit);
    const sigmaUnits = Math.max(0.15, input.sigmaM / scaleMPerUnit);

    const cpaPos = new THREE.Vector3(missUnits, 0, 0);
    this.cpaMarker.position.copy(cpaPos);

    this.uncertaintyFill.position.copy(cpaPos);
    this.uncertaintyFill.scale.setScalar(sigmaUnits);
    this.uncertaintyWire.position.copy(cpaPos);
    this.uncertaintyWire.scale.setScalar(sigmaUnits);

    let color = 0x22c55e;
    if (overlap.hasOverlap) {
      color = 0xef4444;
    } else if (overlap.uncertaintyRatio >= 0.5) {
      color = 0xf59e0b;
    }
    this.uncertaintyFill.material.color.setHex(color);
    this.uncertaintyWire.material.color.setHex(color);

    this.missLine.geometry.setFromPoints([new THREE.Vector3(0, 0, 0), cpaPos]);

    const headingRad = (((evalResult.headingDeg ?? 35) - 35) * Math.PI) / 180;
    const baseDir = new THREE.Vector3(-0.35, 0.14, 1).normalize();
    const dir = baseDir.applyAxisAngle(new THREE.Vector3(0, 1, 0), headingRad).normalize();
    this._debrisDir = dir;
    this._cpaPos = cpaPos;

    const startPt = cpaPos.clone().addScaledVector(dir, -14);
    const endPt = cpaPos.clone().addScaledVector(dir, 14);
    this.debrisTrajLine.geometry.setFromPoints([startPt, endPt]);

    const canBurn = !fuel || fuel.tier !== "EXHAUSTED";
    this.burnPath.visible =
      canBurn &&
      (recommendation === "Immediate Avoidance Burn" ||
        recommendation === "Prep & Wait for Fresh Radar");
    this.burnPath.material.opacity =
      recommendation === "Immediate Avoidance Burn" ? 0.95 : 0.45;
  }

  _updateDebrisTrail(currentPos) {
    this._debrisTrailPoints.unshift(currentPos.clone());
    if (this._debrisTrailPoints.length > this._trailLength) {
      this._debrisTrailPoints.pop();
    }

    const posAttr = this.debrisTrail.geometry.attributes.position;
    const colAttr = this.debrisTrail.geometry.attributes.color;

    for (let i = 0; i < this._trailLength; i++) {
      const pt = this._debrisTrailPoints[i] || currentPos;
      posAttr.setXYZ(i, pt.x, pt.y, pt.z);
      const fade = 1 - i / this._trailLength;
      colAttr.setXYZ(i, 0.98 * fade, 0.45 * fade, 0.09 * fade);
    }
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
  }

  _onResize() {
    if (!this.container) return;
    const width = this.container.clientWidth || 760;
    const height = this.container.clientHeight || 500;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  _animate() {
    this._raf = requestAnimationFrame(this._animate);

    const speedFactor = Math.max(0.3, this.state.velocityKmS / 7.5);
    const prevT = this._t;
    this._t = (this._t + 0.011 * speedFactor) % 1;
    if (this._t < prevT) {
      // Clear trail on loop wrap so it doesn't streak across the scene
      this._debrisTrailPoints = [];
    }

    const travel = (this._t - 0.5) * 26;
    if (this._cpaPos && this._debrisDir) {
      const pos = this._cpaPos.clone().addScaledVector(this._debrisDir, travel);
      this.debrisGroup.position.copy(pos);
      this._updateDebrisTrail(pos);
    }

    this.debrisGroup.rotation.x += 0.025;
    this.debrisGroup.rotation.y += 0.035;

    // Gentle satellite beacon pulse
    this._pulse += 0.06;
    const glow = 0.5 + 0.5 * Math.sin(this._pulse);
    this.beaconMat.color.setRGB(0.1 + 0.2 * glow, 0.8 + 0.2 * glow, 1.0);

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    cancelAnimationFrame(this._raf);
    window.removeEventListener("resize", this._onResize);
    this.renderer.dispose();
  }
}
