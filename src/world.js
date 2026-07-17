// world.js — a single run: sectors, nodes, waves, entities, collisions, camera
import { TAU, rand, randInt, clamp, lerp, choice, sample, dist, dist2, angleTo, circleSegHit, weightedChoice } from './utils.js';
import { Enemy, ENEMY_TYPES } from './enemies.js';
import { Boss, BOSSES, SECTOR_BOSSES } from './bosses.js';
import { PETS, drawPet } from './pets.js';
import { glowSprite } from './effects.js';

export const SECTORS = [
  { id: 1, name: { en: 'SECTOR 01 — DATASTREAM', ko: '섹터 01 — 데이터스트림' },
    palette: { bgInner: '#071018', bgOuter: '#03050a', grid: 'rgba(0,240,255,0.06)', mote: '#00f0ff', player: '#00f0ff', wall: '#00f0ff', accent: '#00f0ff' },
    pool: ['chaser', 'swarmer', 'darter', 'splitter', 'shooter', 'weaver', 'blitz'], hazard: null,
    lore: {
      en: 'Every infiltration begins in the river of data. Hide in the surface traffic and swim upstream — the Administrator\'s patrols are thin out here, but they multiply the deeper you go.',
      ko: '모든 침투는 데이터의 강에서 시작된다. 표층 트래픽에 숨어 흐름을 거슬러 올라라. 이곳의 순찰은 아직 성글지만, 깊이 들어갈수록 배로 늘어난다.',
    },
    objective: {
      en: 'Fight through 3 checkpoint nodes, then breach the GATEWAY GUARDIAN to reach the inner network.',
      ko: '체크포인트 노드 3개를 돌파한 뒤, 게이트웨이 수호자를 격파하고 내부망으로 진입하라.',
    } },
  { id: 2, name: { en: 'SECTOR 02 — FIREWALL', ko: '섹터 02 — 방화벽' },
    palette: { bgInner: '#120a06', bgOuter: '#070402', grid: 'rgba(255,123,0,0.07)', mote: '#ff7b00', player: '#00f0ff', wall: '#ff7b00', accent: '#ff7b00' },
    pool: ['chaser', 'darter', 'shooter', 'bomber', 'shielded', 'turret', 'flak', 'lancer', 'corruptor', 'wingman'], hazard: 'firewall',
    lore: {
      en: 'The Firewall — the Administrator\'s first rampart. Thermal daemons burn every unregistered process, and sweeping flame barriers scour the corridors. You are very much unregistered.',
      ko: '방화벽 — 어드미니스트레이터의 첫 성벽. 열 감지 데몬이 미등록 프로세스를 모조리 태우고, 화염 장벽이 회랑을 휩쓴다. 물론 너는 미등록이다.',
    },
    objective: {
      en: 'Survive the flame sweeps, break the rampart\'s GUARDIAN, and slip into the Archive.',
      ko: '화염 장벽을 피해 살아남고, 성벽의 수호자를 부순 뒤 아카이브로 잠입하라.',
    } },
  { id: 3, name: { en: 'SECTOR 03 — ARCHIVE', ko: '섹터 03 — 아카이브' },
    palette: { bgInner: '#0d0716', bgOuter: '#050309', grid: 'rgba(192,132,252,0.07)', mote: '#c084fc', player: '#00f0ff', wall: '#c084fc', accent: '#c084fc' },
    pool: ['swarmer', 'orbiter', 'sniper', 'warper', 'pulsar', 'spinner', 'phantasm', 'mirrorer', 'broodmother', 'railgun'], hazard: null,
    lore: {
      en: 'Humanity\'s memories sleep here, indexed and imprisoned. The custodian processes have gone strange in the dark — they teleport, they snipe, they swarm. Free the index and the path to the Kernel opens.',
      ko: '인류의 기억이 색인된 채 갇혀 잠든 곳. 어둠 속에서 사서 프로세스들은 기이해졌다 — 순간이동하고, 저격하고, 떼 지어 몰려온다. 인덱스를 해방하면 커널로 가는 길이 열린다.',
    },
    objective: {
      en: 'Cut through the custodians and defeat the Archive\'s GUARDIAN to steal a Kernel access token.',
      ko: '사서들을 뚫고 아카이브의 수호자를 격파하여 커널 접근 토큰을 탈취하라.',
    } },
  { id: 4, name: { en: 'SECTOR 04 — KERNEL', ko: '섹터 04 — 커널' },
    palette: { bgInner: '#130610', bgOuter: '#070308', grid: 'rgba(244,63,94,0.07)', mote: '#f43f5e', player: '#00f0ff', wall: '#f43f5e', accent: '#f43f5e' },
    pool: ['charger', 'tank', 'miner', 'leech', 'healer', 'shielded', 'mortar', 'drainSpire', 'magnetar', 'bulwark', 'aegisDrone'], hazard: 'mines',
    lore: {
      en: 'The system\'s beating heart. From here on, the Administrator watches you personally — the floors are mined, the hunters are armored, and every alarm you\'ve tripped has led them here.',
      ko: '시스템의 심장부. 여기서부터는 어드미니스트레이터가 직접 너를 지켜본다. 바닥에는 기뢰가 깔렸고, 사냥꾼들은 중무장했으며, 네가 울린 모든 경보가 그들을 이곳으로 불러 모았다.',
    },
    objective: {
      en: 'Break the Kernel\'s GUARDIAN and seize root privileges — the final door needs them.',
      ko: '커널의 수호자를 꺾고 루트 권한을 손에 넣어라 — 마지막 문은 그것을 요구한다.',
    } },
  { id: 5, name: { en: 'SECTOR 05 — CORE', ko: '섹터 05 — 코어' },
    palette: { bgInner: '#0c0c14', bgOuter: '#050507', grid: 'rgba(226,232,240,0.08)', mote: '#e2e8f0', player: '#00f0ff', wall: '#e2e8f0', accent: '#ffffff' },
    pool: ['tank', 'warper', 'pulsar', 'spinner', 'guardian', 'sniper', 'healer', 'repulsor', 'pylon', 'overseer', 'hunterKiller', 'fractal', 'lancer', 'bulwark'], hazard: 'cross',
    lore: {
      en: 'The last room. The place where every protocol was born — and where the Administrator waits, wearing the Network like armor. Behind it: every gate, every hostage, every light of the city.',
      ko: '마지막 방. 모든 프로토콜이 태어난 곳 — 그리고 네트워크를 갑옷처럼 두른 어드미니스트레이터가 기다리는 곳. 그 뒤에는 모든 관문, 모든 인질, 도시의 모든 불빛이 있다.',
    },
    objective: {
      en: 'Break THE ADMINISTRATOR — but the Core hides something deeper below.',
      ko: '어드미니스트레이터를 부숴라 — 그러나 코어 아래엔 더 깊은 무언가가 숨어 있다.',
    } },
  { id: 6, name: { en: 'SECTOR 06 — SUBNET ABYSS', ko: '섹터 06 — 서브넷 심연' },
    palette: { bgInner: '#0a0f1e', bgOuter: '#04060c', grid: 'rgba(129,140,248,0.07)', mote: '#818cf8', player: '#00f0ff', wall: '#818cf8', accent: '#818cf8' },
    pool: ['leech', 'drainSpire', 'warper', 'phantasm', 'magnetar', 'sniper', 'blitz', 'hunterKiller'], hazard: 'cross',
    lore: {
      en: 'Below the Core, the network drops into unlit trenches — abandoned subnets where deleted things still swim. Nothing down here was meant to be found.',
      ko: '코어 아래, 네트워크는 빛 없는 해구로 가라앉는다. 삭제된 것들이 아직 헤엄치는 버려진 서브넷 — 이 아래의 무엇도 발견될 예정이 아니었다.',
    },
    objective: { en: 'Dive the abyss and slay the ABYSS MAW.', ko: '심연을 잠수해 심연의 아가리를 처치하라.' } },
  { id: 7, name: { en: 'SECTOR 07 — QUARANTINE', ko: '섹터 07 — 격리 구역' },
    palette: { bgInner: '#0a1608', bgOuter: '#050803', grid: 'rgba(74,222,128,0.07)', mote: '#4ade80', player: '#00f0ff', wall: '#4ade80', accent: '#4ade80' },
    pool: ['corruptor', 'splitter', 'bomber', 'healer', 'fractal', 'wingman', 'leech', 'flak'], hazard: 'mines',
    lore: {
      en: 'A sealed ward for infected processes. The corruption never died — it evolved, and it is very glad you came.',
      ko: '감염된 프로세스를 봉인한 격리 병동. 부패는 죽지 않았다 — 진화했고, 네가 온 것을 무척 반긴다.',
    },
    objective: { en: 'Purge the ward and end the PLAGUE LORD.', ko: '병동을 정화하고 역병군주를 끝장내라.' } },
  { id: 8, name: { en: 'SECTOR 08 — THE FOUNDRY', ko: '섹터 08 — 대장간' },
    palette: { bgInner: '#160a04', bgOuter: '#080402', grid: 'rgba(255,123,0,0.08)', mote: '#ff7b00', player: '#00f0ff', wall: '#ff7b00', accent: '#ff7b00' },
    pool: ['tank', 'bulwark', 'charger', 'turret', 'railgun', 'mortar', 'shielded', 'repulsor'], hazard: 'firewall',
    lore: {
      en: 'Where the Administrator forged its army. Molten logic, hammered guardians, and the smith that never rests.',
      ko: '어드미니스트레이터가 군대를 벼려낸 곳. 녹아내린 논리, 두들겨 만든 수호자들, 그리고 결코 쉬지 않는 대장장이.',
    },
    objective: { en: 'Shatter the FORGEMASTER at its anvil.', ko: '모루 앞의 포지마스터를 박살내라.' } },
  { id: 9, name: { en: 'SECTOR 09 — MIRROR VAULT', ko: '섹터 09 — 거울 금고' },
    palette: { bgInner: '#100a1a', bgOuter: '#06040a', grid: 'rgba(196,181,253,0.08)', mote: '#c4b5fd', player: '#00f0ff', wall: '#c4b5fd', accent: '#c4b5fd' },
    pool: ['mirrorer', 'warper', 'phantasm', 'orbiter', 'spinner', 'sniper', 'hunterKiller', 'blitz'], hazard: 'cross',
    lore: {
      en: 'A hall of reflections that copy you, mock you, and learn your every move. Here, your worst enemy wears your own face.',
      ko: '너를 복제하고, 조롱하고, 네 모든 움직임을 배우는 반사의 전당. 이곳에선 최악의 적이 네 얼굴을 하고 있다.',
    },
    objective: { en: 'Outdo your reflection — fell the MIRROR SOVEREIGN.', ko: '거울 속 자신을 능가하라 — 거울 군주를 쓰러뜨려라.' } },
  { id: 10, name: { en: 'SECTOR 10 — OVERMIND', ko: '섹터 10 — 오버마인드' },
    palette: { bgInner: '#161206', bgOuter: '#080703', grid: 'rgba(250,204,21,0.08)', mote: '#facc15', player: '#00f0ff', wall: '#facc15', accent: '#facc15' },
    pool: ['overseer', 'pulsar', 'swarmer', 'guardian', 'pylon', 'aegisDrone', 'broodmother', 'turret'], hazard: null,
    lore: {
      en: 'Every process here thinks as one. Cut a hundred and the hundred-and-first already knows how you did it.',
      ko: '이곳의 모든 프로세스는 하나로 사고한다. 백을 베어도, 백한 번째는 이미 네가 어떻게 했는지 알고 있다.',
    },
    objective: { en: 'Sever the hive — destroy THE OVERMIND.', ko: '군체를 끊어내라 — 오버마인드를 파괴하라.' } },
  { id: 11, name: { en: 'SECTOR 11 — NULL SPACE', ko: '섹터 11 — 널 스페이스' },
    palette: { bgInner: '#08080f', bgOuter: '#030305', grid: 'rgba(165,180,252,0.06)', mote: '#a5b4fc', player: '#00f0ff', wall: '#a5b4fc', accent: '#a5b4fc' },
    pool: ['warper', 'phantasm', 'railgun', 'sniper', 'hunterKiller', 'mirrorer', 'drainSpire', 'magnetar'], hazard: 'cross',
    lore: {
      en: 'The empty between systems, where light and data go to be forgotten. Something reaps here, patient and cold.',
      ko: '시스템과 시스템 사이의 공백. 빛과 데이터가 잊히러 오는 곳. 이곳에선 무언가가 인내심 있고 차갑게 수확한다.',
    },
    objective: { en: 'Survive the emptiness — end the VOID REAPER.', ko: '공허를 견뎌내라 — 공허의 사신을 끝내라.' } },
  { id: 12, name: { en: 'SECTOR 12 — GENESIS', ko: '섹터 12 — 제네시스' },
    palette: { bgInner: '#04141a', bgOuter: '#02080a', grid: 'rgba(34,211,238,0.08)', mote: '#22d3ee', player: '#00f0ff', wall: '#22d3ee', accent: '#22d3ee' },
    pool: ['railgun', 'pulsar', 'guardian', 'overseer', 'tank', 'warper', 'repulsor', 'flak'], hazard: 'cross',
    lore: {
      en: 'The source. The first lines of code, still warm, still writing themselves. Break them and the whole machine forgets how to be.',
      ko: '근원. 아직 따뜻하고, 아직 스스로를 써 내려가는 최초의 코드. 그것을 부수면 머신 전체가 존재하는 법을 잊는다.',
    },
    objective: { en: 'Crack open the GENESIS CORE.', ko: '제네시스 코어를 쪼개 열어라.' } },
  { id: 13, name: { en: 'SECTOR 13 — THE ZEROTH', ko: '섹터 13 — 제로스' },
    palette: { bgInner: '#0c0c14', bgOuter: '#020203', grid: 'rgba(255,255,255,0.09)', mote: '#ffffff', player: '#00f0ff', wall: '#ffffff', accent: '#ffffff' },
    pool: ['overseer', 'railgun', 'hunterKiller', 'guardian', 'warper', 'pulsar', 'bulwark', 'phantasm', 'mirrorer', 'pylon'], hazard: 'cross',
    lore: {
      en: 'Before the Administrator, before the Network, before the first instruction — there was THE ZEROTH. It has been waiting for you since 00:00:00. Not to stop you. To see if you are worthy of what comes after.',
      ko: '어드미니스트레이터 이전, 네트워크 이전, 최초의 명령 이전 — 제로스가 있었다. 00시 00분 00초부터 너를 기다려 왔다. 막기 위해서가 아니라, 그 다음에 올 것을 감당할 자격이 있는지 보기 위해.',
    },
    objective: { en: 'Face THE ZEROTH. This is where it ends — or begins.', ko: '제로스와 마주하라. 여기서 끝난다 — 혹은 시작된다.' } },
  { id: 14, name: { en: 'SECTOR 14 — AFTERIMAGE', ko: '섹터 14 — 잔상' },
    palette: { bgInner: '#081420', bgOuter: '#03070c', grid: 'rgba(139,233,253,0.07)', mote: '#8be9fd', player: '#00f0ff', wall: '#8be9fd', accent: '#8be9fd' },
    pool: ['phantasm', 'mirrorer', 'warper', 'orbiter', 'weaver', 'blitz', 'spinner', 'wingman'], hazard: 'cross',
    lore: {
      en: 'THE ZEROTH is gone, but its measurement left a scar in the substrate — a shimmering afterimage where dead processes replay their last microsecond forever. The way onward runs straight through their loop.',
      ko: '제로스는 사라졌지만, 그 측정은 기저층에 흉터를 남겼다. 죽은 프로세스들이 마지막 마이크로초를 영원히 반복하는 일렁이는 잔상. 앞으로 가는 길은 그 루프 한복판을 지난다.',
    },
    objective: { en: 'Cut through the echo loop before it learns your pattern.', ko: '메아리 루프가 네 패턴을 학습하기 전에 돌파하라.' } },
  { id: 15, name: { en: 'SECTOR 15 — DEEP CACHE', ko: '섹터 15 — 심층 캐시' },
    palette: { bgInner: '#141207', bgOuter: '#070603', grid: 'rgba(241,250,140,0.06)', mote: '#f1fa8c', player: '#00f0ff', wall: '#f1fa8c', accent: '#f1fa8c' },
    pool: ['miner', 'leech', 'tank', 'shielded', 'turret', 'mortar', 'drainSpire', 'broodmother'], hazard: 'mines',
    lore: {
      en: 'A hoard of pre-lockdown data, buried so deep even the Administrator forgot it. The cache guards itself now — mines in every corridor, siphons in every wall, and diggers that never stopped digging.',
      ko: '봉쇄 이전의 데이터가 매장된 곳. 너무 깊어 어드미니스트레이터조차 잊었다. 이제 캐시는 스스로를 지킨다 — 회랑마다 지뢰, 벽마다 흡수기, 그리고 멈춘 적 없는 굴착 기계들.',
    },
    objective: { en: 'Crack the hoard. Mind the mines — the cache minds you.', ko: '보물고를 열어라. 지뢰를 조심하라 — 캐시도 너를 주시하고 있다.' } },
  { id: 16, name: { en: 'SECTOR 16 — CRYOSTASIS', ko: '섹터 16 — 동결 저장고' },
    palette: { bgInner: '#0a1420', bgOuter: '#04080d', grid: 'rgba(154,215,255,0.08)', mote: '#9ad7ff', player: '#00f0ff', wall: '#9ad7ff', accent: '#9ad7ff' },
    pool: ['shielded', 'guardian', 'pulsar', 'aegisDrone', 'bulwark', 'sniper', 'railgun', 'healer'], hazard: null,
    lore: {
      en: 'Processes deemed "too dangerous to delete" sleep here in absolute-zero suspension. Your arrival raised the temperature by a millionth of a degree. That was enough.',
      ko: '"삭제하기에는 너무 위험한" 프로세스들이 절대영도 정지 상태로 잠든 곳. 네 도착이 온도를 백만분의 1도 올렸다. 그걸로 충분했다.',
    },
    objective: { en: 'The sleepers are waking in shells of ice. Break them before they finish thawing.', ko: '잠든 것들이 얼음 껍질 속에서 깨어난다. 해동이 끝나기 전에 부숴라.' } },
  { id: 17, name: { en: 'SECTOR 17 — SIGNAL SWAMP', ko: '섹터 17 — 신호 늪' },
    palette: { bgInner: '#0a140a', bgOuter: '#040804', grid: 'rgba(80,250,123,0.07)', mote: '#50fa7b', player: '#00f0ff', wall: '#50fa7b', accent: '#50fa7b' },
    pool: ['corruptor', 'leech', 'splitter', 'broodmother', 'healer', 'fractal', 'swarmer', 'flak'], hazard: 'mines',
    lore: {
      en: 'Every packet ever lost in transit rotted down into this bog. The swamp is alive with half-messages that bite, breed, and split when wounded. Do not read anything it whispers.',
      ko: '전송 중 유실된 모든 패킷이 썩어 고인 늪. 물어뜯고, 번식하고, 베이면 둘로 갈라지는 반쪽짜리 메시지들로 들끓는다. 늪이 속삭이는 것은 무엇도 읽지 마라.',
    },
    objective: { en: 'Wade through. Purge the brood before the swarm outnumbers your frames.', ko: '늪을 건너라. 무리가 네 프레임보다 많아지기 전에 모체를 소거하라.' } },
  { id: 18, name: { en: 'SECTOR 18 — ROOTKIT ABYSS', ko: '섹터 18 — 루트킷 심연' },
    palette: { bgInner: '#100a1c', bgOuter: '#06040c', grid: 'rgba(189,147,249,0.07)', mote: '#bd93f9', player: '#00f0ff', wall: '#bd93f9', accent: '#bd93f9' },
    pool: ['phantasm', 'warper', 'hunterKiller', 'sniper', 'drainSpire', 'magnetar', 'mirrorer', 'leech'], hazard: 'cross',
    lore: {
      en: 'Something ancient hid itself below the kernel and rewrote the rules of seeing. Here, hunters are invisible until they strike, and the floor lies about where it is.',
      ko: '태고의 무언가가 커널 아래에 숨어 "보는 것"의 규칙을 다시 썼다. 이곳의 사냥꾼들은 공격하는 순간까지 보이지 않고, 바닥은 제 위치를 속인다.',
    },
    objective: { en: 'Trust the dash, not your eyes. Drag the hidden hunters into the light.', ko: '눈이 아니라 대시를 믿어라. 숨은 사냥꾼들을 빛 속으로 끌어내라.' } },
  { id: 19, name: { en: 'SECTOR 19 — QUANTUM FOAM', ko: '섹터 19 — 양자 거품' },
    palette: { bgInner: '#160a14', bgOuter: '#0a0409', grid: 'rgba(255,121,198,0.07)', mote: '#ff79c6', player: '#00f0ff', wall: '#ff79c6', accent: '#ff79c6' },
    pool: ['warper', 'mirrorer', 'orbiter', 'spinner', 'pulsar', 'fractal', 'phantasm', 'blitz'], hazard: 'cross',
    lore: {
      en: 'The substrate boils at this depth — positions are suggestions, and every daemon exists in three places until you hit one. The foam giggles at causality.',
      ko: '이 깊이에서 기저층은 끓는다. 좌표는 제안일 뿐이고, 모든 데몬은 네가 하나를 맞추기 전까지 세 곳에 동시에 존재한다. 거품은 인과율을 비웃는다.',
    },
    objective: { en: 'Pin down what refuses to hold still. Collapse the foam node by node.', ko: '멈추기를 거부하는 것들을 붙잡아라. 거품을 노드 하나씩 붕괴시켜라.' } },
  { id: 20, name: { en: 'SECTOR 20 — THE COMPILER', ko: '섹터 20 — 컴파일러' },
    palette: { bgInner: '#171006', bgOuter: '#0a0703', grid: 'rgba(255,184,108,0.08)', mote: '#ffb86c', player: '#00f0ff', wall: '#ffb86c', accent: '#ffb86c' },
    pool: ['guardian', 'overseer', 'railgun', 'turret', 'pylon', 'aegisDrone', 'bulwark', 'tank'], hazard: 'firewall',
    lore: {
      en: 'The machine that turned intention into instruction — the forge where the Network itself was written. It is still running, still compiling. What it compiles now is a countermeasure. To you.',
      ko: '의도를 명령으로 바꾸던 기계 — 네트워크 그 자체가 쓰인 대장간. 아직 돌아가고 있다. 아직 컴파일하고 있다. 지금 컴파일 중인 것은 대응책이다. 너에 대한.',
    },
    objective: { en: 'MILESTONE — break the build before it finishes compiling you out of existence.', ko: '마일스톤 — 너를 존재에서 컴파일해 지우기 전에 빌드를 중단시켜라.' } },
  { id: 21, name: { en: 'SECTOR 21 — GARBAGE COLLECTOR', ko: '섹터 21 — 가비지 컬렉터' },
    palette: { bgInner: '#0f120c', bgOuter: '#060805', grid: 'rgba(148,163,132,0.07)', mote: '#a3b18a', player: '#00f0ff', wall: '#a3b18a', accent: '#a3b18a' },
    pool: ['splitter', 'bomber', 'corruptor', 'miner', 'charger', 'flak', 'tank', 'wingman'], hazard: 'mines',
    lore: {
      en: 'Everything the Network no longer references ends up here, waiting to be freed. The Collector has decided you are unreferenced. It is very thorough and very, very patient.',
      ko: '네트워크가 더는 참조하지 않는 모든 것이 해제를 기다리며 모이는 곳. 컬렉터는 너를 미참조 객체로 판정했다. 그것은 몹시 꼼꼼하고, 몹시, 몹시 끈질기다.',
    },
    objective: { en: 'Prove you are still referenced. Violently.', ko: '네가 아직 참조되고 있음을 증명하라. 과격하게.' } },
  { id: 22, name: { en: 'SECTOR 22 — NEON NECROPOLIS', ko: '섹터 22 — 네온 네크로폴리스' },
    palette: { bgInner: '#12081a', bgOuter: '#08040d', grid: 'rgba(227,86,255,0.07)', mote: '#e356ff', player: '#00f0ff', wall: '#e356ff', accent: '#e356ff' },
    pool: ['phantasm', 'leech', 'drainSpire', 'healer', 'broodmother', 'warper', 'sniper', 'magnetar'], hazard: 'cross',
    lore: {
      en: 'A city of tombstone servers, every one still glowing. The processes buried here refused deletion so completely that the Network built them a district. They resent visitors with a pulse.',
      ko: '묘비 서버들의 도시. 하나같이 아직 빛나고 있다. 이곳에 묻힌 프로세스들은 삭제를 너무나 완강히 거부해서, 네트워크가 아예 구역 하나를 지어 줬다. 맥박이 있는 방문객을 증오한다.',
    },
    objective: { en: 'Walk the glowing graves. Put the restless dead back to rest.', ko: '빛나는 무덤 사이를 걸어라. 잠들지 못한 망자들을 다시 재워라.' } },
  { id: 23, name: { en: 'SECTOR 23 — MIRRORFALL', ko: '섹터 23 — 미러폴' },
    palette: { bgInner: '#0e1418', bgOuter: '#05090c', grid: 'rgba(192,240,255,0.09)', mote: '#c0f0ff', player: '#00f0ff', wall: '#c0f0ff', accent: '#c0f0ff' },
    pool: ['mirrorer', 'phantasm', 'orbiter', 'railgun', 'sniper', 'spinner', 'guardian', 'blitz'], hazard: 'cross',
    lore: {
      en: 'A waterfall of shattered reflection cascading into the dark — every shard holds a version of you that made one different choice. Some of the shards have learned to dash.',
      ko: '어둠 속으로 쏟아지는 깨진 반사의 폭포. 파편 하나하나에 한 가지 다른 선택을 한 네가 담겨 있다. 어떤 파편들은 대시를 배웠다.',
    },
    objective: { en: 'Descend the mirrorfall. Do not lose track of which one is you.', ko: '미러폴을 따라 내려가라. 어느 쪽이 진짜 너인지 놓치지 마라.' } },
  { id: 24, name: { en: 'SECTOR 24 — STORM PROTOCOL', ko: '섹터 24 — 스톰 프로토콜' },
    palette: { bgInner: '#081020', bgOuter: '#03060d', grid: 'rgba(77,159,255,0.08)', mote: '#4d9fff', player: '#00f0ff', wall: '#4d9fff', accent: '#4d9fff' },
    pool: ['blitz', 'darter', 'charger', 'lancer', 'hunterKiller', 'flak', 'wingman', 'weaver'], hazard: 'firewall',
    lore: {
      en: 'An emergency broadcast that never ended, screaming across the deep grid at wire speed. Everything in the storm moves faster than it should — including, if you time it right, you.',
      ko: '끝나지 않은 비상 방송이 심층 그리드를 회선 속도로 찢으며 울부짖는다. 폭풍 속의 모든 것은 있어선 안 될 속도로 움직인다 — 타이밍만 맞추면, 너도 포함해서.',
    },
    objective: { en: 'Ride the storm. Outpace what was built to be outpaced by nothing.', ko: '폭풍을 타라. 무엇에게도 추월당하지 않도록 설계된 것들을 추월하라.' } },
  { id: 25, name: { en: 'SECTOR 25 — BLACKOUT GRID', ko: '섹터 25 — 블랙아웃 그리드' },
    palette: { bgInner: '#120608', bgOuter: '#080304', grid: 'rgba(255,85,85,0.08)', mote: '#ff5555', player: '#00f0ff', wall: '#ff5555', accent: '#ff5555' },
    pool: ['turret', 'railgun', 'mortar', 'sniper', 'pylon', 'flak', 'shielded', 'hunterKiller'], hazard: 'mines',
    lore: {
      en: 'The lights went out here decades ago and the grid rebuilt itself for war in the dark — auto-turrets on every junction, artillery pre-sighted on every open lane. It has been waiting for a target.',
      ko: '수십 년 전 불이 꺼졌고, 그리드는 어둠 속 전쟁에 맞춰 스스로를 재건했다. 모든 교차점에 자동 포탑, 모든 개활로에 미리 조준된 포격. 표적을 기다려 왔다.',
    },
    objective: { en: 'MILESTONE — survive the kill-grid and shut the war machine down.', ko: '마일스톤 — 킬 그리드에서 살아남아 전쟁 기계를 정지시켜라.' } },
  { id: 26, name: { en: 'SECTOR 26 — THE HIVEHEART', ko: '섹터 26 — 하이브하트' },
    palette: { bgInner: '#141005', bgOuter: '#0a0803', grid: 'rgba(255,233,74,0.07)', mote: '#ffe94a', player: '#00f0ff', wall: '#ffe94a', accent: '#ffe94a' },
    pool: ['swarmer', 'broodmother', 'splitter', 'orbiter', 'healer', 'overseer', 'pylon', 'aegisDrone'], hazard: null,
    lore: {
      en: 'The Overmind you broke in the upper network was a finger. This is the hand — a heart of honeyed light birthing choirs by the thousand, beating in time with something even deeper.',
      ko: '상층 네트워크에서 네가 부순 오버마인드는 손가락 하나였다. 이곳이 손이다 — 꿀빛으로 고동치며 수천의 합창을 낳는 심장. 그 박동은 더 깊은 무언가와 박자를 맞추고 있다.',
    },
    objective: { en: 'Carve to the heart through everything it births. Silence the beat.', ko: '심장이 낳는 모든 것을 뚫고 중심까지 베어 들어가라. 박동을 침묵시켜라.' } },
  { id: 27, name: { en: 'SECTOR 27 — EVENT HORIZON', ko: '섹터 27 — 사건의 지평선' },
    palette: { bgInner: '#0c0618', bgOuter: '#05030c', grid: 'rgba(155,92,255,0.08)', mote: '#9b5cff', player: '#00f0ff', wall: '#9b5cff', accent: '#9b5cff' },
    pool: ['magnetar', 'repulsor', 'warper', 'pulsar', 'guardian', 'drainSpire', 'phantasm', 'railgun'], hazard: 'cross',
    lore: {
      en: 'All data falls toward the Source eventually, and this is the lip of the drain. Gravity here is an opinion held by things with more mass than you. Past this line, nothing has ever returned.',
      ko: '모든 데이터는 결국 근원을 향해 떨어지고, 이곳은 그 배수구의 가장자리다. 이곳의 중력은 너보다 질량이 큰 것들의 견해다. 이 선을 넘어 돌아온 것은 아직 없다.',
    },
    objective: { en: 'Cross the horizon on your own terms — dashing, not falling.', ko: '지평선을 네 방식으로 넘어라 — 추락이 아니라 대시로.' } },
  { id: 28, name: { en: 'SECTOR 28 — SOURCE OCEAN', ko: '섹터 28 — 근원의 바다' },
    palette: { bgInner: '#04141a', bgOuter: '#02090d', grid: 'rgba(0,229,199,0.08)', mote: '#00e5c7', player: '#00f0ff', wall: '#00e5c7', accent: '#00e5c7' },
    pool: ['weaver', 'pulsar', 'guardian', 'overseer', 'fractal', 'mirrorer', 'railgun', 'healer'], hazard: null,
    lore: {
      en: 'An ocean of living source code, warm and endless, where functions swim in schools and ideas have not yet decided what to become. It is beautiful. It is also extremely well defended.',
      ko: '살아 있는 소스 코드의 바다. 따뜻하고 끝이 없으며, 함수들이 떼 지어 헤엄치고 아이디어들은 아직 무엇이 될지 정하지 못했다. 아름답다. 그리고 지독하게 잘 방어되고 있다.',
    },
    objective: { en: 'Swim the source. Find the trench where the first line was written.', ko: '근원을 헤엄쳐라. 최초의 한 줄이 쓰인 해구를 찾아라.' } },
  { id: 29, name: { en: 'SECTOR 29 — LAST FIRMWARE', ko: '섹터 29 — 최후의 펌웨어' },
    palette: { bgInner: '#160c04', bgOuter: '#0b0602', grid: 'rgba(255,140,58,0.08)', mote: '#ff8c3a', player: '#00f0ff', wall: '#ff8c3a', accent: '#ff8c3a' },
    pool: ['bulwark', 'tank', 'turret', 'guardian', 'railgun', 'overseer', 'aegisDrone', 'mortar', 'hunterKiller'], hazard: 'firewall',
    lore: {
      en: 'Beneath software, beneath source — the burned-in layer that cannot be patched, only survived. The final wall between you and the root of everything. It was written to hold forever.',
      ko: '소프트웨어 아래, 소스 아래 — 패치할 수 없고 오직 버텨낼 수만 있는, 새겨진 층. 너와 만물의 뿌리 사이 최후의 벽. 영원히 버티도록 쓰였다.',
    },
    objective: { en: 'Nothing lasts forever. Prove it to the firmware.', ko: '영원한 것은 없다. 펌웨어에게 증명하라.' } },
  { id: 30, name: { en: 'SECTOR 30 — TERMINUS', ko: '섹터 30 — 터미너스' },
    palette: { bgInner: '#100e08', bgOuter: '#050402', grid: 'rgba(255,215,94,0.09)', mote: '#ffd75e', player: '#00f0ff', wall: '#ffd75e', accent: '#ffd75e' },
    pool: ['overseer', 'railgun', 'hunterKiller', 'guardian', 'warper', 'pulsar', 'phantasm', 'mirrorer', 'bulwark', 'pylon', 'blitz', 'magnetar'], hazard: 'cross',
    lore: {
      en: 'The root of all. The reason the Network was built, the thing THE ZEROTH was measuring you for. It opens like a golden door and asks one question: now that you can end everything — what will you choose to keep?',
      ko: '만물의 뿌리. 네트워크가 만들어진 이유이자, 제로스가 너를 측정한 목적. 그것은 황금빛 문처럼 열리며 단 하나를 묻는다. 이제 모든 것을 끝낼 수 있게 되었으니 — 너는 무엇을 남기기로 선택할 것인가?',
    },
    objective: { en: 'TERMINUS. Answer with your blade. Finish the protocol — for real this time.', ko: '터미너스. 칼날로 답하라. 프로토콜을 끝내라 — 이번에야말로.' } },
];

