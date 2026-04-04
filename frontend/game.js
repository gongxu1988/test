'use strict';

// Minimal WeChat Mini Game bootstrap.
// This makes `frontend/` recognizable as a mini game project in WeChat DevTools.
// The gameplay/runtime bundle still needs to be connected by the actual build pipeline.
(function bootstrapMiniGame() {
  if (typeof wx === 'undefined') {
    console.warn('WeChat Mini Game API is unavailable.');
    return;
  }

  try {
    wx.setKeepScreenOn({ keepScreenOn: true });
  } catch (error) {
    console.warn('Failed to enable keep-screen-on.', error);
  }

  wx.onShow(() => {
    console.info('Mini game launched.');
  });

  wx.onHide(() => {
    console.info('Mini game hidden.');
  });

  console.info('Mini game bootstrap loaded. Connect the built gameplay bundle here if needed.');
})();
