/* Demo: daily sending windows are disabled by the campaign engine. */
(() => {
  'use strict';
  document.getElementById('armkt_daily_schedule_card')?.remove();
  window.__armktDailyPauseSchedulePatchLoaded = true;
})();
