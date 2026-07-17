// pets.js — companion drones (gacha rewards) + the DATA CAPSULE gacha pool.
// Pets are procedural canvas drawings that float beside the ship: pure charm,
// zero balance impact, maximum flex.
//
// The roster is large, so most pets are DATA-DRIVEN: they carry a `viz` descriptor
// ({ shape, color, ... }) rendered by drawGeneric(). The original hand-authored pets
// keep their bespoke draw cases in drawPet()'s switch; anything without a case falls
// through to drawGeneric using its viz.
import { TAU } from './utils.js';

export const PETS = [
  { id: 'bit', rarity: 'common', icon: '▪',
    name: { en: 'BIT', ko: '비트' },
    desc: { en: 'A loyal little data cube. The classic first friend.', ko: '충직한 꼬마 데이터 큐브. 국룰 첫 친구.' } },
  { id: 'orb', rarity: 'common', icon: '●',
    name: { en: 'ORB', ko: '오브' },
    desc: { en: 'A perfectly round packet. Bounces when happy.', ko: '완벽하게 둥근 패킷. 기분 좋으면 통통 튄다.' } },
  { id: 'spark', rarity: 'common', icon: '✦',
    name: { en: 'SPARK', ko: '스파크' },
    desc: { en: 'A stray charge that decided to stay.', ko: '떠돌다 눌러앉기로 한 전하 한 톨.' } },
  { id: 'moth', rarity: 'common', icon: '𓆤',
    name: { en: 'MOTH', ko: '모스' },
    desc: { en: 'Drawn to your engine glow. Flutters constantly.', ko: '엔진 불빛에 이끌렸다. 쉴 새 없이 파닥인다.' } },
  { id: 'ghost', rarity: 'rare', icon: '👻',
    name: { en: 'GHOST.EXE', ko: '고스트.exe' },
    desc: { en: 'A deleted process that refused to leave you.', ko: '삭제됐지만 네 곁을 떠나길 거부한 프로세스.' } },
  { id: 'clover', rarity: 'rare', icon: '☘',
    name: { en: 'CLOVER', ko: '클로버' },
    desc: { en: 'Four-leaf checksum. Feels lucky to have around.', ko: '네 잎 체크섬. 곁에 있으면 어쩐지 운이 좋다.' } },
  { id: 'heart', rarity: 'rare', icon: '♥',
    name: { en: 'PULSE', ko: '펄스' },
    desc: { en: 'Beats in sync with your dash cooldown.', ko: '네 대시 쿨다운에 맞춰 고동친다.' } },
  { id: 'crown', rarity: 'epic', icon: '♛',
    name: { en: 'CROWNLET', ko: '크라운렛' },
    desc: { en: 'A tiny floating crown. You earned the flex.', ko: '떠다니는 작은 왕관. 플렉스는 쟁취하는 것.' } },
  { id: 'dragon', rarity: 'epic', icon: '🜲',
    name: { en: 'WYRM.SYS', ko: '웜.sys' },
    desc: { en: 'A newborn data dragon. Breathes tiny sparks.', ko: '갓 태어난 데이터 드래곤. 작은 불꽃을 내뿜는다.' } },
  { id: 'phoenix', rarity: 'mythic', icon: '🜂',
    name: { en: 'EMBERBYTE', ko: '엠버바이트' },
    desc: { en: 'A phoenix compiled from crash dumps. Trails golden fire.', ko: '크래시 덤프에서 컴파일된 불사조. 황금 불꽃을 흘린다.' } },
  { id: 'zeroth_shard', rarity: 'legendary', icon: '☀',
    name: { en: 'SHARD OF THE ZEROTH', ko: '제로스의 조각' },
    desc: { en: 'A living fragment of the first process. It measures everything you kill.', ko: '최초 프로세스의 살아 있는 조각. 네가 처치하는 모든 것을 측정한다.' } },
  // ================= EXPANDED ROSTER (data-driven `viz`) =================
  // ---- common ----
  { id: 'minibot', rarity: 'common', icon: '🤖', name: { en: 'MINIBOT', ko: '미니봇' }, desc: { en: 'A pocket maintenance bot. Beeps approvingly.', ko: '주머니 정비봇. 흡족하게 삑삑댄다.' }, viz: { shape: 'cube', color: '#7dd8ff', spin: 1.1 } },
  { id: 'pixel', rarity: 'common', icon: '🟦', name: { en: 'PIXEL', ko: '픽셀' }, desc: { en: 'One stubborn pixel that never got rendered away.', ko: '끝내 지워지지 않은 고집센 픽셀 하나.' }, viz: { shape: 'cube', color: '#4aff8f', spin: 0.4, pulse: 1 } },
  { id: 'node', rarity: 'common', icon: '⬡', name: { en: 'NODE', ko: '노드' }, desc: { en: 'A friendly network node. Always connected.', ko: '상냥한 네트워크 노드. 항상 연결돼 있다.' }, viz: { shape: 'hex', color: '#00f0ff', sides: 6, spin: 0.7 } },
  { id: 'byte', rarity: 'common', icon: '▫', name: { en: 'BYTE', ko: '바이트' }, desc: { en: 'Eight bits of pure loyalty.', ko: '순수한 충성심 8비트.' }, viz: { shape: 'satellite', color: '#8fe0ff', orbit: 2, spin: 1.6 } },
  { id: 'wispy', rarity: 'common', icon: '💠', name: { en: 'WISP', ko: '위습' }, desc: { en: 'A drifting will-o-data. Cold blue light.', ko: '떠도는 데이터 도깨비불. 차가운 푸른 빛.' }, viz: { shape: 'orb', color: '#67e8f9', pulse: 1.3 } },
  { id: 'droplet', rarity: 'common', icon: '💧', name: { en: 'DROPLET', ko: '드롭릿' }, desc: { en: 'A bead of liquid coolant. Never spills.', ko: '액체 냉각수 한 방울. 절대 안 흘린다.' }, viz: { shape: 'droplet', color: '#38bdf8' } },
  { id: 'leafy', rarity: 'common', icon: '🍃', name: { en: 'LEAFY', ko: '리피' }, desc: { en: 'A sprig of green code. Photosynthesizes packets.', ko: '초록 코드 새싹. 패킷으로 광합성한다.' }, viz: { shape: 'leaf', color: '#4ade80', spin: 0.3 } },
  { id: 'ringlet', rarity: 'common', icon: '◌', name: { en: 'RINGLET', ko: '링릿' }, desc: { en: 'A tiny halo looking for a head to sit on.', ko: '앉을 머리를 찾는 작은 후광.' }, viz: { shape: 'ring', color: '#facc15', spin: 1.2 } },
  { id: 'starling', rarity: 'common', icon: '⭑', name: { en: 'STARLING', ko: '스타링' }, desc: { en: 'A five-point spark that thinks it is a real star.', ko: '스스로 진짜 별이라 믿는 오각 스파크.' }, viz: { shape: 'star', color: '#ffe94a', sides: 5, spin: 0.8 } },
  { id: 'coolant', rarity: 'common', icon: '❄', name: { en: 'FLURRY', ko: '플러리' }, desc: { en: 'A single snowflake of the cooling grid.', ko: '냉각 그리드에서 온 눈송이 하나.' }, viz: { shape: 'snow', color: '#bae6fd', spin: 0.5 } },
  { id: 'tadbyte', rarity: 'common', icon: '🐟', name: { en: 'TADBYTE', ko: '태드바이트' }, desc: { en: 'A data tadpole. Wiggles when excited.', ko: '데이터 올챙이. 신나면 꿈틀댄다.' }, viz: { shape: 'fish', color: '#22d3ee' } },
  { id: 'triangle', rarity: 'common', icon: '△', name: { en: 'TRINE', ko: '트라인' }, desc: { en: 'Three points, infinite attitude.', ko: '세 꼭짓점, 무한한 자신감.' }, viz: { shape: 'triangle', color: '#f472b6', spin: 1.4 } },
  { id: 'bugsy', rarity: 'common', icon: '🐞', name: { en: 'BUGSY', ko: '벅시' }, desc: { en: 'A harmless little bug. Do not squash.', ko: '해롭지 않은 꼬마 버그. 잡지 마세요.' }, viz: { shape: 'bug', color: '#fb7185' } },
  { id: 'lumen', rarity: 'common', icon: '○', name: { en: 'LUMEN', ko: '루멘' }, desc: { en: 'A soft pulsing lantern of light.', ko: '부드럽게 맥동하는 빛의 등불.' }, viz: { shape: 'orb', color: '#fde68a', pulse: 1.6 } },
  { id: 'shardlet', rarity: 'common', icon: '🔹', name: { en: 'SHARDLET', ko: '샤들릿' }, desc: { en: 'A chip off a bigger crystal. Dreams big.', ko: '더 큰 결정에서 떨어진 조각. 꿈은 크다.' }, viz: { shape: 'crystal', color: '#67e8f9', spin: 0.9 } },
  { id: 'puffer', rarity: 'common', icon: '🦠', name: { en: 'PUFFER', ko: '퍼퍼' }, desc: { en: 'A harmless micro-process. Puffs up when noticed.', ko: '해롭지 않은 미세 프로세스. 눈길 받으면 부푼다.' }, viz: { shape: 'virus', color: '#2dd4bf', spin: 0.5, pulse: 1.2 } },
  { id: 'kittybit', rarity: 'common', icon: '🐱', name: { en: 'KITTYBIT', ko: '키티비트' }, desc: { en: 'A rounded pixel that meows in hex.', ko: '16진법으로 야옹하는 둥근 픽셀.' }, viz: { shape: 'orb', color: '#fda4af', pulse: 1 } },
  { id: 'arrowhead', rarity: 'common', icon: '➤', name: { en: 'ARROWHEAD', ko: '애로우헤드' }, desc: { en: 'Always points where you are going.', ko: '항상 네가 가는 곳을 가리킨다.' }, viz: { shape: 'triangle', color: '#fb923c', spin: 0 } },
  { id: 'dewdrop', rarity: 'common', icon: '🟢', name: { en: 'DEWDROP', ko: '듀드롭' }, desc: { en: 'Fresh morning coolant, one drop.', ko: '상쾌한 아침 냉각수 한 방울.' }, viz: { shape: 'droplet', color: '#86efac' } },
  { id: 'emberfly', rarity: 'rare', icon: '🔥', name: { en: 'EMBERFLY', ko: '엠버플라이' }, desc: { en: 'A firefly of pure cinder. Warm to hold.', ko: '순수한 잉걸불로 된 반딧불이. 손에 쥐면 따뜻하다.' }, viz: { shape: 'flame', color: '#ff5e3a', pulse: 1.4, trail: 1 } },
  { id: 'moonmoth', rarity: 'rare', icon: '🌛', name: { en: 'MOONMOTH', ko: '문모스' }, desc: { en: 'A silver moth born under a dead pixel moon.', ko: '죽은 픽셀 달 아래 태어난 은빛 나방.' }, viz: { shape: 'butterfly', color: '#e2e8f0', spin: 0 } },
  { id: 'cogling', rarity: 'rare', icon: '🔩', name: { en: 'COGLING', ko: '코글링' }, desc: { en: 'A restless little gear. Turns even in its sleep.', ko: '잠시도 못 쉬는 꼬마 톱니. 잘 때도 돈다.' }, viz: { shape: 'gear', color: '#22d3ee', spin: 1.4 } },
  { id: 'halolet', rarity: 'epic', icon: '😇', name: { en: 'HALOLET', ko: '헤일로렛' }, desc: { en: 'A blessed ring, forever encircled by light.', ko: '빛에 영원히 둘러싸인 축복받은 고리.' }, viz: { shape: 'ring', color: '#ffd75e', spin: 1, orbit: 5, pulse: 1 } },
  // ---- rare ----
  { id: 'comet_r', rarity: 'rare', icon: '☄', name: { en: 'COMETLING', ko: '코멧링' }, desc: { en: 'A baby comet, trailing stardust.', ko: '별먼지를 흘리는 아기 혜성.' }, viz: { shape: 'comet', color: '#67e8f9', trail: 1 } },
  { id: 'jelly', rarity: 'rare', icon: '🎐', name: { en: 'JELLYNET', ko: '젤리넷' }, desc: { en: 'A translucent data jelly. Drifts and pulses.', ko: '반투명 데이터 해파리. 떠다니며 맥동한다.' }, viz: { shape: 'jelly', color: '#c084fc', pulse: 1.4 } },
  { id: 'hexguard', rarity: 'rare', icon: '⬢', name: { en: 'HEXGUARD', ko: '헥스가드' }, desc: { en: 'A rotating shield hex. Feels protective.', ko: '회전하는 방패 육각형. 든든하다.' }, viz: { shape: 'hex', color: '#38bdf8', sides: 6, spin: -1, orbit: 3 } },
  { id: 'beacon', rarity: 'rare', icon: '📡', name: { en: 'BEACON', ko: '비컨' }, desc: { en: 'A signal beacon that never stops broadcasting.', ko: '방송을 멈추지 않는 신호 비컨.' }, viz: { shape: 'beacon', color: '#4ade80', pulse: 2 } },
  { id: 'sprite_r', rarity: 'rare', icon: '🧚', name: { en: 'SPRITE', ko: '스프라이트' }, desc: { en: 'A flickering fae of the subnet.', ko: '서브넷의 깜빡이는 요정.' }, viz: { shape: 'bird', color: '#f0abfc', spin: 0 } },
  { id: 'stingray', rarity: 'rare', icon: '🪁', name: { en: 'GLIDERAY', ko: '글라이더레이' }, desc: { en: 'A manta of data, gliding on packet currents.', ko: '패킷 해류를 타는 데이터 가오리.' }, viz: { shape: 'kite', color: '#818cf8' } },
  { id: 'lantern', rarity: 'rare', icon: '🏮', name: { en: 'LANTERN', ko: '랜턴' }, desc: { en: 'A paper lantern of warm firmware.', ko: '따뜻한 펌웨어로 만든 종이 등불.' }, viz: { shape: 'lantern', color: '#fb923c', pulse: 1.2 } },
  { id: 'prism_r', rarity: 'rare', icon: '🔷', name: { en: 'PRISMLET', ko: '프리즘렛' }, desc: { en: 'Splits every byte into a rainbow.', ko: '모든 바이트를 무지개로 쪼갠다.' }, viz: { shape: 'crystal', color: '#22d3ee', spin: 1, rainbow: 1 } },
  { id: 'serpentling', rarity: 'rare', icon: '🐍', name: { en: 'SERPENTLING', ko: '서펜틀링' }, desc: { en: 'A tiny data serpent, forever chasing its tail.', ko: '제 꼬리를 쫓는 꼬마 데이터 뱀.' }, viz: { shape: 'serpent', color: '#34d399' } },
  { id: 'gearix', rarity: 'rare', icon: '⚙', name: { en: 'GEARIX', ko: '기어릭스' }, desc: { en: 'A clockwork cog that keeps you on time.', ko: '너를 정시에 맞춰주는 태엽 톱니.' }, viz: { shape: 'gear', color: '#fbbf24', spin: 0.9 } },
  { id: 'lunette', rarity: 'rare', icon: '🌙', name: { en: 'LUNETTE', ko: '루넷' }, desc: { en: 'A crescent sliver of the night process.', ko: '밤 프로세스에서 떨어져 나온 초승달 조각.' }, viz: { shape: 'moon', color: '#e0e7ff', pulse: 0.8 } },
  { id: 'thornbug', rarity: 'rare', icon: '🌵', name: { en: 'THORNBUG', ko: '쏜벅' }, desc: { en: 'Spiky, grumpy, secretly affectionate.', ko: '가시투성이 심술쟁이, 사실은 다정하다.' }, viz: { shape: 'virus', color: '#84cc16', spin: 0.6 } },
  // ---- epic ----
  { id: 'seraphbit', rarity: 'epic', icon: '👼', name: { en: 'SERAPHBIT', ko: '세라프비트' }, desc: { en: 'A winged fragment of a guardian process.', ko: '수호 프로세스의 날개 달린 조각.' }, viz: { shape: 'bird', color: '#fde68a', orbit: 4, spin: 0 } },
  { id: 'novakite', rarity: 'epic', icon: '🌟', name: { en: 'NOVAKITE', ko: '노바카이트' }, desc: { en: 'A collapsing star kept as a pet. Perfectly safe. Probably.', ko: '펫으로 기르는 붕괴 직전의 별. 아주 안전하다. 아마도.' }, viz: { shape: 'star', color: '#fbbf24', sides: 8, spin: 1.3, orbit: 5, pulse: 1.4 } },
  { id: 'oracle_eye', rarity: 'epic', icon: '🔮', name: { en: 'ORACLE', ko: '오라클' }, desc: { en: 'An all-seeing orb that hums with foresight.', ko: '예지로 웅웅대는 전지의 구슬.' }, viz: { shape: 'eye', color: '#c084fc', pulse: 1.1 } },
  { id: 'gildmoth', rarity: 'epic', icon: '🦋', name: { en: 'GILD MOTH', ko: '길드 모스' }, desc: { en: 'A moth of hammered gold. Dusts you in sparks.', ko: '두드려 편 황금 나방. 불꽃 가루를 뿌린다.' }, viz: { shape: 'butterfly', color: '#ffd75e', trail: 1 } },
  { id: 'runestone', rarity: 'epic', icon: '🗿', name: { en: 'RUNESTONE', ko: '룬스톤' }, desc: { en: 'An ancient shard inscribed with lost opcodes.', ko: '잊힌 명령어가 새겨진 고대의 조각.' }, viz: { shape: 'crystal', color: '#a78bfa', spin: 0.5, orbit: 3 } },
  { id: 'warddrone', rarity: 'epic', icon: '🛡', name: { en: 'WARDDRONE', ko: '워드드론' }, desc: { en: 'A sentinel that orbits you with three shields.', ko: '세 방패로 너를 도는 파수 드론.' }, viz: { shape: 'satellite', color: '#22d3ee', orbit: 3, spin: 2 } },
  { id: 'emberdrake', rarity: 'epic', icon: '🔥', name: { en: 'EMBERDRAKE', ko: '엠버드레이크' }, desc: { en: 'A cinder-scaled wyrmlet breathing hot data.', ko: '뜨거운 데이터를 내뿜는 잿빛 비늘 새끼 용.' }, viz: { shape: 'flame', color: '#ff7b00', pulse: 1.5, trail: 1 } },
  { id: 'aurabloom', rarity: 'epic', icon: '🌸', name: { en: 'AURABLOOM', ko: '오라블룸' }, desc: { en: 'A flower of pure light that blooms as you fight.', ko: '싸울수록 피어나는 순수한 빛의 꽃.' }, viz: { shape: 'flower', color: '#f472b6', spin: 0.4, pulse: 1.2 } },
  // ---- mythic ----
  { id: 'starwhale', rarity: 'mythic', icon: '🐋', name: { en: 'STARWHALE', ko: '스타웨일' }, desc: { en: 'A leviathan of the deep net, small enough to keep. For now.', ko: '심층망의 리바이어던. 지금은 데리고 다닐 만큼 작다.' }, viz: { shape: 'whale', color: '#60a5fa', orbit: 6, pulse: 1 } },
  { id: 'chronodrake', rarity: 'mythic', icon: '⏳', name: { en: 'CHRONODRAKE', ko: '크로노드레이크' }, desc: { en: 'It ages backward. Remembers your future.', ko: '거꾸로 나이 먹는다. 너의 미래를 기억한다.' }, viz: { shape: 'serpent', color: '#e879f9', trail: 1, orbit: 4 } },
  { id: 'voidcat', rarity: 'mythic', icon: '🐈‍⬛', name: { en: 'VOIDCAT', ko: '보이드캣' }, desc: { en: 'A cat of pure absence. Purrs in negative space.', ko: '순수한 부재의 고양이. 음의 공간에서 그르렁댄다.' }, viz: { shape: 'blackhole', color: '#a855f7' } },
  { id: 'auroria', rarity: 'mythic', icon: '🌌', name: { en: 'AURORIA', ko: '오로리아' }, desc: { en: 'A living aurora, ribboning through the dark.', ko: '어둠 속을 리본처럼 흐르는 살아있는 오로라.' }, viz: { shape: 'aurora', color: '#5eead4', rainbow: 1 } },
  // ---- legendary ----
  { id: 'genesis_bloom', rarity: 'legendary', icon: '🌺', name: { en: 'GENESIS BLOOM', ko: '제네시스 블룸' }, desc: { en: 'The first flower to grow inside the Network. It remembers the world before the seal.', ko: '네트워크 안에서 처음 핀 꽃. 봉인 이전의 세계를 기억한다.' }, viz: { shape: 'flower', color: '#ffffff', spin: 0.3, pulse: 1.3, orbit: 8, rainbow: 1 } },
  { id: 'singularity', rarity: 'legendary', icon: '🕳', name: { en: 'SINGULARITY', ko: '싱귤래리티' }, desc: { en: 'A tame point of infinite density. Everything bends toward it — including you.', ko: '길들여진 무한 밀도의 점. 모든 것이 그것을 향해 휜다 — 너까지도.' }, viz: { shape: 'blackhole', color: '#ffffff', orbit: 10, spin: 3 } },
  // ---- ADMIN ONLY — never drops, never sold. Only the Administrator may equip. ----
  { id: 'admin_eye', rarity: 'admin', adminOnly: true, icon: '👁',
    name: { en: 'EYE OF THE OVERSEER', ko: '감시자의 눈' },
    desc: { en: 'The Administrator sees all. All sees the Administrator.', ko: '관리자는 모든 것을 본다. 모든 것이 관리자를 본다.' } },
  { id: 'admin_crown', rarity: 'admin', adminOnly: true, icon: '👑',
    name: { en: 'ROOT AUTHORITY', ko: '루트 권한' },
    desc: { en: 'A rotating golden sigil of absolute permission.', ko: '절대 권한을 상징하는 회전하는 황금 인장.' } },
];

