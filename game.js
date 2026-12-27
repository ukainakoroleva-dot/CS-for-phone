if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});

const idInput = document.getElementById('player-id-input');
const nickInput = document.getElementById('nick-input');
if (localStorage.getItem('bs_id')) idInput.value = localStorage.getItem('bs_id');
if (localStorage.getItem('bs_nick')) nickInput.value = localStorage.getItem('bs_nick');

let faceitLvl = 1, faceitElo = 400, deviceMode = 'weak', inLobby = true;

const LVL_CONFIG = {
  1:  { elo: 400,  botSpeed: 0.025, fireDelay: 2100, accuracy: 0.22, dmg: 10 },
  5:  { elo: 1250, botSpeed: 0.042, fireDelay: 1400, accuracy: 0.42, dmg: 16 },
  8:  { elo: 1750, botSpeed: 0.058, fireDelay: 950,  accuracy: 0.62, dmg: 22 },
  10: { elo: 2200, botSpeed: 0.075, fireDelay: 620,  accuracy: 0.82, dmg: 28 }
};

function updateFaceitUI() {
  document.getElementById('lobby-lvl').textContent = 'LVL ' + faceitLvl;
  document.getElementById('lobby-elo').textContent = faceitElo + ' ELO';
}
updateFaceitUI();

document.querySelectorAll('.mode-btn').forEach(btn => {
  btn.onclick = () => {
    document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    faceitLvl = parseInt(btn.dataset.lvl);
    faceitElo = LVL_CONFIG[faceitLvl].elo;
    updateFaceitUI();
  };
});

document.querySelectorAll('.dev-btn').forEach(btn => {
  btn.onclick = () => {
    document.querySelectorAll('.dev-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    deviceMode = btn.dataset.mode;
  };
});

const WEAPONS = {
  ak47: { name: 'AK-47', dmgBody: 36, dmgHead: 100, rate: 105, maxAmmo: 30, ammo: 30, recoil: 0.017, spread: 0.0055, auto: true, range: 65, speedMult: 1.0 },
  m4a1: { name: 'M4A1-S', dmgBody: 32, dmgHead: 100, rate: 90, maxAmmo: 30, ammo: 30, recoil: 0.011, spread: 0.0038, auto: true, range: 65, speedMult: 1.02 },
  awp:  { name: 'AWP SNIPER', dmgBody: 100, dmgHead: 100, rate: 1100, maxAmmo: 5, ammo: 5, recoil: 0.045, spread: 0.0005, auto: false, range: 95, speedMult: 0.88 },
  knife:{ name: 'KARAMBIT', dmgBody: 55, dmgHead: 100, rate: 400, maxAmmo: 0, ammo: 0, recoil: 0.005, spread: 0, auto: false, range: 2.6, speedMult: 1.18 }
};

let currentW = 'ak47', playerID = '000001', playerNick = 'Player';
let scene, camera, renderer, lobbyChar, weaponGroup, muzzleFlash, audioCtx;
let enemies = [], hitboxes = [], colliders = [], obstacleMeshes = [], tracers = [];
let score = 0, ctScore = 0, tScore = 0, playerHP = 100, roundActive = true;
let reloading = false, isFiring = false, zoomed = false;
let sprayCount = 0, lastShotTime = 0, recoilPitch = 0, recoilYaw = 0;
let yaw = 0, pitch = 0, moveX = 0, moveZ = 0, velY = 0, onGround = true;
const keys = {};

// Ініціалізація 3D-лобі одразу при відкритті гри
initLobbyScene();

function initLobbyScene() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0f172a);
  camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 50);
  camera.position.set(0, 1.35, 3.2);

  renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  document.body.appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x1e293b, 1.2));
  const spot = new THREE.DirectionalLight(0xf59e0b, 1.1);
  spot.position.set(2, 4, 3);
  scene.add(spot);

  // Подіум у лобі
  const podium = new THREE.Mesh(
    new THREE.CylinderGeometry(1.1, 1.2, 0.12, 24),
    new THREE.MeshLambertMaterial({ color: 0x1e293b })
  );
  scene.add(podium);

  // Персонаж із AK-47 у лобі
  lobbyChar = new THREE.Group();
  const legs = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.85, 0.3), new THREE.MeshLambertMaterial({ color: 0x1e293b }));
  legs.position.y = 0.48;
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.68, 0.34), new THREE.MeshLambertMaterial({ color: 0x1d4ed8 }));
  torso.position.y = 1.22;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.32), new THREE.MeshLambertMaterial({ color: 0x0f172a }));
  head.position.y = 1.75;
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.1, 0.04), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
  visor.position.set(0, 1.76, 0.16);

  // Калаш у руках персонажа в лобі
  const ak = new THREE.Group();
  const akBody = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.09, 0.55), new THREE.MeshLambertMaterial({ color: 0x18181b }));
  const akWood = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.08, 0.24), new THREE.MeshLambertMaterial({ color: 0x92400e }));
  akWood.position.set(0, -0.01, -0.15);
  const akMag = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.18, 0.07), new THREE.MeshLambertMaterial({ color: 0x92400e }));
  akMag.position.set(0, -0.1, 0.05); akMag.rotation.x = -0.3;
  ak.add(akBody, akWood, akMag);
  ak.position.set(0.15, 1.25, 0.32);
  ak.rotation.y = 0.55;

  lobbyChar.add(legs, torso, head, visor, ak);
  scene.add(lobbyChar);

  animate();
}

