# Cập nhật: thêm đề & luyện thi TOPIK I

Ngày: 15/12/2026. Giữ nguyên giao diện, màu sắc, dữ liệu và chức năng cũ (môn học, đề thi, hồ sơ local, sao lưu JSON).
Phần TOPIK là module riêng trong thư mục `topik/`, chỉ nối vào `onthi.html` ở vài điểm nhỏ.

## Danh sách file

### Tạo mới
| File | Nội dung |
|---|---|
| `topik/topik-core.js` | Phần lõi thuần: 26 cụm (10 nghe + 16 đọc, 67–68 là cụm riêng), kiểm tra dữ liệu câu hỏi/cụm, random đề, chấm điểm, gộp dữ liệu máy ↔ Firebase, định dạng |
| `topik/topik-store.js` | Firebase: đăng nhập người học (app Firebase riêng `topik-user`), tải/ghi hình & MP3, chỉ mục, đồng bộ lịch sử, dữ liệu cục bộ |
| `topik/topik-render.js` | Hiển thị đề dùng chung (làm bài / xem đáp án / xem trước), nạp hình theo nhu cầu, trình phát MP3 |
| `topik/topik-ui.js` | Giao diện người học: chọn hình thức A/B, thẻ cụm, làm bài một trang, kết quả, lịch sử, Reset, tài khoản |
| `topik/topik-admin.js` | Tab quản trị "TOPIK I": đề, nhập từng cụm/câu, thư viện MP3, hình, xem trước, lưu nháp, xuất bản, xoá |
| `topik/topik.css` | Style TOPIK, dùng lại biến màu của website (tự theo sáng/tối của hệ thống) |
| `update/CAP-NHAT-TOPIK-I.md` | Tài liệu này |

### Chỉnh sửa
| File | Thay đổi |
|---|---|
| `onthi.html` | (1) `<link>` tới `topik/topik.css`; (2) `import { initTopik }`; (3) thêm mục **TOPIK** vào thanh điều hướng; (4) thêm thẻ "Luyện thi TOPIK I" ở trang chủ Ôn thi; (5) tab quản trị **TOPIK I** + 4 dòng chuyển tiếp sự kiện (`tk-…`) cho click/submit/change; (6) route `#/topik…` trong `render()`; (7) dừng âm thanh khi rời TOPIK. Không sửa logic môn học/đề cũ. |
| `sw.js` | `VERSION` v1 → v2; thêm các file `topik/*` vào danh sách cache |
| `firestore.rules` | Thêm quy tắc cho `topikExams`, `topikSets`, `topikMeta`, `topikAssets`, `topikUsers` (xem dưới). Các quy tắc cũ giữ nguyên |
| `README.md` | Thêm mô tả cấu trúc & hướng dẫn |

## Mô hình dữ liệu Firestore (mới, tách biệt dữ liệu cũ)
- `topikExams/{examId}` — mã đề (chỉ admin thấy), `isPublished`, `counts{cid:{n,ok}}`.
- `topikSets/{examId}_{cid}` — **một cụm** của một đề: `instruction`, `passage`, `image`, `audioId` (nội dung chung, hiển thị một lần) và `qs[]` (mỗi câu: `no`, `text`, `image`, `audioId`, `choices[4]`, `choiceImgs[4]`, `answer`(1–4), `points`, `explanation`), `complete`, `isPublished`.
- `topikMeta/index` — `{ sets: { "<setId>": "<cid>" } }` chỉ mục các cụm đã xuất bản. Người học chỉ đọc **1 tài liệu nhỏ** này để biết có đề nào, rồi tải đúng cụm cần làm.
- `topikAssets/{id}` (+ `chunks/{000…}`) — hình (nén ≤ 1000px, lưu 1 tài liệu) và MP3 (chia mảnh 700 KB base64, tối đa 10 MB/tệp). Chỉ tải khi người học bấm phát/hình hiện ra; MP3 được cache trên máy (Cache API) nên nghe lại không tốn lượt đọc.
- `topikUsers/{uid}` + `history/{id}` — trạng thái đã làm và lịch sử của người học đã đăng nhập.

