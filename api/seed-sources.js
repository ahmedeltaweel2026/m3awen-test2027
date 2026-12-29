// One-time seed: inserts platform sources into Neon only while ai_sources is empty.
const { neonQuery } = require("./_neon");
const sources = require("./sources-data.json");
module.exports = async function handler(req, res) {
    res.setHeader("Cache-Control", "no-store, max-age=0");
    try {
        const existing = await neonQuery("select count(*)::int as n from public.ai_sources");
        if (!existing) return res.status(503).json({ ok: false, error: "DATABASE_URL missing" });
        if (existing[0].n > 0) return res.status(200).json({ ok: true, seeded: 0, existing: existing[0].n });
        let seeded = 0;
        for (let i = 0; i < sources.length; i += 20) {
            const batch = sources.slice(i, i + 20);
            const values = [];
            const params = [];
            batch.forEach((s, j) => {
                const b = j * 6;
                values.push(`($${b + 1},$${b + 2},$${b + 3},$${b + 4},$${b + 5},$${b + 6})`);
                params.push(s.source_key, s.kind, s.title, s.body, s.citation, s.priority);
            });
            await neonQuery(
                `insert into public.ai_sources(source_key,kind,title,body,citation,priority) values ${values.join(",")} on conflict (source_key) do nothing`,
                params
            );
            seeded += batch.length;
        }
        const after = await neonQuery("select kind, count(*)::int as n from public.ai_sources group by kind order by n desc");
        return res.status(200).json({ ok: true, seeded, byKind: after });
    } catch (e) {
        return res.status(500).json({ ok: false, error: String(e.message || e) });
    }
};
