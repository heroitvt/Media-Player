# Thay đổi giao diện quản trị — 20/12/2026

Thay đổi giao diện admin, triển khai theo commit Git qua script `deploy.mjs admin`. Không thay đổi Worker, schema, API, quy tắc lịch, bộ phát hoặc dữ liệu production.

Đã giao Claude Code rà soát độc lập trước deploy. Model Claude chưa chạy được do tài khoản API không đủ số dư; không có kết quả review từ Claude. Người triển khai tự rà lại và sửa selector CSS có thể ẩn nhầm hộp thoại tạo playlist khi chưa chọn playlist nào; chỉ ẩn vùng chia sẻ bằng class riêng.

## Đã thay đổi

| Khu vực | Giao diện mới |
| --- | --- |
| Điều hướng | Nhóm Video / Âm thanh / Hệ thống có thể thu gọn; menu con Nhạc nền; menu tiện ích mở trình phát; giữ lọc theo vai trò hiện có |
| Nhạc nền — Playlist | Danh sách playlist dạng thẻ; chọn để mở editor; tên và nghệ sĩ chỉ mở ô nhập khi bấm Sửa; chọn bài qua màn hình Thư viện; phần xóa thu gọn |
| Nhạc nền — Lịch phát | Danh sách lịch riêng, năm bốn chữ số và giờ Việt Nam; sửa lịch theo playlist; phân biệt bản chỉnh sửa và cấu hình đã lưu; mobile chuyển thành hàng dạng thẻ |
| Nhạc nền — Thư viện | Playlist đích rõ ràng cho thêm bài/upload; tìm kiếm, lọc nguồn; nơi sử dụng và ghi chú chưa lưu; xóa file nằm trong tùy chọn |
| Lưu nhạc nền | Thanh lưu luôn tiếp cận được khi cuộn, ghi rõ phạm vi toàn bộ cấu hình; chuyển menu con giữ bản chỉnh sửa và phiên upload |
| Playlist video | Danh sách playlist; tab Nội dung / Lịch phát / Thông tin & chia sẻ; nút xuất bản dễ tiếp cận; điều khiển TV và khôi phục phiên bản thu gọn |
| Trạng thái lịch video | Nhãn Trong hiệu lực thay cho Đang phát khi dữ liệu chỉ phản ánh lịch; màu phân biệt hết hạn/chưa đến lịch/tắt |
| Quảng cáo audio | Tiêu đề thống nhất, hàng gọn; mở nghe thử khi cần; bỏ cuộn lồng danh sách; liên kết mở player gọn |
| Thư viện video | Nội dung và upload được ưu tiên; checksum trong Chi tiết; khối dung lượng thu gọn |
| Kho lưu trữ | Một tiêu đề chính, danh sách file và dung lượng; đường dẫn trong Chi tiết; thông tin tham chiếu hạn mức thu gọn |
| Tài khoản | Nhãn Quản trị viên / Thành viên; nhóm quản lý tài khoản thu gọn; giải thích nơi phân quyền playlist |
| Tổng quan | Thẻ Nhạc nền mở quản lý; không tiếp tục trình bày thống kê nhạc tĩnh 0 bài như số liệu thực tế |

## Giữ nguyên hành vi

- Nhạc nền vẫn PUT toàn bộ cấu hình, giữ header phiên bản và xử lý xung đột. Không tạo API lưu riêng cho từng màn hình.
- Upload giữ đích playlist, cách gửi file, tiến trình, hủy, giới hạn và thời điểm áp dụng.
- Gỡ bài, xóa playlist và xóa file giữ handler, xác nhận và ràng buộc hiện có.
- Video vẫn lưu và xuất bản playlist đang chọn; các tab dùng lại các phần tử React và callback hiện có. Giữ riêng từng lần xuất hiện của một video.
- Phát ngay vẫn là lệnh chủ động qua handler cũ; xem tab không gọi lệnh này.
- Quảng cáo audio vẫn dùng luồng cập nhật riêng, không được chuyển sang cơ chế lưu nhạc nền.
- Source bundle phục hồi giữ nguyên; thay đổi được đưa vào build bằng anchor có kiểm tra.

## Kiểm tra

- `node check.mjs`: build, kiểm tra cú pháp, URL/cấu hình, proxy Pages, source map và hai Worker dry-run đều qua; không upload.
- 12/12 bài test qua, gồm 3 bài UI mới kiểm tra chuyển màn hình không ghi dữ liệu; giữ draft, thứ tự bài, thêm/gỡ; payload toàn cấu hình và UTC+7; giữ draft sau lỗi lưu; tab video giữ editor và callback khi không có feedback.
- Kiểm tra trực tiếp bản build với server `tests/ui-preview.mjs` và dữ liệu mẫu. Đã xác minh sửa ưu tiên lịch → chuyển Thư viện → quay lại vẫn giữ giá trị/chưa lưu → lưu thành công; server chỉ ghi nhận một PUT khi bấm lưu.
- Đã xem trực tiếp các màn hình trọng tâm ở desktop 1536px và lịch nhạc nền ở 390px/768px. Bảng lịch mobile đã được sửa sau lần kiểm tra phát hiện tràn ngang. Không có lỗi JavaScript ứng dụng trong Console; lỗi favicon của server mẫu đã được xử lý.
- Chưa kiểm tra trên điện thoại vật lý, với tài khoản thành viên thực tế hoặc qua một phiên upload file lớn trong trình duyệt. Các test upload và lịch nghiệp vụ hiện có vẫn qua.

## Xem thử

Chạy trong `production`:

```sh
npm run build
npm run preview:ui
```

Mở `http://localhost:5190/#bgm/playlists`. Bản xem thử ghi rõ dữ liệu mẫu; thay đổi chỉ ở bộ nhớ của tiến trình, không dùng phiên đăng nhập production. Backend mẫu chưa mô phỏng upload/điều khiển TV và một số tác vụ quản trị.

Sau khi xem xét UI, triển khai admin theo quy trình repo. Không cần deploy API/audio hoặc migration cho thay đổi giao diện này.
