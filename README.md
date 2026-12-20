# Media Player

## Giao diện quản trị

- Sidebar chia nhóm Video, Âm thanh và Hệ thống; nhóm có thể mở/thu gọn. Lối mở trình phát nằm trong menu tiện ích.
- Nhạc nền có ba màn hình **Playlist / Lịch phát / Thư viện nhạc**. Menu con dùng chung bản chỉnh sửa; **Lưu & áp dụng thay đổi** vẫn lưu toàn bộ cấu hình nhạc nền. Upload vẫn thêm bài vào playlist đích đang chọn.
- Playlist video có danh sách riêng và các tab **Nội dung / Lịch phát / Thông tin & chia sẻ**. Lưu & xuất bản vẫn áp dụng nội dung và lịch của playlist đang mở. Phát ngay nằm trong nhóm Điều khiển TV.
- Bộ nguồn giao diện đọc được: `pages/admin/public/bgm-views.js`, `playlist-workspace.js`, `content-workspaces.js`, `admin-shell.js` và CSS tương ứng. Bundle phục hồi tiếp tục được ghép qua các anchor kiểm tra trong `admin-shell.mjs`.
- Xem thử độc lập: chạy `npm run build`, rồi `npm run preview:ui`; mở `http://localhost:5190/#bgm/playlists`. Bản này dùng dữ liệu mẫu trong bộ nhớ, không kết nối API/DB/R2 production. Các tác vụ upload, điều khiển TV và một số thao tác quản trị không được mô phỏng; tải lại tiến trình sẽ đặt lại dữ liệu mẫu.
- Báo cáo thay đổi và kiểm tra: [UI-CHANGES.md](UI-CHANGES.md).

Code và cấu hình production cho các dự án Cloudflare đang tồn tại của account `dc2d17eb72d3156c8324b3e26a14efaa`.

Repo chính: https://github.com/heroitvt/Media-Player. Quy trình triển khai yêu cầu commit sạch đã có trên `origin/main` trước khi cập nhật Cloudflare. Mỗi lần deploy được gắn SHA của commit Git tương ứng.

## Đã cấu hình

| Thành phần | Cấu hình | Tài nguyên/địa chỉ |
| --- | --- | --- |
| Backend video/xác thực | `workers/api/wrangler.jsonc` | `lg-video-signage-api` |
| Backend và frontend audio | `workers/audio/wrangler.jsonc` | `media-player-audio` |
| Quản trị | `pages/admin/wrangler.jsonc` | `vnvc-admin.pages.dev` |
| Audio Pages | `pages/audio/wrangler.jsonc` | `vnvc-audio.pages.dev` |
| Video web | `pages/video/wrangler.jsonc` | `vnvc-video.pages.dev` |
| Player TV | `pages/player/wrangler.jsonc` | `vnvc-player.pages.dev` |

- DB: `lg-signage-db`, ID `ca40df3f-1d9b-4de0-82f8-229b57fd5fdb`.
- R2: `lg-signage-videos` và `media-player-audio-ads`.
- Audio dùng service binding `AUTH_SERVICE` tới `lg-video-signage-api` production, không dùng proxy HTTP local.
- Durable Object `PLAYLIST_EVENTS` giữ class `PlaylistEvents` và migration tag đang tồn tại `playlist-events-v1`. Tag chỉ ghi nhận trạng thái hiện tại; không tạo lại namespace hoặc chạy migration mới.
- `ADMIN_PASSWORD` và `JWT_SECRET` tiếp tục là secrets đang có trên Cloudflare; không đặt mật khẩu thử hoặc JWT secret local trong cấu hình. `keep_vars` giữ các biến dashboard ngoài cấu hình.
- Các trang Pages dùng branch production `main`; compatibility date lấy từ cấu hình Cloudflare hiện tại.

## Kiểm tra

Chạy trong thư mục `production`, với Node.js 22 trở lên:

```sh
npm ci
npm run check
```

Hoặc trên máy hiện tại mở `Kiem-tra-production.cmd`. Công cụ Wrangler đã được cài và khóa phiên bản bằng package-lock.json.

