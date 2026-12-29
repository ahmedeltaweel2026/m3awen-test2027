// Admin email-code login backed by Neon admins table + Resend email delivery.
const crypto = require("crypto");
const { neonQuery } = require("./_neon");

function hash(value) {
    return crypto.createHash("sha256").update(String(value)).digest("hex");
}

async function ensureTables() {
    await neonQuery(`create table if not exists public.admin_login_codes (
        email text primary key, code_hash text not null,
        expires_at timestamptz not null, attempts int not null default 0)`);
}

module.exports = async function handler(req, res) {
    res.setHeader("Cache-Control", "no-store, max-age=0");
    if (req.method !== "POST") return res.status(405).json({ ok: false, error: "Method Not Allowed" });
    let body = req.body;
    if (typeof body === "string") { try { body = JSON.parse(body); } catch { body = {}; } }
    body = body || {};
    const email = String(body.email || "").trim().toLowerCase();
    const action = String(body.action || "");
    try {
        await ensureTables();
        await neonQuery("alter table public.admins add column if not exists username text");
        await neonQuery("alter table public.admins add column if not exists password_hash text");
        if (action === "login") {
            const username = String(body.username || "").trim().toLowerCase();
            const password = String(body.password || "");
            const rows = await neonQuery(
                "select email, role from public.admins where lower(username)=$1 and password_hash=$2",
                [username, hash(password)]
            );
            if (!rows || !rows.length) return res.status(401).json({ ok: false, error: "اسم المستخدم أو كلمة السر غير صحيحة." });
            return res.status(200).json({ ok: true, email: rows[0].email, role: rows[0].role });
        }
        const admins = await neonQuery("select email, role from public.admins where lower(email)=$1", [email]);
        if (!admins || !admins.length) {
            return res.status(403).json({ ok: false, error: "هذا الإيميل غير مسجل كأدمن." });
        }
        if (action === "request") {
            const code = String(crypto.randomInt(100000, 1000000));
            await neonQuery(
                `insert into public.admin_login_codes(email,code_hash,expires_at,attempts)
                 values($1,$2,now()+interval '10 minutes',0)
                 on conflict(email) do update set code_hash=excluded.code_hash, expires_at=excluded.expires_at, attempts=0`,
                [email, hash(code)]
            );
            const resp = await fetch("https://api.resend.com/emails", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${process.env.RESEND_API_KEY || ""}`
                },
                body: JSON.stringify({
                    from: "Al-Moawen <onboarding@resend.dev>",
                    to: [email],
                    subject: "كود دخول أدمن المعاون",
                    text: `كود دخولك كأدمن لمنصة المعاون هو: ${code}\nالكود صالح لمدة 10 دقائق.`
                })
            });
            if (!resp.ok) {
                const data = await resp.json().catch(() => ({}));
                return res.status(502).json({ ok: false, error: data.message || "تعذر إرسال الكود بالإيميل." });
            }
            return res.status(200).json({ ok: true, sent: true });
        }
        if (action === "verify") {
            const code = String(body.code || "").trim();
            const rows = await neonQuery(
                "select code_hash, expires_at, attempts from public.admin_login_codes where email=$1", [email]
            );
            if (!rows || !rows.length) return res.status(400).json({ ok: false, error: "اطلب كوداً جديداً أولاً." });
            const row = rows[0];
            if (new Date(row.expires_at) < new Date()) return res.status(400).json({ ok: false, error: "الكود انتهت صلاحيته، اطلب كوداً جديداً." });
            if (row.attempts >= 5) return res.status(429).json({ ok: false, error: "محاولات كثيرة، اطلب كوداً جديداً." });
            if (hash(code) !== row.code_hash) {
                await neonQuery("update public.admin_login_codes set attempts=attempts+1 where email=$1", [email]);
                return res.status(401).json({ ok: false, error: "الكود غير صحيح." });
            }
            await neonQuery("delete from public.admin_login_codes where email=$1", [email]);
            return res.status(200).json({ ok: true, email, role: admins[0].role });
        }
        if (action === "set-password") {
            const username = String(body.username || "").trim().toLowerCase();
            const password = String(body.password || "");
            const code = String(body.code || "").trim();
            if (!username || password.length < 8) return res.status(400).json({ ok: false, error: "اكتب اسم مستخدم وكلمة سر 8 حروف على الأقل." });
            const rows = await neonQuery("select code_hash, expires_at from public.admin_login_codes where email=$1", [email]);
            if (!rows || !rows.length || new Date(rows[0].expires_at) < new Date() || hash(code) !== rows[0].code_hash) {
                return res.status(401).json({ ok: false, error: "كود التأكيد غير صحيح أو منتهي." });
            }
            await neonQuery("update public.admins set username=$1, password_hash=$2 where lower(email)=$3", [username, hash(password), email]);
            await neonQuery("delete from public.admin_login_codes where email=$1", [email]);
            return res.status(200).json({ ok: true, username });
        }
        return res.status(400).json({ ok: false, error: "طلب غير معروف." });
    } catch (e) {
        return res.status(500).json({ ok: false, error: String(e.message || e) });
    }
};
