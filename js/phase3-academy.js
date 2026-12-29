// js/phase3-academy.js — بوابة المعاون الجديد والذكاء الاصطناعي الموثّق بالمصادر (RAG + حقائب التحقيق + دليل 30 يوماً + المحاكي + تفريغ الصوتيات)
import {
    callGeminiAI,
    checkServerAIStatus,
    escHtml,
    getDailyUsageCount,
    getPersonalGeminiKey,
    retrievePlatformSources,
    scrubPII,
    setPersonalGeminiKey
} from "./ai-client.js";
import { FIRST_30_DAYS_GUIDE, INVESTIGATION_PACKS, SIMULATOR_SCENARIOS } from "./onboarding-packs.js";
import { initMemoOrganizer } from "./memo-organizer.js";

let currentAcademyTab = "rag";
let selectedPackId = INVESTIGATION_PACKS[0].id;
let selectedSimIndex = 0;
let liveSimChallenge = null;
let lastRagSources = [];
let pendingAudioBase64 = null;
let pendingAudioMime = null;
let pendingAudioName = "";

function p3Toast(msg) {
    const el = document.getElementById("p3Toast");
    if (!el) return alert(msg);
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.add("hidden"), 2300);
}

function copyPlain(text, okMsg = "✅ تم النسخ بنجاح!") {
    navigator.clipboard.writeText(String(text || "")).then(() => p3Toast(okMsg));
}

window.openAiAcademyModal = function(initialTab = "rag", prefillQuery = "") {
    const modal = document.getElementById("aiAcademyModal");
    if (!modal) return;
    currentAcademyTab = initialTab;
    modal.classList.remove("hidden");
    renderAcademyModal();
    if (initialTab === "rag" && prefillQuery) {
        const inp = document.getElementById("p3RagInput");
        if (inp) {
            inp.value = prefillQuery;
            window.p3RunRagQuery();
        }
    }
};

window.switchAiAcademyTab = function(tabId) {
    currentAcademyTab = tabId;
    renderAcademyModal();
};

function renderAcademyModal() {
    const nav = document.getElementById("aiAcademyNav");
    const body = document.getElementById("aiAcademyBody");
    if (!nav || !body) return;

    const tabs = [
        ["rag", "✨ اسأل المعاون (بالمصادر)"],
        ["packs", "🎒 حقائب التحقيق ومُخطط الـ AI"],
        ["guide30", "📘 دليل أول 30 يوماً"],
        ["simulator", "🎭 مُحاكي جلسة التحقيق"],
        ["audio_keys", "🎧 تفريغ الصوتيات والمفتاح المجاني"]
    ];

    nav.innerHTML = tabs.map(([id, label]) => `
        <button type="button" onclick="switchAiAcademyTab('${id}')" class="px-3 py-1.5 rounded-lg border text-xs font-extrabold cursor-pointer transition ${currentAcademyTab === id ? "bg-judicial-900 text-judicial-gold border-judicial-gold shadow" : "bg-white text-slate-700 hover:border-judicial-gold/60"}">${label}</button>
    `).join("");

    if (currentAcademyTab === "rag") body.innerHTML = renderRagTabHtml();
    else if (currentAcademyTab === "packs") body.innerHTML = renderPacksTabHtml();
    else if (currentAcademyTab === "guide30") body.innerHTML = renderGuide30TabHtml();
    else if (currentAcademyTab === "simulator") body.innerHTML = renderSimulatorTabHtml();
    else if (currentAcademyTab === "audio_keys") {
        body.innerHTML = renderAudioAndKeysTabHtml();
        refreshServerBadge();
    }
}

// ==========================================
// 1. اسأل المعاون (Strict Legal RAG — صفر تأليف قانوني)
// ==========================================
function renderRagTabHtml() {
    const examples = [
        "المتهم بلغ سن المعاش قبل بدء التحقيق، متى يجوز تتبعه؟",
        "التزم المتهم الصمت ورفض الإجابة بالجلسة، كيف أتصرف بالمحضر؟",
        "ما الحالات الـ 12 للإحالة الوجوبية للمحكمة التأديبية بالمادة 210؟",
        "دفع عضو لجنة الاستلام المالي بأنه غير فني، كيف أحقق الدفع؟",
        "متى يبدأ ميعاد الـ 60 يوماً للتظلم من قرار الحفظ في الشكوى الشخصية؟",
        "هل يجوز الاعتماد على تسجيل صوتي بدون إذن كدليل إدانة أو دليل براءة؟"
    ];

    return `
    <div class="space-y-3">
        <div class="bg-amber-50 border border-amber-300 rounded-xl p-3 text-xs leading-relaxed text-amber-950">
            <b>⚖️ مساعد قضائي مُقيّد بالمصادر (Strict Legal RAG):</b> يبحث أولاً في نصوص المنصة المعتمدة (التعليمات المعدلة بالقرارين 517 و518 لسنة 2026، وسلسلة المستشار شادي حامد، ومبادئ الإدارية العليا، وحقائب التحقيق) ثم يصيغ الإجابة مشفوعة بالمصدر دون تأليف. <b>تنبيه:</b> اكتب المسألة القانونية بدون أسماء أشخاص حقيقيين.
        </div>
        <div class="flex gap-2">
            <input type="text" id="p3RagInput" onkeydown="if(event.key==='Enter') p3RunRagQuery()" placeholder="اكتب سؤالك الإجرائي أو الموقف الذي واجهك بالتحقيق..." class="flex-1 border-2 border-slate-300 focus:border-judicial-gold rounded-xl p-2.5 text-xs font-bold focus:outline-none">
            <button type="button" onclick="p3RunRagQuery()" class="bg-judicial-900 hover:bg-judicial-800 text-judicial-gold font-extrabold px-5 py-2.5 rounded-xl text-xs shadow cursor-pointer">اسأل المعاون</button>
        </div>
        <div class="flex flex-wrap gap-1.5">
            ${examples.map((ex, i) => `<button type="button" onclick="p3FillRagExample(${i})" class="bg-slate-100 hover:bg-amber-50 border border-slate-200 hover:border-judicial-gold rounded-full px-2.5 py-1 text-[11px] text-slate-700 cursor-pointer">${escHtml(ex)}</button>`).join("")}
        </div>
        <div id="p3RagAnswerBox"></div>
        <div id="p3RagSourcesBox"></div>
    </div>`;
}