Bộ 54 bài nhạc nền và 2 quảng cáo mặc định không được lưu trùng vào repo mới. `assets.manifest.json` trỏ tới đúng commit `234cd958dfa931e72d58fafd216f34b0ea772006` trong repo audiostream cũ; `build` tự tải file còn thiếu và kiểm tra SHA-256. Đã đối chiếu tất cả 56 file với Git blob nguồn. Database, tài khoản, file R2 phục hồi và dữ liệu local không nằm trong repo.

`check` tạo thư mục build, tìm URL/config local bị lẫn, kiểm tra proxy Pages (Authorization, POST body, Range và static assets), rồi chạy dry-run hai Worker. Lệnh này không upload, không chạy SQL và không ghi vào D1/R2 production.

## Triển khai khi cần

Các lệnh sau thực sự cập nhật Cloudflare; cần đăng nhập đúng account bằng Wrangler hoặc cấp token qua biến môi trường. Không nhập token vào source.

```sh
npm run deploy:audio
npm run deploy:api
npm run deploy:admin
npm run deploy:video
npm run deploy:player
```

- `deploy:audio` cập nhật cả Worker audio và Pages audio để hai link cùng nhận sửa đổi autoplay.
- `deploy:api` chỉ cập nhật backend video/xác thực.
- Mỗi lệnh tự chạy kiểm tra production trước khi triển khai.
- Trước đó phải `git add`, `git commit`, rồi `git push origin main`. Script từ chối deploy nếu còn thay đổi chưa commit hoặc SHA trên GitHub không trùng HEAD.
- Không có lệnh import database hoặc đồng bộ R2 trong quy trình deploy code. Bản sao local không ghi đè dữ liệu Cloudflare.

## Vị trí sửa code

### Playlist nhạc nền động theo lịch

- Mở trang quản trị, chọn **Nhạc nền & Lịch phát** trong sidebar. Trình chỉnh sửa nằm ngay trong panel, dùng chung phiên đăng nhập; `/bgm.html` cũ tự chuyển về `/#bgm`. Sidebar chia nhóm nội dung, hệ thống và các lối tắt mở player.
- Playlist **Nhạc thường ngày** ban đầu chứa 54 bài sẵn có. Có thể sửa tên bài, sắp thứ tự và bật/tắt bài; luôn phải còn ít nhất một bài được bật.
- Bấm **+ Thêm**, đặt tên như **Giáng sinh**, chọn ngày/giờ bắt đầu và kết thúc theo UTC+7, thêm các bài từ thư viện hoặc upload file mới, rồi **Lưu & áp dụng thay đổi**.
- Ngoài thời gian đã chọn, playlist theo dịp không được phát. Hệ thống tự quay về playlist thường ngày khi không còn lịch nào phù hợp. Lịch dùng ngày/giờ cụ thể, gồm cả năm.
- Nếu trùng lịch, playlist có ưu tiên cao hơn được chọn; khi cùng ưu tiên, lịch bắt đầu gần hơn được chọn trước, cuối cùng dùng mã playlist để quyết định ổn định.
- Cấu hình dùng chung cho toàn bộ link audio, chưa phân chia theo trung tâm. Player đang mở kiểm tra thay đổi tối đa mỗi 2 phút, khi trở lại tab, và tự tính mốc chuyển lịch từ cấu hình đã nhận. Nếu mất mạng, lịch trong cấu hình đã lưu vẫn được xét để không tiếp tục phát playlist theo dịp đã hết hạn.
- Upload hỗ trợ MP3/WAV/OGG/M4A/AAC tối đa 25 MB/file. Gỡ bài hoặc xóa playlist không xóa file trong thư viện.
- Cấu hình mới nằm tại `bgm-manifest.json` và nhạc upload tại `bgm-files/` trong R2 audio hiện có. Không cần migration D1. `If-Match` và conditional R2 put ngăn ghi đè thay đổi đồng thời.
- Logic mới có source riêng tại `workers/audio/bgm/worker.js`; chọn lịch dùng chung giữa Worker và browser tại `pages/audio/public/bgm-schedule.js`; giao diện tại `pages/admin/public/bgm-*` và `bgm.html`.
- Khi cập nhật tính năng này, triển khai **audio trước**, rồi **admin** bằng các lệnh deploy tương ứng.

