/**
 * AutoRMKT TâmLAG v2.0.4 - NHẢY ĐÚNG ID KẾT QUẢ THEO PHẦN ĐANG HIỂN THỊ
 *
 * Giữ nguyên id="ketqua" ở Phần 1 và Phần 3 theo yêu cầu.
 * Vì HTML có hai phần tử cùng ID, trình duyệt mặc định chỉ nhảy tới phần tử đầu tiên.
 * Patch này chặn thao tác mặc định và tự chọn phần tử id="ketqua" nằm trong bước
 * đang hiển thị, sau đó cuộn đúng tới vị trí đó.
 *
 * 3.7.3: Phần 1 và Phần 3 cuộn tới đúng mép trên ô "Hồ sơ" (chừa 8px).
 */
(function AutoRMKTInstallActiveKetquaAnchorPatch() {
  'use strict';

  function isStepVisible(stepContainer) {
    if (!stepContainer) return false;
    if (stepContainer.classList.contains('d-none')) return false;

    var style = window.getComputedStyle(stepContainer);
    return style.display !== 'none' && style.visibility !== 'hidden';
  }

  function findActiveKetquaTarget() {
    var stepContainers = [
      document.getElementById('step_1_container'),
      document.getElementById('step_2_container'),
      document.getElementById('step_3_container')
    ];

    for (var index = 0; index < stepContainers.length; index += 1) {
      var stepContainer = stepContainers[index];
      if (!isStepVisible(stepContainer)) continue;

      // 3.7.3: Phần 1 nhảy tới mép trên ô Hồ sơ (ngay trên Fanpage gửi đi).
      if (stepContainer.id === 'step_1_container') {
        var step1Profile = stepContainer.querySelector('#armkt_result_profile_display_step_1');
        if (step1Profile) return step1Profile;
      }

      // 2.0.0: Phần 2 cũng nhảy tới mép trên ô "Hồ sơ: …" (như Phần 1 và Phần 3).
      if (stepContainer.id === 'step_2_container') {
        var step2Profile = stepContainer.querySelector('#armkt_result_profile_display_step_2');
        if (step2Profile && step2Profile.getClientRects().length) return step2Profile;
      }

      // Ở Phần 3, ưu tiên nhảy tới dòng Tên hồ sơ Chrome nằm ngay trên ID PAGE - TÊN PAGE.
      if (stepContainer.id === 'step_3_container') {
        var profileTarget = stepContainer.querySelector('#armkt_result_profile_display');
        if (profileTarget) return profileTarget;
      }

      var activeTarget = stepContainer.querySelector('[id="ketqua"]');
      if (activeTarget) return activeTarget;
    }

    var allTargets = document.querySelectorAll('[id="ketqua"]');
    return allTargets.length > 0 ? allTargets[0] : null;
  }

  // Cho các patch khác dùng đúng cùng một cơ chế cuộn như khi bấm tiêu đề AutoRMKT TâmLAG.
  // Nếu onlyStep1Or3 = true thì chỉ tự cuộn khi Phần 1 hoặc Phần 3 đang hiển thị.
  window.__armktScrollToActiveKetqua = function (onlyStep1Or3) {
    var visibleStep = null;
    ['1', '2', '3'].some(function (stepNumber) {
      var container = document.getElementById('step_' + stepNumber + '_container');
      if (!isStepVisible(container)) return false;
      visibleStep = stepNumber;
      return true;
    });

    if (onlyStep1Or3 && visibleStep !== '1' && visibleStep !== '3') return false;

    var target = findActiveKetquaTarget();
    if (!target || typeof target.scrollIntoView !== 'function') return false;

    var scroller = target.closest ? target.closest('#myModalABC .modal-body') : null;
    if (scroller && typeof scroller.scrollTo === 'function') {
      var offset = target.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 8;
      scroller.scrollTo({ top: Math.max(0, scroller.scrollTop + offset), behavior: 'smooth' });
      return true;
    }

    target.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
      inline: 'nearest'
    });
    return true;
  };

  document.addEventListener('click', function handleAutoRMKTTitleClick(event) {
    var clickedElement = event.target;
    if (!(clickedElement instanceof Element)) return;

    var titleLink = clickedElement.closest('#myModalABC .card-header .card-title a[href="#ketqua"]');
    if (!titleLink) return;

    var target = findActiveKetquaTarget();
    if (!target) return;

    event.preventDefault();
    event.stopPropagation();

    window.__armktScrollToActiveKetqua(false);
  }, true);
})();