const RAG_EXAMPLES = [
    "المتهم بلغ سن المعاش قبل بدء التحقيق، متى يجوز تتبعه؟",
    "التزم المتهم الصمت ورفض الإجابة بالجلسة، كيف أتصرف بالمحضر؟",
    "ما الحالات الـ 12 للإحالة الوجوبية للمحكمة التأديبية بالمادة 210؟",
    "دفع عضو لجنة الاستلام المالي بأنه غير فني، كيف أحقق الدفع؟",
    "متى يبدأ ميعاد الـ 60 يوماً للتظلم من قرار الحفظ في الشكوى الشخصية؟",
    "هل يجوز الاعتماد على تسجيل صوتي بدون إذن كدليل إدانة أو دليل براءة؟"
];

window.p3FillRagExample = function(idx) {
    const inp = document.getElementById("p3RagInput");
    if (!inp) return;
    inp.value = RAG_EXAMPLES[idx] || "";
    window.p3RunRagQuery();
};

window.p3RunRagQuery = async function() {
    const rawQ = document.getElementById("p3RagInput")?.value.trim() || "";
    const ansBox = document.getElementById("p3RagAnswerBox");
    const srcBox = document.getElementById("p3RagSourcesBox");
    if (!rawQ || !ansBox || !srcBox) return;

    const cleanQ = scrubPII(rawQ);
    const sources = retrievePlatformSources(cleanQ, 6);
    lastRagSources = sources;

    // نعرض المصادر المسترجعة فوراً (تعمل 100% حتى بدون إنترنت أو مفتاح!)
    srcBox.innerHTML = sources.length ? `
        <div class="space-y-2 pt-2">
            <div class="font-bold text-xs text-judicial-900">📚 النصوص المعتمدة المسترجعة من المنصة (${sources.length}):</div>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-2">
                ${sources.map((s, idx) => `
                <div class="p-3 rounded-xl border bg-slate-50 flex flex-col justify-between gap-2">
                    <div>
                        <div class="flex justify-between items-center gap-1">
                            <span class="bg-judicial-900 text-judicial-gold text-[10px] font-bold px-2 py-0.5 rounded">[مصدر ${idx + 1}] ${escHtml(s.kind)}</span>
                            <span class="text-[10px] text-slate-500 truncate">${escHtml(s.ref)}</span>
                        </div>
                        <div class="font-bold text-judicial-900 text-xs mt-1.5">${escHtml(s.title)}</div>
                        <div class="text-xs text-slate-700 mt-1 whitespace-pre-line leading-relaxed max-h-28 overflow-y-auto custom-scroll">${escHtml(s.body)}</div>
                    </div>
                    <div class="flex justify-end gap-1.5 border-t pt-1.5">
                        ${s.jumpTactic ? `<button type="button" onclick="toggleModal('aiAcademyModal'); openTacticsModal(${s.jumpTactic})" class="bg-amber-600 text-white px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer">فتح الحلقة</button>` : ""}
                        <button type="button" onclick="p3CopyRagSource(${idx})" class="bg-judicial-900 text-white px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer">نسخ</button>
                        <button type="button" onclick="p3BasketRagSource(${idx})" class="bg-judicial-gold text-judicial-950 px-2 py-0.5 rounded text-[10px] font-extrabold cursor-pointer">+ للمسودة</button>
                    </div>
                </div>`).join("")}
            </div>
        </div>
    ` : `<div class="p-4 rounded-xl bg-slate-100 text-center text-xs text-slate-600">لم يُعثر على نص مطابق مباشرة في فهرس المنصة الحالي لهذه العبارة — جرب صياغة أقرب أو راجع الأقسام.</div>`;

    if (!sources.length) {
        ansBox.innerHTML = "";
        return;
    }

    ansBox.innerHTML = `<div class="p-4 rounded-xl border-2 border-judicial-gold bg-amber-50/40 text-xs font-bold text-judicial-900 animate-pulse">⏳ جاري صياغة الإجابة القضائية الموثّقة من المصادر المسترجعة أعلاه...</div>`;

    const contextBlock = sources.map((s, i) => `[مصدر ${i + 1}] العنوان: ${s.title}\nالسند: ${s.ref}\nالنص: ${s.body}`).join("\n\n---\n\n");

    const res = await callGeminiAI({
        task: "rag",
        systemInstruction: "أنت «المُـعَـاوِن الذكي» لمنصة أعضاء النيابة الإدارية المصرية. التزم بالقواعد الصارمة التالية:\n1) أجب باللغة العربية الفصحى القضائية الواضحة حصرياً من (المصادر المعتمدة المرفقة) أدناه.\n2) استشهد برقم المصدر بصيغة [مصدر 1] عقب كل حكم أو قاعدة تذكرها.\n3) لا تخترع أو تؤلف أي رقم مادة أو رقم طعن أو مبدأ غير وارد صراحةً في المصادر المرفقة؛ وإذا لم تغطِّ المصادر المرفقة جزئية من السؤال قل بوضوح: «لا يوجد نص صريح في المصادر المسترجعة بالمنصة حول هذه الجزئية».\n4) اختم الإجابة بخطوات عملية سريعة (1، 2، 3) قابلة للتطبيق الفوري بالتحقيق أو المذكرة.",
        prompt: `سؤال عضو النيابة:\n${cleanQ}\n\nالمصادر المعتمدة من منصة المُعاون:\n${contextBlock}`,
        temperature: 0.1
    });

    if (!res.ok) {
        ansBox.innerHTML = `
        <div class="p-3 rounded-xl border border-amber-300 bg-amber-50 text-xs space-y-1.5">
            <div class="font-bold text-amber-950">ℹ️ المصادر الرسمية المسترجعة معروضة بالأسفل فوراً — ولم تكتمل الصياغة التلخيصية بالذكاء الاصطناعي للسبب التالي:</div>
            <div class="text-slate-700">${escHtml(res.error)}</div>
            <button type="button" onclick="switchAiAcademyTab('audio_keys')" class="bg-judicial-900 text-judicial-gold px-3 py-1 rounded text-[11px] font-bold cursor-pointer">⚙️ ضبط المفتاح المجاني في 30 ثانية</button>
        </div>`;
        return;
    }

    window.__p3LastRagAnswer = res.text;
    ansBox.innerHTML = `
    <div class="p-4 rounded-xl border-2 border-judicial-gold bg-white shadow-sm space-y-2.5">
        <div class="flex flex-wrap justify-between items-center gap-2 border-b pb-2">
            <span class="font-extrabold text-xs text-judicial-900">✨ الإجابة القضائية الموثّقة بالمصادر ${res.cached ? '<span class="text-[10px] text-emerald-700">(فورية من الذاكرة)</span>' : ""}</span>
            <div class="flex gap-1.5">
                <button type="button" onclick="p3CopyLastRagAnswer()" class="bg-judicial-900 text-white px-2.5 py-1 rounded text-[10px] font-bold cursor-pointer">نسخ الإجابة</button>
                <button type="button" onclick="p3BasketLastRagAnswer()" class="bg-judicial-gold text-judicial-950 px-2.5 py-1 rounded text-[10px] font-extrabold cursor-pointer">+ للمسودة</button>
            </div>
        </div>
        <div class="font-serif text-sm leading-loose whitespace-pre-wrap text-slate-800">${escHtml(res.text)}</div>
    </div>`;
};

