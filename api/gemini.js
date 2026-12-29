// api/gemini.js — بوابة الذكاء الاصطناعي المجانية لمنصة «المُـعَـاوِن» (Vercel Hobby Serverless)
// Gemini هو الأساسي، وعند الزحمة أو نفاد الحصة تنتقل تلقائياً لبدائل مجانية:
// Groq ثم Cloudflare Workers AI ثم OpenRouter ثم SambaNova.
// المفاتيح كلها في متغيرات بيئة Vercel فقط، ولا تظهر أبداً في المتصفح.
// كل النماذج تقرأ نفس المرجع الموحد من Neon: دستور العمل + قالب المهمة + المصادر ذات الصلة.
const { neonQuery } = require("./_neon");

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

function env(name) {
    return String(process.env[name] || "").trim();
}

// البدائل المجانية مرتبة بالأفضلية. كلها واجهات متوافقة مع OpenAI Chat Completions.
// النماذج قابلة للتغيير من متغيرات البيئة دون تعديل الكود.
function fallbackProviders() {
    const providers = [];
    if (env("GROQ_API_KEY")) {
        providers.push({
            name: "groq",
            url: "https://api.groq.com/openai/v1/chat/completions",
            key: env("GROQ_API_KEY"),
            models: [env("GROQ_MODEL") || "qwen/qwen3.8-27b", "openai/gpt-oss-120b"]
        });
    }
    if (env("CLOUDFLARE_API_TOKEN") && env("CLOUDFLARE_ACCOUNT_ID")) {
        providers.push({
            name: "cloudflare",
            url: `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(env("CLOUDFLARE_ACCOUNT_ID"))}/ai/v1/chat/completions`,
            key: env("CLOUDFLARE_API_TOKEN"),
            models: [env("CLOUDFLARE_MODEL") || "@cf/google/gemma-4-26b-a4b-it", "@cf/openai/gpt-oss-120b"]
        });
    }
    if (env("OPENROUTER_API_KEY")) {
        providers.push({
            name: "openrouter",
            url: "https://openrouter.ai/api/v1/chat/completions",
            key: env("OPENROUTER_API_KEY"),
            // openrouter/free يختار نموذجاً مجانياً فقط، فلا يمكن أن يتحول لمدفوع
            models: [env("OPENROUTER_MODEL") || "openrouter/free"]
        });
    }
    if (env("REQUESTY_API_KEY")) {
        providers.push({
            name: "requesty",
            url: "https://router.requesty.ai/v1/chat/completions",
            key: env("REQUESTY_API_KEY"),
            // Gemma لا يتدرب على البيانات عند Requesty، بخلاف نماذج NVIDIA المجانية عندهم
            models: [env("REQUESTY_MODEL") || "google/gemma-4-31b-it"]
        });
    }
    // Kilo يعمل بلا حساب (200 طلب/ساعة)، لكن نماذجه المجانية قد تسجل الأسئلة:
    // لذلك يقتصر على الأسئلة العامة وخطط التحقيق المجهلة، لا المذكرات.
    providers.push({
        name: "kilo",
        url: "https://ai-gateway.kilo.ai/api/v1/chat/completions",
        key: env("KILO_API_KEY") || "anonymous",
        models: [env("KILO_MODEL") || "kilo-auto/free"],
        publicTasksOnly: true
    });
    if (env("SAMBANOVA_API_KEY")) {
        providers.push({
            name: "sambanova",
            url: "https://api.sambanova.ai/v1/chat/completions",
            key: env("SAMBANOVA_API_KEY"),
            models: [env("SAMBANOVA_MODEL") || "gemma-4-31B-it", "gpt-oss-120b"]
        });
    }
    return providers;
}

async function fetchWithTimeout(url, options, timeoutMs = 25_000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        return await fetch(url, { ...options, signal: controller.signal });
    } finally {
        clearTimeout(timer);
    }
}

// يجرب البدائل المجانية بالترتيب، ويرجع أول رد ناجح أو null
async function callFallbackProviders({ systemInstruction, safePrompt, temperature, jsonMode, task }) {
    const messages = [];
    if (systemInstruction) messages.push({ role: "system", content: systemInstruction });
    messages.push({ role: "user", content: safePrompt });

    for (const provider of fallbackProviders()) {
        if (provider.publicTasksOnly && !["rag", "plan"].includes(task)) continue;
        for (const model of [...new Set(provider.models)]) {
            try {
                const payload = {
                    model,
                    messages,
                    temperature,
                    max_tokens: 2048
                };
                if (jsonMode) payload.response_format = { type: "json_object" };
                const resp = await fetchWithTimeout(provider.url, {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "Authorization": `Bearer ${provider.key}`
                    },
                    body: JSON.stringify(payload)
                }, 12_000);
                const data = await resp.json().catch(() => ({}));
                if (!resp.ok) continue;
                const content = data.choices?.[0]?.message?.content;
                const text = (typeof content === "string"
                    ? content
                    : Array.isArray(content) ? content.map(p => p.text || "").join("") : ""
                ).trim();
                if (text) return { text, model: `${provider.name}:${data.model || model}` };
            } catch {
                // مزود متعثر أو بطيء: ننتقل للتالي بدل إسقاط الطلب كله
                continue;
            }
        }
    }
    return null;
}

