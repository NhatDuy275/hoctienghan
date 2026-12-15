// TOPIK I — phần lõi thuần (không phụ thuộc Firebase/DOM) để dễ kiểm thử.
// Chứa: danh sách cụm câu hỏi, kiểm tra dữ liệu, random đề, chấm điểm, gộp dữ liệu người dùng.

export const SEC = {
  L: { key: "L", label: "NGHE", name: "Phần nghe", from: 1, to: 30 },
  R: { key: "R", label: "ĐỌC HIỂU", name: "Phần đọc", from: 31, to: 70 }
};

// [id, từ câu, đến câu, tên cụm]
const RAW = [
  ["L01", 1, 4, "Trả lời 네/아니요"],
  ["L02", 5, 6, "Chọn lời đáp"],
  ["L03", 7, 10, "Đây là đâu?"],
  ["L04", 11, 14, "Nói về cái gì?"],
  ["L05", 15, 16, "Chọn tranh"],
  ["L06", 17, 21, "Nội dung đúng"],
  ["L07", 22, 24, "Ý chính của 여자가"],
  ["L08", 25, 26, "Nghe thông báo"],
  ["L09", 27, 28, "Chủ đề + nội dung"],
  ["L10", 29, 30, "Phỏng vấn"],
  ["R01", 31, 33, "Nói về cái gì?"],
  ["R02", 34, 39, "Điền vào chỗ trống"],
  ["R03", 40, 42, "Đọc thông báo (chọn câu SAI)"],
  ["R04", 43, 45, "Nội dung đúng"],
  ["R05", 46, 48, "Ý chính"],
  ["R06", 49, 50, "Bài đọc dài"],
  ["R07", 51, 52, "Bài đọc dài"],
  ["R08", 53, 54, "Bài đọc dài"],
  ["R09", 55, 56, "Bài đọc dài"],
  ["R10", 57, 58, "Sắp xếp thứ tự"],
  ["R11", 59, 60, "Chèn câu vào đoạn văn"],
  ["R12", 61, 62, "Bài đọc dài"],
  ["R13", 63, 64, "Email, thông báo"],
  ["R14", 65, 66, "Bài đọc dài"],
  ["R15", 67, 68, "Bài đọc"],
  ["R16", 69, 70, "Bài đọc dài"]
];
export const CLUSTERS = RAW.map(([id, from, to, title]) => ({ id, sec: id[0], from, to, n: to - from + 1, title }));
export const CLUSTER_BY_ID = Object.fromEntries(CLUSTERS.map(c => [c.id, c]));
export const TOTAL_Q = 70;
export const clusterRange = c => (c.from === c.to ? `Câu ${c.from}` : `Câu ${c.from}–${c.to}`);
export const nums = c => Array.from({ length: c.n }, (_, i) => c.from + i);
export const cidsForScope = scope => CLUSTERS.filter(c => scope === "all" || c.sec === scope).map(c => c.id);
export const SCOPE_LABEL = { all: "Toàn bộ đề (Câu 1–70)", L: "Phần nghe (Câu 1–30)", R: "Phần đọc (Câu 31–70)" };

// ---------- Cấu trúc dữ liệu câu hỏi ----------
export const blankQ = no => ({ no, text: "", image: null, audioId: null, choices: ["", "", "", ""], choiceImgs: [null, null, null, null], answer: 0, points: 2, explanation: "" });
export const blankSet = () => ({ instruction: "", passage: "", image: null, audioId: null, qs: [] });
const has = s => String(s ?? "").trim() !== "";

// Câu được coi là "đã có nhập liệu" nếu có bất kỳ nội dung nào (điểm mặc định không tính).
export const isQFilled = q => !!q && (has(q.text) || !!q.image || !!q.audioId || (q.choices || []).some(has) || (q.choiceImgs || []).some(Boolean) || Number(q.answer) > 0 || has(q.explanation));

export function validateQuestion(q, set = {}) {
  const e = [];
  const stem = has(q.text) || q.image || q.audioId || has(set.passage) || set.image || set.audioId;
  if (!stem) e.push("thiếu nội dung câu hỏi (chữ, hình hoặc âm thanh)");
  for (let k = 0; k < 4; k++) if (!has(q.choices?.[k]) && !q.choiceImgs?.[k]) e.push(`thiếu đáp án ${k + 1}`);
  if (!Number.isInteger(Number(q.answer)) || q.answer < 1 || q.answer > 4) e.push("chưa chọn đáp án đúng");
  const p = Number(q.points);
  if (!Number.isFinite(p) || p <= 0 || p > 100) e.push("điểm phải lớn hơn 0");
  return e;
}

// Trạng thái một cụm: đủ số câu theo cấu trúc TOPIK I và mọi câu hợp lệ thì "complete".
export function setStatus(c, set) {
  const byNo = new Map((set.qs || []).map(q => [q.no, q]));
  const errors = []; let filled = 0, valid = 0;
  for (const no of nums(c)) {
    const q = byNo.get(no);
    if (!q || !isQFilled(q)) { errors.push(`Câu ${no}: chưa nhập`); continue; }
    filled++;
    const e = validateQuestion(q, set);
    if (e.length) errors.push(`Câu ${no}: ${e.join("; ")}`); else valid++;
  }
  return { filled, valid, total: c.n, complete: valid === c.n, errors };
}

