# Thêm data clip luyện nghe (karaoke)

Quy trình chuẩn khi tạo/sửa clip trong bảng `clips` (trang học viên `/listening`, editor admin `/exam-management/clips`). Mọi clip phải làm cùng một cách để sub đồng nhất.

## 1. Lấy transcript từ YouTube

- `captionTracks`/`timedtext` của YouTube thường trả rỗng (đòi PO token); đừng spoof InnerTube client.
- Cách chạy được: mở video trong browser, hook `window.fetch` rồi bấm **Show transcript** dưới mô tả video, bắt response `youtubei/v1/get_panel`:
  - Text: `transcriptSegmentViewModel.simpleText` (theo thứ tự).
  - Thời gian: `timedSyncDataList`, chỉ lấy entry có `endTimeMs`, ghép 1-1 với text theo thứ tự.
  - `videoTimeMs` bị làm tròn xuống tới giây, `endTimeMs` chính xác. Start dùng end của cue trước nếu nó lớn hơn start làm tròn và vẫn nhỏ hơn `end - 400ms`.

## 2. Lọc câu

- Bỏ cue chỉ có tiếng động (`[grunts]`, `[gasps]`, ♪) và câu chỉ có thán từ (`Whoa!`, `Hi-yah!`, `Ooh!`): vô dụng cho luyện nghe.
- Xoá trong câu: `[...]`, tiền tố tên người nói (`HENCHMEN:`), gạch đầu dòng thoại `- `, ♪.
- Mỗi câu ≤ 500 ký tự (`clipSchema`).
- Câu ngắn để luyện nghe: tối đa ~12 từ. Cue YouTube dài hoặc bị cắt giữa câu thì ghép rồi chia lại theo câu/mệnh đề (dấu chấm, phẩy, liên từ). Không có timing từng từ thì chia thời gian của cue gốc theo tỉ lệ số ký tự.

## 3. Sub tiếng Việt

- Dịch tự nhiên theo ngữ cảnh phim, giữ đúng `s`/`e` của câu tiếng Anh để `attachVi` ghép đủ 100%.

## 4. Nhập vào app

- Xuất 2 file `.srt` (Anh, Việt) cùng timestamp.
- Vào editor admin (dev server, đã login admin), dán link YouTube + tiêu đề, chọn **Thể loại** (chưa có thì tạo ở mục Thể loại cuối trang `/exam-management/clips`), dán 2 sub, bấm **Nhập phụ đề** (phải báo ghép đủ sub Việt cho mọi câu), rồi **Lưu clip**.
- Không ghi DB trực tiếp bằng service role key.
- Kiểm tra ở `/listening/<id>`: video nhúng chạy, lời thoại và sub Việt hiện đúng.

## Lưu ý

- `.env.local` của dev đang trỏ Supabase local. `seed.sql` chỉ chứa các clip đã dump lúc trước: thêm/sửa clip hoặc thể loại xong thì dump lại cả `clip_categories` và `clips` vào `seed.sql` (lệnh nằm ngay trong file), không thì `supabase db reset` sẽ làm mất.
