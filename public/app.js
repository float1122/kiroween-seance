/* Séance flow: API with clearly marked demo fallback; real public-domain quotes only. */
"use strict";

// Set before ship: the recorded demo video shown when the daily cap is hit.
const DEMO_VIDEO_URL = "https://youtu.be/4xaR3sn6nXA";
const REDUCED_MOTION = window.matchMedia("(prefers-reduced-motion: reduce)");
const lang = /^ko/i.test(navigator.languages?.[0] || navigator.language || "") ? "ko" : "en";
const STRINGS = {
  en: {
    subtitle: "Ask the dead. They are kinder than you fear.",
    ask: "Ask the dead",
    placeholder: "One worry, in one line…",
    summon: "Summon",
    again: "Ask again",
    waiting: "The veil thins…",
    arriving: (name) => "The planchette stirs… " + name + " draws near.",
    empty: "Whisper something first — the dead cannot hear silence.",
    tooLong: "Keep it to 200 characters; long worries drown out the spirits.",
    rest: "The spirits rest. Come back tomorrow.",
    demoLink: "Watch the séance demo",
    demo: "A rehearsal by candlelight (demo mode — the beyond is not yet connected). Demo séance: real quotes, imagined words.",
    fallback: "The spirits are silent for now; the candle burns on.",
    repliesTo: (name) => "replies to " + name,
    source: "(source)",
    planchette: "Planchette on the ouija board",
    candles: "Three candles, one for each summoned philosopher",
    candlesMany: "Candles, one for each summoned philosopher",
    cards: "Answers from the dead",
    credit: "made by FLOAT",
    moreEntries: "more entries",
    share: "Share",
    save: "Save image",
    more: "Ask another philosopher",
    copied: "Link copied",
    shareError: "The link would not hold. Try again in a moment.",
    moreError: "No one else answered this time. Try again in a moment.",
    saveError: "The image would not form. Try again in a moment.",
    faded: "This séance has faded; ask again to share.",
  },
  ko: {
    title: "철학자들의 강령회",
    subtitle: "망자들에게 물어보세요. 생각보다 다정한 이들이에요.",
    ask: "망자들에게 묻기",
    placeholder: "마음에 걸리는 일 하나를 한 줄로…",
    summon: "불러내기",
    again: "다시 묻기",
    waiting: "저편을 가린 장막이 옅어져요…",
    arriving: (name) => "지시판이 움직여요… " + name + "가 다가와요.",
    empty: "먼저 한마디 속삭여 주세요. 아무 말도 없으면 망자들도 들을 수 없어요.",
    tooLong: "200자 안으로 들려주세요. 이야기가 너무 길면 영혼들의 목소리가 묻혀요.",
    rest: "영혼들은 쉬고 있어요. 내일 다시 찾아와 주세요.",
    demoLink: "강령회 시연 영상을 보세요",
    demo: "지금은 촛불 아래서 강령회를 연습하는 시연 모드예요. 아직 저편과 이어지지 않았어요. 인용문은 실제 저작에서 가져왔고, 대답은 상상으로 지었어요.",
    fallback: "영혼들은 잠시 말이 없어요. 촛불은 여전히 타오르고 있어요.",
    repliesTo: (name) => name + "에게 보내는 답",
    source: "(출처)",
    translationCredit: "영역본을 바탕으로 FLOAT가 옮김",
    planchette: "위자 보드 위의 지시판",
    candles: "불러낸 철학자마다 하나씩 놓인 초 세 자루",
    candlesMany: "불러낸 철학자마다 하나씩 놓인 초",
    cards: "망자들의 대답",
    credit: "FLOAT 제작",
    moreEntries: "다른 출품작 보기",
    share: "공유하기",
    save: "이미지 저장",
    more: "다른 철학자에게 더 묻기",
    copied: "링크를 복사했어요",
    shareError: "링크를 만들지 못했어요. 잠시 뒤 다시 해 주세요.",
    moreError: "이번엔 아무도 답하지 않았어요. 잠시 뒤 다시 해 주세요.",
    saveError: "이미지를 만들지 못했어요. 잠시 뒤 다시 해 주세요.",
    faded: "시간이 지나 이 강령회는 흩어졌어요. 다시 물어보면 공유할 수 있어요.",
  },
};
const strings = STRINGS[lang];

