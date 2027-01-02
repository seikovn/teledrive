# TeleDrive — Hệ thống thiết kế hoàn chỉnh (đề xuất chờ Nguyen duyệt)

Trạng thái: **CHƯA BUILD**. Tài liệu này là bản thiết kế để duyệt trước.
Nguồn: skill frontend_design / ios_screens / design_md / no_ui_slop,
audit độc lập của Miso (2/1/2027), DESIGN.md hiện có ("The Quiet Vault"),
phản hồi máy thật của Nguyen (banner che nội dung, đích lưu, realtime).

Nguyên tắc xuyên suốt, rút từ các lỗi đã gặp:
1. **Một nơi một tên một lối vào chính.** Không còn Files = My Drive = chip.
2. **Số hiển thị = sự thật đã xác nhận.** Đếm chỉ khi Telegram xác nhận;
   placeholder phải trung thực (HEIC), không giả dạng tài liệu.
3. **Cái gì xong hiện ngay cái đó** (realtime từng file).
4. **Không gì che nội dung:** banner/modal/tab bar đều chừa chỗ cho nội dung,
   thu nhỏ được, safe-area luôn được tôn trọng.
5. **Nguyen không phải QA:** mỗi đợt thay đổi kèm checklist tự kiểm chứng.

---

## 1. Kiến trúc thông tin (IA) — phân vai 4 tab

| Tab | Vai trò duy nhất | Không làm |
|---|---|---|
| **Home** | Bảng tổng quan: sao lưu có an toàn không, mới nhất là gì | Không duyệt cây thư mục, không lưới ảnh đầy đủ |
| **Files** | Toàn bộ file/thư mục (gốc = Files, bỏ tên My Drive), tìm/lọc/sắp xếp, thao tác hàng loạt | Không lặp trạng thái sao lưu |
| **Gallery** | Ảnh/video theo thời gian (album tháng), xem nhanh | Không hiện tài liệu, không cây thư mục |
| **Settings** | Cài đặt + chẩn đoán + khoá bảo mật | Không chứa nội dung file |

Lối vào phụ (không có tab riêng, vào từ Home chip hoặc Files):
Starred, Recent, Archived, Trash, Linked chats, From Telegram.
Chip **Images/Videos** không phải đích đến: nó mở Files với bộ lọc bật sẵn.

## 2. Điều hướng

- Tab bar dưới, 4 tab, luôn hiện ở màn cấp 1, dock sát đáy + safe-area,
  cao 60px + safe-area-bottom, không đổi vị trí khi chuyển màn/mở lại app.
- Không nút "+" trùng chức năng. Một nút **Upload** chính:
  chạm = bắt đầu sao lưu (xin quyền nếu chưa có → tiến độ);
  mũi tên nhỏ = menu thủ công (ảnh/video, file, thư mục, thư mục mới).
- Trong tab: stack điều hướng, tiêu đề lớn ở cấp 1, inline ở cấp sâu,
  back góc trái, giữ cử chỉ vuốt cạnh trái.
- Sheet cho việc tập trung có điểm kết thúc (đổi tên, chọn đích, khoá);
  hộp xác nhận cho việc phá huỷ, nút đỏ + Huỷ.

## 3. Home (iPhone, từ trên xuống)

1. **Thẻ trạng thái sao lưu** (việc chính của Home trên điện thoại):
   đang chạy x/y + % + file hiện tại + Tạm dừng; xong = "Đã sao lưu";
   lỗi = amber + nút xem lại. Đích luôn ghi rõ:
   "TeleDrive Storage · /iPhone Backup".
2. **Chip lọc:** Images · Videos · Starred · Recent · Archived · Trash
   (chạm ≥44px; Images/Videos mở Files đã lọc).
3. **Ảnh gần đây:** dải ngang 96px, mới nhất trước, gồm cả iPhone Backup;
   See all → Gallery. HEIC chưa thumbnail: icon ảnh + "HEIC · Chạm để xem".
4. **Recent:** thẻ file gọn 168px, menu 3 chấm chạm ≥44px (vùng chạm mở rộng).
5. **Folders:** iPhone Backup + thư mục gốc, số mục cập nhật realtime.
6. Storage composition: chỉ desktop (điện thoại xem ở Settings) —
   Home điện thoại không gánh hai việc.

Desktop: cột chính (chip/ảnh/recent/folders) + rail phải
(trạng thái sao lưu, storage). Cùng token, cùng thứ tự ưu tiên.

Trạng thái rỗng Home: 3 nút File upload / Upload Folder / New Folder
(như Files), không màn hình trống trơn.

## 4. Files

- Tiêu đề "Files" mọi nơi. Breadcrumb thư mục, tìm kiếm trên cùng.
- Bộ lọc: All / Documents / Images / Videos / Audio + ngày + dung lượng;
  bộ lọc đang bật phải nhìn thấy và xoá được một chạm.
- Hai chế độ xem lưới/danh sách, nhớ lựa chọn; sắp xếp tên/ngày/dung lượng.
- Chọn nhiều: thanh nổi dưới (số đã chọn, tải, di chuyển, lưu trữ, thùng rác),
  không che tab bar.
