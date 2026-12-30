/* VERSION 2.7.8: Bỏ lọc ngày ở addon; giữ bước hoàn tất QUÉT/ĐẨY SERVER. */
/* VERSION 2.7.6: QuotaExceededError cannot stop scanning; checkpoint uses extension storage plus session RAM, never Facebook setItem. */
/* VERSION 2.7.5: Bounded scan requests, exact timestamp pagination, visible retry/pause diagnostics and positive EOF confirmation. Failed scans never trigger automatic filtering/upload. */
/* RELEASE HIỆN TẠI 2.7.0: Căn hai cụm mật khẩu/tên hồ sơ và trạng thái lưu; giữ toàn bộ chức năng và ghi chú lịch sử. */
function _0x3cbd(_0x15b4df, _0x44da10) {
  const _0x1a240a = _0x1a24();
  return (
    (_0x3cbd = function (_0x3cbd30, _0x1350d0) {
      _0x3cbd30 = _0x3cbd30 - 0xc8;
      let _0x7c9041 = _0x1a240a[_0x3cbd30];
      return _0x7c9041;
    }),
    _0x3cbd(_0x15b4df, _0x44da10)
  );
}
(function (_0x58cd3f, _0x364206) {
  const _0x1c1f32 = _0x3cbd,
    _0x3b8133 = _0x58cd3f();
  while (!![]) {
    try {
      const _0x2e5e2e =
        (-parseInt(_0x1c1f32(0x1c5)) / 0x1) *
          (parseInt(_0x1c1f32(0x121)) / 0x2) +
        (-parseInt(_0x1c1f32(0x1d5)) / 0x3) *
          (-parseInt(_0x1c1f32(0x196)) / 0x4) +
        (-parseInt(_0x1c1f32(0x12f)) / 0x5) *
          (parseInt(_0x1c1f32(0xce)) / 0x6) +
        (-parseInt(_0x1c1f32(0xfc)) / 0x7) *
          (-parseInt(_0x1c1f32(0xfb)) / 0x8) +
        (-parseInt(_0x1c1f32(0x139)) / 0x9) *
          (parseInt(_0x1c1f32(0xe4)) / 0xa) +
        -parseInt(_0x1c1f32(0x16c)) / 0xb +
        (-parseInt(_0x1c1f32(0xd9)) / 0xc) *
          (-parseInt(_0x1c1f32(0x180)) / 0xd);
      if (_0x2e5e2e === _0x364206) break;
      else _0x3b8133["push"](_0x3b8133["shift"]());
    } catch (_0x15f58c) {
      _0x3b8133["push"](_0x3b8133["shift"]());
    }
  }
})(_0x1a24, 0xeb8cb),
  $(document)["ready"](() => {
    const _0x3f5650 = _0x3cbd;
    var _0x4cb4fa = new URL(location[_0x3f5650(0x193)]),
      _0x4b70ac = _0x4cb4fa[_0x3f5650(0x137)][_0x3f5650(0x17d)](
        _0x3f5650(0x133)
      ),
      _0x5d53da = _0x4cb4fa["searchParams"][_0x3f5650(0x17d)](_0x3f5650(0x131)),
      _0x54629e = [],
      _0x1223a6 = [],
      _0x443a99 = null,
      _0x3e40c7 = null,
      _0x35563d = [],
      _0x54fbe4 = 0x0,
      _0x287550 = 0x0,
      _0x3ed302 = 0x0,
      _0x160ef6 = [],
      _0x53bf44 = [],
      _0x43bff4 = {};

    /**
     * BẢN SỬA 2026-10-12: Khóa callback/retry QUÉT theo PHIÊN QUÉT + PAGE ID.
     * Khi TỰ ĐỘNG QUÉT TIẾP đổi sang PAGE mới, các request/setTimeout còn treo của
     * PAGE cũ tuyệt đối không được ghi khách trở lại #list_customer, cập nhật next_url
     * hoặc kết thúc nhầm lượt quét mới. Mỗi lần bắt đầu/tiếp tục quét tạo generation mới;
     * STOP cũng tăng generation để vô hiệu toàn bộ callback cũ đang bay.
     */
    let _armktSeenScanCustomers = new Set();
    /* 2.1.9: QUÉT BỔ SUNG — kế hoạch của lượt quét hiện tại do máy chủ trả (scan_plan_get). mode 'incremental': đọc ① Bây giờ → B,
     * nhảy qua ② B → A (khoảng đang gửi RMKT), đọc ③ A → điểm dừng S, tới S coi là QUÉT XONG. mode 'full': quét đầy đủ như cũ.
     * Kế hoạch đi theo vị trí quét (checkpoint) nên QUÉT TIẾP / khôi phục sau tải lại giữ nguyên; không có máy chủ → quét đầy đủ. */
    let _armktQbs = null;
    function _armktQbsMake(pageId, plan) {
      const page = String(pageId || ''), started = Date.now();
      if (!plan || plan.mode !== 'incremental') return { v: 1, page, mode: 'full', startedMs: started, reason: String(plan?.label || '') };
      const n = x => Math.max(0, Math.floor(Number(x) || 0));
      const q = n(plan.q_ms), stop = n(plan.stop_ms) || q, a = n(plan.a_ms), b = n(plan.b_ms);
      if (!q || !stop) return { v: 1, page, mode: 'full', startedMs: started, reason: 'Chưa có mốc' };
      return { v: 1, page, mode: 'incremental', startedMs: started, q, stop, a: a > q && b >= a ? a : 0, b: a > q && b >= a ? b : 0,
        seg: 1, n1: 0, n3: 0, r1: 0, r3: 0, skipped: 0, old: n(plan.old_count) };
    }
    function _armktQbsFor(pageId) { return _armktQbs && String(_armktQbs.page) === String(pageId) ? _armktQbs : null; }
    window.__armktQbsState = () => _armktQbs ? Object.assign({}, _armktQbs) : null;
    /* Nút QUÉT ĐẦY ĐỦ trên thẻ quét: lần QUÉT kế tiếp của PAGE này bỏ qua kế hoạch bổ sung. */
    window.__armktQbsFull = function (pageId) {
      const page = String(pageId || $('#page_select').val() || '').replace(/\D+/g, '');
      if (!page) return;
      window.__armktQbsForceFull = page;
      const start = () => document.getElementById('search_customer')?.click();
      if (String($('#fchat_ai_scan').val()) === '1') { document.getElementById('fchat_ai_stop_scan')?.click(); setTimeout(start, 600); }
      else start();
    };
    let _armktScanGeneration = 0;
    let _armktActiveScanPageId = "";
    function _armktNormalizeScanPageId(_armktValue) {
      return String(_armktValue == null ? "" : _armktValue).replace(/\D+/g, "");
    }
    function _armktBeginScanSession(_armktPageId) {
      _armktScanGeneration += 1;
      _armktActiveScanPageId = _armktNormalizeScanPageId(_armktPageId);
      window.ArmktScanRecovery?.nativeStarted(_armktPageId);
      try { /* 3.1.8: bắt đầu quét → bỏ thẻ KẾT QUẢ của PAGE trước (đã đẩy xong, đã lấy / trả khách, không có khách). Thẻ báo đẩy chưa xong / đẩy lỗi giữ nguyên. */
        const _armktOldCard=document.getElementById('armkt_server_customer_status');
        if(_armktOldCard&&(/\bis-(?:server-)?success\b/.test(_armktOldCard.className)||/KHÔNG C(?:Ó|ÒN) KHÁCH/.test(_armktOldCard.textContent))){_armktOldCard.textContent='';_armktOldCard.classList.add('d-none');}
      } catch(_) {}
      try { for(const line of String($('#list_customer').val()||'').split(/\r?\n/)){const uid=line.split('|')[0].trim();if(uid)_armktSeenScanCustomers.add(uid);} } catch(_) {}
      _armktScanProgress(_armktPageId,'loading','Đang lấy danh sách từ Facebook…');
      return _armktScanGeneration;
    }
    function _armktInvalidateScanSession() {
      window.ArmktRecovery?.cancel('scan_network','user');window.ArmktRecovery?.cancel('scan_start_network','user');
      _armktScanGeneration += 1;
      _armktActiveScanPageId = "";
    }
    function _armktIsCurrentScanSession(_armktPageId, _armktGeneration) {
      const _armktPid = _armktNormalizeScanPageId(_armktPageId);
      if (!_armktPid || !_armktActiveScanPageId) return false;
      if (Number(_armktGeneration) !== Number(_armktScanGeneration)) return false;
      if (_armktPid !== _armktActiveScanPageId) return false;
      try {
        const _armktSelected = _armktNormalizeScanPageId($("#page_select").val());
        if (_armktSelected && _armktSelected !== _armktPid) return false;
      } catch (_) {}
      try {
        if (String($("#fchat_ai_scan").val()) !== "1") return false;
      } catch (_) {}
      return true;
    }
    /* 3.1.8: đang quét thì khóa ô chọn PAGE và ô ID PAGE: đổi PAGE giữa chừng là lượt quét bị bỏ ngang, mất khách vừa quét. Xét đúng phiên quét đang chạy
     * nên quét xong / dừng / lỗi / tải lại là mở ngay. inert chỉ chặn chuột và bàn phím: lệnh từ web đổi PAGE bằng mã vẫn chạy như cũ. */
    function _armktLockPageWhileScanning() {
      const on=_armktIsCurrentScanSession(_armktActiveScanPageId,_armktScanGeneration),select=document.getElementById('page_select');
      const box=select?.closest('.armkt-page-select-control'),id=document.getElementById('page_id_input');
      if(!box||!id||box.inert===on)return;
      if(on&&window.__armktPageSelectDropdownOpen)try{$(select).select2('close');}catch(_){}
      box.inert=id.inert=on;box.style.opacity=id.style.opacity=on?'.55':'';
      let note=document.getElementById('armkt_page_lock_note');
      if(!note){note=document.createElement('div');note.id='armkt_page_lock_note';note.textContent='🔒 Đang quét PAGE này. Bấm DỪNG để chọn PAGE khác.';note.style.cssText='margin-top:6px;font-size:12.5px;line-height:1.5;color:var(--ar-muted)';id.closest('.armkt-page-id-row').after(note);}
      note.hidden=!on;
    }
    setInterval(_armktLockPageWhileScanning,250);

    /**
     * BẢN SỬA 2026-10-12: Reset TOÀN BỘ bộ nhớ nghiệp vụ của một lượt QUÉT mới.
     * Trước đây giao diện #list_customer được đưa về 0 nhưng _0x54629e/_0x1223a6
     * vẫn giữ object khách của PAGE trước. Khi bộ lọc hoặc callback khác chạy lại,
     * dữ liệu cũ có thể dựng ngược danh sách PAGE trước vào PAGE mới.
     * Hàm này chỉ dùng khi bắt đầu một lượt QUÉT MỚI; QUÉT TIẾP không gọi để vẫn
     * giữ đúng dữ liệu/con trỏ của lượt đang dở.
     */
    function _armktResetFreshScanMemory(_armktPageId) {
      _armktInvalidateScanSession();
      _armktSeenScanCustomers.clear();
      try { _0x54629e.length = 0; } catch (_) { _0x54629e = []; }
      try { _0x1223a6.length = 0; } catch (_) { _0x1223a6 = []; }
      try { _0x35563d.length = 0; } catch (_) { _0x35563d = []; }
      _armktClearScanCheckpoint();
      try {
        const _armktWrite = () => {
          $("#list_customer").val("");
          _0x2cbae8(0);
        };
        if (typeof window.__armktWithNativeScanListWrite === "function") {
          window.__armktWithNativeScanListWrite(_armktWrite);
        } else {
          _armktWrite();
        }
      } catch (_) {}
      try { $("#list_tag").empty(); } catch (_) {}
      try {
        window.__armktScanListOwnerPageId = _armktNormalizeScanPageId(_armktPageId);
        window.__armktScanListOwnerStartedAt = Date.now();
      } catch (_) {}
      return true;
    }
    window.__armktResetNativeScanStateForNewPage = function (_armktPageId) {
      return _armktResetFreshScanMemory(_armktPageId);
    };
    /* 2.3.6: Bộ lọc (lọc theo ngày ở Demo, nút LỌC ở Full) chỉ sửa ô #list_customer, mảng quét _0x1223a6/_0x54629e vẫn giữ mọi khách.
     * Trả về MẢNG MỚI gồm đúng các khách có UID đang nằm trong ô (UID lấy như _0x50f0d3).
     * Ô trống, hoặc có dòng không tìm được khách tương ứng (dán tay / lấy từ server) → null: giữ nguyên ô. */
    function _armktListedScanNodes(_armktNodes) {
      const _armktUid = (_n) => { try { return String(_n.all_participants.edges[0].node.messaging_actor.id || ""); } catch (_) { return ""; } };
      const _armktWanted = new Set();
      String($("#list_customer").val() || "").split(/\r?\n/).forEach((_l) => {
        const _u = _l.replace(/[\u200B\u200C\u200D\u2060\uFEFF]/g, "").split("|")[0].trim();
        if (_u) _armktWanted.add(_u);
      });
      if (!_armktWanted.size || !Array.isArray(_armktNodes)) return null;
      const _armktHave = new Set(_armktNodes.map(_armktUid));
      for (const _u of _armktWanted) if (!_armktHave.has(_u)) return null;
      return _armktNodes.filter((_n) => _armktWanted.has(_armktUid(_n)));
    }
    _0x4db29a();
    _0x5d53da === "automkt-tamlag" && _0x4b966e(_0x4b70ac || "");
    $(document)["on"]("click", _0x3f5650(0x102), async function (_0x2c0476) {
      const _0x3ec50c = _0x3f5650;
      var _0x4925b5 = $(this)["attr"](_0x3ec50c(0x148)),
        _0x105cc7 = chrome["runtime"]["id"];
      _0x351bfe(_0x4925b5, _0x105cc7);
    }),
      $(document)["on"]("change", _0x3f5650(0xfe), async function (_0x43c94c) {
        const _0x4254ca = _0x3f5650;
        let _0x29f417 = document[_0x4254ca(0x1b7)](_0x4254ca(0x138)),
          _0xa6d78e = document[_0x4254ca(0x1b7)](_0x4254ca(0xfa));
        _0x403f4e(_0xa6d78e);
        for (
          let _0x2a0a1b = 0x0;
          _0x2a0a1b < _0x29f417[_0x4254ca(0x16e)][_0x4254ca(0xf8)];
          _0x2a0a1b++
        ) {
          const _0x297908 = _0x29f417[_0x4254ca(0x16e)][_0x2a0a1b];
          let _0xb1ca51 = URL["createObjectURL"](_0x297908),
            _0x408a3a = document["createElement"](_0x4254ca(0x124));
          _0x408a3a[_0x4254ca(0x198)][_0x4254ca(0xe6)](_0x4254ca(0x1ce)),
            (_0x408a3a[_0x4254ca(0xe9)] = _0xb1ca51),
            _0xa6d78e[_0x4254ca(0x158)](_0x408a3a);
        }
      }),
      $(document)["on"](
        _0x3f5650(0x16f),
        _0x3f5650(0x123),
        async function (_0x881cd7) {
          const _0x2ca0c7 = _0x3f5650;
          var _0x5bf9a9 = this[_0x2ca0c7(0x1bc)];
          let _0x488f42 = parseInt(
            _0x400337(_0x5bf9a9[_0x2ca0c7(0x1c3)]("\x0a"))[_0x2ca0c7(0xf8)]
          );
          _0x2cbae8(_0x488f42);
          if (_0x5bf9a9[_0x2ca0c7(0xf8)] === 0x0)
            $(_0x2ca0c7(0x17a))[_0x2ca0c7(0x1ae)](_0x2ca0c7(0x19f));
          else $(_0x2ca0c7(0x17a))["removeClass"](_0x2ca0c7(0x19f));
        }
      ),
      $(document)["on"]("change", _0x3f5650(0xf3), async function (_0x34f40f) {
        const _0x1027a3 = _0x3f5650;
        $(this)[_0x1027a3(0x125)]() == 0x2
          ? ($(_0x1027a3(0xf0))[_0x1027a3(0x130)](_0x1027a3(0x19f)),
            $(_0x1027a3(0x150))[_0x1027a3(0x130)](_0x1027a3(0x19f)))
          : ($("#filter_box")["addClass"]("d-none"),
            $(_0x1027a3(0x150))[_0x1027a3(0x1ae)]("d-none"),
            $(_0x1027a3(0x15d))["addClass"](_0x1027a3(0x19f)),
            (_0x1223a6 = _0x54629e),
            _0x50f0d3(_0x1223a6));
      }),
      $(document)["on"](
        _0x3f5650(0x18f),
        _0x3f5650(0x195),
        async function (_0x4c1d81) {
          const _0x504e8e = _0x3f5650;
          $(this)["is"](_0x504e8e(0x13c))
            ? $(_0x504e8e(0x103))[_0x504e8e(0x130)](_0x504e8e(0x19f))
            : ($("#tag_filter_box")["addClass"](_0x504e8e(0x19f)),
              $(_0x504e8e(0x118))["removeClass"](_0x504e8e(0x1a0)),
              $("#all_tag")["prop"]("checked", ![]),
              $("#no_tag")[_0x504e8e(0xdb)](_0x504e8e(0x166), ![]));
        }
      ),
      $(document)["on"](
        _0x3f5650(0x18f),
        _0x3f5650(0x1c1),
        async function (_0x329c47) {
          const _0x447af5 = _0x3f5650;
          $(this)["is"](_0x447af5(0x13c))
            ? $(_0x447af5(0x118))["addClass"](_0x447af5(0x1a0))
            : $(_0x447af5(0x118))[_0x447af5(0x130)](_0x447af5(0x1a0));
        }
      ),
      $(document)["on"]("click", _0x3f5650(0x118), function (_0x19f0bb) {
        const _0x52dcb8 = _0x3f5650;
        $(this)[_0x52dcb8(0x162)](_0x52dcb8(0x1a0));
        const _0x5f4417 = $(_0x52dcb8(0x118)),
          _0x4fccca = $(".btn-tag.active");
        if (
          Array[_0x52dcb8(0x11c)](_0x5f4417)[_0x52dcb8(0xf8)] ===
          Array[_0x52dcb8(0x11c)](_0x4fccca)[_0x52dcb8(0xf8)]
        )
          $(_0x52dcb8(0x1c1))[_0x52dcb8(0xdb)](_0x52dcb8(0x166), !![]);
        else $(_0x52dcb8(0x1c1))[_0x52dcb8(0xdb)](_0x52dcb8(0x166), ![]);
      }),
      $(document)["on"](
        _0x3f5650(0xea),
        "#message_success",
        function (_0x4e5761) {
          const _0x27b315 = _0x3f5650;
          $(this)[_0x27b315(0x1ae)](_0x27b315(0x1a0)),
            $(_0x27b315(0x1c7))[_0x27b315(0x1ae)]("d-none"),
            $(_0x27b315(0x1aa))["removeClass"](_0x27b315(0x19f)),
            $("#message_failure")[_0x27b315(0x130)](_0x27b315(0x1a0));
        }
      ),
      $(document)["on"](
        _0x3f5650(0xea),
        "#message_failure",
        function (_0x4c4470) {
          const _0x4c5e6a = _0x3f5650;
          $(this)["addClass"](_0x4c5e6a(0x1a0)),
            $(_0x4c5e6a(0x1aa))[_0x4c5e6a(0x1ae)](_0x4c5e6a(0x19f)),
            $(_0x4c5e6a(0x1c7))[_0x4c5e6a(0x130)](_0x4c5e6a(0x19f)),
            $(_0x4c5e6a(0x1ca))["removeClass"]("active");
        }
      ),
      $(document)["on"](
        _0x3f5650(0xea),
        _0x3f5650(0x176),
        function (_0x197045) {
          const _0x4077f5 = _0x3f5650;
          if (
            !$("#list_customer_sending_success")[_0x4077f5(0x155)](
              _0x4077f5(0x19f)
            )
          ) {
            var _0xd57d4 = $(_0x4077f5(0x1aa))[_0x4077f5(0x125)]();
            navigator[_0x4077f5(0xec)][_0x4077f5(0xf6)](_0xd57d4);
          }
          if (!$(_0x4077f5(0x1c7))[_0x4077f5(0x155)]("d-none")) {
            var _0xd57d4 = $(_0x4077f5(0x1c7))[_0x4077f5(0x125)]();
            navigator[_0x4077f5(0xec)][_0x4077f5(0xf6)](_0xd57d4);
          }
        }
      ),
      $(document)["on"](
        _0x3f5650(0xea),
        _0x3f5650(0x150),
        function (_0x2dd76d) {
          const _0x381524 = _0x3f5650;

          window.__armktNativeFilter.run();
        }
      ),
      $(document)["on"](
        _0x3f5650(0xea),
        _0x3f5650(0x1bb),
        async function (_0x4e8f47) {
          const _0x7c268f = _0x3f5650;
          $(_0x7c268f(0x15d))[_0x7c268f(0x1ae)](_0x7c268f(0x19f));
        }
      ),
      $(document)["on"]("change", _0x3f5650(0x18a), async function (_0x5cd22f) {
        const _0xcb83a6 = _0x3f5650;
        var _0x20edda = $(this)[_0xcb83a6(0x125)]();
        if (_0x20edda) {
          var _0x3ae42e = _0x20edda[_0xcb83a6(0x1c3)]("-"),
            _0x2d60ba =
              _0x3ae42e[0x2] + "-" + _0x3ae42e[0x1] + "-" + _0x3ae42e[0x0];
          $("div#from_time_interaction_container\x20span")["text"](_0x2d60ba);
        } else $(_0xcb83a6(0xf1))[_0xcb83a6(0xf5)](_0xcb83a6(0x13b));
      }),
      $(document)["on"](
        _0x3f5650(0x18f),
        "#to_time_interaction",
        async function (_0x1929c7) {
          const _0x5bd61b = _0x3f5650;
          var _0x41ede2 = $(this)[_0x5bd61b(0x125)]();
          if (_0x41ede2) {
            var _0x394086 = _0x41ede2[_0x5bd61b(0x1c3)]("-"),
              _0x3f7518 =
                _0x394086[0x2] + "-" + _0x394086[0x1] + "-" + _0x394086[0x0];
            $("div#to_time_interaction_container\x20span")[_0x5bd61b(0xf5)](
              _0x3f7518
            );
          } else $(_0x5bd61b(0xf9))[_0x5bd61b(0xf5)](_0x5bd61b(0x13b));
        }
      ),
      $(document)["on"](
        _0x3f5650(0xea),
        _0x3f5650(0x17a),
        async function (_0x1c3de5) {
          const _0x2ad1e3 = _0x3f5650;
          if ($(_0x2ad1e3(0x146))["val"]() == "") {
            alert(_0x2ad1e3(0xd7)), $(_0x2ad1e3(0x146))[_0x2ad1e3(0x182)]();
            return;
          }
          _0x1223a6[_0x2ad1e3(0xf8)] === 0x0 && (_0x1223a6 = _0x54629e);
          let _0x4e29d0 = $(_0x2ad1e3(0x108))[_0x2ad1e3(0xf5)]();
          $(_0x2ad1e3(0x13a))[_0x2ad1e3(0x125)](_0x4e29d0),
            $("#step_1_container")[_0x2ad1e3(0x1ae)](_0x2ad1e3(0x19f)),
            $(_0x2ad1e3(0x1a8))[_0x2ad1e3(0x1ae)](_0x2ad1e3(0x1a0)),
            $(_0x2ad1e3(0x15d))["addClass"](_0x2ad1e3(0x19f)),
            $(_0x2ad1e3(0xfd))[_0x2ad1e3(0x130)](_0x2ad1e3(0x19f)),
            $(_0x2ad1e3(0x14d))[_0x2ad1e3(0x130)](_0x2ad1e3(0x19f)),
            $(_0x2ad1e3(0xd4))[_0x2ad1e3(0x130)](_0x2ad1e3(0x19f)),
            $(_0x2ad1e3(0x12d))[_0x2ad1e3(0x130)](_0x2ad1e3(0x19f)),
            $(_0x2ad1e3(0x105))["removeClass"](_0x2ad1e3(0x1a0)),
            $("#warning_message")[_0x2ad1e3(0x130)]("d-none");
        }
      ),
      $(document)["on"]("click", _0x3f5650(0x14d), async function (_0x44251f) {
        const _0x410414 = _0x3f5650;
        $(_0x410414(0x12d))[_0x410414(0x1ae)](_0x410414(0x19f)),
          $(_0x410414(0x105))[_0x410414(0x1ae)]("active"),
          $(_0x410414(0xd4))[_0x410414(0x1ae)]("d-none"),
          $(_0x410414(0x17a))[_0x410414(0x130)](_0x410414(0x19f)),
          $(_0x410414(0xdc))["removeClass"](_0x410414(0x19f)),
          $(".step.step-2")["removeClass"](_0x410414(0x1a0));
      }),
      $(document)["on"]("click", _0x3f5650(0x10c), async function (_0x10d516) {
        const _0x555604 = _0x3f5650;
        location[_0x555604(0x163)]();
      }),
      $(document)["on"](
        _0x3f5650(0xea),
        _0x3f5650(0xc9),
        async function (_0x32c738) {
          const _0x140ce3 = _0x3f5650;
          $(_0x140ce3(0x14d))[_0x140ce3(0x1ae)]("d-none"),
            $(_0x140ce3(0xfd))[_0x140ce3(0x1ae)](_0x140ce3(0x19f)),
            $("#step_3_container")[_0x140ce3(0x1ae)]("d-none"),
            $(_0x140ce3(0x1a8))["addClass"]("active"),
            $(_0x140ce3(0x17a))["removeClass"](_0x140ce3(0x19f)),
            $(_0x140ce3(0x12d))[_0x140ce3(0x130)](_0x140ce3(0x19f)),
            $(_0x140ce3(0x1ac))["removeClass"](_0x140ce3(0x1a0)),
            $(_0x140ce3(0x149))["removeClass"]("d-none");
        }
      ),
      $(document)["on"](
        _0x3f5650(0xea),
        _0x3f5650(0x149),
        async function (_0x25f795) {
          const _0x28a146 = _0x3f5650;
          $(_0x28a146(0x12d))[_0x28a146(0x1ae)](_0x28a146(0x19f)),
            $(_0x28a146(0x1ac))[_0x28a146(0x1ae)](_0x28a146(0x1a0)),
            $(_0x28a146(0x100))[_0x28a146(0x130)](_0x28a146(0x19f)),
            $(".step.step-2")[_0x28a146(0x130)](_0x28a146(0x1a0)),
            $(_0x28a146(0xe5))["removeClass"](_0x28a146(0x19f)),
            $("#btn_continue_send_message_step_3")[_0x28a146(0x1ae)](
              _0x28a146(0x19f)
            ),
            $(_0x28a146(0xc9))["addClass"](_0x28a146(0x19f)),
            $(_0x28a146(0x13f))[_0x28a146(0x125)](0x1),
            _0x1a0a1b();
        }
      ),
      $(document)["on"](
        _0x3f5650(0xea),
        "#continue_search_customer",
        async function () {
          const _armktRecoveryToken = window.ArmktScanRecovery?.startToken() || "", _armktStartGeneration = _armktScanGeneration;
          try{await _armktScanStartGuard(this);}catch(e){window.__armktScanStartFailed?.(e);if(!e?.armktCancelled)ArmktCommerce.showError(_armktFriendlyScanError(e),{scope:"scan_access"});return;}
          try {
            const saved=_armktReadScanCheckpoint();
            if(saved?.page_id&&window.ArmktScanRecovery)await window.ArmktScanRecovery.beforeStart(saved.page_id);
            if(_armktStartGeneration!==_armktScanGeneration){window.ArmktScanRecovery?.pause("Đã dừng quét theo yêu cầu.");return;} // đã bấm DỪNG lúc còn đang kiểm quyền / kiểm nhật ký quét
            if(window.ArmktScanRecovery&&!window.ArmktScanRecovery.isCurrent(_armktRecoveryToken))return;
            if(saved?.page_id&&String(document.getElementById("page_select")?.value||document.getElementById("page_id_input")?.value||"").replace(/\D+/g,"")!==String(saved.page_id)){window.ArmktScanRecovery?.pause("Đã dừng lượt quét cũ do PAGE thay đổi.");return;}
          } catch(e) { window.__armktScanStartFailed?.(e);ArmktCommerce.showError(e.message,{scope:"scan_journal"}); return; }
          const _0x469503 = _0x3f5650;
          $(this)
            [_0x469503(0xdf)](_0x469503(0x18c))
            ["addClass"](_0x469503(0x19f)),
            $(this)
              [_0x469503(0xdf)](_0x469503(0xff))
              [_0x469503(0x130)](_0x469503(0x19f)),
            $(_0x469503(0x1d4))["val"](0x1);
          var _0x3e6390 = _armktReadScanCheckpoint();
          _armktQbs = _0x3e6390?.qbs && String(_0x3e6390.qbs.page) === String(_0x3e6390.page_id) ? Object.assign({}, _0x3e6390.qbs) : null; // 2.1.9
          _0x3e6390?.["page_id"] && (_0x3e6390?.[_0x469503(0x1b5)] || _0x3e6390?.retry_start === true)
            ? _0x438d3d(
                _0x3e6390[_0x469503(0xf7)],
                _0x3e6390["before_call"],
                0,
                null,
                0,
                _armktBeginScanSession(_0x3e6390[_0x469503(0xf7)])
              )
            : ($(_0x469503(0x18c))["removeClass"]("d-none"),
              $(_0x469503(0xff))[_0x469503(0x1ae)](_0x469503(0x19f)),
              alert("Không\x20có\x20dữ\x20liệu\x20để\x20tiếp\x20tục!"));
        }
      ),
      $(document)["on"](
        _0x3f5650(0xea),
        "#fchat_ai_stop_scan",
        async function () {
          const _0x4b997b = _0x3f5650;
          window.ArmktScanRecovery?.pause("Đã dừng quét theo yêu cầu." );
          _armktScanStoppedCard(); // 2.7.1: trước khi hủy phiên quét (giữ đúng generation của lượt vừa dừng)
          _armktInvalidateScanSession(),
          $(_0x4b997b(0x1d4))[_0x4b997b(0x125)](0x0),
            $(_0x4b997b(0x18c))["removeClass"](_0x4b997b(0x19f)),
            $(_0x4b997b(0xff))["addClass"](_0x4b997b(0x19f));
        }
      ),
      $(document)["on"]("click", "#search_customer", async function () {
        const _armktRecoveryToken = window.ArmktScanRecovery?.startToken() || "", _armktStartGeneration = _armktScanGeneration;
        try{await _armktScanStartGuard(this);}catch(e){window.__armktScanStartFailed?.(e);if(!e?.armktCancelled)ArmktCommerce.showError(_armktFriendlyScanError(e),{scope:"scan_access"});return;}
        const _0x2f9636 = _0x3f5650;

        // PATCH v2.0.4: Fanpage đang hiển thị là nguồn chính khi QUÉT.
        // Trước đây code ưu tiên #page_id_input nên ID cũ được tự khôi phục có thể
        // khác PAGE đang hiển thị; kết quả là lần quét đầu trả về 0. Chọn PAGE
        // thủ công phát sinh change nên lần sau mới chạy đúng.
        //
        // Bản sửa luôn đồng bộ ID input theo PAGE thực tế đang chọn trước khi quét.
        // Nếu danh sách PAGE chưa có lựa chọn thì mới dùng ID nhập tay làm fallback.
        var _0x31b793 = $(_0x2f9636(0x146))["val"]();
        _0x31b793 = _0x31b793 ? String(_0x31b793)["trim"]() : "";
        var _0xarmktInputPageId = $("#page_id_input")["val"]();
        _0xarmktInputPageId = _0xarmktInputPageId
          ? String(_0xarmktInputPageId)["trim"]()
          : "";
        if (!_0x31b793) _0x31b793 = _0xarmktInputPageId;
        if (_0x31b793 && _0xarmktInputPageId !== _0x31b793) {
          $("#page_id_input")["val"](_0x31b793);
          try { $("#page_id_input")["trigger"]("input"); } catch (_armktSyncInputError) {}
          try { $("#page_id_input")["trigger"]("change"); } catch (_armktSyncChangeError) {}
        }
        if (!_0x31b793)
          return (
            alert("Vui\x20lòng\x20chọn\x20Page\x20hoặc\x20nhập\x20ID\x20PAGE!"),
            $("#page_select")["focus"](),
            ![]
          );
        /* 2.1.9: hỏi máy chủ cách quét (bổ sung / đầy đủ); không trả lời trong 8 giây → quét đầy đủ như cũ. */
        if(window.__armktQbsFetching)return;
        let _armktPlan=null;
        try{
          window.__armktQbsFetching=true;
          const _armktForce=String(window.__armktQbsForceFull||'')===String(_0x31b793);window.__armktQbsForceFull='';
          if(typeof window.__armktQbsGetPlan==='function')_armktPlan=await Promise.race([window.__armktQbsGetPlan(_0x31b793,_armktForce),new Promise(r=>setTimeout(()=>r(null),8000))]);
        }catch(_){_armktPlan=null;}finally{window.__armktQbsFetching=false;}
        try {
          if(_armktStartGeneration!==_armktScanGeneration){window.ArmktScanRecovery?.pause("Đã dừng quét theo yêu cầu.");return;} // đã bấm DỪNG lúc còn chờ máy chủ trả lời cách quét
          if(window.ArmktScanRecovery)await window.ArmktScanRecovery.beforeStart(_0x31b793);
          if(_armktStartGeneration!==_armktScanGeneration){window.ArmktScanRecovery?.pause("Đã dừng quét theo yêu cầu.");return;}
          if(window.ArmktScanRecovery&&!window.ArmktScanRecovery.isCurrent(_armktRecoveryToken))return;
          if(String(document.getElementById("page_select")?.value||document.getElementById("page_id_input")?.value||"").replace(/\D+/g,"")!==String(_0x31b793)){window.ArmktScanRecovery?.pause("Đã dừng lượt quét cũ do PAGE thay đổi.");return;}
        } catch(e) { window.__armktScanStartFailed?.(e);ArmktCommerce.showError(e.message,{scope:"scan_journal"}); return; }
        $(_0x2f9636(0x1d4))[_0x2f9636(0x125)](0x1);
        /* Một lượt QUÉT MỚI phải bắt đầu với bộ nhớ khách hoàn toàn rỗng. */
        _armktResetFreshScanMemory(_0x31b793);
        _armktQbs=_armktQbsMake(_0x31b793,_armktPlan); // 2.1.9
        $(this)[_0x2f9636(0xdf)](_0x2f9636(0x18c))["addClass"]("d-none"),
          $(this)[_0x2f9636(0xdf)](_0x2f9636(0xff))[_0x2f9636(0x130)]("d-none"),
          $("#fchat_ai_stop_scan")["removeClass"](_0x2f9636(0x19f)),
          $(_0x2f9636(0x114))["removeClass"]("d-none"),
          $(this)
            [_0x2f9636(0xdf)](".fchat_ai_loading_send")
            [_0x2f9636(0x130)](_0x2f9636(0x19f)),
          (typeof window.__armktWithNativeScanListWrite === "function"
            ? window.__armktWithNativeScanListWrite(() => $(_0x2f9636(0x123))[_0x2f9636(0x125)](""))
            : $(_0x2f9636(0x123))[_0x2f9636(0x125)]("")),
          _0x2cbae8(0x0),
          _0x31b793
            ? _0x438d3d(
                _0x31b793,
                null,
                0,
                null,
                0,
                _armktBeginScanSession(_0x31b793)
              )
            : (alert("Vui\x20lòng\x20thử\x20lại!!"),
              location[_0x2f9636(0x163)]());
      }),
      $(document)["on"](
        _0x3f5650(0x18f),
        "#sending_order",
        async function (_0x12cd90) {
          const _0x13aef7 = _0x3f5650;
          /* 2.3.6: chỉ sắp xếp các khách đang có trong ô (sau lọc), trên mảng mới; không dựng lại khách đã lọc bỏ. */
          if (!["1", "2"].includes(String($("#sending_order").val() || ""))) return; /* 2 thứ tự hiện có đều theo danh sách đang thấy, không xếp lại theo giờ nhắn */
          const _armktOrderList = _armktListedScanNodes(_0x1223a6);
          if (!_armktOrderList) return;
          _armktOrderList[_0x13aef7(0xf8)] > 0x0 &&
            ($(_0x13aef7(0x15c))[_0x13aef7(0x125)]() == 0x2
              ? _armktOrderList[_0x13aef7(0x1b1)]((_0x12e50e, _0x4d53ad) => {
                  const _0x22749d = _0x13aef7,
                    _0xa551bb = parseInt(
                      _0x12e50e[_0x22749d(0x145)][_0x22749d(0xcc)][0x0][
                        _0x22749d(0x106)
                      ]
                    ),
                    _0x323527 = parseInt(
                      _0x4d53ad[_0x22749d(0x145)][_0x22749d(0xcc)][0x0][
                        "timestamp_precise"
                      ]
                    );
                  return _0x323527 - _0xa551bb;
                })
              : _armktOrderList[_0x13aef7(0x1b1)]((_0x107398, _0x26904e) => {
                  const _0xb5624a = _0x13aef7,
                    _0x10537b = parseInt(
                      _0x107398[_0xb5624a(0x145)][_0xb5624a(0xcc)][0x0][
                        "timestamp_precise"
                      ]
                    ),
                    _0x37e69c = parseInt(
                      _0x26904e[_0xb5624a(0x145)][_0xb5624a(0xcc)][0x0][
                        _0xb5624a(0x106)
                      ]
                    );
                  return _0x10537b - _0x37e69c;
                }),
            _0x50f0d3(_armktOrderList));
        }
      ),
      $(document)["on"](
        _0x3f5650(0xea),
        "#btn_pause_send_message",
        async function (_0x54e559) {
          const _0x5bf976 = _0x3f5650;
          $(this)[_0x5bf976(0x1ae)](_0x5bf976(0x19f)),
            $("#btn_continue_send_message_step_3")[_0x5bf976(0x130)](
              _0x5bf976(0x19f)
            ),
            $(_0x5bf976(0xc9))[_0x5bf976(0x130)](_0x5bf976(0x19f)),
            $(_0x5bf976(0x13f))[_0x5bf976(0x125)](0x0);
        }
      ),
      $(document)["on"](
        _0x3f5650(0xea),
        "#btn_continue_send_message_step_3",
        async function (_0x42eb56) {
          const _0x291345 = _0x3f5650;
          $(this)[_0x291345(0x1ae)](_0x291345(0x19f)),
            $(_0x291345(0xc9))[_0x291345(0x1ae)]("d-none"),
            $(_0x291345(0xe5))[_0x291345(0x130)]("d-none"),
            $(_0x291345(0x13f))[_0x291345(0x125)](0x1),
            _0x1a0a1b();
        }
      ),
      $(document)["on"](
        _0x3f5650(0xea),
        "#btn_send_message",
        async function (_0xf0d2fc) {
          const _armktLaunchAtClick = window.__armktSendNowLaunch || null;
          function assertOriginalLaunch() {
            if (_armktLaunchAtClick && (_armktLaunchAtClick.cancelled || window.__armktSendNowLaunch !== _armktLaunchAtClick)) throw new Error('Lượt khởi chạy cũ đã kết thúc; bỏ qua phản hồi đến muộn.');
          }
          try {
          assertOriginalLaunch();
          const _0x5c21fa = _0x3f5650;
          $(_0x5c21fa(0x13f))["val"](0x1);
          const _0x592b7e = $(_0x5c21fa(0x1a3))[_0x5c21fa(0x125)](),
            _0xe54185 = $("#page_select")[_0x5c21fa(0x125)](),
            _0xe82edb = $("#image_url")[_0x5c21fa(0x125)](),
            _0x4b2718 = $(_0x5c21fa(0x123))[_0x5c21fa(0x125)](),
            _0x174dd0 = $(_0x5c21fa(0x13a))[_0x5c21fa(0x125)](),
            _0x30a6ba = _0x400337(_0x4b2718[_0x5c21fa(0x1c3)]("\x0a"));
          if (_0x174dd0 <= 0x0 || !_0x174dd0) throw new Error('Danh sách khách hàng đang trống.');
          if (!_0x592b7e)
            return (
              $(_0x5c21fa(0x1a3))[_0x5c21fa(0x182)](),
              (()=>{throw new Error(_0x5c21fa(0x10b));})(),
              ![]
            );
          const _0x537577 = await _0x3dbcd7(_0x5c21fa(0x14f), _0x4b70ac);
          assertOriginalLaunch();
          _0x3e40c7 = _0x537577[_0x5c21fa(0x14b)];
          const _0x5a4f47 = document["getElementById"]("image_file");
          if (_0x5a4f47[_0x5c21fa(0x16e)]["length"] > 0x0) {
            if (_0x3e40c7 == 0x0) return (()=>{throw new Error(_0x5c21fa(0x12e));})(), ![];
          }
          if (_0x537577[_0x5c21fa(0x1c0)] == 0x0)
            return (()=>{throw new Error(_0x5c21fa(0x185));})(), ![];
          if (_0x537577[_0x5c21fa(0x1c0)] < _0x30a6ba[_0x5c21fa(0xf8)])
            return (()=>{throw new Error(_0x5c21fa(0xeb));})(), ![];
          if (_0x3e40c7 == 0x0 && _0xe82edb)
            return (
              alert(
                "Vui\x20lòng\x20nâng\x20cấp\x20gói\x20dịch\x20vụ\x20để\x20có\x20thể\x20gửi\x20ảnh\x20đính\x20kèm!"
              ),
              ![]
            );
          const _0x288bdc = await _0x3bb290(
            _0xe54185,
            $(_0x5c21fa(0x146))["find"](_0x5c21fa(0x1b6))[_0x5c21fa(0xf5)](),
            _0x592b7e,
            _0xe82edb,
            _0x4b70ac
          );
          assertOriginalLaunch();
          if (_0x288bdc["status"] != _0x5c21fa(0x161)) throw new Error(String(_0x288bdc.message || 'Không tạo được lượt gửi.'));
          _0x288bdc["status"] == _0x5c21fa(0x161) &&
            ((_0x3ed302 = _0x288bdc[_0x5c21fa(0x190)]),
            $(_0x5c21fa(0x12d))[_0x5c21fa(0x1ae)](_0x5c21fa(0x19f)),
            $(_0x5c21fa(0x1ac))[_0x5c21fa(0x1ae)](_0x5c21fa(0x1a0)),
            $(_0x5c21fa(0x100))[_0x5c21fa(0x130)](_0x5c21fa(0x19f)),
            $(_0x5c21fa(0x1a8))["removeClass"](_0x5c21fa(0x1a0)),
            $(_0x5c21fa(0xe5))[_0x5c21fa(0x130)](_0x5c21fa(0x19f)),
            _0x1a0a1b());
          } catch(error) {
            var launch = _armktLaunchAtClick;
            if (launch) launch.error = String(error && error.message || error);
            else alert(error && error.message ? error.message : String(error));
          }
        }
      );
    function _0x5ab949(_0x220928) {
      const _0x8c646f = _0x3f5650;
      _0x220928["related_page_thread"] &&
        _0x220928["related_page_thread"][_0x8c646f(0x16b)]["nodes"][
          _0x8c646f(0xf8)
        ] > 0x0 &&
        _0x220928["related_page_thread"]["custom_thread_labels"][
          _0x8c646f(0xcc)
        ][_0x8c646f(0x1b9)]((_0x28191b) => {
          const _0x20d39c = _0x8c646f;
          if (!_0x35563d[_0x20d39c(0x13d)](_0x28191b[_0x20d39c(0x17c)])) {
            _0x35563d["push"](_0x28191b[_0x20d39c(0x17c)]);
            const _0x1892e9 = $(_0x20d39c(0x147))[_0x20d39c(0xf5)](
              _0x28191b["name"]
            );
            $(_0x20d39c(0x1af))[_0x20d39c(0x158)](_0x1892e9);
          }
        });
    }
    function _0x1a0a1b() {
        try {
            if (typeof window.__armktStartBackgroundCampaign === "function") {
                window.__armktStartBackgroundCampaign();
                return;
            }
        } catch (_armktBackgroundStartError) {}
        return _0x1a0a1b_original();
    }
    function _0x1a0a1b_original() {
      const _0x14cac7 = _0x3f5650;
      var _0x5e9027 = _0x27c869($("#limit_message_sent")[_0x14cac7(0x125)]()),
        _0x2e2672 = $(_0x14cac7(0x123))["val"](),
        _0x35ece0 = $(_0x14cac7(0x12a))[_0x14cac7(0xf5)](),
        _0x15068d = _0x400337(_0x2e2672["split"]("\x0a")),
        _0x14aa63 = $(_0x14cac7(0x146))["val"](),
        _0xe48027 = $("#messages")[_0x14cac7(0x125)](),
        _0x27899d = $(_0x14cac7(0x171))[_0x14cac7(0x125)](),
        _0x125d06 = $(_0x14cac7(0x1c6))["val"](),
        _0x5eeb51 = $("#to_time")[_0x14cac7(0x125)]();
      +_0x5e9027 < _0x15068d[_0x14cac7(0xf8)]
        ? $(_0x14cac7(0x15b))[_0x14cac7(0xf5)](_0x110105(_0x5e9027))
        : $(_0x14cac7(0x15b))["text"](_0x110105(_0x15068d[_0x14cac7(0xf8)]));
      if (+_0x35ece0 >= +_0x5e9027 || _0x5e9027 <= 0x0 || !_0x5e9027) {
        $(_0x14cac7(0x12a))[_0x14cac7(0xf5)](_0x35ece0),
          $(_0x14cac7(0x15b))[_0x14cac7(0xf5)](_0x35ece0),
          _0x5cadd2();
        return;
      }
      var _0x20ffcd;
      function _0x340ca0() {
        const _0x399b97 = _0x14cac7;
        if ($(_0x399b97(0x13f))[_0x399b97(0x125)]() == 0x0) {
          _0x5cadd2();
          if (typeof window.__armktClearReliableTimer === "function")
            window.__armktClearReliableTimer(_0x20ffcd);
          else clearTimeout(_0x20ffcd);
          return;
        }
        if (!_0x15068d[_0x54fbe4] || _0x54fbe4 >= +_0x5e9027) {
          _0x5cadd2(), _0x22a0fe(_0x4b70ac, _0x3ed302);
          if (typeof window.__armktClearReliableTimer === "function")
            window.__armktClearReliableTimer(_0x20ffcd);
          else clearTimeout(_0x20ffcd);
          return;
        }
        var _0x411ead = _0x391bc3(_0x15068d[_0x54fbe4]),
          _0x2c59ea = _0x29b718(_0x15068d[_0x54fbe4]),
          _0x484e57 = _0x4bdfb5(_0x15068d[_0x54fbe4]);
        _0x145be3(
          _0x411ead,
          _0x2c59ea,
          _0x484e57,
          _0x14aa63,
          _0xe48027,
          _0x3e40c7,
          _0x27899d
        ),
          _0x54fbe4++;
        var _0x528c9d = ![];
        _0x287550 < 0x64
          ? _0x287550++
          : ((_0x528c9d = !![]), (_0x287550 = 0x1));
        localStorage[_0x399b97(0x181)](_0x399b97(0x11e) + _0x3ed302, _0x287550);
        _0x528c9d && _0x22a0fe(_0x4b70ac, _0x3ed302);
        var _0x10d101 = _0x2bd240(+_0x125d06, +_0x5eeb51) * 0x3e8;
        try { window.__armktSetNextWaitSeconds(_0x10d101); } catch (e) {}
        _0x20ffcd = typeof window.__armktScheduleReliableTimer === "function"
          ? window.__armktScheduleReliableTimer(_0x340ca0, _0x10d101)
          : setTimeout(_0x340ca0, _0x10d101);
      }
      _0x340ca0();
    }
    // 4.4.11: synchronous filter commits an exact immutable receipt, not a spinner guess.
    let _armktFilterReceipt=null;
    window.__armktNativeFilter={
      receipt:()=>_armktFilterReceipt,
      preview:function(sourceText){
        const select=document.getElementById('page_select'),pageId=String(select?.value||'').replace(/\D+/g,''),pageLabel=String(select?.selectedOptions?.[0]?.textContent||'').trim();
        return String(sourceText||'').split(/\r?\n/).map(line=>line.trim()).filter(Boolean).filter(line=>{
          const fields=line.split('|'),uid=fields[0].trim(),name=String(fields[1]||'').trim();
          return /^\d{5,16}$/.test(uid)&&uid!==pageId&&(!name||name!==pageLabel&&!/^(?:người dùng facebook|facebook user)$/i.test(name));
        }).join('\n');
      },
      run:function(){
        const list=document.getElementById('list_customer'),select=document.getElementById('page_select');
        if(!list||!select)throw new Error('Danh sách hoặc PAGE chưa sẵn sàng để lọc.');
        const pageId=String(select.value||'').replace(/\D+/g,''),sourceText=String(list.value||'');
        if(!pageId||document.getElementById('fchat_ai_scan')?.value==='1')throw new Error('Chờ quét xong PAGE trước khi lọc.');
        const text=window.__armktNativeFilter.preview(sourceText),customers=text?text.split('\n'):[];list.value=text;
        const count=document.getElementById('coutInbox');if(count)count.textContent=customers.length.toLocaleString('vi-VN');
        document.querySelectorAll('#btn_filter_message .spinner-border').forEach(n=>n.classList.add('d-none'));
        document.querySelectorAll('#btn_filter_message .icon-filter').forEach(n=>n.classList.remove('d-none'));
        document.getElementById('notification_message_filter')?.classList.remove('d-none');
        _armktFilterReceipt=Object.freeze({id:crypto.randomUUID(),pageId,token:Number(window.__armktStep1Requirements?.getFilterResultToken?.())||0,sourceText,text,customerCount:customers.length,completedAt:Date.now()});
        window.dispatchEvent(new CustomEvent('armkt_native_filter_committed',{detail:_armktFilterReceipt}));
        return _armktFilterReceipt;
      }
    };
    function _0x50f0d3(_0x1c7dd4) {
      const _0x48a0bf = _0x3f5650;
      if (_0x1c7dd4[_0x48a0bf(0xf8)] == 0x0) {
        $("#list_customer")[_0x48a0bf(0x125)](""),
          $("#btn_next_step")[_0x48a0bf(0x1ae)](_0x48a0bf(0x19f)),
          _0x2cbae8(0x0);
        return;
      }
      $(_0x48a0bf(0x17a))[_0x48a0bf(0x130)](_0x48a0bf(0x19f));
      let _0x5f10e9 = "",
        _0x26b1b4 = $(_0x48a0bf(0x146))[_0x48a0bf(0x125)]();
      for (
        var _0x5c9dd4 = 0x0;
        _0x5c9dd4 < _0x1c7dd4[_0x48a0bf(0xf8)];
        _0x5c9dd4++
      ) {
        let _0x1a9feb = !![],
          _0x2eccdf =
            _0x1c7dd4[_0x5c9dd4][_0x48a0bf(0x135)][_0x48a0bf(0x1a7)][0x0][
              _0x48a0bf(0x167)
            ]["messaging_actor"]["id"],
          _0x54de0b =
            _0x1c7dd4[_0x5c9dd4]["all_participants"][_0x48a0bf(0x1a7)][0x0][
              _0x48a0bf(0x167)
            ][_0x48a0bf(0xe0)][_0x48a0bf(0x17c)],
          _0x3f9984 =
            _0x1c7dd4[_0x5c9dd4][_0x48a0bf(0x145)][_0x48a0bf(0xcc)][0x0]?.[
              _0x48a0bf(0x106)
            ],
          _0xf228b7 = new Date(parseInt(_0x3f9984)),
          _0x33a292 = _0x140fb8(_0xf228b7);
        _0x54de0b &&
          ((_0x2eccdf["length"] > 0x10 ||
            _0x26b1b4 == _0x2eccdf ||
            _0x54de0b ==
              $(_0x48a0bf(0x146))
                [_0x48a0bf(0xdf)](_0x48a0bf(0x1b6))
                [_0x48a0bf(0xf5)]() ||
            _0x54de0b == "Người\x20dùng\x20Facebook" ||
            _0x54de0b == _0x48a0bf(0x164) ||
            _0x54de0b == "Facebook\x20user" ||
            _0x54de0b == _0x48a0bf(0x1c8)) &&
            (_0x1a9feb = ![]),
          _0x1a9feb &&
            ((_0x5f10e9 += _0x2eccdf + "|" + _0x54de0b + "|" + _0x33a292),
            (_0x5f10e9 += "\x0a")));
      }
      if (_0x5f10e9) {
        try {
          _0x5f10e9 = typeof window.__armktNormalizeCustomerListOuter === "function"
            ? window.__armktNormalizeCustomerListOuter(_0x5f10e9)
            : _0x5f10e9.replace(/^[\s\u200B\u200C\u200D\u2060\uFEFF]+|[\s\u200B\u200C\u200D\u2060\uFEFF]+$/gu, "");
        } catch (_armktTrimError) {}
        $("#list_customer")[_0x48a0bf(0x125)](_0x5f10e9);
        let _0x19c551 = _0x400337(_0x5f10e9[_0x48a0bf(0x1c3)]("\x0a"))[
          _0x48a0bf(0xf8)
        ];
        _0x2cbae8(_0x19c551);
      }
    }
    function _0x4db29a() {
      const _0x3a07e8 = _0x3f5650;
      $(_0x3a07e8(0x17b))
        [_0x3a07e8(0x156)]({
          type: _0x3a07e8(0x1d2),
          value: chrome[_0x3a07e8(0x17e)]["getManifest"]()["version"],
          id: _0x3a07e8(0x122),
        })
        [_0x3a07e8(0xca)](_0x3a07e8(0x16d));
    }
    async function _0x4b966e(_0x125b86){ try{ return await _0xc3edaa(_0x125b86||"" ); }catch(e){ console.error(e); } }
    async function _0x3dbcd7(_0xe8ae23, _0x6f0229){
      // Legacy compatibility fields are available only after real server validation.
      await ArmktCommerce.requireUiAccess({openActivation:true});
      const u = String(_0xe8ae23||" ");
      if (u.includes("check-user")) {
        return { data: true, user_fid: (_0x6f0229||" ") };
      }
      if (u.includes("check-extension")) {
        return { data: true };
      }
      if (u.includes("extension")) {
        return { shop_package: 1, user_number: 999999 };
      }
      return { data: true };
    }
    async function _0xc3edaa(_0x5e125d) {
      try { await ArmktCommerce.requireUiAccess({openActivation:true}); } catch (_) { return false; }
      const _0x4da397 = _0x3f5650;
      $[_0x4da397(0x17d)](
        chrome["runtime"][_0x4da397(0x1a5)](_0x4da397(0xe3)),
        function (_0x137bfd) {
          const _0x306dcb = _0x4da397;
          var _0x5beeed = document[_0x306dcb(0xed)](_0x306dcb(0x1a2));
          _0x5beeed.innerHTML = _0x137bfd;
          // Resolve bundled images before inserting the popup into Facebook.
          // Relative src paths otherwise load from facebook.com, not the addon.
          _0x5beeed.querySelectorAll('img[data-armkt-resource]').forEach(function (image) {
            image.src = chrome.runtime.getURL(image.getAttribute('data-armkt-resource'));
          });
          document.body.appendChild(_0x5beeed);
          $(_0x306dcb(0x14a))[_0x306dcb(0x125)](_0x5e125d);
          // The popup fetch may finish before later manifest scripts register Bootstrap.
          const _armktOpenDeadline = Date.now()+5000;
          (function _armktOpenWhenReady(){
            const modal = document.getElementById("myModalABC");
            if(!modal || !modal.isConnected)return;
            if(typeof window.jQuery?.fn?.modal!=="function"){
              if(Date.now()<_armktOpenDeadline){setTimeout(_armktOpenWhenReady,50);return;}
              ArmktCommerce.showError("Chưa khởi tạo được giao diện tiện ích. Tải lại Facebook (F5); nếu vẫn lỗi, cập nhật tiện ích rồi thử lại.");return;
            }
            const _armktPriorBackdrops = new Set(document.querySelectorAll(".modal-backdrop"));
            $(modal)["modal"]({backdrop:"static",keyboard:!1})["modal"]("show");
            document.querySelectorAll(".modal-backdrop").forEach(node=>{if(!_armktPriorBackdrops.has(node))node.classList.add("armkt-addon-backdrop");});
          })();
        }
      ).fail(function(){
        ArmktCommerce.showError("Không tải được giao diện tiện ích. Tải lại Facebook (F5); nếu vẫn lỗi, cập nhật tiện ích rồi thử lại.");
      }),
        _0x2ca5b2();
    }
    function _0x403f4e(_0x23b0df) {
      const _0x927e0d = _0x3f5650;
      _0x23b0df[_0x927e0d(0x126)] = "";
    }
    function _0x400337(_0x3f6f18) {
      const _0x90132e = _0x3f5650;
      return _0x3f6f18[_0x90132e(0x1cb)](
        (_0x1bee6d) => _0x1bee6d["trim"]() !== ""
      );
    }
    var interactionDateTimeFormatter;
    function _0x140fb8(date) {
      if (!Number.isFinite(date.getTime())) return '';
      if (!interactionDateTimeFormatter) {
        interactionDateTimeFormatter = new Intl.DateTimeFormat('en-GB', {
          timeZone: 'Asia/Ho_Chi_Minh',
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23',
        });
      }
      const parts = Object.fromEntries(interactionDateTimeFormatter.formatToParts(date).map(part => [part.type, part.value]));
      return parts.hour + ':' + parts.minute + ' ' + parts.day + '/' + parts.month + '/' + parts.year;
    }
    function _0x351bfe(_0x4e161c, _0x983557) {
      const _0x2941b5 = _0x3f5650;
      $[_0x2941b5(0x1d1)]({
        url: _0x2941b5(0x15a),
        type: "POST",
        mode: _0x2941b5(0x110),
        data: { token: _0x4e161c, chromeExId: _0x983557 },
      })
        ["done"](function (_0x52e942) {
          const _0x14d7a7 = _0x2941b5;
          _0x52e942[_0x14d7a7(0x1d0)] === !![]
            ? window[_0x14d7a7(0x16a)]("https://www.facebook.com/?ref=automkt-tamlag")
            : alert(_0x52e942["message"]);
        })
        [_0x2941b5(0x1c4)](function () {
          const _0x4cf550 = _0x2941b5;
          alert(_0x4cf550(0xdd));
        });
    }
    function _0x391bc3(_0x33ff9e) {
      const _0x28d997 = _0x3f5650;
      return _0x33ff9e[_0x28d997(0x1c3)]("|")[0x0];
    }
    function _0x29b718(_0x28b7cc) {
      const _0x5961f0 = _0x3f5650;
      return _0x28b7cc[_0x5961f0(0x1c3)]("|")[0x1];
    }
    function _0x4bdfb5(_0x64dd4a) {
      return _0x64dd4a["split"]("|")[0x2];
    }
    async function _0x368b4b(
      _0x413c09,
      _0x23201c,
      _0x4d3d11,
      _0x3f19ff,
      _0x25d9a1,
      _0x3840c1
    ) {
      const _0x3ac13c = _0x3f5650;
      // ====== PATCH (2026-02-05): allow caller to know send result (true/false)
      // - Giữ nguyên hành vi cũ (caller có thể bỏ qua return).
      // - Khi cần (BẮT BUỘC GỬI KÈM ẢNH), caller dùng return để dừng gửi nếu ảnh lỗi.
      var _clhSendOk = false;
      try {
        (_0x43bff4["__req"] = _0x22ecae()),
          (_0x43bff4[_0x3ac13c(0x1a6)] = _0x2f47a9());
        const _0x7444b0 = Math["floor"](
            Math[_0x3ac13c(0x1ab)]() * 0x5af3107a4000
          ),
          _0x2dc84f = new Date(),
          _0xbb4e0a = {
            client: _0x3ac13c(0x165),
            source: "source:page_unified_inbox",
            action_type: "ma-type:user-generated-message",
            timestamp: _0x2dc84f[_0x3ac13c(0x18e)](),
            message_id: _0x7444b0,
            offline_threading_id: _0x7444b0,
            "specific_to_list[0]": _0x3ac13c(0x144) + _0x413c09,
            "specific_to_list[1]": "fbid:\x20" + _0x3f19ff,
            other_user_fbid: _0x413c09,
            request_user_id: _0x3f19ff,
            __user: _0x43bff4[_0x3ac13c(0x160)],
            __a: _0x43bff4[_0x3ac13c(0x109)],
            __req: _0x43bff4["__req"],
            __csr: _0x43bff4[_0x3ac13c(0x178)],
            __beoa: 0x0,
            __pc: _0x43bff4["__pc"],
            __ccg: _0x43bff4[_0x3ac13c(0xd1)],
            __rev: _0x43bff4[_0x3ac13c(0x1bf)],
            __hsi: _0x43bff4[_0x3ac13c(0x194)],
            __hs: _0x43bff4["__hs"],
            __comet_req: _0x43bff4["__comet_req"],
            __spin_r: _0x43bff4["__spin_r"],
            __spin_b: _0x43bff4[_0x3ac13c(0x15f)],
            __spin_t: Date["now"](),
            __s: _0x43bff4[_0x3ac13c(0x1a6)],
            __usid: _0x43bff4[_0x3ac13c(0x197)],
            dpr: _0x43bff4[_0x3ac13c(0xd8)],
            fb_dtsg: _0x43bff4[_0x3ac13c(0x159)],
            jazoest: _0x43bff4[_0x3ac13c(0x154)],
            lsd: _0x43bff4[_0x3ac13c(0x111)],
            ephemeral_ttl_mode: 0x0,
            has_attachment:
              _0x3840c1 &&
              Object[_0x3ac13c(0xd2)](_0x3840c1)[_0x3ac13c(0xf8)] > 0x0
                ? !![]
                : ![],
          };
        _0x3840c1 &&
          Object["keys"](_0x3840c1)[_0x3ac13c(0xf8)] > 0x0 &&
          (_0xbb4e0a[_0x3ac13c(0x184)] = _0x3840c1),
          _0x25d9a1 && (_0xbb4e0a[_0x3ac13c(0x142)] = _0x25d9a1),
          $["ajax"]({
            type: _0x3ac13c(0xc8),
            async: ![],
            url: _0x3ac13c(0x11f),
            headers: { "Content-Type": _0x3ac13c(0xde) },
            contentType: _0x3ac13c(0x127),
            data: _0xbb4e0a,
            success: function (_0x5a425f) {
              const _0x291b34 = _0x3ac13c;
              _0x5a425f = JSON[_0x291b34(0x153)](
                _0x5a425f[_0x291b34(0x1a4)](_0x291b34(0x1d7), "")
              );

              // Quy ước: coi là OK khi KHÔNG có lỗi và có payload/data hợp lệ.
              // (Giữ logic cũ cập nhật success/failure list.)
              try {
                _clhSendOk = !_0x5a425f[_0x291b34(0x136)] && !!_0x5a425f[_0x291b34(0x132)];
              } catch (e) {
                _clhSendOk = false;
              }
              _0x5a425f[_0x291b34(0x136)] &&
                !_0x5a425f[_0x291b34(0x132)] &&
                !_0x53bf44[_0x291b34(0x13d)](_0x413c09) &&
                (_0x53bf44[_0x291b34(0x14e)](_0x413c09),
                _0x961ec6(_0x413c09, _0x23201c, _0x4d3d11));
              if (
                !_0x5a425f[_0x291b34(0x136)] &&
                _0x5a425f[_0x291b34(0x132)] &&
                !_0x160ef6[_0x291b34(0x13d)](_0x413c09)
              ) {
                var _0x161783 = _0x27c869(
                  $(_0x291b34(0x13a))[_0x291b34(0x125)]()
                );
                _0x38967b(_0x54fbe4, +_0x161783),
                  _0x160ef6[_0x291b34(0x14e)](_0x413c09),
                  _0x3fa84e(_0x413c09, _0x23201c, _0x4d3d11);
              }
            },
            error: function (_0x253e20) {
              const _0x420f33 = _0x3ac13c;
              _clhSendOk = false;
              !_0x53bf44[_0x420f33(0x13d)](_0x413c09) &&
                (_0x53bf44[_0x420f33(0x14e)](_0x413c09),
                _0x961ec6(_0x413c09, _0x23201c, _0x4d3d11));
            },
          });
      } catch (_0x41b37c) {
        console[_0x3ac13c(0x136)](
          "Error\x20sending\x20message:\x20",
          _0x41b37c
        );
        _clhSendOk = false;
      }

      // Return send status (caller có thể dùng hoặc bỏ qua)
      return _clhSendOk;
    }
    function _0x448c01(_0x3adcc9, _0x4c5b16) {
      const _0x17cf21 = _0x3f5650;
      return _0x3adcc9[_0x17cf21(0x1a4)](
        /\{([^}]+)\}/g,
        function (_0x1a7d25, _0x49bc96) {
          const _0x56e2a2 = _0x17cf21;
          if (_0x49bc96[_0x56e2a2(0x13d)]("|")) {
            let _0x25d0f2 = _0x49bc96[_0x56e2a2(0x1c3)]("|");
            return _0x25d0f2[
              Math[_0x56e2a2(0x199)](
                Math["random"]() * _0x25d0f2[_0x56e2a2(0xf8)]
              )
            ];
          }
          if (_0x49bc96 === _0x56e2a2(0x1b2)) return _0x4c5b16;
          return _0x1a7d25;
        }
      );
    }
    async function _0x145be3(
      _0x5c0b18,
      _0x833ec4,
      _0x16abc5,
      _0x17ee14,
      _0x4cd5cb,
      _0x2a8ab8,
      _0x6b7f4
    ) {
      const _0x5c5110 = _0x3f5650;
      let _0x4ea481 = _0x448c01(_0x4cd5cb, _0x833ec4);
      const _0x24bdf1 = _0x5c5110(0x11b);
      _0x2a8ab8 == 0x0 && (_0x4ea481 += _0x24bdf1);
      const _0x36bc7a = document[_0x5c5110(0x1b7)]("image_file");

      // ====== PATCH (2026-02-05): BẮT BUỘC GỬI KÈM ẢNH ======
      // - Khi switch BẬT (default): KHÔNG tự dừng gửi khi gặp khách lỗi; chỉ popup "LỖI GỬI ẢNH" đúng trường hợp ảnh lỗi nhưng văn bản vẫn gửi thành công, rồi tiếp tục khách tiếp theo.
      // - Khi switch TẮT: giữ hành vi cũ (ảnh lỗi thì text vẫn có thể gửi).
      function _clhIsRequireImageEnabled() {
        try {
          var v = localStorage.getItem('armkt_require_image_with_photo');
          if (v === null || v === undefined || v === '') return false; // default OFF
          return v === '1' || v === 'true' || v === 'on';
        } catch (e) {
          return false;
        }
      }
      function _clhEnsureImageErrorPopupStyleOnce() {
        try {
          if (document.getElementById('autoRMKTImageErrorStyle')) return;
          var st = document.createElement('style');
          st.id = 'autoRMKTImageErrorStyle';
          // CSS giống popup "GỬI THÀNH CÔNG" nhưng đổi màu để phân biệt.
          st.textContent = "\n" +
            "#autoRMKTImageErrorOverlay{position:fixed;inset:0;background:rgba(0,0,0,.18);display:flex;align-items:center;justify-content:center;z-index:2147483647;}\n" +
            "#autoRMKTImageErrorOverlay .autoRMKT-imgerr-box{background:#FEECEC;color:#3A0B0B;min-width:280px;max-width:92vw;padding:18px 22px;border-radius:14px;font-weight:800;font-size:18px;line-height:1.3;box-shadow:0 12px 40px rgba(0,0,0,.22);position:relative;text-align:center;border:2px solid #EF4444;}\n" +
            "#autoRMKTImageErrorOverlay .autoRMKT-imgerr-close{position:absolute;top:8px;right:10px;border:none;background:transparent;font-size:18px;cursor:pointer;line-height:1;color:#3A0B0B;opacity:.85;}\n" +
            "#autoRMKTImageErrorOverlay .autoRMKT-imgerr-close:hover{opacity:1;}\n" +
            "#autoRMKTImageErrorOverlay .autoRMKT-imgerr-badge{display:inline-flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:999px;background:#EF4444;color:#fff;font-weight:900;margin:0 auto 10px auto;}\n" +
            "#autoRMKTImageErrorOverlay .autoRMKT-imgerr-text{margin-top:2px;}\n";
          document.documentElement.appendChild(st);
        } catch (e) {}
      }
      function _clhShowImageSendErrorPopup() {
        try {
          var old = document.getElementById('autoRMKTImageErrorOverlay');
          if (old) old.remove();
          _clhEnsureImageErrorPopupStyleOnce();
          var overlay = document.createElement('div');
          overlay.id = 'autoRMKTImageErrorOverlay';
          var box = document.createElement('div');
          box.className = 'autoRMKT-imgerr-box';
          var close = document.createElement('button');
          close.className = 'autoRMKT-imgerr-close';
          close.type = 'button';
          close.textContent = '×';
          var badge = document.createElement('div');
          badge.className = 'autoRMKT-imgerr-badge';
          badge.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m2 2 20 20"/><path d="M10.4 4H19a2 2 0 0 1 2 2v8.6"/><path d="M21 19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 1.2-1.8"/><path d="m3 15 4-4 5 5"/><path d="M14 14l1-1 3 3"/></svg>'; // 6.5.9
          var txt = document.createElement('div');
          txt.className = 'autoRMKT-imgerr-text';
          txt.textContent = 'LỖI GỬI ẢNH';
          box.appendChild(close);
          box.appendChild(badge);
          box.appendChild(txt);
          overlay.appendChild(box);
          (document.body || document.documentElement).appendChild(overlay);

          var cleanup = function () {
            try { overlay.remove(); } catch (e) {}
            document.removeEventListener('keydown', onKey, true);
          };
          var onKey = function (ev) {
            if (ev && ev.key === 'Escape') cleanup();
          };

          overlay.addEventListener('click', function (e) {
            if (e && e.target === overlay) cleanup();
          }, true);
          close.addEventListener('click', cleanup, true);
          document.addEventListener('keydown', onKey, true);
        } catch (e) {}
      }
      function _clhStopSendingBecauseImageFailed(_clhShowPopup) {
        try { $('#fchat_ai_sending').val(0); } catch (e) {}
        // Hàm dừng cũ được giữ lại để không ảnh hưởng phần khác; riêng luồng lỗi ảnh ở dưới sẽ không gọi hàm này nữa, để chiến dịch tiếp tục chạy.
        try { $('#btn_pause_send_message').addClass('d-none'); } catch (e) {}
        try { $('#btn_continue_send_message_step_3').removeClass('d-none'); } catch (e) {}
        if (_clhShowPopup) {
          try { _clhShowImageSendErrorPopup(); } catch (e) {}
        }
      }
      // ====== /PATCH ======

      try {
        if (_0x36bc7a["files"][_0x5c5110(0xf8)] > 0x0) {
          const _0xarmktAllFiles = Array.from(_0x36bc7a[_0x5c5110(0x16e)] || []).filter(function(_0xarmktFile){
            return !!(_0xarmktFile && Number(_0xarmktFile.size) > 0x0);
          });
          const _0xarmktRandomIndex = function(_0xarmktLength){
            const _0xarmktSize = Math.max(0x0, Math.floor(Number(_0xarmktLength) || 0x0));
            if (_0xarmktSize <= 0x1) return 0x0;
            try {
              const _0xarmktMaxUint32 = 0x100000000;
              const _0xarmktLimit = _0xarmktMaxUint32 - (_0xarmktMaxUint32 % _0xarmktSize);
              const _0xarmktBuffer = new Uint32Array(0x1);
              do { crypto.getRandomValues(_0xarmktBuffer); } while (_0xarmktBuffer[0x0] >= _0xarmktLimit);
              return _0xarmktBuffer[0x0] % _0xarmktSize;
            } catch (_0xarmktRandomError) {
              return Math.floor(Math.random() * _0xarmktSize);
            }
          };
          const _0xarmktSelectedFiles = _0xarmktAllFiles.length > 0x1
            ? [_0xarmktAllFiles[_0xarmktRandomIndex(_0xarmktAllFiles.length)]]
            : _0xarmktAllFiles;
          const _0x21eb66 = await _0x2349e2(
            _0x17ee14,
            _0xarmktSelectedFiles
          );

          // Nếu upload ảnh lỗi và switch BẮT BUỘC đang bật => bỏ qua khách hiện tại, không tự dừng chiến dịch.
          if (!_0x21eb66 && _clhIsRequireImageEnabled()) {
            return;
          }

          // Luồng gửi theo switch "BẮT BUỘC GỬI KÈM ẢNH"
          if (_clhIsRequireImageEnabled()) {
            // BẬT: chỉ hiện popup "LỖI GỬI ẢNH" khi text vẫn gửi thành công nhưng ảnh không tới; không tự dừng chiến dịch.
            if (_0x6b7f4 == 0x2) {
              // Gửi kèm ảnh + text (1 request)
              // Trường hợp request lỗi có thể là KH chặn / lỗi gửi tin nhắn nói chung,
              // nên KHÔNG gắn nhãn "LỖI GỬI ẢNH" ở đây.
              var _clhOkAttach = await _0x368b4b(
                _0x5c0b18,
                _0x833ec4,
                _0x16abc5,
                _0x17ee14,
                _0x4ea481,
                _0x21eb66
              );
              if (!_clhOkAttach) {
                return;
              }
            } else {
              // Gửi ảnh trước (nếu có) rồi gửi text.
              // Chỉ popup khi ảnh lỗi NHƯNG text sau đó vẫn gửi thành công; không dừng chiến dịch và vẫn tiếp tục khách tiếp theo.
              var _clhNeedPopupImageOnlyFailed = false;
              if (_0x21eb66) {
                var _clhOkImg = await _0x368b4b(
                  _0x5c0b18,
                  _0x833ec4,
                  _0x16abc5,
                  _0x17ee14,
                  "",
                  _0x21eb66
                );
                if (!_clhOkImg) {
                  _clhNeedPopupImageOnlyFailed = true;
                }
              }
              var _clhOkTextAfterImg = await _0x368b4b(
                _0x5c0b18,
                _0x833ec4,
                _0x16abc5,
                _0x17ee14,
                _0x4ea481
              );
              if (_clhNeedPopupImageOnlyFailed) {
                if (_clhOkTextAfterImg) {
                  try { _clhShowImageSendErrorPopup(); } catch (e) {}
                } else {
                  return;
                }
              }
              if (!_clhOkTextAfterImg) {
                return;
              }
            }
          } else {
            // TẮT: giữ hành vi hiện tại
            _0x6b7f4 == 0x2
              ? _0x368b4b(
                  _0x5c0b18,
                  _0x833ec4,
                  _0x16abc5,
                  _0x17ee14,
                  _0x4ea481,
                  _0x21eb66
                )
              : (_0x21eb66 &&
                  (await _0x368b4b(
                    _0x5c0b18,
                    _0x833ec4,
                    _0x16abc5,
                    _0x17ee14,
                    "",
                    _0x21eb66
                  )),
                await _0x368b4b(
                  _0x5c0b18,
                  _0x833ec4,
                  _0x16abc5,
                  _0x17ee14,
                  _0x4ea481
                ));
          }
        } else _0x368b4b(_0x5c0b18, _0x833ec4, _0x16abc5, _0x17ee14, _0x4ea481);
      } catch (_0x3544b0) {
        !_0x53bf44[_0x5c5110(0x13d)](_0x5c0b18) &&
          (_0x53bf44[_0x5c5110(0x14e)](_0x5c0b18),
          _0x961ec6(_0x5c0b18, _0x833ec4, _0x16abc5));
      }
    }
    async function _0x2349e2(_0x352d96, _0x3a4bb5) {
      return new Promise((_0x567e76) => {
        const _0x1f05da = _0x3cbd;
        const _0xarmktUploadSource = Array.from(_0x3a4bb5 || []).filter(function(_0xarmktFile){
          return !!(_0xarmktFile && Number(_0xarmktFile.size) > 0x0);
        });
        if (_0xarmktUploadSource.length > 0x1) {
          const _0xarmktPickUploadIndex = function(_0xarmktLength){
            const _0xarmktSize = Math.max(0x0, Math.floor(Number(_0xarmktLength) || 0x0));
            if (_0xarmktSize <= 0x1) return 0x0;
            try {
              const _0xarmktMaxUint32 = 0x100000000;
              const _0xarmktLimit = _0xarmktMaxUint32 - (_0xarmktMaxUint32 % _0xarmktSize);
              const _0xarmktBuffer = new Uint32Array(0x1);
              do { crypto.getRandomValues(_0xarmktBuffer); } while (_0xarmktBuffer[0x0] >= _0xarmktLimit);
              return _0xarmktBuffer[0x0] % _0xarmktSize;
            } catch (_0xarmktRandomError) {
              return Math.floor(Math.random() * _0xarmktSize);
            }
          };
          _0x3a4bb5 = [_0xarmktUploadSource[_0xarmktPickUploadIndex(_0xarmktUploadSource.length)]];
        } else {
          _0x3a4bb5 = _0xarmktUploadSource;
        }
        _0x43bff4[_0x1f05da(0x19e)] = _0x22ecae();
        const _0x506a71 = {
            request_user_id: _0x352d96,
            __a: 0x1,
            __dyn: _0x43bff4["__dyn"],
            __req: _0x43bff4["__req"],
            __spin_r: _0x43bff4[_0x1f05da(0x1cf)],
            __spin_b: _0x43bff4[_0x1f05da(0x15f)],
            __spin_t: Math[_0x1f05da(0x199)](Date["now"]() / 0x3e8),
            cquick_token: _0x43bff4[_0x1f05da(0x188)],
            fb_dtsg: _0x43bff4[_0x1f05da(0x159)],
            cquick: _0x43bff4[_0x1f05da(0x117)],
            __ccg: _0x43bff4[_0x1f05da(0xd1)],
            dpr: _0x43bff4["dpr"],
            jazoest: _0x43bff4["jazoest"],
            __csr: _0x43bff4[_0x1f05da(0x178)],
            __beoa: 0x0,
            ctarget: window["location"][_0x1f05da(0x1b8)],
            hsi: _0x43bff4[_0x1f05da(0x194)],
            semr_host_bucket: _0x43bff4["semr_host_bucket"],
            bl_hash_version: _0x43bff4[_0x1f05da(0x107)],
            comet_env: _0x43bff4[_0x1f05da(0x143)],
            wbloks_env: _0x43bff4[_0x1f05da(0xe7)],
            ef_page: _0x1f05da(0x18b),
            compose_bootloads: _0x43bff4[_0x1f05da(0x152)],
            spin: _0x43bff4[_0x1f05da(0x128)],
            __hsi: _0x43bff4[_0x1f05da(0x194)],
          },
          _0x2f5590 = new FormData();
        for (
          let _0x14dcff = 0x0;
          _0x14dcff < _0x3a4bb5[_0x1f05da(0xf8)];
          _0x14dcff++
        ) {
          const _0xfb2e16 = _0x3a4bb5[_0x14dcff];
          _0x2f5590[_0x1f05da(0x158)](_0x1f05da(0x129) + _0x14dcff, _0xfb2e16);
        }
        const _0x315ca3 = _0x412739(_0x506a71);
        $[_0x1f05da(0x1d1)]({
          url: _0x1f05da(0x1cd) + _0x315ca3,
          method: _0x1f05da(0xc8),
          xhrFields: { withCredentials: !![] },
          data: _0x2f5590,
          processData: ![],
          contentType: ![],
          success: async function (_0x9c15e8) {
            const _0x2c2e2f = _0x1f05da;
            try {
              let _0x45c223 = _0x9c15e8["replace"]("for\x20(;;);", "");
              _0x45c223 = JSON[_0x2c2e2f(0x153)](_0x45c223);
              const _0x3fc2a5 = _0x45c223[_0x2c2e2f(0x132)][_0x2c2e2f(0x101)],
                _0x4dd050 = await _0x5c2867(_0x3fc2a5);
              _0x567e76(_0x4dd050);
            } catch (_0x56ad98) {
              _0x567e76(![]);
            }
          },
          error: function () {
            _0x567e76(![]);
          },
        });
      });
    }
    function _0x5cadd2() {
      const _0x598b21 = _0x3f5650;
      try { window.__armktClearNextWaitSeconds(); } catch (e) {}
      $(_0x598b21(0xe5))[_0x598b21(0x1ae)](_0x598b21(0x19f)),
        $(_0x598b21(0x10c))[_0x598b21(0x130)]("d-none");
    }
    function _0x22a0fe(_0x13d207, _0x5de121){
      // No external tracking.
      return;
    }
    function _0x3bb290(_0x1f488e, _0x1bdcb1, _0x27fc03, _0x366340, _0x11fef8){
      // Local campaign placeholder (no external API).
      return Promise.resolve({ status: "success", campain_id: Date.now() });
    }
    function _0x2ca5b2() {
      const _0x53842b = _0x41493a(_0x3f5650(0x160));
      const _0xarmktSelectBefore = document.getElementById('page_select');

      if (_0xarmktSelectBefore) {
        _0xarmktSelectBefore.innerHTML = '<option value="">Đang tải Fanpage...</option>';
        try {
          if (window.__armktRefreshPageSelect) {
            window.__armktRefreshPageSelect(_0xarmktSelectBefore);
          }
        } catch (_) {}
      }

      chrome.runtime.sendMessage(
        { action: 'GET_PAGE_LIST', payload: { c_user: _0x53842b, i_user:_0x41493a('i_user') } },
        function (_0x95444b) {
          if (!_0x95444b || !_0x95444b.success) {
            /* 2.8.6: Facebook phản hồi chậm quá giờ → tự tải lại danh sách PAGE 1 lần sau 5 giây (giữ trạng thái ĐANG TẢI). */
            if (_0x95444b && _0x95444b.error_code === 'FB_PAGE_LIST_TIMEOUT' && !window.__armktPageListTimeoutRetried) {
              window.__armktPageListTimeoutRetried = true;
              setTimeout(_0x2ca5b2, 5000);
              return;
            }
            /*
             * AutoRMKT TâmLAG:
             * Khi Facebook chưa đăng nhập/hết phiên, GET_PAGE_LIST sẽ trả lỗi bình thường.
             * Không dùng console.error vì Chrome sẽ ghi thành lỗi của tiện ích tại
             * chrome://extensions dù đây chỉ là trạng thái chưa đăng nhập.
             */
            const _0xarmktSelectError = document.getElementById('page_select');
            const _0xarmktRuntimeError = chrome.runtime && chrome.runtime.lastError
              ? String(chrome.runtime.lastError.message || '')
              : '';
            const _0xarmktPageError = String(
              (_0x95444b && _0x95444b.error) || _0xarmktRuntimeError || ''
            );
            const _0xarmktNotLoggedIn = !_0x53842b || /đăng nhập|dang nhap|checkpoint|login|session|phiên|phien/i.test(_0xarmktPageError);

            if (_0xarmktSelectError) {
              _0xarmktSelectError.innerHTML = '';
              const _0xarmktErrorOption = document.createElement('option');
              _0xarmktErrorOption.value = '';
              _0xarmktErrorOption.textContent = _0xarmktNotLoggedIn
                ? 'Vui lòng đăng nhập Facebook'
                : 'Không tải được danh sách Fanpage';
              _0xarmktSelectError.appendChild(_0xarmktErrorOption);
              _0xarmktSelectError.disabled = false;
            }

            /*
             * Báo cho các patch đếm PAGE/khóa nút biết quá trình tải đã kết thúc.
             * Nếu không phát sự kiện này, giao diện có thể tiếp tục giữ trạng thái
             * ĐANG TẢI và tạo cảm giác addon chỉ xoay tròn không hiển thị xong.
             */
            try {
              const _0xarmktPageCount = document.getElementById('page_total_count');
              if (_0xarmktPageCount) {
                _0xarmktPageCount.textContent = '0 PAGE';
                _0xarmktPageCount.classList.remove('is-loading');
              }
              document.dispatchEvent(new CustomEvent('armkt:pages-loaded', {
                detail: { success:false,notLoggedIn:_0xarmktNotLoggedIn,error_code:_0x95444b && _0x95444b.error_code || '',error_message:_0xarmktPageError,actor_identity:_0x95444b && _0x95444b.actor_identity || null }
              }));
            } catch (_0xarmktFinishPageLoadError) {}

            // Đây là trạng thái nghiệp vụ đã được giao diện xử lý, không phát sinh lỗi JavaScript.
            return;
          }

          _0x43bff4 = _0x95444b.request_config || {};

          const _0xarmktSelect = document.getElementById('page_select');
          if (!_0xarmktSelect) return;

          _0xarmktSelect.innerHTML = '';

          const _0xarmktPages = Array.isArray(_0x95444b.data)
            ? _0x95444b.data
            : [];

          _0xarmktPages.forEach(function (_0xarmktPage) {
            const _0xarmktId = String(
              _0xarmktPage && _0xarmktPage.id != null ? _0xarmktPage.id : ''
            ).trim();
            if (!_0xarmktId) return;

            const _0xarmktName = String(
              _0xarmktPage && _0xarmktPage.name != null ? _0xarmktPage.name : ''
            ).trim();
            const _0xarmktAvatar = String(
              (_0xarmktPage && (_0xarmktPage.avatar || _0xarmktPage.picture)) || ''
            ).trim();

            const _0xarmktOption = document.createElement('option');
            _0xarmktOption.value = _0xarmktId;
            _0xarmktOption.textContent = _0xarmktId + ' - ' + _0xarmktName;
            if (_0xarmktAvatar) {
              _0xarmktOption.setAttribute('data-image', _0xarmktAvatar);
            }
            _0xarmktSelect.appendChild(_0xarmktOption);
          });

          if (!_0xarmktSelect.options.length) {
            const _0xarmktEmptyOption = document.createElement('option');
            _0xarmktEmptyOption.value = '';
            _0xarmktEmptyOption.textContent = 'Không tìm thấy Fanpage';
            _0xarmktSelect.appendChild(_0xarmktEmptyOption);
          }

          try {
            if (window.__armktRefreshPageSelect) {
              window.__armktRefreshPageSelect(_0xarmktSelect);
            }
          } catch (_) {}

          try {
            document.dispatchEvent(
              new CustomEvent('armkt:pages-loaded', {
                detail: {
                  total: _0xarmktPages.length,
                  actor_identity:_0x95444b && _0x95444b.actor_identity || null,
                  facebook_identity: _0x95444b && _0x95444b.facebook_identity
                    ? _0x95444b.facebook_identity
                    : null
                }
              })
            );
          } catch (_) {}
        }
      );
    }
    function _armktReadScanCheckpoint(){
      if(window.__armktScanStateStore)return window.__armktScanStateStore.get('next_url');
      return window.__armktScanCheckpointFallback||null;
    }
    function _armktWriteScanCheckpoint(data){
      if(data&&_armktQbs&&String(_armktQbs.page)===String(data.page_id))data=Object.assign({},data,{qbs:Object.assign({},_armktQbs)}); // 2.1.9
      window.__armktScanCheckpointFallback=data;
      try{if(window.__armktScanStateStore)window.__armktScanStateStore.set('next_url',data);}catch(_){}
    }
    function _armktClearScanCheckpoint(){
      window.__armktScanCheckpointFallback=null;
      try{if(window.__armktScanStateStore)window.__armktScanStateStore.remove('next_url');}catch(_){}
      try{localStorage.removeItem('next_url');}catch(_){}
    }
    // 2.7.5: Positive completion proof is separate from transport/parser failure.
    // These diagnostics contain no cookies/tokens or customer contents.
    function _armktFriendlyScanError(value){
      const text=String(value?.message||value||'');
      if(/failed to fetch|networkerror|network request failed|load failed|err_(?:network|internet|connection)|fetch failed/i.test(text))return 'Chưa kết nối được Facebook hoặc máy chủ. Danh sách và vị trí đang quét được giữ nguyên.';
      if(/timeout|timed out|aborterror|aborted/i.test(text))return 'Kết nối phản hồi quá chậm. Đã giữ danh sách và vị trí đang quét.';
      if(/receiving end|could not establish connection|message port|channel closed/i.test(text))return 'Tiến trình tiện ích chưa phản hồi. Đã giữ danh sách để thử lại.';
      return window.ArmktCommerce?.customerMessage?.(text)||(/[^\x00-\x7f]/.test(text)?text:'Chưa nhận được dữ liệu quét hợp lệ. Danh sách được giữ nguyên.');
    }
    async function _armktScanStartGuard(button){
      const page=String($('#page_select').val()||''),profile=window.ArmktProfileIdentity?.getName(),recovery=window.ArmktScanRecovery?.startToken()||'';
      const valid=()=>button?.isConnected&&String($('#page_select').val()||'')===page&&window.ArmktProfileIdentity?.getName()===profile&&!window.__armktExtensionReloadRequired&&(!recovery||window.ArmktScanRecovery?.isCurrent(recovery));
      const operation=()=>ArmktCommerce.guard();
      if(!window.ArmktRecovery||window.ArmktScanRecovery?.ownsRecovery())return operation();
      return window.ArmktRecovery.run(operation,{scope:'scan_start_network',network:true,valid,count:()=>String($('#list_customer').val()||'').split(/\r?\n/).filter(s=>s.trim()).length,onStop:()=>document.getElementById('fchat_ai_stop_scan')?.click()});
    }
    /* 2.7.1: bấm DỪNG lúc thẻ quét còn ở trạng thái chờ (đang lấy phần tiếp theo / thử lại / chờ kết nối) → phản hồi Facebook
     * đến sau thuộc phiên đã hủy nên bị bỏ qua và không ai cập nhật thẻ nữa (thẻ CHỜ PHẢN HỒI quay mãi, còn hiện sang PHẦN 2 / 3).
     * Đổi thẻ thành ĐÃ DỪNG QUÉT · số khách đang giữ. Chỉ đổi hiển thị; không đổi luồng quét / danh sách / điểm khôi phục. */
    function _armktScanStoppedCard(){
      try{
        const node=document.getElementById('armkt_scan_progress');
        if(!node||!['loading','retrying','waiting_network'].includes(String(node.dataset.state||'')))return;
        const pid=String(_armktActiveScanPageId||window.__armktScanOutcome?.pageId||$('#page_select').val()||'');
        const n=String($('#list_customer').val()||'').split(/\r?\n/).filter(s=>s.trim()).length;
        _armktScanProgress(pid,'stopped','ĐÃ DỪNG QUÉT • PAGE '+pid+' • Đã giữ '+n.toLocaleString('vi-VN')+' khách. Bấm QUÉT TIẾP để quét tiếp.');
      }catch(_){}
    }
    function _armktScanProgress(pageId,state,message,extra={}) {
      message=_armktFriendlyScanError(message);
      window.__armktScanOutcome=Object.assign({pageId:String(pageId),generation:_armktScanGeneration,state,message,at:Date.now()},extra);
      try {
        // 4.7.4: tiến trình quét là một thẻ trong vùng thông báo SAU hàng nút ĐẨY LÊN SERVER / LẤY KHÁCH HÀNG / LẤY KHÁCH CHƯA GỬI
        // (không còn dòng chữ dưới "Đang quét"); đứng ngay sau thẻ khôi phục quét nếu có.
        let node=document.getElementById('armkt_scan_progress');
        if(!node){node=document.createElement('div');node.id='armkt_scan_progress';node.className='armkt-scan-progress';node.setAttribute('role','status');node.setAttribute('aria-live','polite');}
        const tools=document.getElementById('armkt_server_customer_tools');
        const recovery=document.getElementById('armkt_scan_recovery_notice');
        const zone=document.getElementById('armkt_notice_zone');
        if(zone){
          // 4.7.6: vùng thông báo chung phía trên dòng tên Via / Link; đứng ngay sau thẻ khôi phục quét nếu có.
          if(recovery&&recovery.parentNode===zone){if(recovery.nextSibling!==node)zone.insertBefore(node,recovery.nextSibling);}
          else if(node.parentNode!==zone)zone.insertBefore(node,zone.firstChild);
        } else if(tools&&tools.parentNode){
          const after=recovery&&recovery.parentNode===tools.parentNode&&recovery.previousElementSibling===tools?recovery:tools;
          if(after.nextSibling!==node)after.parentNode.insertBefore(node,after.nextSibling);
        } else if(!node.isConnected){const list=document.getElementById('list_customer');const host=list&&list.closest('.form-group')||list&&list.parentNode;if(host&&host.parentNode)host.parentNode.insertBefore(node,host.nextSibling);}
        node.dataset.state=state;
        node.textContent=message;
        /* 2.1.9: thẻ QUÉT BỔ SUNG đọc data-qbs (đoạn đang làm, số đọc được từng đoạn, các mốc). */
        const qv=_armktQbsFor(pageId);
        if(qv&&qv.mode==='incremental'){const lines=String($('#list_customer').val()||'').split(/\r?\n/).filter(x=>x.trim()).length;node.dataset.qbs=JSON.stringify(Object.assign({},qv,{count:lines,state}));}
        else if(node.dataset.qbs)delete node.dataset.qbs;
        // Không lặp: QUÉT XONG đã có thẻ "Đã quét xong PAGE …"; GIÁN ĐOẠN đã có thẻ khôi phục quét khi thẻ đó đang hiện.
        const recoveryShown=!!recovery&&recovery.isConnected&&!recovery.hidden&&recovery.getClientRects().length>0;
        node.hidden=(state==='completed'&&!(qv&&qv.mode==='incremental'))||(state==='interrupted'&&recoveryShown);
        node.classList.toggle('d-none',state==='waiting_network'); /* 3.1.8: lúc chờ mạng chỉ hiện thẻ của recovery-controller.js; có mạng lại thì thẻ này hiện lại */
      } catch(_) {}
    }
    function _0x438d3d(pageId,before=null,retries=0,lastCursor=null,sameCursorCount=0,generation=null,validEmptyCount=0) {
      if(generation==null)generation=_armktScanGeneration;
      if(!_armktIsCurrentScanSession(pageId,generation))return;
      const MAX_RETRIES=3;
      const count=()=>String($('#list_customer').val()||'').split(/\r?\n/).filter(s=>s.trim()).length;
      const checkpoint=()=>_armktWriteScanCheckpoint({page_id:pageId,before_call:before,retry_start:before==null,scan_error:true});
      const pause=(reason,code)=>{
        if(!_armktIsCurrentScanSession(pageId,generation))return;
        window.ArmktScanRecovery?.interrupted(reason);
        checkpoint();
        _armktScanProgress(pageId,'interrupted','QUÉT BỊ GIÁN ĐOẠN • '+reason+'\nĐã giữ '+count().toLocaleString('vi-VN')+' khách và vị trí đang quét. Bấm QUÉT TIẾP để thử lại.',{errorCode:code,before_call:before,retries});
        // Disarm success observers BEFORE hiding either spinner.
        window.dispatchEvent(new CustomEvent('armkt_scan_interrupted',{detail:{pageId:String(pageId),reason,code}}));
        $('#fchat_ai_scan').val('0');
        $('#search_customer .fchat_ai_loading_send, #continue_search_customer .fchat_ai_loading_send').addClass('d-none');
        $('.fchat_ai_lookup').removeClass('d-none');
        $('#fchat_ai_stop_scan').addClass('d-none');
        $('#continue_search_customer').removeClass('d-none');
        _armktInvalidateScanSession();
      };
      const finish=(reason)=>{
        if(!_armktIsCurrentScanSession(pageId,generation))return;
        window.ArmktScanRecovery?.completed(pageId);
        const qd=_armktQbsFor(pageId); // 2.1.9
        if(qd){qd.seg=4;window.__armktQbsDone={page:String(pageId),mode:qd.mode,startedMs:qd.startedMs,q:qd.q||0,at:Date.now()};}
        _armktScanProgress(pageId,'completed',(reason==='qbs_stop'?'QUÉT XONG • Tới mốc lần quét trước • ':reason==='fb_tail_error'?'QUÉT XONG • Facebook không trả tiếp phần khách cũ hơn (lỗi lặp lại tại 1 vị trí) • ':'QUÉT XONG • Facebook đã trả hết danh sách • ')+count().toLocaleString('vi-VN')+' khách.',{reason,before_call:before});
        _armktClearScanCheckpoint();
        $('#fchat_ai_scan').val('0');
        $('.fchat_ai_lookup').removeClass('d-none');
        $('#search_customer .fchat_ai_loading_send, #continue_search_customer .fchat_ai_loading_send').addClass('d-none');
        $('#fchat_ai_stop_scan').addClass('d-none');
        _armktInvalidateScanSession();
        // 2.9.8: báo thẳng "quét xong thật" cho scan_notify_patch — không chỉ dựa vào việc theo dõi vòng xoay.
        try{window.dispatchEvent(new CustomEvent('armkt_scan_finished_native',{detail:{pageId:String(pageId),at:Date.now()}}));}catch(_){}
      };
      const retry=(reason,code,emptyCount=0)=>{
        if(!_armktIsCurrentScanSession(pageId,generation))return;
        if(retries>=MAX_RETRIES){pause(reason,code);return;}
        const delay=2000*Math.pow(2,retries);
        _armktScanProgress(pageId,'retrying',reason+' • Giữ '+count().toLocaleString('vi-VN')+' khách • Thử lại '+(retries+1)+'/'+MAX_RETRIES+' sau '+delay/1000+' giây.',{errorCode:code,before_call:before,retries:retries+1});
        setTimeout(()=>{
          if(_armktIsCurrentScanSession(pageId,generation))_0x438d3d(pageId,before,retries+1,lastCursor,sameCursorCount,generation,emptyCount);
        },delay);
      };
      checkpoint();
      _armktScanProgress(pageId,'loading','Đang lấy phần tiếp theo từ PAGE '+pageId+' • Đã có '+count().toLocaleString('vi-VN')+' khách • Chờ phản hồi tối đa 25 giây.',{before_call:before,retries});
      let settled=false;
      let networkRecovered=false;
      function receive(response){
        if(settled)return;settled=true;
        // Read lastError even for an obsolete session so Chrome does not log it.
        let runtimeError='';try{runtimeError=chrome.runtime.lastError?.message||'';}catch(_){}
        if(!_armktIsCurrentScanSession(pageId,generation))return;
        if(response?.armktTailUnavailable===true){finish('fb_tail_error');return;} // 2.0.1
        if(response?.success!==true&&['FB_AUTH_REQUIRED','FB_RATE_LIMIT'].includes(response?.errorCode)){pause(_armktFriendlyScanError(response.error),response.errorCode);return;}
        if(runtimeError||!response||response.success!==true){retry((runtimeError||response?.error||'Chưa nhận được phản hồi từ Facebook.')+(response?.fbError?' · Facebook báo: '+String(response.fbError).slice(0,180):'')+(Number(response?.httpStatus)>0?' · HTTP '+response.httpStatus:''),response?.errorCode||'FB_INBOX_TRANSPORT');return;} /* 2.0.2 */
        try {
          const checked=window.__armktInboxScanProtocol.classify(response.data,before);
          if(!checked.success){retry(checked.error,checked.errorCode);return;}
          if(networkRecovered){window.ArmktCommerce?.clearError('scan_start');window.ArmktCommerce?.clearError('scan_access');}
          const scan=checked.scan;
          if(scan.empty){
            if(scan.finished||validEmptyCount>=1){finish(scan.finished?'explicit_end':'confirmed_empty_batch');return;}
            retry('Facebook trả phần rỗng hợp lệ; đang xác nhận cuối danh sách.','FB_CONFIRM_EMPTY',validEmptyCount+1);return;
          }
          let text='';
          const plan=(()=>{const q=_armktQbsFor(pageId);return q&&q.mode==='incremental'?q:null;})(); // 2.1.9
          let reachedStop=false,batchNew=0,batchRead=0,batchSkip=0;
          for(const node of scan.nodes){
            if(plan){
              const t=Number(node?.updated_time_precise);
              if(Number.isFinite(t)&&t>0){
                if(t<=plan.stop){reachedStop=true;continue;}
                if(plan.a>0&&t>=plan.a&&t<=plan.b){batchSkip++;continue;}
              }
              batchRead++;
            }
            const actors=(node?.all_participants?.edges||[]).map(edge=>edge?.node?.messaging_actor);
            const actor=actors.find(a=>a&&/^\d{5,16}$/.test(String(a.id||''))&&String(a.id)!==String(pageId)&&a.name);
            if(!actor)continue;
            const uid=String(actor.id),name=String(actor.name).replace(/[\r\n|]+/g,' ').trim();
            if(!name||['Facebook User','facebook user','Người dùng Facebook','người dùng facebook'].includes(name)||_armktSeenScanCustomers.has(uid))continue;
            _armktSeenScanCustomers.add(uid);_0x54629e.push(node);batchNew++;
            try{_0x5ab949(node);}catch(_){}
            const stamp=Number(node?.last_message?.nodes?.[0]?.timestamp_precise),date=new Date(stamp);
            const formatted=Number.isFinite(stamp)&&stamp>0&&!Number.isNaN(date.getTime())?_0x140fb8(date):'';
            text+=uid+'|'+name+'|'+formatted+'\n';
          }
          if(text)_0x2d02dd(text);
          if(plan){const sg=plan.seg>=3?3:1;plan['n'+sg]+=batchNew;plan['r'+sg]+=batchRead;plan.skipped+=batchSkip;}
          if(plan&&reachedStop){plan.seg=4;finish('qbs_stop');return;}
          if(scan.finished){if(plan)plan.seg=4;finish('explicit_end');return;}
          if(scan.cursorError||scan.nextBefore==null){retry(scan.cursorError||'Facebook thiếu mốc lấy phần tiếp theo.','FB_CURSOR_NOT_ADVANCING');return;}
          let next=scan.nextBefore;
          /* 2.1.9: vào khoảng đang gửi RMKT [A, B] → nhảy thẳng tới ngay trước A (không đọc các cuộc nổi lên do mình gửi). */
          if(plan&&plan.a>0&&plan.seg<3&&Number(next)<=plan.b){plan.seg=3;if(Number(next)>=plan.a)next=String(plan.a-1);}
          _armktWriteScanCheckpoint({page_id:pageId,before_call:next});
          _armktScanProgress(pageId,'loading','Đã nhận thêm dữ liệu • '+count().toLocaleString('vi-VN')+' khách • Đang lấy phần tiếp theo.',{before_call:next});
          setTimeout(()=>{
            if(_armktIsCurrentScanSession(pageId,generation))_0x438d3d(pageId,next,0,before,0,generation,0);
          },250);
        }catch(error){retry('Không xử lý được dữ liệu quét: '+String(error?.message||error),'FB_INBOX_PARSE');}
      }
      /* 2.0.1: PAGE rất lớn (~123.000 khách) — Facebook lỗi kết nối / HTTP 5xx lặp lại ĐÚNG 1 vị trí (phần khách cũ nhất) nên khung
       * ĐANG CHỜ KẾT NỐI ĐỂ QUÉT TIẾP lặp mãi, quét không xong và khách không được đẩy lên server dù mạng + server vẫn chạy.
       * Sau mỗi 3 lần lỗi liên tiếp ở cùng vị trí: thử Facebook ở đầu danh sách (1 khách). Lỗi → mạng / Facebook gián đoạn thật, chờ như cũ.
       * Được → chỉ vị trí này lỗi: lấy lại vị trí với 10 rồi 1 khách / lần (1 khách × 10 lần, 10 khách × 20 lần rồi về 50); vẫn lỗi → bỏ qua
       * khách trong 1 phút / 10 phút / 1 giờ / 1 ngày / 7 ngày / 30 ngày / 1 năm cũ hơn rồi quét tiếp; vẫn lỗi → coi như Facebook không trả tiếp
       * → QUÉT XONG để đẩy khách đã quét.
       * Mọi bước ghi nhật ký máy chủ kèm mã lỗi + HTTP + thời gian chờ. */
      let smallLimit=0;const smallState=window.__armktScanSmallLimit;
      if(smallState&&smallState.page===String(pageId)&&smallState.generation===generation&&smallState.limit){smallLimit=smallState.limit;if(--smallState.left<=0){if(smallState.limit===1){smallState.limit=10;smallState.left=20;}else smallState.limit=0;}}
      const request=(at=before,limit=smallLimit)=>new Promise(resolve=>{
        let done=false;const timeout=setTimeout(()=>finish({success:false,errorCode:'FB_MESSAGE_TIMEOUT',error:'Tiến trình quét chưa phản hồi sau 30 giây.'}),30000);
        function finish(result){if(done)return;done=true;clearTimeout(timeout);resolve(result);}
        try{chrome.runtime.sendMessage({action:'GET_USER_INBOX',payload:{page_id:pageId,before_call:at,armkt_limit:limit||undefined}},result=>{const error=chrome.runtime.lastError;finish(error?{success:false,errorCode:'FB_INBOX_TRANSPORT',error:_armktFriendlyScanError(error)}:result);});}
        catch(error){finish({success:false,errorCode:'FB_INBOX_TRANSPORT',error:_armktFriendlyScanError(error)});}
      });
      const netFail=r=>!r||r.success!==true&&(/FB_(?:INBOX_(?:TRANSPORT|TIMEOUT)|MESSAGE_TIMEOUT|INBOX_MESSAGE)/.test(String(r.errorCode||''))||/failed to fetch|networkerror|load failed/i.test(String(r.error||'')));
      const failText=r=>String(r&&r.errorCode||'FB_INBOX_TRANSPORT')+(Number(r&&r.httpStatus)>0?' · HTTP '+r.httpStatus:'')+(r&&r.elapsedMs!=null&&Number(r.elapsedMs)>=0?' · '+(Math.round(Number(r.elapsedMs)/100)/10).toLocaleString('vi-VN')+' giây':'')+(r&&r.fbError?' · Facebook báo: '+String(r.fbError).slice(0,180):'');
      /* 2.0.2: mốc thời gian của vị trí đang lấy (before = mốc cuộc trò chuyện cũ nhất đã lấy − 1 ms) → biết Facebook lỗi ở khách của ngày nào. */
      const posText=v=>{if(v==null||v==='')return 'đầu danh sách (khách mới nhất)';const n=Number(v);if(!(n>0))return 'mốc '+String(v).slice(0,24);const d=new Date(n),p=x=>String(x).padStart(2,'0');return isNaN(d.getTime())?'mốc '+String(v).slice(0,24):'khách cũ hơn '+p(d.getHours())+':'+p(d.getMinutes())+':'+p(d.getSeconds())+' '+p(d.getDate())+'/'+p(d.getMonth()+1)+'/'+d.getFullYear();};
      const scanDiag=(t,d)=>{try{window.__armktDiag&&window.__armktDiag(t,d,pageId);}catch(_){}};
      const usable=(r,at)=>{if(!r||r.success!==true)return null;try{const c=window.__armktInboxScanProtocol.classify(r.data,at);return c.success&&(!c.scan.empty||c.scan.finished)?c:null;}catch(_){return null;}};
      let netFails=0,httpSeen=0,lastFail='',lastCode='';
      async function tailRecover(){
        const valid=()=>_armktIsCurrentScanSession(pageId,generation)&&!window.__armktExtensionReloadRequired;
        /* 2.0.7: PAGE ~123.000 khách vẫn kẹt CHỜ KẾT NỐI (nhật ký 25/11 23:55): Facebook trả HTTP 500 sau 4–6 giây tại vị trí lỗi
         * (mạng vẫn thông) nhưng lượt thử ĐẦU danh sách gửi NGAY sau đó hỏng tức thì (0 giây, "Failed to fetch" — trình duyệt chặn,
         * chưa ra tới Facebook) → bị hiểu nhầm là mất mạng, chờ mãi. Mỗi bước cứu nay chờ vài giây rồi mới gửi; hỏng tức thì không mã HTTP
         * → chờ 6 giây gửi lại (tối đa 3 lần). Lượt thử vẫn hỏng tức thì trong khi Facebook đã trả HTTP ở vị trí đang quét → KHÔNG coi là
         * mất mạng, đi tiếp các bước giảm số khách / bỏ qua / kết thúc quét. */
        const wait=ms=>new Promise(r=>setTimeout(r,ms));
        const instant=r=>!!r&&r.success!==true&&!(Number(r.httpStatus)>0)&&r.elapsedMs!=null&&Number(r.elapsedMs)>=0&&Number(r.elapsedMs)<1500;
        const ask=async(at,limit)=>{let r=null;for(let i=0;i<3;i++){await wait(i?6000:2500);if(!valid())return null;r=await request(at,limit);if(!instant(r))return r;}return r;};
        const probe=await ask(null,1);
        if(!valid())return null;
        if(!usable(probe,null)){
          if(!(instant(probe)&&httpSeen>0)){scanDiag('scan_tail','Thử Facebook ở ĐẦU danh sách cũng lỗi ('+failText(probe)+') → mạng / Facebook đang gián đoạn thật, tiếp tục chờ kết nối. Vị trí đang chờ: '+posText(before)+'.');return null;}
          scanDiag('scan_tail','Thử Facebook ở ĐẦU danh sách hỏng ngay 3 lần ('+failText(probe)+') nhưng Facebook vẫn trả lời ở vị trí đang quét ('+posText(before)+' · '+lastFail+') → không phải mất mạng; thử giảm số khách / bỏ qua khách cũ hơn.');
        }
        for(const limit of [10,1]){
          const r=await ask(before,limit);if(!valid())return null;
          if(usable(r,before)){window.__armktScanSmallLimit={page:String(pageId),generation,limit,left:limit===1?10:20};scanDiag('scan_tail','Facebook lỗi lặp lại tại 1 vị trí ('+posText(before)+' · '+lastFail+') nhưng trả được khi giảm còn '+limit+' khách / lần → quét tiếp vài lô với '+limit+' khách / lần rồi trở lại 50.');return r;}
        }
        let base=null;try{base=BigInt(String(before));}catch(_){base=null;}
        if(base!==null)for(const [ms,label] of [[60000,'1 phút'],[600000,'10 phút'],[3600000,'1 giờ'],[86400000,'1 ngày'],[604800000,'7 ngày'],[2592000000,'30 ngày'],[31536000000,'1 năm']]){
          const at=base-BigInt(ms);if(at<=0n)break;
          const atValue=at<=BigInt(Number.MAX_SAFE_INTEGER)?Number(at):at.toString();
          const r=await ask(atValue,10);if(!valid())return null;
          if(usable(r,before)){window.__armktScanSmallLimit={page:String(pageId),generation,limit:10,left:20};scanDiag('scan_tail','Facebook lỗi lặp lại tại 1 vị trí ('+posText(before)+' · '+lastFail+'), giảm số khách vẫn lỗi → BỎ QUA khách trong khoảng '+label+' cũ hơn vị trí lỗi rồi quét tiếp.');return r;}
        }
        scanDiag('scan_tail','Facebook không trả tiếp phần khách cũ hơn ('+posText(before)+' · '+lastFail+'); đã thử 10 / 1 khách và bỏ qua tới 1 năm → KẾT THÚC QUÉT để đẩy '+count().toLocaleString('vi-VN')+' khách đã quét.');
        return {success:true,armktTailUnavailable:true,errorCode:lastCode,error:lastFail};
      }
      const operation=async()=>{
        if(networkRecovered||window.__armktScanGuardBlocked){
          try{await ArmktCommerce.guard(true);}
          catch(error){if(error&&!error.armktCancelled&&error.transient===true){const detail=String(error.message||'Máy chủ cấp phép chưa phản hồi.').slice(0,160);if(lastFail!=='SERVER · '+detail){lastFail='SERVER · '+detail;lastCode='SERVER_GUARD';scanDiag('scan_net','Máy chủ cấp phép lỗi trước khi lấy phần tiếp theo: '+detail);}error.armktDetail='máy chủ cấp phép: '+detail;}throw error;}
          window.__armktScanGuardBlocked=false;
        }
        const result=await request();
        if(netFail(result)){
          networkRecovered=true;netFails++;if(Number(result&&result.httpStatus)>0)httpSeen++;lastFail=failText(result);lastCode=String(result&&result.errorCode||'FB_INBOX_TRANSPORT');
          if(netFails===1)scanDiag('scan_net','Facebook lỗi khi lấy phần tiếp theo ('+posText(before)+'): '+lastFail+' · đã có '+count().toLocaleString('vi-VN')+' khách.');
          if(before!=null&&netFails%3===0){const tail=await tailRecover();if(tail)return tail;}
          throw Object.assign(new Error(_armktFriendlyScanError(result?.error||'Chưa nhận được phản hồi từ Facebook.')),{armktRetryable:true,errorCode:lastCode,armktDetail:'Facebook: '+lastFail+(netFails>1?' · lần '+netFails:'')});
        }
        return result;
      };
      const options={scope:'scan_network',network:true,label:'Đang chờ kết nối để quét tiếp',valid:()=>_armktIsCurrentScanSession(pageId,generation)&&!window.__armktExtensionReloadRequired,count,onStop:()=>document.getElementById('fchat_ai_stop_scan')?.click(),status:text=>{checkpoint();_armktScanProgress(pageId,'waiting_network',text+(lastFail?' · '+lastFail:''),{before_call:before,errorCode:lastCode||undefined});}};
      const work=window.ArmktRecovery?window.ArmktRecovery.run(operation,options):operation();
      work.then(receive,error=>{if(!_armktIsCurrentScanSession(pageId,generation)||window.__armktExtensionReloadRequired)return;pause(_armktFriendlyScanError(error),error?.errorCode||'FB_SCAN_INTERRUPTED');});
    }
    function _0x450ca3(
      _0x25db9d,
      _0x213fec,
      _0x57e7b0,
      _0x16c865,
      _0x354fac = 0x0
    ) {
      const _0x406053 = _0x3f5650,
        _0x28d954 = [],
        _0x31a745 = [];
      _0x43bff4[_0x406053(0x19e)] = _0x22ecae();
      const _0x52bb79 = {
        cquick_token: _0x43bff4[_0x406053(0x188)],
        fb_dtsg: _0x43bff4[_0x406053(0x159)],
        cquick: _0x43bff4[_0x406053(0x117)],
        __ccg: _0x43bff4[_0x406053(0xd1)],
        dpr: _0x43bff4[_0x406053(0xd8)],
        jazoest: _0x43bff4["jazoest"],
        __csr: _0x43bff4["__csr"],
        __beoa: 0x0,
        __req: _0x43bff4["__req"],
        __a: 0x1,
        ctarget: window[_0x406053(0x1d3)][_0x406053(0x1b8)],
        hsi: _0x43bff4["__hsi"],
        semr_host_bucket: _0x43bff4[_0x406053(0x1a1)],
        bl_hash_version: _0x43bff4[_0x406053(0x107)],
        comet_env: _0x43bff4[_0x406053(0x143)],
        wbloks_env: _0x43bff4[_0x406053(0xe7)],
        ef_page: "BusinessCometBizSuiteInboxAllMessagesRoute",
        compose_bootloads: _0x43bff4["compose_bootloads"],
        spin: _0x43bff4[_0x406053(0x128)],
        __spin_r: _0x43bff4["__spin_r"],
        __spin_b: _0x43bff4[_0x406053(0x15f)],
        __spin_t: Math[_0x406053(0x199)](Date[_0x406053(0x10d)]() / 0x3e8),
        __hsi: _0x43bff4[_0x406053(0x194)],
        c_user: _0x57e7b0,
        av: _0x16c865,
        batch_name: "MessengerGraphQLThreadFetcher",
        queries: JSON[_0x406053(0x169)]({
          o0: {
            doc_id: _0x406053(0x10e),
            query_params: {
              id: _0x25db9d[_0x354fac],
              is_work_teamwork_not_putting_muted_in_unreads: ![],
              load_delivery_receipts: !![],
              load_messages: !![],
              load_read_receipts: !![],
              message_limit: 0x64,
              source: _0x406053(0x165),
              threadlistViewFieldsOnly: ![],
              before: null,
            },
          },
        }),
      };
      $[_0x406053(0x1d1)]({
        type: _0x406053(0xc8),
        url: "https://www.facebook.com/api/graphqlbatch/",
        data: _0x52bb79,
      })
        [_0x406053(0x1d6)]((_0x183c08) => {})
        [_0x406053(0x1c4)]((_0x56ab1b) => {
          const _0x276d6d = _0x406053;
          let _0x9348c9 = JSON["parse"](
              _0x56ab1b["responseText"][_0x276d6d(0x1a4)](_0x276d6d(0xd5), "")
            ),
            _0x3ad07d =
              _0x9348c9?.["o0"]?.[_0x276d6d(0x148)]?.[_0x276d6d(0x177)];
          if (_0x3ad07d) {
            let _0x2647f8 = _0x3ad07d?.[_0x276d6d(0x10a)]?.["nodes"],
              _0x23d838 =
                _0x3ad07d?.[_0x276d6d(0x135)]?.[_0x276d6d(0x1a7)][0x0]?.[
                  _0x276d6d(0x167)
                ]?.[_0x276d6d(0xe0)]?.["id"],
              _0x554cb9 =
                _0x3ad07d?.["all_participants"]?.[_0x276d6d(0x1a7)][0x0]?.[
                  _0x276d6d(0x167)
                ]?.["messaging_actor"]?.[_0x276d6d(0x17c)],
              _0x4b2b37 =
                _0x3ad07d?.[_0x276d6d(0x145)][_0x276d6d(0xcc)][0x0]?.[
                  "timestamp_precise"
                ],
              _0x479fb8 = new Date(parseInt(_0x4b2b37)),
              _0x32dfc0 = _0x140fb8(_0x479fb8),
              _0x8e10cf = /\b\d{10}\b/,
              _0x28afc3 = $("#phone")[_0x276d6d(0x125)]() == 0x1,
              _0x2a41e4 = $(_0x276d6d(0x168))["val"]() == 0x2,
              _0x3b4b26 = ![];
            for (
              let _0x5dccfe = 0x0;
              _0x5dccfe < _0x2647f8[_0x276d6d(0xf8)];
              _0x5dccfe++
            ) {
              if (
                _0x2647f8[_0x5dccfe]?.[_0x276d6d(0x104)] === _0x276d6d(0xd0)
              ) {
                let _0x24ca11 =
                  _0x2647f8[_0x5dccfe]?.[_0x276d6d(0x173)]?.[_0x276d6d(0xf5)];
                if (_0x28afc3 && _0x8e10cf["test"](_0x24ca11)) {
                  const _0x897f81 = _0x24ca11[_0x276d6d(0xe1)](_0x8e10cf);
                  _0x897f81 && (_0x3b4b26 = !![]);
                }
                if (_0x2a41e4 && _0x8e10cf[_0x276d6d(0x1ad)](_0x24ca11)) {
                  _0x3b4b26 = !![];
                  break;
                }
              }
            }
            if (_0x2a41e4 && !_0x3b4b26) {
              let _0x54c739 =
                _0x23d838 + "|" + _0x554cb9 + "|" + _0x32dfc0 + "\x0a";
              _0x2d02dd(_0x54c739);
            }
            if (_0x28afc3 && _0x3b4b26) {
              let _0x5873a7 =
                _0x23d838 + "|" + _0x554cb9 + "|" + _0x32dfc0 + "\x0a";
              _0x2d02dd(_0x5873a7);
            }
          }
          _0x354fac++;
          if (_0x354fac < _0x25db9d[_0x276d6d(0xf8)]) {
            if (_0x443a99) clearTimeout(_0x443a99);
            _0x443a99 = setTimeout(
              async () =>
                _0x450ca3(
                  _0x25db9d,
                  _0x213fec,
                  _0x57e7b0,
                  _0x16c865,
                  _0x354fac
                ),
              0x3e8
            );
          } else
            $("#btn_filter_message\x20.spinner-border")["addClass"](
              _0x276d6d(0x19f)
            ),
              $(_0x276d6d(0xe2))[_0x276d6d(0x130)]("d-none"),
              $(_0x276d6d(0x15d))["removeClass"](_0x276d6d(0x19f));
        });
    }
    function _0x2cbae8(_0x429494) {
      const _0x55df9a = _0x3f5650;
      $(_0x55df9a(0x108))[_0x55df9a(0xf5)](_0x110105(_0x429494));
    }
    function _0x38967b(_0x5cd1be, _0x42cd7f) {
      const _0x3f64de = _0x3f5650;
      $(_0x3f64de(0x12a))[_0x3f64de(0xf5)](_0x5cd1be),
        $(".progress\x20.progress-bar")[_0x3f64de(0x1bd)](
          { width: (_0x5cd1be / _0x42cd7f) * 0x64 + "%" },
          0x64
        );
    }
    function _0x2d02dd(_0xf5f49d) {
      const _0x2f6af2 = _0x3f5650;
      let _0x2ca964 = $(_0x2f6af2(0x108))[_0x2f6af2(0xf5)]();
      (_0x2ca964 = _0x27c869(_0x2ca964)), (_0x2ca964 = parseInt(_0x2ca964));
      var _0x306ad0 =
        parseInt(_0xf5f49d[_0x2f6af2(0x1c3)]("\x0a")[_0x2f6af2(0xf8)]) - 0x1;
      _0x2ca964 += _0x306ad0;
      let _0x1ae76d = $(_0x2f6af2(0x123))["val"]();
      try {
        const _armktNormalizeList = typeof window.__armktNormalizeCustomerListOuter === "function"
          ? window.__armktNormalizeCustomerListOuter
          : function (_armktValue) {
              return String(_armktValue == null ? "" : _armktValue)
                .replace(/\r\n?/g, "\n")
                .replace(/^[\s\u200B\u200C\u200D\u2060\uFEFF]+|[\s\u200B\u200C\u200D\u2060\uFEFF]+$/gu, "");
            };
        const _armktCurrentList = _armktNormalizeList(_0x1ae76d);
        const _armktIncomingList = _armktNormalizeList(_0xf5f49d);
        _0x1ae76d = [_armktCurrentList, _armktIncomingList]
          .filter(function (_armktLine) { return !!_armktLine; })
          .join("\n");
      } catch (_armktTrimAppendError) {
        _0x1ae76d += _0xf5f49d;
      }
      (typeof window.__armktWithNativeScanListWrite === "function"
        ? window.__armktWithNativeScanListWrite(() => $("#list_customer")[_0x2f6af2(0x125)](_0x1ae76d))
        : $("#list_customer")[_0x2f6af2(0x125)](_0x1ae76d)),
        $(_0x2f6af2(0x17a))[_0x2f6af2(0x130)](_0x2f6af2(0x19f)),
        _0x2cbae8(_0x2ca964);
    }
    function _0x3fa84e(_0x812bfe, _0x544fc5, _0x3cc3aa) {
      const _0x54a7fc = _0x3f5650;
      let _0x1e28bf = $(_0x54a7fc(0x1aa))[_0x54a7fc(0x125)]();
      _0x1e28bf = _0x812bfe + "|" + _0x544fc5 + "|" + _0x3cc3aa + "\x0a" + _0x1e28bf;
      let _0x242428 = $(_0x54a7fc(0xd6))["text"]();
      (_0x242428 = parseInt(_0x242428) + 0x1),
        $(_0x54a7fc(0xd6))["text"](_0x242428),
        $("#list_customer_sending_success")[_0x54a7fc(0x125)](_0x1e28bf);
    }
    function _0x961ec6(_0x579123, _0x38e291, _0x362d9f) {
      const _0x2ac89f = _0x3f5650;
      let _0x2dcef2 = $(_0x2ac89f(0x1c7))["val"]();
      _0x2dcef2 = _0x579123 + "|" + _0x38e291 + "|" + _0x362d9f + "\x0a" + _0x2dcef2;
      let _0x19ff17 = $(_0x2ac89f(0x12c))["text"]();
      (_0x19ff17 = parseInt(_0x19ff17) + 0x1),
        $(_0x2ac89f(0x12c))[_0x2ac89f(0xf5)](_0x19ff17),
        $(_0x2ac89f(0x1c7))[_0x2ac89f(0x125)](_0x2dcef2);
    }
    function _0x110105(_0x50d320) {
      const _0x3878dd = _0x3f5650;
      if (!_0x50d320) return 0x0;
      return _0x50d320["toString"]()[_0x3878dd(0x1a4)](
        /(\d)(?=(\d{3})+(?!\d))/g,
        _0x3878dd(0x12b)
      );
    }
    function _0x27c869(_0x123ab8) {
      const _0x35e899 = _0x3f5650;
      var _0x368325 = ".",
        _0x370ff1 = "";
      return _0x123ab8[_0x35e899(0x1c3)](_0x368325)["join"](_0x370ff1);
    }
    function _0x41493a(_0x754ef8) {
      const _0x4db36a = _0x3f5650;
      let _0x1a37fe = _0x754ef8 + "=",
        _0x5caaf7 = document[_0x4db36a(0x1b0)][_0x4db36a(0x1c3)](";");
      for (
        let _0x43a944 = 0x0;
        _0x43a944 < _0x5caaf7[_0x4db36a(0xf8)];
        _0x43a944++
      ) {
        let _0x436490 = _0x5caaf7[_0x43a944];
        while (_0x436490[_0x4db36a(0x19a)](0x0) == "\x20") {
          _0x436490 = _0x436490[_0x4db36a(0x112)](0x1);
        }
        if (_0x436490[_0x4db36a(0x120)](_0x1a37fe) == 0x0)
          return _0x436490[_0x4db36a(0x112)](
            _0x1a37fe[_0x4db36a(0xf8)],
            _0x436490[_0x4db36a(0xf8)]
          );
      }
      return "";
    }
    async function _0x5c2867(_0x19a452) {
      const _0x2b5878 = _0x3f5650,
        _0x43e5bd = {};
      return (
        Object[_0x2b5878(0xd2)](_0x19a452)["forEach"]((_0x318342) => {
          const _0x301624 = _0x2b5878;
          _0x43e5bd[_0x318342] = _0x19a452[_0x318342][_0x301624(0x1b3)];
        }),
        _0x43e5bd
      );
    }
    function _0x22ecae() {
      const _0x3b98c8 = _0x3f5650;
      let _0x36cdf1 = Math["floor"](0x6 * Math[_0x3b98c8(0x1ab)]()) + 0xa;
      const _0x2dcdc1 = "1" + (_0x36cdf1++)[_0x3b98c8(0x1c2)](0x24);
      return _0x2dcdc1;
    }
    function _0x412739(_0x260577) {
      const _0x8e3714 = _0x3f5650;
      return Object[_0x8e3714(0x175)](_0x260577)
        [_0x8e3714(0x18d)](
          ([_0x2c171b, _0x3288b0]) =>
            _0x2c171b + "=" + encodeURIComponent(_0x3288b0)
        )
        ["join"]("&");
    }
    function _0x2bd240(_0x52272d, _0x452e6e) {
      const _0x4a68c4 = _0x3f5650;
      if (_0x52272d > _0x452e6e) return 0x0;
      const _0x17d3c4 =
        Math["floor"](
          Math[_0x4a68c4(0x1ab)]() * (_0x452e6e - _0x52272d + 0x1)
        ) + _0x52272d;
      return _0x17d3c4;
    }
    function _0x2f47a9() {
      const _0x3ba5a1 = _0x5f1f69(0x6),
        _0x36c755 = _0x5f1f69(0x6),
        _0x345200 = _0x5f1f69(0x6),
        _0x24021d = _0x3ba5a1 + ":" + _0x36c755 + ":" + _0x345200;
      return _0x24021d;
    }
    function _0x5f1f69(_0xefe23b) {
      const _0xe0fe1d = _0x3f5650;
      var _0x3f07c4 = _0xe0fe1d(0x183)[_0xe0fe1d(0x1c3)](""),
        _0x19cfe3 = [];
      for (var _0xaa403a = 0x0; _0xaa403a < _0xefe23b; _0xaa403a++) {
        var _0x5dfca2 = (Math["random"]() * (_0x3f07c4[_0xe0fe1d(0xf8)] - 0x1))[
          _0xe0fe1d(0x179)
        ](0x0);
        _0x19cfe3[_0xaa403a] = _0x3f07c4[_0x5dfca2];
      }
      return _0x19cfe3["join"]("");
    }
  });
