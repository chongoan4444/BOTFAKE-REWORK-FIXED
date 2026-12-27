# Vì sao “Bắt cmt” lại dừng: `CMT chưa hoàn tất, giữ khách để kiểm tra`

Tài liệu này đọc log bạn gửi, đối chiếu với `Chia-mess-2.0.27.user.js`, và ghi lại:
1) dòng log nào là **lỗi thật**, dòng nào là **rác của chính Pancake**;
2) các nhánh logic khiến script **dừng cả F1**;
3) bản sửa `Chia-mess-2.0.28.user.js` (đã kèm test).

---

## 1. Ba nhóm log trong console — chỉ một nhóm là lỗi thật

### 1.1. CSP `Creating a worker from 'blob:https://pancake.vn/...'`
```
Creating a worker from 'blob:https://pancake.vn/...' violates the following Content Security Policy directive:
"script-src 'self' ... https://cdn.jsdelivr.net" ... 'worker-src' was not explicitly set, so 'script-src' is used as a fallback.
The policy is report-only, so the violation has been logged but no further action has been taken.
```
- CSP của pancake.vn **không có `blob:`** trong `script-src` và **không khai báo `worker-src`**.
- Script này tạo keep-alive worker bằng blob URL:
  `startTabKeepAlive() → new Worker(URL.createObjectURL(new Blob([...])))`.
  (Bundle của Pancake chỉ tạo worker từ `https://.../static/opus-media-recorder/...`, không dùng blob — nên dòng log này là **của userscript**.)
- Vì policy là **report-only** nên worker **vẫn chạy**, chỉ bị ghi log. Đây là **rác, không phải nguyên nhân lỗi**.
- Điểm đáng sửa: `bootUi()` gọi `startTabKeepAlive()` và hàm này `stopTabKeepAlive()` rồi tạo worker mới → mỗi lần khởi động lại script là một dòng CSP nữa. 2.0.28 tạo **duy nhất một lần/phiên**, nhớ trạng thái bị chặn và có nhịp dự phòng 1s.

### 1.2. `api/v1/pages/<page_id>/avatar/<psid> 404`
- Đây là **Pancake tự gọi** avatar của khách/page và bị 404 (khách không có avatar hoặc PSID chưa có ảnh). Không liên quan tới script, không ảnh hưởng luồng gửi.

### 1.3. `color: / need fix color to: / text: / need fix text to: / not have:`
- Nằm trong bundle của Pancake (`conversation-6fb2829dfc9df3c4.v6.js`), hàm
  `>>> need check tag in page:` — app tự so danh sách thẻ trên server với thẻ đang render.
- `not have:` (index 207 → 300) là các ô thẻ **chưa được cấu hình màu/chữ**, không phải lỗi của script.

### 1.4. `requests: Array(1) / IN_DELAY_SEND_INBOX / STOP_DELAY / send_inbox_private_reply / Transaction committed!`
- Cũng là log nội bộ của app Pancake (khi có private reply được gửi + IndexedDB commit). Bình thường.

---

## 2. Lỗi thật: script dừng cả lượt bắt chỉ vì một comment

```
[Pancake Auto] Flow 16 CMT chưa hoàn tất, giữ khách để kiểm tra.
[Pancake Auto] Flow 16: DỪNG sau comment để tránh bỏ khách hoặc gửi lại preview.
```
Đây **không phải crash**: đó là nhánh “dừng an toàn” trong `runTarget()`:
`processComment()` trả `'preview-pending'` → `cloneHandoff = true` → `finally` tắt F1 (`f1State='off'`), đóng observer.
Hệ quả: **mọi hội thoại phía sau bị bỏ**, và comment đang lỗi bị `heldComments` giữ **vĩnh viễn** (chỉ được xoá khi `waitPreviewApiOutcome` kết thúc thành công, hoặc F5).

Vấn đề thiết kế: `'preview-pending'` được dùng cho **6 nguyên nhân rất khác nhau**, trong đó chỉ 1–2 nguyên nhân thật sự nguy hiểm (có thể đã gửi mà chưa xác nhận). Các nhánh còn lại **không in ra console** gì cả — nên log của bạn chỉ thấy “CMT chưa hoàn tất” mà không biết vì sao.

| # | Nhánh trong `processComment()` | Đã gửi /'? | 2.0.27 có log? | Mức nguy hiểm |
|---|---|---|---|---|
| 1 | `nameOk` sai hoặc `phoneTarget.customer` rỗng (hết 4s `ensureOpenedNameMatches`) | **Chưa gửi gì** | ❌ im lặng | Thấp (chỉ là chưa nhận diện được khách) |
| 2 | `heldComments.has(itemKey)` — comment bị giữ từ lượt trước | Chưa gửi | ❌ im lặng | Thấp |
| 3 | `priorAttempt` còn treo (`requests` có mà chưa `success/failed`) → `RECHECK_PENDING` | Có thể đã gửi | ❌ im lặng | Cao (nên giữ) |
| 4 | `waitPreviewApiOutcome` hết 12s/30s không khớp request (`NO_MATCH` / `UNKNOWN` / `BACKGROUND` / `AMBIGUOUS`) | Chưa rõ | ✅ có warn | Cao |
| 5 | **API đã trả `{"id","success":true}` nhưng chưa đóng/không xác minh được khung preview** (`CLOSE_UNVERIFIED`) | **Đã gửi chắc chắn** | ❌ im lặng | **Thấp — lại là nhánh hay gặp nhất** |
| 6 | `waitPreviewIdentity` / `openPreviewAndFill` fail trước khi click gửi | Chưa gửi /' | ✅ có warn | Trung bình |

