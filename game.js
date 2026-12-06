const FACTS = [
  "Solar Microgrids keep clean electricity flowing during extreme summer heatwaves!",
  "Urban Forests cool city streets by up to 4°C and filter harmful particulate smog!",
  "Electric Bus Rapid Transit cuts urban carbon emissions and reduces street gridlock!",
  "Bio-Filtration Wetlands naturally clean stormwater runoff before it reaches rivers!",
  "Green Roofs insulate buildings and absorb up to 70% of heavy rainfall!"
];

const DIFFICULTIES = {
  easy:   { maxHp: 180, botSpeedMult: 0.75, botDamage: 0.30, healAmount: 25 },
  normal: { maxHp: 140, botSpeedMult: 1.00, botDamage: 0.50, healAmount: 15 },
  hard:   { maxHp: 100, botSpeedMult: 1.35, botDamage: 0.80, healAmount: 10 }
};

let scene, camera, renderer, blobMesh, blobCore;
let level = 1;
const maxLevels = 5;
let score = 0;
let hp = 180;
let maxHp = 180;
let currentDiff = DIFFICULTIES.easy;
let playing = false;
let bouncePhase = 0;
let angle = 0;
let isDragging = false;
let lastMouseX = 0;

let buildings = [];
let nodes = [];
let bots = [];
let blasts = [];
let particles = [];
const keys = {};

const uiLevel = document.getElementById('ui-level');
const uiHpText = document.getElementById('ui-hp-text');
const uiHpFill = document.getElementById('ui-hp-fill');
const uiNodes = document.getElementById('ui-nodes');
const uiScore = document.getElementById('ui-score');
const banner = document.getElementById('banner');
const overlay = document.getElementById('overlay');
const ovTitle = document.getElementById('ov-title');
const ovDesc = document.getElementById('ov-desc');
const diffSelect = document.getElementById('diff-select');
const startBtn = document.getElementById('start-btn');

function createWindowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 0, 128, 256);

  for (let y = 12; y < 244; y += 24) {
    for (let x = 12; x < 116; x += 26) {
      const lit = Math.random() > 0.45;
      ctx.fillStyle = lit ? '#fef08a' : '#0f172a';
      ctx.fillRect(x, y, 16, 14);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function init3D() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1e293b);
  scene.fog = new THREE.FogExp2(0x1e293b, 0.02);

  camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 150);
  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  document.body.appendChild(renderer.domElement);

  // Atmospheric & Directional Lighting
  const hemi = new THREE.HemisphereLight(0xbae6fd, 0x0f172a, 0.9);
  scene.add(hemi);

  const dirLight = new THREE.DirectionalLight(0xffffff, 1.15);
  dirLight.position.set(30, 50, 25);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.set(2048, 2048);
  dirLight.shadow.camera.near = 1;
  dirLight.shadow.camera.far = 130;
  const d = 55;
  dirLight.shadow.camera.left = -d;
  dirLight.shadow.camera.right = d;
  dirLight.shadow.camera.top = d;
  dirLight.shadow.camera.bottom = -d;
  scene.add(dirLight);

  // Asphalt Ground & City Grid
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(140, 140),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85, metalness: 0.1 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const grid = new THREE.GridHelper(120, 30, 0x334155, 0x1e293b);
  grid.position.y = 0.02;
  scene.add(grid);

  // Gelatinous Subsurface-Style Eco-Blob
  const outerGeo = new THREE.SphereGeometry(0.88, 32, 28);
  const outerMat = new THREE.MeshPhysicalMaterial({
    color: 0x10b981,
    emissive: 0x064e3b,
    roughness: 0.12,
    metalness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.1,
    transparent: true,
    opacity: 0.85
  });
  blobMesh = new THREE.Mesh(outerGeo, outerMat);
  blobMesh.castShadow = true;

  const coreGeo = new THREE.SphereGeometry(0.46, 20, 20);
  const coreMat = new THREE.MeshBasicMaterial({ color: 0x6ee7b7 });
  blobCore = new THREE.Mesh(coreGeo, coreMat);
  blobMesh.add(blobCore);

  blobMesh.position.set(0, 0.88, 0);
  scene.add(blobMesh);

  // Input Listeners
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (k === ' ' && !keys[k] && playing) {
      e.preventDefault();
      fireBlast();
    }
    keys[k] = true;
  });

  window.addEventListener('keyup', (e) => {
    keys[e.key.toLowerCase()] = false;
  });

  window.addEventListener('mousedown', (e) => {
    if (!playing) return;
    isDragging = true;
    lastMouseX = e.clientX;
  });

  window.addEventListener('mousemove', (e) => {
    if (!isDragging || !playing) return;
    const dx = e.clientX - lastMouseX;
    lastMouseX = e.clientX;
    angle -= dx * 0.0065;
  });

  window.addEventListener('mouseup', () => {
    isDragging = false;
  });
}