/* Fixed roster (must match quotes.json); demo quotes: copied from data/quotes.json (verified word for word, scripts/verify_quotes.py). */
const ROSTER = {
  seneca: {
    name: "Seneca",
    name_ko: "세네카",
    demoAnswer: "You fear a thing that has not yet arrived, and so you meet it twice: once in imagination, once in life. Draw the worry into the light, look at its true size, and it will shrink.",
    demoAnswer_ko: "아직 닥치지 않은 일을 두려워하면 그 일을 두 번 겪어요. 상상 속에서 한 번, 살아가며 또 한 번이죠. 그 걱정을 환한 곳으로 데려와 실제로 얼마나 큰지 보세요. 그러면 걱정도 작아질 거예요.",
    quote: {
      id: "seneca-01",
      work: "Letters to Lucilius, Letter 13",
      work_ko: "루킬리우스에게 보내는 편지 13",
      translator: "Richard Mott Gummere",
      source_url: "https://en.wikisource.org/wiki/Moral_letters_to_Lucilius/Letter_13",
      text: "There are more things, Lucilius, likely to frighten us than there are to crush us; we suffer more often in imagination than in reality.",
      text_ko: "루킬리우스여, 우리를 짓누를 만한 일보다 우리에게 겁을 줄 만한 일이 더 많다. 우리는 현실에서보다 상상 속에서 더 자주 고통받는다.",
    },
  },
  marcus: {
    name: "Marcus Aurelius",
    name_ko: "마르쿠스 아우렐리우스",
    demoAnswer: "The world gives and the world takes, and neither is a judgment of you. You cannot command what happens, only what you make of it. Begin each morning as if it were your whole task.",
    demoAnswer_ko: "세상은 내어 주기도 하고 앗아 가기도 해요. 어느 쪽도 당신을 두고 내린 판결은 아니에요. 어떤 일이 닥칠지는 정할 수 없어도 그 일을 어떻게 받아들일지는 당신 몫이에요. 아침마다 그 아침을 맞는 일이 당신이 할 일의 전부인 듯 하루를 열어 보세요.",
    quote: {
      id: "marcus-01",
      work: "Meditations, Book IV",
      work_ko: "명상록 4권",
      translator: "George Long",
      source_url: "https://www.gutenberg.org/ebooks/15877",
      text: "If thou art pained by any external thing, it is not this thing that disturbs thee, but thy own judgment about it.",
      text_ko: "네 밖에 있는 어떤 것 때문에 괴롭다면, 너를 뒤흔드는 것은 그것 자체가 아니라 그것에 대해 네가 내린 판단이다.",
    },
  },
  epictetus: {
    name: "Epictetus",
    name_ko: "에픽테토스",
    demoAnswer: "I was a slave, and I learned that freedom lives in the will, not in circumstances. Ask of each trouble: is this within my power, or is it not? Then tend only the garden that is yours.",
    demoAnswer_ko: "저는 한때 노예였어요. 그때 자유가 깃드는 곳은 처지가 아니라 의지라는 걸 배웠어요. 어려움이 닥칠 때마다 이게 내 힘이 닿는 일인지 물어보세요. 그런 다음 당신 몫의 정원만 가꾸세요.",
    quote: {
      id: "epictetus-01",
      work: "The Enchiridion, V",
      work_ko: "엥케이리디온 5장",
      translator: "Thomas Wentworth Higginson",
      source_url: "https://www.gutenberg.org/ebooks/45109",
      text: "Men are disturbed not by things, but by the views which they take of things.",
      text_ko: "사람의 마음을 어지럽히는 것은 사물 자체가 아니라 그 사물을 바라보는 관점이다.",
    },
  },
  schopenhauer: {
    name: "Schopenhauer",
    name_ko: "쇼펜하우어",
    demoAnswer: "I will not lie to you: life is want, and when want is quiet it becomes boredom. But knowing this, you may pity the race and be gentle with yourself. Keep a warm room, and the short view.",
    demoAnswer_ko: "솔직히 말할게요. 삶은 갈망이고, 갈망이 잠잠해지면 권태가 돼요. 그걸 알고 나면 사람들을 가엾게 여기고 자기 자신에게도 다정해질 수 있어요. 방은 따뜻하게 해 두고, 너무 먼 앞날까지 내다보지는 말아요.",
    quote: {
      id: "schopenhauer-02",
      work: "Studies in Pessimism: On the Sufferings of the World",
      work_ko: "염세주의 연구: 세상의 고통에 대하여",
      translator: "T. Bailey Saunders",
      source_url: "https://www.gutenberg.org/ebooks/10732",
      text: "You may look upon life as an unprofitable episode, disturbing the blessed calm of non-existence.",
      text_ko: "삶이란 비존재의 복된 고요를 어지럽히는 무익한 한 대목이라고 볼 수도 있다.",
    },
  },
  buddha: {
    name: "Buddha",
    name_ko: "붓다",
    demoAnswer: "Your worry is a fire fed by wood you carry yourself. Set the wood down; the fire has nothing left to burn. All that you are began in thought, and thought can be turned, gently.",
    demoAnswer_ko: "당신의 걱정은 당신이 손수 져 나르는 장작을 먹고 타는 불이에요. 장작을 내려놓으면 불은 더 태울 게 없어요. 지금의 당신을 이룬 모든 것은 생각에서 시작됐고, 그 생각의 방향도 부드럽게 바꿀 수 있어요.",
    quote: {
      id: "buddha-01",
      work: "The Dhammapada, Verse 1",
      work_ko: "법구경 1게",
      translator: "F. Max Müller",
      source_url: "https://www.gutenberg.org/ebooks/2017",
      text: "All that we are is the result of what we have thought: it is founded on our thoughts, it is made up of our thoughts.",
      text_ko: "우리라는 존재의 모든 것은 우리가 해 온 생각의 결과다. 그것은 우리의 생각에 바탕을 두고 있으며 우리의 생각으로 이루어져 있다.",
    },
  },
};

