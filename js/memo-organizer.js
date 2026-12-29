// js/memo-organizer.js — مُنظِّم مذكرة التصرف المحلي (خصوصية 100% على الجهاز + تشفير AES-GCM اختياري + مدقق مزدوج وبوابة تجهيل)
import { callGeminiAI, escHtml, retrievePlatformSources, collectUnifiedCorpus } from "./ai-client.js";

const STORAGE_MEMOS = "m3awen_p3_memos_v1";
const STORAGE_ENC_VAULT = "m3awen_p3_memos_vault_v1";
const STORAGE_CUR_ID = "m3awen_p3_memo_cur";
const STORAGE_AUTODEL = "m3awen_p3_memo_autodel";

export const MEMO_SECTIONS = [
    { k: "facts", t: "أولاً: الواقعة (موضوع البلاغ)", tip: "أوجز موضوع الواقعة دون إعادة سرد البلاغ بالكامل (م 196 المعدلة).", ph: "تخلص الواقعة فيما أبلغ به (...) من أن (...)" },
    { k: "complainant", t: "ثانياً: أقوال الشاكي", tip: "أثبت جوهر أقوال الشاكي وصلته بالواقعة وما قدمه من مستندات.", ph: "وبسؤال الشاكي (...) قرر بمضمون بلاغه وأضاف (...)" },
    { k: "witnesses", t: "ثالثاً: أقوال الشهود والفاحصين", tip: "ادمج أقوال الشهود المتفقة في عبارة جامعة بدل تكرارها كل شاهد على حدة (م 196).", ph: "وبسؤال كل من (...) و(...) شهدا بمضمون واحد حاصله (...)" },
    { k: "docs", t: "رابعاً: المستندات وتقارير الخبرة والفحص", tip: "تأكد أن التقرير الفني مبني على سند علمي أو محاسبي أو مستندي لا على التخمين (م 144).", ph: "وبالاطلاع على (...) تبين (...)" },
    { k: "accused", t: "خامساً: استجواب المتهمين وأوجه دفاعهم", tip: "دوّن كل دفع جوهري أبداه المتهم بدقة ليتسنى الرد عليه في الحيثيات.", ph: "وباستجواب المتهم (...) أنكر ما نُسب إليه ودفع بـ (...)" },
    { k: "opinion", t: "سادساً: الرأي (الحيثيات والتكييف والرد على الدفاع)", tip: "أحِل إلى ما سبق بإيجاز دون تكرار، ورد على كل دفع جوهري، وبيّن نصوص التأثيم والظروف المخففة أو المشددة صراحة (م 196).", ph: "وحيث إنه عن الاتهام المسند إلى (...) فإنه ثابت في حقه يقيناً أخذاً بـ (...)" },
    { k: "disposition", t: "سابعاً: القيد والوصف والتصرف النهائي", tip: "ابدأ بـ«لذلك نرى:» — الرقم القومي (14 رقماً) وجوبي للمتهمين في الجزاء وعدم الأهمية والإحالة (قرار 172/2025 وم 212).", ph: "لـــــــــذلـــــــــك نـــــــــرى:\nأولاً: (...)" }
];

const DISPOSITION_MODES = {
    majaza: "1. مجازاة إدارية (+ الرقم القومي قرار 172/2025)",
    ihala: "2. إحالة للمحكمة التأديبية (+ مواد مجلس الدولة)",
    hifz_ahamia: "3. حفظ قطعي لعدم الأهمية (+ الرقم القومي)",
    hifz_saha: "4. حفظ قطعي لعدم الصحة (م 208 مكرراً بند 1)",
    hifz_mukhalafa: "5. حفظ قطعي لعدم المخالفة (م 208 مكرراً بند 2)",
    hifz_adilla: "6. حفظ مؤقت لعدم كفاية الأدلة (م 208 بند 2)",
    hifz_fael: "7. حفظ مؤقت لعدم معرفة الفاعل (م 208 بند 1)"
};

const LAW_LABELS = {
    civil_81: { name: "قانون الخدمة المدنية 81 لسنة 2016 ولائحته 1216", artsMajaza: "57/1، و58/1، و60، و61، و62/3 من قانون الخدمة المدنية رقم 81 لسنة 2016", artsIhala: "57/1، و58/1، و61، و62/4 من قانون الخدمة المدنية رقم 81 لسنة 2016" },
    public_48: { name: "قانون العاملين بالقطاع العام 48 لسنة 1978", artsMajaza: "78، و80، و82، و84 من قانون نظام العاملين بالقطاع العام رقم 48 لسنة 1978", artsIhala: "78، و80، و82 من القانون رقم 48 لسنة 1978" },
    business_203: { name: "قانون شركات قطاع الأعمال العام 203 لسنة 1991 المعدل بـ 185/2020", artsMajaza: "قانون شركات قطاع الأعمال العام رقم 203 لسنة 1991 المعدل بالقانون 185 لسنة 2020 ولائحة الشركة", artsIhala: "قانون شركات قطاع الأعمال العام رقم 203 لسنة 1991 المعدل بالقانون 185 لسنة 2020" },
    finance_182: { name: "قانون التعاقدات الحكومية 182 لسنة 2018 ولائحة المخازن", artsMajaza: "قانون تنظيم التعاقدات رقم 182 لسنة 2018 ولائحته التنفيذية ولائحة المخازن، والمواد 57/1 و58/1 و61 من القانون 81 لسنة 2016", artsIhala: "قانون تنظيم التعاقدات رقم 182 لسنة 2018 ولائحته التنفيذية، والمواد 57/1 و58/1 و62/4 من القانون 81 لسنة 2016" },
    taxes_206: { name: "قانون الإجراءات الضريبية الموحد 206 لسنة 2020", artsMajaza: "قانون الإجراءات الضريبية الموحد رقم 206 لسنة 2020، والمواد 57/1 و58/1 و61 من القانون 81 لسنة 2016", artsIhala: "قانون الإجراءات الضريبية الموحد رقم 206 لسنة 2020، والمواد 57/1 و58/1 و62/4 من القانون 81 لسنة 2016" },
    building_119: { name: "قانون البناء الموحد 119 لسنة 2008 وحماية الأراضي", artsMajaza: "المادة 59 وما بعدها من قانون البناء رقم 119 لسنة 2008، والمواد 57/1 و58/1 و61 من القانون 81 لسنة 2016", artsIhala: "المادتين 59 و99 من قانون البناء رقم 119 لسنة 2008، والمواد 57/1 و58/1 و62/4 من قانون البناء رقم 119 لسنة 2008 والقانون 81 لسنة 2016" }
};

// ==========================================
// قواعد المدقق المحلي الفوري (إملاء + نحو قضائي + تنسيق + رادار المآخذ الإجرائية)
// ==========================================
const SPELL_RULES = [
    ["إنشاء الله", "إن شاء الله"], ["انشاء الله", "إن شاء الله"], ["لاكن", "لكن"], ["هاذا", "هذا"], ["هاذه", "هذه"], ["ذالك", "ذلك"], ["اللذي", "الذي"], ["الى", "إلى"], ["حتي", "حتى"], ["متي", "متى"],
    ["بناءاً", "بناءً"], ["جزاءاً", "جزاءً"], ["سواءاً", "سواءً"], ["مساءاً", "مساءً"], ["إبتداءاً", "ابتداءً"], ["إنتهاءاً", "انتهاءً"], ["أداءاً", "أداءً"], ["إجراءاً", "إجراءً"],
    ["مسؤل", "مسؤول"], ["شيئ", "شيء"], ["إمرأة", "امرأة"], ["إبن", "ابن"], ["إسم", "اسم"], ["إثنين", "اثنين"],
    ["إستلام", "استلام"], ["الإستلام", "الاستلام"], ["إستجواب", "استجواب"], ["الإستجواب", "الاستجواب"], ["إنتهاء", "انتهاء"], ["الإنتهاء", "الانتهاء"], ["إختصاص", "اختصاص"], ["الإختصاص", "الاختصاص"],
    ["إتهام", "اتهام"], ["الإتهام", "الاتهام"], ["إعتماد", "اعتماد"], ["الإعتماد", "الاعتماد"], ["إستيلاء", "استيلاء"], ["إنتداب", "انتداب"], ["إستدعاء", "استدعاء"], ["إختلاس", "اختلاس"], ["الإختلاس", "الاختلاس"],
    ["إمتناع", "امتناع"], ["الإمتناع", "الامتناع"], ["إنقطاع", "انقطاع"], ["الإنقطاع", "الانقطاع"], ["إستعمال", "استعمال"], ["إطلاع", "اطلاع"], ["الإطلاع", "الاطلاع"], ["بالإطلاع", "بالاطلاع"],
    ["إتخاذ", "اتخاذ"], ["الإتخاذ", "الاتخاذ"], ["إرتكاب", "ارتكاب"], ["إرتكب", "ارتكب"], ["إكتشاف", "اكتشاف"], ["إنتظام", "انتظام"], ["إستكمال", "استكمال"], ["إستدلال", "استدلال"],
    ["ابلغ", "أبلغ"], ["اثناء", "أثناء"], ["انكر", "أنكر"], ["اليه", "إليه"], ["اليها", "إليها"], ["اقر", "أقر"], ["افاد", "أفاد"], ["اوضح", "أوضح"],
    ["المخالفه", "المخالفة"], ["الواقعه", "الواقعة"], ["النيابه", "النيابة"], ["القضيه", "القضية"], ["الجهه", "الجهة"], ["الماده", "المادة"], ["اللائحه", "اللائحة"], ["الاداريه", "الإدارية"], ["الإداريه", "الإدارية"], ["التأديبيه", "التأديبية"], ["المحكمه", "المحكمة"],
    ["الوحده", "الوحدة"], ["المحليه", "المحلية"], ["العهده", "العهدة"], ["اللجنه", "اللجنة"], ["الادله", "الأدلة"], ["الوظيفه", "الوظيفة"], ["الخدمه", "الخدمة"], ["المذكره", "المذكرة"], ["مذكره", "مذكرة"], ["الجريمه", "الجريمة"], ["العقوبه", "العقوبة"], ["الشهاده", "الشهادة"], ["المسؤوليه", "المسؤولية"],
    ["الشكوي", "الشكوى"], ["الدعوي", "الدعوى"], ["علاوه", "علاوة"], ["نتيجه", "نتيجة"], ["كافه", "كافة"], ["خاصه", "خاصة"], ["صوره", "صورة"], ["فتره", "فترة"]
];

