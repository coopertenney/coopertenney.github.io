// PLACEHOLDER slideshow for the family frame. The real (designed) slideshow replaces this file.
//
// Contract a renderer must keep (the shell in index.html only ever uses these):
//   const r = window.FrameRenderer(rootElement);
//   r.start(photos, opts)     photos: newest-first array of photo objects (see Frame.toPhoto in common.js)
//                             opts.onHeart(photo, on) -> Promise<{hearts, hearted}>  record/undo this device's heart
//                             opts.interval  ms per photo (15000)
//   r.addPhotos(photos)       new arrivals; show them soon
//   r.updatePhotos(photos)    same ids, changed caption/hearts/hearted
//   r.removePhotos(ids)       hidden or deleted by the admin; drop them
//   r.stop()                  tear down (remove listeners/timers)
// The renderer owns everything inside rootElement: layout, gestures, captions, the heart button, video sound.
// Agreed behaviour: plays by default, 15 s per photo, swipe back/forward, a tap pauses (on a video a tap turns
// sound on), videos start muted, captions visible, a heart button that toggles this device's heart.
(function () {
  const CSS = `
.r-stage{position:absolute;inset:0;overflow:hidden;background:#111;touch-action:none;user-select:none;-webkit-user-select:none}
.r-slide{position:absolute;inset:0;opacity:0;transition:opacity 1.2s ease}
.r-slide.on{opacity:1}
.r-slide img,.r-slide video{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;display:block}
.r-bar{position:absolute;left:0;right:0;bottom:0;display:flex;align-items:flex-end;gap:16px;
  padding:48px max(24px,env(safe-area-inset-right)) max(24px,env(safe-area-inset-bottom)) max(24px,env(safe-area-inset-left));
  background:linear-gradient(transparent,rgb(0 0 0/.55));color:#fff;pointer-events:none}
.r-cap{flex:1;font:500 clamp(18px,2.6vw,30px)/1.3 -apple-system,system-ui,sans-serif;text-shadow:0 1px 3px rgb(0 0 0/.6)}
.r-cap small{display:block;font-size:.65em;opacity:.85;margin-top:4px}
.r-heart{pointer-events:auto;width:72px;height:72px;border-radius:50%;border:0;background:rgb(0 0 0/.35);color:#fff;
  display:grid;place-items:center;cursor:pointer;flex:none;position:relative}
.r-heart svg{width:38px;height:38px}
.r-heart.on{color:#ff4d5e}
.r-heart b{position:absolute;right:-4px;top:-4px;min-width:26px;height:26px;border-radius:13px;background:#fff;color:#111;
  font:700 14px/26px system-ui;padding:0 6px}
.r-heart b:empty{display:none}
.r-pill{position:absolute;top:max(20px,env(safe-area-inset-top));left:50%;transform:translateX(-50%);background:rgb(0 0 0/.5);
  color:#fff;font:600 17px system-ui;padding:8px 16px;border-radius:20px;opacity:0;transition:opacity .3s;pointer-events:none}
.r-pill.show{opacity:1}
.r-empty[hidden],.r-heart[hidden]{display:none}
.r-empty{position:absolute;inset:0;display:grid;place-items:center;color:#ddd;font:500 22px/1.4 system-ui;text-align:center;padding:24px}`;
  const HEART = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 21s-7.5-4.6-10-9.2C.4 8.6 2.3 4.5 6.2 4.5c2.3 0 3.8 1.3 4.8 2.8 1-1.5 2.5-2.8 4.8-2.8 3.9 0 5.8 4.1 4.2 7.3C19.5 16.4 12 21 12 21z"/></svg>';
  const HEART_O = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20s-7-4.3-9.3-8.6C1.2 8.4 3 5 6.3 5c2.2 0 3.6 1.3 4.6 2.8h2.2C14.1 6.3 15.5 5 17.7 5 21 5 22.8 8.4 21.3 11.4 19 15.7 12 20 12 20z"/></svg>';

  window.FrameRenderer = function (root) {
    if (!document.getElementById("r-css")) {
      const s = document.createElement("style"); s.id = "r-css"; s.textContent = CSS; document.head.appendChild(s);
    }
    root.innerHTML = `<div class="r-stage"><div class="r-slide"></div><div class="r-slide"></div>
      <div class="r-bar"><div class="r-cap"></div><button class="r-heart" aria-label="Heart this photo"><b></b></button></div>
      <div class="r-pill"></div><div class="r-empty" hidden>No photos yet.<br>They'll appear here as the family adds them.</div></div>`;
    const stage = root.firstElementChild;
    const slides = [...stage.querySelectorAll(".r-slide")];
    const cap = stage.querySelector(".r-cap"), heart = stage.querySelector(".r-heart"), pill = stage.querySelector(".r-pill");
    const empty = stage.querySelector(".r-empty");
    let list = [], idx = 0, front = 0, timer = 0, paused = false, opts = {}, pillTimer = 0, fails = 0, stopped = false;

    const cur = () => list[idx];
    function flash(text, keep) {
      pill.textContent = text; pill.classList.add("show"); clearTimeout(pillTimer);
      if (!keep) pillTimer = setTimeout(() => pill.classList.remove("show"), 1600);
    }
    function paintBar() {
      const p = cur();
      if (!p) { cap.textContent = ""; heart.hidden = true; return; }
      heart.hidden = false;
      cap.innerHTML = "";
      if (p.caption) cap.append(p.caption);
      if (p.uploader) { const s = document.createElement("small"); s.textContent = "from " + p.uploader; cap.append(s); }
      heart.classList.toggle("on", p.hearted);
      heart.innerHTML = (p.hearted ? HEART : HEART_O) + `<b>${p.hearts || ""}</b>`;
    }
    function schedule(ms) { clearTimeout(timer); if (!paused && !stopped) timer = setTimeout(() => go(1), ms); }

    function show(i) {
      if (!list.length) { empty.hidden = false; slides.forEach((s) => { s.classList.remove("on"); s.innerHTML = ""; }); paintBar(); return; }
      empty.hidden = true;
      idx = (i + list.length) % list.length;
      const p = cur(), back = slides[1 - front];
      back.innerHTML = ""; back.style.background = p.color || "#111";
      let el;
      if (p.kind === "video") {
        el = document.createElement("video");
        Object.assign(el, { muted: true, playsInline: true, autoplay: true, preload: "auto", poster: p.poster || p.thumb });
        el.setAttribute("playsinline", ""); el.setAttribute("muted", "");
        el.src = p.url;
        el.onended = () => go(1);
        el.onplaying = () => { fails = 0; schedule(Math.max(opts.interval, Math.min(((p.duration || 30) + 1) * 1000, 90000))); };
      } else {
        el = new Image(); el.decoding = "async"; el.alt = p.caption || ""; el.src = p.url;
        el.onload = () => { fails = 0; };
      }
      el.onerror = () => { if (cur() === p && ++fails < list.length) go(1); };
      back.appendChild(el);
      requestAnimationFrame(() => { back.classList.add("on"); slides[front].classList.remove("on"); front = 1 - front;
        const old = slides[1 - front]; setTimeout(() => { if (!old.classList.contains("on")) { old.querySelectorAll("video").forEach((v) => v.pause()); } }, 1300); });
      paintBar();
      schedule(opts.interval);
      const next = list[(idx + 1) % list.length];
      if (next && next.kind === "photo") { const pre = new Image(); pre.src = next.url; }
    }
    function go(step) { show(idx + step); }

    // Gestures: horizontal swipe = previous/next; tap = pause (photo) or sound on/off (video).
    let down = null;
    stage.addEventListener("pointerdown", (e) => { down = { x: e.clientX, y: e.clientY, t: Date.now() }; });
    stage.addEventListener("pointerup", (e) => {
      if (!down) return; const dx = e.clientX - down.x, dy = e.clientY - down.y; const d = down; down = null;
      if (e.target.closest(".r-heart")) return;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) { go(dx < 0 ? 1 : -1); return; }
      if (Math.abs(dx) < 12 && Math.abs(dy) < 12 && Date.now() - d.t < 600) tap();
    });
    stage.addEventListener("pointercancel", () => { down = null; });
    function tap() {
      const v = slides[front].querySelector("video");
      if (v && cur()?.kind === "video") { v.muted = !v.muted; if (!v.muted) v.play().catch(() => {}); flash(v.muted ? "Sound off" : "Sound on"); return; }
      paused = !paused;
      if (paused) { clearTimeout(timer); flash("Paused · tap to play", true); }
      else { pill.classList.remove("show"); flash("Playing"); schedule(4000); }
    }
    function onKey(e) { if (e.key === "ArrowRight") go(1); else if (e.key === "ArrowLeft") go(-1); else if (e.key === " ") tap(); }
    document.addEventListener("keydown", onKey);

    heart.addEventListener("click", async () => {
      const p = cur(); if (!p || !opts.onHeart) return;
      const on = !p.hearted; p.hearted = on; p.hearts = Math.max(0, (p.hearts || 0) + (on ? 1 : -1)); paintBar();
      if (on) flash("♥");
      try { const r = await opts.onHeart(p, on); if (r && typeof r.hearts === "number") { p.hearts = r.hearts; if (cur() === p) paintBar(); } } catch {}
    });

    return {
      start(photos, o) { opts = Object.assign({ interval: 15000 }, o || {}); list = photos.slice(); stopped = false; show(0); },
      addPhotos(photos) {
        const fresh = photos.filter((p) => !list.some((q) => q.id === p.id));
        if (!fresh.length) return;
        const wasEmpty = !list.length;
        list.splice(wasEmpty ? 0 : idx + 1, 0, ...fresh);
        if (wasEmpty) show(0);
      },
      updatePhotos(photos) {
        for (const p of photos) { const i = list.findIndex((q) => q.id === p.id); if (i >= 0) list[i] = Object.assign(list[i], p); }
        paintBar();
      },
      removePhotos(ids) {
        const gone = new Set(ids), showing = cur();
        list = list.filter((p) => !gone.has(p.id));
        if (showing && gone.has(showing.id)) show(Math.min(idx, list.length - 1));
        else idx = Math.max(0, list.indexOf(showing));
        if (!list.length) show(0);
      },
      stop() { stopped = true; clearTimeout(timer); document.removeEventListener("keydown", onKey); root.innerHTML = ""; },
    };
  };
})();
