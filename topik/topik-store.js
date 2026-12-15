// TOPIK I — lớp lưu trữ Firebase.
// - Người học dùng một app Firebase RIÊNG ("topik-user") để đăng nhập, không đụng tới phiên quản trị của app chính.
// - Nội dung công khai (chỉ mục, cụm đã xuất bản, hình/âm thanh) đọc bằng app này; Admin ghi bằng `db` của app chính.
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, sendPasswordResetEmail } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, collection, doc, getDoc, getDocs, setDoc, deleteDoc, query, where, orderBy, limit, writeBatch } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { emptyUser } from "./topik-core.js";

let uAuth, uDb;
export const initStore = options => { const a = initializeApp(options, "topik-user"); uAuth = getAuth(a); uDb = getFirestore(a); };
export const onUser = cb => onAuthStateChanged(uAuth, cb);

// ---------- Tài khoản người học ----------
export const signUp = (e, p) => createUserWithEmailAndPassword(uAuth, e, p);
export const signIn = (e, p) => signInWithEmailAndPassword(uAuth, e, p);
export const signOutUser = () => signOut(uAuth);
export const resetPassword = e => sendPasswordResetEmail(uAuth, e);
export function authErrorText(err) {
  const c = String(err?.code || "");
  if (/invalid-email/.test(c)) return "Email không hợp lệ.";
  if (/email-already-in-use/.test(c)) return "Email này đã có tài khoản. Hãy đăng nhập.";
  if (/weak-password/.test(c)) return "Mật khẩu quá yếu (tối thiểu 6 ký tự).";
  if (/invalid-credential|wrong-password|user-not-found|missing-password/.test(c)) return "Sai email hoặc mật khẩu.";
  if (/too-many/.test(c)) return "Thử quá nhiều lần. Hãy đợi ít phút rồi thử lại.";
  if (/network/.test(c)) return "Mất kết nối mạng.";
  if (/operation-not-allowed/.test(c)) return "Dự án Firebase chưa bật đăng nhập Email/Mật khẩu.";
  return err?.message || "Có lỗi xảy ra.";
}

// ---------- Dữ liệu cục bộ ----------
const LK = "onthi.topik.v1";
export function loadLocal() {
  try {
    const d = JSON.parse(localStorage.getItem(LK) || "{}");
    return { done: { general: d.done?.general || {}, cluster: d.done?.cluster || {} }, history: Array.isArray(d.history) ? d.history : [], resetAt: +d.resetAt || 0, uid: d.uid || null };
  } catch { return emptyUser(); }
}
export const saveLocal = s => { try { localStorage.setItem(LK, JSON.stringify(s)); } catch {} };

// ---------- Đồng bộ người dùng (Firestore: topikUsers/{uid}, topikUsers/{uid}/history/{id}) ----------
export async function cloudPull(uid) {
  const [u, h] = await Promise.all([getDoc(doc(uDb, "topikUsers", uid)), getDocs(query(collection(uDb, "topikUsers", uid, "history"), orderBy("at", "desc"), limit(200)))]);
  const d = u.exists() ? u.data() : {};
  return { done: { general: d.done?.general || {}, cluster: d.done?.cluster || {} }, resetAt: +d.resetAt || 0, history: h.docs.map(x => ({ ...x.data(), id: x.id })) };
}
export async function cloudPushAll(uid, merged, historyToUpload) {
  await setDoc(doc(uDb, "topikUsers", uid), { done: merged.done, resetAt: merged.resetAt }, { merge: true });
  for (let i = 0; i < historyToUpload.length; i += 400) {
    const b = writeBatch(uDb);
    historyToUpload.slice(i, i + 400).forEach(h => { const { id, ...rest } = h; b.set(doc(uDb, "topikUsers", uid, "history", id), rest); });
    await b.commit();
  }
}
export async function cloudPushResult(uid, entry, doneUpd) {
  const { id, ...rest } = entry, b = writeBatch(uDb);
  b.set(doc(uDb, "topikUsers", uid, "history", id), rest);
  b.set(doc(uDb, "topikUsers", uid), { done: doneUpd }, { merge: true });
  await b.commit();
}
export async function cloudReset(uid, resetAt) {
  for (;;) {
    const s = await getDocs(query(collection(uDb, "topikUsers", uid, "history"), limit(400)));
    if (s.empty) break;
    const b = writeBatch(uDb); s.docs.forEach(d => b.delete(d.ref)); await b.commit();
  }
  await setDoc(doc(uDb, "topikUsers", uid), { done: { general: {}, cluster: {} }, resetAt });
}

// ---------- Chỉ mục + cụm đã xuất bản ----------
// topikMeta/index = { sets: { "<examId>_<cid>": "<cid>" } } — người học chỉ cần đọc 1 tài liệu nhỏ này để biết có đề nào.
const IK = "onthi.topik.index.v1";
export function readIndexCache() { try { const c = JSON.parse(localStorage.getItem(IK)); return c && typeof c === "object" ? c : null; } catch { return null; } }
export async function loadIndex() {
  const s = await getDoc(doc(uDb, "topikMeta", "index"));
  const sets = s.exists() ? s.data().sets || {} : {};
  try { localStorage.setItem(IK, JSON.stringify(sets)); } catch {}
  return sets;
}
export async function fetchSet(id) {
  const s = await getDoc(doc(uDb, "topikSets", id));
  return s.exists() ? { ...s.data(), id: s.id } : null;
}