const GRAMMAR_RULES = [
    ["وحيث أن", "وحيث إن", "كسر همزة «إن» واجب بعد «حيث»"],
    ["حيث أن", "حيث إن", "كسر همزة «إن» واجب بعد «حيث»"],
    ["وحيث أنه", "وحيث إنه", "كسر همزة «إنه» واجب بعد «حيث»"],
    ["حيث أنه", "حيث إنه", "كسر همزة «إنه» واجب بعد «حيث»"],
    ["إذ أن", "إذ إن", "كسر همزة «إن» واجب بعد «إذ»"],
    ["إذ أنه", "إذ إنه", "كسر همزة «إنه» واجب بعد «إذ»"],
    ["الغير قانوني", "غير القانوني", "كلمة «غير» لا تدخل عليها «أل» التعريف في الفصحى"],
    ["الغير قانونية", "غير القانونية", "كلمة «غير» لا تدخل عليها «أل» التعريف في الفصحى"],
    ["الغير مشروع", "غير المشروع", "كلمة «غير» لا تدخل عليها «أل» التعريف في الفصحى"],
    ["الغير مشروعة", "غير المشروعة", "كلمة «غير» لا تدخل عليها «أل» التعريف في الفصحى"],
    ["الغير مختص", "غير المختص", "كلمة «غير» لا تدخل عليها «أل» التعريف في الفصحى"],
    ["سوف لن", "لن", "«لن» وحدها تفيد نفي المستقبل ولا تسبقها «سوف»"],
    ["طالما أن", "ما دام أن", "الأفصح قضائياً «ما دام أن» أو «طالما» بدون «أن»"]
];

const STYLE_RULES = [
    ["فى", "في"], ["الذى", "الذي"], ["التى", "التي"], ["إلى ان", "إلى أن"], ["الا ان", "إلا أن"], ["علي النحو", "على النحو"]
];

const WORD_BOUND_START = "(?<=^|[\\s،.؛:()«»\"\\-])";
const WORD_BOUND_END = "(?=$|[\\s،.؛:()«»\"\\-])";

const ART210_KEYWORDS = /(رشوة|رشاوى|اختلاس|تزوير|مخدرات|هتك عرض|الآداب|وفاة|عاهة مستديمة|المادة\s*99|تراخي.*إزال|قرارات?\s*الإزالة|ذوي الإعاقة|السلع التموينية|جماعات محظورة)/;

let memosState = [];
let currentMemoId = null;
let activeReviewTab = "local";
let autoDelete30Days = false;
let vaultPasswordKey = null; // CryptoKey if unlocked
let isVaultLocked = false;
let pendingAiSuggestions = [];
let saveTimer = null;

// ==========================================
// التشفير المحلي الاختياري (AES-GCM 256-bit عبر Web Crypto API)
// ==========================================
async function deriveAesKey(password, saltBytes) {
    const enc = new TextEncoder();
    const baseKey = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey(
        { name: "PBKDF2", salt: saltBytes, iterations: 120_000, hash: "SHA-256" },
        baseKey,
        { name: "AES-GCM", length: 256 },
        false,
        ["encrypt", "decrypt"]
    );
}

const b64Encode = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const b64Decode = str => Uint8Array.from(atob(str), c => c.charCodeAt(0));

async function encryptMemosPayload(jsonStr, key, saltB64) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(jsonStr));
    return JSON.stringify({ v: 1, salt: saltB64, iv: b64Encode(iv), ct: b64Encode(ct) });
}

async function decryptMemosPayload(vaultRaw, password) {
    const parsed = JSON.parse(vaultRaw);
    const salt = b64Decode(parsed.salt);
    const iv = b64Decode(parsed.iv);
    const ct = b64Decode(parsed.ct);
    const key = await deriveAesKey(password, salt);
    const plainBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ct);
    return { jsonStr: new TextDecoder().decode(plainBuf), key, saltB64: parsed.salt };
}

let currentVaultSaltB64 = null;

function loadLocalMemosFromDisk() {
    try {
        autoDelete30Days = JSON.parse(localStorage.getItem(STORAGE_AUTODEL) || "false");
        currentMemoId = localStorage.getItem(STORAGE_CUR_ID) || null;
        const vault = localStorage.getItem(STORAGE_ENC_VAULT);
        if (vault) {
            isVaultLocked = true;
            memosState = [];
            return;
        }
        isVaultLocked = false;
        memosState = JSON.parse(localStorage.getItem(STORAGE_MEMOS) || "[]");
        applyAutoPurgeIfEnabled();
    } catch {
        memosState = [];
    }
}

function applyAutoPurgeIfEnabled() {
    if (!autoDelete30Days || isVaultLocked) return;
    const cutoff = Date.now() - 30 * 86_400_000;
    const before = memosState.length;
    memosState = memosState.filter(m => (m.updatedAt || Date.now()) >= cutoff);
    if (memosState.length !== before) {
        persistMemosNow();
    }
}

async function persistMemosNow() {
    if (isVaultLocked) return;
    try {
        const payload = JSON.stringify(memosState);
        if (vaultPasswordKey && currentVaultSaltB64) {
            const encVault = await encryptMemosPayload(payload, vaultPasswordKey, currentVaultSaltB64);
            localStorage.setItem(STORAGE_ENC_VAULT, encVault);
            localStorage.removeItem(STORAGE_MEMOS);
        } else {
            localStorage.setItem(STORAGE_MEMOS, payload);
        }
        if (currentMemoId) localStorage.setItem(STORAGE_CUR_ID, currentMemoId);
        else localStorage.removeItem(STORAGE_CUR_ID);
        const badge = document.getElementById("memoSavedIndicator");
        if (badge) {
            badge.textContent = `✓ حُفظ محلياً على جهازك (${new Date().toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" })})`;
        }
    } catch (e) {
        console.error("Local memo save error:", e);
    }
}

function schedulePersist() {
    const m = getCurrentMemo();
    if (m) m.updatedAt = Date.now();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
        persistMemosNow();
        renderMemoSidebar();
    }, 350);
    clearTimeout(window.__m3MemoRevTimer);
    window.__m3MemoRevTimer = setTimeout(renderMemoReviewPane, 250);
}

function createBlankMemo() {
    return {
        id: "memo_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
        title: "",
        office: "",
        caseNo: "",
        year: "2026",
        law: "civil_81",
        mode: "majaza",
        personalInterest: false,
        complainant: "",
        grade: "وكيل النيابة",
        extraMaskNames: "",
        accused: [{ name: "", job: "", nid: "", work: "", retired: false }],
        s: {},
        updatedAt: Date.now()
    };
}

function getCurrentMemo() {
    return memosState.find(m => m.id === currentMemoId) || null;
}

const countWords = s => (String(s || "").trim().match(/\S+/g) || []).length;

function memoNotify(msg) {
    const el = document.getElementById("p3Toast");
    if (!el) return alert(msg);
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.add("hidden"), 2200);
}

