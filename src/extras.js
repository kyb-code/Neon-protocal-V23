// extras.js — "completeness pack": new modes, run modifiers, and meta systems.
// Everything here is data + pure helpers so it can be wired with light, low-risk hooks
// (apply at run start, resolve at run end, or render as its own screen).

// ---------------- ASCENSION (심연 등급) ----------------
// Optional difficulty tiers for the campaign. Each tier stacks enemy scaling and cuts
// healing, in exchange for a reward multiplier. Highest cleared tier is remembered.
export const ASCENSION_MAX = 12;
export function ascFactor(tier) {
  const t = Math.max(0, Math.min(ASCENSION_MAX, tier | 0));
  return { hp: 1 + t * 0.11, dmg: 1 + t * 0.09, heal: Math.max(0.35, 1 - t * 0.06), reward: 1 + t * 0.13, tier: t };
}

// ---------------- MUTATORS (변조기 — custom run rules) ----------------
export const MUTATORS = [
  { id: 'giant', icon: '🗿', name: { ko: '거인', en: 'Giants' }, desc: { ko: '적이 커지고 느려짐', en: 'Enemies bigger & slower' } },
  { id: 'frenzy', icon: '⚡', name: { ko: '광란', en: 'Frenzy' }, desc: { ko: '적 이동속도 1.4배', en: 'Enemies 1.4× faster' } },
  { id: 'fortified', icon: '🛡', name: { ko: '강화 장갑', en: 'Fortified' }, desc: { ko: '적 체력 1.6배', en: 'Enemies 1.6× HP' } },
  { id: 'berserk', icon: '🔥', name: { ko: '광폭', en: 'Berserk' }, desc: { ko: '적 피해 1.4배', en: 'Enemies 1.4× damage' } },
  { id: 'glass', icon: '💎', name: { ko: '유리몸', en: 'Glass' }, desc: { ko: '내 체력·실드 절반', en: 'My HP & shield halved' } },
  { id: 'rich', icon: '⬡', name: { ko: '노다지', en: 'Rich' }, desc: { ko: '코인 획득 2배', en: '2× coin gain' } },
];
export const MUTATOR_IDS = MUTATORS.map((m) => m.id);

// ---------------- CONTRACTS (계약 — opt-in run objective, bonus reward) ----------------
export const CONTRACTS = [
  { id: 'c_dash', name: { ko: '칼끝에서', en: 'On the Edge' }, cond: { ko: '한 런에서 대시킬 60회', en: '60 dash kills in one run' }, kind: 'dashKills', goal: 60, rubies: 4, credits: 400 },
  { id: 'c_boss', name: { ko: '사냥꾼', en: 'The Hunter' }, cond: { ko: '한 런에서 보스 3기 처치', en: 'Kill 3 bosses in one run' }, kind: 'bossKills', goal: 3, rubies: 4, credits: 350 },
  { id: 'c_flaw', name: { ko: '무결', en: 'Flawless' }, cond: { ko: '피해 없이 섹터 3 도달', en: 'Reach sector 3 with no damage taken' }, kind: 'flawless', goal: 3, rubies: 7, credits: 600 },
  { id: 'c_deep', name: { ko: '심해잠수', en: 'Deep Dive' }, cond: { ko: '한 런에서 섹터 6 도달', en: 'Reach sector 6 in one run' }, kind: 'sector', goal: 6, rubies: 5, credits: 500 },
];
// resolve a contract against a finished run { dashKills, bossKills, sector, noHit }
export function contractMet(c, run) {
  if (!c) return false;
  if (c.kind === 'flawless') return run.noHit && run.sector >= c.goal;
  if (c.kind === 'sector') return run.sector >= c.goal;
  return (run[c.kind] || 0) >= c.goal;
}

// ---------------- ROTATING BOSS BOUNTY (현상수배) ----------------
// A different boss is "wanted" each day; killing it in a run pays a bonus.
export function bountyFor(dayIndex, bossList) {
  if (!bossList || !bossList.length) return null;
  return bossList[dayIndex % bossList.length];
}

// ---------------- COMBAT GRADE (전투 등급 — end of run) ----------------
// Pure function of run stats → letter grade + a reward multiplier. No live HUD needed.
export function gradeRun(run) {
  // score blends depth, kills-per-minute, boss kills, and staying unhurt
  const mins = Math.max(0.5, (run.time || 60) / 60);
  const kpm = (run.kills || 0) / mins;
  let score = (run.sector || 1) * 8 + kpm * 1.4 + (run.bossKills || 0) * 12 + (run.dashKills || 0) * 0.15;
  if (run.noHit) score += 40;
  if (run.victory) score += 30;
  const table = [[220, 'SSS', 2.0], [170, 'SS', 1.7], [130, 'S', 1.45], [95, 'A', 1.25], [65, 'B', 1.12], [38, 'C', 1.04], [0, 'D', 1.0]];
  for (const [min, letter, mult] of table) if (score >= min) return { grade: letter, mult, score: Math.round(score) };
  return { grade: 'D', mult: 1, score: Math.round(score) };
}
export const GRADE_COLOR = { SSS: '#ff2fd6', SS: '#ffd75e', S: '#ffd75e', A: '#4aff8f', B: '#00f0ff', C: '#cfe8ff', D: '#8aa8c0' };

// ---------------- PRESTIGE (재기동) ----------------
// After a victory you can "reboot": permanent +6% coin & ruby gain per level, a title,
// and a prestige badge. Each level needs one more lifetime victory than the last.
export function prestigeReq(level) { return level + 1; } // victories required to reach `level`
export function prestigeMult(level) { return 1 + (level || 0) * 0.06; }

// ---------------- JUKEBOX (주크박스) ----------------
export const MUSIC_THEMES = [
  { id: -1, name: { ko: '자동 (섹터별)', en: 'Auto (per sector)' } },
  { id: 0, name: { ko: 'A단조 — 심연', en: 'A minor — Abyss' } },
  { id: 1, name: { ko: 'C장조 — 도시', en: 'C — Cityscape' } },
  { id: 2, name: { ko: 'D단조 — 추격', en: 'D minor — Pursuit' } },
  { id: 3, name: { ko: 'F#단조 — 유령', en: 'F# minor — Phantom' } },
  { id: 4, name: { ko: 'G#단조 — 각성', en: 'G# minor — Awakening' } },
];

// ---------------- DAILY CHALLENGE (오늘의 도전) ----------------
// A fixed, everyone-shares-it modifier set derived from the date. Score → leaderboard.
export function dayIndex(dateStr) {
  let s = 0; for (const ch of (dateStr || '')) s = (s * 31 + ch.charCodeAt(0)) >>> 0;
  return s;
}
export function dailyConfig(dateStr) {
  const s = dayIndex(dateStr);
  const asc = 2 + (s % 5); // tier 2..6
  const muts = [MUTATOR_IDS[s % MUTATOR_IDS.length], MUTATOR_IDS[(s >> 3) % MUTATOR_IDS.length]];
  return { asc, mutators: [...new Set(muts)], seed: s };
}