// gacha filler (non-pet drops)
export const CAPSULE_FILLER = [
  { id: 'f_cr150', rarity: 'common', kind: 'credits', amount: 150, icon: '⬡', name: { en: '150 Coins', ko: '코인 150' } },
  { id: 'f_cr400', rarity: 'rare', kind: 'credits', amount: 400, icon: '⬡', name: { en: '400 Coins', ko: '코인 400' } },
  { id: 'f_rb2', rarity: 'rare', kind: 'rubies', amount: 2, icon: '◆', name: { en: '2 Rubies', ko: '루비 2' } },
  { id: 'f_cr1200', rarity: 'epic', kind: 'credits', amount: 1200, icon: '⬡', name: { en: '1,200 Coins', ko: '코인 1,200' } },
];

const RARITY_W = { common: 60, rare: 29, epic: 8, mythic: 2.5, legendary: 0.5 };
// GOLD JACKPOT banner: no commons, fat epic+ and a real legendary chance
const GOLD_W = { rare: 42, epic: 36, mythic: 16, legendary: 6 };
const REFUNDS = { common: 120, rare: 300, epic: 600, mythic: 1500, legendary: 4000 };
// duplicate pets convert to PET SHARDS ◈ — save them to buy the exact pet you want
export const SHARD_ON_DUP = { common: 2, rare: 5, epic: 14, mythic: 40, legendary: 120 };
// shards needed to directly exchange for a specific pet (the pity-proof path)
export const SHARD_COST = { common: 12, rare: 30, epic: 80, mythic: 220, legendary: 600 };
export const HARD_PITY = 80; // guaranteed legendary at least once every 80 pulls
export function petShardCost(rarity) { return SHARD_COST[rarity] || 30; }