window.p3CopyRagSource = idx => { const s = lastRagSources[idx]; if (s) copyPlain(`${s.title}\n${s.formula || s.body}\n(${s.ref})`); };
window.p3BasketRagSource = idx => { const s = lastRagSources[idx]; if (s && window.addToBasket) window.addToBasket(s.title, `${s.formula || s.body}\n(${s.ref})`); };
window.p3CopyLastRagAnswer = () => copyPlain(window.__p3LastRagAnswer || "");
window.p3BasketLastRagAnswer = () => { if (window.__p3LastRagAnswer && window.addToBasket) window.addToBasket("إجابة المعاون الذكي", window.__p3LastRagAnswer); };

// ==========================================
// 2. حقائب التحقيق الجاهزة بالقطاع + مُخطط التحقيق الذكي بالـ AI
// ==========================================
function checklistPacks() {
    const list = (window.getPlatformDb && window.getPlatformDb().checklists) || [];
    const arr = v => Array.isArray(v) ? v : String(v || "").split("\n").map(x => x.trim()).filter(Boolean);
    if (!list.length) return INVESTIGATION_PACKS;
    return list.map(c => ({
        id: c.id, icon: "🎒", sector: c.sector || c.title, title: c.title,
        governingLaw: c.sector || "قوائم الفحص والتحقيق الأصلية بالمنصة",
        firstDayDocs: arr(c.docs), witnessQuestions: arr(c.witness_q),
        accusedQuestions: arr(c.accused_q), expectedDefenses: arr(c.defenses || c.tips),
        pitfallsAlert: arr(c.tips).join(" ") || "من قوائم الفحص والتحقيق الأصلية بالمنصة."
    }));
}
function renderPacksTabHtml() {
    const packs = checklistPacks();
    const pack = packs.find(p => p.id === selectedPackId) || packs[0];
    return `
    <div class="space-y-4">
        <div class="bg-slate-100 rounded-xl p-3 border space-y-2">
            <div class="font-extrabold text-xs text-judicial-900">🤖 مُخطط التحقيق الذكي لأي واقعة جديدة (بدون أسماء أشخاص):</div>
            <div class="flex flex-col sm:flex-row gap-2">
                <input type="text" id="p3CustomCasePlanInput" onkeydown="if(event.key==='Enter') p3GenerateAiInvestigationPlan()" placeholder="اكتب سطرين عن البلاغ (مثال: شكوى بصرف مستخلص مقاولات لترميم مدرسة قبل نهو الأعمال على الطبيعة)..." class="flex-1 border rounded-lg p-2 text-xs bg-white">
                <button type="button" onclick="p3GenerateAiInvestigationPlan()" class="bg-emerald-700 hover:bg-emerald-600 text-white font-bold px-4 py-2 rounded-lg text-xs shadow cursor-pointer whitespace-nowrap">✨ صمّم خطة التحقيق</button>
            </div>
            <div id="p3CustomCasePlanOutput"></div>
        </div>

        <div>
            <div class="font-bold text-xs text-judicial-900 mb-2">🎒 أو اختر حقيبة تحقيق نموذجية جاهزة (تعمل فوراً بدون إنترنت — مصممة خصيصاً لحديثي التعيين):</div>
            <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                ${packs.map(p => `
                    <button type="button" onclick="p3SelectPack('${p.id}')" class="p-2.5 rounded-xl border text-center cursor-pointer transition ${p.id === pack.id ? "bg-judicial-900 text-judicial-gold border-judicial-gold shadow font-extrabold" : "bg-white text-slate-700 hover:border-judicial-gold/60 font-bold"}">
                        <div class="text-xl mb-1">${p.icon}</div>
                        <div class="text-[11px] leading-tight">${escHtml(p.sector)}</div>
                    </button>
                `).join("")}
            </div>
        </div>

        <div class="bg-white rounded-2xl border-2 border-judicial-gold/70 p-4 space-y-3 shadow-sm">
            <div class="flex flex-wrap justify-between items-start gap-2 border-b pb-2.5">
                <div>
                    <h4 class="font-serif font-bold text-lg text-judicial-900">${pack.icon} ${escHtml(pack.title)}</h4>
                    <p class="text-[11px] text-slate-600 mt-0.5">⚖️ التشريع الحاكم: <b>${escHtml(pack.governingLaw)}</b></p>
                </div>
                <div class="flex gap-1.5">
                    <button type="button" onclick="p3CopyFullPack('${pack.id}')" class="bg-judicial-900 text-white px-3 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer">📋 نسخ الحقيبة</button>
                    <button type="button" onclick="p3BasketFullPack('${pack.id}')" class="bg-judicial-gold text-judicial-950 px-3 py-1.5 rounded-lg text-[11px] font-extrabold cursor-pointer">+ للمسودة</button>
                </div>
            </div>

            <div class="bg-red-50 border-r-4 border-red-600 p-2.5 rounded-lg text-xs text-red-950 leading-relaxed">
                <b>🚨 رادار المآخذ في هذا القطاع:</b> ${escHtml(pack.pitfallsAlert)}
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div class="border rounded-xl p-3 bg-slate-50 space-y-1.5">
                    <div class="font-extrabold text-judicial-900 border-b pb-1">1️⃣ المستندات المطلوب طلبها في أول قرار:</div>
                    <ul class="list-disc pr-4 space-y-1 leading-relaxed text-slate-800">${pack.firstDayDocs.map(d => `<li>${escHtml(d)}</li>`).join("")}</ul>
                </div>
                <div class="border rounded-xl p-3 bg-slate-50 space-y-1.5">
                    <div class="font-extrabold text-judicial-900 border-b pb-1">2️⃣ الأسئلة النموذجية للشاكي والفاحصين والشهود:</div>
                    <ul class="list-disc pr-4 space-y-1 leading-relaxed text-slate-800">${pack.witnessQuestions.map(q => `<li>${escHtml(q)}</li>`).join("")}</ul>
                </div>
                <div class="border rounded-xl p-3 bg-amber-50/50 space-y-1.5">
                    <div class="font-extrabold text-judicial-900 border-b pb-1">3️⃣ أسئلة مواجهة المتهم واستجوابه:</div>
                    <ul class="list-disc pr-4 space-y-1 leading-relaxed text-slate-800">${pack.accusedQuestions.map(q => `<li>${escHtml(q)}</li>`).join("")}</ul>
                </div>
                <div class="border rounded-xl p-3 bg-emerald-50/50 space-y-1.5">
                    <div class="font-extrabold text-emerald-950 border-b pb-1">4️⃣ أشهر دفوع المتهمين في هذا القطاع وكيفية حسمها:</div>
                    <ul class="list-disc pr-4 space-y-1 leading-relaxed text-slate-800">${pack.expectedDefenses.map(d => `<li>${escHtml(d)}</li>`).join("")}</ul>
                </div>
            </div>
        </div>
    </div>`;
}

