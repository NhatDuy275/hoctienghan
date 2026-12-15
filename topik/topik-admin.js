// TOPIK I — quản trị (tab "TOPIK I" trong #/admin). Dùng `db` của app chính (đã đăng nhập quản trị).
// Dữ liệu: topikExams/{examId} (mã đề, trạng thái) · topikSets/{examId_cid} (một cụm: nội dung chung + các câu)
//          topikMeta/index (chỉ mục các cụm đã xuất bản) · topikAssets/{id}[/chunks/{n}] (hình, MP3)
import { collection, doc, getDocs, setDoc, deleteDoc, query, where, writeBatch, deleteField } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { CLUSTERS, CLUSTER_BY_ID, SEC, clusterRange, nums, blankQ, isQFilled, validateQuestion, setStatus, cleanQuestion, assetRefs } from "./topik-core.js";
import { esc, imgTag, renderBlocks, hydrate } from "./topik-render.js";

let ctx, st, A = fresh(), testAud = null;
function fresh() { return { loaded: false, loading: false, err: "", exams: [], examId: null, examLoaded: null, examLoading: false, sets: {}, audio: [], edit: null }; }
export const initAdmin = (c, store) => { ctx = c; st = store; };
export const adminReset = () => { A = fresh(); };

const db = () => ctx.db, exam = () => A.exams.find(e => e.id === A.examId);
const idxRef = () => doc(db(), "topikMeta", "index");
const run = async fn => { try { await fn(); } catch (e) { alert(e?.code === "permission-denied" ? "Firestore từ chối quyền ghi. Hãy dán firestore.rules mới (thư mục dự án) vào Firebase Console → Rules." : e?.message || String(e)); } ctx.rerender(); };
const after = () => setTimeout(() => hydrate(ctx.app), 0);
const kb = n => (n / 1024 < 1024 ? Math.round(n / 1024) + " KB" : (n / 1048576).toFixed(1) + " MB");

async function loadExams() {
  A.loading = true;
  try { const s = await getDocs(collection(db(), "topikExams")); A.exams = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.order || 0) - (b.order || 0)); A.err = ""; }
  catch (e) { A.err = e?.code === "permission-denied" ? "Chưa có quyền đọc bộ sưu tập topikExams — hãy cập nhật firestore.rules." : e?.message || String(e); }
  A.loaded = true; A.loading = false; ctx.rerender();
}
async function loadExam(id) {
  A.examLoading = true;
  try {
    const [s, au] = await Promise.all([getDocs(query(collection(db(), "topikSets"), where("examId", "==", id))), st.listAudio(db(), id)]);
    A.sets = {}; s.docs.forEach(d => { A.sets[d.data().cluster] = { ...d.data(), id: d.id }; }); A.audio = au; A.examLoaded = id;
  } catch (e) { alert(e?.message || e); A.examId = null; }
  A.examLoading = false; ctx.rerender();
}

// ================= Danh sách đề =================
function examList() {
  const rows = A.exams.map(e => {
    const ok = Object.values(e.counts || {}).filter(x => x.ok).length, part = Object.keys(e.counts || {}).length - ok;
    return `<div class="item"><div><strong>${esc(e.title)}</strong> <span class="chip">${e.isPublished ? "Đã xuất bản" : "Bản nháp"}</span><br><small>${ok}/${CLUSTERS.length} cụm hoàn chỉnh${part ? ` · ${part} cụm nháp` : ""}</small></div><div class="row">${ctx.btn("tk-open", "Nhập câu hỏi", `data-id="${e.id}"`)}${ctx.btn("tk-del-exam", "Xoá", `data-id="${e.id}"`, "ghost danger")}</div></div>`;
  }).join("") || `<div class="card empty">Chưa có đề TOPIK I nào. Thêm mã đề để bắt đầu nhập câu hỏi.</div>`;
  return `<div class="section-head"><h2>Đề TOPIK I (${A.exams.length})</h2></div>${rows}
  <div class="card" style="margin-top:16px"><h3>Thêm đề mới</h3><form data-form="tk-newexam" class="row"><input name="title" placeholder="Mã đề (vd: Đề 91, TOPIK 2023-04)" required maxlength="60" style="flex:1;min-width:200px"><button class="button sm">+ Thêm đề</button></form><p class="notice" style="margin-top:12px">Mã đề chỉ hiển thị cho quản trị viên; người học không thấy mã đề. Đề mới là bản nháp cho tới khi bạn bấm <b>Xuất bản</b>.</p></div>
  <div class="card" style="margin-top:16px"><h3>Bảo trì</h3><p class="lead" style="margin:.2em 0 10px">Nếu danh sách cụm của người học lệch với thực tế (hiếm gặp), dựng lại chỉ mục từ các cụm đã xuất bản.</p>${ctx.btn("tk-rebuild", "Dựng lại chỉ mục", "", "ghost")}</div>`;
}

