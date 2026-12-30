/* Shared grief map engine. Everything client-specific comes from GRIEF_MAP_CONFIG.
 * Rules the engine keeps: no total or number is ever shown, areas are never ranked,
 * and band names never reach the page. */
(function () {
  const C = window.GRIEF_MAP_CONFIG;
  const app = document.getElementById("app");
  const STORE = `grief-map:${C.id}`;
  const SCALES = ["first", "second"];

  /* ---------- saved state ----------
   * Finished maps are kept on the device. The map in progress lives only in this tab, so a
   * refresh doesn't lose it, but every new visit starts with nothing chosen. */
  const read = (box, fallback) => { try { return JSON.parse(window[box].getItem(STORE)) || fallback; } catch { return fallback; } };
  const write = (box, value) => { try { window[box].setItem(STORE, JSON.stringify(value)); } catch { /* storage blocked: stays in memory */ } };
  const state = {
    current: read("sessionStorage", { answers: {} }),
    history: read("localStorage", {}).history || [],
  };
  function save() { write("sessionStorage", state.current); write("localStorage", { history: state.history }); }

  const get = (answers, area, scale) => answers[area.id]?.[scale];
  // Index of the first area that still has an unanswered question, or -1 when all are done.
  const firstOpen = (answers) => C.areas.findIndex((area) => SCALES.some((s) => get(answers, area, s) === undefined));
  const bandOf = (v) => Object.keys(C.bands).find((b) => C.bands[b].includes(v));

  /* ---------- helpers ---------- */
  function h(tag, props = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === false) continue;
      if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (k === "style") for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
      else if (k === "checked") el.checked = v;
      else el.setAttribute(k, v === true ? "" : v);
    }
    el.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false));
    return el;
  }
  const paras = (list) => list.map((t) => h("p", {}, t));
  const list = (items) => items.length < 3 ? items.join(" and ") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
  const date = (iso) => new Date(iso).toLocaleDateString(C.lang, { year: "numeric", month: "long", day: "numeric" });
  // Render in the same tick as the click, so a fast tap can never land on the previous question.
  const url = (hash) => location.pathname + location.search + (hash === "#" ? "" : hash);
  const go = (hash) => { if (location.hash !== hash) history.pushState(null, "", url(hash)); render(); };
  const swap = (hash) => { history.replaceState(null, "", url(hash)); render(); };
  const tone = (area, scale) => (scale === "first" && area.first.tone) || scale;
  const label = (area, scale) => C.scales[tone(area, scale)].label;
  const answerText = (area, scale, v) => (area[scale].answers || C.secondAnswers)[v];

  /* ---------- the 0 to 4 scale: five numbered steps, filled up to her answer ---------- */
  const STEPS = [0, 1, 2, 3, 4];
  function track(t, v) {
    return h("span", { class: `track tone-${t}`, "aria-hidden": "true" }, STEPS.map((n) =>
      h("span", { class: n === v ? "on chosen" : n < v ? "on" : undefined, style: { "--n": n } }, String(n))));
  }

  // The scale on a question page: starts nearly empty and fills up to the number she picks.
  function guide(t, v) {
    const S = C.scales[t], bar = h("span", { class: "track live", "aria-hidden": "true" },
      h("i", { class: "fill" }), h("i", { class: "knob" }), STEPS.map((n) => h("span", {}, String(n))));
    const set = (n) => {
      if (n === undefined) return;
      bar.style.setProperty("--v", n); bar.classList.add("picked");
      bar.querySelectorAll("span").forEach((el, k) => el.classList.toggle("now", k === n));
    };
    set(v);
    return { set, el: h("div", { class: "guide" }, h("p", {}, h("b", {}, S.label), `: ${S.meaning}`), bar) };
  }

  function reading(area, scale, v) {
    return h("div", { class: "reading" },
      h("dt", {}, label(area, scale)),
      h("dd", {}, track(tone(area, scale), v), h("span", { class: "said" }, h("b", {}, `${v} `), answerText(area, scale, v))));
  }

  /* ---------- screens ---------- */
  function welcome() {
    const W = C.welcome;
    const last = state.history.at(-1);
    return h("main", { class: "sky welcome" },
      W.image && h("img", { class: "portrait", src: W.image.src, alt: W.image.alt }),
      h("div", { class: "welcome-text" },
        h("h1", { tabindex: "-1" }, W.heading),
        paras(W.body),
        h("p", { class: "signoff" }, W.signoff),
        h("div", { class: "actions" },
          h("button", { class: "primary", onclick: begin }, last ? "Open a new Grief Map" : W.start),
          last && h("button", { class: "quiet", onclick: () => go("#map") }, `See my map from ${date(last.date)}`)),
        h("p", { class: "note" }, W.note, " ", C.privacy)));
  }
  function begin() { state.current = { answers: {} }; save(); go("#q1"); }

  // One page per area, with both of its questions.
  function question(i) {
    const area = C.areas[i], answers = state.current.answers;
    const groups = SCALES.map((scale) => {
      const hint = h("p", { class: "hint", role: "alert" });
      const live = guide(tone(area, scale), get(answers, area, scale));
      const choose = (v) => {
        (answers[area.id] ??= {})[scale] = v;
        save();
        hint.textContent = "";
        live.set(v);
      };
      const el = h("div", { class: `ask tone-${tone(area, scale)}`, role: "radiogroup", "aria-labelledby": `q-${scale}` },
        h("h2", { id: `q-${scale}` }, area[scale].question),
        live.el,
        h("div", { class: "answers" }, (area[scale].answers || C.secondAnswers).map((text, v) =>
          h("label", { class: "answer" },
            h("input", { type: "radio", name: scale, value: v, checked: get(answers, area, scale) === v, onchange: () => choose(v) }),
            h("span", { class: "num" }, String(v)), h("span", {}, text)))),
        hint);
      return { scale, el, hint };
    });
    const onsubmit = (e) => {
      e.preventDefault();
      const open = groups.filter((g) => get(answers, area, g.scale) === undefined);
      open.forEach((g) => { g.hint.textContent = `Choose an answer for ${label(area, g.scale)}, then continue.`; });
      if (open.length) { open[0].el.querySelector("input").focus(); open[0].el.scrollIntoView({ block: "nearest" }); return; }
      if (i < C.areas.length - 1) go(`#q${i + 2}`); else finish();
    };
    return h("main", { class: "sky asking" },
      h("form", { onsubmit },
        h("p", { class: "where" }, `Area ${i + 1} of ${C.areas.length}`),
        h("h1", { tabindex: "-1" }, area.name),
        h("p", { class: "how" }, h("b", {}, `${C.answerGuide.heading}. `), C.answerGuide.body),
        h("div", { class: "asks" }, groups.map((g) => g.el)),
        h("div", { class: "actions" },
          h("button", { class: "primary", type: "submit" }, i === C.areas.length - 1 ? "See my Grief Map" : "Continue"),
          h("button", { class: "quiet", type: "button", onclick: () => go(i ? `#q${i}` : "#") }, "Back"))));
  }

  function finish() {
    const cur = state.current;
    cur.date = new Date().toISOString();
    cur.id ??= cur.date;
    state.history = [...state.history.filter((m) => m.id !== cur.id), JSON.parse(JSON.stringify(cur))].slice(-12);
    save();
    go("#map");
  }

  function overall(answers) {
    const groups = [[]];
    for (const r of C.overall.rules) {
      const hit = C.areas.filter((x) => (!r.only || r.only.includes(x.id)) && !r.not?.includes(x.id) && bandOf(answers[x.id][r.scale]) === r.band);
      if (!hit.length) continue;
      const areas = hit.length === C.areas.length ? "all six areas".replace("six", WORDS[hit.length] || hit.length) : list(hit.map((x) => x.phrase));
      if (r.newParagraph) groups.push([]);
      groups.at(-1).push(r.text.replace("{areas}", areas).replace("around all", "in all"));
    }
    return groups.filter((g) => g.length).map((g) => g.join(" "));
  }
  const WORDS = { 4: "four", 5: "five", 6: "six", 7: "seven", 8: "eight" };

  function results(entry) {
    const { answers } = entry, R = C.resultsIntro, T = C.cta;
    const others = state.history.filter((m) => m.id !== entry.id).reverse();
    const status = h("p", { class: "hint", role: "status" });
    const dlStatus = h("p", { class: "hint", role: "status" });
    const download = h("button", { class: "primary", onclick: async () => {
      download.disabled = true; dlStatus.textContent = "Preparing your results…";
      try {
        await window.downloadGriefMap({
          title: C.title, date: date(entry.date), day: entry.date.slice(0, 10), heading: C.overall.heading, whole: overall(answers), care: C.care,
          areas: C.areas.map((area) => ({
            name: area.name, letter: C.results[area.id][bandOf(answers[area.id].first)][bandOf(answers[area.id].second)],
            scales: SCALES.map((s) => ({ label: label(area, s), kind: s, v: answers[area.id][s], text: answerText(area, s, answers[area.id][s]) })),
          })),
        });
        dlStatus.textContent = "Your results are ready. Look for the PDF in your downloads.";
      } catch (err) {
        dlStatus.textContent = err.name === "AbortError" ? "" : "The download didn't work in this browser. Open this page in Safari or Chrome and try again.";
      }
      download.disabled = false;
    } }, "Download my results");

    return h("main", { class: "results" },
      h("section", { class: "sky hero" },
        h("div", { class: "hero-text" }, h("h1", { tabindex: "-1" }, R.heading), h("p", {}, R.body.replace("{date}", date(entry.date))))),
      h("section", { class: "whole" }, h("h2", {}, C.overall.heading), paras(overall(answers))),
      h("section", { class: "readings" }, C.areas.map((area) => {
        const v = answers[area.id];
        return h("article", { id: area.id },
          h("header", {},
            h("h3", { tabindex: "-1" }, area.name),
            h("dl", {}, SCALES.map((s) => reading(area, s, v[s])))),
          h("div", { class: "letter" }, paras(C.results[area.id][bandOf(v.first)][bandOf(v.second)])));
      })),
      h("section", { class: "talk" },
        T.image && h("img", { src: T.image.src, alt: T.image.alt }),
        h("div", {}, h("h2", {}, T.heading), h("p", {}, T.body),
          T.url ? h("a", { class: "primary", href: T.url }, T.button)
            : h("button", { class: "primary", type: "button", onclick: () => { status.textContent = "Preview only: the booking link isn't connected yet."; } }, T.button),
          status, h("p", { class: "note" }, T.note))),
      h("footer", {},
        h("p", {}, C.care),
        h("div", { class: "actions" },
          download,
          h("button", { class: "quiet", onclick: begin }, "Take the map again"),
          others.map((m) => h("button", { class: "quiet", onclick: () => go(`#map-${m.id}`) }, `See my map from ${date(m.date)}`))),
        dlStatus,
        h("p", { class: "note" }, C.privacy)));
  }

  /* ---------- routing: each area is a history step, so the phone's back button works ---------- */
  let first = true;
  function render() {
    const hash = decodeURIComponent(location.hash);
    const q = hash.match(/^#q(\d+)$/), m = hash.match(/^#map(?:-(.+))?$/);
    let view;
    if (q) {
      const open = firstOpen(state.current.answers);
      const limit = open === -1 ? C.areas.length - 1 : open;
      const i = Number(q[1]) - 1;
      if (i < 0 || i > limit) { swap(`#q${limit + 1}`); return; }
      view = question(i);
    } else if (m) {
      const entry = m[1] ? state.history.find((x) => x.id === m[1]) : state.history.at(-1);
      if (!entry) { swap("#"); return; }
      view = results(entry);
    } else view = welcome();
    app.replaceChildren(view);
    scrollTo(0, 0);
    if (!first) view.querySelector("h1").focus({ preventScroll: true });
    first = false;
  }
  addEventListener("popstate", render);
  render();
})();