window.p3SelectPack = function(id) {
    selectedPackId = id;
    renderAcademyModal();
};

function formatPackText(p) {
    return `${p.title}\nالتشريع الحاكم: ${p.governingLaw}\n\nأولاً - المستندات المطلوب طلبها:\n- ${p.firstDayDocs.join("\n- ")}\n\nثانياً - أسئلة الشهود والفاحصين:\n- ${p.witnessQuestions.join("\n- ")}\n\nثالثاً - أسئلة مواجهة المتهم:\n- ${p.accusedQuestions.join("\n- ")}\n\nرابعاً - الدفوع المتوقعة وحسمها:\n- ${p.expectedDefenses.join("\n- ")}\n\nتنبيه المآخذ:\n${p.pitfallsAlert}`;
}

window.p3CopyFullPack = id => { const p = checklistPacks().find(x => x.id === id); if (p) copyPlain(formatPackText(p), "✅ تم نسخ حقيبة التحقيق كاملة!"); };
window.p3BasketFullPack = id => { const p = checklistPacks().find(x => x.id === id); if (p && window.addToBasket) window.addToBasket(p.title, formatPackText(p)); };

window.p3GenerateAiInvestigationPlan = async function() {
    const raw = document.getElementById("p3CustomCasePlanInput")?.value.trim() || "";
    const out = document.getElementById("p3CustomCasePlanOutput");
    if (!raw || !out) return p3Toast("اكتب ملخص الواقعة أولاً (بدون أسماء).");

    const clean = scrubPII(raw);
    const sources = retrievePlatformSources(clean, 5);
    const srcText = sources.map((s, i) => `[${i + 1}] ${s.title} (${s.ref}): ${s.body}`).join("\n\n");

    out.innerHTML = `<div class="p-3 text-xs font-bold text-emerald-900 animate-pulse">⏳ جاري إعداد خطة التحقيق والأسئلة والمستندات طبقاً للتعليمات القضائية 2026...</div>`;

    const res = await callGeminiAI({
        task: "plan",
        systemInstruction: "أنت رئيس نيابة إدارية خبير تدرب معاون نيابة حديث التعيين على إعداد خطة تحقيق متكاملة طبقاً للتعليمات القضائية المعدلة بالقرارين 517 و518 لسنة 2026. استعن بالمصادر المرفقة من المنصة ولا تخترع أرقام طعون غير مؤكدة. أجب باختصار شديد وبنقاط عملية فقط دون مقدمات أو تكرار، بحد أقصى 600 كلمة، وبالترتيب الآتي في كل موضوع: أولاً طريقة كتابة محضر الاطلاع، ثانياً طريقة وخطة التحقيق، ثالثاً متى نكون انتهينا من التحقيق، رابعاً التصرف النهائي بناء على نتيجة التحقيق وحال العضو.",
        prompt: `ملخص البلاغ المطلوب التخطيط لتحقيقه:\n${clean}\n\nقواعد وحقائب المنصة ذات الصلة:\n${srcText}`,
        temperature: 0.25
    });

    if (!res.ok) {
        out.innerHTML = `<div class="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">${escHtml(res.error)}</div>`;
        return;
    }

    window.__p3LastPlan = res.text;
    out.innerHTML = `
    <div class="bg-white rounded-xl border-2 border-emerald-500 p-3 mt-2 space-y-2">
        <div class="flex justify-between items-center border-b pb-1.5">
            <span class="font-bold text-xs text-emerald-900">✅ خطة التحقيق المقترحة للواقعة:</span>
            <div class="flex gap-1.5">
                <button type="button" onclick="p3CopyLastPlan()" class="bg-judicial-900 text-white px-2.5 py-0.5 rounded text-[10px] font-bold cursor-pointer">نسخ</button>
                <button type="button" onclick="p3BasketLastPlan()" class="bg-judicial-gold text-judicial-950 px-2.5 py-0.5 rounded text-[10px] font-extrabold cursor-pointer">+ للمسودة</button>
            </div>
        </div>
        <div class="font-serif text-sm whitespace-pre-wrap leading-relaxed text-slate-800">${escHtml(res.text)}</div>
    </div>`;
};

window.p3CopyLastPlan = () => copyPlain(window.__p3LastPlan || "");
window.p3BasketLastPlan = () => { if (window.__p3LastPlan && window.addToBasket) window.addToBasket("خطة تحقيق مقترحة", window.__p3LastPlan); };

