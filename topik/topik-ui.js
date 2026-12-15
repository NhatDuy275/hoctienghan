// TOPIK I — giao diện người học (hash route: #/topik, #/topik/general, #/topik/cluster, #/topik/c/L01, #/topik/do, #/topik/result, #/topik/history)
import { CLUSTERS, CLUSTER_BY_ID, SEC, TOTAL_Q, clusterRange, cidsForScope, SCOPE_LABEL, validateQuestion, planGeneral, clusterStat, byCluster, shuffle, grade, mergeUser, emptyUser, fmtTime, fmtDT } from "./topik-core.js";
import * as store from "./topik-store.js";
import { esc, renderBlocks, hydrate, toggleAudio, seekAudio, resetAudio } from "./topik-render.js";
import * as adminMod from "./topik-admin.js";

let ctx, S = emptyUser(), IDX = {}, idxReady = false, idxLoading = false, idxErr = "", idxAt = 0;
let user = null, syncMsg = "", authMode = "", authErr = "", session = null, result = null, scope = "all", clock = null, shown = false;

export function initTopik(c) {
  ctx = c; store.initStore(c.firebaseOptions);
  S = store.loadLocal();
  const cached = store.readIndexCache(); if (cached) { IDX = cached; idxReady = true; }
  store.onUser(u => { user = u; if (u) syncUser(); else syncMsg = ""; softRefresh(); });
  adminMod.initAdmin(c, store);
  window.addEventListener("beforeunload", e => { if (session) { e.preventDefault(); e.returnValue = ""; } });
  return {
    render, leave: () => { stopClock(); resetAudio(); },
    adminView: adminMod.adminView, adminClick: adminMod.adminClick, adminSubmit: adminMod.adminSubmit, adminChange: adminMod.adminChange, adminReset: adminMod.adminReset
  };
}

const toast = msg => { const t = document.createElement("div"); t.className = "tk-toast"; t.textContent = msg; document.body.append(t); setTimeout(() => t.remove(), 2400); };
const stopClock = () => { if (clock) clearInterval(clock); clock = null; };
const softRefresh = () => { if (shown && /^\/topik(\/(general|cluster|history|c\/\w+))?$/.test(ctx.path())) render(); };

// ---------- Chỉ mục (1 tài liệu nhỏ) ----------
async function refreshIndex() {
  if (idxLoading || Date.now() - idxAt < 30000) return;
  idxLoading = true;
  try {
    const next = await store.loadIndex(); idxErr = ""; idxAt = Date.now();
    const changed = JSON.stringify(next) !== JSON.stringify(IDX) || !idxReady;
    IDX = next; idxReady = true; if (changed) softRefresh();
  } catch (e) { idxErr = e?.message || String(e); if (!idxReady) softRefresh(); }
  idxLoading = false;
}

// ---------- Đồng bộ tài khoản ----------
async function syncUser() {
  const u = user; if (!u) return;
  try {
    syncMsg = "Đang đồng bộ…";
    if (S.uid && S.uid !== u.uid) S = emptyUser();     // đổi tài khoản trên cùng thiết bị: không trộn dữ liệu
    const cloud = await store.cloudPull(u.uid);
    const m = mergeUser(S, cloud), have = new Set(cloud.history.map(h => h.id));
    S = { ...m, uid: u.uid }; store.saveLocal(S);
    await store.cloudPushAll(u.uid, m, m.history.filter(h => !have.has(h.id)));
    syncMsg = "Đã đồng bộ " + new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
  } catch (e) { syncMsg = "Chưa đồng bộ được: " + (e?.code === "permission-denied" ? "cần cập nhật firestore.rules" : e?.message || e); }
  softRefresh();
}

// ---------- Thống kê, Reset ----------
const stats = () => { const h = S.history; return { n: h.length, avg: h.length ? Math.round(h.reduce((a, x) => a + x.score / (x.maxScore || 1), 0) / h.length * 100) : 0 }; };
async function doReset() {
  if (!confirm("Reset lịch sử và trạng thái đã làm?\n\nBạn sẽ làm lại được mọi đề/cụm. Ngân hàng đề của quản trị viên KHÔNG bị ảnh hưởng.")) return;
  S = { done: { general: {}, cluster: {} }, history: [], resetAt: Date.now(), uid: S.uid }; store.saveLocal(S);
  if (user) { try { await store.cloudReset(user.uid, S.resetAt); syncMsg = "Đã reset và đồng bộ"; } catch (e) { alert("Đã reset trên máy này nhưng chưa xoá được trên Firebase: " + (e?.message || e)); } }
  toast("Đã reset"); render();
}

