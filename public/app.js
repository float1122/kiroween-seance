/* Séance flow: API with clearly marked demo fallback; real public-domain quotes only. */
"use strict";

// Set before ship: the recorded demo video shown when the daily cap is hit.
const DEMO_VIDEO_URL = "https://example.org/kiroween-demo";
const REDUCED_MOTION = window.matchMedia("(prefers-reduced-motion: reduce)");

/* Fixed roster (must match quotes.json); demo quotes: copied from data/quotes.json (verified word for word, scripts/verify_quotes.py). */
const ROSTER = {
  seneca: {
    name: "Seneca",
    demoAnswer: "You fear a thing that has not yet arrived, and so you meet it twice: once in imagination, once in life. Draw the worry into the light, look at its true size, and it will shrink.",
    quote: { id: "seneca-01", work: "Letters to Lucilius, Letter 13", translator: "Richard Mott Gummere", source_url: "https://en.wikisource.org/wiki/Moral_letters_to_Lucilius/Letter_13",
      text: "There are more things, Lucilius, likely to frighten us than there are to crush us; we suffer more often in imagination than in reality." },
  },
  marcus: {
    name: "Marcus Aurelius",
    demoAnswer: "The world gives and the world takes, and neither is a judgment of you. You cannot command what happens, only what you make of it. Begin each morning as if it were your whole task.",
    quote: { id: "marcus-01", work: "Meditations, Book IV", translator: "George Long", source_url: "https://www.gutenberg.org/ebooks/15877",
      text: "If thou art pained by any external thing, it is not this thing that disturbs thee, but thy own judgment about it." },
  },
  epictetus: {
    name: "Epictetus",
    demoAnswer: "I was a slave, and I learned that freedom lives in the will, not in circumstances. Ask of each trouble: is this within my power, or is it not? Then tend only the garden that is yours.",
    quote: { id: "epictetus-01", work: "The Enchiridion, V", translator: "Thomas Wentworth Higginson", source_url: "https://www.gutenberg.org/ebooks/45109",
      text: "Men are disturbed not by things, but by the views which they take of things." },
  },
  schopenhauer: {
    name: "Schopenhauer",
    demoAnswer: "I will not lie to you: life is want, and when want is quiet it becomes boredom. But knowing this, you may pity the race and be gentle with yourself. Keep a warm room, and the short view.",
    quote: { id: "schopenhauer-02", work: "Studies in Pessimism: On the Sufferings of the World", translator: "T. Bailey Saunders", source_url: "https://www.gutenberg.org/ebooks/10732",
      text: "You may look upon life as an unprofitable episode, disturbing the blessed calm of non-existence." },
  },
  buddha: {
    name: "Buddha",
    demoAnswer: "Your worry is a fire fed by wood you carry yourself. Set the wood down; the fire has nothing left to burn. All that you are began in thought, and thought can be turned, gently.",
    quote: { id: "buddha-01", work: "The Dhammapada, Verse 1", translator: "F. Max Müller", source_url: "https://www.gutenberg.org/ebooks/2017",
      text: "All that we are is the result of what we have thought: it is founded on our thoughts, it is made up of our thoughts." },
  },
};

// Reaction openers for the second and third philosophers (demo mode).
const REACTIONS = [
  "{prev} speaks as the grave has taught him: patiently. I will add what I saw from where I stood.",
  "I heard {prev} through the veil, and I do not disagree. But listen, living one, to what I know.",
  "{prev} is generous with the living, as always. Now let me hold the lamp a while.",
  "Even here, {prev} and I argued for centuries about this. Tonight I will be brief.",
];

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