function _0x1a24() {
  const _0x360c8d = [
    "hidden",
    "location",
    "#fchat_ai_scan",
    "442479TBuLHr",
    "done",
    "for\x20(;;);",
    "POST",
    "#btn_back_step_2",
    "appendTo",
    "Facebook\x20user",
    "nodes",
    "next_url",
    "276pKpaGr",
    "#to_time_interaction",
    "UserMessage",
    "__ccg",
    "keys",
    "user_fid",
    "#warning_message",
    "{\x22successful_results\x22:1,\x22error_results\x22:0,\x22skipped_results\x22:0}",
    "#fchat_ai_number_success",
    "Vui\x20lòng\x20chọn\x20Page\x20để\x20gửi!",
    "dpr",
    "12foKoOh",
    "Error\x20fetch\x20user\x20inbox:\x20",
    "prop",
    "#step_1_container",
    "Bạn\x20đang\x20sử\x20dụng\x20Extension\x20phiên\x20bản\x20cũ,\x20vui\x20lòng\x20nâng\x20cấp\x20lên\x20bản\x20mới!",
    "application/x-www-form-urlencoded",
    "find",
    "messaging_actor",
    "match",
    "#btn_filter_message\x20.icon-filter",
    "popup.html",
    "70fHXVMC",
    "#btn_pause_send_message",
    "add",
    "wbloks_env",
    "Asia/Bangkok",
    "src",
    "click",
    "Số\x20lượng\x20tin\x20nhắn\x20gửi\x20vượt\x20quá\x20số\x20lượng\x20của\x20gói!",
    "clipboard",
    "createElement",
    "message_threads",
    "local://campaign-create",
    "#filter_box",
    "div#from_time_interaction_container\x20span",
    "messages_count",
    "input[name=\x22object-send\x22]",
    "https://www.facebook.com/?ref=automkt-tamlag",
    "text",
    "writeText",
    "page_id",
    "length",
    "div#to_time_interaction_container\x20span",
    "upload_preview",
    "3656BPoTzQ",
    "350dHVWKJ",
    "#btn_send_message",
    "#image_file",
    ".fchat_ai_loading_send",
    "#step_3_container",
    "metadata",
    "#openExtension",
    "#tag_filter_box",
    "__typename",
    ".step.step-1",
    "timestamp_precise",
    "bl_hash_version",
    "#coutInbox",
    "__a",
    "messages",
    "Vui\x20lòng\x20nhập\x20nội\x20dung\x20tin\x20nhắn!",
    "#btn_create_new_campaign",
    "now",
    "7429947833781256",
    "log",
    "cors",
    "lsd",
    "substring",
    "Error\x20get\x20page\x20list:\x20",
    "#continue_search_customer",
    "#to_message",
    "sendMessage",
    "cquick",
    ".btn.btn-tag",
    "2-digit",
    "viewer",
    "\x0a\x0a\x20⚡\x20FB Auto\x20.net",
    "from",
    "Người\x20dùng\x20Facebook",
    "campaign_id_counter_",
    "https://www.facebook.com/messaging/send",
    "indexOf",
    "1306fXvKRn",
    "fchat_ai_check_extension",
    "#list_customer",
    "img",
    "val",
    "innerHTML",
    "application/x-www-form-urlencoded;\x20charset=utf-8",
    "spin",
    "upload_102",
    "#fchat_ai_number_send",
    "$1.",
    "#fchat_ai_number_failure",
    "#step_2_container",
    "Bạn\x20vui\x20lòng\x20nâng\x20cấp\x20gói\x20dịch\x20vụ\x20để\x20gửi\x20ảnh!",
    "192340vGgSzK",
    "removeClass",
    "ref",
    "payload",
    "token",
    "GET",
    "all_participants",
    "error",
    "searchParams",
    "image_file",
    "865611vaebVO",
    "#limit_message_sent",
    "Chọn\x20thời\x20gian",
    ":checked",
    "includes",
    "each",
    "#fchat_ai_sending",
    "</option>",
    "GET_PAGE_LIST",
    "body",
    "comet_env",
    "fbid:\x20",
    "last_message",
    "#page_select",
    "<button\x20class=\x22btn\x20btn-tag\x22></button>",
    "data",
    "#btn_continue_send_message_step_2",
    "#fchat_ai_fbid",
    "shop_package",
    "en-GB",
    "#btn_back_step_1",
    "push",
    "local://check-extension",
    "#btn_filter_message",
    "#btn_filter_message\x20.spinner-border",
    "compose_bootloads",
    "parse",
    "jazoest",
    "hasClass",
    "attr",
    "request_config",
    "append",
    "fb_dtsg",
    "local://extension",
    "#fchat_ai_number_total",
    "#sending_order",
    "#notification_message_filter",
    "Tài\x20khoản\x20của\x20bạn\x20đã\x20hết\x20hạn.\x20Vui\x20lòng\x20gia\x20hạn\x20thêm",
    "__spin_b",
    "c_user",
    "success",
    "toggleClass",
    "reload",
    "Facebook\x20User",
    "mercury",
    "checked",
    "node",
    "#phone",
    "stringify",
    "open",
    "custom_thread_labels",
    "1266243TGNAnG",
    ".container\x20.fchat_ai_guide",
    "files",
    "input",
    "removeItem",
    "[name=\x22fcai_send_position\x22]:checked",
    "#from_message",
    "message",
    "#no_tag",
    "entries",
    "#btn_copy_customer",
    "message_thread",
    "__csr",
    "toFixed",
    "#btn_next_step",
    "<input>",
    "name",
    "get",
    "runtime",
    "#myModalABC",
    "42821467xwqiHd",
    "setItem",
    "focus",
    "abcdefghijklmnorstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890_",
    "image_ids",
    "Bạn\x20đã\x20hết\x20số\x20lượng\x20tin\x20nhắn\x20gửi\x20của\x20gói!",
    "GET_USER_INBOX",
    "#gender",
    "cquick_token",
    "getItem",
    "#from_time_interaction",
    "BusinessCometBizSuiteInboxAllMessagesRoute",
    ".fchat_ai_lookup",
    "map",
    "getTime",
    "change",
    "campain_id",
    ".btn-tag.active",
    "some",
    "href",
    "__hsi",
    "#filter_tag",
    "52mglcQy",
    "usid",
    "classList",
    "floor",
    "charAt",
    "<option\x20value=\x22\x22>-\x20Chọn\x20Fanpage\x20-</option",
    "numeric",
    "replaceAll",
    "__req",
    "d-none",
    "active",
    "semr_host_bucket",
    "div",
    "#messages",
    "replace",
    "getURL",
    "__s",
    "edges",
    ".step.step-2",
    "related_page_thread",
    "#list_customer_sending_success",
    "random",
    ".step.step-3",
    "test",
    "addClass",
    "#list_tag",
    "cookie",
    "sort",
    "full_name",
    "image_id",
    "#keyword",
    "before_call",
    ":selected",
    "getElementById",
    "origin",
    "forEach",
    "gender",
    "#btn_close_notification",
    "value",
    "animate",
    "toLocaleString",
    "__rev",
    "user_number",
    "#all_tag",
    "toString",
    "split",
    "fail",
    "2621HEzvII",
    "#from_time",
    "#list_customer_sending_failure",
    "facebook\x20user",
    "show",
    "#message_success",
    "filter",
    "local://check-user",
    "https://upload.facebook.com/ajax/mercury/upload.php?",
    "img_pgeview",
    "__spin_r",
    "flag",
    "ajax",
  ];
  _0x1a24 = function () {
    return _0x360c8d;
  };
  return _0x1a24();
}