// ---------- Khung chung ----------
const notice = () => idxErr && !Object.keys(IDX).length ? `<div class="notice" style="margin-bottom:16px">Không tải được danh sách đề: <b>${esc(idxErr)}</b>${/permission/i.test(idxErr) ? " — quản trị viên cần cập nhật <code>firestore.rules</code>." : ""}</div>` : "";
const loading = () => !idxReady ? `<div class="card skeleton" aria-busy="true"></div>` : "";
const back = (href, label) => `<div class="toolbar"><a class="button ghost" href="#${href}">← ${label}</a></div>`;

function accountCard() {
  if (user) return `<div class="card tk-acc"><div class="row"><b>☁ ${esc(user.email)}</b><span class="chip">${esc(syncMsg || "Đã đăng nhập")}</span><button class="button sm ghost" data-tk="logout" style="margin-left:auto">Đăng xuất</button></div><p class="lead" style="margin:.5em 0 0">Lịch sử và trạng thái đã làm được đồng bộ giữa các thiết bị.</p></div>`;
  const form = authMode ? `<form data-tkform="auth" class="tk-authf"><label class="field"><span>Email</span><input name="email" type="email" required autocomplete="email"></label>${authMode === "reset" ? "" : `<label class="field"><span>Mật khẩu${authMode === "register" ? " (≥ 6 ký tự)" : ""}</span><input name="pw" type="password" minlength="6" required autocomplete="${authMode === "login" ? "current-password" : "new-password"}"></label>`}${authErr ? `<p class="fb wrong">${esc(authErr)}</p>` : ""}<div class="row"><button class="button">${{ login: "Đăng nhập", register: "Tạo tài khoản", reset: "Gửi email đặt lại" }[authMode]}</button><button type="button" class="button ghost" data-tk="auth-cancel">Huỷ</button>${authMode === "login" ? `<button type="button" class="button sm ghost" data-tk="auth-reset">Quên mật khẩu</button>` : ""}</div></form>`
    : `<div class="row"><button class="button sm" data-tk="auth-login">Đăng nhập</button><button class="button sm secondary" data-tk="auth-register">Tạo tài khoản</button></div>`;
  return `<div class="card tk-acc"><h3>☁ Đồng bộ giữa các thiết bị</h3><p class="lead" style="margin:.2em 0 12px">Đăng nhập để lưu lịch sử lên Firebase. Không đăng nhập vẫn luyện bình thường — dữ liệu chỉ lưu trên máy này.</p>${form}</div>`;
}
const resetBtn = () => `<button class="button ghost danger sm" data-tk="reset">↺ Reset lịch sử &amp; trạng thái</button>`;

// ---------- Trang: chọn hình thức ----------
function pageHome() {
  const st = stats();
  const total = Object.keys(IDX).length;
  ctx.shell(`<div class="eyebrow">TOPIK I · Tiếng Hàn</div><h1>Luyện thi TOPIK I</h1><p class="lead">Chọn hình thức luyện thi trước khi bắt đầu.</p>${notice()}${loading()}
  <div class="grid tk-modes"><a class="card exam-subject tk-mode" href="#/topik/general"><span class="tk-letter">A</span><h2>Luyện thi tổng hợp</h2><p class="lead">Hệ thống tự random mỗi cụm một đề chưa làm, ghép thành bài thi đúng cấu trúc Câu 1–70.</p><span class="chip">Nghe + Đọc hiểu</span></a>
  <a class="card exam-subject tk-mode" href="#/topik/cluster"><span class="tk-letter b">B</span><h2>Luyện thi theo cụm</h2><p class="lead">Chọn từng cụm câu hỏi (${CLUSTERS.length} cụm). Hệ thống random một đề chưa làm cho cụm đó.</p><span class="chip">${total ? total + " bộ cụm có sẵn" : "Chưa có đề"}</span></a></div>
  <div class="section-head"><h2>Tiến độ của bạn</h2></div><div class="grid"><div class="card"><div class="eyebrow">Lượt làm bài</div><h2>${st.n}</h2></div><div class="card"><div class="eyebrow">Điểm trung bình</div><h2>${st.avg}%</h2></div></div>
  <div class="row" style="margin:16px 0"><a class="button ghost" href="#/topik/history">Lịch sử làm bài</a>${resetBtn()}</div>${accountCard()}`);
  bind();
}

