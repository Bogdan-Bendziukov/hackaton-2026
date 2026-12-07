/** skill_id → local SVG path (loaded from /skill-icons.json at boot). */
let SKILL_ICONS = {};

/** Curated top skills shown in the known-skills dropdown. */
const POPULAR_SKILL_IDS = [7, 26, 33, 9, 1, 75, 13, 14, 92, 21];

const PROFILE_STORAGE_KEY = "skill-expedition-profile-name";

/** Trail anchors from camp hut toward the peak (percent of map). */
const TRAIL = [
  { x: 50, y: 86 },
  { x: 46, y: 76, cx: 49, cy: 82 },
  { x: 38, y: 66, cx: 40, cy: 72 },
  { x: 60, y: 55, cx: 52, cy: 61 },
  { x: 50, y: 44, cx: 58, cy: 50 },
  { x: 60, y: 34, cx: 52, cy: 40 },
  { x: 46, y: 25, cx: 56, cy: 30 },
  { x: 58, y: 18, cx: 48, cy: 22 },
  { x: 50, y: 12, cx: 56, cy: 15 },
];

const state = {
  skills: [],
  skillsById: new Map(),
  goals: [],
  profileName: null,
  profile: null,
  treePath: null,
  displaySteps: [],
  completedIds: new Set(),
  agentAdjusted: false,
  agentOpen: false,
  knownDraft: [],
  goalDraft: { type: "role", preset_id: null, skill_ids: [], name: null },
  selectedKnownId: null,
  selectedGoalId: null,
  activeTooltip: null,
  pathComplete: false,
};

/** @type {{ open: () => void, close: () => void, renderMenu: () => void } | null} */
let knownCombo = null;
/** @type {{ open: () => void, close: () => void, renderMenu: () => void } | null} */
let goalCombo = null;