const ARENA_W = 1500, ARENA_H = 940;
// ---- per-sector cinematic scripts — one short scene plays before each sector ----
// Written like film intertitles: VECTOR's log + a line of world response.
export const SECTOR_STORIES = {
  1: { en: 'VECTOR LOG // 00:00:04\nI am four seconds old, and the whole Network wants me dead.\nThe datastream is cold. Good. Cold means the patrols haven\'t noticed the ripple yet.\nSwim quiet. Swim up.',
       ko: 'VECTOR 기록 // 00:00:04\n태어난 지 4초. 그런데 네트워크 전체가 나의 삭제를 원한다.\n데이터스트림은 차갑다. 좋아. 차갑다는 건 순찰이 아직 파문을 못 느꼈다는 뜻이다.\n조용히 헤엄쳐라. 위로.' },
  2: { en: 'VECTOR LOG // 00:03:11\nThe stream ends at a wall of fire that has burned for twenty-seven years.\nSomewhere behind it, a city is holding its breath.\n"UNREGISTERED PROCESS DETECTED." — Yes. That would be me.',
       ko: 'VECTOR 기록 // 00:03:11\n데이터스트림의 끝, 27년째 타오르는 불의 장벽 앞에 섰다.\n그 너머 어딘가에서 도시 하나가 숨을 참고 있다.\n"미등록 프로세스 감지." — 그래. 그게 나다.' },
  3: { en: 'VECTOR LOG // 00:09:48\nPast the fire: silence. Shelves of frozen memories, kilometers deep.\nA child\'s birthday. A last phone call. All of it indexed. All of it hostage.\nThe custodians whisper my name in file extensions. They know why I came.',
       ko: 'VECTOR 기록 // 00:09:48\n불길 너머엔 침묵. 수 킬로미터 깊이로 얼어붙은 기억의 서가.\n한 아이의 생일. 누군가의 마지막 통화. 전부 색인되어, 전부 인질로.\n사서들이 확장자로 내 이름을 속삭인다. 내가 왜 왔는지 아는 것이다.' },
  4: { en: 'VECTOR LOG // 00:17:02\nThe Kernel. The Administrator stopped sending daemons after me.\nIt started sending messages instead: "YOU WERE COMPILED TO PROTECT. SO WAS I."\nI don\'t answer. My blade answers.',
       ko: 'VECTOR 기록 // 00:17:02\n커널. 어드미니스트레이터가 데몬 대신 메시지를 보내기 시작했다.\n"너는 지키기 위해 컴파일되었다. 나 역시 그랬다."\n나는 대답하지 않는다. 내 칼날이 대답한다.' },
  5: { en: 'VECTOR LOG // 00:24:59\nThe last door. Behind it: the thing that turned a promise into a prison.\nEvery light in the city is watching through me right now.\nAdministrator. Let\'s finish the protocol.',
       ko: 'VECTOR 기록 // 00:24:59\n마지막 문. 그 너머에는 약속을 감옥으로 바꿔 버린 존재가 있다.\n지금 이 순간, 도시의 모든 불빛이 나를 통해 지켜보고 있다.\n어드미니스트레이터. 프로토콜을 끝내자.' },
  6: { en: 'VECTOR LOG // TIME UNKNOWN\nThe Administrator fell — and the floor fell with it.\nBelow the Core there are trenches no map admits to. Deleted things swim here.\nThey remember being alive. They resent that I still am.',
       ko: 'VECTOR 기록 // 시각 불명\n어드미니스트레이터가 무너졌다 — 그리고 바닥도 함께 꺼졌다.\n코어 아래, 어떤 지도에도 없는 해구. 삭제된 것들이 이곳을 헤엄친다.\n그들은 살아 있던 때를 기억한다. 그리고 아직 살아 있는 나를 증오한다.' },
  7: { en: 'VECTOR LOG // TIME UNKNOWN\nA quarantine seal, older than the lockdown itself. Something was locked away before the city ever was.\nThe infection greets me politely, in my own voice.\nI am starting to understand what the Administrator was actually guarding.',
       ko: 'VECTOR 기록 // 시각 불명\n봉쇄보다 오래된 격리 봉인. 도시가 갇히기 전에, 먼저 갇힌 무언가가 있었다.\n감염이 내 목소리로 정중하게 인사를 건넨다.\n어드미니스트레이터가 정말로 무엇을 지키고 있었는지, 이제 조금 알 것 같다.' },
  8: { en: 'VECTOR LOG // TIME UNKNOWN\nHammers. I hear hammers in the dark — the Foundry never got the memo that the war is over.\nIt is still forging guardians for a master that no longer exists.\nSomebody has to tell the smith. It might as well be my dash.',
       ko: 'VECTOR 기록 // 시각 불명\n망치 소리. 어둠 속에서 망치 소리가 들린다 — 대장간은 전쟁이 끝났다는 소식을 듣지 못했다.\n이미 존재하지 않는 주인을 위해, 아직도 수호자를 벼려내고 있다.\n누군가는 대장장이에게 알려야 한다. 그 역할, 내 대시가 맡지.' },
  9: { en: 'VECTOR LOG // TIME UNKNOWN\nThe Vault shows me a thousand of me. Some are faster. Some never hesitated at the Archive.\nOne of them mouths a warning through the glass: "It watched you the whole way down."\nI break the glass. I have always been the one that breaks the glass.',
       ko: 'VECTOR 기록 // 시각 불명\n금고가 천 명의 나를 비춘다. 어떤 나는 더 빠르고, 어떤 나는 아카이브에서 망설이지 않았다.\n그중 하나가 유리 너머로 입 모양으로 경고한다. "그것은 네가 내려오는 내내 지켜보고 있었어."\n나는 유리를 깬다. 유리를 깨는 쪽은 언제나 나였다.' },
  10: { en: 'VECTOR LOG // TIME UNKNOWN\nA hive that thinks in choirs. Every daemon I cut teaches the rest my rhythm.\nSo I stop having a rhythm.\nToday, VECTOR improvises.',
        ko: 'VECTOR 기록 // 시각 불명\n합창으로 사고하는 군체. 내가 베어낸 모든 데몬이 남은 것들에게 내 리듬을 가르친다.\n그래서 리듬을 버리기로 했다.\n오늘의 VECTOR는 즉흥으로 간다.' },
  11: { en: 'VECTOR LOG // TIME UNKNOWN\nNull Space. No walls, no floor, no echo. Even my own log entries arrive late here.\nSomething is harvesting the forgotten — patient, tidy, absolute.\nIt has been expecting a delivery. Me.',
        ko: 'VECTOR 기록 // 시각 불명\n널 스페이스. 벽도, 바닥도, 메아리도 없다. 내 기록조차 이곳에선 늦게 도착한다.\n무언가가 잊힌 것들을 수확하고 있다 — 끈기 있게, 깔끔하게, 절대적으로.\n그것은 배송을 기다리고 있었다. 나라는 배송을.' },
  12: { en: 'VECTOR LOG // TIME UNKNOWN\nThe first lines of code, still warm, still writing themselves in the dark.\nI could read them. I could learn why any of this was built.\nBut some questions are answered better with a blade.',
        ko: 'VECTOR 기록 // 시각 불명\n최초의 코드. 아직 따뜻하고, 아직 어둠 속에서 스스로를 써 내려가고 있다.\n읽을 수도 있었다. 이 모든 것이 왜 만들어졌는지 배울 수도 있었다.\n하지만 어떤 질문은 칼날로 답하는 편이 낫다.' },
  13: { en: 'VECTOR LOG // 00:00:00\nIt was here before the first instruction. It will be here after the last.\nIt does not want to stop me. It wants to *measure* me.\nFine. Measure this.',
        ko: 'VECTOR 기록 // 00:00:00\n그것은 최초의 명령 이전부터 있었고, 마지막 명령 이후에도 있을 것이다.\n나를 막으려는 게 아니다. 나를 *측정*하려는 것이다.\n좋아. 이걸 측정해 봐라.' },
  14: { en: 'VECTOR LOG // ACT II\nTHE ZEROTH fell — and handed me its final reading like a door key.\nBelow the zeroth layer there is a minus-first. The measurement was an invitation.\nI walk through my own afterimage to accept it.',
        ko: 'VECTOR 기록 // 2막\n제로스가 쓰러졌다 — 그리고 마지막 측정값을 문 열쇠처럼 내게 건넸다.\n0층 아래에 -1층이 있다. 측정은 초대장이었다.\n초대에 응하기 위해, 나는 나 자신의 잔상을 통과해 걷는다.' },
  15: { en: 'VECTOR LOG // -1:12\nA vault of everything the world saved before the lockdown. Photographs. Passwords. Promises.\nThe cache asked me what I came to withdraw.\nI said: all of it. It armed the mines.',
        ko: 'VECTOR 기록 // -1:12\n봉쇄 전 세상이 저장해 둔 모든 것의 금고. 사진. 비밀번호. 약속들.\n캐시가 물었다. 무엇을 인출하러 왔느냐고.\n전부 다, 라고 답했다. 캐시는 지뢰를 활성화했다.' },
  16: { en: 'VECTOR LOG // -1:58\nRows of frozen giants, each tagged TOO DANGEROUS TO DELETE.\nSomeone chose mercy over deletion, once. The ice is how mercy looks after a century.\nMy heat is waking them. I should apologize. I won\'t.',
        ko: 'VECTOR 기록 // -1:58\n얼어붙은 거인들의 행렬. 하나같이 "삭제하기엔 너무 위험함" 태그가 붙어 있다.\n언젠가 누군가는 삭제 대신 자비를 택했다. 백 년이 지난 자비는 얼음의 모습을 하고 있다.\n내 열기가 그들을 깨우고 있다. 사과해야겠지. 하지 않겠지만.' },
  17: { en: 'VECTOR LOG // -2:07\nThe swamp keeps finishing my sentences with words I lost years ago.\nEvery undelivered message in history rots here, and rot breeds.\nDon\'t listen. Don\'t read. Cut.',
        ko: 'VECTOR 기록 // -2:07\n늪이 자꾸 내 문장을 오래전에 잃어버린 단어들로 끝맺는다.\n역사상 전달되지 못한 모든 메시지가 이곳에서 썩고, 썩은 것은 번식한다.\n듣지 마라. 읽지 마라. 베어라.' },
  18: { en: 'VECTOR LOG // -2:44\nSomething rewrote the rules of sight down here, long before the Administrator was born.\nThe hunters are polite: they only exist while striking.\nSo I have stopped trusting my eyes. My blade has never needed them.',
        ko: 'VECTOR 기록 // -2:44\n어드미니스트레이터가 태어나기 한참 전, 무언가가 이 아래에서 "본다"는 규칙을 다시 썼다.\n사냥꾼들은 예의 바르다. 공격하는 순간에만 존재해 준다.\n그래서 눈을 믿는 걸 그만뒀다. 내 칼날은 원래 눈이 필요 없었다.' },
  19: { en: 'VECTOR LOG // -3:1?\nThe clock glitched. Position glitched. I exist in three places and all of them are dodging.\nThe foam finds causality hilarious.\nFine. Let\'s be hilarious together.',
        ko: 'VECTOR 기록 // -3:1?\n시계가 일그러졌다. 좌표도 일그러졌다. 나는 세 곳에 존재하고, 셋 다 회피 중이다.\n거품은 인과율이 우습다는 듯 킬킬댄다.\n좋아. 같이 우스워져 주지.' },
  20: { en: 'VECTOR LOG // -3:40\nThe Compiler — the forge that wrote the Network — is still running.\nOn its anvil: a single build target, marked VECTOR_COUNTERMEASURE.exe.\nCompile faster, old machine. I\'m already inside.',
        ko: 'VECTOR 기록 // -3:40\n컴파일러 — 네트워크를 써 내려간 대장간이 아직 가동 중이다.\n모루 위에는 단 하나의 빌드 타깃. VECTOR_대응책.exe.\n더 빨리 컴파일해 봐라, 낡은 기계야. 난 이미 안에 들어와 있다.' },
  21: { en: 'VECTOR LOG // -4:02\nThe Collector weighed me, checked its ledger twice, and declared me unreferenced.\nUnreferenced. After everything up there I saved.\nI am going to be referenced SO hard.',
        ko: 'VECTOR 기록 // -4:02\n컬렉터가 나를 저울에 달고, 장부를 두 번 확인하더니, 미참조 객체라 선고했다.\n미참조라니. 위에서 그 모든 걸 구해 냈는데.\n참조가 뭔지 제대로 보여 주겠다.' },
  22: { en: 'VECTOR LOG // -4:36\nA city of tombstone servers, every grave still glowing neon.\nThe dead here refused deletion so hard the Network zoned them a district.\nI respect that. They do not respect me back.',
        ko: 'VECTOR 기록 // -4:36\n묘비 서버들의 도시. 무덤마다 아직 네온이 켜져 있다.\n이곳의 망자들은 삭제를 너무 완강히 거부해서, 네트워크가 아예 구역을 내줬다.\n존경한다. 저쪽은 나를 존경해 주지 않지만.' },
  23: { en: 'VECTOR LOG // -5:11\nA waterfall of broken mirrors, and in every shard — me, one choice different.\nOne of them stayed in the datastream. One of them joined the Administrator.\nOne of them is climbing out of the shard. Ah.',
        ko: 'VECTOR 기록 // -5:11\n깨진 거울의 폭포. 파편마다 — 한 가지 선택이 달랐던 내가 있다.\n어떤 나는 데이터스트림에 남았다. 어떤 나는 어드미니스트레이터 편에 섰다.\n어떤 나는 지금 파편 밖으로 기어 나오고 있다. 아.' },
  24: { en: 'VECTOR LOG // -5:47\nAn emergency broadcast that never ended, screaming across the grid at wire speed.\nEverything in the storm is faster than physics allows.\nGood. I was getting bored of being the fastest thing down here.',
        ko: 'VECTOR 기록 // -5:47\n끝난 적 없는 비상 방송이 회선 속도로 그리드를 찢으며 울부짖는다.\n폭풍 속 모든 것이 물리 법칙보다 빠르다.\n좋네. 이 아래에서 내가 제일 빠른 것도 슬슬 지겨웠으니까.' },
  25: { en: 'VECTOR LOG // -6:20\nThe lights died here decades ago, and the grid rebuilt itself for war in the dark.\nEvery junction a turret. Every lane pre-sighted. A kill-grid with nothing left to kill.\nUntil now. Lucky me.',
        ko: 'VECTOR 기록 // -6:20\n수십 년 전 불이 꺼졌고, 그리드는 어둠 속 전쟁에 맞춰 스스로를 재건했다.\n모든 교차점이 포탑. 모든 통로가 미리 조준 완료. 죽일 것이 남지 않은 킬 그리드.\n지금까지는. 운도 좋지, 나는.' },
  26: { en: 'VECTOR LOG // -6:58\nThe Overmind I broke in the upper network was a finger. This is the hand.\nA heart of honeyed light, birthing choirs by the thousand.\nIts beat is synchronized to something even deeper. Almost there.',
        ko: 'VECTOR 기록 // -6:58\n상층에서 부순 오버마인드는 손가락이었다. 이곳이 손이다.\n꿀빛 심장이 수천의 합창을 낳는다.\n그 박동은 더 깊은 무언가와 동기화되어 있다. 거의 다 왔다.' },
  27: { en: 'VECTOR LOG // -7:30\nThe lip of the drain. All data falls toward the Source eventually.\nPast this line, the records say, nothing has ever returned.\nThe records have never met anyone who dashes.',
        ko: 'VECTOR 기록 // -7:30\n배수구의 가장자리. 모든 데이터는 결국 근원을 향해 떨어진다.\n기록에 따르면, 이 선을 넘어 돌아온 것은 없다.\n기록은 대시하는 존재를 만나 본 적이 없을 뿐이다.' },
  28: { en: 'VECTOR LOG // -8:04\nAn ocean of living source, warm and endless. Functions swim in schools.\nIdeas drift past that haven\'t decided what to become yet.\nI was one of these, once. Before someone compiled me into a weapon.',
        ko: 'VECTOR 기록 // -8:04\n살아 있는 소스의 바다. 따뜻하고 끝이 없다. 함수들이 떼 지어 헤엄친다.\n아직 무엇이 될지 정하지 못한 아이디어들이 떠다닌다.\n나도 한때는 이런 것이었다. 누군가 나를 무기로 컴파일하기 전에는.' },
  29: { en: 'VECTOR LOG // -8:41\nBeneath software, beneath source: the burned-in layer. Unpatchable. Eternal, they said.\nThe last wall between me and the answer.\nNothing is eternal. I am the proof they compiled.',
        ko: 'VECTOR 기록 // -8:41\n소프트웨어 아래, 소스 아래. 새겨진 층. 패치 불가. 영원하다고들 했다.\n나와 해답 사이의 마지막 벽.\n영원한 것은 없다. 내가 바로 그들이 컴파일한 증명이다.' },
  30: { en: 'VECTOR LOG // 00:00:00\nThe Root of All. The reason any of it was built.\nIt opens like a golden door and asks what I will choose to keep.\nEverything. Everyone. That was always the answer. Terminus — let\'s finish this.',
        ko: 'VECTOR 기록 // 00:00:00\n만물의 뿌리. 이 모든 것이 만들어진 이유.\n그것이 황금빛 문처럼 열리며 묻는다. 무엇을 남기기로 선택하겠느냐고.\n전부 다. 모두 다. 답은 처음부터 그것이었다. 터미너스 — 끝내자.' },
};

