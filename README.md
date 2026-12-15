# hoctienghan

[Edit in StackBlitz next generation editor ⚡️](https://stackblitz.com/~/github.com/NhatDuy275/hoctienghan)

## Cấu trúc
- `index.html` – trang chủ · `onthi.html` – ôn thi (Firebase `onthi-cdfc5`)
- `manifest.webmanifest`, `sw.js`, `icon*.png/svg` – PWA (cài lên màn hình chính, mở được khi mất mạng ở lần truy cập sau)
- `topik/` – luyện thi **TOPIK I** (module riêng; chi tiết trong `update/CAP-NHAT-TOPIK-I.md`)
- `firestore.rules` – quy tắc bảo mật ĐỀ XUẤT (chưa tự áp dụng, xem bên dưới)

## Triển khai
Là web tĩnh, không cần build: đưa toàn bộ thư mục lên GitHub Pages / Firebase Hosting / Netlify (cần HTTPS để dùng PWA).
Chạy thử cục bộ: `npm install && npm start`.

## Bảo mật Firestore (quan trọng)
Khoá `apiKey` của Firebase web là công khai theo thiết kế; việc ai được đọc/ghi do **Firestore Rules** quyết định.
Mở Firebase Console → Firestore Database → Rules của dự án `onthi-cdfc5`, so sánh với `firestore.rules`
và dán vào nếu rules hiện tại lỏng hơn. Sau đó kiểm tra: người chưa đăng nhập đọc được bộ đã xuất bản nhưng không đọc được bộ ẩn và không ghi được.
Tab Authentication → Settings → Authorized domains: chỉ giữ tên miền của bạn.