// one pull → { kind:'pet'|'credits'|'rubies', item, dup?, refund?, shards? }
// opts: { forceRareUp, forceLegend, banner:'standard'|'gold' }
export function rollCapsule(ownedPetIds, opts = {}) {
  if (typeof opts === 'boolean') opts = { forceRareUp: opts }; // legacy signature
  const gold = opts.banner === 'gold';
  const W = gold ? GOLD_W : RARITY_W;
  const pool = [];
  for (const p of PETS) {
    if (p.adminOnly) continue;      // admin regalia never drops
    if (!W[p.rarity]) continue;     // gold banner excludes commons
    pool.push({ w: W[p.rarity], kind: 'pet', item: p, rarity: p.rarity });
  }
  if (!gold) for (const f of CAPSULE_FILLER) pool.push({ w: W[f.rarity] * 0.55, kind: f.kind, item: f, rarity: f.rarity });
  let filtered = pool;
  if (opts.forceLegend) filtered = pool.filter((e) => e.rarity === 'legendary');
  else if (opts.forceRareUp) filtered = pool.filter((e) => e.rarity !== 'common');
  if (!filtered.length) filtered = pool;
  let total = 0;
  for (const e of filtered) total += e.w;
  let r = Math.random() * total;
  let pick = filtered[filtered.length - 1];
  for (const e of filtered) { r -= e.w; if (r <= 0) { pick = e; break; } }
  if (pick.kind === 'pet' && ownedPetIds.includes(pick.item.id)) {
    return { kind: 'pet', item: pick.item, dup: true, refund: REFUNDS[pick.rarity] || 120, shards: SHARD_ON_DUP[pick.rarity] || 2 };
  }
  return { kind: pick.kind, item: pick.item };
}

