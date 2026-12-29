// js/ai-client.js — محرك الاتصال المجاني بـ Gemini + البحث العربي الموحّد والاسترجاع الموثّق (Strict Legal RAG)
import { ARABIC_LEGAL_SYNONYMS, INVESTIGATION_PACKS, FIRST_30_DAYS_GUIDE } from "./onboarding-packs.js";

const PERSONAL_KEY_STORAGE = "m3awen_p3_personal_gemini_key";
const USAGE_STORAGE = "m3awen_p3_daily_usage";

const DIRECT_TEXT_MODELS = ["gemini-3.5-flash-lite", "gemini-3.8-flash"];
const DIRECT_AUDIO_MODELS = ["gemini-3.5-transcribe", "gemini-3.5-flash-lite", "gemini-3.8-flash"];

let serverStatusCache = null;

export function escHtml(str) {
    return String(str ?? "").replace(/[&<>"']/g, ch => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    }[ch]));
}

export function normalizeArabic(text) {
    return String(text || "")
        .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
        .replace(/[أإآٱ]/g, "ا")
        .replace(/ى/g, "ي")
        .replace(/ة/g, "ه")
        .replace(/ؤ/g, "و")
        .replace(/ئ/g, "ي")
        .replace(/[^\u0621-\u064Aa-zA-Z0-9\s]/g, " ")
        .toLowerCase()
        .replace(/\s+/g, " ")
        .trim();
}

export function stemArabicToken(tok) {
    if (!tok || tok.length < 4) return tok;
    return tok.replace(/^(وال|فال|بال|كال|لل|ال)/, "");
}

export function scrubPII(text) {
    return String(text || "")
        .replace(/\b[23]\d{13}\b/g, "[رقم قومي]")
        .replace(/(?:\+?20|0)1[0125]\d{8}\b/g, "[هاتف]");
}

export function getPersonalGeminiKey() {
    try { return (localStorage.getItem(PERSONAL_KEY_STORAGE) || "").trim(); } catch { return ""; }
}

export function setPersonalGeminiKey(key) {
    try {
        const clean = String(key || "").trim();
        if (clean) localStorage.setItem(PERSONAL_KEY_STORAGE, clean);
        else localStorage.removeItem(PERSONAL_KEY_STORAGE);
        return true;
    } catch {
        return false;
    }
}

export function getDailyUsageCount() {
    try {
        const today = new Date().toISOString().slice(0, 10);
        const rec = JSON.parse(localStorage.getItem(USAGE_STORAGE) || "{}");
        return rec.date === today ? (rec.count || 0) : 0;
    } catch {
        return 0;
    }
}

function bumpDailyUsage() {
    try {
        const today = new Date().toISOString().slice(0, 10);
        const count = getDailyUsageCount() + 1;
        localStorage.setItem(USAGE_STORAGE, JSON.stringify({ date: today, count }));
    } catch { /* ignore */ }
}

export async function checkServerAIStatus(force = false) {
    if (serverStatusCache && !force) return serverStatusCache;
    try {
        const r = await fetch("/api/gemini", { method: "GET" });
        if (!r.ok) throw new Error("not available");
        const data = await r.json();
        serverStatusCache = { reachable: true, configured: Boolean(data.configured), models: data.models || DIRECT_TEXT_MODELS };
    } catch {
        serverStatusCache = { reachable: false, configured: false, models: DIRECT_TEXT_MODELS };
    }
    return serverStatusCache;
}

async function callGeminiDirectWithPersonalKey(apiKey, opts) {
    const safePrompt = scrubPII(opts.prompt || "");
    const parts = [];
    if (opts.mediaBase64 && opts.mediaMimeType) {
        parts.push({ inline_data: { mime_type: opts.mediaMimeType, data: opts.mediaBase64 } });
    }
    if (safePrompt) parts.push({ text: safePrompt });

    const generationConfig = {
        temperature: typeof opts.temperature === "number" ? opts.temperature : 0.2,
        maxOutputTokens: opts.task === "transcribe" ? 8192 : 4096
    };
    if (opts.jsonMode) generationConfig.responseMimeType = "application/json";

    const payload = { contents: [{ role: "user", parts }], generationConfig };
    if (opts.systemInstruction) {
        payload.system_instruction = { parts: [{ text: opts.systemInstruction }] };
    }

    const models = opts.task === "transcribe" ? DIRECT_AUDIO_MODELS : DIRECT_TEXT_MODELS;
    let lastErr = "تعذر الاتصال المباشر بـ Gemini.";
    for (const model of models) {
        try {
            const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
            const resp = await fetch(url, {
                method: "POST",
                headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
                body: JSON.stringify(payload)
            });
            const data = await resp.json().catch(() => ({}));
            if (resp.ok) {
                const text = (data.candidates?.[0]?.content?.parts || []).map(p => p.text || "").join("").trim();
                if (text) {
                    bumpDailyUsage();
                    return { ok: true, text, model, usingPersonalKey: true };
                }
            }
            const msg = data?.error?.message || `HTTP ${resp.status}`;
            if (resp.status === 400 && /API key not valid/i.test(msg)) {
                return { ok: false, code: "INVALID_KEY", error: "مفتاح Gemini الشخصي غير صالح. تأكد من نسخه كاملاً من Google AI Studio." };
            }
            lastErr = resp.status === 429 ? "الحصة المؤقتة للمفتاح ممتلئة حالياً (429). انتظر دقيقة وحاول مجدداً." : msg;
        } catch (e) {
            lastErr = e?.message || lastErr;
        }
    }
    return { ok: false, error: lastErr };
}

export async function callGeminiAI(opts) {
    const personalKey = getPersonalGeminiKey();
    const isLargeMedia = opts.mediaBase64 && opts.mediaBase64.length > 3_200_000;

    // للملفات الصوتية الكبيرة (> ~2.4MB) نفضّل الإرسال المباشر بالمفتاح الشخصي لتفادي حد 4.5MB في Vercel
    if (isLargeMedia && personalKey) {
        return callGeminiDirectWithPersonalKey(personalKey, opts);
    }

    try {
        const headers = { "Content-Type": "application/json" };
        if (personalKey) headers["x-user-gemini-key"] = personalKey;
        const resp = await fetch("/api/gemini", {
            method: "POST",
            headers,
            body: JSON.stringify(opts)
        });
        const contentType = resp.headers.get("content-type") || "";
        if (contentType.includes("application/json")) {
            const data = await resp.json();
            if (resp.ok && data.ok) {
                bumpDailyUsage();
                return data;
            }
            // في حال عدم ضبط مفتاح السيرفر أو انتهاء حصته ووجود مفتاح شخصي، ننتقل للاتصال المباشر تلقائياً
            if (personalKey && ["NO_API_KEY", "RATE_LIMIT", "QUOTA_EXCEEDED"].includes(data.code)) {
                return callGeminiDirectWithPersonalKey(personalKey, opts);
            }
            return { ok: false, code: data.code, error: data.error || "تعذر إتمام الطلب." };
        }
    } catch { /* fallback below */ }

    if (personalKey) {
        return callGeminiDirectWithPersonalKey(personalKey, opts);
    }

    return {
        ok: false,
        code: "NO_API_KEY",
        error: "لتشغيل الذكاء الاصطناعي مجاناً: أضف GEMINI_API_KEY في إعدادات Vercel للمنصة، أو الصق مفتاحك المجاني الشخصي من Google AI Studio في تبويب (🎧 التفريغ والمفتاح المجاني) خلال 30 ثانية بدون بطاقة بنكية."
    };
}

// ==========================================
// بناء الفهرس الحي لكل محتوى المنصة + توسيع المرادفات القانونية (RAG Corpus)
// ==========================================
export function collectUnifiedCorpus() {
    const live = typeof window.__m3awenGetCorpus === "function" ? window.__m3awenGetCorpus() : {};
    const docs = [];

    (live.tacticsSeries || []).forEach(t => {
        docs.push({
            id: `tactic_${t.num}`,
            kind: "سلسلة الدفوع والحيل",
            title: `حلقة (${t.num}): ${t.title}`,
            body: `${(t.actionChecklist || []).join(" — ")}\nالصيغة العملية: ${t.copyFormula || ""}\n${(t.verbatimText || "").slice(0, 900)}`,
            formula: t.copyFormula || t.verbatimText || "",
            ref: `سلسلة المستشار شادي حامد — حلقة ${t.num} (${t.tag})`,
            jumpTactic: t.num
        });
    });

    (live.jurisdictions || []).forEach((j, idx) => {
        docs.push({
            id: j.id || `jur_${idx}`,
            kind: "البوصلة والمصنّف الإجرائي",
            title: j.title,
            body: j.content,
            formula: j.content,
            ref: j.ref || j.category || "التعليمات القضائية 2026"
        });
    });

    Object.entries(live.workflowStages || {}).forEach(([num, st]) => {
        docs.push({
            id: `stage_${num}`,
            kind: "محطات مسار القضية",
            title: st.title,
            body: `${(st.goldenRules || []).join("\n")}\n${st.copySnippetTitle || ""}: ${st.copySnippet || ""}`,
            formula: st.copySnippet || "",
            ref: `البوصلة الإجرائية — المحطة ${num}`
        });
    });

    (live.defenses || []).forEach((d, idx) => {
        docs.push({
            id: d.id || `def_${idx}`,
            kind: "موسوعة الحيثيات والدفوع",
            title: d.title,
            body: d.response,
            formula: d.response,
            ref: d.ref || d.category || "مبادئ المحكمة الإدارية العليا"
        });
    });

    (live.forms || []).forEach((f, idx) => {
        docs.push({
            id: f.id || `form_${idx}`,
            kind: "النماذج الرسمية",
            title: f.title,
            body: f.content,
            formula: f.content,
            ref: f.category || "بنك النماذج"
        });
    });

    (live.library || []).forEach((b, idx) => {
        if (b.description || b.transcript) {
            docs.push({
                id: b.id || `lib_${idx}`,
                kind: "المكتبة والصوتيات المفهرسة",
                title: b.title,
                body: `${b.description || ""}\n${(b.transcript || "").slice(0, 1200)}`,
                formula: b.description || "",
                ref: `${b.author || "المكتبة الرقمية"} (${b.category || ""})`
            });
        }
    });

    INVESTIGATION_PACKS.forEach(p => {
        docs.push({
            id: p.id,
            kind: "حقائب التحقيق لحديثي التعيين",
            title: p.title,
            body: `${p.summary}\nالمستندات: ${p.firstDayDocs.join("؛ ")}\nأسئلة المواجهة: ${p.accusedQuestions.join("؛ ")}\nالدفوع: ${p.expectedDefenses.join("؛ ")}\nتنبيه: ${p.pitfallsAlert}`,
            formula: p.firstDayDocs.join("\n"),
            ref: p.governingLaw
        });
    });

    FIRST_30_DAYS_GUIDE.forEach(g => {
        docs.push({
            id: g.id,
            kind: "دليل المعاون الجديد",
            title: g.title,
            body: g.blocks.map(b => `${b.label}:\n${b.text}`).join("\n\n"),
            formula: g.blocks[0]?.text || "",
            ref: "دليل أول 30 يوماً بالنيابة الإدارية"
        });
    });

    return docs;
}

function expandQueryTokens(query) {
    const normQ = normalizeArabic(query);
    const baseTokens = normQ.split(" ").filter(w => w.length >= 2);
    const expanded = new Set();
    baseTokens.forEach(t => {
        expanded.add(t);
        expanded.add(stemArabicToken(t));
    });

    Object.entries(ARABIC_LEGAL_SYNONYMS).forEach(([key, syns]) => {
        const nk = normalizeArabic(key);
        if (normQ.includes(nk)) {
            syns.forEach(s => {
                normalizeArabic(s).split(" ").filter(w => w.length >= 2).forEach(w => {
                    expanded.add(w);
                    expanded.add(stemArabicToken(w));
                });
            });
        }
    });

    return { normQ, baseTokens: baseTokens.map(stemArabicToken), allTokens: [...expanded].filter(w => w.length >= 2) };
}

export function retrievePlatformSources(query, topK = 7) {
    const { normQ, baseTokens, allTokens } = expandQueryTokens(query);
    if (!allTokens.length) return [];

    const corpus = collectUnifiedCorpus();
    const scored = [];

    for (const doc of corpus) {
        const nt = normalizeArabic(doc.title);
        const nr = normalizeArabic(doc.ref);
        const nb = normalizeArabic(doc.body);
        let score = 0;

        if (normQ.length >= 4 && nt.includes(normQ)) score += 18;
        if (normQ.length >= 4 && nb.includes(normQ)) score += 10;

        for (const tok of allTokens) {
            const isPrimary = baseTokens.includes(tok);
            const weight = isPrimary ? 1.0 : 0.55;
            if (nt.includes(tok)) score += 5.5 * weight;
            if (nr.includes(tok)) score += 3.0 * weight;
            if (nb.includes(tok)) score += 2.0 * weight;
        }

        if (score > 1.5) {
            scored.push({ doc, score });
        }
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, topK).map(s => s.doc);
}
