/*
 * MotionPad attract player: steps on the tiles of a game that shows itself (MotionPad.attract), with
 * nobody on the mat. One classic script with no dependencies. The host puts it after motionpad.js and
 * before the game's first script; where __mpBoot.attract is not true it does nothing.
 * Made by tools/make-attract.mjs from src/core/attract-page.js: do not edit it here.
 */
;
(() => {
  // src/core/play-story.js
  function stateOf(value) {
    if (value === null || typeof value !== "object" || !Object.hasOwn(value, "state")) return null;
    return typeof value.state === "string" ? value.state : JSON.stringify(value.state) ?? null;
  }

  // src/core/attract.js
  var STILL_MS = 8e3;
  var NO_NEXT_MS = 2e4;
  var standingOf = (value) => JSON.stringify([stateOf(value), value?.score ?? null]);
  function createJudge() {
    let loadedAt = null;
    let from = null;
    let before = null;
    let byStep = false;
    let moved = false;
    const seen = { playing: null, stuck: null, why: null };
    return {
      /** { playing, stuck: the moment of each or null, why: 'no-next' or 'no-change' once stuck }. */
      seen,
      loaded(at) {
        loadedAt ?? (loadedAt = at);
      },
      stepped() {
        byStep = true;
      },
      look(at, { reading, ready, menu }) {
        const news = [];
        if (seen.stuck !== null) return news;
        if (reading) {
          const changed = before !== null && reading.standing !== before;
          before = reading.standing;
          if (from === null ? reading.listed : changed) from = at;
          moved || (moved = changed && byStep);
        }
        if (seen.playing === null && moved && ready && !menu) {
          seen.playing = at;
          news.push("playing");
        }
        const why = from !== null ? at - from >= STILL_MS && "no-change" : loadedAt !== null && at - loadedAt >= NO_NEXT_MS && "no-next";
        if (why) {
          Object.assign(seen, { stuck: at, why });
          news.push("stuck");
        }
        return news;
      }
    };
  }

  // src/core/terminal.js
  var UNSAFE = /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\ufffc\u{e0000}-\u{e007f}]+/gu;
  var safeLine = (value) => String(value).replace(UNSAFE, " ");

  // src/core/play-steps.js
  var MOST_ENTRIES = 16;
  var LIST_CHARS = 4096;
  var AHEAD_MS = 1e4;
  var MAX_HOLD_MS = 1e4;
  var CENTRE = 5;
  var KNOWN = ["player", "key", "cell", "inMs", "holdMs"];
  var isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
  var quoted = (v) => {
    const text = safeLine(JSON.stringify(v) ?? "nothing");
    return text.length > 40 ? `${text.slice(0, 37).toWellFormed()}...` : text;
  };
  function readEntry(entry, seats) {
    if (!isObject(entry)) return `an entry is ${quoted(entry)}, not an object`;
    const odd = Object.keys(entry).find((key2) => !KNOWN.includes(key2));
    if (odd !== void 0) return `unknown key ${quoted(odd)}`;
    for (const [name, most] of [["inMs", Infinity], ["holdMs", MAX_HOLD_MS]]) {
      const ms = entry[name];
      if (ms !== void 0 && !(Number.isFinite(ms) && ms <= most && (name === "inMs" || ms >= 0))) return `${name} is ${quoted(ms)}, not ${name === "inMs" ? "a number" : `0 to ${most}`}`;
    }
    const { key, cell } = entry;
    if (cell !== void 0 && key !== void 0) return "an entry has both key and cell";
    if (cell === CENTRE) return "cell 5 is the centre, which has no sensor";
    if (cell !== void 0 && !(Number.isInteger(cell) && cell >= 1 && cell <= 9)) return `cell is ${quoted(cell)}, not 1 to 9`;
    const owner = cell === void 0 ? -1 : seats.findIndex((tiles2) => Object.values(tiles2).includes(cell));
    if (cell !== void 0 && owner < 0) return `cell ${cell} belongs to nobody who plays`;
    const player = entry.player ?? (cell !== void 0 ? owner : seats.length === 1 ? 0 : void 0);
    if (player === void 0) return "an entry has no player";
    if (!Number.isInteger(player) || player < 0 || player >= seats.length) return `there is no player ${quoted(player)}`;
    if (cell !== void 0 && owner !== player) return `cell ${cell} is player ${owner}'s, not player ${player}'s`;
    const tiles = seats[player];
    let named = cell;
    if (key !== void 0) {
      if (!(typeof key === "string" || Number.isInteger(key)) || !Object.hasOwn(tiles, String(key))) return `player ${player} has no tile ${quoted(key)}`;
      named = tiles[String(key)];
    }
    return {
      player,
      cells: named === void 0 ? Object.values(tiles) : [named],
      ...named === void 0 ? {} : { cell: named },
      ...entry.inMs === void 0 ? {} : { inMs: entry.inMs },
      ...entry.holdMs === void 0 ? {} : { holdMs: entry.holdMs }
    };
  }
  function readSteps(value, seats) {
    if (value === void 0 || value === null) return null;
    let list = value;
    if (typeof value === "string") {
      if (value.trim() === "") return { steps: [], problems: [] };
      try {
        list = JSON.parse(value);
      } catch {
        return { steps: [], problems: ["the list is a text that is not JSON"] };
      }
    }
    if (!Array.isArray(list)) return { steps: [], problems: [`it is ${quoted(list)}, not a list`] };
    const problems = new Set(list.length > MOST_ENTRIES ? [`${list.length} entries; only the first ${MOST_ENTRIES} are read`] : []);
    const steps = [];
    for (const entry of list.slice(0, MOST_ENTRIES)) {
      const read = readEntry(entry, seats);
      if (typeof read === "string") problems.add(read);
      else if (!(read.inMs > AHEAD_MS)) steps.push(read);
    }
    return { steps, problems: [...problems] };
  }

  // src/core/players.js
  var PLAYERS = Object.freeze({
    idle: { what: "never steps" },
    random: { what: "steps on any of its own tiles, about 1.4 times a second", gapMs: 700, holdMs: [250, 750] },
    masher: { what: "steps on its own tiles as fast as it can, 5 times a second", gapMs: 200, holdMs: [70, 70] },
    typical: { what: "does what `next` says, about half a second after it sees it; lands up to 0.2 s off and misses 1 in 10", reads: "next" },
    sharp: { what: "does what `next` says, quickly, exactly and without a miss", reads: "next" },
    follower: { what: "the same as typical, but steps only while the screen asks for it (`shown`), and remembers nothing it was taught", reads: "shown" }
  });
  var TYPICAL = Object.freeze({ reactMs: 550, flowMs: 150, gapMs: 430, quickMs: 280, lateMs: 40, offMs: 80, apartMs: 40, miss: 0.1, overMs: 250 });
  var SHARP = Object.freeze({ reactMs: 300, flowMs: 80, gapMs: 270, quickMs: 180, lateMs: 5, offMs: 30, apartMs: 15, miss: 0, overMs: 120 });
  var SKILL = Object.freeze({ typical: TYPICAL, sharp: SHARP, follower: TYPICAL });
  var STEP_MS = 120;
  var TOGETHER_MS = 60;
  var SAME_MS = 120;
  var COMMIT_MS = 250;
  var FLOW_MS = 1200;
  function draw(seed, ...what) {
    let h = 2166136261 ^ seed >>> 0;
    for (const c of what.join("|")) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    h = Math.imul(h ^ h >>> 16, 2246822507);
    h = Math.imul(h ^ h >>> 13, 3266489909);
    return ((h ^ h >>> 16) >>> 0) / 4294967296;
  }
  var spreadOf = (seed, ...what) => Math.sqrt(-2 * Math.log(1 - draw(seed, ...what, "a"))) * Math.cos(2 * Math.PI * draw(seed, ...what, "b"));
  function feet() {
    let down = [];
    return {
      free(cell, at) {
        down = down.filter((foot) => foot.until > at);
        return down.length < 2 && !down.some((foot) => foot.cell === cell);
      },
      held: (cell, at) => down.some((foot) => foot.cell === cell && foot.until > at),
      put(cell, at, holdMs) {
        down.push({ cell, until: at + holdMs + 40 });
      },
      /** When a foot is free again. */
      next: (at) => down.length < 2 ? at : Math.min(...down.map((foot) => foot.until))
    };
  }
  function createReader(kind, { seed, seats }) {
    const skill = SKILL[kind];
    const same = Object.keys(SKILL).find((name) => SKILL[name] === skill);
    const people = seats.map(() => ({ foot: feet(), count: 0, last: -Infinity, lastCell: null, asked: null, since: 0, coming: [] }));
    const chosen = (entry, person, at, words) => {
      const open = entry.cells.filter((cell) => person.foot.free(cell, at));
      const other = open.filter((cell) => cell !== person.lastCell);
      const from = other.length ? other : open;
      return from[Math.floor(draw(seed, ...words, "tile") * from.length)];
    };
    const move = (player, entries, at, words) => {
      const person = people[player];
      const out = [];
      entries.slice(0, 2).forEach((entry, i) => {
        const when = at + (i ? skill.apartMs * draw(seed, ...words, "apart") : 0);
        const cell = chosen(entry, person, when, [...words, i]);
        if (cell === void 0) return;
        const holdMs = entry.holdMs ? entry.holdMs + skill.overMs : STEP_MS;
        person.foot.put(cell, when, holdMs);
        person.lastCell = cell;
        out.push({ at: when, player, cell, holdMs });
      });
      return out;
    };
    function now(player, entries, at) {
      const person = people[player];
      const open = entries.filter((entry) => entry.cells.length > 1 || !person.foot.held(entry.cells[0], at));
      if (!open.length) {
        if (!entries.length) person.asked = null;
        return [];
      }
      const asked = JSON.stringify(open.map((entry) => entry.cell ?? "any"));
      if (person.asked !== asked) Object.assign(person, { asked, since: at });
      const words = [same, player, person.count];
      const pace = 0.85 + 0.4 * draw(seed, ...words, "pace");
      const noticed = person.since + (at - person.last < FLOW_MS ? skill.flowMs : skill.reactMs) * pace;
      const when = Math.max(at, noticed, person.last + skill.gapMs * pace);
      if (when - at > COMMIT_MS / 4) return [];
      person.count++;
      person.last = when;
      return draw(seed, ...words, "miss") < skill.miss ? [] : move(player, open, when, words);
    }
    function timed(player, entries, at) {
      const person = people[player];
      for (const entry of entries) {
        const due = at + entry.inMs;
        const id = entry.cell ?? "any";
        const known = person.coming.find((c) => c.id === id && Math.abs(c.due - due) < SAME_MS);
        if (known) {
          if (!known.done) Object.assign(known, { due, entry });
          continue;
        }
        const mate = person.coming.find((c) => !c.done && c.id !== id && Math.abs(c.due - due) <= TOGETHER_MS);
        person.coming.push({ id, due, entry, seen: at, n: mate ? mate.n : `t${person.count++}`, done: false });
      }
      person.coming = person.coming.filter((c) => c.due > at - 3e3);
      const out = [];
      for (const first of person.coming) {
        if (first.done) continue;
        const words = [same, player, first.n];
        const when = Math.max(first.due + skill.lateMs + skill.offMs * spreadOf(seed, ...words, "off"), first.seen + skill.reactMs, at);
        if (when - at > COMMIT_MS) continue;
        const together = person.coming.filter((c) => !c.done && c.n === first.n);
        for (const c of together) c.done = true;
        if (when - person.last < skill.quickMs || draw(seed, ...words, "miss") < skill.miss) continue;
        person.last = when;
        out.push(...move(player, together.map((c) => c.entry), when, words));
      }
      return out;
    }
    return {
      see(steps, at) {
        return people.flatMap((_, player) => {
          const own = steps.filter((step) => step.player === player);
          return [...timed(player, own.filter((step) => step.inMs !== void 0), at), ...now(player, own.filter((step) => step.inMs === void 0), at)];
        });
      },
      /** Every foot was taken off the mat from outside: the page lost the keys, or the game was paused. */
      lifted() {
        for (const person of people) person.foot = feet();
      }
    };
  }

  // src/core/attract-page.js
  var EVERY_MS = 40;
  var SEED = 1;
  var KEYS = "qweasdzxc";
  var WHOLE_MAT = { 1: 1, 2: 2, 3: 3, 4: 4, 6: 6, 7: 7, 8: 8, 9: 9 };
  function originOf(value) {
    try {
      const { origin } = new URL(value);
      return origin === "null" ? null : origin;
    } catch {
      return null;
    }
  }
  function seatsOf({ layout, players }, boot) {
    const groups = boot.layout?.id === layout ? boot.layout.groups : null;
    return players.map(({ group }) => groups?.[group]?.cells ?? WHOLE_MAT);
  }
  function listOf(list, seats) {
    if (list === void 0 || list === null) return null;
    if (list.length > LIST_CHARS) return { steps: [] };
    const text = JSON.stringify(list) ?? "null";
    return text.length > LIST_CHARS ? { steps: [] } : readSteps(JSON.parse(text), seats);
  }
  function play(MotionPad, boot) {
    const game = window.__mpAttractGame;
    const outside = window.parent === window ? null : window.parent;
    const origin = originOf(boot.attractOrigin);
    const seats = seatsOf(MotionPad, boot);
    const reader = createReader("sharp", { seed: SEED, seats });
    const judge = createJudge();
    let steps = 0;
    let over = false;
    let timer;
    let paused = false;
    let restedMs = 0;
    let restsSince = null;
    const clock = () => (restsSince ?? performance.now()) - restedMs;
    const press = (type, cell) => {
      const key = KEYS[cell - 1];
      const target = document.activeElement ?? document.body ?? document;
      target.dispatchEvent(new KeyboardEvent(type, { key, code: `Key${key.toUpperCase()}`, bubbles: true, cancelable: true, composed: true }));
    };
    const feet2 = /* @__PURE__ */ new Map();
    const coming = /* @__PURE__ */ new Set();
    const lift = (cell) => {
      clearTimeout(feet2.get(cell));
      feet2.delete(cell);
      press("keyup", cell);
    };
    const step = ({ at, cell, holdMs }) => {
      const due = setTimeout(() => {
        coming.delete(due);
        if (feet2.has(cell)) return;
        feet2.set(cell, setTimeout(() => lift(cell), holdMs));
        steps++;
        judge.stepped();
        press("keydown", cell);
      }, Math.max(0, at - clock()));
      coming.add(due);
    };
    const liftAll = () => {
      for (const cell of [...feet2.keys()]) lift(cell);
      reader.lifted();
    };
    const stop = () => {
      clearTimeout(timer);
      for (const due of coming) clearTimeout(due);
      coming.clear();
      liftAll();
    };
    const read = () => {
      try {
        if (typeof window.__probe !== "function") return null;
        const value = window.__probe();
        const list = listOf(value?.next, seats);
        return { standing: standingOf(value), listed: list !== null, steps: list?.steps ?? [] };
      } catch {
        return null;
      }
    };
    const look = () => {
      const at = clock();
      const reading = read();
      for (const state of judge.look(at, { reading, ready: game.ready, menu: game.route === "menu" })) {
        if (state === "stuck") {
          over = true;
          stop();
        }
        if (origin !== null) outside?.postMessage({ motionpad: "attract", v: 1, state }, origin);
      }
      if (over) return;
      if (reading) for (const decided of reader.see(reading.steps, at)) step(decided);
      timer = setTimeout(look, EVERY_MS);
    };
    const rest = () => {
      const resting = document.hidden || paused;
      if (over || resting === (restsSince !== null)) return;
      if (resting) {
        stop();
        restsSince = performance.now();
      } else {
        restedMs += performance.now() - restsSince;
        restsSince = null;
        look();
      }
    };
    Object.defineProperty(window, "__mpAttract", { get: () => Object.freeze({ ...judge.seen, steps }) });
    document.addEventListener("visibilitychange", rest);
    MotionPad.on("pause", () => {
      paused = true;
      rest();
    });
    MotionPad.on("resume", () => {
      paused = false;
      rest();
    });
    window.addEventListener("blur", liftAll);
    if (document.readyState === "complete") judge.loaded(clock());
    else window.addEventListener("load", () => judge.loaded(clock()));
    timer = setTimeout(look, EVERY_MS);
    rest();
  }
  if (window.MotionPad?.attract === true) play(window.MotionPad, window.__mpBoot);
})();