// Reaction openers for the second and third philosophers (demo mode).
const REACTIONS = {
  en: [
    "{prev} speaks as the grave has taught him: patiently. I will add what I saw from where I stood.",
    "I heard {prev} through the veil, and I do not disagree. But listen, living one, to what I know.",
    "{prev} is generous with the living, as always. Now let me hold the lamp a while.",
    "Even here, {prev} and I argued for centuries about this. Tonight I will be brief.",
  ],
  ko: [
    "무덤에서 배운 인내가 {prev}의 말에도 배어 있네요. 제가 서 있던 자리에서 보았던 것도 들려드릴게요.",
    "장막 너머로 {prev}의 말을 들었어요. 저도 같은 생각이에요. 살아 있는 이여, 제가 아는 이야기도 들어 보세요.",
    "{prev}는 늘 그렇듯 살아 있는 이들에게 너그럽네요. 이제 제가 잠시 등불을 들어 볼게요.",
    "이곳에서도 {prev}와 저는 이 일을 두고 몇 세기를 다퉜어요. 오늘 밤엔 짧게 말할게요.",
  ],
};

const els = {
  form: document.getElementById("ask"),
  input: document.getElementById("worry"),
  button: document.getElementById("summon"),
  error: document.getElementById("askError"),
  cards: document.getElementById("cards"),
  status: document.getElementById("status"),
  ring: document.getElementById("ring"),
  planchette: document.getElementById("planchette"),
  candles: [1, 2, 3].map((i) => document.getElementById("candle-" + i)),
  candleNames: [1, 2, 3].map((i) => document.getElementById("candle-name-" + i)),
};

function localizePage() {
  document.documentElement.lang = "ko";
  document.querySelector(".title").lang = "en";
  const subtitle = document.getElementById("subtitle");
  const title = document.createElement("p");
  title.className = "title-ko";
  title.textContent = strings.title;
  subtitle.before(title);
  subtitle.textContent = strings.subtitle;
  document.getElementById("askLabel").textContent = strings.ask;
  els.input.placeholder = strings.placeholder;
  els.button.textContent = strings.summon;
  // Use the localized form errors even when the browser's own UI is in English.
  els.form.noValidate = true;
  els.planchette.setAttribute("aria-label", strings.planchette);
  document.getElementById("candles").setAttribute("aria-label", strings.candles);
  els.cards.setAttribute("aria-label", strings.cards);
  document.getElementById("credit").firstChild.textContent = strings.credit + " · ";
  document.getElementById("moreEntries").textContent = strings.moreEntries;
}