/* =========================================================
 * PATCH: Double-click action icon + ID PAGE copy text + PAGE inbox link
 * - Double-click on addon icon (toolbar) opens:
 *   https://www.facebook.com/?ref=automkt-tamlag
 * - In "Kết quả" title area, ID PAGE is plain text; click it to copy the ID.
 * - The PAGE name remains the clickable Inbox link:
 *   https://www.facebook.com/<ID_PAGE>/inbox/?referrer=comet_profile_plus_ap_page_inbox_message_button
 *   (uses #page_id_input if provided, otherwise #page_select value)
 * ========================================================= */
(function () {
  try {
    // ----- ID PAGE inbox link (in injected popup.html) -----
    function _clhGetCurrentPageId() {
      var elInput = document.getElementById('page_id_input');
      if (elInput && (elInput.value || '').trim()) return (elInput.value || '').trim();

      var elSelect = document.getElementById('page_select');
      if (elSelect && elSelect.value) return (elSelect.value || '').trim();

      return '';
    }

    /* 2.5.1: màn hình KẾT QUẢ thuộc PAGE của chiến dịch đang chạy (background_campaign_content.js ghi ID vào
     * #result_id_page_copy) — PAGE ở bước 1 có thể khác (GỬI RANDOM / CHẠY TIẾP tự chuyển PAGE). Trước đây bộ theo dõi
     * DOM ghi đè liên kết "Mở Inbox" bằng PAGE bước 1 → mở nhầm PAGE. Chưa có PAGE chiến dịch thì dùng PAGE bước 1 như cũ. */
    function _clhResultPageId() {
      var shown = document.getElementById('result_id_page_copy');
      var id = shown ? String(shown.textContent || '').trim() : '';
      return /^\d{5,25}$/.test(id) ? id : _clhGetCurrentPageId();
    }

    function _clhBuildInboxUrl(pageId) {
      return 'https://www.facebook.com/' + encodeURIComponent(pageId) +
        '/inbox/?referrer=comet_profile_plus_ap_page_inbox_message_button';
    }

    function _clhFallbackCopyText(text) {
      var temp = document.createElement('textarea');
      var copied = false;
      temp.value = text;
      temp.setAttribute('readonly', 'readonly');
      temp.style.position = 'fixed';
      temp.style.left = '-9999px';
      temp.style.top = '-9999px';
      document.body.appendChild(temp);
      temp.select();
      try { copied = Boolean(document.execCommand('copy')); } catch (err) { copied = false; }
      try { document.body.removeChild(temp); } catch (err) {}
      return copied;
    }

    // BẢN SỬA 17/09/2026: Khi bấm ID PAGE và copy thành công,
    // hiển thị toast nổi để xác nhận rõ ID nào vừa được sao chép.
    // Không thay đổi chức năng mở Inbox của tên PAGE hoặc các luồng khác.
    function _clhShowCopySuccessToast(message) {
      try {
        var toastId = 'armkt_copy_success_toast';
        var oldToast = document.getElementById(toastId);
        if (oldToast) oldToast.remove();

        var toast = document.createElement('div');
        toast.id = toastId;
        toast.textContent = String(message || 'Đã sao chép');
        toast.style.cssText = [
          'position:fixed',
          'top:14px',
          'left:50%',
          'transform:translateX(-50%)',
          'z-index:2147483647',
          'max-width:90vw',
          'padding:10px 14px',
          'border-radius:10px',
          'font-size:14px',
          'font-weight:700',
          'line-height:1.3',
          'text-align:center',
          'box-shadow:0 8px 24px rgba(0,0,0,.18)',
          'background:#ECFDF5',
          'color:#065F46',
          'border:1px solid #6EE7B7'
        ].join(';');

        (document.body || document.documentElement).appendChild(toast);
        window.setTimeout(function () {
          try { toast.remove(); } catch (_) {}
        }, 2200);
      } catch (err) {
        // Toast không được phép làm ảnh hưởng chức năng copy hiện tại.
      }
    }

    function _clhCopyPageId(pageId) {
      if (!pageId) return;

      function notifyCopied() {
        _clhShowCopySuccessToast('ĐÃ COPY ID PAGE: ' + pageId);
      }

      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          navigator.clipboard.writeText(pageId).then(function () {
            notifyCopied();
          }).catch(function () {
            if (_clhFallbackCopyText(pageId)) notifyCopied();
          });
          return;
        }
      } catch (err) {}

      if (_clhFallbackCopyText(pageId)) notifyCopied();
    }

    function _clhUpdateResultIdPageLink() {
      var a = document.getElementById('result_id_page_link');
      if (!a) return;

      var pageId = _clhResultPageId();
      if (!pageId) {
        a.setAttribute('href', 'javascript:void(0)');
        a.style.opacity = '0.5';
        a.style.pointerEvents = 'auto';
        a.title = 'Chưa có ID PAGE';
        return;
      }

      var url = _clhBuildInboxUrl(pageId), title = 'Mở Inbox của Page: ' + (String(a.textContent || '').trim() || pageId);
      if (a.style.opacity !== '1') a.style.opacity = '1';
      if (a.title !== title) a.title = title;
      if (a.getAttribute('href') !== url) a.setAttribute('href', url);
    }

    // Update link when input/select changes
    document.addEventListener('input', function (e) {
      if (!e || !e.target) return;
      if (e.target.id === 'page_id_input') _clhUpdateResultIdPageLink();
    }, true);

    document.addEventListener('change', function (e) {
      if (!e || !e.target) return;
      if (e.target.id === 'page_select') _clhUpdateResultIdPageLink();
    }, true);

    // Force open in new window/tab on click
    // + Add "KHỚP ID PAGE" button: replace page_select option with entered ID
    document.addEventListener('click', function (e) {
      var t = e && e.target;
      if (!t) return;

      var matchPageButton = t.closest ? t.closest('#btn_match_page_id') : (t.id === 'btn_match_page_id' ? t : null);
      if (matchPageButton) {
        try { e.preventDefault(); } catch (err) {}
        try { e.stopPropagation(); } catch (err) {}

        var elInput = document.getElementById('page_id_input');
        var raw = elInput ? (elInput.value || '') : '';
        var pageId = (raw || '').trim();
        if (!pageId) {
          try { alert('VUI LÒNG NHẬP ID PAGE CẦN KHỚP'); } catch (err) {}
          return;
        }

        var elSelect = document.getElementById('page_select');
        if (!elSelect || !elSelect.options) {
          try { alert('KHÔNG TẢI ĐƯỢC DANH SÁCH FANPAGE'); } catch (err) {}
          return;
        }

        var options = Array.prototype.slice.call(elSelect.options || []);
        var isLoading = options.some(function (option) {
          var value = String(option && option.value || '').trim();
          var label = String(option && option.textContent || '').trim().toLowerCase();
          return !value && (label.indexOf('đang tải') !== -1 || label.indexOf('loading') !== -1);
        });
        if (isLoading) {
          try { alert('DANH SÁCH FANPAGE ĐANG TẢI\n\nVui lòng chờ tải xong rồi bấm KHỚP lại.'); } catch (err) {}
          return;
        }

        var matchedOption = options.find(function (option) {
          return String(option && option.value || '').trim() === pageId;
        });

        if (!matchedOption) {
          try {
            alert('KHÔNG TÌM THẤY FANPAGE\n\nKhông tìm thấy PAGE có ID: ' + pageId);
          } catch (err) {}
          return;
        }

        // Chỉ chọn PAGE thật đã tồn tại trong danh sách, không tự tạo option giả.
        elSelect.value = pageId;
        matchedOption.selected = true;
        try { elSelect.dispatchEvent(new Event('input', { bubbles: true })); } catch (err) {}
        try { elSelect.dispatchEvent(new Event('change', { bubbles: true })); } catch (err) {}
        try { _clhUpdateResultIdPageLink(); } catch (err) {}
        return;
      }

      var copyPageIdText = t.closest ? t.closest('#result_id_page_copy') : (t.id === 'result_id_page_copy' ? t : null);
      if (copyPageIdText) {
        try { e.preventDefault(); } catch (err) {}
        try { e.stopPropagation(); } catch (err) {}

        var copiedPageId = String(copyPageIdText.textContent || '').trim();
        if (!copiedPageId) copiedPageId = _clhGetCurrentPageId();
        _clhCopyPageId(copiedPageId);
        return;
      }

      if (t.id === 'result_id_page_link') {
        var pageId = _clhResultPageId();
        if (!pageId) {
          e.preventDefault();
          return;
        }
        var url = _clhBuildInboxUrl(pageId);
        // Set href for normal behavior and also explicitly open new window
        t.setAttribute('href', url);
        try { window.open(url, '_blank', 'noopener'); } catch (err) {}
      }
    }, true);

    // Mutation observer to update when popup content is injected/rendered
    var _clhObs = new MutationObserver(function () {
      _clhUpdateResultIdPageLink();
    });
    _clhObs.observe(document.documentElement, { childList: true, subtree: true });

    // Initial update
    _clhUpdateResultIdPageLink();
  } catch (e) {
    // silent
  }
})();