// ---- data-driven renderer: draws a pet purely from its `viz` descriptor ----
// Keeps the roster large without a bespoke draw case per pet. Origin is (0,0);
// drawPet has already translated to the pet's floating position.
function drawGeneric(ctx, viz, time, facing = 0) {
  const spin = (viz.spin || 0) * time;
  const pulse = viz.pulse ? 1 + Math.sin(time * (2 + viz.pulse)) * 0.14 * viz.pulse : 1;
  let color = viz.color || '#00f0ff';
  if (viz.rainbow) color = `hsl(${(time * 90) % 360} 90% 66%)`;
  const glow = (b = 12) => { ctx.shadowColor = color; ctx.shadowBlur = b; };
  ctx.save();
  ctx.scale(pulse, pulse);
  glow();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  const poly = (n, r, rot = 0) => { ctx.beginPath(); for (let i = 0; i < n; i++) { const a = rot + (TAU * i) / n; i ? ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r) : ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); };
  switch (viz.shape) {
    case 'cube': ctx.save(); ctx.rotate(spin); ctx.fillRect(-6, -6, 12, 12); ctx.fillStyle = '#04121a'; ctx.fillRect(-2.5, -2.5, 5, 5); ctx.restore(); break;
    case 'orb': ctx.beginPath(); ctx.arc(0, 0, 6, 0, TAU); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.beginPath(); ctx.arc(-2, -2, 1.6, 0, TAU); ctx.fill(); break;
    case 'hex': ctx.save(); ctx.rotate(spin); ctx.lineWidth = 2.4; poly(viz.sides || 6, 7); ctx.fillStyle = 'rgba(5,10,20,0.7)'; ctx.fill(); ctx.strokeStyle = color; ctx.stroke(); ctx.restore(); break;
    case 'triangle': ctx.save(); ctx.rotate(spin); poly(3, 7, -Math.PI / 2); ctx.fill(); ctx.restore(); break;
    case 'star': { ctx.save(); ctx.rotate(spin); const n = (viz.sides || 5); ctx.beginPath(); for (let i = 0; i < n * 2; i++) { const a = (Math.PI * i) / n - Math.PI / 2; const r = i % 2 ? 3 : 8; i ? ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r) : ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); ctx.fill(); ctx.restore(); break; }
    case 'crystal': ctx.save(); ctx.rotate(spin); ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(5, 0); ctx.lineTo(0, 8); ctx.lineTo(-5, 0); ctx.closePath(); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(2.4, 0); ctx.lineTo(0, 8); ctx.closePath(); ctx.fill(); ctx.restore(); break;
    case 'ring': ctx.save(); ctx.rotate(spin); ctx.lineWidth = 2.4; ctx.setLineDash([5, 4]); ctx.beginPath(); ctx.arc(0, 0, 7, 0, TAU); ctx.stroke(); ctx.setLineDash([]); ctx.restore(); break;
    case 'droplet': ctx.beginPath(); ctx.moveTo(0, -8); ctx.bezierCurveTo(6, -1, 5, 7, 0, 7); ctx.bezierCurveTo(-5, 7, -6, -1, 0, -8); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.beginPath(); ctx.arc(-1.5, 2, 1.4, 0, TAU); ctx.fill(); break;
    case 'leaf': ctx.save(); ctx.rotate(spin + Math.sin(time * 2) * 0.2); ctx.beginPath(); ctx.ellipse(0, 0, 4, 8, 0, 0, TAU); ctx.fill(); ctx.strokeStyle = '#04121a'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(0, 7); ctx.stroke(); ctx.restore(); break;
    case 'snow': ctx.save(); ctx.rotate(spin); ctx.lineWidth = 1.6; for (let i = 0; i < 6; i++) { ctx.rotate(TAU / 6); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -8); ctx.moveTo(0, -5); ctx.lineTo(2.5, -7); ctx.moveTo(0, -5); ctx.lineTo(-2.5, -7); ctx.stroke(); } ctx.restore(); break;
    case 'fish': ctx.save(); ctx.rotate(facing); const wig = Math.sin(time * 10) * 0.4; ctx.beginPath(); ctx.ellipse(0, 0, 6, 3.4, 0, 0, TAU); ctx.fill(); ctx.beginPath(); ctx.moveTo(-5, 0); ctx.lineTo(-9, 3 + wig * 4); ctx.lineTo(-9, -3 + wig * 4); ctx.closePath(); ctx.fill(); ctx.fillStyle = '#04121a'; ctx.beginPath(); ctx.arc(3, -0.5, 1, 0, TAU); ctx.fill(); ctx.restore(); break;
    case 'bug': { ctx.save(); ctx.rotate(facing); const fl = Math.sin(time * 16) * 0.7; ctx.globalAlpha = 0.8; ctx.beginPath(); ctx.ellipse(0, -3, 5, 2.2 + fl, 0.5, 0, TAU); ctx.fill(); ctx.beginPath(); ctx.ellipse(0, 3, 5, 2.2 - fl, -0.5, 0, TAU); ctx.fill(); ctx.globalAlpha = 1; ctx.fillStyle = '#04121a'; ctx.fillRect(-1, -4, 2, 8); ctx.restore(); break; }
    case 'butterfly': { ctx.save(); ctx.rotate(facing); const fl = Math.sin(time * 11) * 0.8; ctx.beginPath(); ctx.ellipse(-3.5, 0, 4.5, 3 + fl, 0.4, 0, TAU); ctx.fill(); ctx.beginPath(); ctx.ellipse(3.5, 0, 4.5, 3 - fl, -0.4, 0, TAU); ctx.fill(); ctx.fillStyle = '#fff'; ctx.fillRect(-0.8, -4, 1.6, 8); ctx.restore(); break; }
    case 'comet': { ctx.save(); ctx.rotate(facing + Math.PI); const g = ctx.createLinearGradient(0, 0, 16, 0); g.addColorStop(0, color); g.addColorStop(1, 'transparent'); ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, -3); ctx.lineTo(16, 0); ctx.lineTo(0, 3); ctx.closePath(); ctx.fill(); ctx.fillStyle = color; ctx.beginPath(); ctx.arc(0, 0, 4, 0, TAU); ctx.fill(); ctx.restore(); break; }
    case 'jelly': { ctx.beginPath(); ctx.arc(0, -2, 6, Math.PI, 0); const w = time * 7; for (let i = 3; i >= -3; i--) { ctx.lineTo(i * 2, 4 + Math.sin(w + i) * 2); } ctx.closePath(); ctx.fill(); ctx.globalAlpha = 0.6; for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(i * 2.2, 3); ctx.lineTo(i * 2.2 + Math.sin(w + i) * 2, 10); ctx.lineWidth = 1.4; ctx.stroke(); } ctx.globalAlpha = 1; break; }
    case 'beacon': { const p = (time * (viz.pulse || 1.5)) % 1; ctx.globalAlpha = 1 - p; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 2 + p * 10, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1; ctx.beginPath(); ctx.arc(0, 0, 3.5, 0, TAU); ctx.fill(); break; }
    case 'bird': { ctx.save(); ctx.rotate(facing); const fl = Math.sin(time * 12) * 0.9; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(-7, fl * 4); ctx.quadraticCurveTo(0, -3, 0, 0); ctx.quadraticCurveTo(0, -3, 7, fl * 4); ctx.stroke(); ctx.restore(); break; }
    case 'kite': ctx.save(); ctx.rotate(facing); ctx.beginPath(); ctx.moveTo(8, 0); ctx.lineTo(-2, 6); ctx.lineTo(-6, 0); ctx.lineTo(-2, -6); ctx.closePath(); ctx.fill(); ctx.restore(); break;
    case 'lantern': ctx.beginPath(); ctx.ellipse(0, 0, 5, 7, 0, 0, TAU); ctx.fill(); ctx.strokeStyle = '#04121a'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(0, 7); ctx.stroke(); ctx.strokeStyle = color; ctx.beginPath(); ctx.moveTo(-4, -6); ctx.lineTo(4, -6); ctx.stroke(); break;
    case 'serpent': { ctx.save(); ctx.rotate(facing); ctx.lineWidth = 3.4; ctx.lineCap = 'round'; ctx.beginPath(); for (let i = 0; i <= 9; i++) { const bx = 8 - i * 2, by = Math.sin(time * 5 + i * 0.7) * 3; i ? ctx.lineTo(bx, by) : ctx.moveTo(bx, by); } ctx.stroke(); ctx.beginPath(); ctx.arc(8, Math.sin(time * 5) * 3, 2.4, 0, TAU); ctx.fill(); ctx.restore(); break; }
    case 'gear': { ctx.save(); ctx.rotate(spin); const n = 8; ctx.beginPath(); for (let i = 0; i < n * 2; i++) { const a = (Math.PI * i) / n; const r = i % 2 ? 8 : 5.5; i ? ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r) : ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); ctx.fill(); ctx.fillStyle = '#04121a'; ctx.beginPath(); ctx.arc(0, 0, 2.4, 0, TAU); ctx.fill(); ctx.restore(); break; }
    case 'moon': ctx.beginPath(); ctx.arc(0, 0, 7, 0, TAU); ctx.fill(); ctx.fillStyle = '#04121a'; ctx.beginPath(); ctx.arc(3, -1, 6, 0, TAU); ctx.fill(); break;
    case 'virus': { ctx.save(); ctx.rotate(spin); ctx.lineWidth = 1.8; for (let i = 0; i < 8; i++) { ctx.rotate(TAU / 8); ctx.beginPath(); ctx.moveTo(0, -4); ctx.lineTo(0, -9); ctx.stroke(); ctx.beginPath(); ctx.arc(0, -9, 1.4, 0, TAU); ctx.fill(); } ctx.beginPath(); ctx.arc(0, 0, 4.5, 0, TAU); ctx.fill(); ctx.restore(); break; }
    case 'eye': ctx.lineWidth = 1.8; ctx.beginPath(); ctx.ellipse(0, 0, 9, 5.4, 0, 0, TAU); ctx.stroke(); ctx.fillStyle = color; ctx.beginPath(); ctx.arc(Math.cos(facing) * 2.6, Math.sin(facing) * 1.4, 2.6, 0, TAU); ctx.fill(); ctx.fillStyle = '#04121a'; ctx.beginPath(); ctx.arc(Math.cos(facing) * 2.6, Math.sin(facing) * 1.4, 1.1, 0, TAU); ctx.fill(); break;
    case 'flame': { const fl = 1 + Math.sin(time * 12) * 0.12; ctx.save(); ctx.scale(1, fl); ctx.beginPath(); ctx.moveTo(0, -9); ctx.bezierCurveTo(6, -2, 4, 6, 0, 7); ctx.bezierCurveTo(-4, 6, -6, -2, 0, -9); ctx.fill(); ctx.fillStyle = '#fff7cc'; ctx.beginPath(); ctx.moveTo(0, -3); ctx.bezierCurveTo(2.5, 0, 1.6, 5, 0, 5.5); ctx.bezierCurveTo(-1.6, 5, -2.5, 0, 0, -3); ctx.fill(); ctx.restore(); break; }
    case 'flower': { ctx.save(); ctx.rotate(spin); const petals = 6; for (let i = 0; i < petals; i++) { ctx.rotate(TAU / petals); ctx.beginPath(); ctx.ellipse(0, -6, 2.6, 4.5, 0, 0, TAU); ctx.fill(); } ctx.fillStyle = '#fff7cc'; ctx.beginPath(); ctx.arc(0, 0, 2.6, 0, TAU); ctx.fill(); ctx.restore(); break; }
    case 'whale': { ctx.save(); ctx.rotate(facing); ctx.beginPath(); ctx.ellipse(0, 0, 9, 5, 0, 0, TAU); ctx.fill(); ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(-13, 4); ctx.lineTo(-13, -4); ctx.closePath(); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.beginPath(); ctx.ellipse(2, 2, 6, 2.5, 0, 0, Math.PI); ctx.fill(); ctx.restore(); break; }
    case 'blackhole': { ctx.save(); ctx.rotate(spin); ctx.lineWidth = 2.5; for (let r = 9; r >= 4; r -= 2.5) { ctx.globalAlpha = 0.4 + (9 - r) / 12; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke(); } ctx.globalAlpha = 1; ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(0, 0, 3, 0, TAU); ctx.fill(); ctx.restore(); break; }
    case 'aurora': { ctx.save(); ctx.lineWidth = 2.6; ctx.lineCap = 'round'; for (let b = 0; b < 3; b++) { ctx.globalAlpha = 0.5; ctx.strokeStyle = viz.rainbow ? `hsl(${(time * 90 + b * 90) % 360} 90% 66%)` : color; ctx.beginPath(); for (let i = -8; i <= 8; i++) { const x = i, y = Math.sin(time * 3 + i * 0.5 + b * 1.3) * 4 + b * 1.2 - 1; i === -8 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); } ctx.stroke(); } ctx.globalAlpha = 1; ctx.restore(); break; }
    case 'satellite': default: ctx.beginPath(); ctx.arc(0, 0, 4.5, 0, TAU); ctx.fill(); break;
  }
  // orbiters ring the pet — cheap way to signal rarity/power
  if (viz.orbit) {
    for (let i = 0; i < viz.orbit; i++) {
      const a = time * 2.2 + (i * TAU) / viz.orbit;
      const rr = 11;
      ctx.fillStyle = viz.rainbow ? `hsl(${(time * 120 + i * 60) % 360} 90% 70%)` : color;
      ctx.globalAlpha = 0.9;
      ctx.beginPath(); ctx.arc(Math.cos(a) * rr, Math.sin(a) * rr, 1.6, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

// ---- in-game companion rendering (procedural, no assets) ----
export function drawPet(ctx, pet, x, y, time, facing = 0) {
  const bob = Math.sin(time * 3.1) * 4;
  const px = x, py = y + bob;
  ctx.save();
  ctx.translate(px, py);
  const glow = (color, blur = 10) => { ctx.shadowColor = color; ctx.shadowBlur = blur; };
  switch (pet.id) {
    case 'bit': {
      glow('#00f0ff');
      ctx.fillStyle = '#00f0ff';
      ctx.save(); ctx.rotate(time * 1.4); ctx.fillRect(-5, -5, 10, 10); ctx.restore();
      ctx.fillStyle = '#04121a';
      ctx.save(); ctx.rotate(time * 1.4); ctx.fillRect(-2, -2, 4, 4); ctx.restore();
      break;
    }
    case 'orb': {
      const squash = 1 + Math.max(0, Math.sin(time * 6)) * 0.15;
      glow('#4aff8f');
      ctx.fillStyle = '#4aff8f';
      ctx.beginPath(); ctx.ellipse(0, 0, 6 * squash, 6 / squash, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath(); ctx.arc(-2, -2, 1.6, 0, TAU); ctx.fill();
      break;
    }
    case 'spark': {
      glow('#ffe94a', 14);
      ctx.fillStyle = '#ffe94a';
      ctx.save(); ctx.rotate(time * 2.2);
      for (let i = 0; i < 4; i++) { ctx.rotate(Math.PI / 2); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(2.4, -2.4); ctx.lineTo(0, -8); ctx.lineTo(-2.4, -2.4); ctx.closePath(); ctx.fill(); }
      ctx.restore();
      break;
    }
    case 'moth': {
      glow('#c0f0ff', 8);
      ctx.fillStyle = '#c0f0ff';
      const flap = Math.sin(time * 14) * 0.7;
      ctx.save(); ctx.rotate(facing);
      ctx.beginPath(); ctx.ellipse(-3, 0, 5, 2.4 + flap, 0.5, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.ellipse(3, 0, 5, 2.4 - flap, -0.5, 0, TAU); ctx.fill();
      ctx.fillStyle = '#eafcff'; ctx.fillRect(-1, -3, 2, 6);
      ctx.restore();
      break;
    }
    case 'ghost': {
      glow('#c084fc', 12);
      ctx.fillStyle = 'rgba(192,132,252,0.9)';
      ctx.beginPath();
      ctx.arc(0, -2, 6, Math.PI, 0);
      const wob = time * 8;
      ctx.lineTo(6, 5 + Math.sin(wob) * 1.2);
      for (let i = 2; i >= -2; i--) ctx.lineTo(i * 3, 5 + Math.sin(wob + i) * 1.8 - 1.5);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#1a0a2a';
      ctx.beginPath(); ctx.arc(-2, -2, 1.3, 0, TAU); ctx.arc(2, -2, 1.3, 0, TAU); ctx.fill();
      break;
    }
    case 'clover': {
      glow('#4aff8f', 10);
      ctx.fillStyle = '#4aff8f';
      ctx.save(); ctx.rotate(Math.sin(time * 1.7) * 0.25);
      for (let i = 0; i < 4; i++) { ctx.rotate(Math.PI / 2); ctx.beginPath(); ctx.ellipse(0, -4.2, 3, 4, 0, 0, TAU); ctx.fill(); }
      ctx.restore();
      break;
    }
    case 'heart': {
      const beat = 1 + Math.max(0, Math.sin(time * 5.4)) * 0.22;
      glow('#ff5e8a', 13);
      ctx.fillStyle = '#ff5e8a';
      ctx.save(); ctx.scale(beat, beat);
      ctx.beginPath();
      ctx.moveTo(0, 5);
      ctx.bezierCurveTo(-8, -2, -4, -8, 0, -3.5);
      ctx.bezierCurveTo(4, -8, 8, -2, 0, 5);
      ctx.fill(); ctx.restore();
      break;
    }
    case 'crown': {
      glow('#ffd75e', 14);
      ctx.fillStyle = '#ffd75e';
      ctx.save(); ctx.rotate(Math.sin(time * 1.2) * 0.15);
      ctx.beginPath();
      ctx.moveTo(-7, 4); ctx.lineTo(-7, -2); ctx.lineTo(-3.5, 1); ctx.lineTo(0, -5); ctx.lineTo(3.5, 1); ctx.lineTo(7, -2); ctx.lineTo(7, 4);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(0, -5.5, 1.4, 0, TAU); ctx.fill();
      ctx.restore();
      break;
    }
    case 'dragon': {
      glow('#ff7b00', 12);
      ctx.fillStyle = '#ff7b00';
      ctx.save(); ctx.rotate(facing + Math.sin(time * 2.4) * 0.2);
      // serpentine body
      ctx.beginPath();
      for (let i = 0; i <= 8; i++) {
        const bx = -i * 2.2, by = Math.sin(time * 5 + i * 0.8) * 2.5;
        if (i === 0) ctx.moveTo(bx, by); else ctx.lineTo(bx, by);
      }
      ctx.lineWidth = 4; ctx.strokeStyle = '#ff7b00'; ctx.lineCap = 'round'; ctx.stroke();
      // head
      ctx.beginPath(); ctx.moveTo(6, 0); ctx.lineTo(0, 3.2); ctx.lineTo(0, -3.2); ctx.closePath(); ctx.fill();
      // spark breath
      if (Math.sin(time * 3) > 0.7) { ctx.fillStyle = '#ffe94a'; ctx.beginPath(); ctx.arc(9 + Math.random() * 3, (Math.random() - 0.5) * 3, 1.4, 0, TAU); ctx.fill(); }
      ctx.restore();
      break;
    }
    case 'phoenix': {
      glow('#ffd75e', 16);
      const flap = Math.sin(time * 9) * 0.8;
      ctx.save(); ctx.rotate(facing);
      ctx.fillStyle = '#ffd75e';
      ctx.beginPath(); ctx.ellipse(-4, 0, 6.5, 2.6 + flap, 0.6, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.ellipse(4, 0, 6.5, 2.6 - flap, -0.6, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ff8c3a';
      ctx.beginPath(); ctx.moveTo(7, 0); ctx.lineTo(-2, 3); ctx.lineTo(-2, -3); ctx.closePath(); ctx.fill();
      // ember trail
      ctx.fillStyle = 'rgba(255,140,58,0.8)';
      for (let i = 1; i <= 3; i++) { ctx.beginPath(); ctx.arc(-6 - i * 4, Math.sin(time * 6 + i) * 3, 1.6 - i * 0.35, 0, TAU); ctx.fill(); }
      ctx.restore();
      break;
    }
    case 'zeroth_shard': {
      glow('#ffffff', 18);
      ctx.save(); ctx.rotate(time * 0.8);
      // white core diamond with prismatic orbiters
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(5, 0); ctx.lineTo(0, 7); ctx.lineTo(-5, 0); ctx.closePath(); ctx.fill();
      const cols = ['#ff3b5c', '#ffd75e', '#00f0ff'];
      for (let i = 0; i < 3; i++) {
        const a = time * 2.4 + (i * TAU) / 3;
        ctx.fillStyle = cols[i];
        ctx.beginPath(); ctx.arc(Math.cos(a) * 11, Math.sin(a) * 11, 1.8, 0, TAU); ctx.fill();
      }
      ctx.restore();
      break;
    }
    case 'admin_eye': {
      glow('#ffd75e', 16);
      ctx.save();
      ctx.strokeStyle = '#ffd75e'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.ellipse(0, 0, 9, 5.4, 0, 0, TAU); ctx.stroke();
      // iris tracks the ship
      ctx.fillStyle = '#ffd75e';
      ctx.beginPath(); ctx.arc(Math.cos(facing) * 2.6, Math.sin(facing) * 1.4, 2.6, 0, TAU); ctx.fill();
      ctx.fillStyle = '#0a0803';
      ctx.beginPath(); ctx.arc(Math.cos(facing) * 2.6, Math.sin(facing) * 1.4, 1.1, 0, TAU); ctx.fill();
      // lashes
      for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(i * 5, -5); ctx.lineTo(i * 6.5, -8); ctx.stroke(); }
      ctx.restore();
      break;
    }
    case 'admin_crown': {
      glow('#ffd75e', 18);
      ctx.save(); ctx.rotate(time * 1.6);
      ctx.fillStyle = '#ffd75e';
      ctx.beginPath();
      ctx.moveTo(-8, 5); ctx.lineTo(-8, -2); ctx.lineTo(-4, 1.5); ctx.lineTo(0, -6); ctx.lineTo(4, 1.5); ctx.lineTo(8, -2); ctx.lineTo(8, 5);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ff3b5c'; ctx.beginPath(); ctx.arc(0, -6.8, 1.6, 0, TAU); ctx.fill();
      ctx.fillStyle = '#00f0ff'; ctx.beginPath(); ctx.arc(-8, -2.8, 1.2, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ff2fd6'; ctx.beginPath(); ctx.arc(8, -2.8, 1.2, 0, TAU); ctx.fill();
      ctx.restore();
      break;
    }
    default: if (pet.viz) drawGeneric(ctx, pet.viz, time, facing); break;
  }
  ctx.restore();
}