// ==========================================
// فحص الأخطاء المحلي (المستوى الأول: 100% داخل المتصفح بدون إنترنت)
// ==========================================
export function localCheckMemo(m) {
    if (!m) return [];
    const issues = [];

    MEMO_SECTIONS.forEach(sec => {
        const t = m.s[sec.k] || "";
        if (!t.trim()) return;

        SPELL_RULES.forEach(([w, r]) => {
            const matches = t.match(new RegExp(WORD_BOUND_START + w + WORD_BOUND_END, "g"));
            if (matches?.length) {
                issues.push({ sev: "err", sec: sec.k, w, r, kind: "إملاء", msg: `«${w}» ← الصواب «${r}»${matches.length > 1 ? ` (${matches.length} مرات)` : ""}` });
            }
        });

        GRAMMAR_RULES.forEach(([w, r, why]) => {
            const matches = t.match(new RegExp(WORD_BOUND_START + w + WORD_BOUND_END, "g"));
            if (matches?.length) {
                issues.push({ sev: "err", sec: sec.k, w, r, kind: "نحو", msg: `«${w}» ← «${r}» (${why})` });
            }
        });

        STYLE_RULES.forEach(([w, r]) => {
            const matches = t.match(new RegExp(WORD_BOUND_START + w + WORD_BOUND_END, "g"));
            if (matches?.length) {
                issues.push({ sev: "warn", sec: sec.k, w, r, kind: "ضبط إملائي", msg: `«${w}» ← يُفضّل «${r}»` });
            }
        });

        const dup = t.match(/(^|\s)(\S{2,})\s+\2(?=\s|$|[،.؛])/);
        if (dup) issues.push({ sev: "warn", sec: sec.k, fix: "dup", kind: "صياغة", msg: `تكرار لفظي متجاور: «${dup[2]} ${dup[2]}»` });
        if (/ {2,}/.test(t)) issues.push({ sev: "tip", sec: sec.k, fix: "spaces", kind: "تنسيق", msg: "مسافات زائدة بين الكلمات" });
        if (/\s[،.؛:]/.test(t)) issues.push({ sev: "tip", sec: sec.k, fix: "punct", kind: "تنسيق", msg: "مسافة زائدة قبل علامة الترقيم" });
        if (/[\u0600-\u06FF]\s?,/.test(t)) issues.push({ sev: "tip", sec: sec.k, fix: "comma", kind: "تنسيق", msg: "فاصلة أجنبية «,» داخل نص عربي ← «،»" });
    });

    // رادار المآخذ الإجرائية (قرار 172/2025 + القرارين 517 و518 لسنة 2026)
    const needsNid = ["majaza", "ihala", "hifz_ahamia"].includes(m.mode);
    (m.accused || []).forEach((a, idx) => {
        const label = a.name || `المتهم ${idx + 1}`;
        if (needsNid && !/^\d{14}$/.test((a.nid || "").trim())) {
            issues.push({
                sev: "err",
                sec: "disposition",
                kind: "مأخذ إجرائي",
                msg: `الرقم القومي لـ«${label}» ${a.nid ? "غير مكتمل (يجب 14 رقماً)" : "غير مُدرج"} — وجوبي بقرار 172/2025 والمادة 212.`
            });
        }
        if (a.retired && m.mode === "ihala" && !/20\s*و\s*21/.test(m.s.disposition || "")) {
            issues.push({
                sev: "warn",
                sec: "disposition",
                kind: "مأخذ إجرائي",
                msg: `«${label}» بالمعاش: يجب إدراج المادتين (20 و21 من قانون مجلس الدولة 47/1972) والتحقق من شروط التتبع.`
            });
        }
        if (a.retired && m.mode === "majaza") {
            issues.push({
                sev: "err",
                sec: "disposition",
                kind: "مأخذ إجرائي",
                msg: `«${label}» بالمعاش: لا تجوز المجازاة الإدارية لمن انتهت خدمته؛ إما إحالة للمحكمة التأديبية بشروط التتبع أو حفظ لانتهاء الخدمة.`
            });
        }
    });

    const allBody = Object.values(m.s || {}).join(" ");
    if (ART210_KEYWORDS.test(allBody) && m.mode !== "ihala") {
        issues.push({
            sev: "warn",
            sec: "disposition",
            kind: "تنبيه م 210",
            msg: "وردت ألفاظ قد تندرج ضمن الجرائم الـ 12 بالمادة 210 المعدلة بالقرار 517/2026 (إحالة وجوبية لفرع الدعوى التأديبية حتى لو رأت النيابة الجزاء أو الحفظ لعدم الأهمية) — راجع انطباق المادة."
        });
    }

    const disp = m.s.disposition || "";
    if (!disp.trim()) {
        issues.push({ sev: "tip", sec: "disposition", kind: "اكتمال المذكرة", msg: "قسم القيد والتصرف فارغ — اضغط «✍️ توليد القيد والوصف تلقائياً»." });
    } else if (!/لذلك|لـ+ذ+ـ*ل+ـ*ك/.test(disp)) {
        issues.push({ sev: "warn", sec: "disposition", kind: "صياغة قضائية", msg: "يُستحسن افتتاح منطوق التصرف بعبارة «لذلك نرى:»." });
    }

    if ((m.s.accused || "").trim() && !/دفاع|دفع|ينال|لا ينال|مردود|مردودٌ|التفات/.test(m.s.opinion || "")) {
        issues.push({
            sev: "warn",
            sec: "opinion",
            kind: "مأخذ م 196",
            msg: "أثبتَّ أقوالاً للمتهم في القسم الخامس، ولم يظهر في «الرأي» رد صريح على أوجه دفاعه."
        });
    }

    if (countWords(m.s.facts) > 220) {
        issues.push({
            sev: "tip",
            sec: "facts",
            kind: "ضابط م 196",
            msg: `قسم الواقعة (${countWords(m.s.facts)} كلمة) — توجب المادة 196 إيجاز الواقعة دون إعادة سرد البلاغ.`
        });
    }

    if (m.personalInterest && ["hifz_saha", "hifz_mukhalafa"].includes(m.mode) && !/إخطار|اخطار/.test(disp)) {
        issues.push({
            sev: "warn",
            sec: "disposition",
            kind: "ضمانة م 58",
            msg: "الشكوى ذات مصلحة شخصية والتصرف حفظ لعدم الصحة/المخالفة: يجب سماع تعقيب الشاكي وإضافة بند إخطاره رسمياً خلال 15 يوماً لبدء ميعاد الـ 60 يوماً للتظلم (م 58 وم 40 لجان)."
        });
    }

    return issues;
}

// ==========================================
// بوابة التجهيل التلقائي (Anonymization Gate) قبل إرسال أي نص للذكاء الاصطناعي
// ==========================================
export function anonymizeMemoForAI(m) {
    const tokenMap = []; // [ [token, realValue], ... ]
    let text = MEMO_SECTIONS
        .map(s => (m.s[s.k] || "").trim() ? `### [${s.k}] ${s.t}\n${m.s[s.k].trim()}` : "")
        .filter(Boolean)
        .join("\n\n");

    const addReplacement = (rawVal, token) => {
        const v = String(rawVal || "").trim();
        if (v.length < 2) return;
        if (text.includes(v)) {
            text = text.split(v).join(token);
            tokenMap.push([token, v]);
        }
    };

    (m.accused || []).forEach((a, i) => {
        const tok = `[المتهم_${i + 1}]`;
        addReplacement(a.name, tok);
        const parts = String(a.name || "").trim().split(/\s+/);
        if (parts.length >= 3) addReplacement(parts.slice(0, 2).join(" "), tok);
        addReplacement(a.work, `[جهة_العمل_${i + 1}]`);
    });

    addReplacement(m.complainant, "[الشاكي]");
    const compParts = String(m.complainant || "").trim().split(/\s+/);
    if (compParts.length >= 3) addReplacement(compParts.slice(0, 2).join(" "), "[الشاكي]");

    String(m.extraMaskNames || "").split(/[،,\n]/).map(s => s.trim()).filter(Boolean).forEach((nm, idx) => {
        addReplacement(nm, `[طرف_${idx + 1}]`);
    });

    addReplacement(m.office, "[النيابة]");
    if (m.caseNo && String(m.caseNo).trim().length >= 1) {
        addReplacement(`رقم ${m.caseNo.trim()} لسنة ${m.year || ""}`.trim(), "[رقم_القضية]");
    }

    let nidIdx = 1;
    text = text.replace(/\b\d{14}\b/g, match => {
        const tok = `[رقم_قومي_${nidIdx++}]`;
        tokenMap.push([tok, match]);
        return tok;
    });

    let phIdx = 1;
    text = text.replace(/(?:\+?20|0)1[0125]\d{8}\b/g, match => {
        const tok = `[هاتف_${phIdx++}]`;
        tokenMap.push([tok, match]);
        return tok;
    });

    text = text.replace(/رقم\s+\d+\s+لسنة\s+\d{4}/g, match => {
        const tok = "[رقم_قضية]";
        tokenMap.push([tok, match]);
        return tok;
    });

    return { anonymizedText: text, tokenMap };
}

function rehydrateTokens(str, tokenMap) {
    let out = String(str || "");
    tokenMap.forEach(([tok, realVal]) => {
        out = out.split(tok).join(realVal);
    });
    return out;
}

// ==========================================
// واجهة مُنظِّم مذكرة التصرف
// ==========================================
export function initMemoOrganizer() {
    loadLocalMemosFromDisk();
}

window.openMemoOrganizerModal = function() {
    const modal = document.getElementById("memoOrganizerModal");
    if (!modal) return;
    if (!isVaultLocked && !memosState.length) {
        const first = createBlankMemo();
        memosState.push(first);
        currentMemoId = first.id;
        persistMemosNow();
    } else if (!isVaultLocked && (!currentMemoId || !getCurrentMemo())) {
        currentMemoId = memosState[0]?.id || null;
    }
    modal.classList.remove("hidden");
    renderMemoWorkspace();
};

window.sendCurrentQaydToMemoOrganizer = function() {
    if (isVaultLocked) {
        window.openMemoOrganizerModal();
        memoNotify("🔓 افتح قفل المذكرات أولاً ليتم إدراج القيد.");
        return;
    }
    const taakeef = document.getElementById("qaydTaakeefBox")?.innerText.trim() || "";
    const qayd = document.getElementById("qaydFullOutputBox")?.innerText.trim() || "";
    const name = document.getElementById("q_name")?.value.trim() || "";
    const nid = document.getElementById("q_nid")?.value.trim() || "";
    const workplace = document.getElementById("q_workplace")?.value.trim() || "";
    const law = document.getElementById("qayd_legal_category")?.value || "civil_81";
    const mode = document.getElementById("qayd_action_mode")?.value || "majaza";
    const isRet = Boolean(document.getElementById("chk_retired")?.checked);

    if (!memosState.length || !getCurrentMemo()) {
        const m = createBlankMemo();
        memosState.push(m);
        currentMemoId = m.id;
    }
    const m = getCurrentMemo();
    m.law = law;
    m.mode = mode;
    if (name || nid || workplace) {
        m.accused[0] = {
            name: name || m.accused[0]?.name || "",
            job: m.accused[0]?.job || "",
            nid: nid || m.accused[0]?.nid || "",
            work: workplace || m.accused[0]?.work || "",
            retired: isRet
        };
    }
    if (taakeef) {
        m.s.opinion = ((m.s.opinion || "").trim() ? m.s.opinion.trim() + "\n\n" : "") + taakeef;
    }
    if (qayd) {
        m.s.disposition = qayd;
    }
    persistMemosNow();
    window.openMemoOrganizerModal();
    memoNotify("✅ تم نقل التكييف والقيد إلى مُنظِّم المذكرة المحلي!");
};

function renderMemoWorkspace() {
    renderVaultControls();
    renderMemoSidebar();
    renderMemoEditorPane();
    renderMemoReviewPane();
}

function renderVaultControls() {
    const box = document.getElementById("memoVaultBar");
    if (!box) return;
    const hasVault = Boolean(localStorage.getItem(STORAGE_ENC_VAULT));
    if (isVaultLocked) {
        box.innerHTML = `<span class="text-amber-300 font-bold"><i class="fa-solid fa-lock ml-1"></i> المذكرات مقفلة بتشفير AES-256</span>`;
    } else if (hasVault && vaultPasswordKey) {
        box.innerHTML = `
            <button type="button" onclick="memoLockVaultNow()" class="bg-amber-600 hover:bg-amber-500 text-white px-2.5 py-1 rounded text-[11px] font-bold cursor-pointer"><i class="fa-solid fa-lock ml-1"></i> قفل الآن</button>
            <button type="button" onclick="memoDisableVaultEncryption()" class="bg-slate-700 hover:bg-slate-600 text-slate-200 px-2 py-1 rounded text-[10px] cursor-pointer">إلغاء كلمة السر</button>`;
    } else {
        box.innerHTML = `<button type="button" onclick="memoSetupVaultPassword()" class="bg-judicial-800 hover:bg-judicial-700 text-judicial-gold border border-judicial-gold/50 px-2.5 py-1 rounded text-[11px] font-bold cursor-pointer" title="تشفير المذكرات على هذا الجهاز بكلمة سر محلية"><i class="fa-solid fa-key ml-1"></i> قفل بكلمة سر محلية</button>`;
    }
}

