'use strict';

const spine = require('../vendor/spine-canvas');
const config = require('../config');
const { GameConfig } = require('./game-config');

function getWx() {
  return typeof wx !== 'undefined' ? wx : null;
}

function loadText(url) {
  const wxApi = getWx();
  if (!wxApi || !wxApi.request) {
    return Promise.reject(new Error('wx.request 不可用'));
  }

  return new Promise((resolve, reject) => {
    wxApi.request({
      url,
      method: 'GET',
      timeout: 15000,
      success(res) {
        if (res.statusCode < 200 || res.statusCode >= 300) {
          reject(new Error(`加载文本失败: ${url} HTTP ${res.statusCode}`));
          return;
        }
        resolve(typeof res.data === 'string' ? res.data : JSON.stringify(res.data));
      },
      fail(err) {
        reject(new Error((err && err.errMsg) || `加载文本失败: ${url}`));
      },
    });
  });
}

function loadJson(url) {
  return loadText(url).then((text) => JSON.parse(text));
}

function loadImage(url) {
  const wxApi = getWx();
  if (!wxApi || !wxApi.createImage) {
    return Promise.reject(new Error('wx.createImage 不可用'));
  }

  return new Promise((resolve, reject) => {
    const image = wxApi.createImage();
    image.onload = () => resolve(image);
    image.onerror = (error) => reject(new Error((error && error.errMsg) || `加载图片失败: ${url}`));
    image.src = url;
  });
}

function normalizeAnimationName(name) {
  return String(name || '').trim().toLowerCase();
}

function getStateAnimationKey(state) {
  switch (state) {
    case 'moving':
      return 'run';
    case 'jumping':
    case 'dodging':
      return 'jump';
    case 'attack_startup':
    case 'attack_active':
    case 'attack_recovery':
      return 'weapon';
    case 'stunned':
      return 'hurt';
    case 'dead':
      return 'dead';
    case 'blocking':
    case 'idle':
    default:
      return 'idle';
  }
}

function buildAnimationCatalog(animationEntries, aliases) {
  const resolvedAliases = aliases || config.getRoleSpineAnimationAliases();
  const animationNames = (animationEntries || [])
    .map((entry) => (entry && entry.name ? entry.name : entry))
    .filter(Boolean);
  const normalizedNameMap = new Map();
  animationNames.forEach((name) => {
    normalizedNameMap.set(normalizeAnimationName(name), name);
  });

  const catalog = {
    availableNames: animationNames.slice(),
    byKey: {},
    first: animationNames[0] || null,
  };

  Object.keys(resolvedAliases).forEach((key) => {
    const alias = resolvedAliases[key];
    const matchedCandidate = (alias.candidates || []).find((candidate) => normalizedNameMap.has(normalizeAnimationName(candidate)));
    catalog.byKey[key] = {
      key,
      name: matchedCandidate ? normalizedNameMap.get(normalizeAnimationName(matchedCandidate)) : null,
      loop: alias.loop !== false,
      mixDuration: Number(alias.mixDuration || 0),
      jumpHeightPx: Number(alias.jumpHeightPx || 0),
      fallback: alias.fallback || 'idle',
    };
  });

  function resolveFallbackName(key, visited) {
    const entry = catalog.byKey[key];
    if (!entry) {
      return catalog.first;
    }
    if (entry.name) {
      return entry.name;
    }
    if (visited.has(key)) {
      return catalog.first;
    }

    visited.add(key);
    if (entry.fallback === 'first') {
      return catalog.first;
    }
    if (catalog.byKey[entry.fallback]) {
      return resolveFallbackName(entry.fallback, visited);
    }
    return catalog.first;
  }

  Object.keys(catalog.byKey).forEach((key) => {
    catalog.byKey[key].name = resolveFallbackName(key, new Set());
  });

  return catalog;
}

function resolveAnimationSpec(entity, catalog, aliases) {
  const resolvedCatalog = catalog || buildAnimationCatalog([], aliases);
  const key = getStateAnimationKey(entity && entity.state);
  const entry = resolvedCatalog.byKey[key] || resolvedCatalog.byKey.idle || {
    name: resolvedCatalog.first,
    loop: true,
    mixDuration: 0,
    jumpHeightPx: 0,
  };

  let yOffsetPx = 0;
  if (key === 'jump') {
    const duration = Math.max(1, GameConfig.JUMP_DURATION);
    const progress = Math.min(1, Math.max(0, (Number(entity && entity.stateFrames) + 1) / duration));
    const arc = progress <= 0.5 ? progress / 0.5 : (1 - progress) / 0.5;
    yOffsetPx = Math.round(Math.max(0, arc) * (entry.jumpHeightPx || GameConfig.JUMP_HEIGHT_PX || 0));
  }

  return {
    key,
    name: entry.name || resolvedCatalog.first,
    loop: entry.loop,
    mixDuration: entry.mixDuration,
    yOffsetPx,
  };
}

