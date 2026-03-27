const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

const ui = {
  timeSurvived: document.getElementById("timeSurvived"),
  intensity: document.getElementById("intensity"),
  dashStatus: document.getElementById("dashStatus"),
  stasisStatus: document.getElementById("stasisStatus"),
  incomingSkill: document.getElementById("incomingSkill"),
  overlay: document.getElementById("overlay"),
  deathReason: document.getElementById("deathReason"),
  retryButton: document.getElementById("retryButton"),
  currentProfile: document.getElementById("currentProfile"),
  currentBest: document.getElementById("currentBest"),
  profileStatus: document.getElementById("profileStatus"),
  profileNameInput: document.getElementById("profileNameInput"),
  createProfileButton: document.getElementById("createProfileButton"),
  profileSelect: document.getElementById("profileSelect"),
  loadProfileButton: document.getElementById("loadProfileButton"),
  leaderboardList: document.getElementById("leaderboardList"),
  historyList: document.getElementById("historyList"),
};

const STORAGE_KEY = "lucianDodgeProfiles";
const ACTIVE_PROFILE_KEY = "lucianDodgeActiveProfile";

const arena = {
  width: canvas.width,
  height: canvas.height,
  padding: 54,
};

const skillPool = [
  { champion: "Ezreal", skill: "Mystic Shot", speed: 720, radius: 11, color: "#7ce2ff", accent: "#d9fbff", motif: "bolt" },
  { champion: "Lux", skill: "Light Binding", speed: 650, radius: 16, color: "#ffd166", accent: "#fff5c4", motif: "nova" },
  { champion: "Morgana", skill: "Dark Binding", speed: 600, radius: 18, color: "#9b6bff", accent: "#ead7ff", motif: "orb" },
  { champion: "Blitzcrank", skill: "Rocket Grab", speed: 630, radius: 17, color: "#ff9f43", accent: "#ffe6bd", motif: "claw" },
  { champion: "Ahri", skill: "Charm", speed: 640, radius: 15, color: "#ff6fae", accent: "#ffd8e7", motif: "heart" },
  { champion: "Nidalee", skill: "Javelin Toss", speed: 780, radius: 10, color: "#9effa6", accent: "#efffe8", motif: "spear" },
];

const state = {
  mouse: { x: arena.width / 2, y: arena.height / 2 },
  moveTarget: null,
  projectiles: [],
  bursts: [],
  particles: [],
  time: 0,
  spawnTimer: 0,
  alive: true,
  lastSkill: null,
  runSaved: false,
  profiles: [],
  activeProfileId: null,
  onlineEnabled: false,
};

const player = {
  x: arena.width / 2,
  y: arena.height / 2,
  radius: 14,
  moveSpeed: 300,
  facing: 0,
  runCycle: 0,
  velocityX: 0,
  velocityY: 0,
  dash: {
    active: false,
    timeLeft: 0,
    cooldown: 0,
    duration: 0.2,
    cooldownDuration: 3.8,
    speed: 920,
    dirX: 1,
    dirY: 0,
  },
  stasis: {
    active: false,
    timeLeft: 0,
    cooldown: 0,
    duration: 2,
    cooldownDuration: 18,
  },
};

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function formatSeconds(seconds) {
  return `${seconds.toFixed(1)}s`;
}

function formatDate(isoString) {
  return new Date(isoString).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function uid() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

async function apiRequest(path, options = {}) {
  const response = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });

  if (!response.ok) {
    throw new Error(`API ${response.status}`);
  }

  return response.json();
}

function saveProfiles() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state.profiles));
  if (state.activeProfileId) {
    localStorage.setItem(ACTIVE_PROFILE_KEY, state.activeProfileId);
  } else {
    localStorage.removeItem(ACTIVE_PROFILE_KEY);
  }
}

function loadLocalProfiles() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    state.profiles = raw ? JSON.parse(raw) : [];
  } catch {
    state.profiles = [];
  }
  state.activeProfileId = localStorage.getItem(ACTIVE_PROFILE_KEY);
  if (state.activeProfileId && !getActiveProfile()) {
    state.activeProfileId = null;
    localStorage.removeItem(ACTIVE_PROFILE_KEY);
  }
}

function getActiveProfile() {
  return state.profiles.find((profile) => profile.id === state.activeProfileId) || null;
}

function sanitizeProfileName(name) {
  return String(name).replace(/\s+/g, " ").trim().slice(0, 18);
}

async function detectOnlineMode() {
  try {
    const health = await apiRequest("/api/health");
    state.onlineEnabled = Boolean(health.ok && health.mode === "postgres");
  } catch {
    state.onlineEnabled = false;
  }
}