// ==========================================
// 3. دليل أول 30 يوماً في النيابة (لحديثي التعيين)
// ==========================================
function renderGuide30TabHtml() {
    return `
    <div class="space-y-4">
        <div class="bg-judicial-900 text-white rounded-xl p-3.5 border-r-4 border-judicial-gold text-xs leading-relaxed">
            <b class="text-judicial-gold text-sm">🎓 مرحباً بك في محراب النيابة الإدارية:</b> صُمم هذا الدليل المختصر ليضع بين يديك الصيغ القياسية لفتح المحضر والمواعيد الحاكمة وأشهر 10 مآخذ للتفتيش القضائي حتى تبدأ عملك بثقة وإتقان من اليوم الأول.
        </div>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
            ${FIRST_30_DAYS_GUIDE.map((card, cIdx) => `
            <div class="bg-white rounded-xl border border-slate-200 p-3.5 shadow-sm space-y-2.5">
                <div>
                    <h4 class="font-bold text-sm text-judicial-900">${card.icon} ${escHtml(card.title)}</h4>
                    <p class="text-[11px] text-slate-500">${escHtml(card.subtitle)}</p>
                </div>
                <div class="space-y-2">
                    ${card.blocks.map((b, bIdx) => `
                    <div class="border rounded-lg p-2.5 bg-slate-50 space-y-1.5">
                        <div class="flex justify-between items-center gap-2">
                            <span class="font-bold text-xs text-judicial-900">${escHtml(b.label)}</span>
                            ${b.copyable ? `<button type="button" onclick="p3CopyGuideBlock(${cIdx}, ${bIdx})" class="bg-judicial-900 text-judicial-gold px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer">نسخ الصيغة</button>` : ""}
                        </div>
                        <div class="font-serif text-xs whitespace-pre-line leading-relaxed text-slate-800">${escHtml(b.text)}</div>
                    </div>`).join("")}
                </div>
            </div>`).join("")}
        </div>
    </div>`;
}

window.p3CopyGuideBlock = function(cIdx, bIdx) {
    const b = FIRST_30_DAYS_GUIDE[cIdx]?.blocks?.[bIdx];
    if (b) copyPlain(b.text, "✅ تم نسخ الصيغة الرسمية!");
};

// ==========================================
// 4. مُحاكي جلسة التحقيق التدريبي (سيناريوهات فورية + محاكاة حية بالذكاء الاصطناعي)
// ==========================================
function renderSimulatorTabHtml() {
    const sc = SIMULATOR_SCENARIOS[selectedSimIndex] || SIMULATOR_SCENARIOS[0];
    return `
    <div class="space-y-4">
        <div class="flex flex-wrap gap-1.5">
            ${SIMULATOR_SCENARIOS.map((s, idx) => `
                <button type="button" onclick="p3SelectSimScenario(${idx})" class="px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${idx === selectedSimIndex ? "bg-judicial-900 text-judicial-gold border-judicial-gold" : "bg-white text-slate-700"}">موقف ${idx + 1}</button>
            `).join("")}
        </div>

        <div class="bg-white rounded-2xl border-2 border-judicial-gold p-4 space-y-3 shadow-sm">
            <div class="flex justify-between items-center border-b pb-2">
                <h4 class="font-bold text-sm text-judicial-900">🎭 ${escHtml(sc.title)}</h4>
                <span class="bg-amber-100 text-amber-900 text-[10px] font-bold px-2 py-0.5 rounded">تطبيق عملي — حلقة ${sc.episodeNum}</span>
            </div>
            <div class="bg-slate-50 border rounded-xl p-3 font-serif text-base leading-relaxed text-slate-900">${escHtml(sc.situation)}</div>
            <div class="font-bold text-xs text-judicial-900">اختر الإجراء القضائي الصحيح:</div>
            <div class="space-y-2">
                ${sc.choices.map((ch, cIdx) => `
                    <button type="button" onclick="p3AnswerSimChoice(${cIdx})" class="w-full text-right p-3 rounded-xl border hover:border-judicial-gold bg-white text-xs font-bold text-slate-800 cursor-pointer transition flex items-start gap-2">
                        <span class="bg-judicial-900 text-judicial-gold w-5 h-5 rounded-full inline-flex items-center justify-center shrink-0 text-[11px]">${cIdx + 1}</span>
                        <span class="leading-relaxed">${escHtml(ch.label)}</span>
                    </button>
                `).join("")}
            </div>
            <div id="p3SimFeedbackBox"></div>
        </div>

        <!-- وضع المحاكاة المفتوحة بالذكاء الاصطناعي -->
        <div class="bg-slate-100 rounded-2xl border p-4 space-y-2.5">
            <div class="flex flex-wrap justify-between items-center gap-2">
                <div>
                    <h4 class="font-extrabold text-xs text-judicial-900">🤖 اختبار المحاكاة الحية بالذكاء الاصطناعي (توليد موقف جديد وتقييم قرارك كتابةً):</h4>
                    <p class="text-[11px] text-slate-600">يمثّل الذكاء الاصطناعي دور متهم أو محامٍ يتمسك بدفع مفاجئ بالجلسة، وتكتب أنت السؤال أو القرار الذي ستتخذه ليقيّمه طبقاً للتعليمات القضائية.</p>
                </div>
                <button type="button" onclick="p3StartLiveAiSim()" class="bg-judicial-900 text-judicial-gold px-3.5 py-2 rounded-xl text-xs font-extrabold shadow cursor-pointer">🎲 ولّد موقفاً تدريبياً حياً</button>
            </div>
            <div id="p3LiveAiSimBox"></div>
        </div>
    </div>`;
}

window.p3SelectSimScenario = function(idx) {
    selectedSimIndex = idx;
    renderAcademyModal();
};

window.p3AnswerSimChoice = function(cIdx) {
    const sc = SIMULATOR_SCENARIOS[selectedSimIndex];
    const ch = sc?.choices?.[cIdx];
    const box = document.getElementById("p3SimFeedbackBox");
    if (!ch || !box) return;

    box.innerHTML = `
    <div class="p-3.5 rounded-xl border-2 ${ch.correct ? "border-emerald-600 bg-emerald-50" : "border-red-500 bg-red-50"} space-y-2 text-xs">
        <div class="font-bold leading-relaxed ${ch.correct ? "text-emerald-950" : "text-red-950"}">${escHtml(ch.feedback)}</div>
        ${ch.correct ? `
            <div class="bg-white border rounded-lg p-2.5 font-serif text-sm whitespace-pre-line">${escHtml(sc.canonicalFormula)}</div>
            <div class="flex gap-2">
                <button type="button" onclick="p3CopySimFormula()" class="bg-judicial-900 text-judicial-gold px-3 py-1 rounded text-[11px] font-bold cursor-pointer">📋 نسخ الصيغة المعتمدة</button>
                <button type="button" onclick="toggleModal('aiAcademyModal'); openTacticsModal(${sc.episodeNum})" class="bg-amber-700 text-white px-3 py-1 rounded text-[11px] font-bold cursor-pointer">📖 قراءة الحلقة ${sc.episodeNum} كاملة</button>
            </div>
        ` : ""}
    </div>`;
};

