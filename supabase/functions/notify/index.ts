// Sends "new request" to the other person's phones. Called by the database when an entry is submitted.
// It needs no sign-in: it takes only the id of a waiting entry, sends once, and always to the other member.
// GET returns the public key that phones subscribe with; the pair is made on first use and kept in push_keys.
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const APP = "https://ewingaustin9-droid.github.io/Debt-Tracker/";
const reply = (status: number, body: unknown) => Response.json(body, { status });
const must = <T>({ data, error }: { data: T; error: { message: string } | null }) => { if (error) throw new Error(error.message); return data; };

async function keys() {
  const read = async () => must(await db.from("push_keys").select("public_key, private_key").maybeSingle());
  const have = await read();
  if (have) return have;
  const k = webpush.generateVAPIDKeys();
  await db.from("push_keys").insert({ public_key: k.publicKey, private_key: k.privateKey });  // loses quietly if another call was first
  return (await read())!;
}

Deno.serve(async (req) => {
  try {
    if (req.method === "GET") return reply(200, { key: (await keys()).public_key });
    const { id } = await req.json().catch(() => ({}));
    if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return reply(400, { error: "bad id" });
    const e = must(await db.from("entries").select("id, kind, amount_cents, note, created_by, status, replaces, reason").eq("id", id).maybeSingle());
    if (!e || e.status !== "pending") return reply(200, { sent: 0 });
    if ((await db.from("push_sent").insert({ entry: id })).error) return reply(200, { sent: 0 });  // already announced

    const people = must(await db.from("members").select("id, name"))!;
    const from = people.find((p) => p.id === e.created_by)!, to = people.find((p) => p.id !== e.created_by);
    if (!to) return reply(200, { sent: 0 });
    const devices = must(await db.from("push_devices").select("endpoint, p256dh, auth").eq("member", to.id))!;
    const usd = (e.amount_cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
    const message = JSON.stringify({
      title: e.replaces ? `Counter-offer: ${usd}` : e.kind === "charge" ? `New debt request: +${usd}` : `New payment request: −${usd}`,
      body: `${from.name}: ${e.note}${e.reason ? `. “${e.reason}”` : ""}`, tag: e.id,
    });
    const { public_key: publicKey, private_key: privateKey } = await keys();
    const results = await Promise.all(devices.map(async (d) => {
      try {
        const r = webpush.generateRequestDetails({ endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } }, message,
          { vapidDetails: { subject: APP, publicKey, privateKey }, TTL: 86400, urgency: "high" });
        const res = await fetch(r.endpoint, { method: "POST", headers: r.headers as HeadersInit, body: r.body });
        if (res.status === 404 || res.status === 410) await db.from("push_devices").delete().eq("endpoint", d.endpoint);  // app removed
        if (!res.ok) console.error("push refused", res.status, await res.text());
        return res.status;
      } catch (x) { console.error("push failed", x); return 0; }
    }));
    return reply(200, { sent: results.filter((s) => s >= 200 && s < 300).length, results });
  } catch (x) { console.error(x); return reply(500, { error: "failed" }); }
});