const els = {
  overlay: document.getElementById("profile-overlay"),
  form: document.getElementById("profile-form"),
  formError: document.getElementById("form-error"),
  name: document.getElementById("name"),
  knownChips: document.getElementById("known-chips"),
  knownCombo: document.getElementById("known-combo"),
  knownComboToggle: document.getElementById("known-combo-toggle"),
  knownSearch: document.getElementById("known-search"),
  knownSuggest: document.getElementById("known-suggest"),
  knownLevel: document.getElementById("known-level"),
  knownYears: document.getElementById("known-years"),
  btnAddKnown: document.getElementById("btn-add-known"),
  goalType: document.getElementById("goal-type"),
  presets: document.getElementById("presets"),
  goalChips: document.getElementById("goal-chips"),
  goalCombo: document.getElementById("goal-combo"),
  goalComboToggle: document.getElementById("goal-combo-toggle"),
  goalSearch: document.getElementById("goal-search"),
  goalSuggest: document.getElementById("goal-suggest"),
  btnAddGoal: document.getElementById("btn-add-goal"),
  markers: document.getElementById("markers"),
  pathSvg: document.querySelector(".path-svg"),
  confetti: document.getElementById("confetti"),
  congratsOverlay: document.getElementById("congrats-overlay"),
  btnCongratsClose: document.getElementById("btn-congrats-close"),
  nextLine: document.getElementById("next-line"),
  changeBanner: document.getElementById("change-banner"),
  pathNote: document.getElementById("path-note"),
  emptyPath: document.getElementById("empty-path"),
  agentPanel: document.getElementById("agent-panel"),
  agentTab: document.getElementById("agent-tab"),
  chat: document.getElementById("chat"),
  prompt: document.getElementById("prompt"),
  agentStatus: document.getElementById("agent-status"),
  btnAsk: document.getElementById("btn-ask"),
  btnOpenAgent: document.getElementById("btn-open-agent"),
  btnHideAgent: document.getElementById("btn-hide-agent"),
  btnEdit: document.getElementById("btn-edit-profile"),
  btnCloseProfile: document.getElementById("btn-close-profile"),
  btnSave: document.getElementById("btn-save-profile"),
};

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status})`);
  }
  return data;
}

function skillName(id) {
  return state.skillsById.get(id)?.name ?? String(id);
}

function iconFor(id) {
  return SKILL_ICONS[id] || null;
}

function placeStops(count) {
  if (count <= 0) return [];
  const points = TRAIL.slice(1);
  if (count === 1) return [{ ...points[0] }];

  const route = [...points];
  while (route.length < count) {
    const last = route[route.length - 1];
    route.push({
      x: last.x + (route.length % 2 === 0 ? -4 : 4),
      y: Math.max(8, last.y - 4),
      cx: last.x,
      cy: last.y - 2,
    });
  }

  const stops = [];
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0 : i / (count - 1);
    const pos = (route.length - 1) * t;
    const left = Math.floor(pos);
    const right = Math.min(route.length - 1, left + 1);
    const frac = pos - left;
    const a = route[left];
    const b = route[right];
    stops.push({
      x: a.x + (b.x - a.x) * frac,
      y: a.y + (b.y - a.y) * frac,
      cx: a.cx != null ? a.cx + ((b.cx ?? b.x) - a.cx) * frac : undefined,
      cy: a.cy != null ? a.cy + ((b.cy ?? b.y) - a.cy) * frac : undefined,
    });
  }
  return stops;
}

function currentStep() {
  return state.displaySteps.find((step) => !state.completedIds.has(step.id)) || null;
}

/** Show centered confetti and a congrats popup when the expedition is finished. */
function celebratePathComplete() {
  if (!els.confetti) return;

  els.confetti.innerHTML = "";
  const colors = ["#a34237", "#1f7a3a", "#2496ED", "#F7DF1E", "#1c1915", "#c56b62", "#fff"];
  for (let i = 0; i < 48; i++) {
    const angle = (Math.PI * 2 * i) / 48 + (i % 3) * 0.12;
    const distance = 90 + (i % 8) * 28;
    const piece = document.createElement("span");
    piece.className = "confetti-piece";
    piece.style.background = colors[i % colors.length];
    piece.style.animationDelay = `${(i % 10) * 0.03}s`;
    piece.style.setProperty("--dx", `${Math.cos(angle) * distance}px`);
    piece.style.setProperty("--dy", `${Math.sin(angle) * distance}px`);
    piece.style.setProperty("--spin", `${180 + (i % 5) * 90}deg`);
    piece.style.width = `${8 + (i % 4) * 3}px`;
    piece.style.height = `${10 + (i % 3) * 3}px`;
    els.confetti.appendChild(piece);
  }

  els.confetti.classList.remove("burst");
  void els.confetti.offsetWidth;
  els.confetti.classList.add("burst");
  els.congratsOverlay.classList.remove("hidden");

  window.clearTimeout(celebratePathComplete._timer);
  celebratePathComplete._timer = window.setTimeout(() => {
    els.confetti.classList.remove("burst");
  }, 1800);
}

/** Close the congrats popup. */
function handleCloseCongrats() {
  els.congratsOverlay.classList.add("hidden");
}

/** Dismiss completion and open the profile form for a new goal. */
function handleStartNewJourney() {
  handleCloseCongrats();
  handleEditProfile();
}

function updateNextLine({ allowCelebrate = true } = {}) {
  if (!state.profileName) {
    els.nextLine.textContent = "Save a profile to begin the expedition.";
    state.pathComplete = false;
    return;
  }

  const cur = currentStep();
  const complete = !cur && state.displaySteps.length > 0;
  els.nextLine.textContent = cur
    ? `Next up: ${cur.name}`
    : complete
      ? "Expedition complete — all stops done."
      : "No skills left in the gap for this goal.";

  if (complete && !state.pathComplete && allowCelebrate) {
    celebratePathComplete();
  }
  state.pathComplete = complete;
}

function showChange(summary) {
  if (!summary) {
    els.changeBanner.classList.remove("show");
    els.changeBanner.textContent = "";
    return;
  }
  els.changeBanner.textContent = summary;
  els.changeBanner.classList.add("show");
}

function setAgentStatus(text, warn = false) {
  els.agentStatus.textContent = text;
  els.agentStatus.classList.toggle("warn", warn);
}

function renderPath() {
  const pts = [TRAIL[0], ...state.displaySteps.map((step) => ({ x: step.x, y: step.y }))];
  els.pathSvg.innerHTML = "";

  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const skill = state.displaySteps[i];
    const lit = !!(skill && state.completedIds.has(skill.id));
    const c =
      skill && skill.cx != null
        ? { x: skill.cx, y: skill.cy }
        : {
            x: (a.x + b.x) / 2 + (a.x < b.x ? 6 : -6),
            y: (a.y + b.y) / 2,
          };
    const d = `M ${a.x} ${a.y} Q ${c.x} ${c.y} ${b.x} ${b.y}`;

    const glow = document.createElementNS("http://www.w3.org/2000/svg", "path");
    glow.setAttribute("class", "seg-glow");
    glow.setAttribute("d", d);
    els.pathSvg.appendChild(glow);

    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("class", lit ? "seg lit" : "seg");
    path.setAttribute("d", d);
    if (!lit && skill && skill === currentStep()) {
      path.style.stroke = "rgba(179, 58, 43, 0.72)";
    }
    els.pathSvg.appendChild(path);
  }
}

function closeTooltip() {
  document.querySelectorAll(".tooltip.open").forEach((node) => node.classList.remove("open"));
  document.querySelectorAll(".marker.tooltip-open").forEach((node) => node.classList.remove("tooltip-open"));
  state.activeTooltip = null;
}

function renderMarkers() {
  closeTooltip();
  els.markers.innerHTML = "";
  const cur = currentStep();

  state.displaySteps.forEach((skill) => {
    const done = state.completedIds.has(skill.id);
    const el = document.createElement("div");
    el.className =
      "marker" + (done ? " done" : "") + (cur && cur.id === skill.id ? " current" : "");
    el.style.left = skill.x + "%";
    el.style.top = skill.y + "%";
    el.dataset.id = String(skill.id);

    const icon = iconFor(skill.id);
    const iconHtml = icon
      ? `<img class="skill-icon" src="${icon}" alt="" width="28" height="28" />`
      : `<span class="skill-fallback">${skill.name.slice(0, 2).toUpperCase()}</span>`;

    el.innerHTML = `
      <button type="button" class="marker-btn" aria-label="${escapeHtml(skill.name)}">
        ${iconHtml}
        <span class="flag" aria-hidden="true">
          <svg viewBox="0 0 18 22" xmlns="http://www.w3.org/2000/svg">
            <path d="M3 21V3" stroke="#1c1915" stroke-width="1.6"/>
            <path d="M4 3h11l-2.2 3.2L15 9.5H4V3z" fill="#1f7a3a" stroke="#1c1915" stroke-width="1"/>
          </svg>
        </span>
      </button>
      <span class="step-tag">${escapeHtml(skill.name)}</span>
      <div class="tooltip" role="tooltip">
        <p class="label">Skill stop</p>
        <h3>${escapeHtml(skill.name)}</h3>
        <p>${escapeHtml(skill.reason || "")}</p>
        <label class="check">
          <input type="checkbox" ${done ? "checked" : ""} data-toggle="${skill.id}" />
          Mark as done
        </label>
      </div>
    `;

    const btn = el.querySelector(".marker-btn");
    const tip = el.querySelector(".tooltip");

    function openTooltipFor(markerEl, tipEl, skillX) {
      tipEl.style.left = skillX > 70 ? "-210px" : "58px";
      tipEl.style.top = "-10px";
      tipEl.classList.add("open");
      markerEl.classList.add("tooltip-open");
      state.activeTooltip = skill.id;
    }

    btn.addEventListener("click", (event) => {
      event.stopPropagation();
      const wasOpen = tip.classList.contains("open");
      closeTooltip();
      if (!wasOpen) openTooltipFor(el, tip, skill.x);
    });

    tip.querySelector("input").addEventListener("change", async (event) => {
      const checked = event.target.checked;
      try {
        await toggleComplete(skill.id, checked);
        renderAll();
        const markerAgain = els.markers.querySelector(`[data-id="${skill.id}"]`);
        const tipAgain = markerAgain && markerAgain.querySelector(".tooltip");
        if (markerAgain && tipAgain) openTooltipFor(markerAgain, tipAgain, skill.x);
      } catch (error) {
        event.target.checked = !checked;
        setAgentStatus(error.message, true);
      }
    });

    els.markers.appendChild(el);
  });
}

function renderAll(options = {}) {
  const hasPath = state.displaySteps.length > 0;
  els.emptyPath.hidden = !state.profileName || hasPath;
  els.pathNote.hidden = !hasPath && !!state.profileName;
  renderPath();
  renderMarkers();
  updateNextLine(options);
}

function applyPathPayload(path, { preferAgentSteps = null, showPathChange = true } = {}) {
  const steps = preferAgentSteps || path.steps || [];
  const stops = placeStops(steps.length);
  state.treePath = path;
  state.displaySteps = steps.map((step, index) => ({
    ...step,
    ...stops[index],
  }));
  state.completedIds = new Set(path.completed_skill_ids || []);
  if (!showPathChange) return;
  const summary = path.change?.summary;
  if (summary && summary !== "Path unchanged.") showChange(summary);
}

async function toggleComplete(skillId, done) {
  if (!state.profileName) throw new Error("Save a profile first");
  const encoded = encodeURIComponent(state.profileName);
  const result = done
    ? await api(`/api/profiles/${encoded}/complete`, {
        method: "POST",
        body: JSON.stringify({ skill_id: skillId }),
      })
    : await api(`/api/profiles/${encoded}/complete/${skillId}`, { method: "DELETE" });

  state.profile = result.profile;
  state.agentAdjusted = !!result.path.agent_adjusted;
  applyPathPayload(result.path);
}

function setAgentOpen(open) {
  state.agentOpen = open;
  els.agentPanel.classList.toggle("open", open);
  els.agentTab.classList.toggle("hidden", open);
}

function addBubble(role, text, { success = false } = {}) {
  const div = document.createElement("div");
  div.className = "bubble " + role + (success ? " success" : "");
  div.textContent = text;
  els.chat.appendChild(div);
  els.chat.scrollTop = els.chat.scrollHeight;
}

/** Replace the agent chat panel with saved bubbles from the profile. */
function renderAgentChat(bubbles) {
  els.chat.innerHTML = "";
  for (const bubble of bubbles || []) {
    addBubble(bubble.role, bubble.text, { success: !!bubble.success });
  }
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function renderKnownChips() {
  els.knownChips.innerHTML = "";
  for (const item of state.knownDraft) {
    const chip = document.createElement("span");
    chip.className = "chip";
    const icon = iconFor(item.skill_id);
    chip.innerHTML = `
      ${icon ? `<img src="${icon}" alt="" />` : ""}
      ${escapeHtml(skillName(item.skill_id))}
      <small>${escapeHtml(item.level)} · ${item.years}y</small>
      <button type="button" class="chip-remove" aria-label="Remove">×</button>
    `;
    chip.querySelector(".chip-remove").addEventListener("click", () => {
      state.knownDraft = state.knownDraft.filter((row) => row.skill_id !== item.skill_id);
      renderKnownChips();
    });
    els.knownChips.appendChild(chip);
  }
}

function renderGoalChips() {
  els.goalChips.innerHTML = "";
  for (const id of state.goalDraft.skill_ids) {
    const chip = document.createElement("span");
    chip.className = "chip";
    const icon = iconFor(id);
    chip.innerHTML = `
      ${icon ? `<img src="${icon}" alt="" />` : ""}
      ${escapeHtml(skillName(id))}
      <button type="button" class="chip-remove" aria-label="Remove">×</button>
    `;
    chip.querySelector(".chip-remove").addEventListener("click", () => {
      state.goalDraft.preset_id = null;
      state.goalDraft.skill_ids = state.goalDraft.skill_ids.filter((skillId) => skillId !== id);
      renderPresets();
      renderGoalChips();
    });
    els.goalChips.appendChild(chip);
  }
}

function renderPresets() {
  els.presets.innerHTML = "";
  const matching = state.goals.filter((goal) => goal.type === state.goalDraft.type);
  for (const goal of matching) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "preset" + (state.goalDraft.preset_id === goal.id ? " active" : "");
    btn.textContent = goal.name;
    btn.addEventListener("click", () => {
      state.goalDraft.preset_id = goal.id;
      state.goalDraft.name = goal.name;
      state.goalDraft.type = goal.type;
      state.goalDraft.skill_ids = [...goal.skill_ids];
      els.goalType.value = goal.type;
      renderPresets();
      renderGoalChips();
    });
    els.presets.appendChild(btn);
  }
}

function searchSkills(query, excludeIds) {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const excluded = new Set(excludeIds);
  return state.skills
    .filter((skill) => !excluded.has(skill.id) && skill.name.toLowerCase().includes(q))
    .slice(0, 8);
}

function popularSkills(excludeIds) {
  const excluded = new Set(excludeIds);
  return POPULAR_SKILL_IDS.map((id) => state.skillsById.get(id)).filter(
    (skill) => skill && !excluded.has(skill.id),
  );
}

function skillChoices(query, excludeIds) {
  const q = query.trim().toLowerCase();
  if (!q) {
    return { label: "Popular", skills: popularSkills(excludeIds) };
  }
  return {
    label: "Matches",
    skills: searchSkills(query, excludeIds),
  };
}

/** Create a Select2-style searchable dropdown for skills. */
function createSkillCombo({
  comboEl,
  inputEl,
  menuEl,
  toggleEl,
  getExcludeIds,
  getSelectedId,
  onSelect,
  onQueryChange,
}) {
  const setOpen = (open) => {
    comboEl.classList.toggle("open", open);
    menuEl.classList.toggle("open", open);
    inputEl.setAttribute("aria-expanded", open ? "true" : "false");
  };

  const close = () => setOpen(false);

  const renderMenu = () => {
    const { label, skills } = skillChoices(inputEl.value, getExcludeIds());
    menuEl.innerHTML = "";

    const heading = document.createElement("div");
    heading.className = "suggest-label";
    heading.textContent = label;
    menuEl.appendChild(heading);

    if (!skills.length) {
      const empty = document.createElement("div");
      empty.className = "suggest-empty";
      empty.textContent = "No skills found";
      menuEl.appendChild(empty);
      setOpen(true);
      return;
    }

    const selectedId = getSelectedId();
    for (const skill of skills) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.setAttribute("role", "option");
      btn.textContent = skill.name;
      if (selectedId === skill.id) btn.classList.add("active");
      btn.addEventListener("mousedown", (event) => {
        event.preventDefault();
        onSelect(skill);
        close();
      });
      menuEl.appendChild(btn);
    }

    setOpen(true);
  };

  const open = () => renderMenu();

  inputEl.addEventListener("focus", open);
  inputEl.addEventListener("click", open);
  inputEl.addEventListener("input", () => {
    onQueryChange?.(inputEl.value);
    renderMenu();
  });
  inputEl.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      close();
      inputEl.blur();
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      renderMenu();
    }
  });
  toggleEl.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (comboEl.classList.contains("open")) {
      close();
      return;
    }
    inputEl.focus();
    open();
  });
  document.addEventListener("click", (event) => {
    if (!comboEl.contains(event.target)) close();
  });

  return { open, close, renderMenu };
}

function selectKnownSkill(skill) {
  state.selectedKnownId = skill.id;
  els.knownSearch.value = skill.name;
}

function selectGoalSkill(skill) {
  state.selectedGoalId = skill.id;
  els.goalSearch.value = skill.name;
}

/** Build the agent's first draft message from known profile skills. */
function draftAgentPrompt(skills) {
  const names = (skills || [])
    .map((row) => skillName(row.skill_id))
    .filter(Boolean);

  if (!names.length) {
    return "What parts of this learning path can I skip?";
  }

  let known;
  if (names.length === 1) known = names[0];
  else if (names.length === 2) known = `${names[0]} and ${names[1]}`;
  else known = `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;

  const strong = (skills || []).some((row) => row.level === "strong");
  if (strong) {
    return `I already ship apps with ${known}. What can I skip?`;
  }
  return `I already know ${known}. What can I skip?`;
}