function clearEntities() {
  [...buildings, ...nodes, ...bots, ...blasts, ...particles].forEach(obj => scene.remove(obj.mesh));
  buildings = [];
  nodes = [];
  bots = [];
  blasts = [];
  particles = [];
}

function spawnBurst(pos, colorHex, count = 12) {
  for (let i = 0; i < count; i++) {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 8, 8),
      new THREE.MeshBasicMaterial({ color: colorHex })
    );
    mesh.position.copy(pos);
    scene.add(mesh);
    particles.push({
      mesh,
      vx: (Math.random() - 0.5) * 0.35,
      vy: Math.random() * 0.25 + 0.08,
      vz: (Math.random() - 0.5) * 0.35,
      life: 28
    });
  }
}

function loadLevel(lvl) {
  clearEntities();
  level = lvl;
  maxHp = currentDiff.maxHp;
  hp = maxHp;
  angle = 0;
  blobMesh.position.set(0, 0.88, 0);

  const skyColors = [0x1e293b, 0x1e3a5f, 0x1b4332, 0x2d6a4f, 0x386641];
  const bg = skyColors[lvl - 1];
  scene.background = new THREE.Color(bg);
  scene.fog.color = new THREE.Color(bg);

  const winTex = createWindowTexture();

  // Generate Realistic Lit Skyscrapers
  for (let gx = -40; gx <= 40; gx += 12) {
    for (let gz = -40; gz <= 40; gz += 12) {
      if (Math.abs(gx) <= 6 && Math.abs(gz) <= 6) continue;
      if (Math.random() < 0.62) {
        const w = 3.8 + Math.random() * 2.2;
        const d = 3.8 + Math.random() * 2.2;
        const h = 7 + Math.random() * 15;
        const mat = new THREE.MeshStandardMaterial({
          map: winTex,
          roughness: 0.35,
          metalness: 0.4
        });
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
        mesh.position.set(gx, h / 2, gz);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        scene.add(mesh);
        buildings.push({ mesh, x: gx, z: gz, hw: w / 2 + 0.85, hd: d / 2 + 0.85 });
      }
    }
  }

  // Generate Sustainability Eco-Nodes
  const nodeCount = 2 + lvl;
  for (let i = 0; i < nodeCount; i++) {
    const a = (Math.PI * 2 * i) / nodeCount + 0.45;
    const dist = 14 + Math.random() * 20;
    const nx = Math.cos(a) * dist;
    const nz = Math.sin(a) * dist;

    const group = new THREE.Group();
    const pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.65, 3.0, 16),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xb45309, roughness: 0.3 })
    );
    pillar.position.y = 1.5;
    pillar.castShadow = true;

    const orb = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.55),
      new THREE.MeshBasicMaterial({ color: 0xfef08a })
    );
    orb.position.y = 3.5;

    group.add(pillar);
    group.add(orb);
    group.position.set(nx, 0, nz);
    scene.add(group);

    nodes.push({
      mesh: group,
      pillar,
      orb,
      x: nx,
      z: nz,
      fixed: false,
      fact: FACTS[(lvl + i) % FACTS.length]
    });
  }

  // Generate Smog Bots
  const botCount = 2 + lvl;
  for (let i = 0; i < botCount; i++) {
    const a = (Math.PI * 2 * i) / botCount + 1.15;
    const dist = 17 + Math.random() * 21;
    const mesh = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.95),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, emissive: 0x7f1d1d, roughness: 0.35 })
    );
    mesh.position.set(Math.cos(a) * dist, 1.0, Math.sin(a) * dist);
    mesh.castShadow = true;
    scene.add(mesh);

    bots.push({
      mesh,
      hp: 2,
      speed: (0.042 + lvl * 0.007) * currentDiff.botSpeedMult
    });
  }

  updateHUD();
}