async function syncProfilesFromApi() {
  if (!state.onlineEnabled) return;
  const data = await apiRequest("/api/profiles");
  state.profiles = data.profiles.map((profile) => ({
    id: profile.id,
    name: profile.name,
    createdAt: profile.createdAt,
    lastPlayedAt: profile.lastPlayedAt,
    bestTime: Number(profile.bestTime || 0),
    runs: [],
    runCount: Number(profile.runCount || 0),
  }));
  if (state.activeProfileId && !getActiveProfile()) {
    state.activeProfileId = null;
  }
}

async function loadProfiles() {
  loadLocalProfiles();
  await detectOnlineMode();

  if (state.onlineEnabled) {
    await syncProfilesFromApi();
    ui.profileStatus.textContent = "Online leaderboard connected. Profiles are shared across players.";
  } else {
    ui.profileStatus.textContent = "Offline browser mode. Deploy on Render to share profiles and rankings online.";
  }
  saveProfiles();
}

async function createOrSwitchProfile() {
  const name = sanitizeProfileName(ui.profileNameInput.value);
  if (!name) {
    ui.profileStatus.textContent = "Enter a player name first.";
    return;
  }

  if (state.onlineEnabled) {
    const data = await apiRequest("/api/profiles", {
      method: "POST",
      body: JSON.stringify({ name }),
    });
    state.activeProfileId = data.profile.id;
    await syncProfilesFromApi();
    saveProfiles();
    ui.profileStatus.textContent = data.created
      ? `Created online profile: ${data.profile.name}.`
      : `Loaded online profile: ${data.profile.name}.`;
  } else {
    const existing = state.profiles.find((profile) => profile.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      state.activeProfileId = existing.id;
      ui.profileStatus.textContent = `Switched to local profile: ${existing.name}.`;
    } else {
      const profile = {
        id: uid(),
        name,
        createdAt: new Date().toISOString(),
        bestTime: 0,
        runs: [],
        lastPlayedAt: null,
      };
      state.profiles.push(profile);
      state.activeProfileId = profile.id;
      ui.profileStatus.textContent = `Created local profile: ${profile.name}.`;
    }
    saveProfiles();
  }

  ui.profileNameInput.value = "";
  await renderProfilesUi();
}

async function loadSelectedProfile() {
  const id = ui.profileSelect.value;
  if (!id) {
    ui.profileStatus.textContent = "Choose a saved profile from the list.";
    return;
  }

  state.activeProfileId = id;
  saveProfiles();
  const profile = getActiveProfile();
  ui.profileStatus.textContent = profile ? `Loaded profile: ${profile.name}.` : "Profile could not be loaded.";
  await renderProfilesUi();
}

async function recordRun(seconds, reason) {
  const profile = getActiveProfile();
  if (!profile || state.runSaved) return;

  const run = {
    id: uid(),
    time: Number(seconds.toFixed(2)),
    playedAt: new Date().toISOString(),
    reason,
  };

  if (state.onlineEnabled) {
    await apiRequest("/api/runs", {
      method: "POST",
      body: JSON.stringify({
        profileId: profile.id,
        time: run.time,
        reason: run.reason,
      }),
    });
    await syncProfilesFromApi();
  } else {
    profile.runs.unshift(run);
    profile.runs = profile.runs.slice(0, 20);
    profile.bestTime = Math.max(profile.bestTime || 0, run.time);
    profile.lastPlayedAt = run.playedAt;
    saveProfiles();
  }

  state.runSaved = true;
  await renderProfilesUi();
}

async function renderLeaderboard() {
  ui.leaderboardList.innerHTML = "";
  let ranked = [];

  if (state.onlineEnabled) {
    const data = await apiRequest("/api/leaderboard");
    ranked = data.leaderboard;
  } else {
    ranked = [...state.profiles]
      .sort((a, b) => (b.bestTime || 0) - (a.bestTime || 0))
      .slice(0, 8);
  }

  if (!ranked.length) {
    const item = document.createElement("li");
    item.className = "empty";
    item.textContent = state.onlineEnabled ? "No shared scores yet." : "No saved players yet.";
    ui.leaderboardList.appendChild(item);
    return;
  }

  ranked.forEach((profile, index) => {
    const runCount = profile.runCount ?? (profile.runs || []).length;
    const item = document.createElement("li");
    item.innerHTML = `
      <span class="board-name">#${index + 1} ${profile.name}</span>
      <span class="board-meta">
        <strong>${formatSeconds(profile.bestTime || 0)}</strong><br>
        ${runCount} runs
      </span>
    `;
    ui.leaderboardList.appendChild(item);
  });
}