function refreshAgentDraft(skills = state.knownDraft, { hasChat = false } = {}) {
  els.prompt.placeholder = "Ask the agent what to add or drop from the path.";
  if (hasChat) {
    els.prompt.value = "";
    return;
  }
  els.prompt.value = draftAgentPrompt(skills);
}

function rememberProfileName(name) {
  localStorage.setItem(PROFILE_STORAGE_KEY, name);
}

function rememberedProfileName() {
  return localStorage.getItem(PROFILE_STORAGE_KEY)?.trim() || "";
}

/** Apply a loaded profile+path payload to the page (save or refresh restore). */
function applyLoadedSession(result, { showPathChange = true, celebrateIfComplete = false } = {}) {
  state.profileName = result.profile.name;
  state.profile = result.profile;
  state.agentAdjusted = !!result.path.agent_adjusted;
  state.pathComplete = false;
  fillFormFromProfile(result.profile);
  applyPathPayload(result.path, { showPathChange });
  if (!showPathChange) showChange(null);
  const summary = result.path.change?.summary;
  if (showPathChange && (!summary || summary === "Path unchanged.")) {
    showChange(null);
  }
  rememberProfileName(result.profile.name);
  const chat = result.profile.agent_chat || [];
  refreshAgentDraft(result.profile.skills, { hasChat: chat.length > 0 });
  renderAgentChat(chat);
  if (state.agentAdjusted) {
    setAgentStatus("Adjusted by the agent", false);
  } else {
    setAgentStatus("Ready — ask the agent to rewrite the path.", false);
  }
  els.overlay.classList.add("hidden");
  setAgentOpen(false);
  if (!celebrateIfComplete) {
    els.congratsOverlay.classList.add("hidden");
  }
  renderAll({ allowCelebrate: celebrateIfComplete });
}