// ================= Trình soạn một đề =================
function usage(id) { return Object.values(A.sets).filter(s => assetRefs(s).has(id)).length; }
function examEditor() {
  const e = exam(); if (!e) { A.examId = null; return examList(); }
  if (A.examLoaded !== A.examId) { if (!A.examLoading) loadExam(A.examId); return `<div class="card skeleton"></div>`; }
  const card = c => {
    const s = A.sets[c.id], t = s ? setStatus(c, s) : null;
    const chip = !s ? "Chưa nhập" : t.complete ? `✓ Hoàn chỉnh ${t.total}/${t.total}` : `Nháp ${t.filled}/${t.total}`;
    return `<div class="item"><div><span class="chip">${clusterRange(c)}</span> <strong>${esc(c.title)}</strong><br><small>${chip}${s && e.isPublished && !s.isPublished ? " · chưa hiển thị cho người học" : ""}</small></div><div class="row">${ctx.btn("tk-edit-set", s ? "Sửa" : "Nhập", `data-c="${c.id}"`)}${s ? ctx.btn("tk-del-set", "Xoá cụm", `data-c="${c.id}"`, "ghost danger") : ""}</div></div>`;
  };
  const lib = A.audio.map(a => `<div class="item"><div><strong>🎧 ${esc(a.name)}</strong><br><small>${kb(a.size)} · dùng ở ${usage(a.id)} cụm</small></div><div class="row">${ctx.btn("tk-audtest", "Nghe thử", `data-id="${a.id}"`, "ghost")}${ctx.btn("tk-delaud", "Xoá", `data-id="${a.id}"`, "ghost danger")}</div></div>`).join("") || `<p class="lead">Chưa có tệp MP3.</p>`;
  return `${ctx.btn("tk-back", "← Danh sách đề", "", "ghost")}<div class="section-head"><h2>${esc(e.title)} <span class="chip">${e.isPublished ? "Đã xuất bản" : "Bản nháp"}</span></h2><div class="row">${ctx.btn("tk-rename", "Đổi mã đề", "", "ghost")}${e.isPublished ? ctx.btn("tk-unpublish", "Gỡ xuất bản", "", "secondary") : ctx.btn("tk-publish", "Xuất bản")}</div></div>
  <p class="notice">Chỉ các cụm <b>hoàn chỉnh</b> (đủ số câu theo cấu trúc TOPIK I, mỗi câu có 4 đáp án, đáp án đúng và điểm) mới hiển thị cho người học khi đề được xuất bản.</p>
  <div class="card" style="margin-top:16px"><h3>Thư viện âm thanh MP3 của đề</h3><p class="lead" style="margin:.2em 0 10px">Tải MP3 một lần, rồi gắn cho cụm hoặc từng câu. Một tệp có thể dùng chung cho nhiều câu. Tối đa ${st.MAX_AUDIO / 1048576} MB/tệp.</p>${lib}<div class="row" style="margin-top:10px"><label class="button sm">+ Tải lên MP3<input id="tk-up-lib" type="file" accept=".mp3,audio/mpeg" hidden></label><span id="tk-prog" class="lead"></span></div></div>
  ${["L", "R"].map(k => `<div class="section-head"><h2><span class="tk-sec ${k}">${SEC[k].label}</span> Câu ${SEC[k].from}–${SEC[k].to}</h2></div>${CLUSTERS.filter(c => c.sec === k).map(card).join("")}`).join("")}`;
}

