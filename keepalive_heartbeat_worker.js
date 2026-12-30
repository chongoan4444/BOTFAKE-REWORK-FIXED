// AutoRMKT TâmLAG 5.0.2 - luồng phụ (dedicated Worker) giữ nhịp 10 giây cho offscreen.
// Hẹn giờ trong Worker ít bị Chrome làm chậm hơn hẹn giờ của trang ẩn khi Chrome thu nhỏ lâu / máy tiết kiệm pin.
// Không gọi mạng, không đọc dữ liệu: chỉ báo "tới nhịp" cho offscreen.js.
postMessage(null);
setInterval(function () { postMessage(null); }, 10000);