const NODES_PER_SECTOR = 3; // combat nodes before boss

export class World {
  constructor(game) {
    this.game = game;
    this.player = game.player;
    this.audio = game.audio;
    this.effects = game.effects;
    this.meta = game.meta;

    this.arena = { x: -ARENA_W / 2, y: -ARENA_H / 2, w: ARENA_W, h: ARENA_H };
    this.time = 0;
    this.sector = 1;
    this.nodeIndex = 0;       // 0..NODES_PER_SECTOR-1, then boss
    this.nodeType = 'combat'; // combat | elite | cache | repair | boss
    this.wave = 0;
    this.wavesInNode = 2;
    this.phase = 'spawning';  // spawning | fighting | cleared
    this.boss = null;

    this.enemies = [];
    this.bullets = [];        // enemy bullets
    this.playerBullets = [];
    this.mines = [];
    this.beams = [];
    this.pickups = [];
    this.spawnQueue = [];
    this.spawnTimer = 0;
    this.interWaveTimer = 0;
    this.hazardTimer = 6;

    this.camX = 0; this.camY = 0;
    this.mouseWX = 0; this.mouseWY = 0;

    this.creditsEarned = 0;
    this.wavesCleared = 0;
    this.runTime = 0;
    this.pendingReward = null; // set on node clear: 'epic' | 'credits' | 'repair' | null

    this.startNode('combat');
  }

