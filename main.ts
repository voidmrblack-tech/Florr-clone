import "./style.css";
import { fetchScores, submitScore, ScoreRow } from "./api";
import { drawPetalTile } from "./game/art";
import {
  GRAFT_CHANCE,
  MAX_RARITY,
  PETALS,
  RARITIES,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  ZONES,
  petalMult,
  slotsForLevel,
  xpForLevel,
} from "./game/data";
import { Game, RunStats } from "./game/engine";
import { Input } from "./game/input";
import {
  PetalStack,
  equipFromBag,
  graft,
  loadProfile,
  parseKey,
  saveProfile,
  stackKey,
  swapRow,
  unequip,
} from "./game/profile";
import { render } from "./game/render";

/* ------------------------------------------------------------ setup */

const canvas = document.getElementById("world") as HTMLCanvasElement;
const ctx = canvas.getContext("2d")!;
const ui = document.getElementById("ui")!;
const profile = loadProfile();
const input = new Input(canvas);
input.mouseMove = profile.mouseMove;

type Screen = "title" | "play" | "dead";
let screen: Screen = "title";
let selectedSlot: number | null = null;
let selectedBag: string | null = null;
let bagOpen = false;
let lastGraft: { ok: boolean; text: string } | null = null;

const game = new Game(profile, {
  onPickup(stack) {
    toast(stack, `${RARITIES[stack.r].name} ${PETALS[stack.id].name}`);
    if (bagOpen) renderBag();
  },
  onLevel(level) {
    const before = slotsForLevel(level - 1);
    const extra = slotsForLevel(level) > before ? " · new petal slot" : "";
    toastText(`Level ${level}${extra}`);
  },
  onDeath(stats) {
    setTimeout(() => showDeath(stats), 900);
  },
  onZone(i) {
    showZone(i);
  },
  onLoadoutChanged() {
    renderHotbar();
  },
});

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const fmt = (n: number) => Math.round(n).toLocaleString("en-US");

function el<T extends HTMLElement = HTMLElement>(html: string): T {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content.firstElementChild as T;
}

/* ------------------------------------------------------------ title */

const titleEl = el(`
<section class="title-screen" aria-label="Petalwild title screen">
  <div class="brand">
    <span class="eyebrow">A garden arena · five wild zones</span>
    <h1 class="wordmark">Petal<span>wild</span></h1>
    <p class="tagline">Grow a ring of petals, wander east into stranger gardens, and try not to wilt.</p>
    <form class="play-row" id="play-form">
      <div class="name-field">
        <label for="bud-name">Your bud's name</label>
        <input id="bud-name" maxlength="16" autocomplete="off" spellcheck="false" />
      </div>
      <button class="btn primary play" type="submit">Bloom</button>
    </form>
    <label class="option"><input type="checkbox" id="mouse-move" /> Steer with the mouse (WASD always works)</label>
    <div class="how">
      <div class="card tip"><b>Swing out</b>Hold <span class="kbd">Click</span> or <span class="kbd">Space</span> to fling petals wide.</div>
      <div class="card tip"><b>Tuck in</b>Hold <span class="kbd">Right&nbsp;click</span> or <span class="kbd">Shift</span> to pull them close.</div>
      <div class="card tip"><b>Grow</b>Collect drops, open your bag with <span class="kbd">B</span>, graft five into one rarer petal.</div>
    </div>
    <div class="garden-stats" id="garden-stats"></div>
  </div>
  <aside class="card board" id="title-board"></aside>
</section>`);