// المرجع الموحد: دستور + قالب المهمة + أقرب المصادر من Neon، يسبق أي نموذج
async function loadUnifiedReference(task, prompt) {
    try {
        const instructions = await neonQuery(
            "select slug,title,content from public.ai_instructions where is_active and task_type in ('general',$1) order by priority",
            [task]
        );
        if (!instructions) return "";
        const tokens = [...new Set(String(prompt).replace(/[^\u0600-\u06FFa-zA-Z0-9 ]/g, " ").split(/\s+/).filter(w => w.length >= 4))].slice(0, 12);
        let sources = [];
        if (tokens.length) {
            const conds = tokens.map((_, i) => `(title ilike $${i + 1} or body ilike $${i + 1})`).join(" or ");
            sources = await neonQuery(
                `select kind,title,body,citation from public.ai_sources where is_published and (${conds}) order by priority limit 6`,
                tokens.map(t => `%${t}%`)
            ) || [];
        }
        const parts = instructions.map(i => `[تعليمات: ${i.title}]\n${i.content}`);
        if (sources.length) {
            parts.push("المصادر المعتمدة من قاعدة مرجع المنصة (استشهد برقم المصدر بعد كل قاعدة):\n" +
                sources.map((x, i) => `[مصدر ${i + 1}] (${x.kind}) ${x.title}\nالسند: ${x.citation}\n${String(x.body).slice(0, 2500)}`).join("\n\n---\n\n"));
        }
        return parts.join("\n\n");
    } catch {
        return "";
    }
}

module.exports = async function handler(req, res) {
    res.setHeader("Cache-Control", "no-store, max-age=0");
    res.setHeader("X-Content-Type-Options", "nosniff");

    if (req.method === "GET") {
        return res.status(200).json({
            ok: true,
            configured: Boolean(env("GEMINI_API_KEY")),
            models: TEXT_MODELS,
            fallbacks: fallbackProviders().map(p => p.name)
        });
    }

    if (req.method !== "POST") {
        return res.status(405).json({ ok: false, error: "Method Not Allowed" });
    }

    const userKey = String(req.headers["x-user-gemini-key"] || "").trim();
    const platformKey = String(process.env.GEMINI_API_KEY || "").trim();
    const apiKey = userKey || platformKey;

    let body = req.body;
    if (typeof body === "string") {
        try { body = JSON.parse(body); } catch { body = {}; }
    }
    body = body || {};

    const task = String(body.task || "rag");
    const rawPrompt = String(body.prompt || "").trim();
    const clientInstruction = String(body.systemInstruction || "").trim();
    const reference = ["transcribe", "proofread"].includes(task) ? "" : await loadUnifiedReference(task, rawPrompt);
    const systemInstruction = [reference, clientInstruction].filter(Boolean).join("\n\n");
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

    if (!apiKey && (mediaBase64 || fallbackProviders().length === 0)) {
        return res.status(503).json({
            ok: false,
            code: "NO_API_KEY",
            error: "مفتاح الذكاء الاصطناعي العام غير مضاف على السيرفر بعد. يمكنك وضع مفتاح Gemini المجاني الخاص بك من تبويب (الإعدادات والمفتاح المجاني) خلال 30 ثانية بدون بطاقة بنكية، أو إضافة GEMINI_API_KEY في إعدادات Vercel."
        });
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
        maxOutputTokens: task === "transcribe" ? 8192 : 2048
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

    for (const model of apiKey ? modelsToTry : []) {
        try {
            const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
            const resp = await fetchWithTimeout(url, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "x-goog-api-key": apiKey
                },
                body: JSON.stringify(payload)
            }, 20_000);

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
                if (userKey) {
                    return res.status(401).json({ ok: false, code: "INVALID_KEY", error: "مفتاح Gemini المُدخل غير صالح. يرجى التأكد من نسخه كاملاً من Google AI Studio." });
                }
                lastError = apiMsg;
                break;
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
            continue;
        } catch (err) {
            lastError = err?.message || "خطأ في الشبكة أثناء الاتصال بـ Gemini.";
            // مهلة النموذج الأول تعني الانتقال للبدائل فوراً بدل حرق وقت الدالة
            if (err?.name === "AbortError") break;
        }
    }

    // Gemini مزدحم أو حصته خلصت: جرّب البدائل المجانية قبل إعلان الفشل.
    // لا نستخدمها مع مفتاح العضو الشخصي ولا مع الصوتيات والصور.
    if (!userKey && !mediaBase64 && safePrompt) {
        const fallback = await callFallbackProviders({
            systemInstruction,
            safePrompt,
            temperature: generationConfig.temperature,
            jsonMode,
            task
        });
        if (fallback) {
            if (cacheKey) setCached(cacheKey, fallback);
            return res.status(200).json({
                ok: true,
                text: fallback.text,
                model: fallback.model,
                usingPersonalKey: false,
                remainingToday
            });
        }
    }

    return res.status(lastStatus === 429 ? 429 : 502).json({
        ok: false,
        code: lastStatus === 429 ? "QUOTA_EXCEEDED" : "UPSTREAM_ERROR",
        error: lastError
    });
};