- File sao lưu hiện realtime ngay khi Telegram xác nhận, đúng thư mục,
  không trùng khi quét lại (khoá theo messageId).
- Thư mục có màu (10 preset + tuỳ chọn), khoá PIN 🔐 / mã hoá AES-GCM 🔒
  phân biệt rõ nhãn; cảnh báo quên mật khẩu mã hoá = mất vĩnh viễn,
  bắt tick xác nhận, mặc định tắt, không tự khoá.

## 5. Gallery

- Lưới ảnh/video theo tháng, mới nhất trước; video có badge ▶.
- Chạm mở preview toàn màn; HEIC chuyển đổi khi xem (giới hạn 32MB,
  quá lớn báo rõ thay vì treo).
- Thumbnail thật cho HEIC: đợt riêng (tạo lúc sao lưu), trước đó
  placeholder trung thực như mục 3.

## 6. Settings

Nhóm inset list kiểu iOS, mỗi nhóm một việc:
- **Device Backup:** đích (TeleDrive Storage ghim đầu danh sách, hiện tên kênh),
  Wi-Fi only, giới hạn video, hashtag, đặt lại checkpoint (xác nhận rõ
  nguy cơ trùng file), chẩn đoán: quyền ảnh, đích, file cuối đã xác nhận
  kèm messageId, lỗi gần nhất. Không tràn ngang, text dài tự ngắt.
- **Security:** PIN lock và Encrypted lock tách riêng, mặc định tắt,
  nhãn phân biệt khoá giao diện vs mã hoá thật.
- **Storage / Linked chats / About.**

## 7. Component dùng chung

