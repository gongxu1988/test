'use strict';

const runtime = require('./runtime/app');
const { MiniGameRenderer } = require('./runtime/renderer');

try {
  const renderer = new MiniGameRenderer(runtime);
  renderer.start();
} catch (error) {
  console.error('[mini-renderer] start failed:', error);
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