window.p3CopySimFormula = () => {
    const sc = SIMULATOR_SCENARIOS[selectedSimIndex];
    if (sc) copyPlain(sc.canonicalFormula, "✅ تم نسخ الصيغة المعتمدة!");
};

window.p3StartLiveAiSim = async function() {
    const box = document.getElementById("p3LiveAiSimBox");
    if (!box) return;
    const seed = SIMULATOR_SCENARIOS[Math.floor(Math.random() * SIMULATOR_SCENARIOS.length)];
    const related = retrievePlatformSources(seed.title, 3);
    const ruleRef = related.map(r => `${r.title}: ${r.body}`).join("\n");

    box.innerHTML = `<div class="p-3 text-xs font-bold text-judicial-900 animate-pulse">⏳ جاري تجهيز موقف جلسة تحقيق واقعي...</div>`;
    const res = await callGeminiAI({
        task: "simulate",
        systemInstruction: "أنت مدرب قضائي بالنيابة الإدارية. صغ موقفاً تدريبياً قصيراً (4 أسطر) بلسان متهم أو وكيله في جلسة تحقيق يثير دفعاً أو حيلة إجرائية مستوحاة من القاعدة المرفقة، دون كشف الحل. اختم بسؤال: «أنت المحقق الآن — ماذا ستثبت بالمحضر وما القرار الذي ستتخذه؟».",
        prompt: `القاعدة المرجعية للموقف:\n${ruleRef}`,
        temperature: 0.55
    });

    if (!res.ok) {
        box.innerHTML = `<div class="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">${escHtml(res.error)}</div>`;
        return;
    }

    liveSimChallenge = { challenge: res.text, ruleRef };
    box.innerHTML = `
    <div class="bg-white rounded-xl border p-3 space-y-2.5 text-xs">
        <div class="font-serif text-sm leading-relaxed whitespace-pre-wrap text-judicial-900 bg-amber-50/60 p-2.5 rounded-lg border border-amber-200">${escHtml(res.text)}</div>
        <textarea id="p3LiveSimUserReply" rows="3" placeholder="اكتب هنا السؤال الذي ستوجهه أو الملحوظة/القرار الذي ستثبته بالمحضر..." class="w-full border rounded-lg p-2 font-serif text-sm"></textarea>
        <button type="button" onclick="p3EvaluateLiveAiSim()" class="bg-emerald-700 hover:bg-emerald-600 text-white font-bold px-4 py-1.5 rounded-lg cursor-pointer">⚖️ قيّم تصرفي الإجرائي</button>
        <div id="p3LiveSimEvalOut"></div>
    </div>`;
};

window.p3EvaluateLiveAiSim = async function() {
    const reply = document.getElementById("p3LiveSimUserReply")?.value.trim() || "";
    const out = document.getElementById("p3LiveSimEvalOut");
    if (!reply || !out || !liveSimChallenge) return p3Toast("اكتب تصرفك الإجرائي أولاً.");

    out.innerHTML = `<div class="p-2 text-xs font-bold text-emerald-800 animate-pulse">⏳ جاري تقييم إجرائك في ضوء التعليمات القضائية...</div>`;
    const res = await callGeminiAI({
        task: "simulate",
        systemInstruction: "أنت مستشار مفتش قضائي ودود يدرب معاون نيابة جديد. قيّم تصرفه الإجرائي في ضوء القاعدة المرجعية المرفقة فقط: اذكر ما أصاب فيه، وما فاته إن وجد، ثم اكتب له الصيغة القضائية النموذجية للإثبات بالمحضر.",
        prompt: `الموقف:\n${liveSimChallenge.challenge}\n\nتصرف عضو النيابة المتدرب:\n${scrubPII(reply)}\n\nالقاعدة المرجعية المعتمدة:\n${liveSimChallenge.ruleRef}`,
        temperature: 0.2
    });

    out.innerHTML = res.ok
        ? `<div class="p-3 rounded-xl bg-emerald-50 border border-emerald-300 font-serif text-sm whitespace-pre-wrap leading-relaxed">${escHtml(res.text)}</div>`
        : `<div class="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">${escHtml(res.error)}</div>`;
};