Đối chiếu log của bạn: ngay trước khi dừng chỉ có
```
[Pancake Auto] PREVIEW-API success requests 1 inflight 0 ms 3873
```
rồi tới `Flow 16 CMT chưa hoàn tất` — **không có warn nào ở giữa**. Nghĩa là lượt đó rơi vào nhánh **im lặng**: hoặc (5) đóng khung thất bại sau khi API đã xác nhận, hoặc (1)/(2)/(3).

### Vì sao (5) hay xảy ra
`closeConfirmedPreview()` (2.0.27) chỉ có **một** cách đóng:
```js
const icon = getPreviewCloseButton();
if (!icon || !isElementVisible(icon)) return false;   // ← bỏ cuộc, không log
```
`getPreviewCloseButton()` chỉ tìm 5 selector `svg.close-icon` / `.preview-title__action` / `.modal-preview__title`.
Khi modal Ant đang chạy animation đóng, hoặc Pancake render lại tiêu đề (React swap node), các selector này trả `null` → `return false` → `CLOSE_UNVERIFIED` → `'preview-pending'` → **dừng F1 + giữ khách**, dù private reply đã gửi xong (`messageId` đã có).
Ngoài ra `closeConfirmedPreview` gọi `waitPreviewIdentity()` trước khi đóng: sau khi gửi private reply, hội thoại có thể chuyển COMMENT → INBOX, `customerStatus()` trả `ROW_CONFLICT/NAV_CONFLICT` → `false` → dừng, dù việc đóng khung chẳng cần biết khách nữa.

---

## 3. Đã sửa gì trong `Chia-mess-2.0.28.user.js`

1. **Mọi nhánh `preview-pending` đều có mã lý do trong console** (`previewStopped()`):
   `NAME_UNVERIFIED`, `COMMENT_HELD`, `SLASH_PENDING`, `RECHECK_PENDING`, `API_PENDING_AFTER_CLICK`, `SLASH_NOT_SENT`, `CLOSE_UNVERIFIED`, `PREVIEW-CLOSE`.
   → Lần sau gặp lỗi, dòng `[Pancake Auto] PREVIEW-STOP <MÃ>` nói đúng nguyên nhân.
2. **Đóng khung preview chịu lỗi** (`closePreviewPanel()`): chờ modal tự đóng (400ms) → bấm X (10 selector + fallback khớp đúng `PREVIEW_CLOSE_PATH`) → `Escape` → click mask, 3 vòng; nút X phải thuộc **đúng modal preview** (không bấm nhầm modal tag/filter).
3. **API đã trả `id` = đã gửi.** Không còn lấy “đổi khách / thiếu nút X” làm lý do giữ khách:
   `closeConfirmedPreview(..., {skipIdentity:true})`; nếu vẫn không đóng được thì trả `'close-unverified'` → dừng F1 để bạn đóng tay nhưng **không giữ khách**, không đánh dấu skip, bật F1 lại là chạy tiếp.
4. **Không treo cả phiên vì một comment**: khi bật lại F1 (và không còn khung preview mở) script tự dọn
   – `heldComments` quá `HOLD_TTL_MS` (5 phút) + hold “mồ côi”;
   – `unresolvedPreviewAttempts` quá `STALE_ATTEMPT_MS` (90s).
5. **Chưa gửi gì thì không cần tắt F1**: `NAME_UNVERIFIED` trước đây tắt cả lượt bắt, giờ chỉ bỏ comment đó (nhớ skip key) và chạy tiếp.
6. **“Preview đang mở sẵn”** chỉ tính khi đúng khung preview đang hiển thị (trước đây chỉ cần tồn tại `svg.close-icon` ở bất kỳ đâu là bỏ comment).
7. **Keep-alive worker**: tạo 1 lần/phiên, nhớ CSP chặn, dự phòng `setInterval(1s)` → hết spam log CSP.
8. Sửa bug nhỏ: khi clone xong, code xoá `heldComments` bằng `attempt.key` (JSON) thay vì `commentId` → hold bị rò.

### Test
`jsdom` harness (14 assert, tất cả PASS): boot không lỗi; phát hiện panel mở/đóng; không bấm nhầm nút X của modal khác; bỏ qua modal còn trong DOM nhưng `display:none`; đóng được bằng X **và** bằng Esc khi thiếu X; TTL hold/attempt; không giải phóng khoá khi preview còn mở.

---

## 4. Cách dùng & cách đọc log

- Cài đè `Chia-mess-2.0.28.user.js` (version 2.0.28), **tắt các script Pancake khác** (script đã tự `destroy()` instance cũ).
- Khi có sự cố, tìm trong console:
  - `[Pancake Auto] PREVIEW-STOP <MÃ>` → nguyên nhân dừng.
  - `[Pancake Auto] PREVIEW-CLOSE` → đã gửi OK nhưng khung chưa đóng.
  - `[Pancake Auto] Giải phóng ... / Bỏ giữ ...` → script tự mở khoá khi bật lại F1.