// ---------- Trang: luyện tổng hợp ----------
function pageGeneral() {
  const cids = cidsForScope(scope), plan = planGeneral(IDX, S.done.general, cids), bad = plan.missing.length + plan.exhausted.length;
  const chips = ["all", "L", "R"].map(k => `<label class="opt"><input type="radio" name="tkscope" value="${k}" ${scope === k ? "checked" : ""}><span>${SCOPE_LABEL[k]}</span></label>`).join("");
  const list = (arr, why) => arr.length ? `<p class="notice" style="margin-top:10px"><b>${why}</b><br>${arr.map(id => `${clusterRange(CLUSTER_BY_ID[id])} · ${esc(CLUSTER_BY_ID[id].title)}`).join("<br>")}</p>` : "";
  ctx.shell(`${back("/topik", "Hình thức luyện thi")}<div class="eyebrow">A · Luyện thi tổng hợp</div><h1>Bài thi ngẫu nhiên</h1><p class="lead">Mỗi cụm được lấy ngẫu nhiên từ một đề bạn chưa làm trong chế độ này. Mã đề không được hiển thị.</p>${notice()}${loading()}
  <div class="card"><div class="eyebrow">Phạm vi</div><div class="row qgroup" id="tkscope">${chips}</div>
  ${idxReady ? (bad ? `${list(plan.missing, "Chưa có đề cho:")}${list(plan.exhausted, "Đã làm hết đề — bấm Reset để làm lại:")}` : `<p class="notice" style="margin-top:10px">Sẵn sàng: ${plan.picks.length} cụm · ${cids.reduce((n, id) => n + CLUSTER_BY_ID[id].n, 0)} câu.</p>`) : ""}
  <div class="row" style="margin-top:16px">${!bad && plan.picks.length ? `<button class="button" data-tk="start-general">Bắt đầu →</button>` : ""}${bad && plan.picks.length ? `<button class="button secondary" data-tk="start-general-partial">Làm với các cụm hiện có (${plan.picks.length}/${cids.length} cụm)</button>` : ""}${resetBtn()}</div></div>`);
  bind();
}

// ---------- Trang: các cụm ----------
function clusterCard(c) {
  const st = clusterStat(IDX, S.done.cluster, c.id), state = !st.total ? "none" : st.done === 0 ? "todo" : st.free === 0 ? "all" : "some";
  const label = { none: "Chưa có đề", todo: "Chưa làm", some: `Đã làm ${st.done}/${st.total}`, all: `Đã làm hết ${st.total}/${st.total}` }[state];
  const btn = !st.total ? `<button class="button" disabled>Chưa có đề</button>` : st.free === 0 ? `<button class="button" disabled title="Reset để làm lại">Đã làm hết</button>` : `<button class="button" data-tk="practice" data-c="${c.id}">Luyện tập</button>`;
  return `<article class="card tk-cl ${c.sec}"><div class="row"><span class="tk-sec ${c.sec}">${SEC[c.sec].label}</span><span class="chip">${clusterRange(c)}</span><span class="tk-st ${state}">${state === "all" || state === "some" ? "✓ " : ""}${label}</span></div><h3>${esc(c.title)}</h3><p class="meta" style="margin:0">${c.n} câu${st.total ? ` · ${st.total} đề có sẵn` : ""}</p><div class="row" style="margin-top:auto">${btn}<button class="button ghost" data-tk="share" data-c="${c.id}">Chia sẻ</button></div></article>`;
}
function pageClusters() {
  const sec = k => `<div class="section-head"><h2><span class="tk-sec ${k}">${SEC[k].label}</span> ${SEC[k].name} · Câu ${SEC[k].from}–${SEC[k].to}</h2></div><div class="grid tk-grid">${CLUSTERS.filter(c => c.sec === k).map(clusterCard).join("")}</div>`;
  ctx.shell(`${back("/topik", "Hình thức luyện thi")}<div class="eyebrow">B · Luyện thi theo cụm</div><h1>Chọn cụm câu hỏi</h1><p class="lead">Mỗi lần bấm Luyện tập, hệ thống chọn ngẫu nhiên một đề chưa làm của cụm đó.</p>${notice()}${loading()}${idxReady ? sec("L") + sec("R") : ""}<div class="row" style="margin-top:24px">${resetBtn()}<a class="button ghost" href="#/topik/history">Lịch sử</a></div>`);
  bind();
}
function pageClusterOne(cid) {
  const c = CLUSTER_BY_ID[cid]; if (!c) return pageClusters();
  ctx.shell(`${back("/topik/cluster", "Các cụm")}${notice()}${loading()}${idxReady ? `<div class="grid">${clusterCard(c)}</div>` : ""}`);
  bind();
}