// ================= Trình soạn một cụm =================
const audOpts = sel => `<option value="">— Không có —</option>` + A.audio.map(a => `<option value="${esc(a.id)}" ${a.id === sel ? "selected" : ""}>${esc(a.name)} (${kb(a.size)})</option>`).join("");
const imgField = (label, id, spec, inputId) => `<div class="tk-imgf"><span class="lead">${label}</span>${id ? imgTag(id, "tk-img tk-thumb") + ctx.btn("tk-rmimg", "Xoá hình", `data-t="${spec}"`, "ghost danger") : ""}<label class="button sm ghost">${id ? "Đổi hình" : "+ Thêm hình"}<input id="${inputId}" type="file" accept="image/*" hidden></label></div>`;
function qForm(q, set) {
  const p = `q${q.no}_`, errs = isQFilled(q) ? validateQuestion(q, set) : [];
  return `<details class="card tk-qe" open><summary>Câu ${q.no} ${!isQFilled(q) ? '<span class="chip">Chưa nhập</span>' : errs.length ? '<span class="chip danger">Thiếu dữ liệu</span>' : '<span class="chip">✓</span>'}</summary>
  ${errs.length ? `<p class="notice">${errs.map(esc).join("; ")}</p>` : ""}
  <label class="field"><span>Nội dung câu hỏi</span><textarea name="${p}text" rows="2">${esc(q.text)}</textarea></label>
  ${imgField("Hình của câu hỏi", q.image, `q:${q.no}`, `tk-img-q-${q.no}`)}
  <div class="row" style="margin:8px 0"><label class="field" style="flex:1;min-width:200px;margin:0"><span>Âm thanh riêng của câu (không bắt buộc)</span><select name="${p}audio">${audOpts(q.audioId)}</select></label><label class="button sm ghost">+ Tải MP3<input id="tk-up-qaud-${q.no}" type="file" accept=".mp3,audio/mpeg" hidden></label></div>
  <div class="tk-cgrid">${[0, 1, 2, 3].map(k => `<div class="tk-ce"><label class="field"><span>Đáp án ${k + 1}</span><input name="${p}c${k + 1}" value="${esc(q.choices[k])}"></label>${imgField("Hình đáp án", q.choiceImgs[k], `c:${q.no}:${k}`, `tk-img-c-${q.no}-${k}`)}</div>`).join("")}</div>
  <div class="row"><label class="field" style="margin:0"><span>Đáp án đúng</span><select name="${p}ans"><option value="0">— chọn —</option>${[1, 2, 3, 4].map(v => `<option value="${v}" ${q.answer === v ? "selected" : ""}>${v}</option>`).join("")}</select></label><label class="field" style="margin:0"><span>Điểm</span><input name="${p}pts" type="number" min="0.5" max="100" step="0.5" value="${esc(q.points)}" style="width:100px"></label></div>
  <label class="field" style="margin-top:10px"><span>Giải thích (không bắt buộc)</span><textarea name="${p}exp" rows="2">${esc(q.explanation)}</textarea></label>
  <div class="row">${ctx.btn("tk-clearq", "Xoá nội dung câu này", `data-no="${q.no}"`, "ghost danger")}</div></details>`;
}
function setEditor() {
  const E = A.edit, c = CLUSTER_BY_ID[E.cid], d = E.data, e = exam();
  const prev = E.preview ? `<div class="card" style="margin-top:16px;border-color:var(--primary)"><div class="eyebrow">Xem trước (giao diện người học)</div>${renderBlocks([{ cid: c.id, set: { ...d, qs: d.qs.filter(isQFilled).map(cleanQuestion) } }], "preview")}</div>` : "";
  return `${ctx.btn("tk-set-cancel", "← Quay lại đề", "", "ghost")}<div class="section-head"><h2><span class="tk-sec ${c.sec}">${SEC[c.sec].label}</span> ${clusterRange(c)} · ${esc(c.title)}</h2><span class="chip">${esc(e?.title || "")}</span></div>
  ${E.msg ? `<div class="notice" style="margin-bottom:12px">${E.msg}</div>` : ""}
  <form data-form="tk-set" id="tk-setform"><div class="card"><h3>Nội dung chung của cụm (không bắt buộc)</h3><p class="lead" style="margin:.2em 0 10px">Đoạn văn, hình, thông báo hoặc âm thanh dùng chung — chỉ hiển thị một lần phía trên các câu hỏi.</p>
  <label class="field"><span>Yêu cầu / hướng dẫn (vd: ※ [63~64] 다음 글을 읽고 물음에 답하십시오.)</span><textarea name="instruction" rows="2">${esc(d.instruction)}</textarea></label>
  <label class="field"><span>Đoạn văn / thông báo / hội thoại chung</span><textarea name="passage" rows="5">${esc(d.passage)}</textarea></label>
  ${imgField("Hình chung", d.image, "set", "tk-img-set")}
  <div class="row" style="margin-top:8px"><label class="field" style="flex:1;min-width:200px;margin:0"><span>Âm thanh chung của cụm</span><select name="audio">${audOpts(d.audioId)}</select></label><label class="button sm ghost">+ Tải MP3<input id="tk-up-setaud" type="file" accept=".mp3,audio/mpeg" hidden></label></div><span id="tk-prog" class="lead"></span></div>
  <div class="section-head"><h2>Các câu hỏi (${d.qs.filter(isQFilled).length}/${c.n})</h2></div>${d.qs.map(q => qForm(q, d)).join("")}
  <div class="row" style="margin:16px 0"><button class="button">Lưu cụm</button>${ctx.btn("tk-preview", E.preview ? "Ẩn xem trước" : "Xem trước", "", "secondary")}${ctx.btn("tk-set-cancel", "Huỷ", "", "ghost")}</div></form>${prev}
  <p class="notice">“Lưu cụm” luôn lưu được (kể cả chưa đủ câu = lưu nháp). Cụm chỉ hiển thị cho người học khi đủ ${c.n} câu hợp lệ và đề đã xuất bản.</p>`;
}
function openSet(cid) {
  const c = CLUSTER_BY_ID[cid], s = A.sets[cid], byNo = new Map((s?.qs || []).map(q => [q.no, q]));
  A.edit = { cid, preview: false, msg: "", newImgs: [], data: { instruction: s?.instruction || "", passage: s?.passage || "", image: s?.image || null, audioId: s?.audioId || null,
    qs: nums(c).map(no => { const q = byNo.get(no); return q ? { ...blankQ(no), ...q, choices: [...q.choices], choiceImgs: [...(q.choiceImgs || [null, null, null, null])] } : blankQ(no); }) } };
}
// Đọc giá trị trên form vào state (gọi trước mọi thao tác làm vẽ lại).
function collect() {
  const f = document.querySelector("#tk-setform"); if (!f || !A.edit) return;
  const g = n => f.elements[n], d = A.edit.data;
  d.instruction = g("instruction").value; d.passage = g("passage").value; d.audioId = g("audio").value || null;
  for (const q of d.qs) {
    const p = `q${q.no}_`; if (!g(p + "text")) continue;
    q.text = g(p + "text").value; q.audioId = g(p + "audio").value || null;
    q.choices = [1, 2, 3, 4].map(k => g(p + "c" + k).value);
    q.answer = +g(p + "ans").value || 0; const pt = parseFloat(g(p + "pts").value); q.points = Number.isFinite(pt) ? pt : 0; q.explanation = g(p + "exp").value;
  }
}
const qOf = no => A.edit.data.qs.find(q => q.no === no);
function setImg(spec, id) {
  const E = A.edit.data, [t, no, k] = spec.split(":");
  if (t === "set") E.image = id; else if (t === "q") qOf(+no).image = id; else qOf(+no).choiceImgs[+k] = id;
}
const isImg = id => id && id[0] === "i";
async function dropImages(ids, keepElsewhere) { for (const id of ids) if (isImg(id) && !keepElsewhere.has(id)) await st.deleteAsset(db(), id).catch(() => {}); }
const othersRefs = cid => { const s = new Set(); for (const [k, v] of Object.entries(A.sets)) if (k !== cid) assetRefs(v).forEach(x => s.add(x)); return s; };