function lightCandle(index, name) {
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
    body: JSON.stringify({ worry }),
  });
  if (res.status === 429) throw Object.assign(new Error("cap"), { cap: true });
  if (!res.ok) throw new Error("api-" + res.status);
  const data = await res.json();
  if (!data || !Array.isArray(data.answers) || data.answers.length !== 3) throw new Error("malformed");
  return { source: "api", answers: data.answers };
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
    let answer = p.demoAnswer;
    if (i > 0) {
      const prevName = ROSTER[picks[i - 1]].name;
      const opener = REACTIONS[Math.floor(Math.random() * REACTIONS.length)]
        .replace("{prev}", prevName);
      answer = opener + " " + answer;
    }
    return {
      philosopher: id,
      answer,
      quote_id: p.quote.id,
      quote_text: p.quote.text,
      work: p.quote.work,
      translator: p.quote.translator,
      source_url: p.quote.source_url,
      replies_to: i > 0 ? ROSTER[picks[i - 1]].name : null,
    };
  });
  return { source: "demo", answers };
}

const FALLBACK_ANSWER = "The spirits are silent for now; the candle burns on.";
// 4.6: a broken philosopher must not dead-end the séance.
function sanitizeAnswers(answers) {
  return answers.map((a) => ({
    philosopher: a.philosopher,
    answer: (typeof a.answer === "string" && a.answer.trim()) || FALLBACK_ANSWER,
    quote_text: typeof a.quote_text === "string" ? a.quote_text : "",
    work: typeof a.work === "string" ? a.work : "",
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
    tag.textContent = "replies to " + a.replies_to;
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
    const text = document.createElement("p");
    text.textContent = "\u201C" + a.quote_text + "\u201D";
    quote.appendChild(text);
    const cite = document.createElement("cite");
    const link = document.createElement("a");
    link.href = a.source_url || "#";
    link.target = "_blank";
    link.rel = "noopener";
    link.textContent = [a.work, a.translator].filter(Boolean).join(" \u00B7 ");
    cite.appendChild(link);
    cite.appendChild(document.createTextNode(" (source)"));
    quote.appendChild(cite);
  }
  article.appendChild(quote);
  els.cards.appendChild(article);
  requestAnimationFrame(() => article.classList.add("arrived"));
}

async function runSeance(payload) {
  resetPlanchette();
  els.cards.textContent = "";
  const answers = payload.answers.length === 3 ? sanitizeAnswers(payload.answers) : demoSeance().answers;
  for (let i = 0; i < answers.length; i++) {
    const a = answers[i];
    const name = (ROSTER[a.philosopher] && ROSTER[a.philosopher].name) || a.philosopher;
    els.status.textContent = "The planchette stirs\u2026 " + name + " draws near.";
    lightCandle(i, name); // candle and name appear as the philosopher arrives
    await spellName(name);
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
  els.status.textContent = "The veil thins\u2026";
  let payload;
  try {
    payload = await fetchSeance(worry);
  } catch (err) {
    if (err.cap) {
      // AC-6.2: warm rest message + demo-video link.
      els.status.innerHTML =
        "The spirits rest. Come back tomorrow. " +
        '<a href="' + DEMO_VIDEO_URL + '" rel="noopener">Watch the s\u00E9ance demo</a>.';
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
    els.status.textContent =
      "A rehearsal by candlelight (demo mode \u2014 the beyond is not yet connected). " +
      "Demo s\u00E9ance: real quotes, imagined words.";
  }
  els.input.disabled = false;
  els.button.disabled = false;
  els.button.textContent = "Ask again";
  els.input.focus();
}

// Form validation (AC-1.1, AC-1.2).
els.form.addEventListener("submit", (e) => {
  e.preventDefault();
  const worry = els.input.value.trim();
  if (!worry) {
    els.error.textContent = "Whisper something first \u2014 the dead cannot hear silence.";
    els.error.hidden = false;
    els.input.focus();
    return;
  }
  if (worry.length > 200) {
    els.error.textContent = "Keep it to 200 characters; long worries drown out the spirits.";
    els.error.hidden = false;
    els.input.focus();
    return;
  }
  els.error.hidden = true;
  startSeance(worry);
});

// Boot: build the letter ring and center the planchette.
buildRing();
resetPlanchette();
