'use strict';

const runtime = require('./runtime/app');
const { MiniGameRenderer } = require('./runtime/renderer');

function drawBootProbe(label) {
  try {
    const wxApi = typeof wx !== 'undefined' ? wx : null;
    const probeCanvas =
      (typeof canvas !== 'undefined' && canvas) ||
      (typeof GameGlobal !== 'undefined' && GameGlobal.canvas) ||
      (wxApi && wxApi.createCanvas ? wxApi.createCanvas() : null);

    if (!probeCanvas || !probeCanvas.getContext) {
      console.log('[mini-renderer] boot probe skipped: no canvas');
      return;
    }

    if (typeof GameGlobal !== 'undefined' && !GameGlobal.canvas) {
      GameGlobal.canvas = probeCanvas;
    }

    const systemInfo = wxApi && wxApi.getSystemInfoSync
      ? wxApi.getSystemInfoSync()
      : { screenWidth: 375, screenHeight: 667, pixelRatio: 2 };
    const pixelRatio = systemInfo.pixelRatio || 2;
    probeCanvas.width = Math.floor(systemInfo.screenWidth * pixelRatio);
    probeCanvas.height = Math.floor(systemInfo.screenHeight * pixelRatio);

    const probeCtx = probeCanvas.getContext('2d');
    if (!probeCtx) {
      console.log('[mini-renderer] boot probe skipped: no 2d context');
      return;
    }

    probeCtx.scale(pixelRatio, pixelRatio);
    probeCtx.fillStyle = '#111827';
    probeCtx.fillRect(0, 0, systemInfo.screenWidth, systemInfo.screenHeight);
    probeCtx.fillStyle = '#22c55e';
    probeCtx.font = 'bold 24px sans-serif';
    probeCtx.fillText('BOOT PROBE', 20, 42);
    probeCtx.fillStyle = '#e5e7eb';
    probeCtx.font = '14px sans-serif';
    probeCtx.fillText(label, 20, 68);
    console.log('[mini-renderer] boot probe drawn', {
      width: systemInfo.screenWidth,
      height: systemInfo.screenHeight,
      pixelRatio,
    });
  } catch (error) {
    console.error('[mini-renderer] boot probe failed:', error);
  }
}

try {
  console.log('[mini-renderer] start enter');
  drawBootProbe('如果你看到这行，说明入口画布可见');
  const renderer = new MiniGameRenderer(runtime);
  renderer.start();
} catch (error) {
  console.error('[mini-renderer] start failed:', error);
  if (typeof wx !== 'undefined' && wx.showModal) {
    wx.showModal({
      title: '渲染器启动失败',
      content: error.message || String(error),
      showCancel: false,
    });
  }
}

runtime.bootstrap().catch((error) => {
  console.error('[mini-runtime] bootstrap failed:', error);
  if (typeof wx !== 'undefined' && wx.showModal) {
    wx.showModal({
      title: '启动失败',
      content: error.message || '小游戏启动失败，请检查后端地址与微信登录配置',
      showCancel: false,
    });
  }
});