function displayName(id) {
  const p = ROSTER[id];
  return p ? (lang === "ko" ? p.name_ko : p.name) : id;
}

const LETTER_POSITIONS = {}; // "A" -> {x, y} percentages within the ring

function buildRing() {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  alphabet.split("").forEach((letter, i) => {
    const angle = (i / alphabet.length) * 2 * Math.PI - Math.PI / 2;
    const x = 50 + 44 * Math.cos(angle);
    const y = 50 + 44 * Math.sin(angle);
    LETTER_POSITIONS[letter] = { x, y };
    const span = document.createElement("span");
    span.className = "letter";
    span.dataset.letter = letter;
    span.textContent = letter;
    span.style.left = x + "%";
    span.style.top = y + "%";
    els.ring.appendChild(span);
  });
}

const letterEl = (letter) => els.ring.querySelector('[data-letter="' + letter + '"]');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function glideToLetter(letter) {
  const pos = LETTER_POSITIONS[letter];
  if (!pos) return;
  const span = letterEl(letter);
  if (span) span.classList.add("glow");
  els.planchette.style.left = pos.x + "%";
  els.planchette.style.top = pos.y + "%";
  await sleep(REDUCED_MOTION.matches ? 0 : 360);
  if (span) setTimeout(() => span.classList.remove("glow"), 400);
}

async function spellName(name) {
  const letters = name.toUpperCase().replace(/[^A-Z]/g, "").split("");
  if (REDUCED_MOTION.matches) { // instant state change, no glide
    const last = LETTER_POSITIONS[letters[letters.length - 1]] || { x: 50, y: 50 };
    els.planchette.style.left = last.x + "%";
    els.planchette.style.top = last.y + "%";
    return;
  }
  for (const letter of letters) await glideToLetter(letter);
}

/* The planchette turns while we wait for the dead (CSS only; reduced motion pulses instead). */
function setWaiting(on) {
  els.planchette.classList.toggle("waiting", on);
}

/* Séances start with three candles; "ask another" adds up to two more. */
function ensureCandle(index) {
  while (els.candles.length <= index) {
    const n = els.candles.length + 1;
    const candle = els.candles[0].cloneNode(true);
    candle.id = "candle-" + n;
    candle.classList.remove("lit", "dimmed");
    const name = candle.querySelector(".candle-name");
    name.id = "candle-name-" + n;
    name.textContent = "?";
    document.getElementById("candles").appendChild(candle);
    els.candles.push(candle);
    els.candleNames.push(name);
  }
  const box = document.getElementById("candles");
  const many = els.candles.length > 3;
  if (many !== box.classList.contains("many")) {
    box.classList.toggle("many", many);
    box.setAttribute("aria-label", many ? strings.candlesMany : strings.candles);
  }
}

/* Back to the three candles of a fresh séance. */
function trimCandles() {
  while (els.candles.length > 3) {
    els.candles.pop().remove();
    els.candleNames.pop();
  }
  const box = document.getElementById("candles");
  if (box.classList.contains("many")) {
    box.classList.remove("many");
    box.setAttribute("aria-label", strings.candles); // back to "three candles"
  }
}

function lightCandle(index, name) {
  ensureCandle(index);
  els.candles[index].classList.add("lit");
  els.candles[index].classList.remove("dimmed");
  els.candleNames[index].textContent = name;
}

/* Candles dim at the end, but the summoned names stay in place. */
function extinguishCandles() {
  els.candles.forEach((c) => { c.classList.remove("lit"); c.classList.add("dimmed"); });
}

function resetPlanchette() {
  els.planchette.style.left = "50%";
  els.planchette.style.top = "50%";
}

/* API call, with a 429-cap throw for the rest message. */
async function fetchSeance(worry) {
  const res = await fetch("/api/seance", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(lang === "ko" ? { worry, lang } : { worry }),
  });
  if (res.status === 429) throw Object.assign(new Error("cap"), { cap: true });
  if (!res.ok) throw new Error("api-" + res.status);
  const data = await res.json();
  if (!data || !Array.isArray(data.answers) || data.answers.length !== 3) throw new Error("malformed");
  const shareId = typeof data.share_id === "string" && /^[A-Za-z0-9_-]{10}$/.test(data.share_id) ? data.share_id : null;
  // Kept in memory only (never storage or the URL): it alone lets this visitor ask another philosopher.
  const ownerToken = shareId && typeof data.owner_token === "string" && /^[A-Za-z0-9_-]{22}$/.test(data.owner_token) ? data.owner_token : null;
  return { source: "api", answers: data.answers, shareId, ownerToken };
}