// ---------- Bắt đầu làm bài ----------
function buildSession(kind, label, picks, extra = {}) {
  const blocks = picks.map(p => ({ cid: p.cid, set: p.set })).sort((a, b) => CLUSTERS.findIndex(c => c.id === a.cid) - CLUSTERS.findIndex(c => c.id === b.cid));
  const qlist = [];
  for (const b of blocks) {
    const c = CLUSTER_BY_ID[b.cid];
    b.set.qs = (b.set.qs || []).filter(q => q.no >= c.from && q.no <= c.to && !validateQuestion(q, b.set).length).sort((a, b2) => a.no - b2.no);
    for (const q of b.set.qs) qlist.push({ no: q.no, sec: c.sec, cid: c.id, answer: q.answer, points: q.points });
  }
  if (!qlist.length) throw new Error("Đề không có câu hỏi hợp lệ.");
  return { kind, label, blocks, qlist, answers: {}, t0: Date.now(), ...extra };
}
async function startGeneral(partial, btn) {
  const cids = cidsForScope(scope), plan = planGeneral(IDX, S.done.general, cids);
  if (!plan.picks.length || ((plan.missing.length || plan.exhausted.length) && !partial)) return;
  btn.disabled = true; btn.textContent = "Đang tải đề…";
  try {
    const sets = await Promise.all(plan.picks.map(p => store.fetchSet(p.setId).catch(() => null)));
    const ok = plan.picks.map((p, i) => sets[i] ? { cid: p.cid, set: sets[i] } : null).filter(Boolean);
    if (!ok.length || (ok.length < plan.picks.length && !partial)) { idxAt = 0; refreshIndex(); throw new Error("Đề vừa được cập nhật. Hãy bấm Bắt đầu lại."); }
    session = buildSession("general", scope === "all" ? "Tổng hợp · Toàn bộ" : "Tổng hợp · " + SEC[scope].name, ok, { scope: partial ? "partial" : scope });
    location.hash = "#/topik/do";
  } catch (e) { alert(e?.message || e); render(); }
}
async function startCluster(cid, btn) {
  const c = CLUSTER_BY_ID[cid], free = shuffle((byCluster(IDX)[cid] || []).filter(s => !S.done.cluster[s]));
  if (!free.length) return alert("Cụm này đã làm hết các đề. Bấm Reset để làm lại.");
  btn.disabled = true; btn.textContent = "Đang tải đề…";
  try {
    let set = null;
    for (const id of free.slice(0, 4)) { set = await store.fetchSet(id).catch(() => null); if (set) break; }
    if (!set) { idxAt = 0; refreshIndex(); throw new Error("Chưa tải được đề. Hãy kiểm tra mạng và thử lại."); }
    session = buildSession("cluster", `Theo cụm · ${clusterRange(c)} · ${c.title}`, [{ cid, set }], { cid });
    location.hash = "#/topik/do";
  } catch (e) { alert(e?.message || e); render(); }
}