async function saveSet() {
  collect();
  const { cid, data } = A.edit, c = CLUSTER_BY_ID[cid], ex = exam();
  const set = { instruction: data.instruction.trim(), passage: data.passage.trim(), image: data.image || null, audioId: data.audioId || null, qs: data.qs.filter(isQFilled).map(cleanQuestion) };
  if (!set.qs.length && !set.instruction && !set.passage && !set.image && !set.audioId) throw Error("Cụm đang trống. Hãy nhập ít nhất một câu hỏi.");
  const t = setStatus(c, set), id = `${A.examId}_${cid}`, pub = !!ex.isPublished && t.complete, now = Date.now();
  const full = { ...set, examId: A.examId, cluster: cid, complete: t.complete, isPublished: pub, updatedAt: now };
  const b = writeBatch(db());
  b.set(doc(db(), "topikSets", id), full);
  b.set(doc(db(), "topikExams", A.examId), { counts: { [cid]: { n: t.filled, ok: t.complete } }, updatedAt: now }, { merge: true });
  if (ex.isPublished) b.set(idxRef(), { sets: { [id]: pub ? cid : deleteField() } }, { merge: true });
  await b.commit();
  const old = A.sets[cid] ? assetRefs(A.sets[cid]) : new Set(), nu = assetRefs(full), keep = othersRefs(cid);
  nu.forEach(x => keep.add(x));
  A.sets[cid] = { ...full, id }; ex.counts = { ...(ex.counts || {}), [cid]: { n: t.filled, ok: t.complete } };
  await dropImages([...old, ...A.edit.newImgs], keep);
  A.edit.newImgs = [];
  A.edit.msg = t.complete ? `✓ Đã lưu — cụm hoàn chỉnh${ex.isPublished ? " và đang hiển thị cho người học" : " (sẽ hiển thị khi đề được xuất bản)"}.` : `Đã lưu bản nháp (${t.filled}/${t.total} câu). Còn thiếu:<br>${t.errors.map(esc).join("<br>")}`;
}

