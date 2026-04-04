'use strict';

const runtime = require('./runtime/app');
const { MiniGameRenderer } = require('./runtime/renderer');

function resolveMainCanvas() {
  const wxApi = typeof wx !== 'undefined' ? wx : null;
  const candidates = [
    { source: 'global-canvas', value: typeof canvas !== 'undefined' ? canvas : null },
    {
      source: 'gameglobal-canvas',
      value: typeof GameGlobal !== 'undefined'
        ? (GameGlobal.canvas || GameGlobal.screencanvas || GameGlobal.__canvas || null)
        : null,
    },
    {
      source: 'globalthis-canvas',
      value: typeof globalThis !== 'undefined'
        ? (globalThis.canvas || globalThis.screencanvas || null)
        : null,
    },
    {
      source: 'wx-createCanvas',
      value: wxApi && wxApi.createCanvas ? wxApi.createCanvas() : null,
    },
  ];

  for (let i = 0; i < candidates.length; i += 1) {
    const candidate = candidates[i];
    if (candidate.value && typeof candidate.value.getContext === 'function') {
      return candidate;
    }
  }

  return { source: 'none', value: null };
}

function bindCanvasGlobals(mainCanvas) {
  if (!mainCanvas) {
    return;
  }

  if (typeof GameGlobal !== 'undefined') {
    GameGlobal.canvas = mainCanvas;
    GameGlobal.__canvas = mainCanvas;
  }

  if (typeof globalThis !== 'undefined') {
    globalThis.canvas = mainCanvas;
    globalThis.__canvas = mainCanvas;
  }
}

try {
  const canvasRef = resolveMainCanvas();
  console.log('[mini-renderer] main canvas resolved', {
    source: canvasRef.source,
    ok: Boolean(canvasRef.value),
  });
  bindCanvasGlobals(canvasRef.value);
  const renderer = new MiniGameRenderer(runtime, canvasRef.value);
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