- Bỏ qua: dòng CSP `worker from 'blob:'`, `avatar ... 404`, `need fix color/text`, `Transaction committed!`.

---

# Vòng 2 — sau khi chạy 2.0.28 (log 13:46 → 15:29)

## Kết quả: lỗi dừng “Bắt cmt” đã hết
Trong ~1h45 log chỉ có **đúng một** dòng
```
[Pancake Auto] PREVIEW-STOP NAME_UNVERIFIED · page=694078980461601 customer=40914414444869851 nameOk=false
    → chưa gửi gì, bỏ comment này và chạy tiếp (không tắt F1).
```
và **không còn dòng `DỪNG sau comment` nào** → nhánh dừng im lặng đã được thay bằng “bỏ 1 comment, chạy tiếp”.

## Nhóm lỗi mới lộ ra: THẺ (tag), không phải CMT
```
Flow 149: mess lỗi (Thẻ vừa chọn đã bị gỡ hoặc hoàn tác.) -> bỏ chat, F1 tiếp.
Flow 151: mess lỗi (Tên thẻ không duy nhất: 25/12. Kiểm tra lại trên Pancake.) -> bỏ chat, F1 tiếp.
Flow 152 F3 lỗi: Error: Tên thẻ không duy nhất: 25/12 ...
Flow 153/154/155/164/165/166 F3 lỗi: Error: F3 thiếu thông tin page và khách.
Flow 158: mess lỗi (Thẻ vừa chọn đã bị gỡ hoặc hoàn tác.)
Flow 163: mess lỗi (Tên thẻ không duy nhất: 25/12)
```
| Lỗi | Nguyên nhân thật | Vì sao “liên tục” |
|---|---|---|
| `Tên thẻ không duy nhất: 25/12` | `uniqueTag()` ném lỗi khi `settings.tags` có **≥2 thẻ cùng tên**. Hôm đó là 25/12 → thẻ ngày bị tạo trùng 2 lần trên Pancake | Thẻ 24/25 là **bắt buộc** cho mọi chat ⇒ **mọi** hội thoại đều chết ngay ở bước thẻ |
| `Thẻ vừa chọn đã bị gỡ hoặc hoàn tác.` | `tagState()` ném lỗi ngay ở nhịp render đầu tiên mà redux `selectedTags` **thiếu tạm thời** id vừa gắn (server đồng bộ lại) | Mỗi lần redux nháy là mất một khách |
| `F3 thiếu thông tin page và khách.` | `snapshotPhoneTarget(getOpenedConversationItem())` trả `null` (list đang render lại / chưa chọn hội thoại) rồi `throw new Error(...)` | Bấm F3 lúc list chưa ổn là lỗi có stack, lặp lại mỗi lần bấm |

Các dòng còn lại trong log **không phải lỗi**: `Connecting to 'wss://edge-chat.facebook.com/chat...' violates connect-src` (socket của Pancake, CSP report-only), `sendInbox: Missing last_customer_interactive_at` (cảnh báo nội bộ app), `found_in_cache / resolve at index / store_global_id` (app tra global id), `avatar ... 404`, `need fix color/text`.

## Đã sửa trong 2.0.29 (cùng file `Chia-mess-2.0.28.user.js`, `@version 2.0.29`)
1. **Thẻ trùng tên không còn giết cả chat**: `uniqueTag()` chọn theo thứ tự ưu tiên (thẻ đang gắn → thẻ còn sống → vị trí 23/24 trong `settings.tags`) và cảnh báo **một lần/phiên**: `TAG-DUP · có 2 thẻ cùng tên "25/12" (id: …) → dùng id …`.
2. **Bấm đúng ô thẻ 24/25**: `tagButton()` dùng **vị trí** trên thanh `#listShowTags` (không so tên), nên 2 nút trùng tên không còn làm ném `Có nhiều nút trùng tên thẻ`.
3. **Lấy id thật sau khi bấm**: nếu app gắn bản “sinh đôi” cùng tên, script nhận id thật, đổi khoá `want/owner/pair` rồi đi tiếp (log `TAG-DUP · thẻ "25/12" được gắn id …`), thay vì treo tới hết giờ.
4. **Tha “nháy thiếu” thẻ**: `tagState()` chỉ báo `Thẻ vừa chọn đã bị gỡ hoặc hoàn tác` khi thẻ thiếu **liên tục** quá `TAG_MISSING_GRACE_MS` (1200ms). Thẻ thật sự bị gỡ vẫn bị chặn như cũ.
5. **F3 có dự phòng**: nếu DOM chưa đọc được page/khách, lấy `selectedPageId + selectedFrom.id` từ `__pancakeReduxStore__`; nếu vẫn không có thì báo notice + `console.warn` **không ném Error có stack**.
6. Chat đã có sẵn một thẻ cùng tên với 24/25 → dùng luôn id đó, **không gắn thêm** bản trùng thứ hai (tránh lệch số thẻ cuối lượt).

### Test (jsdom)
- `preview.js`: 13/13 PASS (đóng khung bằng X và bằng Esc, không bấm nhầm nút modal khác, bỏ qua modal `display:none`, TTL hold/attempt).
- `tag.js`: 14/14 PASS (trùng tên không ném lỗi, ưu tiên id đang gắn, bỏ `is_deactive`, chọn đúng ô 23, tha nháy thiếu trong grace, quá grace vẫn báo gỡ, thẻ trở lại thì chạy tiếp).