async function renderHistory() {
  ui.historyList.innerHTML = "";
  const profile = getActiveProfile();

  if (!profile) {
    const item = document.createElement("li");
    item.className = "empty";
    item.textContent = "Select a profile to view run history.";
    ui.historyList.appendChild(item);
    return;
  }

  let runs = [];
  if (state.onlineEnabled) {
    const data = await apiRequest(`/api/profiles/${profile.id}/history`);
    runs = data.runs;
  } else {
    runs = profile.runs.slice(0, 8);
  }

  if (!runs.length) {
    const item = document.createElement("li");
    item.className = "empty";
    item.textContent = "No runs saved for this player yet.";
    ui.historyList.appendChild(item);
    return;
  }

  runs.forEach((run) => {
    const item = document.createElement("li");
    item.innerHTML = `
      <span class="board-name">${formatSeconds(run.time)}</span>
      <span class="board-meta">${run.reason}<br>${formatDate(run.playedAt)}</span>
    `;
    ui.historyList.appendChild(item);
  });
}

async function renderProfilesUi() {
  const profile = getActiveProfile();

  ui.profileSelect.innerHTML = "";
  if (!state.profiles.length) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = "No saved profiles";
    ui.profileSelect.appendChild(option);
  } else {
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "Choose a profile";
    ui.profileSelect.appendChild(placeholder);

    [...state.profiles]
      .sort((a, b) => a.name.localeCompare(b.name))
      .forEach((entry) => {
        const option = document.createElement("option");
        option.value = entry.id;
        option.textContent = entry.name;
        option.selected = entry.id === state.activeProfileId;
        ui.profileSelect.appendChild(option);
      });
  }

  ui.currentProfile.textContent = profile ? profile.name : "No profile selected";
  ui.currentBest.textContent = profile && profile.bestTime ? formatSeconds(profile.bestTime) : "-";
  if (!profile && !state.profiles.length) {
    ui.profileStatus.textContent = state.onlineEnabled
      ? "Create or select a shared profile to save online ranked runs."
      : "Create or select a profile to save ranked runs over time.";
  }

  await renderLeaderboard();
  await renderHistory();
}

function resetGame() {
  player.x = arena.width / 2;
  player.y = arena.height / 2;
  player.facing = 0;
  player.runCycle = 0;
  player.dash.active = false;
  player.dash.timeLeft = 0;
  player.dash.cooldown = 0;
  player.stasis.active = false;
  player.stasis.timeLeft = 0;
  player.stasis.cooldown = 0;
  state.projectiles = [];
  state.bursts = [];
  state.particles = [];
  state.moveTarget = null;
  state.time = 0;
  state.spawnTimer = 1.1;
  state.alive = true;
  state.lastSkill = null;
  state.runSaved = false;
  ui.overlay.classList.add("hidden");
  ui.deathReason.textContent = "A projectile connected with Lucian.";
}

function setDeath(skill) {
  if (!state.alive) {
    return;
  }

  state.alive = false;
  const skillLabel = skill ? `${skill.champion} - ${skill.skill}` : "a skillshot";
  ui.deathReason.textContent = `Lucian was taken down by ${skillLabel}. Press Enter or click Retry.`;
  ui.overlay.classList.remove("hidden");
  recordRun(state.time, skillLabel).catch(() => {
    ui.profileStatus.textContent = "Run saved locally, but online sync failed.";
  });
}

function getIntensityMultiplier() {
  return 1 + Math.floor(state.time / 18);
}

function getSpawnInterval() {
  return Math.max(0.34, 1.2 - state.time * 0.022);
}

function getBurstCount() {
  return Math.min(7, 1 + Math.floor(state.time / 12));
}

function randomEdgeSpawn() {
  const side = Math.floor(Math.random() * 4);
  if (side === 0) return { x: Math.random() * arena.width, y: -40 };
  if (side === 1) return { x: arena.width + 40, y: Math.random() * arena.height };
  if (side === 2) return { x: Math.random() * arena.width, y: arena.height + 40 };
  return { x: -40, y: Math.random() * arena.height };
}

function spawnProjectile(skill) {
  const origin = randomEdgeSpawn();
  const dx = player.x - origin.x;
  const dy = player.y - origin.y;
  const length = Math.hypot(dx, dy) || 1;

  state.projectiles.push({
    x: origin.x,
    y: origin.y,
    prevX: origin.x,
    prevY: origin.y,
    vx: (dx / length) * skill.speed,
    vy: (dy / length) * skill.speed,
      radius: skill.radius * 0.72,
    life: 4.2,
    skill,
  });

  state.bursts.push({
    x: origin.x,
    y: origin.y,
    color: skill.color,
    life: 0.3,
    maxLife: 0.3,
  });
}

function spawnVolley() {
  const projectileCount = getBurstCount();
  const usedSkills = [];

  for (let i = 0; i < projectileCount; i += 1) {
    const skill = skillPool[(Math.random() * skillPool.length) | 0];
    spawnProjectile(skill);
    usedSkills.push(skill.skill);
    state.lastSkill = skill;
  }

  ui.incomingSkill.textContent = usedSkills.slice(0, 2).join(", ") + (usedSkills.length > 2 ? "..." : "");
}