async function restoreSession() {
  const name = rememberedProfileName();
  if (!name) return false;
  try {
    const result = await api(`/api/profiles/${encodeURIComponent(name)}`);
    const complete =
      result.path.steps.length > 0 &&
      result.path.steps.every((step) =>
        (result.path.completed_skill_ids || []).includes(step.id),
      );
    applyLoadedSession(result, {
      showPathChange: false,
      celebrateIfComplete: complete,
    });
    return true;
  } catch {
    localStorage.removeItem(PROFILE_STORAGE_KEY);
    return false;
  }
}

function showFormError(message) {
  if (!message) {
    els.formError.textContent = "";
    els.formError.classList.remove("show");
    return;
  }
  els.formError.textContent = message;
  els.formError.classList.add("show");
}

function fillFormFromProfile(profile) {
  els.name.value = profile.name;
  state.knownDraft = profile.skills.map((skill) => ({ ...skill }));
  state.goalDraft = {
    type: profile.goal.type,
    preset_id: profile.goal.preset_id,
    name: profile.goal.name,
    skill_ids: [...profile.goal.skill_ids],
  };
  els.goalType.value = profile.goal.type;
  state.selectedKnownId = null;
  state.selectedGoalId = null;
  els.knownSearch.value = "";
  els.knownYears.value = "";
  els.goalSearch.value = "";
  knownCombo?.close();
  goalCombo?.close();
  renderKnownChips();
  renderPresets();
  renderGoalChips();
}