window.memoSetupVaultPassword = async function() {
    const pw = prompt("اختر كلمة سر محلية لتشفير مذكراتك على هذا الجهاز (AES-256):\nتنبيه: لا تُرسل كلمة السر لأي سيرفر، فإذا نسيتها لا يمكن استرجاع المذكرات المشفرة.");
    if (!pw || pw.trim().length < 4) {
        if (pw !== null) memoNotify("يرجى اختيار كلمة سر من 4 أحرف أو أرقام على الأقل.");
        return;
    }
    const salt = crypto.getRandomValues(new Uint8Array(16));
    currentVaultSaltB64 = b64Encode(salt);
    vaultPasswordKey = await deriveAesKey(pw.trim(), salt);
    await persistMemosNow();
    renderVaultControls();
    memoNotify("🔐 تم تشفير جميع مذكراتك على الجهاز بنجاح!");
};

window.memoLockVaultNow = function() {
    vaultPasswordKey = null;
    isVaultLocked = true;
    memosState = [];
    renderMemoWorkspace();
    memoNotify("🔒 تم قفل المذكرات المشفرة.");
};

window.memoUnlockVault = async function() {
    const pw = document.getElementById("memoVaultUnlockInput")?.value || "";
    const vaultRaw = localStorage.getItem(STORAGE_ENC_VAULT);
    if (!pw || !vaultRaw) return;
    try {
        const { jsonStr, key, saltB64 } = await decryptMemosPayload(vaultRaw, pw);
        vaultPasswordKey = key;
        currentVaultSaltB64 = saltB64;
        isVaultLocked = false;
        memosState = JSON.parse(jsonStr || "[]");
        if (!currentMemoId || !getCurrentMemo()) currentMemoId = memosState[0]?.id || null;
        renderMemoWorkspace();
        memoNotify("🔓 تم فك التشفير محلياً بنجاح.");
    } catch {
        memoNotify("❌ كلمة السر غير صحيحة.");
    }
};

window.memoDisableVaultEncryption = async function() {
    if (!confirm("إلغاء كلمة السر وحفظ المذكرات محلياً بدون تشفير على هذا الجهاز؟")) return;
    vaultPasswordKey = null;
    currentVaultSaltB64 = null;
    localStorage.removeItem(STORAGE_ENC_VAULT);
    await persistMemosNow();
    renderVaultControls();
    memoNotify("تم إلغاء قفل كلمة السر.");
};

function renderMemoSidebar() {
    const listEl = document.getElementById("memoSidebarList");
    const autoEl = document.getElementById("memoAutoDelChk");
    if (autoEl) autoEl.checked = autoDelete30Days;
    if (!listEl) return;

    if (isVaultLocked) {
        listEl.innerHTML = `<div class="text-xs text-slate-400 p-2">مقفلة بكلمة سر.</div>`;
        return;
    }

    if (!memosState.length) {
        listEl.innerHTML = `<div class="text-xs text-slate-400 p-2">لا توجد مذكرات محفوظة بعد.</div>`;
        return;
    }

    const sorted = memosState.slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    listEl.innerHTML = sorted.map(m => {
        const active = m.id === currentMemoId;
        const label = m.title || (m.caseNo ? `قضية ${m.caseNo} لسنة ${m.year || ""}` : "مذكرة بدون عنوان");
        return `
        <div onclick="memoSelect('${m.id}')" class="p-2.5 rounded-xl border cursor-pointer transition ${active ? "border-judicial-gold bg-amber-50/50 shadow-sm" : "border-slate-200 bg-white hover:border-judicial-gold/50"}">
            <div class="font-bold text-xs text-judicial-900 truncate">${escHtml(label)}</div>
            <div class="text-[10px] text-slate-500 flex justify-between mt-1">
                <span class="truncate">${escHtml((DISPOSITION_MODES[m.mode] || "").replace(/^\d\.\s*/, "").slice(0, 20))}</span>
                <span>${new Date(m.updatedAt || Date.now()).toLocaleDateString("ar-EG")}</span>
            </div>
        </div>`;
    }).join("");
}

window.memoCreateNew = function() {
    if (isVaultLocked) return memoNotify("افتح قفل المذكرات أولاً.");
    const m = createBlankMemo();
    memosState.push(m);
    currentMemoId = m.id;
    pendingAiSuggestions = [];
    persistMemosNow();
    renderMemoWorkspace();
};

window.memoSelect = function(id) {
    currentMemoId = id;
    pendingAiSuggestions = [];
    localStorage.setItem(STORAGE_CUR_ID, id);
    renderMemoWorkspace();
};

window.memoDeleteCurrent = function() {
    const m = getCurrentMemo();
    if (!m || !confirm("حذف هذه المذكرة نهائياً من جهازك؟ لا يمكن التراجع.")) return;
    memosState = memosState.filter(x => x.id !== m.id);
    currentMemoId = memosState[0]?.id || null;
    pendingAiSuggestions = [];
    persistMemosNow();
    renderMemoWorkspace();
    memoNotify("🗑️ حُذفت المذكرة من جهازك.");
};

window.memoToggleAutoDel = function(val) {
    autoDelete30Days = Boolean(val);
    localStorage.setItem(STORAGE_AUTODEL, JSON.stringify(autoDelete30Days));
    applyAutoPurgeIfEnabled();
    renderMemoSidebar();
    memoNotify(autoDelete30Days ? "سيتم حذف المذكرات الأقدم من 30 يوماً تلقائياً." : "تم إيقاف الحذف التلقائي.");
};

