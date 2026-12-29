// api/gemini.js — بوابة الذكاء الاصطناعي المجانية لمنصة «المُـعَـاوِن» (Vercel Hobby Serverless)
// تعمل بالطبقة المجانية من Google AI Studio (GEMINI_API_KEY) أو بالمفتاح الشخصي المجاني للعضو (BYOK)

const TEXT_MODELS = [
    process.env.GEMINI_MODEL,
    "gemini-3.5-flash-lite",
    "gemini-3.8-flash"
].filter(Boolean);

const AUDIO_MODELS = [
    "gemini-3.5-transcribe",
    "gemini-3.5-flash-lite",
    "gemini-3.8-flash"
];

// ذاكرة مؤقتة للأسئلة القانونية العامة المكررة لتوفير الحصة المجانية (بدون تخزين أي مذكرات)
const RESPONSE_CACHE = new Map();
const MAX_CACHE_ITEMS = 150;
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

// ترشيد لطيف لكل IP عند استخدام المفتاح العام للمنصة فقط
const IP_USAGE = new Map();
const RPM_LIMIT = 10;
const RPD_LIMIT = 45;

function scrubAccidentalPII(str) {
    if (!str) return "";
    return String(str)
        .replace(/\b[23]\d{13}\b/g, "[رقم قومي]")
        .replace(/(?:\+?20|0)1[0125]\d{8}\b/g, "[هاتف]");
}

function checkPlatformRateLimit(ip) {
    const now = Date.now();
    const rec = IP_USAGE.get(ip) || { minStart: now, minCount: 0, dayStart: now, dayCount: 0 };
    if (now - rec.minStart > 60_000) { rec.minStart = now; rec.minCount = 0; }
    if (now - rec.dayStart > 86_400_000) { rec.dayStart = now; rec.dayCount = 0; }
    if (rec.minCount >= RPM_LIMIT) {
        return { allowed: false, reason: "تجاوزت الحد المؤقت في الدقيقة للحفاظ على الحصة المجانية للمنصة. انتظر ثواني أو أضف مفتاحك الشخصي المجاني من الإعدادات." };
    }
    if (rec.dayCount >= RPD_LIMIT) {
        return { allowed: false, reason: "استنفدت حصتك اليومية من المفتاح العام للمنصة. يمكنك إضافة مفتاح Gemini المجاني الخاص بك في الإعدادات للاستمرار بلا حدود." };
    }
    rec.minCount += 1;
    rec.dayCount += 1;
    IP_USAGE.set(ip, rec);
    return { allowed: true, remainingToday: RPD_LIMIT - rec.dayCount };
}

function getCached(key) {
    const hit = RESPONSE_CACHE.get(key);
    if (!hit) return null;
    if (Date.now() - hit.ts > CACHE_TTL_MS) {
        RESPONSE_CACHE.delete(key);
        return null;
    }
    return hit.value;
}

function setCached(key, value) {
    if (RESPONSE_CACHE.size >= MAX_CACHE_ITEMS) {
        const oldestKey = RESPONSE_CACHE.keys().next().value;
        if (oldestKey) RESPONSE_CACHE.delete(oldestKey);
    }
    RESPONSE_CACHE.set(key, { ts: Date.now(), value });
}

