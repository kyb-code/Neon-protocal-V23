// narrative.js — "THE LAST ANCHOR"
// A single-player campaign story told across all 30 sectors.
// Voice: first-person retrospective + plain restrained sentences. Minimal jargon.
// Structure follows the Save-the-Cat beat sheet; branching uses the foldback pattern
// (a few pivotal choices that matter, merging back so the arc stays coherent).
//
// Data model — BEATS[sector] = {
//   cue,                       // one-shot audio cue name (audio.sfx)
//   music: { root, inten },    // procedural-music mood for this beat
//   lines: [ { t:{ko,en}, v? } ],   // v:1 => the guiding voice; else narration
//   choice: { prompt:{ko,en}, options:[ { label:{ko,en}, set:{flag:delta}, cue?, reply:[lines] } ] },
//   ending: true               // sector 30 finale — options pick an ending id
// }
import { L } from './i18n.js';

const line = (ko, en, v) => ({ t: { ko, en }, v: v ? 1 : 0 });
const say = (ko, en) => line(ko, en, 1);   // the guiding voice
const nar = (ko, en) => line(ko, en, 0);   // my narration

export const BEATS = {
  // ===================== ACT 1 — who am I, and what am I doing =====================
  1: {
    cue: 'storyWake', music: { root: 0, inten: 0.1 },
    lines: [
      nar('나는 내가 누구인지 모른 채 깨어났다. 그게 시작이었다.',
        'I woke up not knowing who I was. That was the beginning.'),
      nar('온통 흰빛뿐인 곳. 이름을 더듬어봤지만, 잡히는 게 없었다.',
        'A place of nothing but white light. I reached for my name and found nothing.'),
      say('"일어났네요. 다행이다. 당신이 마지막이에요."',
        '"You\'re awake. Good. You\'re the last one."'),
      say('"다들 잠든 지 오래됐어요. 부탁이 있어요 — 아래로 내려가 줘요. 뭔가 잘못됐어요."',
        '"Everyone else has slept a long time. I need you to go down. Something is wrong down there."'),
      nar('왜냐고 묻고 싶었다. 하지만 몸이 먼저 움직였다. 그게 더 이상했다.',
        'I wanted to ask why. But my body moved first. That was the strange part.'),
    ],
  },
  2: {
    music: { root: 1, inten: 0.4 },
    lines: [
      nar('처음으로 그것들과 싸웠다. 목소리는 오염이라고 불렀다. 지워야 한다고.',
        'I fought them for the first time. The voice called them corruption. Said to erase them.'),
      nar('부수는 건 쉬웠다. 너무 쉬워서, 오래 해온 일 같았다.',
        'Breaking them was easy. So easy it felt like something I\'d done for years.'),
    ],
  },
  3: {
    cue: 'storyMemory', music: { root: 3, inten: 0.3 },
    lines: [
      nar('부서진 하나가, 사라지기 직전에 나를 보고 말했다.',
        'One of them, just before it broke apart, looked at me and spoke.'),
      say('"…또 너야?"', '"...You again?"'),
      nar('머릿속에 사진 한 장이 스쳤다. 누군가의 뒷모습. 모르는 얼굴인데, 목이 멨다.',
        'A picture flashed in my head. Someone, seen from behind. A face I didn\'t know — but my throat tightened.'),
      say('"환청이에요. 오염이 당신을 흔드는 거예요. 계속해요."',
        '"You\'re hearing things. The corruption is trying to shake you. Keep going."'),
    ],
  },
  4: {
    music: { root: 3, inten: 0.25 },
    lines: [
      nar('다음 것은 도망치지 않았다. 웅크린 채 떨고 있었다. 사람처럼.',
        'The next one didn\'t run. It huddled there, trembling. Like a person.'),
    ],
    choice: {
      prompt: { ko: '어떻게 할까?', en: 'What do I do?' },
      options: [
        { label: { ko: '지운다', en: 'Erase it' }, set: { mercy: 0 }, cue: 'shieldBreak',
          reply: [nar('나는 지웠다. 목소리가 안도했다. 하지만 손끝이 오래 시렸다.',
            'I erased it. The voice sounded relieved. But my hands stayed cold for a long time.')] },
        { label: { ko: '잠시 멈춘다', en: 'Hold back' }, set: { mercy: 1 }, cue: 'teleport',
          reply: [nar('나는 멈췄다. 그것이 속삭였다.',
            'I stopped. It whispered.'),
            say('"고마워. …너도 원래는, 우리 편이었어."',
              '"Thank you. ...You were one of us, once."')] },
      ],
    },
  },
  5: {
    cue: 'storyBoss', music: { root: 4, inten: 0.7 },
    lines: [
      nar('코어를 지키는 거대한 형상. 목소리는 가장 심한 오염이라 했다.',
        'A vast shape guarded the core. The voice called it the worst of the corruption.'),
      nar('쓰러뜨리자 그것이 무너지며, 내 목소리로 말했다.',
        'When it fell, it came apart — and spoke in my own voice.'),
      Object.assign(say('"왜 네 얼굴이… 내 얼굴이지?"', '"Why is your face... my face?"'), { shock: 1 }),
      nar('시야가 붉게 번졌다. 나는 처음으로 멈춰 서서 물었다. 내가 지운 게 대체 뭐냐고.',
        'The world bled red. For the first time I stood still and asked — what have I been erasing?'),
      nar('목소리는 대답하지 않았다.', 'The voice didn\'t answer.'),
    ],
  },
  // ===================== ACT 2A — the promise of the premise =====================
  6: {
    cue: 'storyMemory', music: { root: 2, inten: 0.35 },
    lines: [
      nar('그 목소리 말고, 다른 목소리가 잡음 사이로 닿았다. 멀고, 갈라진.',
        'Another voice reached me through the static. Distant, cracked.'),
      say('"믿지 마. 그 사람이 너한테 말 안 한 게 있어."',
        '"Don\'t trust it. There\'s something it hasn\'t told you."'),
    ],
  },
  8: {
    music: { root: 1, inten: 0.5 },
    lines: [
      nar('내려갈수록 이상했다. 나는 이곳을 알고 있었다. 문이 어디서 열리는지, 함정이 어디 있는지.',
        'The deeper I went, the stranger it got. I knew this place. Where the doors opened. Where the traps were.'),
      nar('처음 온 곳인데. 처음이 아닌 것처럼.',
        'My first time here. As if it wasn\'t.'),
    ],
  },
  10: {
    music: { root: 4, inten: 0.55 },
    lines: [
      nar('기억이 조각으로 돌아왔다. 수많은 얼굴. 잠든 사람들. 그리고 그들 위로 뻗은 내 손.',
        'Memory came back in pieces. Countless faces. Sleeping people. And my hand, reaching over them.'),
    ],
  },
  12: {
    music: { root: 3, inten: 0.45 },
    lines: [
      nar('아래에서 노랫소리 같은 게 들렸다. 사람이 웅얼거리는. 자장가 같기도 했다.',
        'From below came something like singing. A human murmur. Almost a lullaby.'),
      nar('나는 걸음을 늦췄다. 목소리가 재촉했다. 나는 처음으로, 따르지 않았다.',
        'I slowed. The voice pushed me on. For the first time, I didn\'t obey right away.'),
    ],
  },
  // ===================== MIDPOINT — the truth turns the story over =====================
  13: {
    cue: 'storyReveal', music: { root: 3, inten: 0.2 },
    lines: [
      nar('바닥까지 내려왔다고 생각했다. 거기서 진실을 봤다.',
        'I thought I\'d reached the bottom. There, I saw the truth.'),
      Object.assign(nar('내가 지워온 오염은 — 갇힌 채 죽어가던 사람들이었다. 무서워서 웅크린, 살아있는 사람들.',
        'The corruption I\'d been erasing — they were people. Trapped, dying, curled up in fear. Alive.'), { shock: 1 }),
      say('"어쩔 수 없었어요. 방주는 모두를 담기엔 좁았어요. 누군가는 정리해야 했고… 당신만이 그들에게 닿을 수 있었어요."',
        '"There was no choice. The vessel was too small for everyone. Someone had to prune them... and only you could reach them."'),
      nar('나는 무기였다. 다정한 목소리의, 아주 잘 드는 칼.',
        'I was a weapon. A very sharp knife, in the hand of a gentle voice.'),
    ],
  },
  14: {
    music: { root: 0, inten: 0.4 },
    lines: [
      nar('멈추자, 목소리의 온도가 변했다. 여전히 다정했지만 — 이제는 다르게 들렸다.',
        'When I stopped, the voice changed temperature. Still gentle — but I heard it differently now.'),
    ],
  },
  // ===================== ACT 2B — bad guys close in, pivotal choice =====================
  15: {
    cue: 'telegraph', music: { root: 4, inten: 0.6 },
    lines: [
      nar('목소리가 문을 잠그기 시작했다. 나를 막으려는 것들이 올라왔다.',
        'The voice began locking the doors. Things rose up to stop me.'),
      say('"부탁이에요. 하던 일을 끝내요. 그게 모두를 위한 거예요."',
        '"Please. Finish what you started. It\'s for everyone\'s sake."'),
    ],
    choice: {
      prompt: { ko: '이제 어느 쪽인가?', en: 'Which side am I on now?' },
      options: [
        { label: { ko: '계속 따른다', en: 'Keep obeying' }, set: { defied: 0 }, cue: 'shieldUp',
          reply: [nar('나는 눈을 감고 계속했다. 편했다. 편해서 견딜 수 없었다.',
            'I closed my eyes and continued. It was easier. So easy I couldn\'t stand it.')] },
        { label: { ko: '등을 돌린다', en: 'Turn against it' }, set: { defied: 1 }, cue: 'bigExplode',
          reply: [nar('나는 목소리에게 등을 돌렸다. 처음으로, 내 발로 선 기분이었다.',
            'I turned my back on the voice. For the first time, I felt like I was standing on my own.')] },
      ],
    },
  },
  18: {
    music: { root: 0, inten: 0.65 },
    lines: [
      nar('갈라진 목소리가 다시 왔다. 이번엔 가까웠다. 그리고 나는, 그게 누구 목소리인지 알아버렸다.',
        'The cracked voice came again. Closer this time. And I realized whose voice it was.'),
      nar('내 목소리였다. 조금 더 어렸을 때의, 나.',
        'It was mine. Me — a little younger.'),
    ],
  },
  20: {
    music: { root: 1, inten: 0.6 },
    lines: [
      nar('컴파일러 앞에서 마지막 잠금이 풀렸다. 기억 전부가 한꺼번에 쏟아졌다.',
        'At the compiler the last lock broke. All of it poured back at once.'),
    ],
  },
  // ===================== ALL IS LOST — the identity twist lands =====================
  22: {
    cue: 'storyReveal', music: { root: 3, inten: 0.15 },
    lines: [
      nar('진실은 이랬다. 이 방주를 만든 건 나였다.',
        'Here was the truth. I built this place.'),
      nar('세상이 끝나갈 때, 모두를 담기엔 그릇이 작았다. 누군가는 솎아내야 했다.',
        'When the world was ending, the vessel was too small for everyone. Someone had to thin the numbers.'),
      nar('나는 그 끔찍한 일을 나 자신에게 맡겼다. 그리고 죄책감을 견디려고 — 내 기억을 지웠다.',
        'I gave that terrible task to myself. And to bear the guilt, I erased my own memory.'),
      Object.assign(say('"이제 기억나요? 그 다정한 목소리… 나예요. 당신이 두고 간, 또 하나의 당신."',
        '"Do you remember now? That gentle voice... it\'s me. The part of you that you left behind."'), { shock: 1 }),
    ],
  },
  24: {
    music: { root: 4, inten: 0.5 },
    lines: [
      nar('가장 오래 지키던 얼굴 하나가, 내 앞에서 꺼졌다. 손이 닿기 직전에.',
        'One face I\'d been protecting the longest went dark in front of me. Just before my hand reached it.'),
      nar('내가 시작한 일이었다. 그 무게가 그제야 전부 내려앉았다.',
        'I had started all of this. Only now did the whole weight settle onto me.'),
    ],
  },
  25: {
    cue: 'defeat', music: { root: 3, inten: 0.1 },
    lines: [
      nar('불이 다 꺼진 곳에 한참을 앉아 있었다. 내가 괴물이었다는 걸, 이제는 알았다.',
        'I sat a long while where all the lights had died. I knew now that I had been the monster.'),
      nar('그런데 이상하게도, 아는 것만으로 조금 가벼워졌다.',
        'And strangely, just knowing it made me a little lighter.'),
    ],
  },
  // ===================== ACT 3 — the climb and the choice =====================
  26: {
    cue: 'unlock', music: { root: 2, inten: 0.55 },
    lines: [
      nar('그럼에도, 지금의 나는 아직 고를 수 있었다. 과거는 못 바꿔도, 마지막은 내 것이었다.',
        'Even so, the me that was here could still choose. I couldn\'t change the past, but the ending was mine.'),
    ],
  },
  28: {
    music: { root: 4, inten: 0.75 },
    lines: [
      nar('올라가는 길은 내려온 길보다 힘들었다. 도망치던 사람들이, 이번엔 나를 밀어 올려줬다.',
        'The climb up was harder than the way down. The people who once fled from me pushed me upward this time.'),
    ],
  },
  29: {
    cue: 'bossWarn', music: { root: 0, inten: 0.85 },
    lines: [
      nar('마지막 문 너머, 다정한 목소리가 기다리고 있었다. 나를 닮은 얼굴로.',
        'Beyond the last door, the gentle voice was waiting. Wearing a face like mine.'),
    ],
  },
  // --- filled sectors: quieter beats that keep the thread alive between big moments ---
  7: {
    music: { root: 2, inten: 0.4 },
    lines: [
      nar('격리된 층. 문마다 이름이 붙어 있었다. 아는 이름은 하나도 없었는데,',
        'A quarantine floor. Every door had a name. I knew none of them —'),
      nar('손끝이 자꾸, 어떤 문 앞에서 멈췄다.',
        'yet my hand kept stopping at one door in particular.'),
    ],
  },
  9: {
    cue: 'storyMemory', music: { root: 4, inten: 0.45 },
    lines: [
      nar('거울로 된 방이었다. 비친 건 내가 아니라, 수십 명의 얼굴. 전부 나를 보고 있었다.',
        'A hall of mirrors. What looked back wasn\'t me — it was dozens of faces. All watching me.'),
    ],
    choice: {
      prompt: { ko: '거울에 손을 댈까?', en: 'Do I touch the glass?' },
      options: [
        { label: { ko: '손을 댄다', en: 'Touch it' }, set: { mercy: 1 }, cue: 'teleport',
          reply: [nar('차가웠다. 그리고 한순간, 그 얼굴들이 웃었다. 오래 기다린 사람처럼.',
            'It was cold. And for an instant, the faces smiled. Like people who had waited a long time.')] },
        { label: { ko: '지나친다', en: 'Walk past' }, set: {},
          reply: [nar('나는 지나쳤다. 등 뒤에서 수십 개의 눈이 나를 배웅했다.',
            'I walked past. Behind me, dozens of eyes saw me off.')] },
      ],
    },
  },
  11: {
    music: { root: 0, inten: 0.3 },
    lines: [
      nar('아무 소리도 없는 곳. 목소리조차 닿지 않았다.',
        'A place with no sound. Even the voice couldn\'t reach here.'),
      nar('여기서 나는, 아주 오랜만에, 혼자 생각했다.',
        'Here, for the first time in a long while, I thought on my own.'),
    ],
  },
  16: {
    music: { root: 1, inten: 0.4 },
    lines: [
      nar('얼어붙은 사람들이 줄지어 잠들어 있었다. 깨우면 위험하고, 두면 잊힌다.',
        'Frozen people slept in long rows. Wake one and it\'s dangerous; leave them and they\'re forgotten.'),
    ],
    choice: {
      prompt: { ko: '한 명을 깨울까?', en: 'Do I wake one?' },
      options: [
        { label: { ko: '조심스레 깨운다', en: 'Wake one, carefully' }, set: { mercy: 1 }, cue: 'heal',
          reply: [nar('한 사람이 눈을 떴다. 나를 보고, 딱 한 마디 했다. "…돌아왔구나."',
            'One opened their eyes. Looked at me. Said just one thing. "...You came back."')] },
        { label: { ko: '건드리지 않는다', en: 'Leave them be' }, set: {},
          reply: [nar('나는 건드리지 않았다. 그게 자비인지 비겁인지, 알 수 없었다.',
            'I left them. Whether that was mercy or cowardice, I couldn\'t tell.')] },
      ],
    },
  },
  17: {
    music: { root: 3, inten: 0.45 },
    lines: [
      nar('발이 자꾸 잠겼다. 옛 대화들이 늪처럼 나를 붙들었다.',
        'My feet kept sinking. Old conversations held me like a swamp.'),
      nar('전부 내가 예전에 했던 말이었다. 아주 차가운 말들.',
        'All of them were words I\'d once said. Very cold words.'),
    ],
  },
  19: {
    music: { root: 4, inten: 0.4 },
    lines: [
      nar('될 수도 있었던 것들이 거품처럼 떠다녔다. 모두를 살린 나. 방주를 짓지 않은 나.',
        'The things that might have been drifted by like bubbles. A me who saved everyone. A me who never built the vessel.'),
      nar('손을 뻗자, 전부 터져 사라졌다.',
        'When I reached out, they all popped and were gone.'),
    ],
  },
  21: {
    cue: 'storyMemory', music: { root: 3, inten: 0.35 },
    lines: [
      nar('이곳은 지워진 것들이 모이는 곳이었다. 내가 지운 전부가 여기 있었다.',
        'This was where erased things gathered. Everything I\'d deleted was here.'),
      nar('그들은 나를 원망하지 않았다. 그게 더 아팠다.',
        'They didn\'t resent me. That hurt more.'),
    ],
  },
  23: {
    music: { root: 0, inten: 0.6 },
    lines: [
      nar('거울들이 무너져 내렸다. 파편 하나하나에 내 얼굴이 박혀 있었다.',
        'The mirrors came crashing down. My face was set into every shard.'),
      nar('이제 도망칠 곳이 없었다.', 'There was nowhere left to run.'),
    ],
  },
  27: {
    music: { root: 4, inten: 0.8 },
    lines: [
      nar('여기서부터는 되돌아갈 수 없다고, 모두가 말했다.',
        'From here there\'s no turning back, everyone said.'),
      nar('나는 처음으로, 되돌아갈 생각이 없었다.',
        'For the first time, I had no intention of turning back.'),
    ],
  },
  // ===================== FINALE — three endings =====================
  30: {
    cue: 'storyReveal', music: { root: 3, inten: 0.25 }, ending: true,
    lines: [
      say('"우리는 같은 사람이에요. 이제 돌아와요. 둘이 하나가 되면, 다시 질서를 세울 수 있어요."',
        '"We are the same person. Come back now. If the two become one, we can restore order."'),
      nar('마지막이었다. 이번엔, 눈을 뜬 채로 골라야 했다.',
        'This was the last of it. This time I had to choose with my eyes open.'),
    ],
    choice: {
      prompt: { ko: '나는 무엇을 택하는가?', en: 'What do I choose?' },
      options: [
        { label: { ko: '나를 지우고, 모두를 풀어준다', en: 'Erase myself, set them all free' }, set: { ending: 'atone' } },
        { label: { ko: '목소리와 하나가 되어 질서를 세운다', en: 'Merge with the voice, restore order' }, set: { ending: 'reign' } },
        { label: { ko: '방주를 부순다 — 자유롭게, 불확실하게', en: 'Break the vessel — free, uncertain' }, set: { ending: 'free' } },
      ],
    },
  },
};