const nameInput = titleEl.querySelector<HTMLInputElement>("#bud-name")!;
const mouseToggle = titleEl.querySelector<HTMLInputElement>("#mouse-move")!;
nameInput.value = profile.name;
mouseToggle.checked = profile.mouseMove;
mouseToggle.addEventListener("change", () => {
  profile.mouseMove = mouseToggle.checked;
  input.mouseMove = mouseToggle.checked;
  saveProfile(profile);
});
titleEl.querySelector("#play-form")!.addEventListener("submit", (e) => {
  e.preventDefault();
  const cleaned = nameInput.value.replace(/[^\p{L}\p{N} _.\-']/gu, "").trim().slice(0, 16);
  if (cleaned) profile.name = cleaned;
  nameInput.value = profile.name;
  saveProfile(profile);
  startRun();
});

function renderGardenStats() {
  const petals = Object.values(profile.bag).reduce((a, b) => a + b, 0) + profile.slots.filter(Boolean).length + profile.reserve.filter(Boolean).length;
  const rarest = Math.max(
    0,
    ...[...profile.slots, ...profile.reserve].filter((s): s is PetalStack => !!s).map((s) => s.r),
    ...Object.keys(profile.bag).map((k) => parseKey(k).r),
  );
  titleEl.querySelector("#garden-stats")!.innerHTML = `
    <div><b>${profile.level}</b><small>Level</small></div>
    <div><b>${fmt(profile.best)}</b><small>Best run</small></div>
    <div><b>${petals}</b><small>Petals owned</small></div>
    <div><b style="color:${RARITIES[rarest].color}">${RARITIES[rarest].name}</b><small>Rarest petal</small></div>`;
}

/* ------------------------------------------------------- leaderboard */

const boardCache: Partial<Record<"all" | "today", ScoreRow[]>> = {};

function mountBoard(host: HTMLElement, opts: { highlightId?: number } = {}) {
  let win: "all" | "today" = "all";
  host.innerHTML = `
    <h2>Hall of Blooms</h2>
    <p class="sub">The hardiest buds in every garden.</p>
    <div class="tabs" role="tablist">
      <button role="tab" data-w="all" aria-selected="true">All time</button>
      <button role="tab" data-w="today" aria-selected="false">Last 24h</button>
    </div>
    <ol aria-live="polite"></ol>`;
  const list = host.querySelector("ol")!;
  const tabs = host.querySelectorAll<HTMLButtonElement>(".tabs button");
  const paint = (rows: ScoreRow[]) => {
    if (!rows.length) {
      list.innerHTML = `<li class="empty" style="display:block">
        <svg width="46" height="46" viewBox="0 0 46 46" aria-hidden="true"><g fill="none" stroke="#46563f" stroke-width="3" stroke-linecap="round"><path d="M23 40V20"/><path d="M23 26c-8 0-12-5-12-11 7 0 12 4 12 11z" fill="#a9cf8e"/><path d="M23 22c6 0 10-4 10-9-6 0-10 3-10 9z" fill="#a9cf8e"/></g></svg>
        No blooms yet${win === "today" ? " today" : ""}. The first name here could be yours.</li>`;
      return;
    }
    list.innerHTML = rows
      .map(
        (r, i) => `<li class="${r.id === opts.highlightId ? "me" : ""}">
          <span class="rank">${i + 1}</span>
          <span class="who">${esc(r.name)}<small>Lv ${r.level} · ${esc(r.zone)} · ${fmt(r.kills)} creatures</small></span>
          <span class="pts">${fmt(r.score)}</span>
        </li>`,
      )
      .join("");
  };
  const load = async () => {
    tabs.forEach((t) => t.setAttribute("aria-selected", String(t.dataset.w === win)));
    if (boardCache[win]) paint(boardCache[win]!);
    else list.innerHTML = Array.from({ length: 6 }, () => `<li class="skeleton"></li>`).join("");
    try {
      const rows = await fetchScores(win);
      boardCache[win] = rows;
      paint(rows);
    } catch {
      if (!boardCache[win]) list.innerHTML = `<li class="empty" style="display:block">The Hall of Blooms is resting right now. Scores will appear once it wakes.</li>`;
    }
  };
  tabs.forEach((t) =>
    t.addEventListener("click", () => {
      win = t.dataset.w as "all" | "today";
      load();
    }),
  );
  load();
}

/* -------------------------------------------------------------- HUD */

const hudEl = el(`
<div class="hud hidden">
  <div class="card hud-top">
    <div class="row"><span class="nm" id="hud-name"></span><span class="lv" id="hud-lv"></span></div>
    <div class="meter" aria-label="Health"><i id="hud-hp"></i><span id="hud-hp-t"></span></div>
    <div class="meter xp" aria-label="Experience"><i id="hud-xp"></i><span id="hud-xp-t"></span></div>
    <div class="hud-score"><span>Score <b id="hud-score">0</b></span><span><b id="hud-kills">0</b> creatures</span></div>
  </div>
  <div class="zone-chip" id="zone-chip"></div>
  <div class="zone-banner" id="zone-banner"><h3></h3><p></p></div>
  <div class="hud-actions">
    <button class="btn" id="bag-btn"><span class="kbd">B</span> Bag</button>
  </div>
  <div class="hotbar">
    <div class="slots reserve" id="reserve"></div>
    <div class="slots" id="slots"></div>
  </div>
  <div class="touch-pad">
    <button class="btn warm" id="t-attack">Swing</button>
    <button class="btn" id="t-defend">Tuck</button>
  </div>
  <div class="toasts" id="toasts"></div>
</div>`);

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => hudEl.querySelector<T>(sel)!;
const hud = {
  name: $("#hud-name"),
  lv: $("#hud-lv"),
  hp: $("#hud-hp"),
  hpT: $("#hud-hp-t"),
  xp: $("#hud-xp"),
  xpT: $("#hud-xp-t"),
  score: $("#hud-score"),
  kills: $("#hud-kills"),
  slots: $("#slots"),
  reserve: $("#reserve"),
  chip: $("#zone-chip"),
  banner: $("#zone-banner"),
  toasts: $("#toasts"),
};
$("#bag-btn").addEventListener("click", () => toggleBag());
for (const [id, key] of [["#t-attack", "touchAttack"], ["#t-defend", "touchDefend"]] as const) {
  const b = $(id);
  b.addEventListener("pointerdown", (e) => { e.preventDefault(); input[key] = true; });
  for (const ev of ["pointerup", "pointerleave", "pointercancel"]) b.addEventListener(ev, () => (input[key] = false));
}

let slotCoolEls: HTMLElement[] = [];

function renderHotbar() {
  hud.slots.innerHTML = "";
  hud.reserve.innerHTML = "";
  slotCoolEls = [];
  profile.slots.forEach((s, i) => {
    const b = slotButton(s, i, "slots");
    hud.slots.appendChild(b);
    slotCoolEls.push(b.querySelector(".cool") as HTMLElement);
  });
  profile.reserve.forEach((s, i) => hud.reserve.appendChild(slotButton(s, i, "reserve")));
}

function slotButton(s: PetalStack | null, i: number, row: "slots" | "reserve") {
  const b = el<HTMLButtonElement>(`<button class="slot${s ? "" : " empty"}${row === "slots" && selectedSlot === i ? " selected" : ""}"
    title="${s ? `${RARITIES[s.r].name} ${PETALS[s.id].name}` : "Empty slot"}${row === "reserve" ? " (reserve — press " + (i + 1) + " to swap)" : ""}">
    ${s ? "<canvas></canvas>" : ""}<span class="cool"></span>${row === "slots" ? `<span class="key">${i + 1}</span>` : ""}</button>`);
  if (s) {
    b.style.background = RARITIES[s.r].color;
    b.style.borderColor = RARITIES[s.r].dark;
    requestAnimationFrame(() => drawPetalTile(b.querySelector("canvas")!, s.id, s.r));
  }
  b.addEventListener("click", () => {
    if (row === "reserve") return doSwap(i);
    selectedSlot = selectedSlot === i ? null : i;
    if (selectedSlot !== null && !bagOpen) toggleBag(true);
    renderHotbar();
    if (bagOpen) renderBag();
  });
  return b;
}

function doSwap(i: number) {
  if (i >= profile.slots.length) return;
  swapRow(profile, i);
  game.rebuildUnits();
  saveProfile(profile);
  renderHotbar();
  if (bagOpen) renderBag();
}

function updateHud() {
  const p = game.player;
  hud.name.textContent = profile.name;
  hud.lv.textContent = `Lv ${profile.level}`;
  hud.hp.style.transform = `scaleX(${Math.max(0, p.hp / p.maxHp)})`;
  hud.hpT.textContent = `${Math.ceil(p.hp)} / ${Math.round(p.maxHp)}`;
  const need = xpForLevel(profile.level);
  hud.xp.style.transform = `scaleX(${Math.min(1, profile.xp / need)})`;
  hud.xpT.textContent = `${fmt(profile.xp)} / ${fmt(need)} xp`;
  hud.score.textContent = fmt(game.run.score);
  hud.kills.textContent = fmt(game.run.kills);
  slotCoolEls.forEach((c, i) => (c.style.transform = `scaleY(${game.slotReload(i)})`));
}

function showZone(i: number) {
  const z = ZONES[i];
  hud.chip.textContent = z.name;
  hud.banner.querySelector("h3")!.textContent = z.name;
  hud.banner.querySelector("p")!.textContent = z.tagline;
  hud.banner.classList.remove("show");
  void hud.banner.offsetWidth;
  hud.banner.classList.add("show");
}

function toast(stack: PetalStack, label: string) {
  const t = el(`<div class="toast"><canvas></canvas><span style="color:${RARITIES[stack.r].dark}">${esc(label)}</span></div>`);
  const c = t.querySelector("canvas")!;
  c.style.background = RARITIES[stack.r].color;
  hud.toasts.prepend(t);
  requestAnimationFrame(() => drawPetalTile(c, stack.id, stack.r));
  trimToasts();
  setTimeout(() => t.remove(), 3500);
}
function toastText(text: string) {
  const t = el(`<div class="toast big">${esc(text)}</div>`);
  hud.toasts.prepend(t);
  trimToasts();
  setTimeout(() => t.remove(), 3500);
}
function trimToasts() {
  while (hud.toasts.children.length > 6) hud.toasts.lastElementChild!.remove();
}

/* -------------------------------------------------------------- Bag */

const bagEl = el(`<section class="card bag hidden" aria-label="Petal bag"></section>`);

function toggleBag(force?: boolean) {
  bagOpen = force ?? !bagOpen;
  bagEl.classList.toggle("hidden", !bagOpen);
  if (!bagOpen) {
    selectedSlot = null;
    selectedBag = null;
    lastGraft = null;
    renderHotbar();
  } else renderBag();
}

function renderBag() {
  const entries = Object.entries(profile.bag)
    .map(([k, n]) => ({ k, s: parseKey(k), n }))
    .sort((a, b) => b.s.r - a.s.r || PETALS[a.s.id].name.localeCompare(PETALS[b.s.id].name));
  if (selectedBag && !profile.bag[selectedBag]) selectedBag = null;

  const target = selectedSlot !== null ? selectedSlot : profile.slots.findIndex((s) => !s);
  const targetLabel = target >= 0 ? `slot ${target + 1}` : null;

  bagEl.innerHTML = `
    <header><h2>Bag</h2><button class="btn" id="bag-close" aria-label="Close bag">Close</button></header>
    <p class="hint">${selectedSlot !== null ? `Choose a petal for slot ${selectedSlot + 1}.` : "Pick a petal to equip it or graft five into one rarer petal. Click a hotbar slot to choose where it goes."}</p>
    ${entries.length ? `<div class="bag-grid">${entries
      .map(
        (e) => `<button class="tile${e.k === selectedBag ? " active" : ""}" data-k="${e.k}" title="${RARITIES[e.s.r].name} ${PETALS[e.s.id].name}"
          style="background:${RARITIES[e.s.r].color};border-color:${RARITIES[e.s.r].dark}"><canvas></canvas><span class="count">×${e.n}</span></button>`,
      )
      .join("")}</div>` : `<div class="bag-empty">Your bag is empty. Defeat creatures and walk over their drops to collect petals.</div>`}
    <div class="detail" id="detail"></div>`;

  bagEl.querySelector("#bag-close")!.addEventListener("click", () => toggleBag(false));
  bagEl.querySelectorAll<HTMLButtonElement>(".tile").forEach((t) => {
    const s = parseKey(t.dataset.k!);
    requestAnimationFrame(() => drawPetalTile(t.querySelector("canvas")!, s.id, s.r));
    t.addEventListener("click", () => {
      selectedBag = selectedBag === t.dataset.k ? null : t.dataset.k!;
      lastGraft = null;
      renderBag();
    });
  });

  const detail = bagEl.querySelector<HTMLElement>("#detail")!;
  const show = selectedBag ? parseKey(selectedBag) : selectedSlot !== null ? profile.slots[selectedSlot] : null;
  if (!show) {
    detail.innerHTML = `<p>Tip: number keys swap a slot with the reserve petal above it.</p>`;
    return;
  }
  const def = PETALS[show.id];
  const m = petalMult(show.r);
  const fromBag = !!selectedBag;
  const count = fromBag ? profile.bag[selectedBag!] : 0;
  const canGraft = fromBag && show.r < MAX_RARITY && count >= 5;
  detail.innerHTML = `
    <span class="rar" style="color:${RARITIES[show.r].dark}">${RARITIES[show.r].name}</span>
    <h3>${def.name}${def.count > 1 ? ` ×${def.count}` : ""}</h3>
    <p>${def.blurb}</p>
    <div class="stats">
      <span><small>Damage</small>${fmt(def.damage * m)}</span>
      <span><small>Health</small>${fmt(def.health * m)}</span>
      <span><small>Regrow</small>${def.reload.toFixed(1)}s</span>
      ${def.heal ? `<span><small>Heals</small>${fmt(def.heal * m)}</span>` : ""}
      ${def.burn ? `<span><small>Burn</small>${fmt(def.burn * m)}/s</span>` : ""}
      ${def.speedBonus ? `<span><small>Speed</small>+${Math.round(def.speedBonus * (1 + show.r * 0.5) * 100)}%</span>` : ""}
    </div>
    <div class="actions">
      ${fromBag ? `<button class="btn primary" id="equip" ${targetLabel ? "" : "disabled"}>${targetLabel ? `Equip to ${targetLabel}` : "Pick a slot first"}</button>` : ""}
      ${fromBag && show.r < MAX_RARITY ? `<button class="btn warm" id="graft" ${canGraft ? "" : "disabled"}>Graft five · ${Math.round(GRAFT_CHANCE[show.r] * 100)}%</button>` : ""}
      ${!fromBag && selectedSlot !== null ? `<button class="btn" id="unequip">Return to bag</button>` : ""}
    </div>
    ${lastGraft ? `<div class="graft-result ${lastGraft.ok ? "ok" : "bad"}">${esc(lastGraft.text)}</div>` : ""}`;

  detail.querySelector("#equip")?.addEventListener("click", () => {
    if (target < 0) return;
    equipFromBag(profile, show, "slots", target);
    selectedSlot = null;
    afterLoadoutChange();
  });
  detail.querySelector("#graft")?.addEventListener("click", () => {
    const res = graft(profile, show);
    if (!res) return;
    lastGraft = res.success
      ? { ok: true, text: `Success! Five grew into a ${RARITIES[res.result.r].name} ${def.name}.` }
      : { ok: false, text: `The graft didn't take. ${res.lost} petal${res.lost > 1 ? "s" : ""} wilted.` };
    if (res.success) {
      selectedBag = stackKey(res.result);
      toast(res.result, `Grafted ${RARITIES[res.result.r].name} ${def.name}`);
    }
    saveProfile(profile);
    renderBag();
  });
  detail.querySelector("#unequip")?.addEventListener("click", () => {
    if (selectedSlot === null) return;
    unequip(profile, "slots", selectedSlot);
    afterLoadoutChange();
  });
}

function afterLoadoutChange() {
  game.rebuildUnits();
  saveProfile(profile);
  renderHotbar();
  renderBag();
}

/* ------------------------------------------------------------ Death */

const deathEl = el(`<section class="death hidden" aria-label="Run summary"></section>`);

function showDeath(stats: RunStats) {
  screen = "dead";
  const newBest = stats.score > profile.best;
  if (newBest) profile.best = stats.score;
  saveProfile(profile);
  hudEl.classList.add("hidden");
  toggleBag(false);
  const mins = Math.floor(stats.durationSec / 60), secs = stats.durationSec % 60;
  deathEl.innerHTML = `
    <div class="death-inner">
      <div class="card summary">
        <h2>You wilted.</h2>
        <p class="by">${stats.killedBy ? `Brought down by a ${esc(stats.killedBy)} in ${esc(stats.zone)}.` : `Your petals fell in ${esc(stats.zone)}.`} Your level and petals are safe.</p>
        <div class="grid">
          <div><b>${fmt(stats.score)}</b><small>${newBest ? "New best!" : "Score"}</small></div>
          <div><b>${fmt(stats.kills)}</b><small>Creatures</small></div>
          <div><b>${mins}:${String(secs).padStart(2, "0")}</b><small>Time alive</small></div>
          <div><b>${stats.level}</b><small>Level</small></div>
          <div><b>${esc(stats.deepestZone)}</b><small>Deepest zone</small></div>
          <div><b style="color:${stats.rarest ? RARITIES[stats.rarest.rarity].dark : "inherit"}">${stats.rarest ? RARITIES[stats.rarest.rarity].name : "—"}</b><small>${stats.rarest ? `Rarest: ${esc(stats.rarest.name)}` : "Rarest foe"}</small></div>
        </div>
        <div class="rankline" id="rankline">${stats.score > 0 ? "Carrying your run to the Hall of Blooms…" : "Defeat a creature to earn a place in the Hall of Blooms."}</div>
        <div class="actions">
          <button class="btn primary play" id="again">Bloom again</button>
          <button class="btn" id="to-title">Title</button>
        </div>
      </div>
      <aside class="card board" id="death-board"></aside>
    </div>`;
  deathEl.classList.remove("hidden");
  deathEl.querySelector<HTMLButtonElement>("#again")!.focus();
  deathEl.querySelector("#again")!.addEventListener("click", startRun);
  deathEl.querySelector("#to-title")!.addEventListener("click", showTitle);
  const boardHost = deathEl.querySelector<HTMLElement>("#death-board")!;

  if (stats.score > 0) {
    submitScore({ name: profile.name, score: stats.score, level: stats.level, zone: stats.zone, kills: stats.kills, durationSec: stats.durationSec })
      .then(({ id, rank }) => {
        const line = deathEl.querySelector("#rankline");
        if (line) line.textContent = `Your run placed #${fmt(rank)} in the Hall of Blooms.`;
        delete boardCache.all;
        delete boardCache.today;
        mountBoard(boardHost, { highlightId: id });
      })
      .catch((err: Error) => {
        const line = deathEl.querySelector("#rankline");
        if (line) line.textContent = `Couldn't record this run: ${err.message}`;
        mountBoard(boardHost);
      });
  } else mountBoard(boardHost);
}

/* ------------------------------------------------------- transitions */

function showTitle() {
  screen = "title";
  input.enabled = false;
  deathEl.classList.add("hidden");
  hudEl.classList.add("hidden");
  titleEl.classList.remove("hidden");
  game.attract = true;
  nameInput.value = profile.name;
  renderGardenStats();
  mountBoard(titleEl.querySelector<HTMLElement>("#title-board")!);
}

function startRun() {
  screen = "play";
  input.enabled = true;
  titleEl.classList.add("hidden");
  deathEl.classList.add("hidden");
  hudEl.classList.remove("hidden");
  selectedSlot = null;
  game.start();
  renderHotbar();
  canvas.focus();
}

input.onKey = (e) => {
  if (screen !== "play") return;
  if (e.code === "KeyB" || e.code === "KeyI") toggleBag();
  else if (e.code === "Escape" && bagOpen) toggleBag(false);
  else if (/^Digit[1-8]$/.test(e.code)) doSwap(Number(e.code.slice(5)) - 1);
  else if (e.code === "KeyR") {
    for (let i = 0; i < profile.slots.length; i++) swapRow(profile, i);
    game.rebuildUnits();
    saveProfile(profile);
    renderHotbar();
    if (bagOpen) renderBag();
  }
};

ui.append(titleEl, hudEl, bagEl, deathEl);
canvas.tabIndex = 0;
window.addEventListener("beforeunload", () => saveProfile(profile));
showTitle();

/* -------------------------------------------------------------- loop */

let w = 0, h = 0, dpr = 1;
function resize() {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  w = window.innerWidth;
  h = window.innerHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const mw = Math.min(260, w * 0.36);
  hudEl.style.setProperty("--mm-h", `${mw * (WORLD_HEIGHT / WORLD_WIDTH) * 1.6 + 16}px`);
}
window.addEventListener("resize", resize);
resize();

let last = performance.now();
function frame(now: number) {
  const dt = (now - last) / 1000;
  last = now;
  game.input = screen === "play" ? input.read() : { move: { x: 0, y: 0 }, attack: false, defend: false };
  game.update(dt);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  render(ctx, game, w, h, screen === "play");
  if (screen === "play") {
    updateHud();
    const j = input.joystick;
    if (j) {
      ctx.strokeStyle = "rgba(246,240,214,.6)";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(j.ox, j.oy, 60, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "rgba(246,240,214,.6)";
      const dx = j.x - j.ox, dy = j.y - j.oy, l = Math.hypot(dx, dy), c = Math.min(60, l) / (l || 1);
      ctx.beginPath();
      ctx.arc(j.ox + dx * c, j.oy + dy * c, 24, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