/* Local rehearsal: 3 of 5, sequenced, real quotes, reactive openers. */
function demoSeance() {
  const pool = Object.keys(ROSTER);
  const picks = [];
  while (picks.length < 3) {
    const id = pool[Math.floor(Math.random() * pool.length)];
    if (!picks.includes(id)) picks.push(id);
  }
  const answers = picks.map((id, i) => {
    const p = ROSTER[id];
    const prevName = i > 0 ? displayName(picks[i - 1]) : null;
    let answer = lang === "ko" ? p.demoAnswer_ko : p.demoAnswer;
    if (prevName) {
      const reactions = REACTIONS[lang];
      const opener = reactions[Math.floor(Math.random() * reactions.length)]
        .replace("{prev}", prevName);
      answer = opener + " " + answer;
    }
    return {
      philosopher: id,
      answer,
      quote_id: p.quote.id,
      quote_text: p.quote.text,
      work: p.quote.work,
      ...(lang === "ko" && { quote_text_ko: p.quote.text_ko, work_ko: p.quote.work_ko }),
      translator: p.quote.translator,
      source_url: p.quote.source_url,
      replies_to: prevName,
    };
  });
  return { source: "demo", answers };
}

// 4.6: a broken philosopher must not dead-end the séance.
function sanitizeAnswers(answers) {
  return answers.map((a) => ({
    philosopher: a.philosopher,
    answer: (typeof a.answer === "string" && a.answer.trim()) || strings.fallback,
    quote_text: typeof a.quote_text === "string" ? a.quote_text : "",
    work: typeof a.work === "string" ? a.work : "",
    quote_text_ko: typeof a.quote_text_ko === "string" ? a.quote_text_ko : "",
    work_ko: typeof a.work_ko === "string" ? a.work_ko : "",
    source_url: typeof a.source_url === "string" ? a.source_url : "",
    translator: typeof a.translator === "string" ? a.translator : "",
    replies_to: typeof a.replies_to === "string" ? a.replies_to : null,
  }));
}

function renderCard(a, philosopherName) {
  const article = document.createElement("article");
  article.className = "card";
  article.tabIndex = 0;
  const head = document.createElement("div");
  head.className = "card-head";
  const name = document.createElement("h2");
  name.className = "card-name";
  name.textContent = philosopherName;
  head.appendChild(name);
  if (a.replies_to) {
    const tag = document.createElement("span");
    tag.className = "card-reply-tag";
    tag.textContent = strings.repliesTo(a.replies_to);
    head.appendChild(tag);
  }
  article.appendChild(head);
  const answer = document.createElement("p");
  answer.className = "card-answer";
  answer.textContent = a.answer;
  article.appendChild(answer);
  const quote = document.createElement("blockquote");
  quote.className = "card-quote";
  if (a.quote_text) {
    if (lang === "ko" && a.quote_text_ko) {
      const translation = document.createElement("p");
      translation.className = "quote-translation";
      translation.textContent = a.quote_text_ko;
      quote.appendChild(translation);
    }
    const text = document.createElement("p");
    if (lang === "ko") {
      text.lang = "en";
      text.className = "quote-original";
    }
    text.textContent = "\u201C" + a.quote_text + "\u201D";
    quote.appendChild(text);
    const cite = document.createElement("cite");
    const link = document.createElement("a");
    link.href = a.source_url || "#";
    link.target = "_blank";
    link.rel = "noopener";
    const work = lang === "ko" ? a.work_ko || a.work : a.work;
    link.textContent = [work, a.translator].filter(Boolean).join(" \u00B7 ");
    cite.appendChild(link);
    cite.appendChild(document.createTextNode(" " + strings.source));
    if (lang === "ko" && a.quote_text_ko) {
      const credit = document.createElement("span");
      credit.className = "translation-credit";
      credit.textContent = strings.translationCredit;
      cite.appendChild(credit);
    }
    quote.appendChild(cite);
  }
  article.appendChild(quote);
  els.cards.appendChild(article);
  requestAnimationFrame(() => article.classList.add("arrived"));
}