## Cách hoạt động
- **Admin:** `#/admin` → tab **TOPIK I** → thêm đề (mã đề) → nhập từng cụm (đủ số câu theo cấu trúc). *Lưu cụm* luôn lưu được (thiếu thì là bản nháp, báo rõ thiếu gì). Tải MP3 một lần vào thư viện của đề rồi gắn cho cả cụm hoặc từng câu (một tệp dùng chung nhiều câu). **Xuất bản** chỉ hiển thị các cụm hoàn chỉnh.
- **Luyện tổng hợp (A):** mỗi cụm lấy ngẫu nhiên 1 đề chưa làm → ghép thành bài đúng thứ tự Câu 1–70 (hoặc riêng Nghe / Đọc), không trùng câu. Nếu thiếu đề ở vài cụm, báo rõ cụm nào và cho chọn "làm với các cụm hiện có".
- **Luyện theo cụm (B):** thẻ cụm có tên, số câu, trạng thái (Chưa làm / Đã làm x/y / Đã làm hết), nút **Luyện tập** (random đề chưa làm) và **Chia sẻ** (liên kết `#/topik/c/<cụm>`).
- **Làm bài:** mọi câu trên một trang, đáp án (1)(2)/(3)(4), thanh tiến độ + đồng hồ + dải số câu cố định phía trên, nút Nộp bài có xác nhận. Sau nộp: điểm, đúng/sai/bỏ trống, thời gian, đáp án chi tiết (+ giải thích nếu có).
- **Âm thanh:** nút Phát/Tạm dừng + thanh tua, không tự phát, mỗi lúc chỉ một đoạn phát, tương thích iOS/Android.
- **Lịch sử & Reset:** ngày giờ, hình thức, cụm, số câu, đúng/sai, điểm, thời gian. Reset (có xác nhận) xoá lịch sử + trạng thái đã làm của người dùng, **không** đụng ngân hàng đề.
- **Mã đề không bao giờ hiển thị cho người học.** Trạng thái "đã làm" của chế độ A và B được theo dõi riêng.

## Việc cần làm thủ công (bắt buộc)
1. Firebase Console → Firestore → **Rules**: dán nội dung `firestore.rules` mới (nếu không, người học không đọc được đề và admin không ghi được).
2. Authentication → Sign-in method: bật **Email/Mật khẩu** (đã bật nếu admin đang đăng nhập được). Người học có thể đăng ký tuỳ chọn để đồng bộ giữa thiết bị; không đăng ký vẫn dùng được (lưu trên máy).
3. Triển khai lại toàn bộ thư mục (cả `topik/`).

## Kiểm thử đã chạy
- Unit test phần lõi (26 cụm = 70 câu liên tục, kiểm tra dữ liệu, random không trùng, chấm điểm, gộp/Reset).
- E2E trên Chromium với Firebase giả lập: admin nhập đề → upload MP3 1,6 MB (ghép mảnh đúng từng byte) và hình → lưu nháp/hoàn chỉnh → xuất bản → người học làm theo cụm & tổng hợp → chấm điểm → lịch sử → đăng ký/đồng bộ sang thiết bị khác → Reset. Chưa thử trên Firebase thật của bạn.

## Giới hạn cần biết
- Hai ảnh giao diện tham khảo không có trong tệp gửi kèm nên chưa đối chiếu; giao diện dùng đúng bảng màu hiện có (sáng/tối tự theo hệ thống).
- MP3 lưu trong Firestore (để chạy được khi dự án không bật Firebase Storage): tối đa 10 MB/tệp — nên cắt theo cụm hoặc giảm bitrate 64–96 kbps.
- Đáp án nằm trong dữ liệu cụm gửi về trình duyệt (như phần Ôn thi cũ), nên người rành kỹ thuật có thể xem được.