window.memoExportLocalBackup = function() {
    if (isVaultLocked) return memoNotify("افتح قفل المذكرات أولاً.");
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), memos: memosState }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `مذكرات_المعاون_محلي_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
};

window.memoImportLocalBackup = function(ev) {
    const file = ev.target?.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
        try {
            const parsed = JSON.parse(String(reader.result || "{}"));
            const incoming = Array.isArray(parsed.memos) ? parsed.memos : (Array.isArray(parsed) ? parsed : []);
            if (!incoming.length) return memoNotify("الملف لا يحتوي على مذكرات صالحة.");
            const existingIds = new Set(memosState.map(m => m.id));
            incoming.forEach(m => { if (m && m.id && !existingIds.has(m.id)) memosState.push(m); });
            currentMemoId = memosState[0]?.id || null;
            persistMemosNow();
            renderMemoWorkspace();
            memoNotify(`✅ تم استيراد المذكرات محلياً (${incoming.length}).`);
        } catch {
            memoNotify("تعذر قراءة ملف النسخة المحلية.");
        }
    };
    reader.readAsText(file);
};

function renderMemoEditorPane() {
    const pane = document.getElementById("memoEditorPane");
    if (!pane) return;

    if (isVaultLocked) {
        pane.innerHTML = `
        <div class="bg-white rounded-2xl border-2 border-judicial-gold p-8 text-center space-y-4">
            <div class="text-4xl">🔐</div>
            <h3 class="font-serif text-xl font-bold text-judicial-900">خزنة المذكرات المحلية المشفّرة (AES-256)</h3>
            <p class="text-xs text-slate-600 max-w-md mx-auto leading-relaxed">مذكراتك مشفرة على هذا الجهاز فقط ولا تُرسل لأي خادم. أدخل كلمة السر المحلية لفك القفل.</p>
            <div class="max-w-xs mx-auto flex gap-2">
                <input type="password" id="memoVaultUnlockInput" onkeydown="if(event.key==='Enter') memoUnlockVault()" placeholder="كلمة السر المحلية..." class="flex-1 border rounded-lg p-2 text-xs">
                <button type="button" onclick="memoUnlockVault()" class="bg-judicial-900 text-judicial-gold font-bold px-4 py-2 rounded-lg text-xs cursor-pointer">فتح القفل</button>
            </div>
        </div>`;
        return;
    }

    const m = getCurrentMemo();
    if (!m) {
        pane.innerHTML = `
        <div class="bg-white rounded-2xl border p-8 text-center space-y-3">
            <h3 class="font-serif text-xl font-bold text-judicial-900">مُنظِّم مذكرة التصرف (المادة 196)</h3>
            <p class="text-xs text-slate-600 leading-relaxed max-w-lg mx-auto">قسّم مذكرتك على البنود السبعة المعتمدة، راجع الإملاء والنحو والمآخذ الإجرائية فوراً داخل جهازك، أو استخدم الذكاء الاصطناعي بعد إخفاء الأسماء والأرقام القومية تلقائياً.</p>
            <div class="flex justify-center gap-2 pt-2">
                <button type="button" onclick="memoCreateNew()" class="bg-judicial-900 text-judicial-gold font-bold px-4 py-2 rounded-lg text-xs cursor-pointer">+ إنشاء مذكرة جديدة</button>
                <button type="button" onclick="memoLoadTrainingSample()" class="bg-emerald-700 text-white font-bold px-4 py-2 rounded-lg text-xs cursor-pointer">🎓 تجربة قضية تدريبية (لحديثي التعيين)</button>
            </div>
        </div>`;
        return;
    }

    pane.innerHTML = `
    <div class="bg-white rounded-xl border border-slate-200 p-3.5 space-y-3 shadow-sm">
        <div class="flex flex-wrap justify-between items-center gap-2 border-b pb-2">
            <h4 class="font-bold text-xs text-judicial-900"><i class="fa-solid fa-folder-open text-judicial-gold ml-1"></i> البيانات الأساسية وأطراف القضية (تُحفظ محلياً وتُستخدم للتجهيل التلقائي)</h4>
            <span id="memoSavedIndicator" class="text-[11px] text-emerald-700 font-bold">✓ محفوظ محلياً على جهازك</span>
        </div>
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <input type="text" placeholder="عنوان تذكيري للمذكرة (اختياري)" value="${escHtml(m.title)}" oninput="memoSetField('title', this.value)" class="col-span-2 border rounded-lg p-2">
            <input type="text" placeholder="رقم القضية" value="${escHtml(m.caseNo)}" oninput="memoSetField('caseNo', this.value)" class="border rounded-lg p-2">
            <input type="text" placeholder="السنة" value="${escHtml(m.year)}" oninput="memoSetField('year', this.value)" class="border rounded-lg p-2">
            <input type="text" placeholder="اسم النيابة" value="${escHtml(m.office)}" oninput="memoSetField('office', this.value)" class="col-span-2 border rounded-lg p-2">
            <select onchange="memoSetField('law', this.value)" class="col-span-2 border rounded-lg p-2 font-bold bg-slate-50">
                ${Object.entries(LAW_LABELS).map(([k, v]) => `<option value="${k}" ${m.law === k ? "selected" : ""}>${escHtml(v.name)}</option>`).join("")}
            </select>
            <select onchange="memoSetField('mode', this.value); renderMemoEditorPane()" class="col-span-2 border rounded-lg p-2 font-bold bg-amber-50/60 border-judicial-gold">
                ${Object.entries(DISPOSITION_MODES).map(([k, v]) => `<option value="${k}" ${m.mode === k ? "selected" : ""}>${escHtml(v)}</option>`).join("")}
            </select>
            <input type="text" placeholder="اسم الشاكي (يُخفى تلقائياً قبل الـ AI)" value="${escHtml(m.complainant)}" oninput="memoSetField('complainant', this.value)" class="col-span-2 border rounded-lg p-2">
            <input type="text" placeholder="أسماء شهود أو جهات أخرى لإخفائها قبل الـ AI (افصل بفاصلة)" value="${escHtml(m.extraMaskNames || "")}" oninput="memoSetField('extraMaskNames', this.value)" class="col-span-2 border rounded-lg p-2">
            <label class="col-span-2 flex items-center gap-1.5 text-[11px] font-bold text-slate-700 cursor-pointer">
                <input type="checkbox" ${m.personalInterest ? "checked" : ""} onchange="memoSetField('personalInterest', this.checked)">
                الشكوى تتعلق بمصلحة شخصية للشاكي (تفعيل تنبيه المادة 58 وميعاد الـ 60 يوماً)
            </label>
        </div>

        <div class="border-t pt-2 space-y-2">
            <div class="flex justify-between items-center">
                <span class="font-bold text-xs text-judicial-900">بيانات المتهمين / المشكو في حقهم:</span>
                <button type="button" onclick="memoAddAccused()" class="bg-slate-100 hover:bg-slate-200 border px-2.5 py-1 rounded text-[11px] font-bold cursor-pointer">+ إضافة متهم</button>
            </div>
            ${(m.accused || []).map((a, idx) => `
            <div class="grid grid-cols-2 sm:grid-cols-12 gap-1.5 items-center text-xs bg-slate-50 p-2 rounded-lg border">
                <input type="text" placeholder="اسم المتهم ${idx + 1}" value="${escHtml(a.name)}" oninput="memoSetAccused(${idx}, 'name', this.value)" class="col-span-2 sm:col-span-3 border rounded p-1.5 bg-white">
                <input type="text" placeholder="الوظيفة والدرجة" value="${escHtml(a.job)}" oninput="memoSetAccused(${idx}, 'job', this.value)" class="sm:col-span-2 border rounded p-1.5 bg-white">
                <input type="text" inputmode="numeric" maxlength="14" placeholder="الرقم القومي (14 رقم)" value="${escHtml(a.nid)}" oninput="memoSetAccused(${idx}, 'nid', this.value.trim())" class="sm:col-span-3 border rounded p-1.5 bg-white font-mono">
                <input type="text" placeholder="جهة العمل" value="${escHtml(a.work)}" oninput="memoSetAccused(${idx}, 'work', this.value)" class="sm:col-span-2 border rounded p-1.5 bg-white">
                <div class="col-span-2 sm:col-span-2 flex items-center justify-between gap-1 text-[11px]">
                    <label class="flex items-center gap-1 cursor-pointer font-bold"><input type="checkbox" ${a.retired ? "checked" : ""} onchange="memoSetAccused(${idx}, 'retired', this.checked)"> بالمعاش</label>
                    ${m.accused.length > 1 ? `<button type="button" onclick="memoRemoveAccused(${idx})" class="text-red-600 font-bold px-1 cursor-pointer" title="حذف">✕</button>` : ""}
                </div>
            </div>`).join("")}
        </div>
    </div>

    ${MEMO_SECTIONS.map((sec, idx) => `
    <details class="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden" ${idx < 2 || (m.s[sec.k] || "").trim() ? "open" : ""}>
        <summary class="p-3 bg-slate-50/80 border-b flex justify-between items-center cursor-pointer select-none">
            <span class="font-serif font-bold text-base text-judicial-900">${escHtml(sec.t)}</span>
            <span id="memoWc_${sec.k}" class="text-[11px] text-slate-500 font-mono">${countWords(m.s[sec.k])} كلمة</span>
        </summary>
        <div class="p-3 space-y-2">
            <div class="text-[11px] text-blue-900 bg-blue-50 border border-blue-200 rounded-lg px-2.5 py-1.5">💡 ${escHtml(sec.tip)}</div>
            <textarea id="memoTa_${sec.k}" rows="${sec.k === "opinion" ? 7 : 4}" placeholder="${escHtml(sec.ph)}" oninput="memoSetSection('${sec.k}', this.value)"
                      class="w-full border rounded-lg p-2.5 font-serif text-base leading-relaxed focus:outline-none focus:border-judicial-gold">${escHtml(m.s[sec.k] || "")}</textarea>
            <div class="flex flex-wrap gap-1.5">
                ${sec.k === "opinion" ? `
                    <button type="button" onclick="memoOpenPlatformPicker('opinion')" class="bg-judicial-900 text-judicial-gold px-2.5 py-1 rounded text-[11px] font-bold cursor-pointer">+ إدراج حيثية أو رد على دفع من المنصة</button>
                ` : ""}
                ${sec.k === "disposition" ? `
                    <button type="button" onclick="memoGenerateDisposition()" class="bg-judicial-900 text-judicial-gold px-3 py-1 rounded text-[11px] font-bold cursor-pointer">✍️ توليد القيد والوصف تلقائياً من البيانات أعلاه</button>
                ` : ""}
            </div>
        </div>
    </details>`).join("")}

    <div class="flex flex-wrap items-center gap-2 pt-2">
        <label class="text-xs font-bold">درجة العضو للإمضاء:</label>
        <select onchange="memoSetField('grade', this.value)" class="border rounded-lg px-2 py-2 text-xs font-bold bg-white">
            ${["معاون النيابة","وكيل النيابة","رئيس النيابة","الوكيل العام"].map(g => `<option value="${g}" ${((m.grade || "وكيل النيابة") === g) ? "selected" : ""}>${g}</option>`).join("")}
        </select>
    </div>
    <div class="flex flex-wrap justify-between items-center gap-2 pt-2">
        <div class="flex flex-wrap gap-2">
            <button type="button" onclick="memoExportWord()" class="bg-blue-800 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-xs font-bold shadow cursor-pointer"><i class="fa-solid fa-file-word ml-1"></i> تصدير المذكرة Word رسمي</button>
            <button type="button" onclick="memoCopyFull()" class="bg-judicial-900 text-judicial-gold px-3.5 py-2 rounded-lg text-xs font-bold shadow cursor-pointer"><i class="fa-solid fa-copy ml-1"></i> نسخ المذكرة كاملة</button>
            <button type="button" onclick="memoSendToBasket()" class="bg-judicial-gold text-judicial-950 px-3.5 py-2 rounded-lg text-xs font-extrabold shadow cursor-pointer">+ إرسال للمسودة</button>
        </div>
        <button type="button" onclick="memoDeleteCurrent()" class="text-red-600 hover:bg-red-50 border border-red-200 px-3 py-2 rounded-lg text-xs font-bold cursor-pointer"><i class="fa-solid fa-trash ml-1"></i> حذف من الجهاز</button>
    </div>`;
}

window.memoSetField = function(k, v) {
    const m = getCurrentMemo();
    if (!m) return;
    m[k] = v;
    schedulePersist();
};

window.memoSetSection = function(k, v) {
    const m = getCurrentMemo();
    if (!m) return;
    m.s[k] = v;
    const wc = document.getElementById("memoWc_" + k);
    if (wc) wc.textContent = `${countWords(v)} كلمة`;
    schedulePersist();
};

window.memoSetAccused = function(idx, k, v) {
    const m = getCurrentMemo();
    if (!m || !m.accused[idx]) return;
    m.accused[idx][k] = v;
    schedulePersist();
};

window.memoAddAccused = function() {
    const m = getCurrentMemo();
    if (!m) return;
    m.accused.push({ name: "", job: "", nid: "", work: "", retired: false });
    schedulePersist();
    renderMemoEditorPane();
};

window.memoRemoveAccused = function(idx) {
    const m = getCurrentMemo();
    if (!m) return;
    m.accused.splice(idx, 1);
    schedulePersist();
    renderMemoEditorPane();
};

window.memoGenerateDisposition = function() {
    const m = getCurrentMemo();
    if (!m) return;
    const lawObj = LAW_LABELS[m.law] || LAW_LABELS.civil_81;
    const anyRetired = (m.accused || []).some(a => a.retired);
    const accLines = (m.accused || []).map((a, i) =>
        `${i + 1}- ${a.name || "[اسم المخالف]"}${a.job ? ` — ${a.job}` : ""}${a.work ? ` بـ${a.work}` : ""}${a.retired ? " (حالياً بالمعاش)" : ""} — (الرقم القومي: ${a.nid || "[14 رقماً]"})`
    ).join("\n");

    let body = "";
    if (m.mode === "majaza") {
        body = `أولاً: قيد الواقعة مخالفة إدارية بالمواد: ${lawObj.artsMajaza}، ضــــد:\n${accLines}\n\nلأنه في غضون الفترة محل التحقيق، وبوصفه السابق، خرج على مقتضى الواجب الوظيفي ولم يؤدِّ العمل المنوط به بدقة وأمانة على النحو الموضح تفصيلاً بالأسباب.\n\nثانياً: مجازاة المخالف المذكور تأديبياً.`;
    } else if (m.mode === "ihala") {
        const retArts = anyRetired ? "، والمادتين 20 و21" : "";
        body = `أولاً: قيد الواقعة مخالفة إدارية ومالية بالمواد: ${lawObj.artsIhala}، والمادة 14 من القانون رقم 117 لسنة 1958، والمادتين 15/أولاً و19/1${retArts} من قانون مجلس الدولة رقم 47 لسنة 1972، ضــــد:\n${accLines}\n\nلأنه في غضون الفترة محل التحقيق، وبوصفه السابق، ارتكب المخالفات الموضحة تفصيلاً بالأسباب.\n\nثانياً: إحالة الأوراق إلى فرع الدعوى التأديبية المختص لإيداعها سكرتارية المحكمة التأديبية المختصة.`;
    } else if (m.mode === "hifz_ahamia") {
        body = `أولاً: قيد الواقعة مخالفة إدارية بالمواد: ${lawObj.artsMajaza}، ضــــد:\n${accLines}\n\nثانياً: حفظ ما نُسب إلى المخالف المذكور قطعياً لعدم الأهمية (تُعرض على لجنة التأديب المختصة عملاً بالمادة 4 من القرار 518 لسنة 2026).`;
    } else if (m.mode === "hifz_saha") {
        body = "أولاً: حفظ الأوراق إدارياً (قطعياً لعدم الصحة) دون قيد أو وصف، عملاً بالمادة 208 مكرراً بند 1 من التعليمات القضائية المعدلة بالقرار 517 لسنة 2026.";
    } else if (m.mode === "hifz_mukhalafa") {
        body = "أولاً: حفظ الأوراق إدارياً (قطعياً لعدم المخالفة) دون قيد أو وصف، عملاً بالمادة 208 مكرراً بند 2 من التعليمات القضائية المعدلة بالقرار 517 لسنة 2026.";
    } else if (m.mode === "hifz_fael") {
        body = "حفظ الأوراق إدارياً (مؤقتاً لعدم معرفة الفاعل) دون قيد أو وصف، عملاً بالمادة 208 بند 1 من التعليمات القضائية.";
    } else {
        body = "حفظ الأوراق إدارياً (مؤقتاً لعدم كفاية الأدلة) دون قيد أو وصف، عملاً بالمادة 208 بند 2 من التعليمات القضائية.";
    }

    if (m.personalInterest && ["hifz_saha", "hifz_mukhalafa"].includes(m.mode)) {
        body += "\n\nثانياً: إخطار الشاكي رسمياً بنتيجة التصرف خلال خمسة عشر يوماً من تاريخ صيرورته نهائياً، علماً بأن ميعاد الستين يوماً المقررة لطلب إعادة النظر يبدأ من تاريخ تمام إخطاره (م 58 تعليمات وم 40 بالقرار 518 لسنة 2026).";
    }

    m.s.disposition = `لـــــــــذلـــــــــك نـــــــــرى:\n${body}`;
    persistMemosNow();
    renderMemoEditorPane();
    renderMemoReviewPane();
    memoNotify("✍️ تم توليد منطوق القيد والتصرف.");
};

// ==========================================
// إدراج حيثية أو رد على دفع من محتوى المنصة مباشرة في المذكرة
// ==========================================
window.memoOpenPlatformPicker = function() {
    const picker = document.getElementById("memoPickerBox");
    if (!picker) return;
    picker.classList.toggle("hidden");
    window.memoFilterPlatformPicker("");
};

window.memoFilterPlatformPicker = function(q) {
    const listEl = document.getElementById("memoPickerResults");
    if (!listEl) return;
    const docs = q.trim()
        ? retrievePlatformSources(q, 12)
        : collectUnifiedCorpus().filter(d => ["سلسلة الدفوع والحيل", "موسوعة الحيثيات والدفوع", "البوصلة والمصنّف الإجرائي"].includes(d.kind)).slice(0, 14);

    window.__m3PickerDocs = docs;
    listEl.innerHTML = docs.map((d, idx) => `
        <div onclick="memoInsertPickedDoc(${idx})" class="p-2 rounded-lg border bg-white hover:border-judicial-gold cursor-pointer text-xs">
            <div class="flex justify-between items-center gap-1">
                <span class="bg-judicial-900 text-judicial-gold text-[10px] px-1.5 py-0.5 rounded font-bold">${escHtml(d.kind)}</span>
                <span class="text-[10px] text-slate-500 truncate">${escHtml(d.ref)}</span>
            </div>
            <div class="font-bold text-judicial-900 mt-1">${escHtml(d.title)}</div>
        </div>
    `).join("") || `<div class="text-xs text-slate-400 p-2">لا توجد نتائج مطابقة.</div>`;
};

window.memoInsertPickedDoc = function(idx) {
    const d = window.__m3PickerDocs?.[idx];
    const m = getCurrentMemo();
    if (!d || !m) return;
    const snippet = d.formula || d.body;
    m.s.opinion = ((m.s.opinion || "").trim() ? m.s.opinion.trim() + "\n\n" : "") + `${snippet}\n(${d.ref})`;
    document.getElementById("memoPickerBox")?.classList.add("hidden");
    persistMemosNow();
    renderMemoEditorPane();
    renderMemoReviewPane();
    memoNotify("✅ أُدرجت الصيغة في قسم الرأي.");
};

// ==========================================
// لوحة التدقيق المزدوج (محلي + ذكاء اصطناعي بعد التجهيل)
// ==========================================
window.memoSwitchReviewTab = function(tab) {
    activeReviewTab = tab;
    renderMemoReviewPane();
};

function renderMemoReviewPane() {
    const tabsEl = document.getElementById("memoReviewTabs");
    const bodyEl = document.getElementById("memoReviewBody");
    if (!tabsEl || !bodyEl) return;

    tabsEl.innerHTML = [
        ["local", "🔍 المدقق المحلي الفوري (100% بالجهاز)"],
        ["ai", "✨ مراجعة الذكاء الاصطناعي (بعد التجهيل)"]
    ].map(([k, label]) => `
        <button type="button" onclick="memoSwitchReviewTab('${k}')" class="flex-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-extrabold cursor-pointer ${activeReviewTab === k ? "bg-judicial-900 text-judicial-gold border-judicial-gold" : "bg-white text-slate-700"}">${label}</button>
    `).join("");

    if (isVaultLocked) {
        bodyEl.innerHTML = `<div class="text-xs text-slate-500 py-6 text-center">افتح قفل الخزنة لعرض التدقيق.</div>`;
        return;
    }

    const m = getCurrentMemo();
    if (!m) {
        bodyEl.innerHTML = `<div class="text-xs text-slate-500 py-6 text-center">اختر أو أنشئ مذكرة لبدء المراجعة.</div>`;
        return;
    }

    if (activeReviewTab === "local") {
        const issues = localCheckMemo(m);
        const counts = { err: 0, warn: 0, tip: 0 };
        issues.forEach(x => { counts[x.sev] = (counts[x.sev] || 0) + 1; });
        const hasFixable = issues.some(x => x.r || x.fix);
        const secShort = k => (MEMO_SECTIONS.find(s => s.k === k)?.t || "").split(":")[0];

        bodyEl.innerHTML = `
        <div class="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg p-2 font-bold">
            🔒 يعمل بالكامل داخل متصفحك بدون إنترنت — لا يخرج حرف واحد من جهازك.
        </div>
        <div class="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span class="px-2 py-0.5 rounded bg-red-100 text-red-800 font-bold">${counts.err} أخطاء</span>
            <span class="px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-bold">${counts.warn} تنبيهات</span>
            <span class="px-2 py-0.5 rounded bg-blue-100 text-blue-800 font-bold">${counts.tip} اقتراحات</span>
            ${hasFixable ? `<button type="button" onclick="memoFixAllLocal()" class="mr-auto bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 rounded font-bold cursor-pointer">⚡ إصلاح الكل تلقائياً</button>` : ""}
        </div>
        <div class="space-y-2 max-h-[56vh] overflow-y-auto custom-scroll pr-0.5">
            ${issues.length ? issues.map((it, idx) => {
                const boxCls = it.sev === "err" ? "border-r-4 border-red-600 bg-red-50/80" : it.sev === "warn" ? "border-r-4 border-amber-500 bg-amber-50/80" : "border-r-4 border-blue-500 bg-blue-50/80";
                return `
                <div class="${boxCls} rounded-lg p-2.5 text-xs">
                    <div class="flex justify-between items-center gap-2 mb-1">
                        <span class="text-[10px] font-bold text-slate-600">${escHtml(it.kind)} · ${escHtml(secShort(it.sec))}</span>
                        ${(it.r || it.fix)
                            ? `<button type="button" onclick="memoFixSingleLocal(${idx})" class="bg-judicial-900 text-judicial-gold px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer">إصلاح</button>`
                            : `<button type="button" onclick="memoJumpToSection('${it.sec}')" class="text-[10px] underline text-judicial-900 font-bold cursor-pointer">انتقل للقسم</button>`}
                    </div>
                    <div class="leading-relaxed text-slate-800">${escHtml(it.msg)}</div>
                </div>`;
            }).join("") : `<div class="text-center py-8 text-emerald-700 font-bold text-xs">✅ ممتاز! لم يرصد المدقق المحلي أخطاء إملائية أو مآخذ إجرائية ظاهرة.</div>`}
        </div>`;
        return;
    }

    // تبويب الذكاء الاصطناعي مع بوابة التجهيل
    const { anonymizedText, tokenMap } = anonymizeMemoForAI(m);
    const highlighted = escHtml(anonymizedText).replace(
        /\[(المتهم_\d+|الشاكي|طرف_\d+|جهة_العمل_\d+|النيابة|رقم_القضية|رقم_قضية|رقم_قومي_\d+|هاتف_\d+)\]/g,
        '<span class="bg-indigo-100 text-indigo-900 font-bold px-1 rounded font-sans text-[11px]">[$1]</span>'
    );
    const uniqueTokens = [...new Map(tokenMap.map(x => [x[0], x])).keys()];

    bodyEl.innerHTML = `
    <div class="bg-amber-50 border border-amber-300 rounded-lg p-2.5 text-[11px] leading-relaxed text-amber-950">
        <b>🛡️ بوابة التجهيل التلقائي (حماية سرية التحقيقات):</b> تم استبدال أسماء المتهمين والشاكي والشهود وجهات العمل والأرقام القومية والهواتف برموز قبل الإرسال. راجع النص المُجهّل أدناه بعينك قبل الموافقة.
    </div>
    <div>
        <div class="flex justify-between items-center text-[11px] font-bold mb-1">
            <span>معاينة النص المُجهّل الذي سيُرسل لـ Gemini:</span>
            <span class="text-[10px] text-emerald-700">${uniqueTokens.length} عنصر تم حجبه</span>
        </div>
        <div class="border rounded-lg p-2.5 bg-slate-50 max-h-40 overflow-y-auto custom-scroll font-serif text-xs whitespace-pre-wrap leading-relaxed">${highlighted || '<span class="text-slate-400">اكتب نصاً في أقسام المذكرة أولاً...</span>'}</div>
    </div>
    <label class="flex items-start gap-1.5 text-[11px] text-slate-700 cursor-pointer">
        <input type="checkbox" id="memoAiConsentChk" class="mt-0.5">
        <span>راجعت النص المُجهّل وتأكدت من خلوه من أي أسماء سرية غير محجوبة، وأوافق على إرساله لـ Gemini المجاني للتدقيق.</span>
    </label>
    <div class="grid grid-cols-2 gap-1.5">
        <button type="button" onclick="memoRunAiReview('grammar')" class="bg-judicial-900 hover:bg-judicial-800 text-judicial-gold p-2 rounded-lg text-[11px] font-bold cursor-pointer">✍️ تدقيق نحوي وإملائي عميق</button>
        <button type="button" onclick="memoRunAiReview('style')" class="bg-judicial-800 hover:bg-judicial-700 text-white p-2 rounded-lg text-[11px] font-bold cursor-pointer">⚖️ ترقية السبك القضائي</button>
        <button type="button" onclick="memoRunAiReview('m196')" class="bg-emerald-800 hover:bg-emerald-700 text-white p-2 rounded-lg text-[11px] font-bold cursor-pointer">📋 فحص مطابقة المادة 196</button>
        <button type="button" onclick="memoRunAiReview('rebuttal')" class="bg-amber-700 hover:bg-amber-600 text-white p-2 rounded-lg text-[11px] font-bold cursor-pointer">🛡️ صياغة الرد على دفوع المتهم</button>
    </div>
    <div id="memoAiOutputBox" class="space-y-2 max-h-[38vh] overflow-y-auto custom-scroll">${renderPendingSuggestionsHtml()}</div>`;
}

function renderPendingSuggestionsHtml() {
    if (!pendingAiSuggestions.length) return "";
    return pendingAiSuggestions.map((sg, idx) => `
        <div class="border-2 border-judicial-gold/60 bg-white rounded-xl p-2.5 text-xs space-y-1.5 shadow-sm">
            <div class="flex justify-between items-center">
                <span class="font-bold text-[10px] bg-judicial-900 text-judicial-gold px-2 py-0.5 rounded">${escHtml(sg.secLabel || sg.section || "تعديل مقترح")}</span>
                <div class="flex gap-1">
                    <button type="button" onclick="memoAcceptAiSuggestion(${idx})" class="bg-emerald-600 text-white px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer">✅ تطبيق</button>
                    <button type="button" onclick="memoDismissAiSuggestion(${idx})" class="bg-slate-200 text-slate-700 px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer">✕ تجاهل</button>
                </div>
            </div>
            <div class="text-red-700 line-through bg-red-50 p-1.5 rounded font-serif">${escHtml(sg.original)}</div>
            <div class="text-emerald-900 bg-emerald-50 p-1.5 rounded font-serif font-bold">${escHtml(sg.suggested)}</div>
            <div class="text-[11px] text-slate-600">💡 ${escHtml(sg.reason || "")}</div>
        </div>
    `).join("");
}

window.memoJumpToSection = function(secKey) {
    const ta = document.getElementById("memoTa_" + secKey);
    if (!ta) return;
    ta.closest("details")?.setAttribute("open", "");
    ta.focus();
};

window.memoFixSingleLocal = function(idx) {
    const m = getCurrentMemo();
    if (!m) return;
    const it = localCheckMemo(m)[idx];
    if (!it) return;
    let t = m.s[it.sec] || "";
    if (it.r) t = t.replace(new RegExp(WORD_BOUND_START + it.w + WORD_BOUND_END, "g"), it.r);
    else if (it.fix === "spaces") t = t.replace(/ {2,}/g, " ");
    else if (it.fix === "punct") t = t.replace(/\s+([،.؛:])/g, "$1");
    else if (it.fix === "comma") t = t.replace(/([\u0600-\u06FF])\s?,/g, "$1،");
    else if (it.fix === "dup") t = t.replace(/(^|\s)(\S{2,})\s+\2(?=\s|$|[،.؛])/, "$1$2");
    m.s[it.sec] = t;
    const ta = document.getElementById("memoTa_" + it.sec);
    if (ta) ta.value = t;
    schedulePersist();
    renderMemoReviewPane();
};

window.memoFixAllLocal = function() {
    const m = getCurrentMemo();
    if (!m) return;
    let guard = 0;
    while (guard++ < 120) {
        const all = localCheckMemo(m);
        const i = all.findIndex(x => x.r || x.fix);
        if (i < 0) break;
        window.memoFixSingleLocal(i);
    }
    renderMemoEditorPane();
    renderMemoReviewPane();
    memoNotify("✅ تم إصلاح كافة الأخطاء الإملائية والتنسيقية المباشرة!");
};

window.memoRunAiReview = async function(mode) {
    const m = getCurrentMemo();
    if (!m) return;
    const consent = document.getElementById("memoAiConsentChk");
    if (!consent?.checked) {
        return memoNotify("⚠️ يرجى مراجعة النص المُجهّل والتأشير بالموافقة أولاً.");
    }
    const { anonymizedText, tokenMap } = anonymizeMemoForAI(m);
    if (!anonymizedText.trim()) {
        return memoNotify("اكتب نصاً في أقسام المذكرة أولاً.");
    }

    const outBox = document.getElementById("memoAiOutputBox");
    if (outBox) outBox.innerHTML = `<div class="p-4 text-center text-xs text-judicial-900 font-bold animate-pulse">⏳ جاري التحليل القضائي واللغوي للنص المُجهّل عبر Gemini...</div>`;

    if (mode === "grammar" || mode === "style") {
        const sys = mode === "grammar"
            ? "أنت مراجع لغوي ونحوي قضائي خبير بمذكرات النيابة الإدارية المصرية والمحكمة الإدارية العليا. مهمتك استخراج الأخطاء الإملائية والنحوية والإعرابية وعلامات الترقيم فقط دون تغيير الوقائع أو الرموز المحجوبة مثل [المتهم_1]. أعد JSON فقط عبارة عن مصفوفة عناصر: [{\"section\":\"facts|complainant|witnesses|docs|accused|opinion|disposition\",\"original\":\"العبارة الأصلية حرفياً كما وردت\",\"suggested\":\"العبارة المصححة\",\"reason\":\"السبب النحوي أو الإملائي باختصار\"}]."
            : "أنت مستشار صياغة قضائية خبير بأسلوب المحكمة الإدارية العليا والنيابة الإدارية المصرية. اقترح تحسينات لترقية السبك القانوني للعبارات الركيكة أو العامية مع الحفاظ التام على المعنى والوقائع والرموز المحجوبة مثل [المتهم_1]. أعد JSON فقط عبارة عن مصفوفة عناصر: [{\"section\":\"facts|complainant|witnesses|docs|accused|opinion|disposition\",\"original\":\"العبارة الأصلية حرفياً كما وردت\",\"suggested\":\"الصياغة القضائية الرصينة\",\"reason\":\"سبب التحسين\"}].";

        const res = await callGeminiAI({
            task: "proofread",
            systemInstruction: sys,
            prompt: `راجع مذكرة التصرف المُجهّلة التالية وأعد مصفوفة JSON فقط (حد أقصى 12 تعديلاً هم الأهم):\n\n${anonymizedText}`,
            jsonMode: true,
            temperature: 0.15
        });

        if (!res.ok) {
            if (outBox) outBox.innerHTML = `<div class="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 leading-relaxed">${escHtml(res.error)}</div>`;
            return;
        }

        let arr = [];
        try {
            const cleanJson = res.text.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
            const parsed = JSON.parse(cleanJson);
            arr = Array.isArray(parsed) ? parsed : (parsed.suggestions || parsed.edits || []);
        } catch {
            if (outBox) outBox.innerHTML = `<div class="p-3 rounded-lg bg-slate-50 border text-xs whitespace-pre-wrap leading-relaxed">${escHtml(rehydrateTokens(res.text, tokenMap))}</div>`;
            return;
        }

        pendingAiSuggestions = arr
            .filter(x => x && x.original && x.suggested && x.original !== x.suggested)
            .map(x => {
                const secObj = MEMO_SECTIONS.find(s => s.k === x.section);
                return {
                    section: x.section || "opinion",
                    secLabel: secObj ? secObj.t.split(":")[0] : "قسم المذكرة",
                    original: rehydrateTokens(x.original, tokenMap),
                    suggested: rehydrateTokens(x.suggested, tokenMap),
                    reason: rehydrateTokens(x.reason || "", tokenMap)
                };
            });

        if (outBox) {
            outBox.innerHTML = pendingAiSuggestions.length
                ? renderPendingSuggestionsHtml()
                : `<div class="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-bold">✅ الصياغة سليمة ولم يقترح النموذج تعديلات جوهرية.</div>`;
        }
        return;
    }

    if (mode === "m196") {
        const res = await callGeminiAI({
            task: "proofread",
            systemInstruction: "أنت مفتش قضائي خبير بالتعليمات القضائية للنيابة الإدارية المعدلة بالقرارين 517 و518 لسنة 2026 (خاصة المادة 196 والمادة 210 والمادة 58 وقرار الرقم القومي 172/2025). افحص اكتمال المذكرة المُجهّلة بدون تأليف وقائع، وقدم تقريراً عملياً موجزاً في نقاط واضحة: (1) إيجاز الواقعة ودمج أقوال الشهود المتفقة، (2) مدى الرد على كافة دفوع المتهم، (3) بيان نصوص التأثيم والظروف المخففة/المشددة، (4) أي تنبيه إجرائي بخصوص الإحالة الوجوبية م 210 أو إخطار الشاكي م 58.",
            prompt: `نوع التصرف المختار: ${DISPOSITION_MODES[m.mode]}\nالقانون الحاكم: ${LAW_LABELS[m.law]?.name}\n\nنص المذكرة المُجهّلة:\n${anonymizedText}`,
            temperature: 0.2
        });
        if (outBox) {
            outBox.innerHTML = res.ok
                ? `<div class="p-3 rounded-xl bg-emerald-50/70 border border-emerald-300 text-xs whitespace-pre-wrap leading-relaxed">${escHtml(rehydrateTokens(res.text, tokenMap))}</div>`
                : `<div class="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">${escHtml(res.error)}</div>`;
        }
        return;
    }

    if (mode === "rebuttal") {
        const accusedAnon = anonymizeMemoForAI({ ...m, s: { accused: m.s.accused || "", facts: m.s.facts || "" } });
        const sources = retrievePlatformSources(`${m.s.accused || ""} ${m.s.facts || ""}`, 5);
        const srcContext = sources.map((s, i) => `[مصدر ${i + 1}: ${s.title} — ${s.ref}]\n${s.body}`).join("\n\n");

        const res = await callGeminiAI({
            task: "proofread",
            systemInstruction: "أنت مستشار بالنيابة الإدارية تصيغ فقرة «وحيث إنه عما دفع به المتهم...» للرد القضائي الرصين على دفوع المتهم. اعتمد حصرياً على المبادئ والحلقات المرفقة من منصة المُعاون دون اختلاق أرقام طعون أو مواد غير مذكورة في المصادر.",
            prompt: `أقوال ودفاع المتهم والواقعة (مُجهّلة):\n${accusedAnon.anonymizedText}\n\nالمصادر المعتمدة من منصة المعاون:\n${srcContext || "لا توجد مصادر مطابقة مباشرة — صغ رداً إجرائياً عاماً منضبطاً بدون اختلاق أرقام طعون."}\n\nاكتب فقرة الرد القضائي جاهزة للإدراج في قسم (سادساً: الرأي):`,
            temperature: 0.2
        });

        if (!res.ok) {
            if (outBox) outBox.innerHTML = `<div class="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">${escHtml(res.error)}</div>`;
            return;
        }
        const hydrated = rehydrateTokens(res.text, tokenMap);
        window.__m3LastRebuttal = hydrated;
        if (outBox) {
            outBox.innerHTML = `
            <div class="p-3 rounded-xl bg-amber-50 border border-judicial-gold text-xs space-y-2">
                <div class="font-bold text-judicial-900">🛡️ مشروع فقرة الرد على الدفع:</div>
                <div class="font-serif text-sm whitespace-pre-wrap leading-relaxed bg-white p-2.5 rounded border">${escHtml(hydrated)}</div>
                <button type="button" onclick="memoInsertGeneratedRebuttal()" class="bg-judicial-900 text-judicial-gold px-3 py-1.5 rounded font-bold cursor-pointer">+ إدراج الفقرة في قسم (سادساً: الرأي)</button>
            </div>`;
        }
    }
};

window.memoInsertGeneratedRebuttal = function() {
    const m = getCurrentMemo();
    if (!m || !window.__m3LastRebuttal) return;
    m.s.opinion = ((m.s.opinion || "").trim() ? m.s.opinion.trim() + "\n\n" : "") + window.__m3LastRebuttal;
    persistMemosNow();
    renderMemoEditorPane();
    memoNotify("✅ أُدرج الرد على الدفع في قسم الرأي.");
};

window.memoAcceptAiSuggestion = function(idx) {
    const sg = pendingAiSuggestions[idx];
    const m = getCurrentMemo();
    if (!sg || !m) return;

    let applied = false;
    const trySec = k => {
        const curText = m.s[k] || "";
        if (curText.includes(sg.original)) {
            m.s[k] = curText.replace(sg.original, sg.suggested);
            applied = true;
        }
    };
    if (sg.section && m.s[sg.section] !== undefined) trySec(sg.section);
    if (!applied) {
        for (const sec of MEMO_SECTIONS) {
            trySec(sec.k);
            if (applied) break;
        }
    }

    pendingAiSuggestions.splice(idx, 1);
    persistMemosNow();
    renderMemoEditorPane();
    const outBox = document.getElementById("memoAiOutputBox");
    if (outBox) outBox.innerHTML = renderPendingSuggestionsHtml();
    memoNotify(applied ? "✅ تم تطبيق التعديل في المذكرة." : "تم نسخ التعديل — لم تتطابق العبارة حرفياً بعد تعديل سابق.");
};

window.memoDismissAiSuggestion = function(idx) {
    pendingAiSuggestions.splice(idx, 1);
    const outBox = document.getElementById("memoAiOutputBox");
    if (outBox) outBox.innerHTML = renderPendingSuggestionsHtml();
};

// ==========================================
// التصدير إلى Word رسمي والنسخ والقضية التدريبية
// ==========================================
function buildFullMemoPlainText(m) {
    const head = `النيابة الإدارية${m.office ? " — " + m.office : ""}\nمذكرة القضية رقم (${m.caseNo || "..."}) لسنة ${m.year || "2026"}`;
    const stripHeadings = t => t.split("\n").filter(l => !/^\s*(أولاً|ثانياً|ثالثاً|رابعاً|خامساً|سادساً|سابعاً)\s*:/.test(l)).join("\n").trim();
    const body = MEMO_SECTIONS
        .map(s => stripHeadings((m.s[s.k] || "").trim()))
        .filter(Boolean)
        .join("\n\n");
    return `${head}\n\n${body}\n\nتحريراً في .../.../...\n${m.grade || "وكيل النيابة"}`;
}

window.memoCopyFull = function() {
    const m = getCurrentMemo();
    if (!m) return;
    navigator.clipboard.writeText(buildFullMemoPlainText(m)).then(() => memoNotify("✅ تم نسخ المذكرة كاملة!"));
};

window.memoSendToBasket = function() {
    const m = getCurrentMemo();
    if (!m || typeof window.addToBasket !== "function") return;
    window.addToBasket(`مذكرة القضية ${m.caseNo || "..."} لسنة ${m.year || "2026"}`, buildFullMemoPlainText(m));
};

window.memoExportWord = function() {
    const m = getCurrentMemo();
    if (!m) return;
    const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" dir="rtl" lang="ar">
    <head><meta charset="utf-8"><title>مذكرة تصرف</title></head>
    <body style="font-family:'Traditional Arabic','Amiri',serif; font-size:16pt; direction:rtl; text-align:right; line-height:1.85; padding:24px;">
        <div style="text-align:center; border-bottom:2px solid #0B132B; padding-bottom:10px; margin-bottom:18px;">
            <div style="font-size:18pt; font-weight:bold;">هيئة النيابة الإدارية${m.office ? " — " + escHtml(m.office) : ""}</div>
            <div style="font-size:16pt; font-weight:bold; margin-top:4px;">مذكرة القضية رقم (${escHtml(m.caseNo || "...")}) لسنة ${escHtml(m.year || "2026")}</div>
        </div>
        ${MEMO_SECTIONS.map(s => (m.s[s.k] || "").trim() ? `
            <p style="margin-top:0; text-align:justify;">${escHtml((m.s[s.k] || "").trim().split("\n").filter(l => !/^\s*(أولاً|ثانياً|ثالثاً|رابعاً|خامساً|سادساً|سابعاً)\s*:/.test(l)).join("\n")).replace(/\n/g, "<br>")}</p>
        ` : "").join("")}
        <div style="margin-top:36px; text-align:left; font-weight:bold;">تحريراً في .../.../...<br>${escHtml(m.grade || "وكيل النيابة")}</div>
    </body></html>`;

    const blob = new Blob(["\ufeff", html], { type: "application/msword" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `مذكرة_قضية_${m.caseNo || "تصرف"}_${m.year || "2026"}.doc`;
    a.click();
    memoNotify("📄 جاري تنزيل ملف Word الرسمي...");
};

window.memoLoadTrainingSample = function() {
    if (isVaultLocked) return memoNotify("افتح قفل المذكرات أولاً.");
    const m = createBlankMemo();
    Object.assign(m, {
        title: "🎓 قضية تدريبية (وهمية) — عجز مخزني",
        office: "نيابة تدريبية افتراضية",
        caseNo: "000",
        year: "2026",
        law: "finance_182",
        mode: "majaza",
        personalInterest: false,
        complainant: "سامي فؤاد الشناوي",
        extraMaskNames: "محمود جلال عبدربه",
        accused: [{ name: "حسن عبد الحميد سالم", job: "أمين مخزن ثانٍ", nid: "2850101", work: "مخازن الوحدة المحلية (افتراضية)", retired: false }],
        s: {
            facts: "تخلص الواقعه فيما ابلغ به سامي فؤاد الشناوي مدير المخازن من اكتشاف عجز في  عهدة مخزن الوحدة المحليه بناءاً على الجرد المفاجئ .",
            complainant: "وبسؤال الشاكي سامي فؤاد الشناوي قرر انه إكتشف العجز اثناء الجرد المفاجئ , وقدم أصل محضر الجرد.",
            witnesses: "وبسؤال الشاهد محمود جلال عبدربه عضو لجنة الجرد شهد بوجود العجز. وبسؤال عضو اللجنة الثاني شهد بوجود العجز.",
            docs: "وبالإطلاع على محضر الجرد تبين وجود عجز في عدد ( 12 ) صنف بقيمة إجمالية 8400 جنيه .",
            accused: "وباستجواب المتهم حسن عبد الحميد سالم انكر ما نسب اليه ودفع بعدم إختصاصه وبأنه تسلم العهده شفاهة بدون محضر تسليم وتسلم رسمي وأن الإستلام تم بصورة غير رسمية.",
            opinion: "وحيث أن الإتهام ثابت فى حق المتهم أخذاً بما شهد به عضوا لجنة الجرد وما ثبت من محضر الجرد الرصين، لاسيما وأن مسلكه الغير قانوني يمثل خروجاً على مقتضى الواجب الوظيفي.",
            disposition: ""
        }
    });
    memosState.push(m);
    currentMemoId = m.id;
    activeReviewTab = "local";
    persistMemosNow();
    renderMemoWorkspace();
    memoNotify("🎓 تم تحميل القضية التدريبية — طالع الأخطاء والمآخذ المكتشفة على اليسار وجرّب «إصلاح الكل»!");
};