class SpineRoleRenderer {
  constructor(ctx, logger) {
    this._ctx = ctx;
    this._log = typeof logger === 'function' ? logger : function noop() {};
    this._loadPromise = null;
    this._isReady = false;
    this._skeletonData = null;
    this._baseBounds = { width: 1, height: 1 };
    this._instances = new Map();
    this._animationCatalog = buildAnimationCatalog([]);
    this._renderer = new spine.SkeletonRenderer(ctx);
    this._renderer.triangleRendering = true;
  }

  preload() {
    if (this._loadPromise) {
      return this._loadPromise;
    }

    this._loadPromise = this._load();
    return this._loadPromise;
  }

  isReady() {
    return this._isReady;
  }

  drawEntity(entity, x, y, options) {
    if (!this._isReady || !this._skeletonData || !entity) {
      return false;
    }

    const instance = this._getInstance(entity.playerId);
    const animation = resolveAnimationSpec(entity, this._animationCatalog);
    if (!animation.name) {
      return false;
    }
    if (instance.animationName !== animation.name || instance.loop !== animation.loop) {
      instance.stateData.defaultMix = animation.mixDuration;
      instance.animationState.setAnimation(0, animation.name, animation.loop);
      instance.animationName = animation.name;
      instance.loop = animation.loop;
    }

    const now = Date.now() / 1000;
    const delta = Math.min(0.05, Math.max(1 / 120, now - instance.lastFrameAt));
    instance.lastFrameAt = now;

    instance.animationState.update(delta);
    instance.animationState.apply(instance.skeleton);

    const targetHeight = (options && options.height) || 84;
    const scale = targetHeight / Math.max(1, this._baseBounds.height || 1);
    const scaleX = entity.facingRight ? scale : -scale;

    instance.skeleton.x = x;
    instance.skeleton.y = y + targetHeight * 0.42 - animation.yOffsetPx;
    instance.skeleton.scaleX = scaleX;
    instance.skeleton.scaleY = -scale;
    instance.skeleton.updateWorldTransform(spine.Physics.update);
    this._renderer.draw(instance.skeleton);
    return true;
  }

  _getInstance(playerId) {
    const key = Number(playerId || 0);
    if (this._instances.has(key)) {
      return this._instances.get(key);
    }

    const skeleton = new spine.Skeleton(this._skeletonData);
    skeleton.setToSetupPose();
    skeleton.updateWorldTransform(spine.Physics.update);

    const stateData = new spine.AnimationStateData(skeleton.data);
    stateData.defaultMix = 0.12;
    const animationState = new spine.AnimationState(stateData);
    const idleSpec = resolveAnimationSpec({ state: 'idle', stateFrames: 0 }, this._animationCatalog);
    if (idleSpec.name) {
      animationState.setAnimation(0, idleSpec.name, idleSpec.loop);
    }

    const instance = {
      skeleton,
      stateData,
      animationState,
      animationName: idleSpec.name,
      loop: idleSpec.loop,
      lastFrameAt: Date.now() / 1000,
    };
    this._instances.set(key, instance);
    return instance;
  }

  async _load() {
    const assets = config.getRoleSpineAssets();
    this._log('info', '开始加载远程骨骼角色资源', assets);

    const [atlasText, skeletonJson, image] = await Promise.all([
      loadText(assets.atlasUrl),
      loadJson(assets.skeletonUrl),
      loadImage(assets.imageUrl),
    ]);

    const atlas = new spine.TextureAtlas(atlasText);
    for (let j = 0; j < atlas.pages.length; j += 1) {
      atlas.pages[j].setTexture(new spine.CanvasTexture(image));
    }

    const atlasLoader = new spine.AtlasAttachmentLoader(atlas);
    const skeletonJsonReader = new spine.SkeletonJson(atlasLoader);
    const skeletonData = skeletonJsonReader.readSkeletonData(skeletonJson);
    const probe = new spine.Skeleton(skeletonData);
    probe.setToSetupPose();
    probe.updateWorldTransform(spine.Physics.update);
    const bounds = probe.getBoundsRect ? probe.getBoundsRect() : { width: 1, height: 1 };

    this._skeletonData = skeletonData;
    this._animationCatalog = buildAnimationCatalog(
      skeletonData.animations || [],
      assets.animationAliases || config.getRoleSpineAnimationAliases()
    );
    this._baseBounds = {
      width: bounds.width || 1,
      height: bounds.height || 1,
    };
    this._isReady = true;
    this._log('info', '远程骨骼角色资源加载完成', {
      width: this._baseBounds.width,
      height: this._baseBounds.height,
      animations: skeletonData.animations ? skeletonData.animations.length : 0,
      resolvedAnimations: this._animationCatalog.byKey,
    });
    return true;
  }
}

module.exports = {
  buildAnimationCatalog,
  getStateAnimationKey,
  resolveAnimationSpec,
  SpineRoleRenderer,
};