- Frontend audio có sửa đổi autoplay: `pages/audio/public/index.html`. Đây là bản production độc lập với thư mục local. Sửa file này rồi build lại; output tới Worker assets và Pages audio.
- Danh sách nhạc mặc định: `pages/audio/public/playlist.js`; file nhạc ở `bgm/` và `ads/` cùng thư mục.
- Frontend admin/video/TV phục hồi ở `pages/<site>/public/`. Các file JS tại đây là bản build đang triển khai, chưa phải source React/Vite mới nhất đầy đủ.
- Backend cũ dùng bundle đã phục hồi: `workers/api/index.js` và `workers/audio/index.js`. `build.mjs` không ghi đè hai file này. Audio entry mới `workers/audio/entry.js` bổ sung API nhạc nền qua module source riêng, không thay các route quảng cáo cũ.
- Source ứng dụng trích từ source map được giữ ở `recovered-source/` để tiếp tục dựng lại dự án nguồn. Sửa TypeScript trong đó chưa tự động biên dịch vào bundle; cần hoàn thiện pipeline source trước khi dùng nó thay cho bundle hiện tại.

## Pages audio

Project thật có Pages Functions. `_worker.js` ở `pages/audio/` là proxy được dựng lại vì chưa lấy được function bundle gốc: nó chuyển `/api/*`, `/media/*` và `/bgm-media/*` sang Worker audio, còn static assets được Pages phục vụ. `_routes.json` giới hạn việc gọi proxy vào ba nhóm đường dẫn này. Khi sửa proxy, kiểm tra request/response và deployment preview trước khi cập nhật production.

Giới hạn autoplay của trình duyệt vẫn áp dụng: trang tự yêu cầu phát khi mở; nếu browser chặn âm thanh, người dùng cần chạm Play một lần.

### Theo dõi tải nhạc và xóa file

- Tải nhiều file có tiến trình byte/% cho từng file, thời gian đã chạy, số file đã lưu và nút Dừng tải. Gửi xong 100% vẫn chờ máy chủ xác nhận lưu; mất tiến triển 60 giây hoặc quá 10 phút sẽ báo lỗi và mở lại thao tác.
- Nút **Gỡ** chỉ bỏ bài khỏi playlist. **Xóa file** trong thư viện xóa file đã tải lên sau xác nhận; nhạc mặc định không có nút xóa. File còn trong bất kỳ playlist đã xuất bản nào phải được gỡ và xuất bản lại trước.
- Xóa và xuất bản dùng chung điều kiện ETag trên manifest, giữ dấu file đã xóa để ngăn thao tác đồng thời xuất bản đường dẫn không còn tồn tại.

Nút **Lưu & áp dụng thay đổi** lưu toàn bộ cấu hình nhạc nền. Thêm, sửa hoặc xóa playlist đều là thay đổi cần lưu; chọn xem một playlist không tạo thay đổi. Trạng thái chưa lưu được hiển thị riêng để không nhầm với playlist đang phát.

### Người tải video

Thư viện video hiển thị tên tài khoản dưới tên mỗi video. API entry `workers/api/entry.js` bổ sung `uploaded_by_username` vào danh sách đã xác thực, tra theo `videos.uploaded_by` với tài khoản hiện tại. Video thiếu thông tin hoặc tài khoản không còn tồn tại trả `null` và giao diện ghi “Không xác định”. Không cập nhật dữ liệu lịch sử hay quyền đổi tên/xóa video.

### Tên riêng của video trong playlist

- Thư viện và kho R2 không cho đổi tên video gốc; PATCH /api/videos/:id trả 405. Trong Playlist & Lịch phát, chọn Đổi tên trong playlist → Áp dụng tên → Lưu & xuất bản. Dùng tên gốc xóa tên riêng.
- `playlist_items.display_title` lưu tên theo từng mục, kể cả khi một video xuất hiện nhiều lần. Bản xuất bản, phát mặc định và sao chép playlist đều giữ tên riêng; tên trống dùng lại `videos.title`.
- Trước lần triển khai đầu cần chạy `migrations/20261215_playlist_item_titles.sql` trên D1 (chỉ bổ sung cột nullable, không đổi dữ liệu video). Cột này đã được áp dụng cho production ngày 15/12/2026.
- `build-api.mjs` tạo Worker trong `workers/api/generated/` từ bundle phục hồi với các vị trí sửa được kiểm tra; bộ gốc giữ nguyên. Source map của phần này trỏ về mã JavaScript đã điều chỉnh và handler lưu playlist. Không sửa trực tiếp thư mục generated.