document.getElementById('play-btn').onclick = () => {
  let rawId = idInput.value.replace(/\D/g, '') || '1';
  playerID = rawId.padStart(6, '0');
  playerNick = nickInput.value.trim() || 'Player';
  localStorage.setItem('bs_id', playerID);
  localStorage.setItem('bs_nick', playerNick);

  inLobby = false;
  document.getElementById('player-badge').textContent = `${playerNick} [${playerID}]`;
  document.getElementById('match-mode-lbl').textContent = `FACEIT LVL ${faceitLvl} (${faceitElo})`;
  document.getElementById('lobby').style.display = 'none';
  document.getElementById('hud').style.display = 'block';

  audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  startMirageMatch();
};

function startMirageMatch() {
  const isStrong = deviceMode === 'strong';
  while (scene.children.length > 0) scene.remove(scene.children[0]);

  scene.background = new THREE.Color(0x93c5fd);
  scene.fog = new THREE.Fog(0x93c5fd, 22, isStrong ? 95 : 58);

  camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, isStrong ? 110 : 65);
  camera.rotation.order = 'YXZ';

  renderer.setPixelRatio(isStrong ? Math.min(window.devicePixelRatio, 1.5) : 0.65);
  renderer.setSize(window.innerWidth, window.innerHeight);

  scene.add(new THREE.HemisphereLight(0xfffbeb, 0x78350f, 1.0));
  const dirLight = new THREE.DirectionalLight(0xfef3c7, 0.85);
  dirLight.position.set(18, 30, 15);
  scene.add(dirLight);

  buildMirageMap();
  weaponGroup = new THREE.Group();
  camera.add(weaponGroup);
  scene.add(camera);
  switchWeapon('ak47');

  startRound();
  setupControls();
}