function updatePlayer(delta) {
  let moveX = 0;
  let moveY = 0;

  if (player.stasis.cooldown > 0) {
    player.stasis.cooldown = Math.max(0, player.stasis.cooldown - delta);
  }

  if (player.stasis.active) {
    player.stasis.timeLeft -= delta;
    player.runCycle = 0;

    if (player.stasis.timeLeft <= 0) {
      player.stasis.active = false;
    }
    return;
  }

  if (state.moveTarget) {
    const targetDx = state.moveTarget.x - player.x;
    const targetDy = state.moveTarget.y - player.y;
    const targetDistance = Math.hypot(targetDx, targetDy);

    if (targetDistance <= 10) {
      state.moveTarget = null;
    } else {
      moveX = targetDx / targetDistance;
      moveY = targetDy / targetDistance;
      const turnTarget = Math.atan2(moveY, moveX);
      const deltaAngle = Math.atan2(Math.sin(turnTarget - player.facing), Math.cos(turnTarget - player.facing));
      player.facing += deltaAngle * Math.min(1, delta * 12);
      player.runCycle += delta * 8.5;
    }
  }

  if (player.dash.cooldown > 0) {
    player.dash.cooldown = Math.max(0, player.dash.cooldown - delta);
  }

  if (player.dash.active) {
    player.dash.timeLeft -= delta;
    player.x += player.dash.dirX * player.dash.speed * delta;
    player.y += player.dash.dirY * player.dash.speed * delta;
    player.velocityX = player.dash.dirX * player.dash.speed * 0.14;
    player.velocityY = player.dash.dirY * player.dash.speed * 0.14;

    state.particles.push({
      x: player.x - player.dash.dirX * 18,
      y: player.y - player.dash.dirY * 18,
      vx: -player.dash.dirX * 80 + (Math.random() - 0.5) * 40,
      vy: -player.dash.dirY * 80 + (Math.random() - 0.5) * 40,
      life: 0.18,
      maxLife: 0.18,
      color: "#e2f8ff",
    });

    if (player.dash.timeLeft <= 0) {
      player.dash.active = false;
    }
  } else {
    const desiredVelocityX = moveX * player.moveSpeed;
    const desiredVelocityY = moveY * player.moveSpeed;
    const blend = Math.min(1, delta * 12);
    player.velocityX += (desiredVelocityX - player.velocityX) * blend;
    player.velocityY += (desiredVelocityY - player.velocityY) * blend;

    if (!state.moveTarget) {
      player.velocityX *= Math.max(0, 1 - delta * 10);
      player.velocityY *= Math.max(0, 1 - delta * 10);
    }

    player.x += player.velocityX * delta;
    player.y += player.velocityY * delta;
  }

  player.x = clamp(player.x, arena.padding, arena.width - arena.padding);
  player.y = clamp(player.y, arena.padding, arena.height - arena.padding);

  if (!state.moveTarget && !player.dash.active) {
    const mouseDx = state.mouse.x - player.x;
    const mouseDy = state.mouse.y - player.y;
    if (Math.hypot(mouseDx, mouseDy) > 8) {
      const aimTarget = Math.atan2(mouseDy, mouseDx);
      const deltaAngle = Math.atan2(Math.sin(aimTarget - player.facing), Math.cos(aimTarget - player.facing));
      player.facing += deltaAngle * Math.min(1, delta * 10);
    }
  }
}

function triggerDash() {
  if (!state.alive) {
    resetGame();
    return;
  }
  if (player.stasis.active || player.dash.active || player.dash.cooldown > 0) {
    return;
  }

  let dx = state.mouse.x - player.x;
  let dy = state.mouse.y - player.y;
  const magnitude = Math.hypot(dx, dy);
  if (magnitude < 12) {
    dx = Math.cos(player.facing);
    dy = Math.sin(player.facing);
  } else {
    dx /= magnitude;
    dy /= magnitude;
  }

  player.dash.active = true;
  player.dash.timeLeft = player.dash.duration;
  player.dash.cooldown = player.dash.cooldownDuration;
  player.dash.dirX = dx;
  player.dash.dirY = dy;
}

function triggerStasis() {
  if (!state.alive) {
    resetGame();
    return;
  }
  if (player.stasis.active || player.stasis.cooldown > 0) {
    return;
  }

  player.dash.active = false;
  player.dash.timeLeft = 0;
  player.stasis.active = true;
  player.stasis.timeLeft = player.stasis.duration;
  player.stasis.cooldown = player.stasis.cooldownDuration;
  state.moveTarget = null;
}

