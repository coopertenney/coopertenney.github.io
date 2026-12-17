// Shared by the frame viewer (/frame), upload (/frame/upload) and admin (/frame/admin) pages.
// Talks to Supabase with plain fetch: SECURITY DEFINER RPCs for reading/hearts/admin, the frame_api Edge Function
// for anything that touches Storage. No secrets live here: the publishable key only reaches those RPCs, and every
// one of them checks the frame key or a passcode on the server.
(function () {
  const PROD = { url: "https://riqalijyhcgwancvcjci.supabase.co", key: "sb_publishable_s_9j1dfybmJ5nvOx9mOPrA_CvAEsEWs" };
  // On localhost the pages use the local mock backend (~/dev/tools/frame-app/test) unless told otherwise:
  //   localStorage["frame-dev-sb"] = "prod" to hit the real project, or a URL for another mock.
  const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const devPick = local ? (localStorage.getItem("frame-dev-sb") || "http://localhost:54321") : "prod";
  const SB = devPick === "prod" ? PROD : { url: devPick, key: "dev" };
  const BUCKET = "frame_media";

  const get = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
  const put = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} };

  class NetError extends Error {}

  async function post(url, body, timeoutMs = 20000) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeoutMs);
    let r;
    try {
      r = await fetch(url, { method: "POST", headers: { apikey: SB.key, "content-type": "application/json" },
                             body: JSON.stringify(body), signal: ctl.signal, cache: "no-store" });
    } catch (e) { throw new NetError("offline"); }
    finally { clearTimeout(t); }
    const text = await r.text();
    let j = null; try { j = text ? JSON.parse(text) : null; } catch {}
    if (!r.ok && !(j && j.ok === false && r.status < 500)) throw Object.assign(new Error((j && (j.message || j.error)) || `HTTP ${r.status}`), { status: r.status });
    return j;
  }
  const rpc = (fn, args) => post(`${SB.url}/rest/v1/rpc/${fn}`, args);
  const api = (action, body) => post(`${SB.url}/functions/v1/frame_api`, { action, ...body }, 45000);

  const enc = (p) => p.split("/").map(encodeURIComponent).join("/");
  const mediaUrl = (p) => (p ? `${SB.url}/storage/v1/object/public/${BUCKET}/${enc(p)}` : null);

  // The photo object every renderer receives.
  function toPhoto(raw) {
    return {
      id: raw.id,
      kind: raw.kind,                       // "photo" | "video"
      url: mediaUrl(raw.full),              // frame-quality JPEG (~2560px long edge), or the video file
      thumb: mediaUrl(raw.thumb),           // ~480px JPEG
      poster: mediaUrl(raw.poster) || null, // videos: a still from the clip (~1600px); null for photos
      width: raw.width || null, height: raw.height || null,
      color: raw.color || null,             // "#rrggbb" average colour, handy for backgrounds/placeholders
      duration: raw.duration || null,       // seconds, videos only
      taken_at: raw.taken_at || null,       // ISO time from EXIF, null when unknown
      caption: raw.caption || "",
      uploader: raw.uploader || "",
      hearts: raw.hearts || 0,              // how many devices have hearted it
      hearted: !!raw.hearted,               // has THIS device hearted it
      created_at: raw.created_at,           // when it arrived in the frame (ISO)
    };
  }

  // Plain-English messages for server error codes.
  const MESSAGES = {
    wrong: "That word didn't work. Check the spelling and try again.",
    locked: "Too many tries. Please wait 15 minutes, then try again.",
    not_allowed: "That word lets you watch the frame, but not add photos. Ask Cooper for the family passcode.",
    offline: "You're not connected to the internet right now.",
  };
  const say = (code) => MESSAGES[code] || "Something went wrong. Please try again in a minute.";

  // A random id for this browser, used for hearts (a heart is per device).
  function deviceId() {
    let d = get("frame-device");
    if (!d) { d = "d-" + (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now()); put("frame-device", d); }
    return d;
  }

  window.Frame = { SB, BUCKET, rpc, api, mediaUrl, toPhoto, say, get, put, deviceId, NetError, isLocal: local };
})();