function fireBlast() {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.32, 14, 14),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
  );
  mesh.position.set(
    blobMesh.position.x + Math.sin(angle) * 1.15,
    1.0,
    blobMesh.position.z + Math.cos(angle) * 1.15
  );
  scene.add(mesh);
  blasts.push({
    mesh,
    vx: Math.sin(angle) * 0.68,
    vz: Math.cos(angle) * 0.68,
    life: 55
  });
}

function updateHUD() {
  const fixed = nodes.filter(n => n.fixed).length;
  uiLevel.textContent = `Sector ${level} / ${maxLevels}`;
  uiHpText.textContent = `HP: ${Math.ceil(hp)} / ${maxHp}`;
  uiHpFill.style.width = `${Math.max(0, (hp / maxHp) * 100)}%`;
  uiNodes.textContent = `Eco-Nodes: ${fixed} / ${nodes.length}`;
  uiScore.textContent = `Score: ${score}`;
}

function endGame(won) {
  playing = false;
  overlay.style.display = 'flex';
  ovTitle.textContent = won ? 'ALL 5 CITY SECTORS RESTORED!' : 'ECO-BLOB DISSOLVED BY SMOG!';
  ovTitle.style.color = won ? '#10b981' : '#f87171';
  ovDesc.textContent = `Final Sustainability Score: ${score}. Choose a difficulty and click below to play again!`;
  startBtn.textContent = 'Play Again';
}