function updateProjectiles(delta) {
  for (let i = state.projectiles.length - 1; i >= 0; i -= 1) {
    const projectile = state.projectiles[i];
    projectile.prevX = projectile.x;
    projectile.prevY = projectile.y;
    projectile.x += projectile.vx * delta;
    projectile.y += projectile.vy * delta;
    projectile.life -= delta;

    const hitRadius = player.radius + projectile.radius;
    const distance = Math.hypot(projectile.x - player.x, projectile.y - player.y);
    if (!player.stasis.active && distance <= hitRadius) {
      setDeath(projectile.skill);
      return;
    }

    const outsideArena =
      projectile.x < -120 ||
      projectile.x > arena.width + 120 ||
      projectile.y < -120 ||
      projectile.y > arena.height + 120;

    if (projectile.life <= 0 || outsideArena) {
      state.projectiles.splice(i, 1);
    }
  }
}

function updateEffects(delta) {
  for (let i = state.bursts.length - 1; i >= 0; i -= 1) {
    state.bursts[i].life -= delta;
    if (state.bursts[i].life <= 0) {
      state.bursts.splice(i, 1);
    }
  }

  for (let i = state.particles.length - 1; i >= 0; i -= 1) {
    const particle = state.particles[i];
    particle.x += particle.vx * delta;
    particle.y += particle.vy * delta;
    particle.life -= delta;
    if (particle.life <= 0) {
      state.particles.splice(i, 1);
    }
  }
}

function updateUi() {
  ui.timeSurvived.textContent = formatSeconds(state.time);
  ui.intensity.textContent = `${getIntensityMultiplier()}x / ${getBurstCount()} shots`;
  ui.dashStatus.textContent = player.dash.cooldown > 0 ? `${player.dash.cooldown.toFixed(1)}s` : "Ready";
  ui.stasisStatus.textContent = player.stasis.active
    ? `${player.stasis.timeLeft.toFixed(1)}s`
    : player.stasis.cooldown > 0
      ? `${player.stasis.cooldown.toFixed(1)}s`
      : "Ready";
}

