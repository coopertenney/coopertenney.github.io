// Family frame: the "living collage". Four photos fill the screen and swap one at a time; tap any photo to see it
// big, swipe there to go through all of them, and heart it.
//
// Contract with the shell (index.html):
//   const r = window.FrameRenderer(rootElement);
//   r.start(photos, opts)     photos: newest-first array (Frame.toPhoto in common.js)
//                             opts.onHeart(photo, on) -> Promise<{hearts, hearted}|undefined>
//                             opts.interval  ms per photo (15000): a tile swaps every interval * 0.4
//   r.addPhotos(photos)       new arrivals: they swap in within a couple of seconds, marked "New"
//   r.updatePhotos(photos)    same ids, changed caption/hearts/hearted
//   r.removePhotos(ids)       hidden or deleted by the admin
//   r.stop()
(function () {
  const CSS = `
.c-stage{position:absolute;inset:0;overflow:hidden;overflow:clip;background:#F5EFE6;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
/* A carved wooden picture frame around everything: dark outer edge, light ridge, wood, a groove, a gold beaded
   lip, then a soft shadow where the "glass" meets the mat. Bands are inset shadows, so they follow every edge. */
.c-wrap{position:absolute;inset:0;--fw:clamp(14px,2.3vmin,24px)}
.c-frame{position:absolute;inset:0;pointer-events:none;background:#7d5636;
  box-shadow:inset 0 0 0 calc(var(--fw)*.07) #2f1d0f,inset 0 0 0 calc(var(--fw)*.16) #c99b68,inset 0 0 0 calc(var(--fw)*.30) #9a6d43,
    inset 0 0 0 calc(var(--fw)*.52) #7b5333,inset 0 0 0 calc(var(--fw)*.60) #4a2e17,inset 0 0 0 calc(var(--fw)*.88) #c8a04f,inset 0 0 0 var(--fw) #3a2412}
.c-frame::after{content:"";position:absolute;inset:calc(var(--fw)*.62);border:calc(var(--fw)*.22) dotted #ecd08a;border-radius:1px;opacity:.9}
.c-frame i{position:absolute;width:calc(var(--fw)*.62);height:calc(var(--fw)*.62);border-radius:50%;
  background:radial-gradient(circle at 35% 35%,#fff3c4,#d9b45c 45%,#8a6424 100%);box-shadow:0 1px 2px rgb(0 0 0/.4)}
.c-frame i:nth-child(1){left:calc(var(--fw)*.19);top:calc(var(--fw)*.19)}.c-frame i:nth-child(2){right:calc(var(--fw)*.19);top:calc(var(--fw)*.19)}
.c-frame i:nth-child(3){left:calc(var(--fw)*.19);bottom:calc(var(--fw)*.19)}.c-frame i:nth-child(4){right:calc(var(--fw)*.19);bottom:calc(var(--fw)*.19)}
.c-wrap>.c-stage{inset:var(--fw);box-shadow:inset 0 3px 10px rgb(40 25 10/.4),inset 0 -1px 6px rgb(40 25 10/.2),inset 2px 0 6px rgb(40 25 10/.2),inset -2px 0 6px rgb(40 25 10/.2)}
.c-tile{position:absolute;overflow:hidden;border-radius:14px;background:#DDD2C4;
  transition:left .9s ease,top .9s ease,width .9s ease,height .9s ease;-webkit-tap-highlight-color:transparent}
.c-open{position:absolute;inset:0;width:100%;height:100%;border:0;padding:0;margin:0;background:none;cursor:pointer;outline:none;-webkit-tap-highlight-color:transparent}
.c-theart{position:absolute;right:8px;bottom:8px;z-index:2;width:52px;height:52px;padding:0;border:0;background:none;display:grid;place-items:center;
  cursor:pointer;outline:none;transition:transform .2s;-webkit-tap-highlight-color:transparent}
.c-theart svg{width:30px;height:30px;filter:drop-shadow(0 1px 3px rgb(0 0 0/.55))}
.c-theart svg path{transition:fill .2s,stroke .2s}
.c-tile.narrow .c-theart{width:40px;height:40px;right:4px;bottom:4px}.c-tile.narrow .c-theart svg{width:24px;height:24px}
.c-tile.narrow .c-cap{left:12px;right:44px;bottom:10px}.c-tile.narrow .c-when{display:none}
.c-from{white-space:nowrap}.c-text{text-wrap:balance}
@media (hover:hover){.c-theart:hover{transform:scale(1.15)}.c-theart:not(.on):hover svg path{fill:rgb(255 255 255/.4)}}
.c-theart:active{transform:scale(.9)}
.c-theart[hidden],.c-ctrl[hidden]{display:none}
.c-ctrls{position:absolute;z-index:6;top:max(14px,env(safe-area-inset-top));right:max(14px,env(safe-area-inset-right));display:flex;gap:10px}
.c-ctrl{width:40px;height:40px;
  padding:0;border:0;border-radius:50%;background:rgb(42 36 32/.55);display:grid;place-items:center;cursor:pointer;outline:none;
  transition:background .2s;-webkit-tap-highlight-color:transparent}
.c-ctrl svg{width:16px;height:16px}
.c-fs svg{width:18px;height:18px}
.c-capbtn svg,.c-modebtn svg{width:20px;height:20px}
/* Captions off: photos only (the big view still shows them) */
.c-stage.nocap .c-tiles .c-cap,.c-stage.nocap .c-tiles .c-scrim{display:none}
/* One at a time: each photo shown whole, like a print on the mat */
.c-stage{--wash:#F5EFE6}
.c-stage.single{background:radial-gradient(ellipse at 50% 45%,color-mix(in srgb,var(--wash) 38%,#F5EFE6) 0%,color-mix(in srgb,var(--wash) 62%,#3a2a20) 100%);transition:background 1.6s ease}
@supports not (background:color-mix(in srgb,red 50%,blue)){.c-stage.single{background:#E9E0D3}}
.c-stage.single .c-tile{background:none;border-radius:0;overflow:visible;box-shadow:none}
.c-stage.single .c-layer{border-radius:16px;overflow:hidden;box-shadow:0 16px 44px rgb(60 40 20/.30),0 2px 6px rgb(60 40 20/.18)}
.c-stage.single .c-theart{transition:none}
@media (hover:hover){.c-ctrl:hover{background:rgb(42 36 32/.85)}}
@media (max-width:600px){.c-hint{top:calc(max(16px,env(safe-area-inset-top)) + 66px)}}
.c-layer{position:absolute;inset:0;opacity:0;transition:opacity 1.6s ease}
.c-layer.on{opacity:1}
.c-layer img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block;transform-origin:50% 40%;
  animation:c-drift 32s linear both}
@keyframes c-drift{from{transform:scale(1)}to{transform:scale(1.03)}}
.c-layer.out .c-cap,.c-layer.out .c-scrim,.c-layer.out .c-badges{opacity:0;transition:opacity .25s}
.c-scrim{position:absolute;left:0;right:0;bottom:0;height:min(36%,130px);background:linear-gradient(rgb(0 0 0/0),rgb(0 0 0/.58))}
.c-cap{position:absolute;left:clamp(14px,2.2vmin,24px);right:calc(clamp(14px,2.2vmin,24px) + 62px);bottom:clamp(12px,2vmin,22px);color:#fff;text-align:left}
.c-text{white-space:nowrap;font:400 var(--cap,22px)/1.15 "New York",ui-serif,Georgia,serif;text-shadow:0 1px 10px rgb(0 0 0/.45);
  overflow-wrap:anywhere}
.c-from{margin-top:2px;font:500 clamp(13px,1.5vmin,15px)/1.3 -apple-system,system-ui,sans-serif;opacity:.92}
.c-badges{position:absolute;top:12px;left:12px;right:12px;display:flex;justify-content:space-between;pointer-events:none}
.c-new{color:#fff;font:700 14px/1 -apple-system,system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;
  padding:4px 2px;text-shadow:0 1px 3px rgb(0 0 0/.7),0 0 10px rgb(0 0 0/.45)}
.c-play{position:absolute;left:50%;top:50%;width:64px;height:64px;margin:-32px 0 0 -32px;border-radius:50%;background:rgb(0 0 0/.45);display:grid;place-items:center}
.c-play svg{width:28px;height:28px;margin-left:4px}
.c-hint{position:absolute;z-index:6;left:50%;top:max(22px,env(safe-area-inset-top));transform:translateX(-50%);background:rgb(42 36 32/.85);color:#fff;
  font:500 18px/1 -apple-system,system-ui,sans-serif;padding:14px 22px;border-radius:26px;pointer-events:none;opacity:0;transition:opacity .6s;white-space:nowrap}
.c-hint.show{opacity:1}
.c-empty{position:absolute;inset:0;display:grid;place-items:center;text-align:center;padding:32px;color:#3D342D;
  font:400 clamp(24px,4vmin,34px)/1.3 "New York",ui-serif,Georgia,serif}
.c-empty small{display:block;margin-top:10px;font:400 clamp(17px,2.4vmin,21px)/1.4 -apple-system,system-ui,sans-serif;color:#6B5F55}
.c-text[hidden],.c-empty[hidden],.c-focus[hidden],.c-sound[hidden],.c-arrow[hidden]{display:none}
.c-snow{position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:5}
.c-snow i{position:absolute;top:-12px;border-radius:50%;background:#fff;box-shadow:0 0 3px rgb(0 0 0/.15);animation:c-fall linear infinite}
@keyframes c-fall{to{transform:translate3d(var(--dx),105vh,0)}}
.c-focus{position:absolute;inset:0;z-index:20;background:#1d1a17;overflow:hidden;overflow:clip;touch-action:none}
.c-fbg{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transform:scale(1.15);filter:blur(40px) brightness(.72) saturate(1.1)}
.c-fmedia{position:absolute;inset:0}
.c-fmedia img,.c-fmedia video{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;display:block}
.c-fbar{position:absolute;left:0;right:0;bottom:0;display:flex;align-items:flex-end;gap:20px;pointer-events:none;
  padding:90px max(28px,env(safe-area-inset-right)) max(28px,env(safe-area-inset-bottom)) max(28px,env(safe-area-inset-left));
  background:linear-gradient(rgb(0 0 0/0),rgb(0 0 0/.6));color:#fff}
.c-fcap{flex:1;min-width:0}
.c-fcap .c-text{--cap:clamp(26px,4.4vmin,42px);white-space:normal}
.c-fcap .c-from{font-size:clamp(16px,2.2vmin,21px)}
.c-btn{pointer-events:auto;border:0;cursor:pointer;-webkit-tap-highlight-color:transparent;font:600 19px -apple-system,system-ui,sans-serif}
.c-heart{width:72px;height:72px;flex:none;padding:0;background:none;display:grid;place-items:center;transition:transform .2s}
.c-heart svg{width:46px;height:46px;filter:drop-shadow(0 1px 4px rgb(0 0 0/.55))}
.c-heart svg path{transition:fill .2s,stroke .2s}
@media (hover:hover){.c-heart:hover{transform:scale(1.12)}.c-heart:not(.on):hover svg path{fill:rgb(255 255 255/.4)}}
.c-heart:active{transform:scale(.9)}
.c-back{position:absolute;top:max(20px,env(safe-area-inset-top));right:max(20px,env(safe-area-inset-right));height:56px;padding:0 24px;
  border-radius:28px;background:rgb(255 255 255/.95);color:#2A2420}
.c-arrow{position:absolute;top:50%;margin-top:-34px;width:68px;height:68px;border-radius:50%;background:rgb(0 0 0/.35);display:grid;place-items:center}
.c-arrow svg{width:30px;height:30px}
.c-prev{left:max(18px,env(safe-area-inset-left))}.c-next{right:max(18px,env(safe-area-inset-right))}
.c-sound{position:absolute;top:max(20px,env(safe-area-inset-top));left:max(20px,env(safe-area-inset-left));height:56px;padding:0 22px;
  border-radius:28px;background:rgb(0 0 0/.5);color:#fff}
@media (prefers-reduced-motion: reduce){.c-layer,.c-tile,.c-hint{transition:none}.c-layer img{animation:none}.c-snow{display:none}}`;

  // White outline until hearted, then solid red.
  const HEART = (on) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-9.6-9.2C.9 7.9 3.2 4.5 6.6 4.5c2.1 0 3.6 1.2 5.4 3.2 1.8-2 3.3-3.2 5.4-3.2 3.4 0 5.7 3.4 4.2 6.8-2.1 4.6-9.6 9.2-9.6 9.2z" fill="${on ? "#E0393E" : "none"}" stroke="${on ? "#E0393E" : "#fff"}" stroke-width="1.9" stroke-linejoin="round"/></svg>`;
  const CHEV = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12.5-7.5z" fill="#fff"/></svg>';
  const SEEN = "frame-seen", HINTED = "frame-hinted";
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  const isTall = (p) => p.width && p.height ? p.height > p.width * 1.05 : false;
  const isWide = (p) => p.width && p.height ? p.width > p.height * 1.05 : false;
  const fits = (p, pref) => pref === "v" ? isTall(p) : pref === "h" ? isWide(p) : true;
  const still = (p) => p.kind === "video" ? (p.poster || p.thumb) : p.url;
  function when(p) {
    const d = new Date(p.created_at || Date.now());
    return isNaN(d) ? "" : MONTHS[d.getMonth()] + " " + d.getDate();
  }
  function store(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }

  // Tile boxes for the current screen. Tiles have real photo shapes (3:4 upright, 4:3 sideways), arranged in
  // columns (wide screens) or rows (tall screens), so photos fill their spot with almost nothing cut off.
  // The arrangement is picked from a few templates by how much of the screen it fills and which photos exist.
  const ASPECT = { v: 3 / 4, h: 4 / 3 };
  const WIDE_T = [
    [["v", 1], ["h", 2], ["v", 2]], [["v", 2], ["h", 2], ["v", 1]], [["h", 2], ["v", 1], ["h", 2]],
    [["v", 1], ["h", 2]], [["h", 2], ["v", 1]], [["v", 1], ["v", 1]], [["h", 2], ["h", 2]], [["v", 1], ["v", 2]],
    [["v", 1], ["h", 1]], [["v", 1], ["v", 1], ["v", 1]], [["h", 1]], [["v", 1]],
  ];
  const TALL_T = [
    [["h", 1], ["v", 2], ["h", 1]], [["h", 1], ["v", 2], ["h", 2]], [["h", 1], ["v", 2]], [["v", 2], ["h", 1]],
    [["h", 1], ["h", 1]], [["h", 1], ["h", 1], ["h", 1]], [["v", 2], ["v", 2]], [["v", 1], ["h", 1]], [["h", 1], ["v", 1]],
    [["v", 1]], [["h", 1]],
  ];
  function layout(W, H, have) {
    const g = Math.round(Math.max(8, Math.min(14, Math.min(W, H) * 0.014)));
    const wide = W >= H, Main = wide ? W : H, Cross = wide ? H : W;
    let best = null;
    for (const tpl of wide ? WIDE_T : TALL_T) {
      const need = { v: 0, h: 0 }; let slots = 0;
      for (const [o, k] of tpl) { need[o] += k; slots += k; }
      if (slots > have.total) continue;
      // photos that would land in the wrong shape of tile
      const short = Math.max(0, need.v - have.v - have.sq) + Math.max(0, need.h - have.h - have.sq);
      // main extent of a group = r * (L - (k-1)g) / k, with r = tile main/cross ratio
      let A = 0, B = 0;
      for (const [o, k] of tpl) { const rr = wide ? ASPECT[o] : 1 / ASPECT[o]; A += rr / k; B += rr * (k - 1) / k; }
      const L = Math.min(Cross - 2 * g, (Main - (tpl.length + 1) * g + g * B) / A);
      if (L <= 0) continue;
      const mainUsed = L * A - g * B + (tpl.length + 1) * g;
      const score = (L * mainUsed) / (W * H) + 0.03 * Math.min(slots, 5) - 0.5 * short;
      if (!best || score > best.score) best = { tpl, L, mainUsed, score };
    }
    if (!best) return [];
    const { tpl, L } = best, boxes = [];
    let m = (Main - best.mainUsed) / 2 + g;
    const c0 = (Cross - L) / 2;
    for (const [o, k] of tpl) {
      const cs = (L - (k - 1) * g) / k, ms = (wide ? ASPECT[o] : 1 / ASPECT[o]) * cs;
      for (let i = 0; i < k; i++) {
        const c = c0 + i * (cs + g);
        boxes.push(wide ? { x: m, y: c, w: ms, h: cs, pref: o, big: k === 1 } : { x: c, y: m, w: cs, h: ms, pref: o, big: k === 1 });
      }
      m += ms + g;
    }
    return boxes.map((b) => ({ ...b, x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.w), h: Math.round(b.h) }));
  }

  window.FrameRenderer = function (root) {
    if (!document.getElementById("c-css")) {
      const s = document.createElement("style"); s.id = "c-css"; s.textContent = CSS; document.head.appendChild(s);
    }
    root.innerHTML = `<div class="c-wrap"><div class="c-frame" aria-hidden="true"><i></i><i></i><i></i><i></i></div><div class="c-stage" role="region" aria-label="Family photos">
      <div class="c-tiles"></div>
      <div class="c-empty" hidden>No photos yet<small>They'll show up here as the family adds them.</small></div>
      <div class="c-hint">Tap any photo to see it big</div><div class="c-hint c-fstip" role="status"></div>
      <div class="c-ctrls"><button class="c-ctrl c-capbtn" hidden></button><button class="c-ctrl c-modebtn" hidden></button><button class="c-ctrl c-fs" hidden></button><button class="c-ctrl c-pause" hidden aria-pressed="false"></button></div>
      <div class="c-focus" hidden role="dialog" aria-label="Photo">
        <img class="c-fbg" alt="" aria-hidden="true"><div class="c-fmedia"></div>
        <div class="c-fbar"><div class="c-fcap"><div class="c-text"></div><div class="c-from"></div></div>
          <button class="c-btn c-heart" aria-label="Heart this photo"></button></div>
        <button class="c-btn c-arrow c-prev" aria-label="Previous photo">${CHEV("M15 5l-7 7 7 7")}</button>
        <button class="c-btn c-arrow c-next" aria-label="Next photo">${CHEV("M9 5l7 7-7 7")}</button>
        <button class="c-btn c-sound" hidden>Tap for sound</button>
        <button class="c-btn c-back">Back to all photos</button>
      </div></div></div>`;
    const stage = root.querySelector(".c-stage"), $ = (s) => stage.querySelector(s);
    const tilesEl = $(".c-tiles"), empty = $(".c-empty"), hint = $(".c-hint"), focus = $(".c-focus"), pauseBtn = $(".c-pause");
    const fbg = $(".c-fbg"), fmedia = $(".c-fmedia"), fheart = $(".c-heart"), sound = $(".c-sound");
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");

    let list = [], opts = {}, queue = [], tiles = [], timer = 0, stopped = false, focusIdx = -1, idleTimer = 0, paused = false;
    const VIEW = "frame-view", view = Object.assign({ single: false, nocap: false }, store(VIEW, {}));
    const seen = new Set(store(SEEN, []));
    const byId = (id) => list.find((p) => p.id === id);

    // ---- what to show next: newest first, then a shuffle of everything, never a photo already on screen
    function refill() {
      const a = list.slice();
      for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
      queue = a.map((p) => p.id);
    }
    function onScreen() { return new Set(tiles.map((t) => t.id).filter(Boolean)); }
    // How far a photo's shape is from a box's shape (0 = same shape).
    const misfit = (p, b) => b && b.any ? 0 : !b || !p.width || !p.height ? 0.5 : Math.abs(Math.log((p.width / p.height) / (b.w / b.h)));
    const GOOD = 0.3;                               // misfit below this = same orientation (crop under ~25%)
    function take(b, strict) {
      const shown = onScreen(), ok = (id) => !shown.has(id) && byId(id);
      if (!queue.filter(ok).length) refill();
      const free = queue.filter(ok);
      // next in line that suits this tile; else any unshown photo that suits it; else (not strict) the closest shape
      let id = free.find((x) => misfit(byId(x), b) < GOOD);
      if (!id) { const p = list.find((q) => !shown.has(q.id) && misfit(q, b) < GOOD); if (p) id = p.id; }
      if (!id && !strict) id = free.slice().sort((x, y) => misfit(byId(x), b) - misfit(byId(y), b))[0];
      if (!id) return null;
      const i = queue.indexOf(id); if (i >= 0) queue.splice(i, 1);
      return byId(id);
    }

    // ---- tiles
    function build() {
      const have = { v: 0, h: 0, sq: 0, total: list.length };
      for (const p of list) have[isTall(p) ? "v" : isWide(p) ? "h" : "sq"]++;
      const boxes = !list.length ? [] : view.single ? [{ x: 0, y: 0, w: stage.clientWidth, h: stage.clientHeight, any: true, big: true }]
        : layout(stage.clientWidth, stage.clientHeight, have);
      while (tiles.length > boxes.length) { const t = tiles.pop(); t.el.remove(); }
      while (tiles.length < boxes.length) {
        const el = document.createElement("div"); el.className = "c-tile";
        const open = document.createElement("button"); open.className = "c-open";
        const heart = document.createElement("button"); heart.className = "c-theart"; heart.hidden = true;
        el.append(open, heart);
        const t = { el, open, heart, id: null, shown: null, box: null, at: 0 };
        open.addEventListener("click", () => { if (t.shown) openFocus(t.shown); open.blur(); });
        heart.addEventListener("click", () => { const p = byId(t.shown); if (p) toggleHeart(p); heart.blur(); });
        tilesEl.appendChild(el); tiles.push(t);
      }
      boxes.forEach((b, i) => {
        const t = tiles[i]; t.box = b;
        Object.assign(t.el.style, { left: b.x + "px", top: b.y + "px", width: b.w + "px", height: b.h + "px" });
        t.el.classList.toggle("narrow", b.w < 320);
        if (t.id && byId(t.id) && misfit(byId(t.id), b) >= GOOD) { t.id = null; }
        if (!t.id) fill(t, take(b));
        t.open.querySelectorAll(".c-layer").forEach((l) => { const p = byId(l.dataset.id); if (p) { place(l, p, t); fitCap(l, capBox(l, b)); } });
      });
      empty.hidden = list.length > 0;
      pauseBtn.hidden = !list.length; capBtn.hidden = !list.length; modeBtn.hidden = !list.length;
    }
    function paintHeart(t) {
      const p = byId(t.shown);
      t.heart.hidden = !p; if (!p) return;
      t.heart.classList.toggle("on", !!p.hearted);
      t.heart.innerHTML = HEART(p.hearted);
      t.heart.setAttribute("aria-pressed", String(!!p.hearted));
      t.heart.setAttribute("aria-label", p.hearted ? "Remove heart" : "Heart this photo");
    }
    function place(layer, p, t) {
      const img = layer.querySelector("img"); if (img) img.style.objectPosition = isTall(p) ? "50% 30%" : "50% 42%";
      if (!view.single || !t || !t.box) {
        Object.assign(layer.style, { left: "", top: "", width: "", height: "", right: "", bottom: "" });
        if (t) Object.assign(t.heart.style, { right: "", bottom: "" });
        return;
      }
      // As big as the screen allows: thin margins, and the photo may be trimmed up to ~15% so its shape leans
      // toward the screen's shape (a sideways photo on a sideways screen nearly fills it).
      const W = t.box.w, H = t.box.h, m = Math.round(Math.max(10, Math.min(W, H) * 0.025));
      const pa = p.width && p.height ? p.width / p.height : 4 / 3, aw = W - 2 * m, ah = H - 2 * m, sa = aw / ah;
      const CUT = 0.15, ba = sa > pa ? Math.min(sa, pa / (1 - CUT)) : Math.max(sa, pa * (1 - CUT));
      let w = aw, h = aw / ba; if (h > ah) { h = ah; w = ah * ba; }
      // the space around it takes a soft wash of the photo's own colour
      if (t.open.lastElementChild === layer) stage.style.setProperty("--wash", p.color || "#F5EFE6");
      const x = Math.round((W - w) / 2), y = Math.round((H - h) / 2);
      Object.assign(layer.style, { left: x + "px", top: y + "px", width: Math.round(w) + "px", height: Math.round(h) + "px", right: "auto", bottom: "auto" });
      if (layer.classList.contains("on") || !layer.isConnected || layer === t.open.lastElementChild)
        Object.assign(t.heart.style, { right: (W - x - Math.round(w) + 8) + "px", bottom: (H - y - Math.round(h) + 8) + "px" });
    }
    const capBox = (layer, b) => view.single ? { w: layer.offsetWidth || b.w, big: true } : b;
    // Caption size follows the tile and the caption: short captions on big tiles get big type,
    // long ones shrink (down to a floor) to stay within two lines.
    function fitCap(layer, b) {
      const el = layer.querySelector(".c-cap .c-text"); if (!el || el.hidden || !b) return;
      const max = Math.round(Math.max(16, Math.min(b.big ? 28 : 21, b.w / 13))), min = 14;
      // One line if it fits without getting much smaller; otherwise two lines at the largest size that fits.
      // Never "…": a very long caption just wraps onto more lines at the smallest size.
      const fit = (size, oneLine) => { el.style.fontSize = size + "px"; el.style.whiteSpace = oneLine ? "nowrap" : "normal";
        return oneLine ? el.scrollWidth <= el.clientWidth + 1 : el.offsetHeight <= size * 1.15 * 2 + 2; };
      const floor1 = Math.max(min, Math.round(max * 0.78));
      for (let size = max; size >= floor1; size--) if (fit(size, true)) return;
      for (let size = max; size > min; size--) if (fit(size, false)) return;
      fit(min, false);
    }
    function paintLayer(layer, p) {
      layer.querySelector(".c-text").textContent = p.caption || "";
      layer.querySelector(".c-text").hidden = !p.caption;
      const from = layer.querySelector(".c-from"); from.textContent = p.uploader ? "From " + p.uploader : "";
      const w = document.createElement("span"); w.className = "c-when"; w.textContent = (p.uploader ? " · " : "") + when(p); from.append(w);
      const badges = layer.querySelector(".c-badges");
      badges.innerHTML = seen.has(p.id) ? "" : '<span class="c-new">New</span>';
    }
    async function fill(t, p) {
      if (!p) return;
      t.id = p.id; t.at = Date.now();
      t.open.setAttribute("aria-label", "See bigger: " + (p.caption || (p.uploader ? "photo from " + p.uploader : "photo")));
      const layer = document.createElement("div"); layer.className = "c-layer";
      const img = new Image(); img.alt = ""; img.decoding = "async"; img.draggable = false; img.src = still(p);
      layer.append(img);
      layer.insertAdjacentHTML("beforeend", (p.kind === "video" ? `<div class="c-play">${PLAY}</div>` : "") +
        '<div class="c-scrim"></div><div class="c-cap"><div class="c-text"></div><div class="c-from"></div></div><div class="c-badges"></div>');
      layer.dataset.id = p.id;
      paintLayer(layer, p);
      try { await img.decode(); } catch {
        if (t.id === p.id && !stopped) { t.id = null; setTimeout(() => fill(t, take(t.box)), 1500); }
        return;
      }
      if (t.id !== p.id || stopped) return;
      t.open.appendChild(layer); place(layer, p, t); fitCap(layer, capBox(layer, t.box));
      t.shown = p.id; paintHeart(t);
      requestAnimationFrame(() => requestAnimationFrame(() => layer.classList.add("on")));
      const old = [...t.open.querySelectorAll(".c-layer")].filter((l) => l !== layer);
      old.forEach((l) => l.classList.add("out"));
      setTimeout(() => old.forEach((l) => l.remove()), 1800);
      // Counts as seen once it has been on screen for a while.
      setTimeout(() => { if (t.id === p.id && !seen.has(p.id)) { seen.add(p.id); save(SEEN, [...seen].slice(-2000)); } }, 20000);
    }
    function swap() {
      if (paused || focusIdx >= 0 || list.length <= tiles.length) return;   // (one at a time: 1 tile, so any 2+ photos rotate)
      // Oldest tile first, so every spot gets fresh photos in turn.
      for (const t of tiles.slice().sort((a, b) => a.at - b.at)) {
        const p = take(t.box, true);
        if (p) { fill(t, p); return; }
      }
    }
    function tick() {
      clearTimeout(timer);
      if (stopped) return;
      timer = setTimeout(() => { if (!reduce.matches) swap(); tick(); }, view.single ? (opts.interval || 15000) : Math.max(4000, (opts.interval || 15000) * 0.4));
    }

    // ---- pause: stops the tiles from changing until pressed again
    const PAUSE_I = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="4.5" width="4" height="15" rx="1.2" fill="#fff"/><rect x="14" y="4.5" width="4" height="15" rx="1.2" fill="#fff"/></svg>';
    function paintPause() {
      pauseBtn.innerHTML = paused ? PLAY : PAUSE_I;
      pauseBtn.setAttribute("aria-pressed", String(paused));
      pauseBtn.setAttribute("aria-label", paused ? "Play: start changing the photos again" : "Pause: keep these photos on screen");
    }
    pauseBtn.addEventListener("click", () => { paused = !paused; paintPause(); pauseBtn.blur(); if (!paused) setTimeout(swap, 600); });
    paintPause();

    // ---- captions on/off and collage / one at a time (remembered on this device)
    const capBtn = $(".c-capbtn"), modeBtn = $(".c-modebtn");
    const CAP_ON = '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M7 11h6M7 15h10"/></svg>';
    const CAP_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3" opacity=".55"/><path d="M7 11h6M7 15h10" opacity=".55"/><path d="M4 3l16 18"/></svg>';
    const GRID = '<svg viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><rect x="3" y="3" width="8" height="10" rx="1.6"/><rect x="13" y="3" width="8" height="6" rx="1.6"/><rect x="13" y="11" width="8" height="10" rx="1.6"/><rect x="3" y="15" width="8" height="6" rx="1.6"/></svg>';
    const ONE = '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" aria-hidden="true"><rect x="4" y="5" width="16" height="14" rx="2"/><path d="M4 16l5-4 4 3 3-2 4 3" stroke-linejoin="round"/></svg>';
    const tip = (text) => { fsTip.textContent = text; fsTip.classList.add("show"); clearTimeout(tipT); tipT = setTimeout(() => fsTip.classList.remove("show"), 2200); };
    function paintView() {
      stage.classList.toggle("nocap", view.nocap); stage.classList.toggle("single", view.single);
      capBtn.innerHTML = view.nocap ? CAP_OFF : CAP_ON;
      capBtn.setAttribute("aria-label", view.nocap ? "Show captions" : "Hide captions"); capBtn.title = capBtn.getAttribute("aria-label");
      modeBtn.innerHTML = view.single ? GRID : ONE;
      modeBtn.setAttribute("aria-label", view.single ? "Show a collage" : "Show one photo at a time"); modeBtn.title = modeBtn.getAttribute("aria-label");
    }
    capBtn.addEventListener("click", () => {
      view.nocap = !view.nocap; save(VIEW, view); paintView(); capBtn.blur();
      tip(view.nocap ? "Captions hidden" : "Captions showing");
    });
    modeBtn.addEventListener("click", () => {
      view.single = !view.single; save(VIEW, view); paintView(); modeBtn.blur();
      for (const t of tiles) t.el.remove();
      tiles = []; build(); tick();
      tip(view.single ? "One photo at a time" : "Collage");
    });
    paintView();

    // ---- full screen (Mac and iPad Safari/Chrome; iPhones and home-screen apps don't need or support it)
    const fsBtn = $(".c-fs"), docEl = document.documentElement;
    const reqFS = docEl.requestFullscreen || docEl.webkitRequestFullscreen;
    const exitFS = document.exitFullscreen || document.webkitExitFullscreen;
    const isFS = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
    const standalone = navigator.standalone || matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches;
    const FS_IN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    const FS_OUT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    function paintFS() {
      fsBtn.innerHTML = isFS() ? FS_OUT : FS_IN;
      fsBtn.setAttribute("aria-label", isFS() ? "Exit full screen" : "Full screen");
      fsBtn.title = isFS() ? "Exit full screen" : "Full screen";
    }
    fsBtn.hidden = !reqFS || standalone;
    // If the browser refuses (some do, e.g. while a tab is being remote-controlled), say how to do it by hand.
    const fsTip = $(".c-fstip"); let tipT = 0;
    function refused() {
      const mac = /Mac/.test(navigator.platform) && !("ontouchend" in document);
      fsTip.textContent = mac ? "Press Control + Command + F for full screen" : "Full screen isn't available here";
      fsTip.classList.add("show"); clearTimeout(tipT); tipT = setTimeout(() => fsTip.classList.remove("show"), 4000);
    }
    fsBtn.addEventListener("click", () => {
      fsBtn.blur();
      const leaving = isFS();
      try {
        const p = leaving ? exitFS.call(document) : reqFS.call(docEl);
        if (p && p.catch) p.catch(() => { if (!leaving) refused(); });
      } catch { if (!leaving) refused(); }
    });
    document.addEventListener("fullscreenerror", refused);
    document.addEventListener("webkitfullscreenerror", refused);
    document.addEventListener("fullscreenchange", paintFS);
    document.addEventListener("webkitfullscreenchange", paintFS);
    paintFS();

    // ---- the big view
    let fdown = null, vid = null;
    function openFocus(id) {
      focusIdx = list.findIndex((p) => p.id === id);
      if (focusIdx < 0) return;
      focus.hidden = false; showFocus(); bump();
      hint.classList.remove("show"); save(HINTED, true);
    }
    function closeFocus() {
      focusIdx = -1; focus.hidden = true; clearTimeout(idleTimer);
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      if (vid) { vid.pause(); vid = null; }
      fmedia.innerHTML = "";
    }
    function bump() { clearTimeout(idleTimer); idleTimer = setTimeout(closeFocus, 120000); }
    function paintFocus() {
      const p = list[focusIdx]; if (!p) return;
      $(".c-fcap .c-text").textContent = p.caption || "";
      $(".c-fcap .c-from").textContent = [p.uploader && "From " + p.uploader, when(p)].filter(Boolean).join(" · ");
      fheart.innerHTML = HEART(p.hearted); fheart.classList.toggle("on", !!p.hearted);
      fheart.setAttribute("aria-pressed", String(!!p.hearted));
      fheart.setAttribute("aria-label", p.hearted ? "Remove heart" : "Heart this photo");
    }
    function showFocus() {
      const p = list[focusIdx]; if (!p) { closeFocus(); return; }
      if (vid) { vid.pause(); vid = null; }
      fmedia.innerHTML = "";
      fbg.src = still(p);
      if (p.kind === "video") {
        vid = document.createElement("video");
        Object.assign(vid, { muted: true, playsInline: true, autoplay: true, loop: true, preload: "auto", poster: p.poster || p.thumb || "" });
        vid.setAttribute("playsinline", ""); vid.setAttribute("muted", "");
        vid.src = p.url; fmedia.append(vid);
        vid.play().catch(() => {});
        sound.hidden = false; sound.textContent = "Tap for sound";
      } else {
        const img = new Image(); img.alt = p.caption || "Family photo"; img.src = p.url; img.draggable = false; fmedia.append(img);
        sound.hidden = true;
      }
      const many = list.length > 1;
      $(".c-prev").hidden = !many; $(".c-next").hidden = !many;
      paintFocus();
      const nx = list[(focusIdx + 1) % list.length];
      if (nx) { const pre = new Image(); pre.src = still(nx); }
    }
    function step(d) { if (focusIdx < 0 || !list.length) return; focusIdx = (focusIdx + d + list.length) % list.length; showFocus(); bump(); }
    function toggleSound() {
      if (!vid) return;
      vid.muted = !vid.muted; if (!vid.muted) vid.play().catch(() => {});
      sound.textContent = vid.muted ? "Tap for sound" : "Sound on · tap to mute";
    }
    focus.addEventListener("pointerdown", (e) => { fdown = { x: e.clientX, y: e.clientY }; bump(); });
    focus.addEventListener("pointerup", (e) => {
      if (!fdown || e.target.closest(".c-btn")) { fdown = null; return; }
      const dx = e.clientX - fdown.x, dy = e.clientY - fdown.y; fdown = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1);
      else if (Math.abs(dy) > 80 && dy > 0) closeFocus();             // swipe down = back to all photos
      else if (Math.abs(dx) < 12 && Math.abs(dy) < 12) toggleSound();
    });
    focus.addEventListener("pointercancel", () => { fdown = null; });
    $(".c-prev").addEventListener("click", () => step(-1));
    $(".c-next").addEventListener("click", () => step(1));
    $(".c-back").addEventListener("click", closeFocus);
    sound.addEventListener("click", toggleSound);
    async function toggleHeart(p) {
      const on = !p.hearted; p.hearted = on; p.hearts = Math.max(0, (p.hearts || 0) + (on ? 1 : -1));
      if (focusIdx >= 0) paintFocus(); repaintTiles();
      try {
        const r = opts.onHeart && await opts.onHeart(p, on);
        if (r && typeof r.hearts === "number") { p.hearts = r.hearts; if (list[focusIdx] === p) paintFocus(); repaintTiles(); }
      } catch {}
    }
    fheart.addEventListener("click", () => { const p = list[focusIdx]; if (p) { bump(); toggleHeart(p); } });
    function onKey(e) {
      if (focusIdx < 0) return;
      if (e.key === "ArrowRight") step(1); else if (e.key === "ArrowLeft") step(-1); else if (e.key === "Escape") closeFocus();
    }
    document.addEventListener("keydown", onKey);

    function repaintTiles() {
      for (const t of tiles) {
        for (const l of t.open.querySelectorAll(".c-layer")) { const p = byId(l.dataset.id); if (p) { paintLayer(l, p); fitCap(l, capBox(l, t.box)); } }
        paintHeart(t);
      }
    }

    // ---- Christmas Day: a little snow over the collage
    function snow() {
      const d = new Date();
      if (d.getMonth() !== 11 || d.getDate() !== 25 || reduce.matches) return;
      const s = document.createElement("div"); s.className = "c-snow"; s.setAttribute("aria-hidden", "true");
      for (let i = 0; i < 40; i++) {
        const f = document.createElement("i"), size = 3 + Math.random() * 6, dur = 9 + Math.random() * 10;
        f.style.cssText = `left:${Math.random() * 100}%;width:${size}px;height:${size}px;opacity:${0.5 + Math.random() * 0.45};` +
          `--dx:${Math.round(Math.random() * 60 - 30)}px;animation-duration:${dur}s;animation-delay:-${Math.random() * dur}s`;
        s.append(f);
      }
      stage.append(s);
    }

    let rz = 0;
    function onResize() { clearTimeout(rz); rz = setTimeout(build, 150); }
    addEventListener("resize", onResize);

    return {
      start(photos, o) {
        opts = Object.assign({ interval: 15000 }, o || {});
        list = photos.slice(); stopped = false;
        queue = list.map((p) => p.id);                                   // newest first on the first pass
        build(); tick(); snow();
        if (list.length && !store(HINTED, false)) {
          setTimeout(() => hint.classList.add("show"), 2500);
          setTimeout(() => hint.classList.remove("show"), 12000);
        }
      },
      addPhotos(photos) {
        const fresh = photos.filter((p) => !byId(p.id));
        if (!fresh.length) return;
        list = fresh.concat(list);
        queue = fresh.map((p) => p.id).concat(queue.filter((id) => !fresh.some((p) => p.id === id)));
        const n = tiles.length; build();
        if (tiles.length === n) setTimeout(swap, 1500);
        if (focusIdx >= 0) focusIdx += fresh.length;
      },
      updatePhotos(photos) {
        for (const p of photos) { const q = byId(p.id); if (q) Object.assign(q, p); }
        repaintTiles(); if (focusIdx >= 0) paintFocus();
      },
      removePhotos(ids) {
        const gone = new Set(ids), focused = list[focusIdx];
        list = list.filter((p) => !gone.has(p.id));
        queue = queue.filter((id) => !gone.has(id));
        if (focused) { focusIdx = list.indexOf(focused); if (focusIdx < 0) closeFocus(); }
        const hit = tiles.filter((t) => gone.has(t.id));
        hit.forEach((t) => { t.id = null; t.shown = null; paintHeart(t); });
        build();
      },
      stop() {
        stopped = true; clearTimeout(timer); clearTimeout(idleTimer);
        document.removeEventListener("keydown", onKey); removeEventListener("resize", onResize);
        document.removeEventListener("fullscreenchange", paintFS); document.removeEventListener("webkitfullscreenchange", paintFS);
        root.innerHTML = "";
      },
    };
  };
})();