// ================= Xuất bản / xoá =================
async function setPublished(on) {
  const ex = exam(), sets = Object.values(A.sets);
  if (on) {
    const ok = sets.filter(s => s.complete);
    if (!ok.length) throw Error("Đề chưa có cụm nào hoàn chỉnh. Hãy nhập đủ câu cho ít nhất một cụm.");
    if (ok.length < sets.length && !confirm(`${sets.length - ok.length} cụm chưa hoàn chỉnh sẽ KHÔNG hiển thị cho người học. Vẫn xuất bản?`)) return;
  } else if (!confirm("Gỡ xuất bản: toàn bộ cụm của đề này sẽ biến mất khỏi danh sách của người học. Tiếp tục?")) return;
  const b = writeBatch(db()), map = {};
  b.set(doc(db(), "topikExams", ex.id), { isPublished: on, updatedAt: Date.now() }, { merge: true });
  for (const s of sets) { const p = on && !!s.complete; b.set(doc(db(), "topikSets", s.id), { isPublished: p }, { merge: true }); map[s.id] = p ? s.cluster : deleteField(); }
  if (sets.length) b.set(idxRef(), { sets: map }, { merge: true });
  await b.commit();
  ex.isPublished = on; sets.forEach(s => { s.isPublished = on && !!s.complete; });
}
async function deleteSet(cid) {
  const ex = exam(), s = A.sets[cid]; if (!s) return;
  if (!confirm(`Xoá toàn bộ nội dung ${clusterRange(CLUSTER_BY_ID[cid])} của đề "${ex.title}"?`)) return;
  const b = writeBatch(db());
  b.delete(doc(db(), "topikSets", s.id));
  b.set(doc(db(), "topikExams", ex.id), { counts: { [cid]: deleteField() } }, { merge: true });
  b.set(idxRef(), { sets: { [s.id]: deleteField() } }, { merge: true });
  await b.commit();
  const gone = assetRefs(s); delete A.sets[cid]; if (ex.counts) delete ex.counts[cid];
  await dropImages([...gone], othersRefs(cid));
}
async function deleteExam(id) {
  const ex = A.exams.find(e => e.id === id);
  if (!confirm(`Xoá đề "${ex.title}" cùng mọi cụm, hình và MP3 của đề này? Không thể hoàn tác.`)) return;
  const sets = await getDocs(query(collection(db(), "topikSets"), where("examId", "==", id)));
  const map = {}; sets.docs.forEach(d => { map[d.id] = deleteField(); });
  for (let i = 0; i < sets.docs.length; i += 400) { const b = writeBatch(db()); sets.docs.slice(i, i + 400).forEach(d => b.delete(d.ref)); await b.commit(); }
  if (sets.size) await setDoc(idxRef(), { sets: map }, { merge: true });
  for (const aid of await st.listExamAssetIds(db(), id)) await st.deleteAsset(db(), aid).catch(() => {});
  await deleteDoc(doc(db(), "topikExams", id));
  A.exams = A.exams.filter(e => e.id !== id);
}
async function rebuildIndex() {
  const s = await getDocs(query(collection(db(), "topikSets"), where("isPublished", "==", true))), sets = {};
  s.docs.forEach(d => { sets[d.id] = d.data().cluster; });
  await setDoc(idxRef(), { sets, v: Date.now() });
  alert(`Đã dựng lại chỉ mục: ${s.size} cụm đang xuất bản.`);
}
async function uploadAud(f) {
  const prog = document.querySelector("#tk-prog"); if (prog) prog.textContent = "Đang tải lên 0%…";
  const id = await st.uploadAudio(db(), A.examId, f, p => { const el = document.querySelector("#tk-prog"); if (el) el.textContent = `Đang tải lên ${p}%…`; });
  A.audio.push({ id, name: f.name, size: f.size, createdAt: Date.now() });
  return id;
}