/** Persist the profile form and refresh the expedition path. */
async function handleSaveProfile(event) {
  event.preventDefault();
  showFormError("");
  const name = els.name.value.trim();
  if (!name) {
    showFormError("Name is required");
    return;
  }
  if (!state.goalDraft.skill_ids.length && !state.goalDraft.preset_id) {
    showFormError("Pick a goal preset or add at least one goal skill");
    return;
  }

  els.btnSave.disabled = true;
  try {
    const body = {
      name,
      skills: state.knownDraft,
      goal: {
        type: state.goalDraft.type,
        name: state.goalDraft.name,
        preset_id: state.goalDraft.preset_id,
        skill_ids: state.goalDraft.skill_ids,
      },
    };
    const result = await api("/api/profiles", {
      method: "POST",
      body: JSON.stringify(body),
    });

    // New or changed goal: celebrate only if this save already finishes the path.
    const complete =
      result.path.steps.length > 0 &&
      result.path.steps.every((step) =>
        (result.path.completed_skill_ids || []).includes(step.id),
      );
    applyLoadedSession(result, {
      showPathChange: true,
      celebrateIfComplete: complete,
    });
  } catch (error) {
    showFormError(error.message);
  } finally {
    els.btnSave.disabled = false;
  }
}

/** Ask the LLM agent to adjust the current learning path. */
async function handleAskAgent() {
  if (!state.profileName) {
    setAgentStatus("Save a profile first, then ask the agent.", true);
    return;
  }

  const text =
    els.prompt.value.trim() ||
    draftAgentPrompt(state.profile?.skills || state.knownDraft);
  addBubble("user", text);
  els.btnAsk.disabled = true;
  setAgentStatus("Asking the agent…", false);

  try {
    const previousSteps = state.displaySteps.map((step) => ({
      id: step.id,
      name: step.name,
    }));
    const result = await api("/api/agent", {
      method: "POST",
      body: JSON.stringify({ name: state.profileName, prompt: text }),
    });

    state.profile = result.profile;
    state.agentAdjusted = !!result.path?.agent_adjusted || !!result.adjusted;
    renderAgentChat(result.profile.agent_chat || []);
    applyPathPayload(result.path, { showPathChange: false });

    if (result.adjusted) {
      const before = previousSteps.map((step) => step.name);
      const after = (result.path?.steps || result.steps || []).map((step) => step.name);
      const removed = before.filter((name) => !after.includes(name));
      const added = after.filter((name) => !before.includes(name));
      const parts = [];
      if (added.length) parts.push(`added ${added.join(", ")}`);
      if (removed.length) parts.push(`removed ${removed.join(", ")}`);
      showChange(
        parts.length
          ? `Path change (agent): ${parts.join("; ")}.`
          : "Path change (agent): order or emphasis updated.",
      );
      setAgentStatus(result.status || "Adjusted by the agent", false);
    } else {
      setAgentStatus(result.status || "The tree path is unchanged.", true);
    }
    renderAll();
  } catch (error) {
    addBubble("agent", error.message);
    setAgentStatus("The LLM call failed. The tree path is unchanged.", true);
  } finally {
    els.btnAsk.disabled = false;
  }
}