// ---------- Trang làm bài (tất cả câu trên một trang) ----------
const answered = () => session.qlist.filter(q => session.answers[q.no]).length;
function updateProgress() {
  const n = answered(), t = session.qlist.length;
  const bar = document.querySelector("#tk-bar"); if (bar) bar.style.width = n / t * 100 + "%";
  const cnt = document.querySelector("#tk-count"); if (cnt) cnt.textContent = `Đã làm ${n}/${t} câu`;
  document.querySelectorAll(".tk-dot").forEach(d => d.classList.toggle("done", !!session.answers[d.dataset.no]));
}
function pageDo() {
  if (!session) return location.hash = "#/topik";
  const z = session, t = z.qlist.length;
  ctx.shell(`<div class="tk-sticky"><div class="row" style="justify-content:space-between;flex-wrap:nowrap"><button class="button sm ghost" data-tk="exit">✕ Thoát</button><span class="chip" id="tk-count"></span><span class="chip" id="tk-clock">0:00</span><button class="button sm" data-tk="submit">Nộp bài</button></div><div class="bar tk-bar"><i id="tk-bar" style="width:0"></i></div><div class="tk-dots">${z.qlist.map(q => `<button type="button" class="tk-dot" data-tk="goto" data-no="${q.no}" aria-label="Tới câu ${q.no}">${q.no}</button>`).join("")}</div></div>
  <div class="eyebrow">${esc(z.label)}</div>${renderBlocks(z.blocks, "do", z.answers)}<div class="row" style="justify-content:center;margin:28px 0"><button class="button" data-tk="submit">Nộp bài (${t} câu)</button></div>`);
  document.querySelector(".shell")?.classList.add("tk-doing");
  bind(); hydrate(ctx.app); updateProgress();
  const tick = () => { const el = document.querySelector("#tk-clock"); if (el) el.textContent = "⏱ " + fmtTime((Date.now() - z.t0) / 1000); };
  tick(); clock = setInterval(tick, 1000);
}
function submit() {
  const z = session, n = answered(), t = z.qlist.length;
  if (!confirm(n < t ? `Bạn còn ${t - n} câu chưa trả lời.\nNộp bài ngay bây giờ?` : `Bạn đã trả lời đủ ${t} câu.\nNộp bài?`)) return;
  const g = grade(z.qlist, z.answers), now = Date.now(), seconds = Math.round((now - z.t0) / 1000), mode = z.kind === "general" ? "general" : "cluster";
  const entry = { id: now + "-" + Math.random().toString(36).slice(2, 7), at: now, mode: z.kind, label: z.label, total: g.total, correct: g.correct, wrong: g.wrong, blank: g.blank, score: g.score, maxScore: g.maxScore, seconds };
  const doneUpd = {}; z.blocks.forEach(b => { S.done[mode][b.set.id] = now; doneUpd[b.set.id] = now; });
  S.history.unshift(entry); S.history = S.history.slice(0, 200); store.saveLocal(S);
  if (user) store.cloudPushResult(user.uid, entry, { [mode]: doneUpd }).then(() => { syncMsg = "Đã đồng bộ"; }).catch(e => { syncMsg = "Chưa đồng bộ kết quả: " + (e?.message || e); });
  result = { z, g, entry }; session = null; stopClock(); resetAudio(); location.hash = "#/topik/result";
}
function pageResult() {
  if (!result) return location.hash = "#/topik/history";
  const { z, g, entry } = result, pct = g.maxScore ? Math.round(g.score / g.maxScore * 100) : 0;
  const secs = ["L", "R"].filter(k => g.sec[k]?.total).map(k => `<div class="card"><div class="eyebrow">${SEC[k].label}</div><h2>${g.sec[k].score}/${g.sec[k].max}</h2><small>${g.sec[k].correct}/${g.sec[k].total} câu đúng</small></div>`).join("");
  ctx.shell(`<div class="card empty tk-result"><div class="eyebrow">${esc(z.label)}</div><h1>${g.score}<small>/${g.maxScore} điểm</small></h1><p class="lead">${pct}% · Thời gian ${fmtTime(entry.seconds)}</p><div class="tk-stats"><span class="chip ok">✓ Đúng ${g.correct}</span><span class="chip bad">✗ Sai ${g.wrong}${g.blank ? ` (gồm ${g.blank} bỏ trống)` : ""}</span><span class="chip">Tổng ${g.total} câu</span></div>
  <div class="row" style="justify-content:center;margin-top:16px">${z.kind === "general" ? `<a class="button" href="#/topik/general">Luyện tiếp</a>` : `<a class="button" href="#/topik/c/${z.cid}">Luyện tiếp cụm này</a>`}<a class="button ghost" href="#/topik${z.kind === "general" ? "" : "/cluster"}">Về danh sách</a><a class="button ghost" href="#/topik/history">Lịch sử</a></div></div>${z.kind === "general" ? `<div class="grid" style="margin-top:16px">${secs}</div>` : ""}<div class="section-head"><h2>Đáp án chi tiết</h2></div>${renderBlocks(z.blocks, "review", z.answers)}`);
  bind(); hydrate(ctx.app);
}

