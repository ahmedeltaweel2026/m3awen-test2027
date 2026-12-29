const crypto = require("crypto");
const { neonQuery } = require("./_neon");
const hash = v => crypto.createHash("sha256").update(String(v)).digest("hex");
module.exports = async (req, res) => {
    if (req.method !== "POST") return res.status(405).json({ ok: false });
    const b = req.body || {};
    const admins = await neonQuery("select email from public.admins where lower(username)=$1 and password_hash=$2",
        [String(b.username || "").toLowerCase(), hash(b.password || "")]);
    if (!admins || !admins.length) return res.status(401).json({ ok: false, error: "بيانات الأدمن غير صحيحة." });
    const table = b.table === "sources" ? "ai_sources" : "ai_instructions";
    try {
        if (b.action === "list") {
            const rows = table === "ai_sources"
                ? await neonQuery("select id, source_key as slug, kind, title, body as content, priority from public.ai_sources order by kind, priority, id")
                : await neonQuery("select id, slug, task_type as kind, title, content, priority from public.ai_instructions order by priority, id");
            return res.json({ ok: true, rows });
        }
        if (b.action === "save") {
            const r = b.row || {};
            if (table === "ai_sources") {
                if (r.id) await neonQuery("update public.ai_sources set kind=$1,title=$2,body=$3,priority=$4 where id=$5", [r.kind, r.title, r.content, r.priority || 0, r.id]);
                else await neonQuery("insert into public.ai_sources(source_key,kind,title,body,priority) values($1,$2,$3,$4,$5)", ["src_" + Date.now(), r.kind, r.title, r.content, r.priority || 0]);
            } else {
                if (r.id) await neonQuery("update public.ai_instructions set slug=$1,task_type=$2,title=$3,content=$4,priority=$5 where id=$6", [r.slug, r.kind, r.title, r.content, r.priority || 0, r.id]);
                else await neonQuery("insert into public.ai_instructions(slug,task_type,title,content,priority) values($1,$2,$3,$4,$5)", [r.slug || ("ins_" + Date.now()), r.kind, r.title, r.content, r.priority || 0]);
            }
            return res.json({ ok: true });
        }
        if (b.action === "delete") {
            await neonQuery(`delete from public.${table} where id=$1`, [b.id]);
            return res.json({ ok: true });
        }
        return res.status(400).json({ ok: false });
    } catch (e) { return res.status(500).json({ ok: false, error: String(e.message || e) }); }
};