module.exports = async function handler(req, res) {
    res.setHeader("Cache-Control", "no-store, max-age=0");
    res.setHeader("X-Content-Type-Options", "nosniff");

    if (req.method === "GET") {
        return res.status(200).json({
            ok: true,
            configured: Boolean((process.env.GEMINI_API_KEY || "").trim()),
            models: TEXT_MODELS
        });
    }

    if (req.method !== "POST") {
        return res.status(405).json({ ok: false, error: "Method Not Allowed" });
    }

    const userKey = String(req.headers["x-user-gemini-key"] || "").trim();
    const platformKey = String(process.env.GEMINI_API_KEY || "").trim();
    const apiKey = userKey || platformKey;

    if (!apiKey) {
        return res.status(503).json({
            ok: false,
            code: "NO_API_KEY",
            error: "مفتاح الذكاء الاصطناعي العام غير مضاف على السيرفر بعد. يمكنك وضع مفتاح Gemini المجاني الخاص بك من تبويب (الإعدادات والمفتاح المجاني) خلال 30 ثانية بدون بطاقة بنكية، أو إضافة GEMINI_API_KEY في إعدادات Vercel."
        });
    }

    let body = req.body;
    if (typeof body === "string") {
        try { body = JSON.parse(body); } catch { body = {}; }
    }
    body = body || {};

    const task = String(body.task || "rag");
    const rawPrompt = String(body.prompt || "").trim();
    const systemInstruction = String(body.systemInstruction || "").trim();
    const jsonMode = Boolean(body.jsonMode);
    const mediaBase64 = body.mediaBase64 ? String(body.mediaBase64) : null;
    const mediaMimeType = body.mediaMimeType ? String(body.mediaMimeType) : null;

    if (!rawPrompt && !mediaBase64) {
        return res.status(400).json({ ok: false, error: "النص المرسل فارغ." });
    }
    if (rawPrompt.length > 45_000) {
        return res.status(413).json({ ok: false, error: "النص طويل جداً؛ يرجى تقسيمه لأجزاء أصغر." });
    }

    // شبكة أمان إضافية لحجب أي رقم قومي أو هاتف قبل الإرسال لجوجل
    const safePrompt = scrubAccidentalPII(rawPrompt);

    // فحص الكاش للأسئلة القانونية العامة فقط (لا نخزّن تدقيق المذكرات مطلقاً)
    const isCacheable = !mediaBase64 && (task === "rag" || task === "plan");
    const cacheKey = isCacheable ? `${task}::${jsonMode}::${safePrompt.slice(0, 1500)}` : null;
    if (cacheKey) {
        const cached = getCached(cacheKey);
        if (cached) {
            return res.status(200).json({ ok: true, text: cached.text, model: cached.model, cached: true });
        }
    }

    // تطبيق ترشيد الاستخدام على المفتاح العام فقط
    let remainingToday = null;
    if (!userKey) {
        const ip = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "anon").split(",")[0].trim();
        const rl = checkPlatformRateLimit(ip);
        if (!rl.allowed) {
            return res.status(429).json({ ok: false, code: "RATE_LIMIT", error: rl.reason });
        }
        remainingToday = rl.remainingToday;
    }

    const parts = [];
    if (mediaBase64 && mediaMimeType) {
        parts.push({ inline_data: { mime_type: mediaMimeType, data: mediaBase64 } });
    }
    if (safePrompt) {
        parts.push({ text: safePrompt });
    }

    const generationConfig = {
        temperature: typeof body.temperature === "number" ? body.temperature : (task === "rag" || task === "proofread" ? 0.15 : 0.35),
        maxOutputTokens: task === "transcribe" ? 8192 : 4096
    };
    if (jsonMode) {
        generationConfig.responseMimeType = "application/json";
    }

    const payload = {
        contents: [{ role: "user", parts }],
        generationConfig
    };
    if (systemInstruction) {
        payload.system_instruction = { parts: [{ text: systemInstruction }] };
    }

    const modelsToTry = [...new Set(task === "transcribe" ? AUDIO_MODELS : TEXT_MODELS)];
    let lastError = "تعذر الاتصال بخدمة Gemini حالياً.";
    let lastStatus = 502;

    for (const model of modelsToTry) {
        try {
            const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
            const resp = await fetch(url, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "x-goog-api-key": apiKey
                },
                body: JSON.stringify(payload)
            });

            const data = await resp.json().catch(() => ({}));
            if (resp.ok) {
                const text = (data.candidates?.[0]?.content?.parts || [])
                    .map(p => p.text || "")
                    .join("")
                    .trim();
                if (!text) {
                    lastError = "لم يُرجع النموذج نصاً (قد يكون المحتوى محجوباً أو فارغاً).";
                    continue;
                }
                if (cacheKey) setCached(cacheKey, { text, model });
                return res.status(200).json({
                    ok: true,
                    text,
                    model,
                    usingPersonalKey: Boolean(userKey),
                    remainingToday
                });
            }

            lastStatus = resp.status;
            const apiMsg = data?.error?.message || `HTTP ${resp.status}`;
            if (resp.status === 400 && /API key not valid/i.test(apiMsg)) {
                return res.status(401).json({ ok: false, code: "INVALID_KEY", error: "مفتاح Gemini المُدخل غير صالح. يرجى التأكد من نسخه كاملاً من Google AI Studio." });
            }
            if (resp.status === 429) {
                lastError = "الحصة المجانية المؤقتة للنموذج ممتلئة حالياً (429). انتظر دقيقة أو استخدم مفتاحك الشخصي المجاني.";
                continue;
            }
            if (resp.status === 404 || resp.status === 503 || resp.status >= 500) {
                lastError = apiMsg;
                continue;
            }
            lastError = apiMsg;
            break;
        } catch (err) {
            lastError = err?.message || "خطأ في الشبكة أثناء الاتصال بـ Gemini.";
        }
    }

    return res.status(lastStatus === 429 ? 429 : 502).json({
        ok: false,
        code: lastStatus === 429 ? "QUOTA_EXCEEDED" : "UPSTREAM_ERROR",
        error: lastError
    });
};