function buildMirageMap() {
  const sandFloor = new THREE.MeshLambertMaterial({ color: 0xd6b887 });
  const sandstoneWall = new THREE.MeshLambertMaterial({ color: 0xe2c799 });
  const darkTrim = new THREE.MeshLambertMaterial({ color: 0x9a7b4f });
  const woodCrate = new THREE.MeshLambertMaterial({ color: 0x854d0e });
  const redSite = new THREE.MeshLambertMaterial({ color: 0xb91c1c });

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(72, 72), sandFloor);
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);

  const siteZone = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), redSite);
  siteZone.rotation.x = -Math.PI / 2;
  siteZone.position.set(-4, 0.02, -4);
  scene.add(siteZone);

  const blocks = [
    { pos: [-5, 1.2, -5], size: [2.4, 2.4, 2.4], mat: woodCrate },
    { pos: [-5, 3.3, -5], size: [2.2, 1.8, 2.2], mat: woodCrate },
    { pos: [-2.8, 1.1, -5], size: [2.0, 2.2, 2.2], mat: woodCrate },
    { pos: [-11, 1.2, -8], size: [2.5, 2.4, 2.5], mat: woodCrate },
    { pos: [6, 1.1, 2], size: [3.2, 2.2, 2.2], mat: sandstoneWall },
    { pos: [7, 2.6, 2], size: [1.6, 1.2, 2.2], mat: darkTrim },
    { pos: [14, 3.0, -4], size: [2.0, 6.0, 14.0], mat: sandstoneWall },
    { pos: [-14, 3.0, 10], size: [2.0, 6.0, 12.0], mat: sandstoneWall },
    { pos: [-2, 3.0, -18], size: [4.5, 6.0, 4.5], mat: sandstoneWall },
    { pos: [10, 1.3, -16], size: [2.6, 2.6, 2.6], mat: woodCrate },
    { pos: [0, 3.5, -36], size:, mat: darkTrim },
    { pos: [0, 3.5, 36], size:, mat: darkTrim },
    { pos: [-36, 3.5, 0], size:, mat: darkTrim },
    { pos: [36, 3.5, 0], size:, mat: darkTrim }
  ];

  blocks.forEach(b => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...b.size), b.mat);
    mesh.position.set(...b.pos);
    scene.add(mesh);
    obstacleMeshes.push(mesh);
    colliders.push(new THREE.Box3().setFromObject(mesh));
  });
}

function startRound() {
  roundActive = true;
  playerHP = 100;
  document.getElementById('hp-val').textContent = playerHP;
  document.getElementById('hp-val').style.color = '#22c55e';
  document.getElementById('round-banner').style.display = 'none';

  camera.position.set(-8, 1.7, 22);
  yaw = -0.2;
  pitch = 0;

  enemies.forEach(b => scene.remove(b));
  enemies = [];
  hitboxes = [];

  [[2, -2], [-9, -12], [9, -10], [4, -24], [-14, -22]].forEach(pt => spawnBot(pt[0], pt[1]));
}

function endRound(playerWon) {
  if (!roundActive) return;
  roundActive = false;
  const banner = document.getElementById('round-banner');
  if (playerWon) {
    ctScore++;
    faceitElo += 25;
    document.getElementById('ct-score').textContent = ctScore;
    banner.textContent = `РАУНД ВИГРАНО! (+25 ELO | ${faceitElo})`;
    banner.style.color = '#22c55e';
  } else {
    tScore++;
    faceitElo = Math.max(100, faceitElo - 25);
    document.getElementById('t-score').textContent = tScore;
    banner.textContent = `ПОРАЗКА (-25 ELO | ${faceitElo})`;
    banner.style.color = '#ef4444';
  }
  document.getElementById('match-mode-lbl').textContent = `FACEIT LVL ${faceitLvl} (${faceitElo})`;
  banner.style.display = 'block';
  setTimeout(startRound, 2500);
}