- **Backup banner:** trên tab bar, đo chiều cao thật, nội dung cuộn
  chừa đúng chiều cao đó; nút **Thu nhỏ** → pill góc phải
  "📷 x/y · %" + tạm dừng/tiếp tục, chạm mở lại, nhớ trạng thái;
  z-index dưới modal (không đè What's New), FAB ẩn khi banner hiện.
- **Thẻ file:** preview well trên, footer 2 dòng (tên; dung lượng · ngày),
  menu 3 chấm, sao/offline inline. Không nút đè lên thumbnail.
- **Chip, pill, nút:** một accent cobalt duy nhất; nút chính nói đúng
  việc sẽ xảy ra ("Upload — bắt đầu sao lưu").
- **Dialog/sheet:** radius 16–20px, padding 20px điện thoại,
  nút đóng tròn 32px, footer xếp dọc trên điện thoại khi chật.

## 8. Token (kế thừa DESIGN.md, không phát minh mới)

- Màu: Drive Cobalt `#0b57d0` (dark `#a8c7fa`), nền Porcelain `#f8fafd`,
  sheet trắng, dark True AMOLED `#000000` → `#0a0a0a` → `#111214`;
  trạng thái emerald/amber/coral chỉ cho feedback.
- Chữ: Inter/system; Home/Files/Gallery tên file 15px, chữ phụ 13px,
  chip/tab trong trang 14–15px, menu 14px, nhãn tab bar 12px (giữ gọn);
  Settings giữ nguyên thang hiện tại; input điện thoại 16px chống zoom.
- Khoảng cách bước 4px; radius 12px control, 16–20px sheet, pill tròn.
- Bóng chỉ cho vật nổi thật (FAB, dialog, banner, toast);
  hàng file phẳng, hairline 1px.
- Chạm ≥44px trên điện thoại; focus ring 2px; tương phản chữ ≥4.5:1;
  tôn trọng Reduce Motion; safe-area top sàn 59px trên iOS
  (LiveContainer báo 0 vẫn không bị thanh trạng thái che).

## 9. Trạng thái mọi màn phải có

Rỗng (có nút hành động tiếp theo) · Đang tải · Lỗi (nói rõ + cách sửa) ·
Mất mạng/chờ Wi-Fi · Quyền bị từ chối (đường vào Cài đặt iOS) ·
Đang sao lưu / tạm dừng / xong / lỗi một phần.
Không trạng thái nào im lặng: lỗi hiện tên file + lý do.

## 10. Thứ tự triển khai (4 đợt, mỗi đợt một build Intel)

1. **IA + Home** (đã code, chờ duyệt): bỏ chip trùng, Files một tên,
   trạng thái sao lưu đầu Home, ảnh gần đây, chip lọc, HEIC placeholder.
2. **Files/Gallery polish:** bộ lọc nhìn thấy rõ, chọn nhiều không che
   tab bar, album tháng Gallery.
3. **Settings polish:** nhóm inset, chẩn đoán gọn, không tràn ngang.
4. **Thumbnail HEIC thật** lúc sao lưu + rà soát dark mode/accessibility.

Mỗi đợt: tsc + vitest xanh, audit checklist trước build,
Nguyen nghiệm thu trên iPhone mới tính là xong.

## 11. Cần Nguyen quyết

1. Thứ tự Home mục 3 đã đúng ý chưa, hay Ảnh gần đây lên trên chip?
2. Gallery theo tháng (đề xuất) hay lưới phẳng mới nhất trước?
3. Files mặc định lưới hay danh sách?
4. Storage bỏ khỏi Home điện thoại (đề xuất) có ổn không?
5. Thumbnail HEIC làm đợt 4 hay ưu tiên sớm hơn?

## 12. Đối chiếu TeraBox (cảm hứng, không sao chép — 2/1/2027)

Nguyen chốt: **không bắt buộc giống TeraBox**; chỉ lấy cảm hứng,
giữ nguyên bản sắc và thiết kế TeleDrive đã duyệt ở trên.
Lưu ý nguồn: file ảnh chụp TeraBox không có trong workspace khi đối chiếu,
nên phần này dựa trên mẫu giao diện TeraBox công khai (trang App Store
và mô tả màn hình Home/Transfer/Albums), không dựa trên ảnh của Nguyen.
Nếu Nguyen gửi ảnh cụ thể, đối chiếu lại từng màn trước khi code đợt 2.

### Nhận (pattern tốt, đã có hoặc bổ sung vào đợt sau)
- **Hàng lối tắt theo loại file** (Photos/Videos/Documents) ở Home:
  TeleDrive đã có chip lọc mục 3 — giữ, chip mở Files đã lọc sẵn,
  không tạo đích đến trùng như lỗi My Drive trước đây.
- **Trung tâm truyền tải rõ số:** TeraBox hiện Completed / In progress /
  Failed + tốc độ. TeleDrive bổ sung vào thẻ sao lưu Home và banner:
  đã xác nhận x/y, lỗi n file (chạm xem tên file + lý do), tốc độ chỉ hiện
  khi đo thật được, không bịa số.
- **Album theo thời gian:** Gallery theo tháng (mục 5) — trùng hướng,
  giữ nguyên.
- **Tìm kiếm nổi bật đầu Files** và lọc theo loại: đã có mục 4, giữ.
- **Recent/Starred/Offline dạng lối phụ:** chip Starred/Recent đã có;
  Offline (file đã tải về máy) cân nhắc thêm chip khi có tính năng
  tải ngoại tuyến thật, chưa hứa trước.
- **Két riêng tư (Coffer):** TeleDrive đã có PIN lock + AES-GCM,
  phân biệt rõ hơn và mặc định tắt — giữ cách của TeleDrive.
- **Ảnh chụp dung lượng một liếc:** để ở Settings trên điện thoại,
  rail phải trên desktop (mục 3/6), không chiếm đầu Home điện thoại.

### Không nhận (trái quy tắc Nguyen / bản sắc TeleDrive)
- **Nút "+" giữa tab bar:** Nguyen đã chốt bỏ hẳn "+",
  giữ nút **File upload** nói rõ việc; không quay lại dấu cộng.
- **Quảng cáo, Premium, xu/điểm danh/mini-game, banner khuyến mãi:**
  không có trong TeleDrive, không thêm.
- **Tab AI / công cụ AI tràn lan** (tạo ảnh, phụ đề, quét...):
  ngoài phạm vi; TeleDrive tập trung sao lưu + quản lý file qua Telegram.
- **Hero tiếp thị dung lượng kiểu "1024GB":** số hiển thị phải là
  sự thật đã xác nhận của chính người dùng, không khẩu hiệu.
- **Tab Share nổi bật và màn hình dày đặc:** chia sẻ là hành động
  trên file, không phải tab chính; Home giữ thoáng, một việc một thẻ.
- **Màu/thương hiệu TeraBox:** giữ icon máy bay + đám mây,
  cobalt `#0b57d0` và hệ token "Quiet Vault" hiện có.

### Kết luận
Thiết kế đợt 1 giữ nguyên như đã duyệt. Điểm duy nhất bổ sung từ
TeraBox là hàng số truyền tải (đã xác nhận / đang chạy / lỗi)
trên thẻ sao lưu — đưa vào đợt 2 cùng Files/Gallery polish,
không build riêng. Chưa build gì trong lần đối chiếu này.

## 13. Trạng thái upload tích hợp, không nổi (Nguyen 2/1/2027)
- Bỏ banner/pill nổi toàn app; không còn che nội dung/FAB, không cần Thu nhỏ.
- Home: khỏe = hàng mỏng ngay dưới header (↑ xanh khi chạy, x/y đã xác nhận · %, thanh mảnh, Tạm dừng/Tiếp tục, chạm mở sheet chi tiết); lỗi/chưa bắt đầu/thiếu quyền = thẻ lớn viền đỏ với hành động rõ (Upload/Mở Cài đặt iOS).
- Files: hàng tiến độ gọn trong luồng dưới đầu trang + nút tạm dừng/tiếp tục, chạm mở cùng sheet.
- Tab bar: KHÔNG mũi tên/%; chỉ badge đỏ số file lỗi trên tab Home khi có lỗi (đồng thuận Muse+Miso — tab bar giữ sạch, số liệu sống ở hàng Home/sheet).
- Gallery/Settings không lặp banner; Settings giữ chẩn đoán đầy đủ.
- FAB Upload luôn hiện; số đếm realtime chỉ tăng khi Telegram xác nhận.