// ====== PATCH (2026-02-05): UI switch "BẮT BUỘC GỬI KÈM ẢNH" (default: OFF) ======
// - Lưu trạng thái vào localStorage key: armkt_require_image_with_photo
// - Khi bật: nếu upload/send ảnh lỗi => popup "LỖI GỬI ẢNH" + dừng gửi (logic nằm trong _0x145be3)
// - Khi tắt: giữ hành vi hiện tại
(function () {
  var KEY = 'armkt_require_image_with_photo';
  var RETRY_KEY = 'armkt_image_retry_minutes';
  var ID = 'require_image_switch';
  var RETRY_ID = 'armkt_image_retry_minutes';
  var STATUS_ID = 'armkt_image_retry_setting_status';
  var DEFAULT_RETRY_MINUTES = 120;
  var MIN_RETRY_MINUTES = 15;
  var MAX_RETRY_MINUTES = 2880; // 2.4.5: 15 phút – 48 giờ
  var ACTION_SYNC = 'ARMKT_BG_CAMPAIGN_REQUIRE_IMAGE_SET_V1';
  var retrySyncTimer = null;
  var retrySyncRequestId = 0;

  function getVal() {
    try {
      var v = localStorage.getItem(KEY);
      if (v === null || v === undefined || v === '') return '0'; // default OFF
      return v;
    } catch (e) {
      return '0';
    }
  }

  function setVal(on) {
    try {
      localStorage.setItem(KEY, on ? '1' : '0');
    } catch (e) {}
  }

  function normalizeRetryMinutes(value) {
    var parsed = parseInt(value, 10);
    if (!Number.isFinite(parsed)) parsed = DEFAULT_RETRY_MINUTES;
    return Math.min(MAX_RETRY_MINUTES, Math.max(MIN_RETRY_MINUTES, parsed));
  }

  function getRetryMinutes() {
    try {
      var stored = localStorage.getItem(RETRY_KEY);
      if (stored === null || stored === undefined || stored === '') return DEFAULT_RETRY_MINUTES;
      return normalizeRetryMinutes(stored);
    } catch (e) {
      return DEFAULT_RETRY_MINUTES;
    }
  }

  function setRetryMinutes(value) {
    var minutes = normalizeRetryMinutes(value);
    try { localStorage.setItem(RETRY_KEY, String(minutes)); } catch (e) {}
    return minutes;
  }

  function updateRequireImageCardState() {
    var card = document.getElementById('armkt_require_image_card');
    var toggle = document.getElementById(ID);
    if (card && toggle) card.classList.toggle('is-disabled', !toggle.checked);
  }

  function setRetrySettingStatus(text) {
    try {
      var status = document.getElementById(STATUS_ID);
      if (status) status.textContent = String(text || '');
    } catch (e) {}
  }

  function syncRequireImageToBackground(on, retryMinutes, options) {
    try {
      if (!chrome || !chrome.runtime || typeof chrome.runtime.sendMessage !== 'function') return;
      options = options || {};
      var updateRetryMinutes = options.updateRetryMinutes !== false;
      // BẢN SỬA 25/08/2026: chỉ thao tác nhập thời gian THỰC SỰ của người dùng
      // mới được phép đổi mốc imageRetryAt đang đếm. Khởi tạo/mở lại addon chỉ
      // đồng bộ giá trị cài đặt, tuyệt đối không reset thời gian chờ lỗi ảnh.
      var resetImageRetryCountdown = options.resetImageRetryCountdown === true;
      var minutes = normalizeRetryMinutes(retryMinutes);
      var requestId = ++retrySyncRequestId;
      chrome.runtime.sendMessage({
        action: ACTION_SYNC,
        requireImage: !!on,
        imageRetryMinutes: minutes,
        updateRetryMinutes: updateRetryMinutes,
        resetImageRetryCountdown: resetImageRetryCountdown
      }, function (response) {
        try {
          // Bỏ qua phản hồi cũ đến muộn để không ghi đè số phút vừa nhập.
          if (requestId !== retrySyncRequestId) return;
          var error = chrome.runtime.lastError;
          if (error) {
            setRetrySettingStatus('Không đồng bộ được cài đặt: ' + (error.message || 'Lỗi không xác định'));
            return;
          }
          response = response || {};
          // Bật/tắt công tắc chỉ đổi trạng thái bắt buộc ảnh, tuyệt đối không
          // lấy giá trị mặc định/cũ từ background để ghi đè thời gian thử lại.
          var appliedMinutes = updateRetryMinutes
            ? normalizeRetryMinutes(response.imageRetryMinutes != null ? response.imageRetryMinutes : minutes)
            : minutes;
          setRetryMinutes(appliedMinutes);
          var retryInput = document.getElementById(RETRY_ID);
          if (retryInput && document.activeElement !== retryInput) retryInput.value = String(appliedMinutes);
          if (updateRetryMinutes) {
            setRetrySettingStatus('Đã áp dụng thời gian thử lại ' + appliedMinutes + ' phút.');
          }

          // Báo cho phần giao diện kết quả dùng ngay state mới từ background,
          // tránh bộ đếm vẫn hiển thị mốc cũ cho đến sự kiện gửi tiếp theo.
          try {
            window.dispatchEvent(new CustomEvent('armkt:image-retry-setting-applied', {
              detail: {
                imageRetryMinutes: appliedMinutes,
                state: response.state || null
              }
            }));
          } catch (eventError) {}
        } catch (e) {}
      });
    } catch (e) {}
  }

  function applyOnce() {
    var el = document.getElementById(ID);
    var retryInput = document.getElementById(RETRY_ID);
    if (!el || !retryInput) return false;
    var v = getVal();
    el.checked = (v === '1' || v === 'true' || v === 'on');
    retryInput.value = String(getRetryMinutes());
    updateRequireImageCardState();
    return true;
  }

  function bindOnce() {
    var el = document.getElementById(ID);
    var retryInput = document.getElementById(RETRY_ID);
    if (!el || !retryInput || el.__armkt_bound_require_img) return false;
    el.__armkt_bound_require_img = true;
    el.addEventListener('change', function () {
      var isOn = !!el.checked;
      setVal(isOn);
      updateRequireImageCardState();
      // Nếu vừa tắt thì đóng ngay popup lỗi ảnh đang hiện từ kết quả trước đó.
      if (!isOn) {
        try {
          var popup = document.getElementById('autoRMKTImageErrorOverlay');
          if (popup) popup.remove();
        } catch (e) {}
      }
      // Bật/tắt chỉ thay đổi trạng thái bắt buộc ảnh. Luôn chụp và lưu lại
      // đúng số phút đang hiển thị, không cho công tắc reset về 180 phút.
      var currentRetryMinutes = setRetryMinutes(retryInput.value || getRetryMinutes());
      retryInput.value = String(currentRetryMinutes);
      syncRequireImageToBackground(isOn, currentRetryMinutes, { updateRetryMinutes: false });
    }, true);

    function commitRetryMinutes(explicitValue) {
      if (retrySyncTimer) {
        clearTimeout(retrySyncTimer);
        retrySyncTimer = null;
      }
      var sourceValue = explicitValue != null ? explicitValue : retryInput.value;
      if (String(sourceValue).trim() === '') return;
      var minutes = setRetryMinutes(sourceValue);
      retryInput.value = String(minutes);
      setRetrySettingStatus('Đang áp dụng thời gian thử lại ' + minutes + ' phút...');
      syncRequireImageToBackground(!!el.checked, minutes, { updateRetryMinutes: true, resetImageRetryCountdown: true });
    }

    retryInput.addEventListener('input', function () {
      var rawValue = String(retryInput.value || '').trim();
      if (retrySyncTimer) {
        clearTimeout(retrySyncTimer);
        retrySyncTimer = null;
      }
      if (rawValue === '') {
        setRetrySettingStatus('Hãy nhập thời gian thử lại từ 1 phút.');
        return;
      }
      var parsed = parseInt(rawValue, 10);
      if (!Number.isFinite(parsed)) return;

      // Lưu và đồng bộ ngay số hợp lệ vừa nhập. Chụp lại giá trị tại thời điểm
      // nhập để dữ liệu chiến dịch cũ không thể ghi đè trước lúc gửi background.
      var capturedMinutes = normalizeRetryMinutes(parsed);
      setRetryMinutes(capturedMinutes);
      setRetrySettingStatus('Đang áp dụng thời gian thử lại ' + capturedMinutes + ' phút...');
      syncRequireImageToBackground(!!el.checked, capturedMinutes, { updateRetryMinutes: true, resetImageRetryCountdown: true });
    }, false);
    retryInput.addEventListener('change', function () { commitRetryMinutes(retryInput.value); }, false);
    retryInput.addEventListener('blur', function () { commitRetryMinutes(retryInput.value); }, false);
    retryInput.addEventListener('keydown', function (event) {
      if (event && event.key === 'Enter') {
        event.preventDefault();
        commitRetryMinutes(retryInput.value);
        try { retryInput.blur(); } catch (e) {}
      }
    }, false);
    return true;
  }

  function init() {
    // 25/08/2026: cài đặt này đã chuyển sang PHP theo SẢN PHẨM.
    // Không tự đồng bộ localStorage cũ vào background khi mở addon; nguồn chuẩn được
    // background_campaign_content.js lấy từ PHP trước khi tạo chiến dịch.
    return;
    // Ensure default is written once
    try {
      if (localStorage.getItem(KEY) === null) localStorage.setItem(KEY, '0');
      if (localStorage.getItem(RETRY_KEY) === null) localStorage.setItem(RETRY_KEY, String(DEFAULT_RETRY_MINUTES));
    } catch (e) {}

    var tries = 0;
    var t = setInterval(function () {
      tries++;
      var ok = applyOnce();
      var ok2 = bindOnce();
      if (ok) {
        try {
          var current = getVal();
          syncRequireImageToBackground(current === '1' || current === 'true' || current === 'on', getRetryMinutes(), { updateRetryMinutes: true, resetImageRetryCountdown: false });
        } catch (e) {}
      }
      if ((ok && ok2) || tries > 120) clearInterval(t);
    }, 250);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
// ====== /PATCH ======

/*
  =====================
  CLH PATCH (2026-02-01)
  =====================
  Yêu cầu: Ở step 2 lưu lại dữ liệu 2 phần:
  - Nội dung tin nhắn (#messages)
  - Khoảng cách gửi giữa các tin nhắn (giây) (#from_time, #to_time)
  Sau đó tự hiển thị lại ở lần sau.

  Ghi chú:
  - Giữ nguyên toàn bộ logic cũ; patch này chỉ thêm cơ chế lưu/khôi phục UI.
  - Dùng localStorage để lưu nhanh trên máy (giống các phần state khác đang dùng).
  - Có debounce cho textarea để tránh ghi liên tục.
*/
(function () {
  try {
    var KEY_MSG = 'clh_step2_messages';
    var KEY_FROM = 'clh_step2_delay_from';
    var KEY_TO = 'clh_step2_delay_to';

    function _clhSafeGet(k) {
      try { return localStorage.getItem(k) || ''; } catch (e) { return ''; }
    }
    function _clhSafeSet(k, v) {
      try { localStorage.setItem(k, String(v == null ? '' : v)); } catch (e) {}
    }

    // BẢN SỬA 2026-09-08: Bỏ quy tắc khoảng cách gửi theo chữ OUT.
    // Mọi Tên hồ sơ Chrome đều dùng mặc định 2-4 giây.
    // Cặp mặc định cũ 8-10 giây do quy tắc OUT trước đây cũng được tự chuyển về 2-4;
    // các khoảng người dùng tự chỉnh khác vẫn được giữ nguyên.
    function _clhApplyDelayByProfile(profileName, forceProfileRule) {
      var elFrom = document.getElementById('from_time');
      var elTo = document.getElementById('to_time');
      if (!elFrom && !elTo) return;

      var defaultFrom = '5'; // 2.2.7: mặc định 5-10 giây
      var defaultTo = '10';
      var savedFrom = _clhSafeGet(KEY_FROM);
      var savedTo = _clhSafeGet(KEY_TO);

      // Luôn tôn trọng khoảng người dùng đã tự chỉnh; chỉ migrate các cặp
      // mặc định cũ 1-3 / 2-4 / 8-10 về mặc định chung 2-4 giây.
      var isKnownDefault =
        (savedFrom === '1' && savedTo === '3') ||
        (savedFrom === '2' && savedTo === '4') ||
        (savedFrom === '8' && savedTo === '10');
      var useFrom = !savedFrom || isKnownDefault ? defaultFrom : savedFrom;
      var useTo = !savedTo || isKnownDefault ? defaultTo : savedTo;

      if (elFrom && elFrom.value !== useFrom) elFrom.value = useFrom;
      if (elTo && elTo.value !== useTo) elTo.value = useTo;

      _clhSafeSet(KEY_FROM, useFrom);
      _clhSafeSet(KEY_TO, useTo);

      if (elFrom) {
        try { elFrom.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
        try { elFrom.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) {}
      }
      if (elTo) {
        try { elTo.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
        try { elTo.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) {}
      }
    }

    function _clhRestoreStep2() {
      var elMsg = document.getElementById('messages');
      var elFrom = document.getElementById('from_time');
      var elTo = document.getElementById('to_time');
      if (!elMsg && !elFrom && !elTo) return;

      var savedMsg = _clhSafeGet(KEY_MSG);

      // Chỉ set khi có dữ liệu đã lưu (tránh ghi đè mặc định của hệ thống)
      if (elMsg && savedMsg) {
        elMsg.value = savedMsg;
        // Trigger để các handler hiện có (nếu có) cập nhật UI phụ
        try { elMsg.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
        try { elMsg.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) {}
      }

      try {
        chrome.storage.local.get({ armkt_chrome_profile_name: '' }, function (result) {
          _clhApplyDelayByProfile(
            result && result.armkt_chrome_profile_name ? result.armkt_chrome_profile_name : '',
            false
          );
        });
      } catch (e) {
        _clhApplyDelayByProfile('', false);
      }
    }

    function _clhBindPersistStep2() {
      var elMsg = document.getElementById('messages');
      var elFrom = document.getElementById('from_time');
      var elTo = document.getElementById('to_time');
      if (!elMsg && !elFrom && !elTo) return;

      // Debounce cho textarea (đỡ spam localStorage)
      var tMsg = null;
      function saveMsgNow() {
        if (!elMsg) return;
        _clhSafeSet(KEY_MSG, elMsg.value || '');
      }
      function onMsgInput() {
        if (tMsg) clearTimeout(tMsg);
        tMsg = setTimeout(saveMsgNow, 300);
      }

      function saveDelay() {
        if (elFrom) _clhSafeSet(KEY_FROM, elFrom.value || '');
        if (elTo) _clhSafeSet(KEY_TO, elTo.value || '');
      }

      if (elMsg) {
        elMsg.addEventListener('input', onMsgInput, true);
        elMsg.addEventListener('change', saveMsgNow, true);
        elMsg.addEventListener('blur', saveMsgNow, true);
      }
      if (elFrom) {
        elFrom.addEventListener('input', saveDelay, true);
        elFrom.addEventListener('change', saveDelay, true);
        elFrom.addEventListener('blur', saveDelay, true);
      }
      if (elTo) {
        elTo.addEventListener('input', saveDelay, true);
        elTo.addEventListener('change', saveDelay, true);
        elTo.addEventListener('blur', saveDelay, true);
      }
    }

    var _clhProfileDelayListenerBound = false;
    function _clhBindProfileDelayRule() {
      if (_clhProfileDelayListenerBound) return;
      _clhProfileDelayListenerBound = true;

      // Event delegation vẫn giữ để tương thích luồng đổi Tên hồ sơ Chrome;
      // việc đổi tên không còn làm khoảng cách phụ thuộc vào chữ OUT.
      document.addEventListener('input', function (event) {
        var target = event && event.target;
        if (!target || !target.matches || !target.matches('.armkt-chrome-profile-name')) return;
        _clhApplyDelayByProfile(target.value || '', true);
      }, true);
      document.addEventListener('change', function (event) {
        var target = event && event.target;
        if (!target || !target.matches || !target.matches('.armkt-chrome-profile-name')) return;
        _clhApplyDelayByProfile(target.value || '', true);
      }, true);

      // Đồng bộ thêm với event chính thức sau khi Tên hồ sơ được lưu.
      window.addEventListener('armkt_profile_name_changed', function (event) {
        var detail = event && event.detail ? event.detail : {};
        _clhApplyDelayByProfile(detail.profileName || '', true);
      });
    }

    function _clhInit() {
      _clhRestoreStep2();
      _clhBindPersistStep2();
      _clhBindProfileDelayRule();
    }

    // Run after DOM ready; also retry a few times because popup renders step blocks asynchronously
    function _clhInitWithRetries() {
      var tries = 0;
      var maxTries = 25; // ~25 * 200ms = 5s
      var intervalMs = 200;
      var t = setInterval(function () {
        tries++;
        _clhInit();
        // stop once the fields exist
        var ok = !!(document.getElementById('messages') || document.getElementById('from_time') || document.getElementById('to_time'));
        if (ok || tries >= maxTries) clearInterval(t);
      }, intervalMs);
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () {
        setTimeout(_clhInitWithRetries, 250);
      });
    } else {
      setTimeout(_clhInitWithRetries, 250);
    }
  } catch (e) {
    // silent
  }
})();


/*
  PATCH: Hiển thị số giây chờ của lần gửi kế tiếp ngay trên dòng
  "Đã gửi: x/y (Ns)" và cập nhật lại khi số đã gửi thực tế vừa nhảy.
  - Không đếm ngược.
  - Mỗi lần hệ thống random ra thời gian chờ mới, patch lưu số giây đó.
  - Khi số "Đã gửi" đổi, patch render lại đúng số giây của lần chờ vừa được áp dụng.
  - Tự ẩn khi dừng / hoàn tất.
*/
(function () {
  if (window.__armktStaticWaitPatchLoaded) return;
  window.__armktStaticWaitPatchLoaded = true;

  let nextWaitSecs = 0;
  let lastRenderedSentText = '';
  let sentObserver = null;

  function getCountdownEl() {
    return document.getElementById('fchat_ai_countdown');
  }

  function getSentNumberEl() {
    return document.getElementById('fchat_ai_number_send');
  }

  function isSendingNow() {
    try {
      return String($('#fchat_ai_sending').val()) !== '0';
    } catch (e) {
      return true;
    }
  }

  function renderWait() {
    const el = getCountdownEl();
    if (!el) return;
    if (!(nextWaitSecs > 0) || !isSendingNow()) {
      el.textContent = '';
      el.style.display = 'none';
      return;
    }
    el.textContent = ' (' + nextWaitSecs + 's)';
    el.style.display = '';
  }

  function attachSentObserver() {
    if (sentObserver) return;
    const sentEl = getSentNumberEl();
    if (!sentEl || typeof MutationObserver === 'undefined') return;
    sentObserver = new MutationObserver(function () {
      const current = (sentEl.textContent || '').trim();
      if (current !== lastRenderedSentText) {
        lastRenderedSentText = current;
        renderWait();
      }
    });
    sentObserver.observe(sentEl, { childList: true, characterData: true, subtree: true });
    lastRenderedSentText = (sentEl.textContent || '').trim();
  }

  window.__armktClearNextWaitSeconds = function () {
    nextWaitSecs = 0;
    renderWait();
  };

  window.__armktSetNextWaitSeconds = function (delayMs) {
    const ms = Number(delayMs) || 0;
    nextWaitSecs = ms > 0 ? Math.max(1, Math.ceil(ms / 1000)) : 0;
    attachSentObserver();
    renderWait();
  };

  document.addEventListener('DOMContentLoaded', function () {
    attachSentObserver();
    renderWait();
  });

  setTimeout(function () {
    attachSentObserver();
    renderWait();
  }, 0);
})();;

/* =========================================================
 * AutoRMKT v2.0.4 - Ô NGÀY NATIVE CHROME CÓ THỂ SỬA TRỰC TIẾP
 * - BẢN SỬA 2026-09-17: bỏ ép showPicker() ở capture phase.
 * - Không chặn click, keydown, input hoặc change của input type="date".
 * - Chrome tự quản lý focus, chọn ngày, sửa ngày bằng bàn phím và icon lịch.
 * - Tránh tình trạng mỗi lần click vào một phần ngày lại bị mở picker và
 *   làm mất thao tác chỉnh ngày đang thực hiện.
 * ========================================================= */
(function () {
  'use strict';

  function armktMarkNativeDateInput(inputId) {
    var input = document.getElementById(inputId);
    if (!input || input.dataset.armktNativeDateBound === '1') return;
    input.dataset.armktNativeDateBound = '1';
    // Cố ý không gắn click/keydown handler: để input date native xử lý 100%.
  }

  function armktInitNativeDateInputs() {
    armktMarkNativeDateInput('from_time_interaction');
    armktMarkNativeDateInput('to_time_interaction');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', armktInitNativeDateInputs, { once: true });
  } else {
    armktInitNativeDateInputs();
  }

  var observer = new MutationObserver(function () {
    armktInitNativeDateInputs();
  });

  observer.observe(document.documentElement, {
    childList: true,
    subtree: true
  });
})();


// ====== PATCH (2026-07-11): UI switch "GỬI CẢNH BÁO LỖI ĐĂNG NHẬP QUA EMAIL" ======
// - Mặc định bật.
// - Lưu vào chrome.storage.local để background service worker đọc được ngay cả khi popup đóng.
(function () {
  'use strict';

  var STORAGE_KEY = 'armkt_login_email_alert_enabled_v1';
  var SWITCH_ID = 'login_email_alert_switch';
  var CARD_ID = 'armkt_login_email_card';

  function applyState(enabled) {
    var input = document.getElementById(SWITCH_ID);
    var card = document.getElementById(CARD_ID);
    if (input) input.checked = true;
    if (card) card.classList.remove('is-disabled');
  }

  function loadState() {
    try {
      chrome.storage.local.get(STORAGE_KEY, function (result) {
        applyState(true);
        try { chrome.storage.local.set({ [STORAGE_KEY]: true }); } catch (_) {}
      });
    } catch (_) {
      applyState(true);
    }
  }

  function bindSwitch() {
    var input = document.getElementById(SWITCH_ID);
    if (!input || input.dataset.armktBound === '1') return;
    input.dataset.armktBound = '1';
    input.addEventListener('change', function () {
      applyState(true);
      try { chrome.storage.local.set({ [STORAGE_KEY]: true }); } catch (_) {}
    });
    loadState();
  }

  bindSwitch();
  try {
    new MutationObserver(bindSwitch).observe(document.documentElement, { childList: true, subtree: true });
  } catch (_) {}
})();


/* Đồng bộ phiên bản giao diện từ manifest, kể cả khi mở lại popup. */
(function () {
  'use strict';
  const label = 'v' + chrome.runtime.getManifest().version;
  const selector = '[data-armkt-addon-version]';
  function update(root) {
    if (root.nodeType !== 1 && root.nodeType !== 9) return;
    if (root.matches && root.matches(selector) && root.textContent !== label) root.textContent = label;
    root.querySelectorAll(selector).forEach(function (node) {
      if (node.textContent !== label) node.textContent = label;
    });
  }
  update(document);
  new MutationObserver(function (changes) {
    changes.forEach(function (change) {
      change.addedNodes.forEach(update);
    });
  }).observe(document.documentElement, { childList: true, subtree: true });
})();