function playGunSound(type) {
  if (!audioCtx) return;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
osc.type = type === 'knife' ? 'triangle' : 'sawtooth';
const freq = type === 'awp' ? 110 : (type === 'ak47' ? 155 : (type === 'm4a1' ? 190 : 320));
osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
osc.frequency.exponentialRampToValueAtTime(35, audioCtx.currentTime + 0.1);
gain.gain.setValueAtTime(0.15, audioCtx.currentTime);
gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.12);
osc.connect(gain); gain.connect(audioCtx.destination);
osc.start(); osc.stop(audioCtx.currentTime + 0.14);
}
function switchWeapon(key) {
if (reloading) return;
currentW = key;
if (zoomed) toggleZoom(false);
document.querySelectorAll('.w-slot').forEach(el => el.classList.toggle('active', el.dataset.w === key));
const w = WEAPONS[key];
document.getElementById('weapon-name').textContent = w.name;
document.getElementById('bullets').textContent = key === 'knife' ? '∞' : w.ammo;
while (weaponGroup.children.length > 0) weaponGroup.remove(weaponGroup.children[0]);
const dark = new THREE.MeshLambertMaterial({ color: 0x18181b });
const wood = new THREE.MeshLambertMaterial({ color: 0x854d0e });
const green = new THREE.MeshLambertMaterial({ color: 0x166534 });
if (key === 'ak47' || key === 'm4a1') {
const rec = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.08, 0.3), dark);
const hg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, 0.22), key === 'ak47' ? wood : dark); hg.position.set(0, 0.005, -0.24);
const stock = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.085, 0.22), key === 'ak47' ? wood : dark); stock.position.set(0, -0.015, 0.23);
const mag = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.17, 0.065), key === 'ak47' ? wood : dark); mag.position.set(0, -0.1, -0.06); mag.rotation.x = 0.28;
const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.22, 6), dark); barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.015, -0.43);
weaponGroup.add(rec, hg, stock, mag, barrel);
} else if (key === 'awp') {
const body = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.09, 0.55), green);
const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.38, 6), dark); barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.02, -0.44);
const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.24, 8), dark); scope.rotation.x = Math.PI / 2; scope.position.set(0, 0.075, -0.05);
weaponGroup.add(body, barrel, scope);
} else {
const handle = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.04, 0.14), dark);
const blade = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.035, 0.16), new THREE.MeshLambertMaterial({ color: 0xf59e0b }));
blade.position.set(0, 0.01, -0.14); blade.rotation.x = -0.25;
weaponGroup.add(handle, blade);
}
muzzleFlash = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.18, 6), new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0 }));
muzzleFlash.rotation.x = -Math.PI / 2; muzzleFlash.position.set(0, 0.015, -0.58);
weaponGroup.add(muzzleFlash);
weaponGroup.position.set(0.24, -0.22, -0.38);
}
function toggleZoom(forceState) {
if (currentW !== 'awp') return;
zoomed = forceState !== undefined ? forceState : !zoomed;
camera.fov = zoomed ? 28 : 75;
camera.updateProjectionMatrix();
document.getElementById('sniper-scope').style.display = zoomed ? 'block' : 'none';
weaponGroup.visible = !zoomed;
}
function spawnBot(x, z) {
const cfg = LVL_CONFIG[faceitLvl];
const bot = new THREE.Group();
const pants = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.85, 0.34), new THREE.MeshLambertMaterial({ color: 0x1e293b })); pants.position.y = 0.425;
const torso = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.72, 0.38), new THREE.MeshLambertMaterial({ color: 0x991b1b })); torso.position.y = 1.18; torso.userData = { bot, zone: 'body' };
const head = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.38, 0.36), new THREE.MeshLambertMaterial({ color: 0x0f172a })); head.position.y = 1.75; head.userData = { bot, zone: 'head' };
const visor = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.04), new THREE.MeshBasicMaterial({ color: 0xf97316 })); visor.position.set(0, 1.76, 0.18);
const gun = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.55), new THREE.MeshLambertMaterial({ color: 0x111827 })); gun.position.set(0.35, 1.25, 0.3);
bot.add(pants, torso, head, visor, gun);
bot.position.set(x, 0, z);
bot.userData = {
hp: 100, dir: Math.random() > 0.5 ? 1 : -1,
speed: cfg.botSpeed * (0.85 + Math.random() * 0.3),
lastFire: performance.now() + Math.random() * cfg.fireDelay,
headMesh: head, torsoMesh: torso
};
scene.add(bot); enemies.push(bot); hitboxes.push(head, torso);
}
function fireWeapon() {
if (!roundActive || inLobby) return;
const w = WEAPONS[currentW];
const now = performance.now();
if (reloading || now - lastShotTime < w.rate) return;
if (currentW !== 'knife') {
if (w.ammo <= 0) { reload(); return; }
w.ammo--;
document.getElementById('bullets').textContent = w.ammo;
}
lastShotTime = now;
playGunSound(currentW);
if (!w.auto) isFiring = false;
if (currentW === 'knife') {
weaponGroup.position.z = -0.55; weaponGroup.rotation.y = 0.4;
setTimeout(() => { weaponGroup.position.z = -0.38; weaponGroup.rotation.y = 0; }, 140);
} else {
sprayCount++; recoilPitch += w.recoil; recoilYaw += (Math.random() - 0.5) * (w.recoil * 0.8);
weaponGroup.position.z = -0.30; weaponGroup.rotation.x = 0.09; muzzleFlash.material.opacity = 0.9;
setTimeout(() => { weaponGroup.position.z = -0.38; weaponGroup.rotation.x = 0; muzzleFlash.material.opacity = 0; }, 55);
updateCrosshair(Math.min(20, sprayCount * 2.4));
}
const spread = zoomed ? 0 : Math.min(sprayCount * w.spread, 0.075);
const raycaster = new THREE.Raycaster();
raycaster.far = w.range;
raycaster.setFromCamera(new THREE.Vector2((Math.random() - 0.5) * spread, (currentW === 'knife' || zoomed) ? 0 : Math.min(sprayCount * w.spread, 0.055)), camera);
const hits = raycaster.intersectObjects([...hitboxes, ...obstacleMeshes]);
let endPt = new THREE.Vector3(); raycaster.ray.at(Math.min(w.range, 48), endPt);
if (hits.length > 0) {
endPt = hits[0].point;
const part = hits[0].object;
if (part.userData && part.userData.bot) {
const bot = part.userData.bot;
const isHead = part.userData.zone === 'head';
const hm = document.getElementById('hitmarker');
hm.className = isHead ? 'headshot' : ''; hm.style.opacity = '1';
setTimeout(() => hm.style.opacity = '0', 110);
bot.userData.hp -= isHead ? w.dmgHead : w.dmgBody;
if (bot.userData.hp <= 0) {
const div = document.createElement('div');
div.className = 'kill-msg';
div.innerHTML = ${playerNick} <span style="color:#f59e0b">[${w.name}]</span> ${isHead ? '🎯 HS ' : ''}FACEIT Bot;
document.getElementById('kill-feed').appendChild(div);
setTimeout(() => div.remove(), 2500);
scene.remove(bot);
enemies = enemies.filter(e => e !== bot);
hitboxes = hitboxes.filter(h => h !== bot.userData.headMesh && h !== bot.userData.torsoMesh);
score++; document.getElementById('score').textContent = score;
if (enemies.length === 0) endRound(true);
}
}
}
if (currentW !== 'knife') spawnTracer(new THREE.Vector3(0.2, -0.18, -0.8).applyMatrix4(camera.matrixWorld), endPt, 0xfde047);
if (currentW === 'awp' && zoomed) toggleZoom(false);
}
function spawnTracer(startPt, targetPt, colorHex) {
const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([startPt, targetPt]), new THREE.LineBasicMaterial({ color: colorHex, transparent: true, opacity: 0.75 }));
scene.add(line); tracers.push({ mesh: line, life: 4 });
}
function updateCrosshair(gap) {
document.getElementById('ch-top').style.top = (10 - gap) + 'px';
document.getElementById('ch-bot').style.bottom = (10 - gap) + 'px';
document.getElementById('ch-left').style.left = (10 - gap) + 'px';
document.getElementById('ch-right').style.right = (10 - gap) + 'px';
}
function reload() {
const w = WEAPONS[currentW];
if (reloading || currentW === 'knife' || w.ammo === w.maxAmmo) return;
if (zoomed) toggleZoom(false);
reloading = true; sprayCount = 0; document.getElementById('bullets').textContent = 'RELOAD'; weaponGroup.rotation.z = 0.55;
setTimeout(() => { w.ammo = w.maxAmmo; reloading = false; weaponGroup.rotation.z = 0; document.getElementById('bullets').textContent = w.ammo; }, 1150);
}
function damagePlayer(dmg) {
if (!roundActive) return;
playerHP = Math.max(0, playerHP - dmg);
const hpEl = document.getElementById('hp-val');
hpEl.textContent = playerHP; hpEl.style.color = playerHP > 40 ? '#22c55e' : '#ef4444';
const vig = document.getElementById('damage-vignette'); vig.style.opacity = '1';
setTimeout(() => vig.style.opacity = '0', 180);
if (playerHP <= 0) endRound(false);
}
function setupControls() {
document.querySelectorAll('.w-slot').forEach(slot => {
slot.addEventListener('click', () => switchWeapon(slot.dataset.w));
slot.addEventListener('touchstart', e => { e.preventDefault(); switchWeapon(slot.dataset.w); });
});
window.addEventListener('keydown', e => {
keys[e.code] = true;
if (e.code === 'Digit1') switchWeapon('ak47');
if (e.code === 'Digit2') switchWeapon('m4a1');
if (e.code === 'Digit3') switchWeapon('awp');
if (e.code === 'Digit4') switchWeapon('knife');
if (e.code === 'KeyR') reload();
if (e.code === 'Space' && onGround) { velY = 0.16; onGround = false; }
});
window.addEventListener('keyup', e => keys[e.code] = false);
renderer.domElement.addEventListener('mousedown', e => {
if (document.pointerLockElement !== renderer.domElement && window.innerWidth > 768) renderer.domElement.requestPointerLock();
else if (e.button === 2) toggleZoom();
else isFiring = true;
});
window.addEventListener('contextmenu', e => e.preventDefault());
window.addEventListener('mouseup', () => isFiring = false);
window.addEventListener('mousemove', e => {
if (document.pointerLockElement === renderer.domElement) {
const sens = zoomed ? 0.0009 : 0.0024;
yaw -= e.movementX * sens; pitch = Math.max(-1.35, Math.min(1.35, pitch - e.movementY * sens));
}
});
const joyZone = document.getElementById('joy-zone'), joyStick = document.getElementById('joy-stick');
joyZone.addEventListener('touchmove', e => {
e.preventDefault();
const rect = joyZone.getBoundingClientRect(), t = e.targetTouches[0];
let dx = t.clientX - (rect.left + 57), dy = t.clientY - (rect.top + 57);
const dist = Math.min(38, Math.hypot(dx, dy)), angle = Math.atan2(dy, dx);
joyStick.style.transform = translate(${Math.cos(angle)*dist}px, ${Math.sin(angle)*dist}px);
moveX = (Math.cos(angle) * dist) / 38; moveZ = (Math.sin(angle) * dist) / 38;
});
joyZone.addEventListener('touchend', () => { joyStick.style.transform = 'translate(0,0)'; moveX = 0; moveZ = 0; });
let lastTX = 0, lastTY = 0;
const lookZone = document.getElementById('look-zone');
lookZone.addEventListener('touchstart', e => { lastTX = e.targetTouches[0].clientX; lastTY = e.targetTouches[0].clientY; });
lookZone.addEventListener('touchmove', e => {
e.preventDefault();
const t = e.targetTouches[0], sens = zoomed ? 0.002 : 0.0055;
yaw -= (t.clientX - lastTX) * sens; pitch = Math.max(-1.35, Math.min(1.35, pitch - (t.clientY - lastTY) * sens));
lastTX = t.clientX; lastTY = t.clientY;
});
document.getElementById('fire-btn').addEventListener('touchstart', e => { e.preventDefault(); isFiring = true; });
document.getElementById('fire-btn').addEventListener('touchend', () => isFiring = false);
document.getElementById('zoom-btn').addEventListener('touchstart', e => { e.preventDefault(); toggleZoom(); });
document.getElementById('reload-btn').addEventListener('touchstart', e => { e.preventDefault(); reload(); });
document.getElementById('jump-btn').addEventListener('touchstart', e => { e.preventDefault(); if (onGround) { velY = 0.16; onGround = false; } });
window.addEventListener('resize', () => { camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix(); renderer.setSize(window.innerWidth, window.innerHeight); });
}
let frames = 0, lastFpsTime = performance.now();
function animate() {
requestAnimationFrame(animate);
if (inLobby) {
if (lobbyChar) lobbyChar.rotation.y += 0.008;
renderer.render(scene, camera);
return;
}
frames++;
const now = performance.now();
if (now - lastFpsTime >= 1000) { document.getElementById('fps-counter').textContent = 'FPS: ' + frames; frames = 0; lastFpsTime = now; }
if (isFiring) fireWeapon();
else if (sprayCount > 0 && now - lastShotTime > 150) { sprayCount = Math.max(0, sprayCount - 1); updateCrosshair(sprayCount * 2.4); }
recoilPitch *= 0.85; recoilYaw *= 0.85;
camera.rotation.y = yaw + recoilYaw;
camera.rotation.x = Math.max(-1.4, Math.min(1.4, pitch + recoilPitch));
if (roundActive) {
let forward = (keys['KeyW'] ? 1 : 0) - (keys['KeyS'] ? 1 : 0) - moveZ;
let right = (keys['KeyD'] ? 1 : 0) - (keys['KeyA'] ? 1 : 0) + moveX;
const speed = 0.13 * WEAPONS[currentW].speedMult;
const nextX = Math.max(-34, Math.min(34, camera.position.x + (-Math.sin(yaw) * forward + Math.cos(yaw) * right) * speed));
const nextZ = Math.max(-34, Math.min(34, camera.position.z + (-Math.cos(yaw) * forward - Math.sin(yaw) * right) * speed));
const playerBox = new THREE.Box3(new THREE.Vector3(nextX - 0.45, 0.2, nextZ - 0.45), new THREE.Vector3(nextX + 0.45, 1.8, nextZ + 0.45));
if (!colliders.some(c => playerBox.intersectsBox(c))) { camera.position.x = nextX; camera.position.z = nextZ; }
}
camera.position.y += velY;
if (camera.position.y > 1.7) velY -= 0.0085; else { camera.position.y = 1.7; velY = 0; onGround = true; }
const cfg = LVL_CONFIG[faceitLvl];
enemies.forEach(bot => {
bot.position.x += bot.userData.dir * bot.userData.speed;
if (Math.abs(bot.position.x) > 28) bot.userData.dir *= -1;
bot.lookAt(camera.position.x, 0, camera.position.z);
if (roundActive && now - bot.userData.lastFire > cfg.fireDelay) {
bot.userData.lastFire = now + Math.random() * 450;
const botEye = new THREE.Vector3(bot.position.x, 1.5, bot.position.z);
const toPlayer = new THREE.Vector3().subVectors(camera.position, botEye);
if (toPlayer.length() < 45) {
const ray = new THREE.Raycaster(botEye, toPlayer.normalize(), 0.5, toPlayer.length());
if (ray.intersectObjects(obstacleMeshes).length === 0) {
spawnTracer(botEye, camera.position.clone().add(new THREE.Vector3(0, -0.3, 0)), 0xef4444);
if (Math.random() < cfg.accuracy) damagePlayer(cfg.dmg);
}
}
}
});
for (let i = tracers.length - 1; i >= 0; i--) {
if (--tracers[i].life <= 0) { scene.remove(tracers[i].mesh); tracers.splice(i, 1); }
}
renderer.render(scene, camera);
}
