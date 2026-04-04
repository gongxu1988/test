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

function pickFirstAvailable(available, candidates, fallback) {
  for (let index = 0; index < candidates.length; index += 1) {
    if (available.has(candidates[index])) {
      return candidates[index];
    }
  }

  const availableNames = Array.from(available);
  for (let index = 0; index < candidates.length; index += 1) {
    const candidate = String(candidates[index] || '').toLowerCase();
    if (!candidate) {
      continue;
    }
    const normalizedCandidate = candidate.replace(/_[0-9]+$/, '').replace(/[0-9]+$/, '');
    const fuzzy = availableNames.find((name) => {
      const lower = String(name || '').toLowerCase();
      const normalizedName = lower.replace(/_[0-9]+$/, '').replace(/[0-9]+$/, '');
      return (
        lower.indexOf(candidate) >= 0 ||
        candidate.indexOf(lower) >= 0 ||
        (normalizedCandidate && lower.indexOf(normalizedCandidate) === 0) ||
        (normalizedName && candidate.indexOf(normalizedName) === 0)
      );
    });
    if (fuzzy) {
      return fuzzy;
    }
  }
  return fallback;
}

function resolveAnimationCatalog(available, aliases) {
  const idle = pickFirstAvailable(available, aliases.idle || ['idle'], 'idle');
  const run = pickFirstAvailable(available, aliases.run || ['walk', 'run'], idle);
  const jump = pickFirstAvailable(available, aliases.jump || ['climbdown', 'skill1'], idle);
  const hurt = pickFirstAvailable(available, aliases.hurt || ['hurt'], idle);
  const dead = pickFirstAvailable(available, aliases.dead || ['die'], hurt);
  const attackVariants = (aliases.attackVariants || []).map((variant) => ({
    startup: pickFirstAvailable(available, variant.startup || [], idle),
    active: pickFirstAvailable(available, variant.active || [], idle),
    recovery: pickFirstAvailable(available, variant.recovery || [], idle),
  }));

  if (attackVariants.length === 0) {
    attackVariants.push({
      startup: idle,
      active: idle,
      recovery: idle,
    });
  }

  return {
    available,
    idle,
    run,
    jump,
    hurt,
    dead,
    attackVariants,
  };
}

function computeAirborneOffset(entity) {
  if (!entity || !entity.state) {
    return 0;
  }

  let duration = 0;
  let height = 0;
  if (entity.state === 'jumping') {
    duration = GameConfig.JUMP_DURATION;
    height = GameConfig.JUMP_HEIGHT_PX;
  } else if (entity.state === 'dodging') {
    duration = GameConfig.DODGE_DURATION;
    height = Math.max(8, Math.round(GameConfig.JUMP_HEIGHT_PX * 0.7));
  }

  if (duration <= 0 || height <= 0) {
    return 0;
  }

  const frame = Math.min(duration, Math.max(0, Number(entity.stateFrames || 0) + 1));
  return Math.sin((frame / duration) * Math.PI) * height;
}

function getEntityAnimationSpec(entity, resolved, instance) {
  const spec = {
    name: resolved.idle,
    loop: true,
    timeScale: 1,
    yOffset: computeAirborneOffset(entity),
  };

  function resolveAttackPhase(phaseName) {
    const variant = resolved.attackVariants[instance.attackVariantIndex < 0 ? 0 : instance.attackVariantIndex] || resolved.attackVariants[0];
    const phases = entity && entity.currentAttack && entity.currentAttack.animationPhases;
    if (phases && phases[phaseName] && phases[phaseName].length > 0) {
      return pickFirstAvailable(resolved.available, phases[phaseName], variant[phaseName] || resolved.idle);
    }
    return variant[phaseName];
  }

  function resolveAttackClip(phaseName) {
    const clipCandidates = entity && entity.currentAttack && entity.currentAttack.animationClip;
    if (clipCandidates && clipCandidates.length > 0) {
      return pickFirstAvailable(resolved.available, clipCandidates, resolved.idle);
    }
    return resolveAttackPhase(phaseName);
  }

  const isSkillAction = entity && typeof entity.currentActionKind === 'string' && entity.currentActionKind.indexOf('skill') === 0;

  switch (entity.state) {
    case 'moving':
      spec.name = resolved.run;
      return spec;
    case 'jumping':
      spec.name = resolved.jump;
      spec.loop = false;
      spec.timeScale = 1.5;
      return spec;
    case 'dodging':
      spec.name = resolved.jump;
      spec.loop = false;
      spec.timeScale = 2.1;
      return spec;
    case 'attack_startup':
      spec.name = resolveAttackClip('startup');
      spec.loop = false;
      spec.timeScale = isSkillAction ? 1.15 : 1.35;
      return spec;
    case 'attack_active':
      spec.name = resolveAttackClip('active');
      spec.loop = false;
      spec.timeScale = isSkillAction ? 1.2 : 1.5;
      return spec;
    case 'attack_recovery':
      spec.name = resolveAttackClip('recovery');
      spec.loop = false;
      spec.timeScale = isSkillAction ? 1.05 : 1.25;
      return spec;
    case 'hurt':
    case 'knocked':
    case 'stunned':
      spec.name = resolved.hurt;
      spec.loop = false;
      return spec;
    case 'dead':
      spec.name = resolved.dead;
      spec.loop = false;
      return spec;
    default:
      return spec;
  }
}

