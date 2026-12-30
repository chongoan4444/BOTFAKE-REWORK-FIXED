/**
 * ====== PATCH: STT CỐ ĐỊNH BÊN TRÁI CÁC KHUNG NỘI DUNG ======
 * - Bước 1: Danh sách khách hàng.
 * - Bước 2: Nội dung tin nhắn.
 * - Bước 3: Danh sách Thành công / Lỗi / Chưa gửi.
 *
 * STT chỉ dùng để hiển thị, không chèn vào giá trị textarea nên không ảnh hưởng
 * tới dữ liệu quét, gửi tin, copy, tải TXT hoặc dữ liệu đang lưu trong chiến dịch.
 * Khi textarea cuộn dọc, cột STT cuộn đồng bộ giống giao diện PHP.
 */
(function () {
    'use strict';

    const TARGET_IDS = [
        'list_customer',
        'messages',
        'list_customer_sending_success',
        'list_customer_sending_failure',
        'list_customer_sending_pending'
    ];

    const stateByTextarea = new WeakMap();

    function normalizeLineCount(value) {
        const text = String(value == null ? '' : value).replace(/\r\n?/g, '\n');
        return Math.max(1, text.split('\n').length);
    }

    function buildNumbers(count) {
        const chunks = [];
        const chunkSize = 1000;
        for (let start = 1; start <= count; start += chunkSize) {
            const end = Math.min(count, start + chunkSize - 1);
            const lines = new Array(end - start + 1);
            for (let number = start; number <= end; number += 1) {
                lines[number - start] = String(number);
            }
            chunks.push(lines.join('\n'));
        }
        return chunks.join('\n');
    }

    /* 2.7.5: số thứ tự nằm trong lớp con, DỊCH theo đúng độ cuộn của textarea (không dùng scrollTop của cột số — cột số có thể
     * không cuộn xa bằng textarea, cuối danh sách bị lệch nửa / một dòng). */
    function linesOf(state) {
        if (!state.lines) {
            state.lines = document.createElement('div');
            state.lines.className = 'armkt-line-numbers-inner';
            state.lines.style.cssText = 'display:block;white-space:pre;will-change:transform';
            state.numbers.textContent = '';
            state.numbers.appendChild(state.lines);
        }
        return state.lines;
    }
    function syncScroll(textarea, state) {
        const t = 'translate3d(0,' + (-Math.max(0, textarea.scrollTop || 0)) + 'px,0)';
        const lines = linesOf(state);
        if (lines.style.transform !== t) lines.style.transform = t;
        if (state.numbers.scrollTop) state.numbers.scrollTop = 0;
    }

    function syncVisibility(textarea, wrapper) {
        const hidden = textarea.classList.contains('d-none') || textarea.hidden;
        wrapper.classList.toggle('d-none', hidden);
    }

    function updateNumbers(textarea, force) {
        const state = stateByTextarea.get(textarea);
        if (!state) return;

        const value = textarea.value || '';
        const lineCount = normalizeLineCount(value);
        if (force || state.lastLineCount !== lineCount) {
            linesOf(state).textContent = buildNumbers(lineCount);
            state.lastLineCount = lineCount;
        }
        state.lastValue = value;
        syncVisibility(textarea, state.wrapper);
        fitGutter(textarea, state);
    }

    /* 2.6.1: cột STT luôn khớp từng dòng với textarea —
     * - lấy đúng lề trên/dưới, cỡ chữ, chiều cao dòng và kiểu chữ của textarea (CSS khung tiện ích ghi đè lề textarea 6px còn cột STT 8px → lệch 2px);
     * - cao bằng vùng chữ của textarea, KHÔNG gồm thanh cuộn ngang (Nội dung tin nhắn / danh sách dài kéo ngang có thanh cuộn ~1 dòng,
     *   cột STT cao hơn nên cuộn tới cuối bị lệch gần 1 dòng). */
    function alignGutter(textarea, state) {
        const cs = window.getComputedStyle(textarea);
        const style = state.numbers.style;
        const set = function (name, value) {
            if (value && style.getPropertyValue(name) !== value) style.setProperty(name, value, 'important');
        };
        set('box-sizing', 'border-box');
        set('padding-top', cs.paddingTop);
        set('padding-bottom', cs.paddingBottom);
        set('font-family', cs.fontFamily);
        set('font-size', cs.fontSize);
        set('line-height', cs.lineHeight);
        set('font-variant-numeric', 'tabular-nums');
        set('top', textarea.offsetTop + 'px');
        set('bottom', 'auto');
        set('min-height', '0px');
        if (textarea.clientHeight > 0) set('height', textarea.clientHeight + 'px');
        syncScroll(textarea, state);
    }

    // 4.7.3: cột STT rộng vừa đủ số chữ số của STT lớn nhất (không cố định 62px); nội dung dịch theo đúng bề rộng cột.
    function fitGutter(textarea, state) {
        alignGutter(textarea, state);
        const width = state.numbers.offsetWidth;
        if (!width || width === state.gutterWidth) return;
        state.gutterWidth = width;
        textarea.style.setProperty('padding-left', (width + 10) + 'px', 'important');
    }

    function wrapTextarea(textarea) {
        if (!textarea || stateByTextarea.has(textarea)) return;
        if (textarea.closest('.armkt-numbered-textarea-wrap')) return;

        const wrapper = document.createElement('div');
        wrapper.className = 'armkt-numbered-textarea-wrap';
        wrapper.dataset.armktTextareaId = textarea.id;

        const numbers = document.createElement('div');
        numbers.className = 'armkt-line-numbers';
        numbers.setAttribute('aria-hidden', 'true');

        const parent = textarea.parentNode;
        if (!parent) return;
        parent.insertBefore(wrapper, textarea);
        wrapper.appendChild(numbers);
        wrapper.appendChild(textarea);
        textarea.classList.add('armkt-numbered-textarea');
        textarea.setAttribute('wrap', 'off');

        const state = {
            wrapper: wrapper,
            numbers: numbers,
            lastValue: null,
            lastLineCount: 0
        };
        stateByTextarea.set(textarea, state);

        textarea.addEventListener('scroll', function () {
            if (textarea.clientHeight > 0 && numbers.style.getPropertyValue('height') !== textarea.clientHeight + 'px') alignGutter(textarea, state);
            syncScroll(textarea, state);
        }, { passive: true });
        // Kéo đổi cỡ khung (góc phải dưới) → cột STT đổi theo ngay.
        if (window.ResizeObserver) new ResizeObserver(function () { alignGutter(textarea, state); }).observe(textarea);

        textarea.addEventListener('input', function () {
            updateNumbers(textarea, false);
        });

        textarea.addEventListener('change', function () {
            updateNumbers(textarea, false);
        });

        new MutationObserver(function () {
            syncVisibility(textarea, wrapper);
            updateNumbers(textarea, false);
        }).observe(textarea, {
            attributes: true,
            attributeFilter: ['class', 'hidden', 'style', 'rows', 'disabled']
        });

        updateNumbers(textarea, true);
    }

    function scanTargets() {
        TARGET_IDS.forEach(function (id) {
            wrapTextarea(document.getElementById(id));
        });
    }

    const observer = new MutationObserver(scanTargets);
    observer.observe(document.documentElement, { childList: true, subtree: true });

    scanTargets();

    // Một số luồng cũ gán trực tiếp textarea.value hoặc jQuery .val() mà không phát sự kiện.
    // Kiểm tra nhẹ định kỳ để STT vẫn cập nhật đúng theo dữ liệu thực tế.
    window.setInterval(function () {
        TARGET_IDS.forEach(function (id) {
            const textarea = document.getElementById(id);
            if (!textarea) return;
            if (!stateByTextarea.has(textarea)) wrapTextarea(textarea);
            const state = stateByTextarea.get(textarea);
            if (state && state.lastValue !== (textarea.value || '')) {
                updateNumbers(textarea, false);
            } else if (state) {
                syncVisibility(textarea, state.wrapper);
                fitGutter(textarea, state);
            }
        });
    }, 400);
})();