// ---------- Lịch sử ----------
function pageHistory() {
  const st = stats();
  ctx.shell(`${back("/topik", "Hình thức luyện thi")}<div class="eyebrow">TOPIK I</div><h1>Lịch sử làm bài</h1><div class="grid"><div class="card"><div class="eyebrow">Lượt làm bài</div><h2>${st.n}</h2></div><div class="card"><div class="eyebrow">Điểm trung bình</div><h2>${st.avg}%</h2></div></div><div class="row" style="margin:16px 0">${resetBtn()}</div>
  ${S.history.map(h => `<div class="item"><div><strong>${esc(h.label)}</strong><br><small>${fmtDT(h.at)} · ${h.mode === "general" ? "Tổng hợp" : "Theo cụm"} · ${fmtTime(h.seconds)}</small><br><small>${h.total} câu · đúng ${h.correct} · sai ${h.wrong}${h.blank ? ` (bỏ trống ${h.blank})` : ""}</small></div><span class="chip">${h.score}/${h.maxScore} điểm</span></div>`).join("") || `<div class="card empty">Chưa có lượt làm bài nào.</div>`}<div style="margin-top:20px">${accountCard()}</div>`);
  bind();
}

// ---------- Sự kiện ----------
function bind() {
  const app = ctx.app;
  app.onclick = async e => {
    const b = e.target.closest("[data-tk]"); if (!b) return;
    const a = b.dataset.tk;
    switch (a) {
      case "aplay": return toggleAudio(b.closest(".tk-aud"));
      case "choose": { if (!session) return; const no = +b.dataset.no, v = +b.dataset.v; if (session.answers[no] === v) delete session.answers[no]; else session.answers[no] = v;
        b.closest(".tk-choices").querySelectorAll(".tk-ch").forEach(x => { const on = session.answers[no] === +x.dataset.v; x.classList.toggle("sel", on); x.setAttribute("aria-pressed", on); }); return updateProgress(); }
      case "goto": return document.querySelector("#q-" + b.dataset.no)?.scrollIntoView({ behavior: "smooth", block: "start" });
      case "submit": return submit();
      case "exit": if (confirm("Thoát bài thi? Tiến độ hiện tại sẽ bị xoá và đề này vẫn được tính là chưa làm.")) { session = null; stopClock(); resetAudio(); location.hash = "#/topik"; } return;
      case "practice": return startCluster(b.dataset.c, b);
      case "start-general": return startGeneral(false, b);
      case "start-general-partial": return startGeneral(true, b);
      case "share": { const url = location.href.split("#")[0] + "#/topik/c/" + b.dataset.c, c = CLUSTER_BY_ID[b.dataset.c], text = `Luyện TOPIK I · ${clusterRange(c)} · ${c.title}`;
        if (navigator.share) { try { await navigator.share({ title: text, text, url }); } catch {} } else { try { await navigator.clipboard.writeText(url); toast("Đã sao chép liên kết"); } catch { prompt("Sao chép liên kết:", url); } } return; }
      case "reset": return doReset();
      case "auth-login": case "auth-register": case "auth-reset": authMode = a.slice(5); authErr = ""; return render();
      case "auth-cancel": authMode = ""; authErr = ""; return render();
      case "logout": await store.signOutUser(); return;
    }
  };
  app.onchange = e => { if (e.target.name === "tkscope") { scope = e.target.value; pageGeneral(); } };
  app.oninput = e => { if (e.target.classList?.contains("tk-aseek")) seekAudio(e.target); };
  app.onsubmit = async e => {
    e.preventDefault(); if (e.target.dataset.tkform !== "auth") return;
    const d = Object.fromEntries(new FormData(e.target)), em = String(d.email || "").trim();
    try {
      authErr = "";
      if (authMode === "login") await store.signIn(em, d.pw);
      else if (authMode === "register") await store.signUp(em, d.pw);
      else { await store.resetPassword(em); alert("Đã gửi email đặt lại mật khẩu (nếu tài khoản tồn tại)."); }
      authMode = "";
    } catch (err) { authErr = store.authErrorText(err); }
    render();
  };
}

// ---------- Định tuyến ----------
export function render() {
  const p = ctx.path(); shown = true; stopClock(); resetAudio();
  if (p === "/topik/do") return pageDo();
  if (p === "/topik/result") return pageResult();
  refreshIndex();
  let m;
  if (p === "/topik/general") return pageGeneral();
  if (p === "/topik/cluster") return pageClusters();
  if ((m = p.match(/^\/topik\/c\/(\w+)$/))) return pageClusterOne(m[1]);
  if (p === "/topik/history") return pageHistory();
  pageHome();
}