### Việc nên làm trên Pancake
- **Xoá bớt 1 thẻ `25/12` bị trùng** (và các cặp thẻ ngày trùng khác). Script đã chịu được nhưng thẻ trùng vẫn làm báo cáo/thống kê của bạn lệch, và script chỉ cảnh báo 1 lần/phiên.
- Thẻ 24/25 phải **ghim đúng vị trí 23/24** trên thanh thẻ; nếu đổi vị trí script sẽ báo `Vị trí thẻ 24/25 đã đổi…` (trừ khi thẻ trùng tên).

---

# Vòng 3 — 2.0.30: gắn thẻ kiểu "bấm là xong"

Yêu cầu: **chỉ cần mỗi chat có thẻ 24, thẻ 25 và thẻ tên**. Không cần lớp kiểm tra chặt.

`executeTaggingLenient()` (mặc định) thay cho `executeTaggingOnly()` ở cả 3 luồng (F1 mess, clone, F3):

1. Chờ thanh thẻ có nút (tối đa 2,5s) → bấm **ô 24 và ô 25** của thanh thẻ `#listShowTags` (index 23, 24).
   - Nếu thanh thẻ ngắn/không đủ ô: dự phòng bấm theo **tên thẻ ngày** `hôm nay` và `hôm qua` (định dạng `d/m`, vd `25/12`, `24/12`).
   - Nút nào đã hiển thị trạng thái đã gắn (`aria-pressed`, `.active`, `.ellipse`) thì **không bấm** để khỏi bỏ thẻ.
   - Nếu lỡ bấm vào thẻ đang gắn (số thẻ giảm) → **bấm lại ngay 1 lần** để khôi phục.
2. Bấm **thẻ tên** = sale đang tới lượt (`peekNameTag()`), tìm trên thanh thẻ rồi trong dropdown.
   - Chat đã có thẻ tên khác → không gắn thêm (tránh 2 sale).
   - `twoTagsOnly` (đang bật "đẩy gốc") → chỉ 24/25, không gắn thẻ tên.
3. **Không còn ném lỗi vì thẻ**: hết `Tên thẻ không duy nhất`, `Thẻ vừa chọn đã bị gỡ hoàn tác`, `Có nhiều nút trùng tên thẻ`, `Thẻ chưa đúng trước khi gửi /.`.
   Chỉ dừng khi bấm Esc hoặc hội thoại **đã đổi khách** (để không gắn nhầm người).
   Mọi bất thường chỉ là 1 dòng log `[Pancake Auto] TAG · …` rồi đi tiếp (vẫn gửi `/.`).
4. Cuối lượt, nếu số thẻ **không tăng** → cảnh báo `TAG · không thấy thẻ nào được thêm ở chat này` để bạn biết thanh thẻ có vấn đề.
5. Muốn quay lại bản kiểm tra chặt: đặt `CONFIG.TAG_STRICT = true` (đầu file) — code cũ vẫn còn nguyên.

Test jsdom (`taglenient.js`, 11/11 PASS): bấm đúng ô 24, bỏ qua ô 25 đã gắn, bấm thẻ tên, `twoTagsOnly` không bấm tên, thanh thẻ ngắn thì dự phòng theo tên `25/12`, và **không ca nào ném lỗi**.

---

# Vòng 4 — 2.0.31: bỏ xác minh DOM cho thẻ + tối ưu nhiều cửa sổ

## 1. Vì sao trước đây F3 lại đòi "xác minh đúng page và khách"
Đúng như bạn nói: bản cũ xác minh **bằng thứ đang hiển thị trên DOM**:
`assertOpenedNameStill()` → `customerStatus()` → cần `.selected-customer` + **một dòng** `.conversation-list-item.selected` có avatar
`/api/v1/pages/<page>/avatar/<psid>` + ảnh `envelope.svg`. Chat không render (list đang ảo hoá/đang render lại, hoặc pane chi tiết chưa có) là **không xác minh được** → chặn F3.

## 2. Đã bỏ hẳn (2.0.31)
- F3 lấy page/khách theo thứ tự: **dòng chat đang chọn → `__pancakeReduxStore__` (selectedPageId + selectedFrom.id) → URL** (`<page>_<psid>`). Không có nhu cầu DOM.
- Gắn thẻ **không bấm nút nữa** mà gọi đúng API app đang dùng (lấy từ HAR `batmesss.har`):
  `POST /api/v1/pages/<page>/conversations/<page>_<psid>/toggle_tag`
  body `multipart/form-data`: `tag_id`, `value=1`, `psid`, `tag[id]`, `tag[description]`, `tag[text]`, `tag[color]`, `tag[lighten_color]`, `tag[is_deactive]`
  → response `{success:true, data:[...id]}`.
  Vì vậy **chat không hiển thị vẫn gắn được thẻ**, và nhanh hơn nhiều (3 request ~0.3–0.5s thay vì chờ thanh thẻ + bấm + chờ redux).