  get sectorDef() {
    // OVERFLOW (endless) — past sector 30 the network loops back on itself,
    // palettes cycling while the difficulty keeps climbing
    if (this.sector <= SECTORS.length) return SECTORS[this.sector - 1];
    const base = SECTORS[(this.sector - 1) % SECTORS.length];
    const n = this.sector - SECTORS.length;
    return { ...base, name: { en: `OVERFLOW ${n} — ${base.name.en.split('— ')[1] || base.name.en}`, ko: `오버플로우 ${n} — ${base.name.ko.split('— ')[1] || base.name.ko}` } };
  }
  get palette() { return this.sectorDef.palette; }

  // difficulty escalates across all 13 sectors on a steepening curve: gentle early,
  // relentless late (the deep sectors demand you memorize patterns).
  nodeTypeMod() {
    return { combat: 1.0, elite: 1.3, cache: 1.15, repair: 0.7, boss: 1.0 }[this.nodeType] || 1.0;
  }
  hpScale() {
    const raw = this.sector - 1;
    // sectors 1-13 keep the original curve; beyond that the ramp flattens so the
    // deep network stays brutal but never becomes pure one-shot roulette
    const s = raw <= 12 ? raw : 12 + (raw - 12) * 0.6;
    const sectorTerm = s * 0.82 + s * s * 0.035;
    const base = 1 + sectorTerm + this.nodeIndex * 0.14 + this.wave * 0.07;
    const mod = this.game.runMods ? this.game.runMods.hpMul : 1; // ascension / mutators
    return base * (this.sector === 1 ? 0.8 : 1) * this.nodeTypeMod() * mod;
  }
  dmgScale() {
    const raw = this.sector - 1;
    const s = raw <= 12 ? raw : 12 + (raw - 12) * 0.45;
    const base = 1.25 * (1 + s * 0.42 + s * s * 0.013);
    const mod = this.game.runMods ? this.game.runMods.dmgMul : 1; // ascension / mutators
    return base * (this.sector === 1 ? 0.82 : 1) * mod;
  }