async function runSeance(payload) {
  setWaiting(false); // the first philosopher starts spelling
  resetPlanchette();
  els.cards.textContent = "";
  const answers = payload.answers.length === 3 ? sanitizeAnswers(payload.answers) : demoSeance().answers;
  payload.shown = answers;
  for (let i = 0; i < answers.length; i++) {
    const a = answers[i];
    const name = displayName(a.philosopher);
    els.status.textContent = strings.arriving(name);
    lightCandle(i, name); // candle and name appear as the philosopher arrives
    await spellName(ROSTER[a.philosopher]?.name || a.philosopher);
    renderCard(a, name);
    await sleep(REDUCED_MOTION.matches ? 0 : 380);
  }
  await sleep(REDUCED_MOTION.matches ? 0 : 450);
  extinguishCandles();
  resetPlanchette();
}

async function startSeance(worry) {
  els.input.disabled = true; // AC-1.3
  els.button.disabled = true;
  els.error.hidden = true;
  els.status.textContent = strings.waiting;
  hideActions();
  trimCandles();
  setWaiting(true);
  let payload;
  try {
    payload = await fetchSeance(worry);
  } catch (err) {
    if (err.cap) {
      // AC-6.2: warm rest message + demo-video link.
      const link = document.createElement("a");
      link.href = DEMO_VIDEO_URL;
      link.rel = "noopener";
      link.textContent = strings.demoLink;
      els.status.replaceChildren(strings.rest + " ", link, ".");
      setWaiting(false);
      els.input.disabled = false;
      els.button.disabled = false;
      extinguishCandles();
      return;
    }
    // API unavailable or malformed: clearly marked local demo, fails soft.
    payload = demoSeance();
  }
  await runSeance(payload);
  if (payload.source === "demo") {
    els.status.textContent = strings.demo;
  }
  showActions(worry, payload);
  els.input.disabled = false;
  els.button.disabled = false;
  els.button.textContent = strings.again;
  els.input.focus();
}

/* ---------- After a séance: share, save image, ask another ---------- */

const current = { worry: "", answers: [], shareId: null, ownerToken: null };

function actionButton(label) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "action-button";
  b.textContent = label;
  return b;
}

const actions = {
  box: document.createElement("div"),
  share: actionButton(strings.share),
  save: actionButton(strings.save),
  more: actionButton(strings.more),
  note: document.createElement("p"),
};
actions.box.className = "actions";
actions.box.hidden = true;
actions.note.className = "action-note";
actions.note.setAttribute("aria-live", "polite");
actions.box.append(actions.share, actions.save, actions.more, actions.note);
els.cards.after(actions.box);

function hideActions() {
  actions.box.hidden = true;
  actions.note.textContent = "";
}

/* Crisis replies carry no quote at all; they get no buttons. Demo séances get Save image only. */
function showActions(worry, payload) {
  const answers = payload.shown || [];
  const crisis = payload.source === "api" && answers.every((a) => !a.quote_text);
  if (crisis || !answers.length) return;
  current.worry = worry;
  current.answers = answers.slice();
  current.shareId = payload.source === "api" ? payload.shareId || null : null;
  current.ownerToken = current.shareId ? payload.ownerToken || null : null;
  actions.share.hidden = !current.shareId;
  actions.more.hidden = !current.ownerToken || current.answers.length >= Object.keys(ROSTER).length;
  actions.share.disabled = actions.save.disabled = actions.more.disabled = false;
  actions.note.textContent = "";
  actions.box.hidden = false;
}

/* The pending séance expired (one hour): hide the button and say so gently, no retry prompt. */
function showFaded(button) {
  button.hidden = true;
  actions.note.textContent = strings.faded;
}