- Danh sách thẻ + id lấy từ `pages.currentSettings.tags` (hoặc `multiplePagesSettings[page]`), tên thẻ 24/25 lấy từ **chữ trên thanh thẻ**, không có thì dùng `d/m` hôm nay/hôm qua.
- API lỗi (mạng/đổi endpoint) → tự quay lại **bấm nút** như cũ, và bản bấm nút cũng **không còn `assertOpenedNameStill`**.
- `twoTagsOnly` (đang bật "đẩy gốc") vẫn chỉ gắn 24/25, không gắn thẻ tên.
- F3 khi lấy mục tiêu từ store/URL thì **bỏ qua bước gửi `/.`** (vì ô nhập chỉ có khi chat đang mở) — thẻ vẫn gắn xong.

## 3. Nhiều cửa sổ: chỗ nào làm chậm và đã sửa gì
| Nguồn tải | Bản cũ | 2.0.31 |
|---|---|---|
| Nhịp quét nền (keep-alive worker) | **200ms/cửa sổ** → 4 cửa sổ = 20 lần quét DOM/giây | `BACKGROUND_TICK_MS = 800ms` + **lệch pha 0–400ms** mỗi cửa sổ |
| MutationObserver danh sách chat | mỗi đợt mutation → quét toàn list ngay | **gộp 120ms** (`OBSERVER_DEBOUNCE_MS`) rồi quét 1 lần |
| Quét dự phòng | `setInterval` 2000ms | `IDLE_SCAN_MS = 3000ms` |
| Gắn thẻ | chờ thanh thẻ + bấm 2–3 nút + chờ redux | **3 request API**, không cần UI |
| Trùng page giữa các cửa sổ | không biết | **BroadcastChannel** nhịp 5s/cửa sổ → cảnh báo "đang chạy cùng page" |

### Cách chạy nhiều cửa sổ cho không chậm (khuyến nghị)
1. **1 page = 1 cửa sổ**. Chạy 2 cửa sổ cùng page là 2 lần quét cùng một danh sách + dễ trùng khách. Script sẽ cảnh báo.
2. **2–4 cửa sổ / 1 máy** với 2–4 page khác nhau (mỗi tab Pancake ngốn ~300–600MB RAM). Trên 4 thì chia thêm máy hoặc profile Chrome khác.
3. Đặt **giãn cách khác nhau** cho từng cửa sổ: `sendWaitMs`, `clickDelayMs`, `tagGapMs` (vd 0 / 300 / 700) để request không dồn cùng một giây.
4. Mở bằng **cửa sổ riêng** (không phải tab nền): tab bị ẩn bị Chrome bóp timer, dẫn tới "đứng im" rồi bung hàng loạt.
5. Chỉ chạy **1 script Pancake** trong mỗi cửa sổ (script tự `destroy()` bản cũ khi nạp lại).
6. Không bật keep-alive audio ở cửa sổ không dùng; chỉ cửa sổ đang chạy F1 mới cần.
7. Theo dõi log để biết tải: `[Pancake Auto] TAG-API · <cid> +N thẻ`, `PREVIEW-API success … ms X` (X tăng dần = mạng/Pancake đang mệt).

### Test (jsdom)
`tagapi.js` 11/11 PASS: F3 lấy được mục tiêu từ store **khi DOM trống**; gọi đúng URL `toggle_tag`; gắn đủ 24 + 25 + thẻ tên; body có `psid`/`value=1`/`tag[text]`; bỏ qua thẻ đã gắn; API lỗi thì chuyển sang bấm nút mà không ném lỗi; `twoTagsOnly` chỉ 2 thẻ.

---

# Vòng 5 — 2.0.32: bỏ xác minh DOM cho cả F1/F2

## Đã bỏ hẳn DOM khỏi mọi bước "xác minh đúng page/khách"
| Hàm | Trước | 2.0.32 |
|---|---|---|
| `customerStatus()` | `.selected-customer` + avatar, dòng `.conversation-list-item.selected`, tên header, `envelope.svg` | chỉ so `__pancakeReduxStore__` (`selectedId`, `selectedFrom.id`, `type`); **không có store → trả `OK`, không chặn** |
| `ensureOpenedNameMatches()` (F1 mess, F1/F2 cmt) | chờ DOM khớp 4s rồi bỏ chat | chờ store khớp (80ms/lần), khớp là đi tiếp; đo thực tế **1ms** |
| `assertOpenedNameStill()` | `getSelectedPhoneTarget` (dòng đang chọn) / tên header | chỉ so store; lệch khách mới dừng |
| `cloneSelectionMatches()` | header + dòng clone được tô sáng | store trước, DOM chỉ là dự phòng |
| `getSelectedPhoneTarget()` | dòng chat đang chọn | store trước (trả target), DOM là dự phòng |
| Tên người nhận ở khung preview (HISTORY) | so với tên header DOM | `recipientMatches()`: header trùng thì OK, không thì tin store |
| `hasPhoneIcon()` | `item?.querySelector` | chịu được target không phải element (tránh TypeError) |

## Còn DOM — nhưng không phải "xác minh danh tính"
- Bấm nút/ô nhập/thanh thẻ: đương nhiên phải có element để bấm (chat không mở thì gắn thẻ đã đi bằng API).
- `commentNavigation`: tăng khi **bạn tự bấm** sang chat khác giữa lượt (`NAV_CONFLICT`) — để không gửi nhầm; đây là phát hiện thao tác tay, không phải đọc danh tính.
- `isSomeoneViewingConversation()` (chỉ khi chưa bật "bỏ chờ").
- Phát hiện "khách mới" trong preview HISTORY (`no-history`) — đọc nội dung khung preview, không phải danh tính.