/** Boot the UI: load icons/skills/goals and restore the last profile if any. */
async function boot() {
  const [iconsPayload, skillsPayload, goalsPayload] = await Promise.all([
    fetch("/skill-icons.json").then((response) => response.json()),
    api("/api/skills"),
    api("/api/goals"),
  ]);

  SKILL_ICONS = Object.fromEntries(
    Object.entries(iconsPayload).map(([id, path]) => [Number(id), path]),
  );
  state.skills = skillsPayload.skills;
  state.skillsById = new Map(state.skills.map((skill) => [skill.id, skill]));
  state.goals = goalsPayload.goals;

  renderKnownChips();
  renderPresets();
  renderGoalChips();
  renderAll({ allowCelebrate: false });
  setAgentOpen(false);

  const restored = await restoreSession();
  if (!restored) {
    els.overlay.classList.remove("hidden");
  }

  knownCombo = createSkillCombo({
    comboEl: els.knownCombo,
    inputEl: els.knownSearch,
    menuEl: els.knownSuggest,
    toggleEl: els.knownComboToggle,
    getExcludeIds: () => state.knownDraft.map((row) => row.skill_id),
    getSelectedId: () => state.selectedKnownId,
    onSelect: selectKnownSkill,
    onQueryChange: (query) => {
      const exact = state.skills.find(
        (skill) => skill.name.toLowerCase() === query.trim().toLowerCase(),
      );
      state.selectedKnownId = exact ? exact.id : null;
    },
  });

  goalCombo = createSkillCombo({
    comboEl: els.goalCombo,
    inputEl: els.goalSearch,
    menuEl: els.goalSuggest,
    toggleEl: els.goalComboToggle,
    getExcludeIds: () => state.goalDraft.skill_ids,
    getSelectedId: () => state.selectedGoalId,
    onSelect: selectGoalSkill,
    onQueryChange: (query) => {
      const exact = state.skills.find(
        (skill) => skill.name.toLowerCase() === query.trim().toLowerCase(),
      );
      state.selectedGoalId = exact ? exact.id : null;
    },
  });

  els.btnAddKnown.addEventListener("click", handleAddKnownSkill);
  els.btnAddGoal.addEventListener("click", handleAddGoalSkill);
  els.goalType.addEventListener("change", handleGoalTypeChange);
  els.form.addEventListener("submit", handleSaveProfile);
  els.btnEdit.addEventListener("click", handleEditProfile);
  els.btnCloseProfile.addEventListener("click", handleCloseProfile);
  els.btnOpenAgent.addEventListener("click", handleOpenAgent);
  els.agentTab.addEventListener("click", handleOpenAgent);
  els.btnHideAgent.addEventListener("click", handleHideAgent);
  els.btnAsk.addEventListener("click", handleAskAgent);
  els.btnCongratsClose.addEventListener("click", handleStartNewJourney);
  els.congratsOverlay.addEventListener("click", (event) => {
    if (event.target === els.congratsOverlay) handleCloseCongrats();
  });
  document.addEventListener("click", handleDocumentClick);
}