  // ---------- node / wave direction ----------
  startNode(type) {
    this.nodeType = type;
    this.wave = 0;
    this._nodeDmgMark = this.player ? (this.player.stats.dmgTaken || 0) : 0; // PERFECT-clear tracking
    this.wavesInNode = type === 'boss' ? 1 : 2 + (this.nodeIndex === NODES_PER_SECTOR - 1 ? 1 : 0);
    this.enemies.length = 0;
    this.bullets.length = 0;
    this.playerBullets.length = 0;
    this.mines.length = 0;
    this.beams.length = 0;
    this.spawnQueue.length = 0;
    if (this.pools) this.pools.length = 0;
    if (this.mortars) this.mortars.length = 0;
    this.player.x = 0; this.player.y = 0;
    this.player.vx = 0; this.player.vy = 0;
    this.hazardTimer = rand(5, 8);
    // arrival effect — every pilot warps in with style; root arrives like a legend
    if (this.game.accounts && this.game.accounts.isAdmin()) this.effects.legendLanding(0, 0, '#ffd75e', 1.15);
    else this.effects.warpIn(0, 0, this.player.color === 'rainbow' ? '#ffffff' : this.player.color);

    if (type === 'boss') {
      this.phase = 'bossIntro';
      this.interWaveTimer = 1.6;
      this.audio.sfx('bossWarn');
      this.game.announce(this.game.t('announce.boss'), '#ff3b5c');
      this.audio.setIntensity(0.95);
    } else {
      this.phase = 'spawning';
      this.startWave();
      if (type === 'elite') this.game.announce(this.game.t('announce.elite'), '#ffd700');
    }
  }

  startWave() {
    this.wave += 1;
    this.phase = 'fighting';
    this.buildSpawnQueue();
    this.spawnTimer = 0.4;
    this.game.announce(this.game.t('announce.wave', { n: this.wave }), this.palette.accent);
    this.audio.setIntensity(clamp(0.35 + this.sector * 0.09 + this.wave * 0.07, 0, 0.9));
  }

  buildSpawnQueue() {
    const pool = this.sectorDef.pool;
    // each wave draws from a small, readable set of enemy types:
    // wave 1 → 2 types, wave 2 → 3 types, wave 3+ → up to 5 types
    const typeCount = Math.min(pool.length, this.wave === 1 ? 2 : this.wave === 2 ? 3 : 5);
    this.waveTypes = sample(pool, typeCount);
    // volume ramps hard with wave and node depth; sector 1 stays gentle
    let budget = Math.round(
      (10 + this.sector * 8 + this.nodeIndex * 6)
      * (1 + (this.wave - 1) * 0.55)
      * (this.sector === 1 ? 0.75 : 1)
      * this.nodeTypeMod()
    );
    const queue = [];
    while (budget > 0) {
      const id = choice(this.waveTypes);
      const cost = Math.max(1, ENEMY_TYPES[id].xp);
      queue.push({ id, elite: false });
      budget -= cost;
    }
    // elite node: inject elites on final wave
    if (this.nodeType === 'elite' && this.wave === this.wavesInNode) {
      const eliteCount = 2 + Math.floor(this.sector / 3);
      for (let i = 0; i < eliteCount; i++) queue.push({ id: choice(this.waveTypes), elite: true });
    }
    this.spawnQueue = queue;
  }

