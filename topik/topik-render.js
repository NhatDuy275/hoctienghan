// TOPIK I — hiển thị đề thi (dùng chung cho: làm bài, xem đáp án, xem trước của Admin) + trình phát MP3.
import { getAssetURL } from "./topik-store.js";
import { CLUSTER_BY_ID, SEC, clusterRange } from "./topik-core.js";

export const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export const imgTag = (id, cls = "tk-img") => id ? `<img class="${cls} tk-ph" data-aid="${esc(id)}" alt="Hình minh hoạ" decoding="async">` : "";
export const audioTag = (id, label = "Nghe") => id ? `<div class="tk-aud" data-aid="${esc(id)}"><button type="button" class="button sm tk-aplay" data-tk="aplay" aria-label="Phát / tạm dừng">▶ ${esc(label)}</button><input type="range" class="tk-aseek" min="0" max="100" step="0.1" value="0" aria-label="Tua âm thanh"><span class="tk-atime">0:00</span><span class="tk-aerr" role="alert"></span></div>` : "";

// mode: "do" (đang làm) | "review" (xem đáp án sau khi nộp) | "preview" (Admin xem trước)
export function renderBlocks(blocks, mode, answers = {}) {
  return blocks.map(({ cid, set }) => {
    const c = CLUSTER_BY_ID[cid], sec = SEC[c.sec];
    const shared = (set.image || set.passage || set.audioId) ? `<div class="tk-shared card">${set.audioId ? audioTag(set.audioId, "Nghe") : ""}${set.image ? imgTag(set.image) : ""}${set.passage ? `<div class="tk-pass">${esc(set.passage)}</div>` : ""}</div>` : "";
    const qs = [...(set.qs || [])].sort((a, b) => a.no - b.no).map(q => qHtml(q, set, mode, answers)).join("");
    return `<section class="tk-block" data-cid="${c.id}"><header class="tk-bh"><span class="tk-sec ${c.sec}">${sec.label}</span><b>${clusterRange(c)}</b><span class="tk-bt">${esc(c.title)}</span></header>${set.instruction ? `<p class="tk-ins">${esc(set.instruction)}</p>` : ""}${shared}${qs}</section>`;
  }).join("");
}

function qHtml(q, set, mode, answers) {
  const chosen = answers[q.no] || 0, rev = mode === "review", ok = rev && chosen === q.answer;
  const own = q.audioId && q.audioId !== set.audioId ? audioTag(q.audioId, "Nghe câu " + q.no) : "";
  const ch = [0, 1, 2, 3].map(k => {
    const v = k + 1, cls = ["tk-ch", !rev && chosen === v ? "sel" : "", rev && v === q.answer ? "right" : "", rev && chosen === v && v !== q.answer ? "wrong" : ""].join(" ");
    const tag = rev ? (v === q.answer ? `<em class="tk-tag">Đáp án đúng</em>` : chosen === v ? `<em class="tk-tag">Bạn chọn</em>` : "") : "";
    return `<button type="button" class="${cls}" data-tk="choose" data-no="${q.no}" data-v="${v}" ${rev || mode === "preview" ? "disabled" : ""} aria-pressed="${chosen === v}"><b class="tk-cn">(${v})</b><span class="tk-ct">${esc(q.choices[k])}${q.choiceImgs?.[k] ? imgTag(q.choiceImgs[k], "tk-img tk-cimg") : ""}${tag}</span></button>`;
  }).join("");
  const fb = rev ? `<div class="tk-fb ${ok ? "right" : "wrong"}">${chosen ? (ok ? `✓ Chính xác · +${q.points} điểm` : `✗ Chưa đúng · đáp án đúng là (${q.answer})`) : `○ Bỏ trống · đáp án đúng là (${q.answer})`}${q.explanation ? `<p>💡 <b>Giải thích:</b> ${esc(q.explanation)}</p>` : ""}</div>` : "";
  return `<article class="tk-q" id="q-${q.no}" data-no="${q.no}"><h3 class="tk-qh"><span class="tk-qn">Câu ${q.no}.</span> ${esc(q.text)}</h3>${imgTag(q.image)}${own}<div class="tk-choices">${ch}</div>${fb}</article>`;
}

// ---------- Nạp hình theo nhu cầu ----------
export function hydrate(root) {
  root.querySelectorAll("img[data-aid]").forEach(img => {
    if (img.dataset.busy) return; img.dataset.busy = "1";
    getAssetURL(img.dataset.aid).then(u => { img.src = u; img.classList.remove("tk-ph"); }).catch(() => { img.alt = "Không tải được hình"; img.classList.add("tk-imgerr"); });
  });
}

// ---------- Trình phát MP3 ----------
// Không tự phát; chỉ tải tệp khi người dùng bấm phát. Mỗi lúc chỉ một đoạn phát. Mở khoá phần tử audio ngay trong cú bấm (iOS).
const SILENT = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";
const players = new Map();
const mmss = s => { s = Math.floor(isFinite(s) ? s : 0); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
export function stopAudio() { for (const p of players.values()) p.a?.pause(); }
export function resetAudio() { stopAudio(); players.clear(); }

function wire(a, el) {
  const btn = el.querySelector(".tk-aplay"), rg = el.querySelector(".tk-aseek"), tm = el.querySelector(".tk-atime"), lbl = btn.textContent.replace(/^[▶⏸]\s*/, "");
  a.ontimeupdate = () => { if (a.duration) rg.value = a.currentTime / a.duration * 100; tm.textContent = mmss(a.currentTime) + (a.duration ? " / " + mmss(a.duration) : ""); };
  a.onplay = () => { btn.textContent = "⏸ Tạm dừng"; };
  a.onpause = () => { btn.textContent = "▶ " + lbl; };
  a.onended = () => { btn.textContent = "▶ " + lbl; rg.value = 0; };
  a.onerror = () => { el.querySelector(".tk-aerr").textContent = "Không phát được âm thanh."; btn.textContent = "▶ " + lbl; };
}
export async function toggleAudio(el) {
  const btn = el.querySelector(".tk-aplay"), err = el.querySelector(".tk-aerr"), lbl = btn.textContent.replace(/^[▶⏸]\s*/, "");
  let p = players.get(el); err.textContent = "";
  if (p?.a) {
    if (!p.a.paused) return p.a.pause();
    for (const [e2, q] of players) if (e2 !== el) q.a?.pause();
    return p.a.play().catch(() => { err.textContent = "Trình duyệt chặn phát. Bấm lại."; });
  }
  const a = new Audio(); a.preload = "auto"; a.src = SILENT; a.play().catch(() => {});   // mở khoá cho iOS/Safari
  p = { a }; players.set(el, p);
  btn.disabled = true; btn.textContent = "Đang tải…";
  try { a.src = await getAssetURL(el.dataset.aid); }
  catch (e) { players.delete(el); btn.disabled = false; btn.textContent = "▶ " + lbl; err.textContent = "Không tải được âm thanh: " + (e.message || "lỗi mạng"); return; }
  btn.disabled = false; wire(a, el);
  for (const [e2, q] of players) if (e2 !== el) q.a?.pause();
  a.play().catch(() => { btn.textContent = "▶ " + lbl; err.textContent = "Bấm ▶ lần nữa để phát."; });
}
export function seekAudio(rg) {
  const el = rg.closest(".tk-aud"), a = players.get(el)?.a;
  if (a && a.duration) a.currentTime = a.duration * rg.value / 100;
}