## Test (jsdom, DOM trống hoàn toàn)
`store.js` 13/13 PASS:
- Không có store → `customerStatus = OK`, `assertOpenedNameStill` **không ném lỗi**.
- Store đúng khách → OK; store khác khách → `CUSTOMER_CONFLICT` và `assertOpenedNameStill` ném lỗi (vẫn có chắn an toàn, nhưng bằng store).
- Mess trên chat COMMENT → `ROW_CONFLICT`, cmt trên COMMENT → OK.
- `cloneSelectionMatches` = true **khi DOM trống**, `getSelectedPhoneTarget` truthy, `hasPhoneIcon` không nổ.
- `ensureOpenedNameMatches` = true trong **1ms** (trước đây chờ DOM tới 4s rồi bỏ khách).

`tagapi.js` vẫn 11/11 PASS (gắn thẻ bằng API, F3 không cần DOM).

---

# Vòng 6 — 2.0.33: hết "PREVIEW-STOP NAME_UNVERIFIED" khi dòng chat không lộ danh tính

## Lỗi báo
```
PREVIEW-STOP NAME_UNVERIFIED · page=- customer=- nameOk=false
→ chưa gửi gì, bỏ comment này và chạy tiếp (không tắt F1).
```
`page=- customer=-` nghĩa là **dòng chat/comment không đọc ra được page + PSID** (không có `customer-avatar-<psid>`, không có id dạng `page_psid`, hoặc ảnh avatar bị "conflict"). Trước đây thiếu danh tính là bỏ comment luôn — dù bấm gửi thì vẫn làm được.

## Sửa
- Thêm `identityFallback(item)`: lấy page+PSID theo thứ tự **store → URL → khoá dòng**, và `snapshotPhoneTarget()` dùng nó khi `rowCustomer()` trả `null` (có gắn nhãn `identityFrom: row|store|url|rowKey`).
- `snapshotPhoneTarget()` còn suy ra `isComment` từ store khi dòng không có icon comment/mess, tránh `ROW_CONFLICT` oan.
- `processComment` và `processMess`: nếu chưa xác minh được vì **thiếu danh tính**, thử bù danh tính muộn (`identityFallback`) rồi xác minh lại; chỉ bỏ khi cả ba nguồn đều không có page/PSID (không thể gắn thẻ).
- Log có thêm `nguồn=...` để biết danh tính lấy từ đâu.

## Test (jsdom)
| Harness | Kết quả |
|---|---|
| `ident.js` (danh tính dòng chat) | **7/7 PASS** — dòng không avatar + id `page_psid` → lấy từ khoá dòng; không id + có store → lấy từ store; store COMMENT → `isComment=true`; không store → lấy từ URL; không nguồn nào → `null` (bỏ, không gửi sai) |
| `store.js` (bỏ xác minh DOM F1/F2) | **13/13 PASS** |
| `api.js` (gắn thẻ bằng API) | **8/8 PASS** |

---

# Vòng 7 — 2.0.34: không đọc được page/khách **vẫn chạy đủ quy trình**, không để trôi cmt/mess

## Nguyên tắc mới
> Không đọc được danh tính = **không xác minh**, nhưng **không bỏ lượt**. Chỉ dừng khi *đọc được* và biết chắc hội thoại đang mở là **khách khác** (`CUSTOMER_CONFLICT`) hoặc bạn tự bấm sang chat khác giữa lượt (`NAV_CONFLICT`).

## Đã sửa
| Chỗ | 2.0.33 | 2.0.34 |
|---|---|---|
| `customerStatus` | thiếu danh tính → `NO_TARGET` (chặn) | thiếu/`anon` → **`OK`**, chỉ ghi log 1 lần |
| `processComment` | `!phoneTarget.customer` → bỏ comment (`NAME_UNVERIFIED`) | luôn chạy; chỉ dừng khi `CUSTOMER_CONFLICT` |
| `processMess` | thiếu khách → bỏ chat | luôn chạy, gắn thẻ bằng bấm nút |
| `ensureOpenedNameMatches` | không có target → `false` | `true` ngay (không chờ 4s) |
| `getSelectedPhoneTarget` / `cloneSelectionMatches` / `assertOpenedNameStill` | trả `null`/`false` khi mù | coi như khớp, không chặn |
| `executeTaggingLenient` | `throw` khi thiếu khách | bỏ API, **bấm nút 24/25/tên**; strict mode cũng tự chuyển lenient |
| F3 (`runManualTagging`) | bỏ lượt khi store+URL trống | vẫn gắn thẻ bằng bấm nút trên thanh thẻ |
| `isCloneMess` | phải khớp khách | mù danh tính → nhận dòng MESS **duy nhất** trong clone list |

## Đọc bù danh tính từ chính app (không cần DOM)
`adoptAttemptIdentity()`: khi đang gửi preview mà chưa biết page/PSID, script đọc **request `private_replies`** do Pancake tự gửi (`/api/v1/pages/<page>/conversations/<page>_<psid>/messages`, field `from_id`) và nhận luôn page + PSID thật. Từ đó mọi bước sau (đối soát preview, tìm dòng trong clone list, gắn thẻ bằng API) đều dùng danh tính thật, khoá đối soát cũng được cập nhật.