// ================= Điểm vào cho onthi.html =================
export function adminView() {
  let body;
  if (!A.loaded) { if (!A.loading) loadExams(); body = `<div class="card skeleton"></div>`; }
  else if (A.err) body = `<div class="card"><h3>Không tải được dữ liệu TOPIK I</h3><p class="notice">${esc(A.err)}</p>${ctx.btn("tk-reload", "Thử lại")}</div>`;
  else body = A.edit ? setEditor() : A.examId ? examEditor() : examList();
  after(); return body;
}
export async function adminClick(b) {
  const a = b.dataset.act, id = b.dataset.id, cid = b.dataset.c;
  if (A.edit && a !== "tk-set-cancel") collect();
  switch (a) {
    case "tk-reload": A.loaded = false; return ctx.rerender();
    case "tk-open": A.examId = id; A.examLoaded = null; A.sets = {}; return ctx.rerender();
    case "tk-back": A.examId = null; A.edit = null; return ctx.rerender();
    case "tk-edit-set": openSet(cid); return ctx.rerender();
    case "tk-set-cancel": return run(async () => { if (A.edit) { const keep = othersRefs(A.edit.cid); if (A.sets[A.edit.cid]) assetRefs(A.sets[A.edit.cid]).forEach(x => keep.add(x)); await dropImages(A.edit.newImgs, keep); } A.edit = null; });
    case "tk-preview": A.edit.preview = !A.edit.preview; return ctx.rerender();
    case "tk-publish": return run(() => setPublished(true));
    case "tk-unpublish": return run(() => setPublished(false));
    case "tk-del-set": return run(() => deleteSet(cid));
    case "tk-del-exam": return run(() => deleteExam(id));
    case "tk-rebuild": return run(rebuildIndex);
    case "tk-rename": { const ex = exam(), t = prompt("Mã đề mới:", ex.title); if (!t || !t.trim()) return; return run(async () => { await setDoc(doc(db(), "topikExams", ex.id), { title: t.trim() }, { merge: true }); ex.title = t.trim(); }); }
    case "tk-clearq": { const no = +b.dataset.no; if (!confirm(`Xoá nội dung Câu ${no} (chưa lưu cho đến khi bấm Lưu cụm)?`)) return; const q = qOf(no); [q.image, ...q.choiceImgs].forEach(x => x && A.edit.newImgs.push(x)); Object.assign(q, blankQ(no)); return ctx.rerender(); }
    case "tk-rmimg": { const spec = b.dataset.t, [t, no, k] = spec.split(":"), d = A.edit.data; const cur = t === "set" ? d.image : t === "q" ? qOf(+no).image : qOf(+no).choiceImgs[+k]; if (cur) A.edit.newImgs.push(cur); setImg(spec, null); return ctx.rerender(); }
    case "tk-audtest": { if (testAud) { testAud.pause(); testAud = null; return; } try { testAud = new Audio(await st.getAssetURL(id)); testAud.onended = () => { testAud = null; }; await testAud.play(); } catch (e) { testAud = null; alert("Không phát được: " + (e?.message || e)); } return; }
    case "tk-delaud": { const n = usage(id); if (!confirm(n ? `Tệp đang được dùng ở ${n} cụm. Xoá vẫn sẽ làm các cụm đó mất âm thanh. Tiếp tục?` : "Xoá tệp MP3 này?")) return; return run(async () => { await st.deleteAsset(db(), id); A.audio = A.audio.filter(x => x.id !== id); }); }
  }
}
export async function adminSubmit(f, d) {
  const kind = f.dataset.form;
  if (kind === "tk-newexam") {
    const title = String(d.title || "").trim(); if (!title) return;
    return run(async () => { const id = String(ctx.newId()); await setDoc(doc(db(), "topikExams", id), { title, isPublished: false, order: Number(id), counts: {}, createdAt: Date.now() }); A.exams.push({ id, title, isPublished: false, order: Number(id), counts: {} }); A.examId = id; A.examLoaded = null; A.sets = {}; });
  }
  if (kind === "tk-set") return run(saveSet);
}
export async function adminChange(t) {
  const f = t.files?.[0]; if (!f) return; let m;
  if (A.edit) collect();
  try {
    if (t.id === "tk-up-lib") await uploadAud(f);
    else if (t.id === "tk-up-setaud") A.edit.data.audioId = await uploadAud(f);
    else if ((m = t.id.match(/^tk-up-qaud-(\d+)$/))) qOf(+m[1]).audioId = await uploadAud(f);
    else if (t.id === "tk-img-set" || /^tk-img-[qc]-/.test(t.id)) {
      const spec = t.id === "tk-img-set" ? "set" : t.id.startsWith("tk-img-q-") ? "q:" + t.id.split("-")[3] : "c:" + t.id.split("-")[3] + ":" + t.id.split("-")[4];
      const id = await st.uploadImage(db(), A.examId, f); A.edit.newImgs.push(id); setImg(spec, id);
    }
  } catch (e) { alert(e?.code === "permission-denied" ? "Firestore từ chối quyền ghi (kiểm tra firestore.rules)." : e?.message || String(e)); }
  ctx.rerender();
}