class SpineRoleRenderer {
  constructor(ctx, logger) {
    this._ctx = ctx;
    this._log = typeof logger === 'function' ? logger : function noop() {};
    this._loadPromise = null;
    this._isReady = false;
    this._skeletonData = null;
    this._resolvedAnimations = null;
    this._atlas = null;
    this._image = null;
    this._baseBounds = { width: 1, height: 1 };
    this._instances = new Map();
    this._drawableRegionCache = new Map();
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

  drawRegion(name, x, y, options) {
    if (!this._isReady || !this._atlas || !this._image || !name) {
      return false;
    }
    const region = this._resolveDrawableRegion(name);
    if (!region) {
      return false;
    }

    const ctx = this._ctx;
    const naturalWidth = region.originalWidth || region.width || 1;
    const naturalHeight = region.originalHeight || region.height || 1;
    const width = Math.max(1, Math.round((options && options.width) || naturalWidth));
    const height = Math.max(1, Math.round((options && options.height) || naturalHeight));
    const rotation = (options && options.rotation) || 0;
    const alpha = options && options.alpha !== undefined ? options.alpha : 1;
    const flipX = Boolean(options && options.flipX);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.rotate(rotation);
    if (flipX) {
      ctx.scale(-1, 1);
    }
    ctx.drawImage(
      this._image,
      region.x,
      region.y,
      region.width,
      region.height,
      -width / 2,
      -height / 2,
      width,
      height
    );
    ctx.restore();
    return true;
  }

  hasRegion(name) {
    if (!this._isReady || !this._atlas || !name) {
      return false;
    }
    return Boolean(this._resolveDrawableRegion(name));
  }

  _resolveDrawableRegion(name) {
    if (!name || !this._atlas) {
      return null;
    }
    if (this._drawableRegionCache.has(name)) {
      return this._drawableRegionCache.get(name);
    }

    const atlasRegion = this._atlas.findRegion(name);
    if (atlasRegion) {
      this._drawableRegionCache.set(name, atlasRegion);
      return atlasRegion;
    }

    const attachmentRegion = this._findAttachmentDrawableRegion(name);
    this._drawableRegionCache.set(name, attachmentRegion || null);
    return attachmentRegion || null;
  }

  _findAttachmentDrawableRegion(name) {
    const skins = this._skeletonData && Array.isArray(this._skeletonData.skins)
      ? this._skeletonData.skins
      : [];
    for (let skinIndex = 0; skinIndex < skins.length; skinIndex += 1) {
      const skin = skins[skinIndex];
      if (!skin) {
        continue;
      }
      const attachments = typeof skin.getAttachments === 'function'
        ? skin.getAttachments()
        : [];
      for (let entryIndex = 0; entryIndex < attachments.length; entryIndex += 1) {
        const entry = attachments[entryIndex];
        const attachment = entry && entry.attachment;
        if (!attachment || !attachment.region) {
          continue;
        }
        if (
          (entry && entry.name === name) ||
          attachment.name === name ||
          attachment.path === name
        ) {
          return attachment.region;
        }
      }
    }
    return null;
  }

  drawEntity(entity, x, y, options) {
    if (!this._isReady || !this._skeletonData || !entity) {
      return false;
    }

    const instance = this._getInstance(entity.playerId);
    const animation = getEntityAnimationSpec(entity, this._resolvedAnimations, instance);
    const actionToken = entity.state.indexOf('attack') === 0
      ? `attack:${entity.currentActionKind || ''}:${entity.currentSkillSlot || 0}:${animation.name}`
      : `${entity.state}:${entity.currentActionKind || ''}:${entity.currentSkillSlot || 0}:${animation.name}:${animation.loop}`;
    if (instance.animationToken !== actionToken) {
      const track = instance.animationState.setAnimation(0, animation.name, animation.loop);
      if (track) {
        track.timeScale = animation.timeScale;
      }
      instance.animationName = animation.name;
      instance.loop = animation.loop;
      instance.state = entity.state;
      instance.animationToken = actionToken;
    }

    const now = Date.now() / 1000;
    const delta = Math.min(0.05, Math.max(1 / 120, now - instance.lastFrameAt));
    instance.lastFrameAt = now;

    instance.animationState.update(delta);
    instance.animationState.apply(instance.skeleton);
    this._applyWeaponAttachments(instance.skeleton, entity);

    const targetHeight = (options && options.height) || 84;
    const scale = targetHeight / Math.max(1, this._baseBounds.height || 1);
    const scaleX = entity.facingRight ? scale : -scale;

    instance.skeleton.x = x;
    instance.skeleton.y = y + targetHeight * 0.42 - animation.yOffset;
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
    animationState.setAnimation(0, this._resolvedAnimations.idle, true);

    const instance = {
      skeleton,
      animationState,
      attackVariantIndex: -1,
      animationName: this._resolvedAnimations.idle,
      animationToken: `idle::0:${this._resolvedAnimations.idle}:true`,
      loop: true,
      state: 'idle',
      lastFrameAt: Date.now() / 1000,
    };
    this._instances.set(key, instance);
    return instance;
  }

  _applyWeaponAttachments(skeleton, entity) {
    const weaponKey = entity && entity.weaponKey;
    const isBlocking = entity && entity.state === 'blocking';

    this._setSlotAttachment(skeleton, 'weaponL', null);
    this._setSlotAttachment(skeleton, 'weaponR', null);
    this._setSlotAttachment(skeleton, 'Weapon_Bowstring', null);
    this._setSlotAttachment(skeleton, 'Weapon_Arrow', null);
    this._setSlotAttachment(skeleton, 'Weapon_Quiver', null);

    switch (weaponKey) {
      case 'sword':
        this._setSlotAttachment(skeleton, 'weaponL', 'Weapon_Sword');
        this._setSlotAttachment(skeleton, 'weaponR', isBlocking ? 'Weapon_Shield' : null);
        break;
      case 'wand':
        this._setSlotAttachment(skeleton, 'weaponR', 'Weapon_Staff');
        break;
      case 'bow':
        this._setSlotAttachment(skeleton, 'weaponL', 'Weapon_Arrow');
        this._setSlotAttachment(skeleton, 'Weapon_Bowstring', 'Weapon_Bowstring');
        this._setSlotAttachment(skeleton, 'Weapon_Quiver', 'Weapon_Arrow');
        this._setSlotAttachment(
          skeleton,
          'Weapon_Arrow',
          entity && entity.state.indexOf('attack') === 0 ? 'Weapon_Arrow' : null
        );
        break;
      default:
        break;
    }
  }

  _setSlotAttachment(skeleton, slotName, attachmentName) {
    const slot = skeleton.findSlot(slotName);
    if (!slot) {
      return;
    }
    slot.setAttachment(!attachmentName ? null : skeleton.getAttachment(slot.data.index, attachmentName));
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

    this._atlas = atlas;
    this._image = image;
    this._skeletonData = skeletonData;
    this._drawableRegionCache = new Map();
    this._resolvedAnimations = resolveAnimationCatalog(
      new Set((skeletonData.animations || []).map((animation) => animation.name)),
      config.getRoleSpineAnimationAliases()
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
      resolved: this._resolvedAnimations,
    });
    return true;
  }
}

module.exports = {
  SpineRoleRenderer,
  resolveAnimationCatalog,
  computeAirborneOffset,
  getEntityAnimationSpec,
};