// ---------- Tài nguyên: hình (1 tài liệu) và MP3 (tài liệu meta + các mảnh base64) ----------
// Lưu trong Firestore để chạy được cả khi dự án không bật Firebase Storage. Chỉ tải khi cần (người học bấm phát / hình hiện ra).
export const MAX_AUDIO = 10 * 1024 * 1024, CHUNK = 700000;
const mem = new Map(), ACACHE = "topik-audio-v1";
const newAssetId = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

const b64ToBytes = s => { const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
const bytesToB64 = u8 => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };

export async function getAssetURL(id) {
  if (mem.has(id)) return mem.get(id);
  const key = "./__topik_asset/" + id;
  try { const c = await caches.open(ACACHE), hit = await c.match(key); if (hit) { const u = URL.createObjectURL(await hit.blob()); mem.set(id, u); return u; } } catch {}
  const m = await getDoc(doc(uDb, "topikAssets", id));
  if (!m.exists()) throw new Error("Không tìm thấy tệp.");
  const d = m.data();
  if (d.kind === "image") { mem.set(id, d.data); return d.data; }
  if (d.url) { mem.set(id, d.url); return d.url; }
  const s = await getDocs(collection(uDb, "topikAssets", id, "chunks"));
  if (s.size !== d.chunks) throw new Error("Tệp âm thanh chưa tải đủ.");
  const blob = new Blob(s.docs.map(x => b64ToBytes(x.data().d)), { type: d.mime || "audio/mpeg" });
  try { const c = await caches.open(ACACHE); await c.put(key, new Response(blob, { headers: { "Content-Type": blob.type } })); } catch {}
  const u = URL.createObjectURL(blob); mem.set(id, u); return u;
}

// --- Ghi (Admin: truyền `db` của app chính) ---
export function prepareImage(file, maxSide = 1000) {
  return new Promise((res, rej) => {
    if (!/^image\//.test(file.type)) return rej(new Error("Chỉ nhận tệp hình ảnh (JPG, PNG, WebP…)."));
    const url = URL.createObjectURL(file), img = new Image();
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error("Không đọc được hình.")); };
    img.onload = () => {
      URL.revokeObjectURL(url);
      const k = Math.min(1, maxSide / Math.max(img.width, img.height)), w = Math.round(img.width * k), h = Math.round(img.height * k);
      const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
      const g = cv.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h);
      for (let q = 0.85; q >= 0.4; q -= 0.15) { const d = cv.toDataURL("image/jpeg", q); if (d.length < 650000) return res(d); }
      rej(new Error("Hình quá lớn sau khi nén. Hãy dùng hình nhỏ hơn."));
    };
    img.src = url;
  });
}
export async function uploadImage(db, examId, file) {
  const data = await prepareImage(file), id = newAssetId("i");
  await setDoc(doc(db, "topikAssets", id), { kind: "image", examId, name: file.name.slice(0, 120), size: data.length, data, createdAt: Date.now() });
  mem.set(id, data);
  return id;
}
export async function uploadAudio(db, examId, file, onProgress = () => {}) {
  if (!/\.mp3$/i.test(file.name) && !/^audio\/(mpeg|mp3)$/.test(file.type)) throw new Error("Chỉ nhận tệp MP3.");
  if (file.size > MAX_AUDIO) throw new Error(`Tệp ${(file.size / 1048576).toFixed(1)} MB vượt giới hạn ${MAX_AUDIO / 1048576} MB. Hãy cắt theo cụm hoặc giảm bitrate (64–96 kbps).`);
  if (!file.size) throw new Error("Tệp rỗng.");
  const buf = new Uint8Array(await file.arrayBuffer()), n = Math.ceil(buf.length / CHUNK), id = newAssetId("a"), written = [];
  try {
    for (let i = 0; i < n; i++) {
      const cid = String(i).padStart(3, "0");
      await setDoc(doc(db, "topikAssets", id, "chunks", cid), { d: bytesToB64(buf.subarray(i * CHUNK, (i + 1) * CHUNK)) });
      written.push(cid); onProgress(Math.round((i + 1) / n * 100));
    }
    // Ghi tài liệu meta SAU CÙNG: tệp chưa tải xong sẽ không bao giờ được tham chiếu.
    await setDoc(doc(db, "topikAssets", id), { kind: "audio", examId, name: file.name.slice(0, 120), size: file.size, mime: "audio/mpeg", chunks: n, createdAt: Date.now() });
  } catch (e) {
    await Promise.all(written.map(c => deleteDoc(doc(db, "topikAssets", id, "chunks", c)).catch(() => {})));
    throw e;
  }
  return id;
}
export async function deleteAsset(db, id) {
  const s = await getDocs(collection(db, "topikAssets", id, "chunks"));
  for (let i = 0; i < s.docs.length; i += 400) { const b = writeBatch(db); s.docs.slice(i, i + 400).forEach(d => b.delete(d.ref)); await b.commit(); }
  await deleteDoc(doc(db, "topikAssets", id));
  mem.delete(id);
  try { (await caches.open(ACACHE)).delete("./__topik_asset/" + id); } catch {}
}
export async function listAudio(db, examId) {
  const s = await getDocs(query(collection(db, "topikAssets"), where("examId", "==", examId), where("kind", "==", "audio")));
  return s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => a.createdAt - b.createdAt);
}
export async function listExamAssetIds(db, examId) {
  const s = await getDocs(query(collection(db, "topikAssets"), where("examId", "==", examId)));
  return s.docs.map(d => d.id);
}