## Test (jsdom)
| Harness | Kết quả |
|---|---|
| `noident.js` (dòng mù danh tính) | **17/17 PASS** — dòng không id/avatar/store: vẫn có khoá sổ sách, `customerStatus=OK`, `getSelectedPhoneTarget` + `cloneSelectionMatches` không chặn, gắn thẻ **không gọi API** mà bấm nút, `processComment` **không** dừng vì danh tính, và đọc được `page_psid` từ request preview |
| `ident.js` | **7/7 PASS** |
| `store.js` | **13/13 PASS** |
| `api.js` | **8/8 PASS** |

---

# Vòng 8 — 2.0.35: sửa ghim nhầm — con có SĐT không được ghim mà ghim con khác

## Nguyên nhân
Ghim (bookmark) là **click chuột trên hội thoại đang mở**. Từ 2.0.32–2.0.34 script bỏ hết xác minh DOM nên không còn ai kiểm tra "hội thoại đang mở có đúng con cần ghim không". Ba lỗi cộng lại:
1. **Ghim vào con đang mở, không phải con mục tiêu** — khi Pancake chưa kịp chuyển chat (hoặc đã chuyển sang chat kế), script vẫn mở drawer Thông tin hội thoại và bấm bookmark → ghim con khác, còn con có SĐT thì trượt.
2. `bookmarkAfterPhoneSend` **bắt buộc thấy ô nhập trống** sau khi gửi `/.`; không thấy là bỏ luôn bước ghim → con có SĐT mất ghim.
3. `processCloneMess` ghim khi **bất kỳ dòng đang chọn** trong clone list có icon SĐT (dòng chọn cũ còn sót) → ghim con khác.
4. Drawer "Thông tin hội thoại" có thể còn **nội dung của hội thoại trước** (React giữ node) → bấm bookmark là ghim con cũ.
5. Khi phát hiện sai hội thoại, `waitPhoneTarget` ném lỗi → rơi vào catch chung → `rememberSkipKey` **bỏ vĩnh viễn** con có SĐT đó.

## Đã sửa
- Thêm `targetChatState(expected)` → `'open' | 'other' | 'unknown'`: **store là nguồn chính** (`selectedId` = `<page>_<psid>`, chấp nhận cả hậu tố `__N`), khi store mù thì dùng chính dòng đã bấm (`rowItem`, có trong `snapshotPhoneTarget`) so với dòng đang chọn.
- `getSelectedPhoneTarget` trả `null` khi `'other'`; `ensurePhoneBookmark.check()` **chặn cứng** trước mỗi lần mở drawer và trước click.
- `bookmarkAfterPhoneSend`: bỏ điều kiện ô nhập trống (chỉ là dấu hiệu phụ), chỉ cần đúng hội thoại.
- `processCloneMess`: chỉ ghim khi **chính dòng vừa bấm** có icon SĐT.
- Drawer: nếu thấy đang mở sẵn (`info.on`) thì **đóng rồi mở lại** để chắc chắn là dữ liệu của hội thoại hiện tại.
- `waitPhoneTarget` trả `'OTHER'` thay vì ném; `processMess`/`processComment` bỏ **lượt đó** (không ghim, không gửi `.`) nhưng **không** `rememberSkipKey` → lần sau làm lại được.
- `hasPhoneIcon` nhận rộng hơn: `img[src*="phone-green"]` (không chỉ `.tag-wrap img[src$=...]`).
- Log có `đích=<page>_<psid> · trạng thái=open|other|unknown` để biết ngay vì sao không ghim.

## Test (jsdom)
`ghim.js` **13/13 PASS** (drawer mô phỏng đúng cấu trúc, bấm được thật):
- store đúng khách → `open` → **có** click bookmark, trả `true`.
- store đang mở con khác → `other` → **0 click**, `tryPhoneBookmark=false`, `bookmarkAfterPhoneSend=false`, `waitPhoneTarget='OTHER'`.
- store mù + dòng đang chọn đúng → `open` → có ghim; dòng đang chọn là con khác → `other` → 0 click.
- store mù + không có dòng nào chọn → `unknown` → không chặn (đúng yêu cầu "không đọc được vẫn chạy").

Tổng: `ghim` 13 + `noident` 17 + `ident` 7 + `store` 13 + `api` 8 = **58/58 PASS**.

---

# Vòng 9 — 2.0.36: hai **thang id** khác nhau — hết "hội thoại đang mở không phải dòng có SĐT"

## Bằng chứng từ DOM thật
```
<div id="122198371154857440_1172676371812950" class="conversation-list-item selected">
  <img src="/api/v1/pages/675541385634278/avatar/41111564658487920" class="customer-avatar-41111564658487920">
```
- **id dòng / cid hội thoại**: `122198371154857440_1172676371812950`
- **cặp avatar**: `675541385634278 / 41111564658487920`

→ Hai bộ số **không cùng thang id** (khách nhắn nhiều page: avatar lấy từ một page khác). Từ 2.0.35 script so `cid` với cặp avatar nên luôn ra `other` → luôn báo "hội thoại đang mở không phải dòng có SĐT" và **bỏ ghim** con có SĐT. Lỗi do mình so sai, không phải do Pancake.