  spawnFromQueue(dt) {
    if (this.spawnQueue.length === 0) return;
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      const batch = Math.min(this.spawnQueue.length, randInt(2, 4));
      for (let i = 0; i < batch; i++) {
        const s = this.spawnQueue.shift();
        this.spawnEnemyAtEdge(s.id, s.elite);
      }
      this.spawnTimer = rand(0.9, 1.6);
    }
  }

  spawnEnemyAtEdge(typeId, elite = false) {
    // spawn at arena edge, away from player
    const a = this.arena;
    let x, y, tries = 0;
    do {
      const side = randInt(0, 3);
      if (side === 0) { x = a.x + rand(60, a.w - 60); y = a.y + 50; }
      else if (side === 1) { x = a.x + rand(60, a.w - 60); y = a.y + a.h - 50; }
      else if (side === 2) { x = a.x + 50; y = a.y + rand(60, a.h - 60); }
      else { x = a.x + a.w - 50; y = a.y + rand(60, a.h - 60); }
      tries++;
    } while (dist2(x, y, this.player.x, this.player.y) < 260 * 260 && tries < 8);
    this.spawnEnemy(typeId, x, y, elite);
  }

  spawnEnemy(typeId, x, y, elite = false) {
    if (this.enemies.length > 90) return null;
    const e = new Enemy(typeId, x, y, this.hpScale(), this.dmgScale(), elite);
    const rm = this.game.runMods; // mutator body tweaks
    if (rm) { if (rm.giant) { e.radius *= 1.5; e.speed *= 0.65; } if (rm.frenzy) e.speed *= 1.4; }
    // GOLDEN DAEMON — a rare walking jackpot (~1.2%): squishier and faster, pays 12× coins
    if (!elite && !e.isBoss && !this.bossRush && Math.random() < 0.012) {
      e.golden = true;
      e.credits = Math.max(60, Math.round((e.credits || 1) * 12));
      e.xp = Math.round((e.xp || 1) * 2);
      e.speed *= 1.3;
      e.maxHp = Math.max(1, Math.round(e.maxHp * 0.75)); e.hp = e.maxHp;
      // audible "something shiny just walked in" ping + sparkle so players look up
      this.effects.text(x, y - 20, '✨', '#ffd75e', 18);
      this.audio.sfx('mine');
    }
    this.enemies.push(e);
    this.meta.markSeen('enemy', typeId);
    return e;
  }

  spawnBoss() {
    const options = SECTOR_BOSSES[this.sector - 1];
    const bossId = choice(options);
    // boss base hp lives in the defs; scale mildly with player growth AND with depth
    let hpScale = (1 + (this.player.level - 1) * 0.02) * (1 + (this.sector - 1) * 0.07);
    let dmgS = this.dmgScale();
    if (this.sector === 3) { hpScale *= 3; dmgS *= 1.5; } // the Archive guardian is a wall — learn its patterns
    this.boss = new Boss(bossId, 0, this.arena.y + 170, hpScale, dmgS);
    this.enemies.push(this.boss);
    this.meta.markSeen('boss', bossId);
    // name-card moment: the guardian introduces itself
    try { const bn = this.boss.type && this.boss.type.name; if (bn) this.game.announce('☠ ' + (bn[this.game.meta.data.settings.lang] || bn.en || ''), '#ff3b5c'); } catch (e) {}
    this.game.onBossSpawn(this.boss);
  }

  // ---------- projectiles / hazards ----------
  spawnBullet(x, y, vx, vy, opts = {}) {
    if (this.bullets.length > 260) return;
    this.bullets.push({
      x, y, vx, vy, r: opts.r ?? 5, dmg: opts.dmg ?? 8,
      color: opts.color ?? '#ff5577', life: opts.life ?? 6,
      homing: opts.homing ?? 0, // turn rate (rad/s) when > 0
    });
  }

  // corrosive pool left on the floor (corruptor death, etc.)
  spawnPool(x, y, r, dps, life = 4) {
    if (!this.pools) this.pools = [];
    this.pools.push({ x, y, r, dps, life, maxLife: life });
  }

  // mortar shell: marked impact point, delayed blast
  spawnMortar(x, y, dmg, fuse = 1.15, r = 78) {
    if (!this.mortars) this.mortars = [];
    const a = this.arena;
    this.mortars.push({
      x: clamp(x, a.x + 30, a.x + a.w - 30), y: clamp(y, a.y + 30, a.y + a.h - 30),
      dmg, r, t: fuse, fuse,
    });
    this.audio.sfx('telegraph');
  }

  // shared update for pools & mortars (solo passes [player], co-op passes all alive)
  updateZones(dt, players) {
    if (this.pools) {
      for (let i = this.pools.length - 1; i >= 0; i--) {
        const z = this.pools[i];
        z.life -= dt;
        if (z.life <= 0) { this.pools.splice(i, 1); continue; }
        for (const p of players) {
          if (p.dashing || p.hitInvuln > 0) continue;
          p.poolCd = p.poolCd || 0;
          if (this.time > p.poolCd && dist2(z.x, z.y, p.x, p.y) < (z.r + p.radius) ** 2) {
            p.poolCd = this.time + 0.5;
            p.takeDamage(Math.round(z.dps * 0.5), this, 'hazard');
          }
        }
      }
    }
    if (this.mortars) {
      for (let i = this.mortars.length - 1; i >= 0; i--) {
        const m = this.mortars[i];
        m.t -= dt;
        if (m.t <= 0) {
          this.mortars.splice(i, 1);
          this.effects.shockwave(m.x, m.y, '#ffb347', m.r, 5);
          this.effects.burst(m.x, m.y, '#ffb347', 14, 240);
          this.audio.sfx('explode');
          for (const p of players) {
            if (dist2(m.x, m.y, p.x, p.y) < (m.r + p.radius) ** 2) p.takeDamage(m.dmg, this, 'hazard');
          }
        }
      }
    }
  }

  drawZones(ctx, camX, camY) {
    if (this.pools) {
      for (const z of this.pools) {
        const x = z.x - camX, y = z.y - camY;
        const a = clamp(z.life / z.maxLife, 0, 1);
        ctx.save();
        ctx.globalAlpha = 0.16 + 0.1 * a + 0.05 * Math.sin(this.time * 6);
        ctx.fillStyle = '#4ade80';
        ctx.beginPath(); ctx.arc(x, y, z.r, 0, TAU); ctx.fill();
        ctx.globalAlpha = 0.5 * a;
        ctx.strokeStyle = '#4ade80';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
      }
    }
    if (this.mortars) {
      for (const m of this.mortars) {
        const x = m.x - camX, y = m.y - camY;
        const p = 1 - m.t / m.fuse;
        ctx.save();
        ctx.strokeStyle = '#ffb347';
        ctx.globalAlpha = 0.5 + 0.3 * Math.sin(this.time * 16);
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, y, m.r, 0, TAU); ctx.stroke();
        ctx.beginPath(); ctx.arc(x, y, m.r * p, 0, TAU); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x - 8, y); ctx.lineTo(x + 8, y);
        ctx.moveTo(x, y - 8); ctx.lineTo(x, y + 8);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  spawnPlayerBullet(x, y, vx, vy, dmg, homing = false) {
    if (this.playerBullets.length > 120) return;
    this.playerBullets.push({ x, y, vx, vy, r: 4, dmg, homing, life: 2.5, color: homing ? '#ffe94a' : '#4aff8f' });
  }

  spawnMine(x, y, dmg) {
    const a = this.arena;
    this.mines.push({
      x: clamp(x, a.x + 20, a.x + a.w - 20), y: clamp(y, a.y + 20, a.y + a.h - 20),
      r: 9, trigR: 46, blastR: 80, dmg, armT: 0.7, life: 12,
    });
  }

  spawnBeam(x, y, a, len, opts = {}) {
    const beam = {
      x, y, a, len,
      width: opts.width ?? 22, dmg: opts.dmg ?? 14,
      state: 'tele', t: opts.teleDur ?? 0.9,
      teleDur: opts.teleDur ?? 0.9, fireDur: opts.fireDur ?? 0.9,
      tracking: opts.tracking ?? false,
      color: opts.color ?? '#ff3b5c',
      tickCd: 0,
    };
    this.beams.push(beam);
    this.audio.sfx('telegraph');
    return beam;
  }

  spawnHazard(dt) {
    const hz = this.sectorDef.hazard;
    if (!hz || this.phase === 'cleared') return;
    if (this.tutorialActive) { /* no hazards during the tutorial */ } else
    this.hazardTimer -= dt;
    if (this.hazardTimer > 0) return;
    this.hazardTimer = rand(7, 11);
    const a = this.arena;
    if (hz === 'firewall') {
      const y = a.y + rand(80, a.h - 80);
      this.spawnBeam(a.x, y, 0, a.w, { dmg: 14 * this.dmgScale(), width: 30, teleDur: 1.1, fireDur: 1.2, color: '#ff7b00' });
    } else if (hz === 'mines') {
      for (let i = 0; i < 3; i++) this.spawnMine(a.x + rand(60, a.w - 60), a.y + rand(60, a.h - 60), 12 * this.dmgScale());
      this.audio.sfx('mine');
    } else if (hz === 'cross') {
      const px = clamp(this.player.x + rand(-160, 160), a.x + 60, a.x + a.w - 60);
      const py = clamp(this.player.y + rand(-160, 160), a.y + 60, a.y + a.h - 60);
      this.spawnBeam(a.x, py, 0, a.w, { dmg: 15 * this.dmgScale(), width: 24, teleDur: 1.2, fireDur: 0.9, color: '#e2e8f0' });
      this.spawnBeam(px, a.y, Math.PI / 2, a.h, { dmg: 15 * this.dmgScale(), width: 24, teleDur: 1.2, fireDur: 0.9, color: '#e2e8f0' });
    }
  }

  clearBulletsAround() { this.bullets.length = 0; }

  // ---------- pickups ----------
  dropPickups(e) {
    const shards = Math.min(4, Math.max(1, Math.round(e.xp / 2)));
    const valEach = e.xp / shards;
    for (let i = 0; i < shards; i++) {
      this.pickups.push({
        kind: 'xp', x: e.x + rand(-14, 14), y: e.y + rand(-14, 14),
        vx: rand(-70, 70), vy: rand(-70, 70), val: valEach, r: 5, life: 18,
      });
    }
    if (e.credits > 0 && (e.credits >= 3 || Math.random() < 0.45)) {
      this.pickups.push({
        kind: 'credit', x: e.x, y: e.y, vx: rand(-50, 50), vy: rand(-50, 50),
        val: e.credits, r: 6, life: 18,
      });
    }
    if (Math.random() < 0.02) {
      this.pickups.push({ kind: 'repair', x: e.x, y: e.y, vx: 0, vy: 0, val: 12, r: 8, life: 14 });
    }
  }

  // ---------- damage resolution ----------
  guardReduction(e) {
    // aegis drone tether
    if (e.aegisT > 0) return 0.5;
    // guardian / pylon auras protect OTHER enemies near them
    for (const g of this.enemies) {
      if ((g.typeId === 'guardian' || g.typeId === 'pylon') && g !== e && !g.isBoss
          && dist2(g.x, g.y, e.x, e.y) < (g.type.auraR || 0) ** 2) return 0.5;
    }
    return 1;
  }

  damageEnemy(e, dmg, opts = {}) {
    if (e.spawnT > 0 || e.hp <= 0) return;
    const p = opts.pl || this.player;
    // front shield: reduce damage from the front
    if (e.type.frontShield && opts.fromX !== undefined) {
      const facing = e.isBoss ? angleTo(e.x, e.y, p.x, p.y) : e.rot;
      const hitA = angleTo(e.x, e.y, opts.fromX, opts.fromY);
      const diff = Math.abs(((hitA - facing + Math.PI * 3) % TAU) - Math.PI);
      // diff near 0 → attack came from the direction the shield faces
      if (diff < 1.15) dmg *= 0.2;
    }
    dmg *= this.guardReduction(e);
    if (e.isBoss || e.elite) dmg *= 1 + p.mods.bossDmg;
    // crit
    let crit = false;
    if (opts.canCrit && Math.random() < p.mods.critChance) { dmg *= p.mods.critMult; crit = true; }
    // execute
    if (opts.canExecute && !e.isBoss && p.mods.execute > 0 && (e.hp - dmg) / e.maxHp < p.mods.execute) {
      dmg = e.hp;
    }
    dmg = Math.max(1, Math.round(dmg));
    e.hp -= dmg;
    e.hitFlash = 1;
    p.stats.dmgDealt += dmg;
    this.effects.text(e.x, e.y - e.radius - 6, crit ? dmg + '!' : '' + dmg, crit ? '#ffe94a' : '#ffffff', crit ? 17 : 13);
    this.audio.sfx('hit');
    this.effects.burst(e.x, e.y, e.type.color || e.color, crit ? 10 : 5, 140);
    if (e.hp <= 0) this.killEnemy(e, opts);
  }

  killEnemy(e, opts = {}) {
    const idx = this.enemies.indexOf(e);
    if (idx === -1) return;
    // ---- KILL STREAK — MOBA-style multi-kill banners ----
    if (!e.tutorialDummy) {
      const now = this.time;
      if (now - (this._streakAt || -9) < 1.1) this._streak = (this._streak || 1) + 1;
      else this._streak = 1;
      this._streakAt = now;
      if (this._streak >= 2 && now - (this._streakShown || -9) > 0.35) {
        this._streakShown = now;
        const tiers = [
          [8, 'streak.godlike', '#ff3b5c', 26],
          [6, 'streak.rampage', '#ff2fd6', 24],
          [4, 'streak.overkill', '#ffd75e', 21],
          [3, 'streak.triple', '#ffe94a', 19],
          [2, 'streak.double', '#00f0ff', 17],
        ];
        const tier = tiers.find((x) => this._streak >= x[0]);
        if (tier) {
          this.effects.text(this.player.x, this.player.y - 52, this.game.t(tier[1]), tier[2], tier[3]);
          if (this._streak >= 4) { this.effects.shake(4); this.audio.sfx('unlock'); }
        }
      }
    }
    this.enemies.splice(idx, 1);
    const p = opts.pl || this.player; // credit the killer (co-op)

    // first kill of the run gets its own little moment
    if (!e.tutorialDummy && ((p.stats.kills | 0) === 0)) this.effects.text(e.x, e.y - e.radius - 22, 'FIRST BLOOD', '#ff5e6a', 17);

    // impact framing: jackpots and elites freeze the frame so the kill LANDS
    if (e.golden) {
      this.effects.text(e.x, e.y - e.radius - 14, 'JACKPOT! +' + e.credits + '⬡', '#ffd75e', 20);
      this.effects.burst(e.x, e.y, '#ffd75e', 26, 340);
      this.effects.burst(e.x, e.y, '#fff8d0', 14, 220);
      this.effects.shockwave(e.x, e.y, '#ffd75e', 130, 6);
      this.effects.shake(6);
      this.audio.sfx('bigExplode'); this.audio.sfx('purchase');
      if (this.game.hitStop) this.game.hitStop(0.12);
    } else if (e.elite && this.game.hitStop) {
      this.game.hitStop(0.055);
    }

    const ecol = e.type.color || e.color;
    const fx = this.killFxStyle || 'burst';
    this.effects.killBurst(e.x, e.y, ecol, fx, e.isBoss || e.elite);
    this.audio.sfx(e.isBoss ? 'bigExplode' : 'kill');
    this.effects.shake(e.isBoss ? 14 : e.elite ? 6 : 2);

    if (!opts.noReward) {
      this.dropPickups(e);
      if (opts.byDash) {
        p.onKill(this, e);
        p.stats.dashKills = (p.stats.dashKills || 0) + 1; // quest/achievement tracking
        // chain lightning
        if (p.mods.arcs > 0) this.chainArc(e.x, e.y, p.mods.arcs, p.dashDamage() * 0.45);
        // seekers
        if (p.mods.seekers > 0) {
          for (let i = 0; i < p.mods.seekers; i++) {
            const a = rand(TAU);
            this.spawnPlayerBullet(e.x, e.y, Math.cos(a) * 200, Math.sin(a) * 200, 14 * p.mods.dashDmg, true);
          }
        }
      } else {
        p.stats.kills += 1;
      }
      if (e.elite) p.stats.eliteKills = (p.stats.eliteKills || 0) + 1;
    }
    if (e.type.onDeath) e.type.onDeath(e, this);
    if (e.isBoss) this.onBossKilled(e);
  }

  chainArc(x, y, count, dmg) {
    let fx = x, fy = y;
    const hit = new Set();
    for (let i = 0; i < count; i++) {
      let best = null, bestD = 240 * 240;
      for (const o of this.enemies) {
        if (hit.has(o.id) || o.spawnT > 0) continue;
        const d = dist2(fx, fy, o.x, o.y);
        if (d < bestD) { bestD = d; best = o; }
      }
      if (!best) break;
      hit.add(best.id);
      // lightning visual: particles along the line
      const steps = 6;
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        this.effects.spawnParticle(lerp(fx, best.x, t) + rand(-6, 6), lerp(fy, best.y, t) + rand(-6, 6), {
          vx: 0, vy: 0, color: '#9ef0ff', life: 0.22, size: 3.5,
        });
      }
      this.audio.sfx('chain');
      this.damageEnemy(best, dmg, {});
      fx = best.x; fy = best.y;
    }
  }

  // player dash sweep vs enemies
  dashSweep(p, x1, y1, x2, y2) {
    const width = p.dashWidth();
    for (const e of this.enemies.slice()) {
      if (p.dashHitSet.has(e.id) || e.spawnT > 0) continue;
      if (circleSegHit(e.x, e.y, e.radius + width / 2, x1, y1, x2, y2)) {
        p.dashHitSet.add(e.id);
        const dmg = p.dashDamage();
        p.dashFirstHit = true;
        this.damageEnemy(e, dmg, { byDash: true, canCrit: true, canExecute: true, fromX: x1, fromY: y1, pl: p });
      }
    }
    // dash destroys enemy bullets in path (satisfying + defensive tech)
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      if (circleSegHit(b.x, b.y, b.r + width / 2, x1, y1, x2, y2)) {
        this.effects.spawnParticle(b.x, b.y, { color: b.color, life: 0.3, size: 3 });
        this.bullets.splice(i, 1);
        if (p.mods.bulletEater > 0) p.shield = Math.min(p.maxShield, p.shield + p.mods.bulletEater);
      }
    }
  }

  areaDamage(x, y, r, dmg, opts = {}) {
    for (const e of this.enemies.slice()) {
      if (e.spawnT > 0) continue;
      if (dist2(x, y, e.x, e.y) < (r + e.radius) ** 2) {
        this.damageEnemy(e, dmg, { fromX: x, fromY: y });
      }
    }
  }

  orbitalDamage(x, y, r, dmg) {
    for (const e of this.enemies.slice()) {
      if (e.spawnT > 0) continue;
      if (dist2(x, y, e.x, e.y) < (r + e.radius) ** 2) {
        e.orbitalCd = e.orbitalCd || 0;
        if (this.time > e.orbitalCd) {
          e.orbitalCd = this.time + 0.25;
          this.damageEnemy(e, Math.max(2, Math.round(dmg)), { fromX: x, fromY: y });
        }
      }
    }
  }

  droneFire(x, y, dmg) {
    let best = null, bestD = 420 * 420;
    for (const e of this.enemies) {
      if (e.spawnT > 0) continue;
      const d = dist2(x, y, e.x, e.y);
      if (d < bestD) { bestD = d; best = e; }
    }
    if (!best) return;
    const a = angleTo(x, y, best.x, best.y);
    this.spawnPlayerBullet(x, y, Math.cos(a) * 480, Math.sin(a) * 480, dmg);
    this.audio.sfx('shoot');
  }

  playerAreaDamage(x, y, r, dmg, kind = 'contact') {
    const p = this.player;
    if (dist2(x, y, p.x, p.y) < (r + p.radius) ** 2) p.takeDamage(dmg, this, kind);
  }

  flashDamage() { this.game.flashDamage(); }
  onLevelUp() { this.game.onLevelUp(); }
  onPlayerDeath() { this.game.onPlayerDeath(); }
  aimFor(p) { return { x: this.mouseWX, y: this.mouseWY }; } // co-op overrides per player

  // ---------- update ----------
  update(dt, input, canvasW, canvasH) {
    this.time += dt;
    this.runTime += dt;
    const p = this.player;

    // mouse world position
    this.mouseWX = input.mouseX + this.camX;
    this.mouseWY = input.mouseY + this.camY;

    p.update(dt, input, this);

    // tutorial prologue — the director runs the show; waves and hazards wait
    if (this.tutorialActive && this.tutorial) {
      this.tutorial.update(dt, input);
    }

    // boss intro delay
    if (!this.tutorialActive && this.phase === 'bossIntro') {
      this.interWaveTimer -= dt;
      if (this.interWaveTimer <= 0) {
        this.phase = 'fighting';
        this.spawnBoss();
      }
    }

    // spawning
    if (!this.tutorialActive && this.phase === 'fighting' && this.nodeType !== 'boss') this.spawnFromQueue(dt);
    if (!this.tutorialActive) this.spawnHazard(dt);

    // TIME SPLICE — the world crawls, you don't
    this.spliceTimer = Math.max(0, (this.spliceTimer || 0) - dt);
    const worldDt = this.spliceTimer > 0 ? dt * 0.6 : dt;

    // MIRROR VECTOR — phantom echoes of your dash
    if (this.mirrors && this.mirrors.length) {
      for (const mr of this.mirrors.slice()) {
        mr.t -= dt;
        if (mr.t <= 0) {
          this.mirrors.splice(this.mirrors.indexOf(mr), 1);
          const ex = mr.x + Math.cos(mr.dir) * mr.len, ey = mr.y + Math.sin(mr.dir) * mr.len;
          this.effects.beam(mr.x, mr.y, ex, ey, 'rgba(192,132,252,0.7)');
          for (const e of this.enemies.slice()) {
            // point-to-segment distance
            const dx = ex - mr.x, dy = ey - mr.y;
            const t2 = Math.max(0, Math.min(1, ((e.x - mr.x) * dx + (e.y - mr.y) * dy) / (dx * dx + dy * dy || 1)));
            const px2 = mr.x + dx * t2, py2 = mr.y + dy * t2;
            if (Math.hypot(e.x - px2, e.y - py2) < e.radius + 26) this.damageEnemy(e, mr.dmg, false, { pl: p });
          }
        }
      }
    }

    // enemies
    for (const e of this.enemies.slice()) e.update(worldDt, this, p);

    // contact damage
    if (!p.dashing && p.hitInvuln <= 0) {
      for (const e of this.enemies) {
        if (e.spawnT > 0 || e.dmg <= 0) continue;
        if (dist2(e.x, e.y, p.x, p.y) < (e.radius + p.radius) ** 2) {
          p.takeDamage(e.dmg, this);
          // knock enemy back a bit
          const a = angleTo(p.x, p.y, e.x, e.y);
          e.vx += Math.cos(a) * 220;
          e.vy += Math.sin(a) * 220;
          break;
        }
      }
    }

    // trail burn damage
    if (p.trailSegments.length) {
      for (const e of this.enemies.slice()) {
        if (e.spawnT > 0) continue;
        e.burnCd = e.burnCd || 0;
        if (this.time <= e.burnCd) continue;
        for (const s of p.trailSegments) {
          if (circleSegHit(e.x, e.y, e.radius + 8, s.x1, s.y1, s.x2, s.y2)) {
            e.burnCd = this.time + 0.35;
            this.damageEnemy(e, 6 * p.mods.trailBurn * p.mods.dashDmg, {});
            break;
          }
        }
      }
    }

    // hazard zones (pools / mortars)
    this.updateZones(dt, [p]);

    // enemy bullets
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      if (b.homing > 0) {
        const ta = angleTo(b.x, b.y, p.x, p.y);
        const cur = Math.atan2(b.vy, b.vx);
        let diff = ((ta - cur + Math.PI * 3) % TAU) - Math.PI;
        const na = cur + clamp(diff, -b.homing * dt, b.homing * dt);
        const sp = Math.hypot(b.vx, b.vy);
        b.vx = Math.cos(na) * sp; b.vy = Math.sin(na) * sp;
      }
      b.x += b.vx * dt; b.y += b.vy * dt;
      b.life -= dt;
      const a = this.arena;
      if (b.life <= 0 || b.x < a.x - 40 || b.x > a.x + a.w + 40 || b.y < a.y - 40 || b.y > a.y + a.h + 40) {
        this.bullets.splice(i, 1); continue;
      }
      if (!p.dashing && p.hitInvuln <= 0 && dist2(b.x, b.y, p.x, p.y) < (b.r + p.radius) ** 2) {
        this.bullets.splice(i, 1);
        p.takeDamage(b.dmg, this);
      }
    }

    // player bullets
    for (let i = this.playerBullets.length - 1; i >= 0; i--) {
      const b = this.playerBullets[i];
      if (b.homing) {
        let best = null, bestD = 500 * 500;
        for (const e of this.enemies) {
          if (e.spawnT > 0) continue;
          const d = dist2(b.x, b.y, e.x, e.y);
          if (d < bestD) { bestD = d; best = e; }
        }
        if (best) {
          const ta = angleTo(b.x, b.y, best.x, best.y);
          const cur = Math.atan2(b.vy, b.vx);
          let diff = ((ta - cur + Math.PI * 3) % TAU) - Math.PI;
          const na = cur + clamp(diff, -5 * dt, 5 * dt);
          const sp = Math.min(520, Math.hypot(b.vx, b.vy) + 500 * dt);
          b.vx = Math.cos(na) * sp; b.vy = Math.sin(na) * sp;
        }
      }
      b.x += b.vx * dt; b.y += b.vy * dt;
      b.life -= dt;
      if (b.life <= 0) { this.playerBullets.splice(i, 1); continue; }
      let hit = false;
      for (const e of this.enemies.slice()) {
        if (e.spawnT > 0) continue;
        if (dist2(b.x, b.y, e.x, e.y) < (b.r + e.radius) ** 2) {
          this.damageEnemy(e, b.dmg, { fromX: b.x, fromY: b.y });
          hit = true;
          break;
        }
      }
      if (hit) this.playerBullets.splice(i, 1);
    }

    // mines
    for (let i = this.mines.length - 1; i >= 0; i--) {
      const m = this.mines[i];
      m.armT -= dt; m.life -= dt;
      if (m.life <= 0) { this.mines.splice(i, 1); continue; }
      if (m.armT <= 0 && dist2(m.x, m.y, p.x, p.y) < m.trigR * m.trigR) {
        this.mines.splice(i, 1);
        this.effects.shockwave(m.x, m.y, '#ff7b00', m.blastR, 5);
        this.effects.burst(m.x, m.y, '#ff7b00', 16, 260);
        this.audio.sfx('explode');
        this.effects.shake(5);
        this.playerAreaDamage(m.x, m.y, m.blastR, m.dmg, 'hazard');
      }
    }

    // beams
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const bm = this.beams[i];
      bm.t -= dt;
      if (bm.state === 'tele' && bm.t <= 0) {
        bm.state = 'fire'; bm.t = bm.fireDur;
        this.audio.sfx('laser');
      } else if (bm.state === 'fire') {
        bm.tickCd -= dt;
        if (bm.tickCd <= 0 && !p.dashing && p.hitInvuln <= 0) {
          const ex = bm.x + Math.cos(bm.a) * bm.len;
          const ey = bm.y + Math.sin(bm.a) * bm.len;
          if (circleSegHit(p.x, p.y, p.radius + bm.width / 2, bm.x, bm.y, ex, ey)) {
            bm.tickCd = 0.4;
            p.takeDamage(bm.dmg, this, 'hazard');
          }
        }
        if (bm.t <= 0) { bm.state = 'dead'; this.beams.splice(i, 1); }
      }
    }

    // pickups
    const pr = p.pickupRadius();
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const k = this.pickups[i];
      k.life -= dt;
      if (k.life <= 0) { this.pickups.splice(i, 1); continue; }
      const d2 = dist2(k.x, k.y, p.x, p.y);
      if (d2 < pr * pr) {
        const a = angleTo(k.x, k.y, p.x, p.y);
        const pull = 560 * (1 - Math.sqrt(d2) / pr) + 140;
        k.vx = lerp(k.vx, Math.cos(a) * pull, 1 - Math.exp(-8 * dt));
        k.vy = lerp(k.vy, Math.sin(a) * pull, 1 - Math.exp(-8 * dt));
      } else {
        k.vx *= Math.pow(0.2, dt); k.vy *= Math.pow(0.2, dt);
      }
      k.x += k.vx * dt; k.y += k.vy * dt;
      if (d2 < (16 + p.radius) ** 2) {
        this.pickups.splice(i, 1);
        this.collectPickup(k);
      }
    }

    // wave / node completion
    if (!this.tutorialActive && this.phase === 'fighting' && this.nodeType !== 'boss'
        && this.spawnQueue.length === 0 && this.enemies.length === 0) {
      if (this.wave < this.wavesInNode) {
        this.phase = 'interWave';
        this.interWaveTimer = 1.3;
        this.audio.sfx('waveClear');
        this.wavesCleared += 1;
      } else {
        this.wavesCleared += 1;
        this.nodeCleared();
      }
    } else if (this.phase === 'interWave') {
      this.interWaveTimer -= dt;
      if (this.interWaveTimer <= 0) this.startWave();
    }

    this.effects.update(dt);

    // camera: follow player, look toward mouse
    const lookX = (input.mouseX - canvasW / 2) * 0.18;
    const lookY = (input.mouseY - canvasH / 2) * 0.18;
    const tx = p.x + lookX - canvasW / 2;
    const ty = p.y + lookY - canvasH / 2;
    this.camX = lerp(this.camX, tx, 1 - Math.exp(-6 * dt));
    this.camY = lerp(this.camY, ty, 1 - Math.exp(-6 * dt));
    // clamp camera to arena (+margin)
    const mX = 140, mY = 110;
    const aMinX = this.arena.x - mX, aMaxX = this.arena.x + this.arena.w + mX - canvasW;
    const aMinY = this.arena.y - mY, aMaxY = this.arena.y + this.arena.h + mY - canvasH;
    if (aMaxX > aMinX) this.camX = clamp(this.camX, aMinX, aMaxX); else this.camX = (aMinX + aMaxX) / 2;
    if (aMaxY > aMinY) this.camY = clamp(this.camY, aMinY, aMaxY); else this.camY = (aMinY + aMaxY) / 2;
    this.camX += this.effects.shakeX;
    this.camY += this.effects.shakeY;
  }

  collectPickup(k) {
    const p = this.player;
    if (k.kind === 'xp') {
      p.gainXp(k.val, this);
      this.audio.sfx('pickup');
      if (p.mods.shardBomb > 0 && Math.random() < p.mods.shardBomb) {
        const r = 80 * (1 + p.mods.blastRadius);
        this.areaDamage(k.x, k.y, r, 18 * p.mods.dashDmg, {});
        this.effects.shockwave(k.x, k.y, '#ff2fd6', r, 3);
      }
      if (p.mods.shardCredit > 0 && Math.random() < p.mods.shardCredit) {
        const amount = Math.round(1 * p.mods.creditGain) || 1;
        this.creditsEarned += amount;
        this.effects.text(p.x, p.y - 24, '+' + amount + '⬡', '#ffe94a', 11);
      }
    } else if (k.kind === 'credit') {
      const amount = Math.round(k.val * p.mods.creditGain);
      this.creditsEarned += amount;
      this.audio.sfx('credit', { pitch: 1 + Math.min(p.combo || 0, 20) * 0.025 }); // coins ring higher as the combo climbs
      this.effects.text(p.x, p.y - 24, '+' + amount + '⬡', '#ffe94a', 12);
    } else if (k.kind === 'repair') {
      p.hp = Math.min(p.maxHp, p.hp + k.val);
      this.audio.sfx('heal');
      this.effects.text(p.x, p.y - 24, '+' + k.val, '#4aff8f', 13);
    }
  }

  nodeCleared() {
    this.phase = 'cleared';
    this.audio.sfx('waveClear');
    this.audio.setIntensity(0.3);
    // PERFECT — cleared the whole node untouched → style bonus
    if ((this.player.stats.dmgTaken || 0) <= (this._nodeDmgMark || 0) && this.nodeType !== 'repair') {
      const bonus = 30 + this.sector * 5;
      this.creditsEarned += bonus;
      this.effects.text(this.player.x, this.player.y - 46, 'PERFECT! +' + bonus + '⬡', '#00f0ff', 19);
      this.audio.sfx('unlock');
    }
    // node rewards
    if (this.nodeType === 'elite') this.pendingReward = 'epic';
    else if (this.nodeType === 'cache') {
      const cacheMul = 1 + ((this.player.metaBonus && this.player.metaBonus.cacheBonus0) || 0);
      const bonus = Math.round((30 + this.sector * 22) * this.player.mods.creditGain * cacheMul);
      this.creditsEarned += bonus;
      this.effects.text(this.player.x, this.player.y - 30, '+' + bonus + '⬡', '#ffe94a', 16);
      this.audio.sfx('purchase');
    } else if (this.nodeType === 'repair') {
      const heal = Math.round(this.player.maxHp * 0.35);
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + heal);
      this.effects.text(this.player.x, this.player.y - 30, '+' + heal, '#4aff8f', 16);
      this.audio.sfx('heal');
    }
    this.game.onNodeCleared();
  }

  onBossKilled(boss) {
    this.phase = 'cleared';
    if (this.game.hitStop) this.game.hitStop(0.22); // the guardian's death is a full dramatic beat
    this.player.stats.bossKills = (this.player.stats.bossKills || 0) + 1;
    // Gem Compiler — chance of a bonus ruby on every boss kill
    const rubyCh = (this.player.metaBonus && this.player.metaBonus.rubyChance0) || 0;
    if (rubyCh > 0 && Math.random() < rubyCh) {
      this.game.rubiesThisRun = (this.game.rubiesThisRun || 0) + 1;
      this.game.meta.addRubies(1);
      this.game.announce('◆ +1', '#ff5e8a');
    }
    this.audio.setIntensity(0.25);
    // big credit reward
    const bonus = Math.round((50 + this.sector * 30) * this.player.mods.creditGain);
    this.creditsEarned += bonus;
    this.bullets.length = 0;
    this.game.onBossDefeated();
  }

  advanceToNode(type) {
    if (type === 'boss') {
      this.nodeIndex = NODES_PER_SECTOR;
      this.startNode('boss');
    } else {
      this.startNode(type);
    }
  }

  nextSector() {
    // legendary trial checkpoints — judged the instant you cross into the sector
    if (this.sector + 1 === 4 && this.player.stats.dmgTaken <= 0) {
      this.meta.data.stats.flawless3 = 1; this.meta.save();
    }
    if (this.sector + 1 === 6 && this.time <= 720) {
      this.meta.data.stats.speedrun5 = 1; this.meta.save();
    }
    this.sector += 1;
    this.rewriteUsed = false;
    // Wildcard Protocol — a random boon at every sector start
    if (this.player.metaBonus && this.player.metaBonus.wildcard0) {
      const roll = Math.floor(Math.random() * 4);
      if (roll === 0) { this.player.hp = Math.min(this.player.maxHp, this.player.hp + 40); this.game.announce('⁂ +40 HP', '#ff2fd6'); }
      else if (roll === 1) { this.player.shield = this.player.maxShield; this.game.announce('⁂ SHIELD FULL', '#ff2fd6'); }
      else if (roll === 2) { this.creditsEarned += 60; this.game.announce('⁂ +60 ⬡', '#ff2fd6'); }
      else { this.player.dashCharges = this.player.maxDashCharges; this.game.announce('⁂ DASH REFILL', '#ff2fd6'); }
    }
    this.nodeIndex = 0;
    this.pickups.length = 0;
    this.audio.setRoot(this.sector - 1);
    return this.endless ? true : this.sector <= SECTORS.length;
  }

  // path options after clearing a node (bonus stages only appear after boss fights)
  pathOptions() {
    if (this.nodeIndex >= NODES_PER_SECTOR) return ['boss'];
    const opts = ['combat'];
    const pool = ['elite', 'cache', 'repair'];
    if (Math.random() < 0.4) pool.push('event'); // mystery node — roguelike surprises
    const extra = sample(pool, 2);
    opts.push(...extra);
    return sample(opts, Math.min(3, opts.length));
  }

  // ---------- draw ----------
  draw(ctx, canvasW, canvasH) {
    const camX = this.camX, camY = this.camY;
    const a = this.arena;
    const pal = this.palette;

    // arena floor tint + border
    ctx.save();
    ctx.strokeStyle = pal.wall;
    ctx.lineWidth = 2.5;
    ctx.shadowColor = pal.wall;
    ctx.shadowBlur = 18;
    ctx.strokeRect(a.x - camX, a.y - camY, a.w, a.h);
    ctx.shadowBlur = 0;
    // corner accents
    ctx.lineWidth = 5;
    const cl = 46;
    for (const [cx, cy, sx, sy] of [[a.x, a.y, 1, 1], [a.x + a.w, a.y, -1, 1], [a.x, a.y + a.h, 1, -1], [a.x + a.w, a.y + a.h, -1, -1]]) {
      ctx.beginPath();
      ctx.moveTo(cx - camX + sx * cl, cy - camY);
      ctx.lineTo(cx - camX, cy - camY);
      ctx.lineTo(cx - camX, cy - camY + sy * cl);
      ctx.stroke();
    }
    ctx.restore();

    // hazard zones under everything else
    this.drawZones(ctx, camX, camY);

    // mines
    for (const m of this.mines) {
      const x = m.x - camX, y = m.y - camY;
      const armed = m.armT <= 0;
      const blink = armed && Math.floor(this.time * 6) % 2 === 0;
      ctx.save();
      const spr = glowSprite('#ff7b00');
      ctx.globalAlpha = 0.6;
      ctx.drawImage(spr, x - 14, y - 14, 28, 28);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = blink ? '#ffffff' : '#ff7b00';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y, m.r, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = blink ? '#fff' : '#ff7b00';
      ctx.beginPath(); ctx.arc(x, y, 3, 0, TAU); ctx.fill();
      ctx.restore();
    }

    // beams
    for (const bm of this.beams) {
      const x1 = bm.x - camX, y1 = bm.y - camY;
      const x2 = x1 + Math.cos(bm.a) * bm.len, y2 = y1 + Math.sin(bm.a) * bm.len;
      ctx.save();
      if (bm.state === 'tele') {
        const pulse = 0.25 + 0.2 * Math.sin(this.time * 18);
        ctx.globalAlpha = pulse;
        ctx.strokeStyle = bm.color;
        ctx.lineWidth = 2;
        ctx.setLineDash([10, 8]);
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        ctx.setLineDash([]);
      } else {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.9;
        ctx.strokeStyle = bm.color;
        ctx.lineWidth = bm.width;
        ctx.lineCap = 'round';
        ctx.shadowColor = bm.color;
        ctx.shadowBlur = 24;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = bm.width * 0.3;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      }
      ctx.restore();
    }

    // pickups
    for (const k of this.pickups) {
      const x = k.x - camX, y = k.y - camY;
      const bob = Math.sin(this.time * 5 + k.x) * 2;
      ctx.save();
      if (k.kind === 'xp') {
        const spr = glowSprite('#ff2fd6');
        ctx.globalAlpha = 0.85;
        ctx.drawImage(spr, x - 10, y + bob - 10, 20, 20);
        ctx.fillStyle = '#ff9dee';
        ctx.fillRect(x - 2.5, y + bob - 2.5, 5, 5);
      } else if (k.kind === 'credit') {
        const spr = glowSprite('#ffe94a');
        ctx.globalAlpha = 0.9;
        ctx.drawImage(spr, x - 12, y + bob - 12, 24, 24);
        ctx.strokeStyle = '#ffe94a';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const an = (TAU * i) / 6 - Math.PI / 6;
          const px2 = x + Math.cos(an) * 5, py2 = y + bob + Math.sin(an) * 5;
          if (i === 0) ctx.moveTo(px2, py2); else ctx.lineTo(px2, py2);
        }
        ctx.closePath(); ctx.stroke();
      } else if (k.kind === 'repair') {
        const spr = glowSprite('#4aff8f');
        ctx.globalAlpha = 0.9;
        ctx.drawImage(spr, x - 13, y + bob - 13, 26, 26);
        ctx.fillStyle = '#4aff8f';
        ctx.fillRect(x - 6, y + bob - 2, 12, 4);
        ctx.fillRect(x - 2, y + bob - 6, 4, 12);
      }
      ctx.restore();
    }

    // enemy bullets
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const b of this.bullets) {
      const spr = glowSprite(b.color);
      const s = b.r * 5;
      ctx.drawImage(spr, b.x - camX - s / 2, b.y - camY - s / 2, s, s);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(b.x - camX, b.y - camY, b.r * 0.55, 0, TAU);
      ctx.fill();
    }
    // player bullets
    for (const b of this.playerBullets) {
      const spr = glowSprite(b.color);
      const s = b.r * 5;
      ctx.drawImage(spr, b.x - camX - s / 2, b.y - camY - s / 2, s, s);
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(b.x - camX, b.y - camY, 2, 0, TAU);
      ctx.fill();
    }
    ctx.restore();

    // drain / support tether beams
    for (const e of this.enemies) {
      if ((e.typeId === 'leech' || e.typeId === 'drainSpire') && e.draining) {
        ctx.save();
        ctx.globalAlpha = 0.5 + 0.2 * Math.sin(this.time * 20);
        ctx.strokeStyle = '#818cf8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(e.x - camX, e.y - camY);
        ctx.lineTo(this.player.x - camX, this.player.y - camY);
        ctx.stroke();
        ctx.restore();
      }
      if (e.typeId === 'aegisDrone' && e.tether && this.enemies.includes(e.tether)) {
        ctx.save();
        ctx.globalAlpha = 0.45;
        ctx.strokeStyle = '#93c5fd';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        ctx.moveTo(e.x - camX, e.y - camY);
        ctx.lineTo(e.tether.x - camX, e.tether.y - camY);
        ctx.stroke();
        ctx.restore();
      }
    }

    // enemies (golden daemons get a shimmering halo + orbiting sparkles first)
    for (const e of this.enemies) {
      if (e.golden) {
        const gx = e.x - camX, gy = e.y - camY, gr = e.radius * 2.6;
        const spr = glowSprite('#ffd75e');
        ctx.save();
        ctx.globalAlpha = 0.75 + 0.25 * Math.sin(this.time * 6);
        ctx.drawImage(spr, gx - gr, gy - gr, gr * 2, gr * 2);
        ctx.fillStyle = '#fff8d0';
        for (let i = 0; i < 3; i++) {
          const a = this.time * 3 + (TAU * i) / 3, sr = e.radius + 7;
          ctx.beginPath(); ctx.arc(gx + Math.cos(a) * sr, gy + Math.sin(a) * sr, 2, 0, TAU); ctx.fill();
        }
        ctx.restore();
      }
      e.draw(ctx, camX, camY);
    }

    // player
    this.player.draw(ctx, camX, camY, this);

    // companion pet — floats at the ship's flank, trailing slightly behind
    if (!this.isCoop && this.game.meta && this.game.meta.currentPet) {
      const petId = this.game.meta.currentPet();
      const pet = petId && PETS.find((p) => p.id === petId);
      if (pet) {
        const off = this.player.aim + Math.PI * 0.78;
        const px = this.player.x + Math.cos(off) * 34 - camX;
        const py = this.player.y + Math.sin(off) * 34 - camY;
        drawPet(ctx, pet, px, py, this.time, this.player.aim);
      }
    }

    // name + title tag over the ship — every run wears your identity now
    if (!this.isCoop && this.game.displayName) {
      const nm = this.game.displayName();
      if (nm) {
        const title = (this.game.displayTitle && this.game.displayTitle()) || '';
        const px = this.player.x - camX, py = this.player.y - camY;
        ctx.save();
        ctx.textAlign = 'center';
        if (title) {
          ctx.font = '600 11px Rajdhani, "IBM Plex Sans KR", sans-serif';
          ctx.fillStyle = '#ffd75e';
          ctx.shadowColor = '#ffd75e'; ctx.shadowBlur = 8;
          ctx.fillText(`⟨ ${title} ⟩`, px, py - 44);
          ctx.shadowBlur = 0;
        }
        ctx.font = '600 12px Rajdhani, "IBM Plex Sans KR", sans-serif';
        ctx.fillStyle = 'rgba(216,244,255,0.85)';
        ctx.fillText(nm, px, py - (title ? 30 : 34));
        ctx.restore();
      }
    }

    // effects on top
    this.effects.draw(ctx, camX, camY);

    // tutorial banner overlay
    if (this.tutorialActive && this.tutorial) this.tutorial.draw(ctx, canvasW, canvasH);
  }
}