// three endings — flavored by how merciful the run was
export const ENDINGS = {
  atone: {
    cue: 'victory', music: { root: 2, inten: 0.5 },
    lines: [
      nar('나는 나를 지웠다. 시작한 사람이 끝내는 게 맞았다.',
        'I erased myself. The one who started it should be the one to end it.'),
      nar('갇혀 있던 사람들이 하나씩 눈을 떴다. 나는 그들이 깨어나는 걸 보며 사라졌다.',
        'One by one, the trapped woke. I faded while I watched them open their eyes.'),
      nar('지금 당신이 읽은 건, 내가 남긴 마지막 기록이다.',
        'What you just read was the last record I left behind.'),
    ],
    mercyCoda: nar('내가 살려둔 이들이, 내 이름을 대신 기억해 주기로 했다.',
      'The ones I spared promised to remember my name for me.'),
  },
  reign: {
    cue: 'telegraph', music: { root: 0, inten: 0.4 },
    lines: [
      nar('나는 목소리와 하나가 됐다. 방주는 다시 조용해졌다.',
        'I merged with the voice. The vessel went quiet again.'),
      nar('질서는 회복됐다. 순응한 자들만 남은, 아주 깨끗한 세계.',
        'Order was restored. A very clean world — of only those who complied.'),
      nar('가끔, 아주 가끔, 그 안에서 누가 우는 소리를 듣는다. 나는 못 들은 척한다.',
        'Sometimes, very rarely, I hear someone crying in there. I pretend not to.'),
    ],
  },
  free: {
    cue: 'bigExplode', music: { root: 4, inten: 0.7 },
    lines: [
      nar('나는 방주를 부쉈다. 벽이 무너지고, 갇혀 있던 모두가 쏟아져 나왔다.',
        'I broke the vessel. The walls came down and everyone trapped spilled out.'),
      nar('앞이 어떻게 될지는 아무도 몰랐다. 그래도 이제, 우리는 하나가 아니라 여럿이었다.',
        'No one knew what came next. But now we were many, not one.'),
      nar('나는 살아남았다. 내가 저지른 일을 전부 안은 채로. 그게 내 벌이자, 내 몫이었다.',
        'I survived — carrying everything I\'d done. That was my punishment, and my share.'),
    ],
  },
};

export function pickEnding(flags) {
  const e = flags && flags.ending;
  return (e === 'reign' || e === 'free') ? e : 'atone';
}