// Làm sạch dữ liệu một câu trước khi lưu (không để undefined — Firestore từ chối).
export function cleanQuestion(q) {
  const ch = Array.from({ length: 4 }, (_, k) => String(q.choices?.[k] ?? "").trim());
  const ci = Array.from({ length: 4 }, (_, k) => q.choiceImgs?.[k] || null);
  const pts = Number(q.points);
  return { no: q.no, text: String(q.text ?? "").trim(), image: q.image || null, audioId: q.audioId || null, choices: ch, choiceImgs: ci, answer: Number(q.answer) || 0, points: Number.isFinite(pts) ? Math.round(pts * 100) / 100 : 0, explanation: String(q.explanation ?? "").trim() };
}

// Mọi mã asset (hình/âm thanh) một cụm đang tham chiếu.
export function assetRefs(set) {
  const s = new Set();
  const add = id => { if (id) s.add(id); };
  add(set.image); add(set.audioId);
  for (const q of set.qs || []) { add(q.image); add(q.audioId); (q.choiceImgs || []).forEach(add); }
  return s;
}

// ---------- Random đề ----------
export const byCluster = idx => {
  const m = {};
  for (const [sid, cid] of Object.entries(idx || {})) (m[cid] ||= []).push(sid);
  return m;
};
export const pick = (arr, rnd = Math.random) => arr[Math.floor(rnd() * arr.length)];
export const shuffle = (a, rnd = Math.random) => { const r = [...a]; for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; };

// Luyện tổng hợp: mỗi cụm lấy ngẫu nhiên 1 đề CHƯA làm (theo trạng thái "general"). Mỗi cụm chỉ xuất hiện đúng một lần
// nên không có câu trùng trong một bài thi và đúng thứ tự/số lượng câu của cấu trúc TOPIK I.
export function planGeneral(idx, doneGeneral, cids, rnd = Math.random) {
  const by = byCluster(idx), picks = [], missing = [], exhausted = [];
  for (const cid of cids) {
    const all = by[cid] || [];
    if (!all.length) { missing.push(cid); continue; }
    const free = all.filter(s => !doneGeneral?.[s]);
    if (!free.length) { exhausted.push(cid); continue; }
    picks.push({ cid, setId: pick(free, rnd) });
  }
  return { picks, missing, exhausted };
}

// Thống kê một cụm cho thẻ cụm: tổng đề, số đề đã làm (theo trạng thái "cluster").
export function clusterStat(idx, doneCluster, cid) {
  const all = byCluster(idx)[cid] || [];
  const done = all.filter(s => doneCluster?.[s]).length;
  return { total: all.length, done, free: all.length - done };
}

// ---------- Chấm điểm ----------
const r2 = x => Math.round(x * 100) / 100;
export function grade(qlist, answers) {
  const sec = { L: { score: 0, max: 0, correct: 0, total: 0 }, R: { score: 0, max: 0, correct: 0, total: 0 } };
  let correct = 0, blank = 0, score = 0, max = 0;
  for (const q of qlist) {
    const s = sec[q.sec] || (sec[q.sec] = { score: 0, max: 0, correct: 0, total: 0 });
    s.max += q.points; s.total++; max += q.points;
    const a = answers[q.no];
    if (!a) blank++;
    else if (a === q.answer) { correct++; score += q.points; s.score += q.points; s.correct++; }
  }
  for (const s of Object.values(sec)) { s.score = r2(s.score); s.max = r2(s.max); }
  return { total: qlist.length, correct, wrong: qlist.length - correct, blank, score: r2(score), maxScore: r2(max), sec };
}

// ---------- Gộp dữ liệu người dùng (máy ↔ Firebase) ----------
export const emptyUser = () => ({ done: { general: {}, cluster: {} }, history: [], resetAt: 0, uid: null });
export function mergeUser(local, cloud) {
  const reset = Math.max(local.resetAt || 0, cloud.resetAt || 0);
  const md = (a = {}, b = {}) => {
    const o = {};
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const t = Math.max(+a[k] || 0, +b[k] || 0); if (t > reset) o[k] = t; }
    return o;
  };
  const seen = new Map();
  for (const h of [...(cloud.history || []), ...(local.history || [])]) if (h && h.id && h.at > reset && !seen.has(h.id)) seen.set(h.id, h);
  return {
    done: { general: md(local.done?.general, cloud.done?.general), cluster: md(local.done?.cluster, cloud.done?.cluster) },
    history: [...seen.values()].sort((x, y) => y.at - x.at).slice(0, 200),
    resetAt: reset
  };
}

// ---------- Định dạng ----------
export const fmtTime = sec => { sec = Math.max(0, Math.round(sec || 0)); const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = sec % 60; return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(s).padStart(2, "0"); };
export const fmtDT = ms => new Date(ms).toLocaleString("vi-VN");