## Đã sửa
- `customer` có thêm `space` (`'cid'` = khoá dòng/store/URL, `'psid'` = cặp avatar/`selectedFrom.id`).
- `storeMatchesCustomer()` chỉ so **trong cùng thang id**: `cid ↔ cid`, `psid ↔ psid`; khác thang thì trả `null` (không kết luận) thay vì `false` → không báo "khác khách" oan.
- `targetChatState()` gộp nhiều tín hiệu: `selectedId ↔ id dòng`, `selectedFrom.id ↔ psid khách`, rồi mới tới dòng đang chọn; **một tín hiệu "đúng" là đủ** để coi là `open`.
- `waitPhoneTarget()` khi ra `other` thì **chờ hết thời gian** (store có thể cập nhật chậm) rồi mới kết luận.
- `tagViaApi()`: nếu hội thoại đang mở chính là mục tiêu thì gọi API bằng **đúng cid của app** (`selectedId`), không dùng cặp avatar → không 404, không gắn nhầm page.

## Test (jsdom, dựng đúng DOM thật ở trên)
`haispace.js` **16/16 PASS**:
| Kiểm tra | Kết quả |
|---|---|
| khách lấy từ avatar → `space='psid'`, khoá dòng là cid | PASS |
| store `selectedId=cid dòng`, `selectedFrom.id=psid avatar` → `storeMatchesCustomer=true`, `customerStatus=OK`, `targetChatState=open` | PASS |
| ca này **có ghim** (trước đây bị chặn) | PASS |
| gắn thẻ API gọi `/pages/122198371154857440/conversations/122198371154857440_1172676371812950/toggle_tag`, `psid=1172676371812950` | PASS |
| mở **con khác** → `storeMatchesCustomer=false`, `other`, `waitPhoneTarget='OTHER'`, **0 click ghim** | PASS |

`all.js` **26/26 PASS** (hồi quy: store cùng thang id, mù danh tính, gắn thẻ API 3 lần, twoTagsOnly, API lỗi → bấm nút, ghim đúng/khác khách, đọc bù danh tính từ preview, `processComment` không dừng vì danh tính).

---

# Vòng 10 — 2.0.37: ghim vẫn nhầm con khác — do khung "Thông tin hội thoại" còn nội dung CŨ

## Kiểm tra lại từ đầu (theo yêu cầu)
1. Ghim **không có API**: quét toàn bộ 17 file HAR, endpoint hội thoại chỉ có `toggle_tag`, `mark_unread`, `messages`, `fill_admin_name`… **không có** `pin`/`bookmark`. ⇒ Ghim là **click UI** trên hội thoại đang mở.
2. Nên sai ở 3 chỗ: (a) đang mở con khác, (b) **khung Thông tin hội thoại đang hiển thị khách của hội thoại TRƯỚC** (antd Drawer giữ DOM, nội dung cập nhật sau → bấm ngay là ghim con cũ), (c) nút bookmark bị lấy từ **drawer khác** đang còn mounted.
3. 2.0.35/2.0.36 chỉ kiểm "hội thoại đang mở đúng chưa" — **không kiểm nội dung drawer**, nên vẫn ghim con cũ. Đây là lỗi thật.

## Đã sửa
- `avatarPsidOf()` đọc PSID avatar của **dòng** và của **drawer** (cùng thang id, so được chính xác).
- `infoDrawerShowsTarget()`: drawer chỉ được coi là đúng khi **avatar trùng PSID với dòng cần ghim**; không có avatar thì so **tên khách** trong drawer. Chờ tới 2,5 s cho drawer cập nhật; **không khớp → không click**, log rõ `dòng=<psid> · drawer=<psid>`.
- `getPhoneBookmarkStateIn(drawer)`: chỉ lấy nút bookmark **trong đúng drawer vừa xác minh** (không quét toàn trang) → không thể bấm nút của drawer khác.
- `rowLooksPinned()`: dòng đã có `is-pinned`/`img.pinned-icon` thì **coi như xong, không click** (click nữa là BỎ ghim).
- Sau khi click: xác nhận lại **trên chính dòng** (`is-pinned`); nếu drawer bật mà dòng không hiện ghim thì cảnh báo kèm danh sách dòng đang có dấu ghim.
- Đóng drawer cũ: chờ thật sự đóng (`!openInfoDrawer()`) rồi mới mở lại.
- Log mới: `PHONE · ghim <cid> · dòng=<psid> · drawer=<psid>`.
- Clone list khi mù danh tính: chỉ nhận dòng khớp **khoá hội thoại** hoặc khi clone list **chỉ có đúng 1 dòng** (trước đây nhận mọi dòng MESS → có thể ghim nhầm).

## Test (jsdom)
`drawer.js` **8/8 PASS**:
- drawer còn khách CŨ (psid khác) → **0 click**, trả `false`.
- drawer cập nhật đúng khách sau 500 ms → **có click**, trả `true`.
- dòng đã `is-pinned` → **không click lại**, trả `true`.
- drawer không có avatar + sai tên → chặn; đúng tên → cho phép.

Hồi quy: `haispace.js` 16/16, `all.js` 26/26 ⇒ **50/50 PASS**.
