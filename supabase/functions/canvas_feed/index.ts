// canvas_feed: fetches the signed-in user's Canvas calendar feed for coopertenney.org/todo.
// Browsers can't read the feed directly (Canvas sends no CORS headers). Nothing is stored or logged here.
// Deploy with JWT verification ON.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const FEED = /^https:\/\/canvas\.stanford\.edu\/feeds\/calendars\/user_[A-Za-z0-9]+\.ics$/;
const ORIGINS = ["https://coopertenney.org", "https://www.coopertenney.org"];
const MAX = 5_000_000;

Deno.serve(async (req) => {
  const origin = req.headers.get("origin") ?? "";
  const cors = {
    "Access-Control-Allow-Origin": ORIGINS.includes(origin) ? origin : ORIGINS[0],
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "POST only" }, 405);

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!);
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer /i, "");
  const { data } = await sb.auth.getUser(token);
  if (!data?.user) return reply({ error: "Sign in first." }, 401);

  const url = String((await req.json().catch(() => null))?.url ?? "");
  if (!FEED.test(url)) return reply({ error: "That isn't a Stanford Canvas calendar feed link." }, 400);
  try {
    const r = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(20_000) });
    if (!r.ok) return reply({ error: "Canvas answered " + r.status + ". The link may have been reset." }, 502);
    const ics = await r.text();
    if (ics.length > MAX || !ics.startsWith("BEGIN:VCALENDAR")) return reply({ error: "Canvas sent something that isn't a calendar." }, 502);
    return reply({ ics });
  } catch {
    return reply({ error: "Couldn't reach Canvas." }, 502);
  }
});
