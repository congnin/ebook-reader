// Original practice scenarios. Match lesson topics locally, without sending lesson text.
const packs=[
 [/\binflation\b|lạm phát/i,[
 ['Lan có 200.000 đồng để ăn sáng. Một tô phở tăng từ 40.000 lên 50.000 đồng. Ngân sách giữ nguyên. Lan mua được bao nhiêu tô?',1,
 ['3 tô','4 tô','5 tô','6 tô'],
 ['Ba tô chỉ hết 150.000 đồng, vẫn còn đủ tiền cho một tô.','200.000 chia cho 50.000 bằng 4. Cùng số tiền, Lan mua được ít hơn trước một tô.','Năm tô là số lượng mua được theo giá cũ.','Sáu tô cần 300.000 đồng.']],
 ['Lan muốn biết giá cả nói chung có tăng 25% như giá tô phở không. Cô nên xem gì?',2,
 ['Giá ở chính quán đó','Số tô bán mỗi sáng','Chỉ số giá của một rổ hàng hóa và dịch vụ đại diện','Mức lương của riêng Lan'],
 ['Một quán có thể tăng giá vì chi phí riêng.','Số lượng bán ra còn phụ thuộc vào lượng khách.','So sánh chỉ số giá tiêu dùng qua hai thời điểm giúp đánh giá mức tăng giá của cả rổ.','Lương phản ánh thu nhập của Lan. Để đo biến động giá cần dữ liệu về giá.']]
 ]],
 [/\bhistogram\b(?! equalization)/i,[
 ['Ảnh 8 bit của một bảng LED có phần lớn điểm ảnh ở mức 0–20. Biểu đồ cường độ tập trung ở đâu?',0,
 ['Bên trái','Bên phải','Chính giữa','Trải đều'],
 ['Theo trục tăng từ 0 đến 255, mức tối nằm bên trái.','Bên phải là vùng sáng gần 255.','Giữa trục là mức xám khoảng 128.','Nhiều điểm cùng nằm ở 0–20 tạo một cụm.']],
 ['Hai ảnh có histogram giống hệt nhau. Bạn có thể kết luận điều gì?',3,
 ['Hai ảnh giống từng pixel','Vùng tối ở cùng vị trí','Cả hai ảnh đều nét','Mỗi khoảng cường độ có cùng số pixel'],
 ['Đảo vị trí pixel vẫn giữ nguyên histogram.','Histogram không chứa tọa độ.','Độ nét phụ thuộc cả vào biến thiên giữa các pixel lân cận.','Histogram đếm số pixel theo khoảng giá trị. Đảo vị trí không làm thay đổi số đếm.']]
 ]],
 [/\bRAG\b/i,[
 ['Trợ lý cần trả lời theo hướng dẫn nội bộ vừa cập nhật. Trong RAG, bước nào cung cấp căn cứ cho câu trả lời?',2,
 ['Tăng độ dài câu trả lời','Đổi giọng văn','Truy xuất đoạn tài liệu liên quan rồi đưa vào ngữ cảnh','Hỏi lại cùng câu nhiều lần'],
 ['Độ dài không cung cấp dữ kiện mới.','Giọng văn chỉ thay đổi cách diễn đạt.','Mô hình có thể dựa vào đoạn được truy xuất để trả lời và chỉ rõ nguồn.','Hỏi lại vẫn có thể lặp thông tin cũ.']],
 ['Trợ lý vẫn trích phiên bản cũ dù tài liệu mới đã có. Bạn kiểm tra gì trước?',1,
 ['Màu giao diện','Các đoạn thực sự được truy xuất và phiên bản của chúng','Số chữ tối đa','Tốc độ gõ'],
 ['Giao diện không quyết định phiên bản tài liệu.','Kiểm tra đầu vào cho biết lỗi nằm ở việc tìm tài liệu hay ở bước tổng hợp câu trả lời.','Giới hạn chữ có thể cắt câu nhưng không chọn phiên bản.','Tốc độ gõ không cho biết nguồn nào được dùng.']]
 ]],
 [/database.*cache/i,[
 ['Ứng dụng hiển thị hồ sơ cũ ngay sau khi đổi tên. Database đã có tên mới. Bạn kiểm tra gì trước?',1,
 ['Độ phân giải màn hình','Giá trị còn lưu trong cache','Kích thước chữ','Số lượng nút trên màn hình'],
 ['Độ phân giải chỉ ảnh hưởng hiển thị.','Một bản sao chưa hết hạn có thể vẫn trả về tên cũ.','Kiểu chữ không chọn dữ liệu.','Số nút không xác định phiên bản hồ sơ.']],
 ['Sau khi ghi thành công tên mới, cách nào giúp lần đọc kế tiếp lấy được dữ liệu mới trong mô hình cache-aside đơn giản?',0,
 ['Xóa cache của hồ sơ đó để lần đọc sau nạp lại','Tăng thời gian giữ cache cũ','Chỉ đổi tên trên giao diện','Xóa hồ sơ trong database'],
 ['Khi cache trống, ứng dụng đọc lại từ database và lưu bản mới.','Giữ lâu hơn có thể kéo dài thời gian hiển thị dữ liệu cũ.','Thiết bị khác vẫn có thể đọc bản cũ.','Database là nơi lưu dữ liệu gốc cần giữ.']]
 ]],
 [/at home and with family/i,[
 ['Your daughter is asleep. Someone turns the music up. What would you say?',3,
 ['Could you turn it up?','Could you pick her up?','Could you wake her up?','Could you turn it down a bit?'],
 ['That makes the music louder.','This asks someone to lift her.','You want her to keep sleeping.','Turn it down means lower the volume. A bit makes the request gentle.']],
 ['The music is quieter now. Your daughter is still asleep. What would you say?',1,
 ['She’s wide awake.','She slept right through it.','She’s getting up.','She woke me up.'],
 ['Wide awake means fully awake.','She kept sleeping despite the noise.','Getting up means leaving bed.','That describes what happened to you.']]
 ]]
];
export function questionsFor(title){return packs.find(([pattern])=>pattern.test(title))?.[1]||[]}