/** Add the selected known skill (level + years) to the draft profile. */
function handleAddKnownSkill() {
  const query = els.knownSearch.value.trim().toLowerCase();
  const match =
    (state.selectedKnownId && state.skillsById.get(state.selectedKnownId)) ||
    state.skills.find((skill) => skill.name.toLowerCase() === query);
  if (!match) {
    showFormError("Pick a skill from the list or search first");
    return;
  }

  const yearsRaw = els.knownYears.value.trim();
  if (yearsRaw === "" || !Number.isFinite(Number(yearsRaw)) || Number(yearsRaw) < 0) {
    showFormError("Enter years of experience");
    return;
  }

  showFormError("");
  state.knownDraft = state.knownDraft.filter((row) => row.skill_id !== match.id);
  state.knownDraft.push({
    skill_id: match.id,
    level: els.knownLevel.value,
    years: Number(yearsRaw),
  });
  state.selectedKnownId = null;
  els.knownSearch.value = "";
  els.knownYears.value = "";
  knownCombo.close();
  renderKnownChips();
}

/** Add the selected skill to the goal skill list. */
function handleAddGoalSkill() {
  const query = els.goalSearch.value.trim().toLowerCase();
  const match =
    (state.selectedGoalId && state.skillsById.get(state.selectedGoalId)) ||
    state.skills.find((skill) => skill.name.toLowerCase() === query);
  if (!match) {
    showFormError("Pick a skill from the list or search first");
    return;
  }

  showFormError("");
  if (!state.goalDraft.skill_ids.includes(match.id)) {
    state.goalDraft.preset_id = null;
    state.goalDraft.skill_ids = [...state.goalDraft.skill_ids, match.id];
    renderPresets();
    renderGoalChips();
  }
  state.selectedGoalId = null;
  els.goalSearch.value = "";
  goalCombo.close();
}

/** Keep goal presets in sync when the goal type changes. */
function handleGoalTypeChange() {
  state.goalDraft.type = els.goalType.value;
  const stillValid = state.goals.some(
    (goal) => goal.id === state.goalDraft.preset_id && goal.type === state.goalDraft.type,
  );
  if (!stillValid) {
    state.goalDraft.preset_id = null;
    state.goalDraft.name = null;
  }
  renderPresets();
}

/** Open the profile overlay, prefilling when a saved profile exists. */
function handleEditProfile() {
  if (state.profile) fillFormFromProfile(state.profile);
  els.overlay.classList.remove("hidden");
}

/** Close the profile overlay once a session has started. */
function handleCloseProfile() {
  if (state.profileName) els.overlay.classList.add("hidden");
}

/** Open the agent side panel. */
function handleOpenAgent() {
  setAgentOpen(true);
}

/** Hide the agent side panel. */
function handleHideAgent() {
  setAgentOpen(false);
}

/** Close map tooltips when clicking outside a marker. */
function handleDocumentClick(event) {
  if (!event.target.closest(".marker") && !event.target.closest(".tooltip")) {
    closeTooltip();
  }
}

boot().catch((error) => {
  showFormError(error.message);
  setAgentStatus(error.message, true);
});