// ==========================================
// 5. تفريغ وفهرسة المحاضرات الصوتية والكتب + إعدادات المفتاح المجاني (BYOK)
// ==========================================
function renderAudioAndKeysTabHtml() {
    const savedKey = getPersonalGeminiKey();
    const masked = savedKey ? `${savedKey.slice(0, 6)}••••••••${savedKey.slice(-4)}` : "";

    return `
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
        <!-- أداة تفريغ الصوتيات وتلخيص الكتب الدورية -->
        <div class="bg-white rounded-2xl border p-4 space-y-3 shadow-sm">
            <h4 class="font-extrabold text-sm text-judicial-900">🎧 تفريغ وفهرسة المحاضرات الصوتية وتلخيص الكتب بالـ AI</h4>
            <p class="text-[11px] text-slate-600 leading-relaxed">حوّل ملفاً صوتياً (MP3 / M4A / WAV / OGG) إلى تفريغ نصي مفهرس بالدقيقة والثانية + ملخص تنفيذي في 5 نقاط ليُحفظ في المكتبة ويظهر في البحث لكل الأعضاء بدون استهلاك متكرر.</p>
            <div class="border-2 border-dashed border-slate-300 rounded-xl p-3 bg-slate-50 space-y-2">
                <label class="font-bold block">1) اختر ملفاً صوتياً قصيراً (أو اتركه فارغاً والصق نص كتاب/محاضرة بالأسفل):</label>
                <input type="file" accept="audio/*" onchange="p3HandleAudioFile(event)" class="w-full text-xs">
                <div id="p3AudioFileInfo" class="text-[11px] text-emerald-800 font-bold">${pendingAudioName ? `الملف المجهز: ${escHtml(pendingAudioName)}` : ""}</div>
            </div>
            <div>
                <label class="font-bold block mb-1">2) أو الصق نص كتاب دوري / حكم طويل لاستخراج فهرس وملخص تنفيذي:</label>
                <textarea id="p3RawLectureText" rows="4" placeholder="الصق نص الكتاب الدوري أو نقاط المحاضرة هنا..." class="w-full border rounded-lg p-2"></textarea>
            </div>
            <div class="flex flex-wrap gap-2">
                <button type="button" onclick="p3RunAudioOrTextIndexing()" class="bg-judicial-900 hover:bg-judicial-800 text-judicial-gold font-extrabold px-4 py-2 rounded-xl shadow cursor-pointer">✨ بدء التفريغ والفهرسة الذكية</button>
                <button type="button" id="p3SendToLibEditorBtn" onclick="p3SendTranscriptToLibraryEditor()" class="hidden bg-emerald-700 text-white font-bold px-3 py-2 rounded-xl cursor-pointer">📥 إرسال لمحرر المكتبة</button>
            </div>
            <div id="p3TranscriptOutput" class="space-y-2"></div>
        </div>

        <!-- إعدادات التكلفة الصفرية والمفتاح المجاني الشخصي (BYOK) -->
        <div class="bg-white rounded-2xl border-2 border-judicial-gold/70 p-4 space-y-3 shadow-sm">
            <div class="flex justify-between items-center border-b pb-2">
                <h4 class="font-extrabold text-sm text-judicial-900">🔑 حالة الذكاء الاصطناعي المجاني (تكلفة 0 جنيه)</h4>
                <span id="p3ServerAiStatusBadge" class="bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full text-[10px] font-bold">جاري الفحص...</span>
            </div>
            <div class="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-[11px] leading-relaxed text-emerald-950">
                <b>لماذا هذا النظام مجاني 100% للأبد؟</b><br>
                • يعمل الموقع افتراضياً بالمفتاح المجاني العام للمنصة على Vercel.<br>
                • وإذا اكتملت حصة المنصة اليومية (أو أردت تفريغ ملفات صوتية كبيرة مباشرة)، يمكنك وضع <b>مفتاح Gemini المجاني الشخصي</b> من حساب جوجل العادي بدون فيزا أو بطاقة بنكية، ويُحفظ <b>على جهازك أنت فقط</b> ولا يُرسل لـ Firebase أبداً.
            </div>

            <div class="space-y-1.5">
                <label class="font-bold block">مفتاح Gemini الشخصي المجاني (اختياري — يُحفظ في متصفحك فقط):</label>
                <div class="flex gap-2">
                    <input type="password" id="p3PersonalKeyInput" placeholder="AIzaSy..." value="${escHtml(savedKey)}" class="flex-1 border rounded-lg p-2 font-mono text-xs">
                    <button type="button" onclick="p3SavePersonalKey()" class="bg-judicial-900 text-judicial-gold font-bold px-3.5 py-2 rounded-lg cursor-pointer">حفظ بجهازي</button>
                    ${savedKey ? `<button type="button" onclick="p3ClearPersonalKey()" class="bg-red-50 text-red-700 border border-red-200 font-bold px-2.5 py-2 rounded-lg cursor-pointer">مسح</button>` : ""}
                </div>
                <div class="text-[11px] text-slate-500">
                    ${savedKey ? `✅ مفتاحك الشخصي مفعّل محلياً (${escHtml(masked)})` : "لا يوجد مفتاح شخصي محفوظ — يُستخدم مفتاح المنصة العام عند توفره."}
                    · استخدامك اليوم من هذا الجهاز: <b>${getDailyUsageCount()}</b> طلب.
                </div>
            </div>

            <div class="border rounded-xl p-3 bg-slate-50 space-y-1.5 text-[11px] leading-relaxed">
                <div class="font-bold text-judicial-900">📌 كيف تحصل على مفتاح مجاني في 30 ثانية (بدون بطاقة بنكية)؟</div>
                <ol class="list-decimal pr-4 space-y-1 text-slate-700">
                    <li>افتح موقع <b>Google AI Studio</b> الرسمي (<code>aistudio.google.com/apikey</code>) بحساب جوجل.</li>
                    <li>اضغط <b>Create API Key</b> في الطبقة المجانية (Free Tier — بدون ربط بطاقة دفع).</li>
                    <li>انسخ المفتاح الذي يبدأ بـ <code>AIza</code> والصقه في الخانة أعلاه (أو في إعدادات Vercel باسم <code>GEMINI_API_KEY</code> ليعمل لكل زوار الموقع تلقائياً).</li>
                </ol>
            </div>
        </div>
    </div>`;
}

async function refreshServerBadge() {
    const badge = document.getElementById("p3ServerAiStatusBadge");
    if (!badge) return;
    const st = await checkServerAIStatus(true);
    const hasPersonal = Boolean(getPersonalGeminiKey());
    if (st.configured) {
        badge.className = "bg-emerald-100 text-emerald-900 border border-emerald-300 px-2.5 py-0.5 rounded-full text-[10px] font-bold";
        badge.textContent = "● مفتاح المنصة العام متصل";
    } else if (hasPersonal) {
        badge.className = "bg-amber-100 text-amber-900 border border-amber-300 px-2.5 py-0.5 rounded-full text-[10px] font-bold";
        badge.textContent = "● يعمل بمفتاحك الشخصي المحلي";
    } else {
        badge.className = "bg-slate-200 text-slate-700 px-2.5 py-0.5 rounded-full text-[10px] font-bold";
        badge.textContent = "○ بانتظار ضبط المفتاح المجاني";
    }
}

window.p3SavePersonalKey = function() {
    const val = document.getElementById("p3PersonalKeyInput")?.value.trim() || "";
    if (val && !val.startsWith("AIza")) {
        return p3Toast("⚠️ مفتاح Google AI Studio يبدأ عادةً بـ AIza — تأكد من نسخه بشكل صحيح.");
    }
    setPersonalGeminiKey(val);
    renderAcademyModal();
    p3Toast(val ? "✅ حُفظ المفتاح في متصفحك فقط." : "تم مسح المفتاح الشخصي.");
};

window.p3ClearPersonalKey = function() {
    setPersonalGeminiKey("");
    renderAcademyModal();
    p3Toast("🗑️ تم مسح المفتاح الشخصي من المتصفح.");
};