function drawArena() {
  ctx.clearRect(0, 0, arena.width, arena.height);
  ctx.save();
  ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
  ctx.beginPath();
  ctx.arc(arena.width * 0.18, arena.height * 0.18, 120, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.fillStyle = "rgba(11, 18, 28, 0.18)";
  ctx.fillRect(0, 0, arena.width, arena.height);
  ctx.restore();
}

function drawEffects() {
  state.bursts.forEach((burst) => {
    const ratio = burst.life / burst.maxLife;
    ctx.save();
    ctx.globalAlpha = ratio;
    ctx.strokeStyle = burst.color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(burst.x, burst.y, lerp(10, 34, 1 - ratio), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  });

  state.particles.forEach((particle) => {
    const ratio = particle.life / particle.maxLife;
    ctx.save();
    ctx.globalAlpha = ratio;
    ctx.fillStyle = particle.color;
    ctx.beginPath();
    ctx.arc(particle.x, particle.y, 5 * ratio, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });
}

function drawProjectileSprite(projectile) {
  const { radius, skill } = projectile;

  ctx.save();
  ctx.shadowColor = skill.color;
  ctx.shadowBlur = radius * 2.1;

  switch (skill.motif) {
    case "bolt":
      ctx.fillStyle = skill.color;
      ctx.beginPath();
      ctx.moveTo(radius * 1.55, 0);
      ctx.lineTo(-radius * 0.7, -radius * 0.8);
      ctx.lineTo(-radius * 0.15, 0);
      ctx.lineTo(-radius * 0.7, radius * 0.8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = skill.accent;
      ctx.beginPath();
      ctx.arc(radius * 0.15, 0, radius * 0.5, 0, Math.PI * 2);
      ctx.fill();
      break;
    case "nova":
      ctx.fillStyle = skill.color;
      for (let i = 0; i < 6; i += 1) {
        ctx.rotate(Math.PI / 3);
        ctx.beginPath();
        ctx.moveTo(radius * 1.4, 0);
        ctx.lineTo(radius * 0.3, -radius * 0.24);
        ctx.lineTo(radius * 0.3, radius * 0.24);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = skill.accent;
      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.72, 0, Math.PI * 2);
      ctx.fill();
      break;
    case "orb":
      ctx.fillStyle = skill.color;
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = skill.accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.62, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-radius * 0.5, -radius * 0.5);
      ctx.lineTo(radius * 0.5, radius * 0.5);
      ctx.moveTo(-radius * 0.5, radius * 0.5);
      ctx.lineTo(radius * 0.5, -radius * 0.5);
      ctx.stroke();
      break;
    case "claw":
      ctx.fillStyle = skill.color;
      ctx.beginPath();
      ctx.roundRect(-radius * 1.1, -radius * 0.45, radius * 1.35, radius * 0.9, radius * 0.2);
      ctx.fill();
      for (let i = -1; i <= 1; i += 1) {
        ctx.beginPath();
        ctx.moveTo(radius * 0.2, i * radius * 0.42);
        ctx.lineTo(radius * 1.45, i * radius * 0.52);
        ctx.lineTo(radius * 0.85, i * radius * 0.14);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = skill.accent;
      ctx.beginPath();
      ctx.arc(-radius * 0.55, 0, radius * 0.25, 0, Math.PI * 2);
      ctx.fill();
      break;
    case "heart":
      ctx.fillStyle = skill.color;
      ctx.beginPath();
      ctx.moveTo(0, radius * 1.15);
      ctx.bezierCurveTo(radius * 1.35, radius * 0.22, radius * 1.18, -radius * 1.08, 0, -radius * 0.36);
      ctx.bezierCurveTo(-radius * 1.18, -radius * 1.08, -radius * 1.35, radius * 0.22, 0, radius * 1.15);
      ctx.fill();
      ctx.fillStyle = skill.accent;
      ctx.beginPath();
      ctx.arc(-radius * 0.32, -radius * 0.35, radius * 0.24, 0, Math.PI * 2);
      ctx.arc(radius * 0.32, -radius * 0.35, radius * 0.24, 0, Math.PI * 2);
      ctx.fill();
      break;
    case "spear":
      ctx.fillStyle = skill.accent;
      ctx.beginPath();
      ctx.moveTo(radius * 1.8, 0);
      ctx.lineTo(-radius * 0.7, -radius * 0.52);
      ctx.lineTo(-radius * 0.7, radius * 0.52);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = skill.color;
      ctx.fillRect(-radius * 1.6, -radius * 0.14, radius * 1.35, radius * 0.28);
      ctx.beginPath();
      ctx.moveTo(-radius * 1.6, 0);
      ctx.lineTo(-radius * 1.95, -radius * 0.42);
      ctx.lineTo(-radius * 1.25, 0);
      ctx.lineTo(-radius * 1.95, radius * 0.42);
      ctx.closePath();
      ctx.fill();
      break;
    default:
      ctx.fillStyle = skill.color;
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.fill();
  }

  ctx.restore();
}

function drawProjectiles() {
  state.projectiles.forEach((projectile) => {
    const angle = Math.atan2(projectile.vy, projectile.vx);
    const tail = projectile.radius * 7.5;

    ctx.save();
    ctx.translate(projectile.x, projectile.y);
    ctx.rotate(angle);

    const trail = ctx.createLinearGradient(-tail, 0, projectile.radius, 0);
    trail.addColorStop(0, "rgba(255,255,255,0)");
    trail.addColorStop(0.45, `${projectile.skill.color}55`);
    trail.addColorStop(1, projectile.skill.color);
    ctx.strokeStyle = trail;
    ctx.lineWidth = projectile.radius * 1.15;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-tail, 0);
    ctx.lineTo(projectile.radius * 0.9, 0);
    ctx.stroke();

    ctx.strokeStyle = `${projectile.skill.accent}66`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-tail * 0.7, -projectile.radius * 0.42);
    ctx.lineTo(-projectile.radius * 0.2, -projectile.radius * 0.12);
    ctx.moveTo(-tail * 0.7, projectile.radius * 0.42);
    ctx.lineTo(-projectile.radius * 0.2, projectile.radius * 0.12);
    ctx.stroke();

    drawProjectileSprite(projectile);
    ctx.restore();
  });
}

function drawPlayer() {
  const idleBob = player.stasis.active ? 0 : Math.sin(performance.now() / 170) * 1.6;
  const stride = player.stasis.active ? 0 : Math.sin(player.runCycle) * 5;
  const stasisSpin = performance.now() / 240;

  ctx.save();
  ctx.translate(player.x, player.y + idleBob);
  ctx.rotate(player.facing);

  ctx.save();
  ctx.strokeStyle = "rgba(82, 201, 255, 0.95)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(0, 24, 26, 11, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = "rgba(201, 242, 255, 0.3)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(0, 24, 34, 15, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "rgba(3, 10, 18, 0.28)";
  ctx.beginPath();
  ctx.ellipse(0, 24, 24, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  if (player.dash.active) {
    ctx.save();
    ctx.globalAlpha = 0.26;
    ctx.fillStyle = "#8ce7ff";
    ctx.beginPath();
    ctx.ellipse(-30, 0, 58, 22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.18;
    ctx.beginPath();
    ctx.ellipse(-54, 0, 42, 16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  if (player.stasis.active) {
    ctx.save();
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = "#ffd166";
    ctx.beginPath();
    ctx.arc(0, 0, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.fillStyle = "#121a26";
  ctx.beginPath();
  ctx.moveTo(-18, -6);
  ctx.lineTo(-8, 18);
  ctx.lineTo(-22, 28);
  ctx.lineTo(-26, -2);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(18, -6);
  ctx.lineTo(8, 18);
  ctx.lineTo(22, 28);
  ctx.lineTo(26, -2);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = "#1b2735";
  ctx.lineWidth = 7;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-6, 17);
  ctx.lineTo(-11, 34 + stride);
  ctx.lineTo(-16, 44 + stride * 0.55);
  ctx.moveTo(6, 17);
  ctx.lineTo(11, 34 - stride);
  ctx.lineTo(16, 44 - stride * 0.55);
  ctx.stroke();

  ctx.strokeStyle = "#d9e6f7";
  ctx.lineWidth = 3.3;
  ctx.beginPath();
  ctx.moveTo(-8, 16);
  ctx.lineTo(-12, 33 + stride);
  ctx.moveTo(8, 16);
  ctx.lineTo(12, 33 - stride);
  ctx.stroke();

  ctx.fillStyle = "#101a28";
  ctx.beginPath();
  ctx.moveTo(-15, -10);
  ctx.lineTo(-7, 20);
  ctx.lineTo(-18, 26);
  ctx.lineTo(-21, 0);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(15, -10);
  ctx.lineTo(7, 20);
  ctx.lineTo(18, 26);
  ctx.lineTo(21, 0);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#f1eee7";
  ctx.beginPath();
  ctx.roundRect(-12, -19, 24, 35, 8);
  ctx.fill();

  ctx.fillStyle = "#1f2f45";
  ctx.fillRect(-5, -15, 10, 28);
  ctx.fillStyle = "#344a66";
  ctx.beginPath();
  ctx.moveTo(-13, -12);
  ctx.lineTo(-2, 4);
  ctx.lineTo(-7, 18);
  ctx.lineTo(-17, 1);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#d8e6fa";
  ctx.beginPath();
  ctx.arc(-10, -14, 5.8, 0, Math.PI * 2);
  ctx.arc(10, -14, 5.8, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "#1b2735";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(-12, -5);
  ctx.lineTo(-28, -7 + stride * 0.08);
  ctx.moveTo(-10, 3);
  ctx.lineTo(-24, 8 + stride * 0.08);
  ctx.moveTo(12, -5);
  ctx.lineTo(26, -7 - stride * 0.08);
  ctx.moveTo(10, 3);
  ctx.lineTo(22, 7 - stride * 0.08);
  ctx.stroke();

  ctx.fillStyle = "#e8edf5";
  ctx.beginPath();
  ctx.roundRect(11, -11, 20, 8, 2);
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(11, 0, 18, 7, 2);
  ctx.fill();
  ctx.fillStyle = "#79d8ff";
  ctx.fillRect(25, -8, 7, 3);
  ctx.fillStyle = "#d9e1eb";
  ctx.beginPath();
  ctx.roundRect(-31, -11, 19, 8, 2);
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(-28, 0, 16, 7, 2);
  ctx.fill();
  ctx.fillStyle = "#ffd166";
  ctx.fillRect(-27, -8, 5, 3);

  ctx.fillStyle = "#b98356";
  ctx.beginPath();
  ctx.arc(0, -29, 11.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#f5f2ed";
  ctx.beginPath();
  ctx.arc(0, -33, 6, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#171d28";
  ctx.beginPath();
  ctx.moveTo(-11, -39);
  ctx.quadraticCurveTo(0, -49, 11, -39);
  ctx.lineTo(9, -23);
  ctx.quadraticCurveTo(0, -28, -9, -23);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#e4edf8";
  ctx.beginPath();
  ctx.arc(-4, -31, 1.3, 0, Math.PI * 2);
  ctx.arc(4, -31, 1.3, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "#2b3b4f";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-4, -25);
  ctx.quadraticCurveTo(0, -22.5, 4, -25);
  ctx.stroke();

  if (player.stasis.active) {
    ctx.save();
    ctx.rotate(-player.facing);
    ctx.strokeStyle = "#ffe39a";
    ctx.fillStyle = "#ffd166";
    ctx.lineWidth = 3;

    ctx.beginPath();
    ctx.arc(0, 0, 40, stasisSpin, stasisSpin + Math.PI * 1.15);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 28, stasisSpin + Math.PI, stasisSpin + Math.PI * 2.15);
    ctx.stroke();

    ctx.save();
    ctx.rotate(stasisSpin);
    ctx.beginPath();
    ctx.moveTo(0, -22);
    ctx.lineTo(12, -10);
    ctx.lineTo(5, -10);
    ctx.lineTo(5, 10);
    ctx.lineTo(12, 10);
    ctx.lineTo(0, 22);
    ctx.lineTo(-12, 10);
    ctx.lineTo(-5, 10);
    ctx.lineTo(-5, -10);
    ctx.lineTo(-12, -10);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#fff4c9";
    for (let i = 0; i < 3; i += 1) {
      const y = -8 + i * 8;
      const x = Math.sin(stasisSpin * 2 + i) * 4;
      ctx.beginPath();
      ctx.arc(x, y, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.restore();
  }

  if (state.moveTarget && state.alive && !player.stasis.active) {
    ctx.save();
    ctx.globalAlpha = 0.6;
    ctx.strokeStyle = "#8ce7ff";
    ctx.lineWidth = 1.8;
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(state.moveTarget.x - player.x, state.moveTarget.y - player.y);
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

function drawCrosshair() {
  if (state.moveTarget && state.alive) {
    ctx.save();
    ctx.strokeStyle = "rgba(121, 223, 255, 0.95)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(state.moveTarget.x, state.moveTarget.y, 14, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(state.moveTarget.x - 20, state.moveTarget.y);
    ctx.lineTo(state.moveTarget.x - 8, state.moveTarget.y);
    ctx.moveTo(state.moveTarget.x + 8, state.moveTarget.y);
    ctx.lineTo(state.moveTarget.x + 20, state.moveTarget.y);
    ctx.moveTo(state.moveTarget.x, state.moveTarget.y - 20);
    ctx.lineTo(state.moveTarget.x, state.moveTarget.y - 8);
    ctx.moveTo(state.moveTarget.x, state.moveTarget.y + 8);
    ctx.lineTo(state.moveTarget.x, state.moveTarget.y + 20);
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.6)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(state.mouse.x, state.mouse.y, 12, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(state.mouse.x - 18, state.mouse.y);
  ctx.lineTo(state.mouse.x + 18, state.mouse.y);
  ctx.moveTo(state.mouse.x, state.mouse.y - 18);
  ctx.lineTo(state.mouse.x, state.mouse.y + 18);
  ctx.stroke();
  ctx.restore();
}

function update(delta) {
  if (state.alive) {
    state.time += delta;
    state.spawnTimer -= delta;

    if (state.spawnTimer <= 0) {
      spawnVolley();
      state.spawnTimer = getSpawnInterval();
    }

    updatePlayer(delta);
    updateProjectiles(delta);
  }

  updateEffects(delta);
  updateUi();
}

function render() {
  drawArena();
  drawEffects();
  drawProjectiles();
  drawPlayer();
  drawCrosshair();
}

let lastFrame = performance.now();
function loop(now) {
  const delta = Math.min(0.033, (now - lastFrame) / 1000);
  lastFrame = now;
  update(delta);
  render();
  requestAnimationFrame(loop);
}

window.addEventListener("keydown", (event) => {
  const key = event.key.toLowerCase();
  if (key === "e") triggerDash();
  if (key === " ") {
    event.preventDefault();
    triggerStasis();
  }
  if (key === "enter" && !state.alive) resetGame();
});

canvas.addEventListener("mousemove", (event) => {
  const rect = canvas.getBoundingClientRect();
  state.mouse.x = ((event.clientX - rect.left) / rect.width) * arena.width;
  state.mouse.y = ((event.clientY - rect.top) / rect.height) * arena.height;
});

canvas.addEventListener("contextmenu", (event) => {
  event.preventDefault();
  const rect = canvas.getBoundingClientRect();
  state.mouse.x = ((event.clientX - rect.left) / rect.width) * arena.width;
  state.mouse.y = ((event.clientY - rect.top) / rect.height) * arena.height;
  state.moveTarget = {
    x: state.mouse.x,
    y: state.mouse.y,
  };
});

canvas.addEventListener("mousedown", (event) => {
  if (event.button === 0) {
    triggerDash();
  }
});

ui.retryButton.addEventListener("click", resetGame);
ui.createProfileButton.addEventListener("click", () => {
  createOrSwitchProfile().catch(() => {
    ui.profileStatus.textContent = "Could not create or load that profile right now.";
  });
});
ui.loadProfileButton.addEventListener("click", () => {
  loadSelectedProfile().catch(() => {
    ui.profileStatus.textContent = "Could not load that profile right now.";
  });
});
ui.profileNameInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    createOrSwitchProfile().catch(() => {
      ui.profileStatus.textContent = "Could not create or load that profile right now.";
    });
  }
});

async function bootstrap() {
  await loadProfiles();
  await renderProfilesUi();
  resetGame();
  requestAnimationFrame(loop);
}

bootstrap().catch(() => {
  loadLocalProfiles();
  renderProfilesUi().finally(() => {
    resetGame();
    requestAnimationFrame(loop);
  });
});