function animate() {
  requestAnimationFrame(animate);
  if (!playing) {
    renderer.render(scene, camera);
    return;
  }

  // 360-Degree Keyboard Turning
  if (keys['arrowleft'] || keys['q']) angle += 0.048;
  if (keys['arrowright'] || keys['e']) angle -= 0.048;

  // Movement
  let fwd = 0;
  let strafe = 0;
  if (keys['w'] || keys['arrowup']) fwd += 0.18;
  if (keys['s'] || keys['arrowdown']) fwd -= 0.14;
  if (keys['a']) strafe += 0.15;
  if (keys['d']) strafe -= 0.15;

  if (fwd !== 0 || strafe !== 0) {
    bouncePhase += 0.22;
    let nx = blobMesh.position.x + Math.sin(angle) * fwd + Math.cos(angle) * strafe;
    let nz = blobMesh.position.z + Math.cos(angle) * fwd - Math.sin(angle) * strafe;
    nx = Math.max(-52, Math.min(52, nx));
    nz = Math.max(-52, Math.min(52, nz));

    const blocked = buildings.some(b => Math.abs(nx - b.x) < b.hw && Math.abs(nz - b.z) < b.hd);
    if (!blocked) {
      blobMesh.position.x = nx;
      blobMesh.position.z = nz;
    }
  } else {
    bouncePhase += 0.08;
  }

  // Squishy Gelatinous Bounce Animation
  const squish = Math.sin(bouncePhase) * 0.15;
  blobMesh.scale.set(1 + squish, 1 - squish, 1 + squish);
  blobMesh.position.y = 0.88 + Math.abs(Math.sin(bouncePhase)) * 0.30;

  // Update Solar Blasts
  for (let i = blasts.length - 1; i >= 0; i--) {
    const b = blasts[i];
    b.mesh.position.x += b.vx;
    b.mesh.position.z += b.vz;
    b.life--;

    let hit = false;
    for (let j = bots.length - 1; j >= 0; j--) {
      const bot = bots[j];
      if (b.mesh.position.distanceTo(bot.mesh.position) < 1.35) {
        bot.hp--;
        hit = true;
        spawnBurst(b.mesh.position, 0x38bdf8, 8);
        if (bot.hp <= 0) {
          spawnBurst(bot.mesh.position, 0xf87171, 16);
          scene.remove(bot.mesh);
          bots.splice(j, 1);
          score += 100;
          hp = Math.min(maxHp, hp + currentDiff.healAmount);
        }
        break;
      }
    }

    if (hit || b.life <= 0) {
      scene.remove(b.mesh);
      blasts.splice(i, 1);
    }
  }

  // Update Particles
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.mesh.position.x += p.vx;
    p.mesh.position.y += p.vy;
    p.mesh.position.z += p.vz;
    p.vy -= 0.015;
    p.life--;
    if (p.life <= 0) {
      scene.remove(p.mesh);
      particles.splice(i, 1);
    }
  }

  // Update Smog Bots
  for (const bot of bots) {
    bot.mesh.rotation.y += 0.04;
    bot.mesh.rotation.x += 0.02;
    const dx = blobMesh.position.x - bot.mesh.position.x;
    const dz = blobMesh.position.z - bot.mesh.position.z;
    const dist = Math.hypot(dx, dz);

    if (dist < 28 && dist > 0.1) {
      bot.mesh.position.x += (dx / dist) * bot.speed;
      bot.mesh.position.z += (dz / dist) * bot.speed;
    }

    if (dist < 1.45) {
      hp -= currentDiff.botDamage;
      if (hp <= 0) {
        hp = 0;
        updateHUD();
        endGame(false);
        return;
      }
    }
  }

  // Update & Repair Eco-Nodes
  for (const n of nodes) {
    n.orb.rotation.y += 0.04;
    n.orb.position.y = 3.5 + Math.sin(Date.now() * 0.004) * 0.22;

    if (!n.fixed && Math.hypot(blobMesh.position.x - n.x, blobMesh.position.z - n.z) < 1.8) {
      n.fixed = true;
      n.pillar.material.color.setHex(0x10b981);
      n.pillar.material.emissive.setHex(0x047857);
      n.orb.material.color.setHex(0x6ee7b7);
      spawnBurst(n.orb.position, 0x10b981, 18);
      score += 250;
      hp = Math.min(maxHp, hp + 25);
      banner.textContent = `ECO-UPGRADE ONLINE: ${n.fact}`;
    }
  }

  // Check Level Advancement
  if (nodes.every(n => n.fixed)) {
    if (level < maxLevels) {
      loadLevel(level + 1);
    } else {
      updateHUD();
      endGame(true);
      return;
    }
  }

  // Smooth Third-Person Camera Follow
  const camX = blobMesh.position.x - Math.sin(angle) * 6.8;
  const camZ = blobMesh.position.z - Math.cos(angle) * 6.8;
  camera.position.lerp(new THREE.Vector3(camX, 4.0, camZ), 0.15);
  camera.lookAt(
    blobMesh.position.x + Math.sin(angle) * 3.2,
    1.2,
    blobMesh.position.z + Math.cos(angle) * 3.2
  );

  updateHUD();
  renderer.render(scene, camera);
}

init3D();
animate();

startBtn.addEventListener('click', () => {
  currentDiff = DIFFICULTIES[diffSelect.value] || DIFFICULTIES.easy;
  score = 0;
  loadLevel(1);
  overlay.style.display = 'none';
  playing = true;
});