window.p3HandleAudioFile = function(ev) {
    const file = ev.target?.files?.[0];
    const info = document.getElementById("p3AudioFileInfo");
    if (!file) {
        pendingAudioBase64 = null;
        pendingAudioMime = null;
        pendingAudioName = "";
        return;
    }
    const hasPersonal = Boolean(getPersonalGeminiKey());
    const maxBytes = hasPersonal ? 14 * 1024 * 1024 : 3 * 1024 * 1024;
    if (file.size > maxBytes) {
        ev.target.value = "";
        pendingAudioBase64 = null;
        if (info) {
            info.textContent = hasPersonal
                ? "⚠️ حجم الملف أكبر من 14MB — يرجى ضغط الصوت أو تقسيمه لجزأين."
                : "⚠️ حجم الملف أكبر من 3MB على بوابة السيرفر المجانية — ضع مفتاحك المجاني الشخصي على اليسار لرفع ملفات حتى 14MB مباشرة، أو اضغط الملف.";
        }
        return;
    }
    const reader = new FileReader();
    reader.onload = () => {
        const res = String(reader.result || "");
        pendingAudioBase64 = res.split(",")[1] || null;
        pendingAudioMime = file.type || "audio/mp3";
        pendingAudioName = `${file.name} (${(file.size / (1024 * 1024)).toFixed(1)} MB)`;
        if (info) info.textContent = `✅ جاهز للتفريغ: ${pendingAudioName}`;
    };
    reader.readAsDataURL(file);
};

window.p3RunAudioOrTextIndexing = async function() {
    const rawText = document.getElementById("p3RawLectureText")?.value.trim() || "";
    const out = document.getElementById("p3TranscriptOutput");
    if (!out) return;
    if (!pendingAudioBase64 && !rawText) {
        return p3Toast("اختر ملفاً صوتياً أو الصق نص الكتاب/المحاضرة أولاً.");
    }

    out.innerHTML = `<div class="p-3 rounded-xl bg-amber-50 border border-judicial-gold text-xs font-bold text-judicial-900 animate-pulse">⏳ جاري التفريغ والفهرسة الزمنية واستخراج الملخص التنفيذي عبر Gemini...</div>`;

    const isAudio = Boolean(pendingAudioBase64);
    const res = await callGeminiAI({
        task: isAudio ? "transcribe" : "summarize",
        mediaBase64: isAudio ? pendingAudioBase64 : null,
        mediaMimeType: isAudio ? pendingAudioMime : null,
        systemInstruction: "أنت مفهرس علمي قضائي بالمكتب الفني للنيابة الإدارية. أعد JSON فقط بالحقلين التاليين:\n{\"summary\":\"ملخص تنفيذي مركز في 3 إلى 5 نقاط لأهم المبادئ العملية\",\"transcript\":\"الفهرس الزمني والتفريغ النصي المنظم بصيغة 00:00 عنوان الفقرة ثم النص الكامل الدقيق\"}",
        prompt: isAudio
            ? `فرّغ هذه المحاضرة الصوتية القانونية بدقة باللغة العربية الفصحى مع وضع طوابع زمنية (MM:SS) لبداية كل محور، واستخرج ملخصاً تنفيذياً. ${rawText ? "ملاحظات إضافية: " + rawText : ""}`
            : `لخّص وفهرس النص القانوني التالي في JSON (summary و transcript مفهرس بالفقرات الرئيسية):\n\n${scrubPII(rawText)}`,
        jsonMode: true,
        temperature: 0.15
    });

    if (!res.ok) {
        out.innerHTML = `<div class="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">${escHtml(res.error)}</div>`;
        return;
    }

    let summary = "", transcript = res.text;
    try {
        const parsed = JSON.parse(res.text.replace(/^```json\s*/i, "").replace(/```$/i, "").trim());
        summary = parsed.summary || "";
        transcript = parsed.transcript || res.text;
    } catch { /* fallback raw */ }

    window.__p3LastIndexed = { summary, transcript };
    if (!document.getElementById("itemEditorModal")?.classList.contains("hidden")) {
        document.getElementById("p3SendToLibEditorBtn")?.classList.remove("hidden");
    }

    out.innerHTML = `
    <div class="border-2 border-emerald-500 rounded-xl p-3 bg-emerald-50/40 space-y-2">
        ${summary ? `<div><div class="font-bold text-xs text-emerald-950">📌 الملخص التنفيذي:</div><div class="bg-white border rounded p-2 font-serif text-xs whitespace-pre-wrap">${escHtml(summary)}</div></div>` : ""}
        <div>
            <div class="flex justify-between items-center mb-1">
                <span class="font-bold text-xs text-judicial-900">📝 التفريغ والفهرس الجاهز للمكتبة:</span>
                <button type="button" onclick="p3CopyLastTranscript()" class="bg-judicial-900 text-judicial-gold px-2.5 py-0.5 rounded text-[10px] font-bold cursor-pointer">نسخ التفريغ</button>
            </div>
            <div class="bg-white border rounded p-2 font-serif text-xs whitespace-pre-wrap max-h-48 overflow-y-auto custom-scroll">${escHtml(transcript)}</div>
        </div>
        <button type="button" onclick="p3SendTranscriptToLibraryEditor()" class="bg-emerald-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer w-full">📥 إدراج الملخص والتفريغ في محرر المكتبة مباشرة</button>
    </div>`;
};

window.p3CopyLastTranscript = () => {
    const d = window.__p3LastIndexed;
    if (d) copyPlain(`${d.summary ? "الملخص:\n" + d.summary + "\n\n" : ""}${d.transcript}`);
};

window.p3SendTranscriptToLibraryEditor = function() {
    const d = window.__p3LastIndexed;
    if (!d) return;
    const editorModal = document.getElementById("itemEditorModal");
    if (editorModal?.classList.contains("hidden") && typeof window.openItemEditor === "function") {
        window.openItemEditor("library");
    }
    const descEl = document.getElementById("ed_desc");
    const trEl = document.getElementById("ed_transcript");
    if (descEl && d.summary && !descEl.value.trim()) descEl.value = d.summary;
    if (trEl) trEl.value = d.transcript;
    document.getElementById("aiAcademyModal")?.classList.add("hidden");
    p3Toast("✅ أُدرج الملخص والتفريغ في نافذة إضافة الكتاب/المحاضرة!");
};

window.askAiFromGlobalSearch = function() {
    const q = document.getElementById("globalSearch")?.value.trim() || "";
    window.openAiAcademyModal("rag", q);
};

// تهيئة منظومة المرحلة الثالثة عند تحميل الصفحة
window.addEventListener("DOMContentLoaded", () => {
    initMemoOrganizer();
});