async function shareSeance() {
  actions.share.disabled = true;
  actions.more.disabled = true; // no "ask another" while the share is being written
  actions.note.textContent = "";
  try {
    const res = await fetch("/api/share", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: current.shareId }),
    });
    if (res.status === 404) {
      showFaded(actions.share);
      return;
    }
    const data = res.ok ? await res.json() : null;
    if (!data || typeof data.url !== "string") throw new Error("share-" + res.status);
    const url = new URL(data.url, location.origin).href;
    if (navigator.share) {
      try {
        await navigator.share({ title: document.title, url });
        return;
      } catch (err) {
        if (err && err.name === "AbortError") return; // the visitor closed the sheet
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      actions.note.textContent = strings.copied;
    } catch {
      actions.note.textContent = url; // no clipboard: show the link to copy by hand
    }
  } catch {
    actions.note.textContent = strings.shareError;
  } finally {
    actions.share.disabled = false;
    actions.more.disabled = false;
  }
}

async function askAnother() {
  if (!current.shareId || !current.ownerToken) return;
  actions.more.disabled = true;
  actions.share.disabled = true; // no share while a new answer is being written
  els.button.disabled = true;
  actions.note.textContent = "";
  els.status.textContent = strings.waiting;
  setWaiting(true);
  try {
    const res = await fetch("/api/more", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: current.shareId, owner_token: current.ownerToken }),
    });
    if (res.status === 429) {
      setWaiting(false);
      const link = document.createElement("a");
      link.href = DEMO_VIDEO_URL;
      link.rel = "noopener";
      link.textContent = strings.demoLink;
      els.status.replaceChildren(strings.rest + " ", link, ".");
      actions.more.disabled = false;
      return;
    }
    if (res.status === 404 || res.status === 403) {
      setWaiting(false);
      els.status.textContent = "";
      showFaded(actions.more);
      return;
    }
    if (res.status === 409) {
      setWaiting(false);
      els.status.textContent = "";
      actions.more.hidden = true;
      return;
    }
    const data = res.ok ? await res.json() : null;
    if (!data || !data.answer || !ROSTER[data.answer.philosopher]) throw new Error("more-" + res.status);
    const [a] = sanitizeAnswers([data.answer]);
    setWaiting(false);
    resetPlanchette();
    const index = current.answers.length;
    const name = displayName(a.philosopher);
    els.status.textContent = strings.arriving(name);
    lightCandle(index, name);
    await spellName(ROSTER[a.philosopher].name);
    renderCard(a, name);
    current.answers.push(a);
    await sleep(REDUCED_MOTION.matches ? 0 : 450);
    extinguishCandles();
    resetPlanchette();
    els.status.textContent = "";
    actions.more.hidden = current.answers.length >= Object.keys(ROSTER).length;
    actions.more.disabled = false;
  } catch {
    setWaiting(false);
    resetPlanchette();
    els.status.textContent = "";
    actions.note.textContent = strings.moreError;
    actions.more.disabled = false;
  } finally {
    actions.share.disabled = false;
    els.button.disabled = false;
  }
}

/* ---------- Save image: the conversation drawn on a canvas ---------- */

const CARD_W = 1080;
const PAD = 72;

/* Word wrap that also breaks words longer than a line (long Korean runs, URLs). */
function wrapLines(ctx, text, maxWidth) {
  const lines = [];
  for (const paragraph of String(text).split("\n")) {
    let line = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const tryLine = line ? line + " " + word : word;
      if (ctx.measureText(tryLine).width <= maxWidth) { line = tryLine; continue; }
      if (line) lines.push(line);
      line = "";
      if (ctx.measureText(word).width <= maxWidth) { line = word; continue; }
      for (const ch of Array.from(word)) {
        if (ctx.measureText(line + ch).width > maxWidth && line) { lines.push(line); line = ""; }
        line += ch;
      }
    }
    lines.push(line);
  }
  return lines;
}

/* Lays out (and, when draw is true, paints) the card; returns the total height. */
function layoutImage(ctx, draw) {
  const css = getComputedStyle(document.documentElement);
  const color = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
  const c = {
    bg: color("--bg", "#0d0b09"), text: color("--text", "#e8dfd0"), muted: color("--muted", "#b5aa96"),
    gold: color("--gold", "#c9a227"), card: color("--card", "#171310"), hairline: color("--hairline", "rgba(201,162,39,0.35)"),
  };
  const serif = color("--serif", "Georgia, serif");
  const inner = CARD_W - PAD * 2;
  let y = PAD;
  const text = (str, { size, style = "", fill = c.text, x = PAD, width = inner, lh = 1.5, align = "left" }) => {
    ctx.font = `${style} ${size}px ${serif}`.trim();
    const lines = wrapLines(ctx, str, width);
    for (const line of lines) {
      if (draw) {
        ctx.fillStyle = fill;
        ctx.textAlign = align;
        ctx.fillText(line, align === "center" ? CARD_W / 2 : x, y + size);
      }
      y += Math.round(size * lh);
    }
  };

  text("PHILOSOPHERS\u2019 S\u00C9ANCE", { size: 44, style: "600", fill: c.gold, align: "center", lh: 1.3 });
  if (lang === "ko") text(strings.title, { size: 30, fill: c.gold, align: "center", lh: 1.4 });
  y += 28;

  const worryTop = y;
  text("\u201C" + current.worry + "\u201D", { size: 34, style: "italic", x: PAD + 28, width: inner - 28 });
  if (draw) { ctx.fillStyle = c.gold; ctx.fillRect(PAD, worryTop, 4, y - worryTop); }
  y += 36;

  for (const a of current.answers) {
    const top = y;
    const cx = PAD + 36;
    const cw = inner - 60;
    if (draw) { // card background first; height comes from a dry run below
      ctx.fillStyle = c.card;
      ctx.fillRect(PAD, top, inner, a._h || 0);
      ctx.fillStyle = c.gold;
      ctx.fillRect(PAD, top, 4, a._h || 0);
    }
    y += 26;
    text(displayName(a.philosopher).toUpperCase(), { size: 28, fill: c.gold, x: cx, width: cw, lh: 1.4 });
    if (a.replies_to) text(strings.repliesTo(a.replies_to), { size: 22, style: "italic", fill: c.muted, x: cx, width: cw, lh: 1.4 });
    y += 6;
    text(a.answer, { size: 30, x: cx, width: cw, lh: 1.55 });
    if (a.quote_text) {
      y += 14;
      const qTop = y;
      const qx = cx + 24;
      const qw = cw - 24;
      if (lang === "ko" && a.quote_text_ko) text(a.quote_text_ko, { size: 28, x: qx, width: qw, lh: 1.6 });
      text("\u201C" + a.quote_text + "\u201D", {
        size: lang === "ko" ? 22 : 26, style: "italic", fill: lang === "ko" ? c.muted : c.text, x: qx, width: qw, lh: 1.5,
      });
      const work = lang === "ko" ? a.work_ko || a.work : a.work;
      text([work, a.translator].filter(Boolean).join(" \u00B7 "), { size: 20, fill: c.muted, x: qx, width: qw, lh: 1.5 });
      if (draw) { ctx.fillStyle = c.hairline; ctx.fillRect(cx, qTop, 2, y - qTop); }
    }
    y += 26;
    if (!draw) a._h = y - top;
    y += 20;
  }

  y += 16;
  text("kiroween-seance.pages.dev", { size: 24, fill: c.muted, align: "center", lh: 1.4 });
  return y + PAD - 20;
}

async function saveImage() {
  actions.save.disabled = true;
  actions.note.textContent = "";
  try {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    canvas.width = CARD_W;
    current.answers = current.answers.map((a) => ({ ...a })); // dry-run heights live on copies
    canvas.height = layoutImage(ctx, false); // resizing resets the context, so draw afterwards
    ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim() || "#0d0b09";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    layoutImage(ctx, true);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("no-blob");
    const href = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = href;
    link.download = "seance-" + (current.shareId || Date.now()) + ".png";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(href), 60000); // slow devices may start the download late
  } catch {
    actions.note.textContent = strings.saveError;
  } finally {
    actions.save.disabled = false;
  }
}

actions.share.addEventListener("click", shareSeance);
actions.save.addEventListener("click", saveImage);
actions.more.addEventListener("click", askAnother);

// Form validation (AC-1.1, AC-1.2).
els.form.addEventListener("submit", (e) => {
  e.preventDefault();
  const worry = els.input.value.trim();
  if (!worry) {
    els.error.textContent = strings.empty;
    els.error.hidden = false;
    els.input.focus();
    return;
  }
  if (worry.length > 200) {
    els.error.textContent = strings.tooLong;
    els.error.hidden = false;
    els.input.focus();
    return;
  }
  els.error.hidden = true;
  startSeance(worry);
});

// Boot: build the letter ring and center the planchette.
if (lang === "ko") localizePage();
buildRing();
resetPlanchette();
