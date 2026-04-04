'use strict';

const API_OVERRIDE_KEY = 'mini_runtime_api_base_url';
const CLOUD_ENV_ID_KEY = 'mini_runtime_cloud_env_id';
const CLOUD_SERVICE_KEY = 'mini_runtime_cloud_service';
const SESSION_TOKEN_KEY = 'mini_runtime_token';
const SESSION_USER_ID_KEY = 'mini_runtime_user_id';

const PROD_API_URL = 'https://golang-sw1s-241887-4-1418847508.sh.run.tcloudbase.com';
const PROD_WS_BASE_URL = 'wss://golang-sw1s-prod-2g7hirs35f17b2dc-1418847508.ap-shanghai.run.wxcloudrun.com';
const DEFAULT_CLOUD_ENV_ID = 'prod-2g7hirs35f17b2dc';
const DEFAULT_CLOUD_SERVICE = 'golang-sw1s';
const ROLE_SPINE_ATLAS_URL = 'https://7072-prod-2g7hirs35f17b2dc-1418847508.tcb.qcloud.la/role/2938.atlas';
const ROLE_SPINE_JSON_URL = 'https://7072-prod-2g7hirs35f17b2dc-1418847508.tcb.qcloud.la/role/2938.json';
const ROLE_SPINE_IMAGE_URL = 'https://7072-prod-2g7hirs35f17b2dc-1418847508.tcb.qcloud.la/role/2938.png';
const ROLE_SPINE_ANIMATION_ALIASES = {
  idle: ['idle'],
  run: ['walk', 'run'],
  jump: ['climbdown', 'climbuptoidle', 'skill1'],
  hurt: ['hurt'],
  dead: ['die'],
  attackVariants: [
    {
      startup: ['weaponskill02_1', 'weaponskill02_123', 'skill_combo1', 'skill1'],
      active: ['weaponskill02_2', 'weaponskill02_123', 'skill_combo1'],
      recovery: ['weaponskill02_3', 'weaponskill02_123', 'skill_combo2', 'idle'],
    },
    {
      startup: ['weaponskill05_1', 'weaponskill05_123', 'skill_combo1', 'skill1'],
      active: ['weaponskill05_2', 'weaponskill05_123', 'skill_combo1'],
      recovery: ['weaponskill05_3', 'weaponskill05_123', 'skill_combo2', 'idle'],
    },
    {
      startup: ['weaponskill07_1', 'weaponskill07_123', 'skill_combo1', 'skill1'],
      active: ['weaponskill07_2', 'weaponskill07_123', 'skill_combo1'],
      recovery: ['weaponskill07_3', 'weaponskill07_123', 'skill_combo2', 'idle'],
    },
    {
      startup: ['skill1', 'skill_combo1'],
      active: ['skill_combo1'],
      recovery: ['skill_combo2', 'idle'],
    },
  ],
};
const ROLE_SPINE_ANIMATION_ALIASES = Object.freeze({
  idle: {
    candidates: ['idle', 'Idle', 'stand', 'wait'],
    fallback: 'first',
    loop: true,
    mixDuration: 0.12,
    jumpHeightPx: 0,
  },
  run: {
    candidates: ['run', 'walk', 'move', 'running'],
    fallback: 'idle',
    loop: true,
    mixDuration: 0.1,
    jumpHeightPx: 0,
  },
  jump: {
    candidates: ['jump', 'Jump', 'jump_start', 'jump_loop', 'dodge', 'roll'],
    fallback: 'run',
    loop: false,
    mixDuration: 0.08,
    jumpHeightPx: 18,
  },
  weapon: {
    candidates: ['weapon', 'skill_combo1', 'attack', 'attack1', 'slash', 'atk'],
    fallback: 'idle',
    loop: false,
    mixDuration: 0.06,
    jumpHeightPx: 0,
  },
  hurt: {
    candidates: ['hurt', 'hit', 'damage'],
    fallback: 'idle',
    loop: false,
    mixDuration: 0.05,
    jumpHeightPx: 0,
  },
  dead: {
    candidates: ['die', 'dead', 'death'],
    fallback: 'idle',
    loop: false,
    mixDuration: 0,
    jumpHeightPx: 0,
  },
});

function getWx() {
  return typeof wx !== 'undefined' ? wx : null;
}

function normalizeBaseUrl(url) {
  return String(url || '').trim().replace(/\/+$/, '');
}

function readStorage(key) {
  const wxApi = getWx();
  if (!wxApi || !wxApi.getStorageSync) {
    return '';
  }

  try {
    return wxApi.getStorageSync(key);
  } catch (error) {
    console.warn('Failed to read storage key:', key, error);
    return '';
  }
}

function writeStorage(key, value) {
  const wxApi = getWx();
  if (!wxApi || !wxApi.setStorageSync) {
    return;
  }

  try {
    wxApi.setStorageSync(key, value);
  } catch (error) {
    console.warn('Failed to write storage key:', key, error);
  }
}

function removeStorage(key) {
  const wxApi = getWx();
  if (!wxApi || !wxApi.removeStorageSync) {
    return;
  }

  try {
    wxApi.removeStorageSync(key);
  } catch (error) {
    console.warn('Failed to remove storage key:', key, error);
  }
}

function getApiOverride() {
  return normalizeBaseUrl(readStorage(API_OVERRIDE_KEY));
}

function hasApiOverride() {
  return Boolean(getApiOverride());
}

function setApiOverride(url) {
  const normalized = normalizeBaseUrl(url);
  if (!normalized) {
    removeStorage(API_OVERRIDE_KEY);
    return '';
  }

  writeStorage(API_OVERRIDE_KEY, normalized);
  return normalized;
}

function getCloudEnvId() {
  return String(readStorage(CLOUD_ENV_ID_KEY) || DEFAULT_CLOUD_ENV_ID).trim();
}

function getCloudService() {
  return String(readStorage(CLOUD_SERVICE_KEY) || DEFAULT_CLOUD_SERVICE).trim();
}

function hasCloudService() {
  return Boolean(getCloudService());
}

function hasCloudEnvId() {
  return Boolean(getCloudEnvId());
}

function hasCloudContainerConfig() {
  return hasCloudEnvId() && hasCloudService();
}

function setCloudContainerConfig(envId, service) {
  const normalizedEnvId = String(envId || '').trim();
  const normalizedService = String(service || '').trim();

  if (normalizedEnvId) {
    writeStorage(CLOUD_ENV_ID_KEY, normalizedEnvId);
  } else {
    removeStorage(CLOUD_ENV_ID_KEY);
  }

  if (normalizedService) {
    writeStorage(CLOUD_SERVICE_KEY, normalizedService);
  } else {
    removeStorage(CLOUD_SERVICE_KEY);
  }

  return {
    envId: getCloudEnvId(),
    service: getCloudService(),
  };
}

function clearCloudContainerConfig() {
  removeStorage(CLOUD_ENV_ID_KEY);
  removeStorage(CLOUD_SERVICE_KEY);
  return {
    envId: getCloudEnvId(),
    service: getCloudService(),
  };
}

function getCloudContainerConfig() {
  return {
    envId: getCloudEnvId(),
    service: getCloudService(),
  };
}

function getTransportMode() {
  if (hasApiOverride()) {
    return 'direct-http';
  }

  return 'direct-cloud';
}

function isCloudConfigured() {
  return PROD_API_URL.indexOf('REPLACE_WITH_CLOUD_DOMAIN') === -1;
}

function getApiBaseUrl() {
  const override = getApiOverride();
  if (override) {
    return override;
  }

  return normalizeBaseUrl(PROD_API_URL);
}

function getWebSocketBaseUrl() {
  if (getTransportMode() === 'direct-cloud') {
    return normalizeBaseUrl(PROD_WS_BASE_URL);
  }

  return getApiBaseUrl().replace(/^http/i, 'ws');
}

function getRoleSpineAssets() {
  return {
    atlasUrl: ROLE_SPINE_ATLAS_URL,
    skeletonUrl: ROLE_SPINE_JSON_URL,
    imageUrl: ROLE_SPINE_IMAGE_URL,
    animationAliases: ROLE_SPINE_ANIMATION_ALIASES,
  };
}

function getRoleSpineAnimationAliases() {
  return ROLE_SPINE_ANIMATION_ALIASES;
}

module.exports = {
  API_OVERRIDE_KEY,
  CLOUD_ENV_ID_KEY,
  CLOUD_SERVICE_KEY,
  SESSION_TOKEN_KEY,
  SESSION_USER_ID_KEY,
  PROD_API_URL,
  PROD_WS_BASE_URL,
  DEFAULT_CLOUD_ENV_ID,
  DEFAULT_CLOUD_SERVICE,
  ROLE_SPINE_ATLAS_URL,
  ROLE_SPINE_JSON_URL,
  ROLE_SPINE_IMAGE_URL,
  ROLE_SPINE_ANIMATION_ALIASES,
  readStorage,
  writeStorage,
  removeStorage,
  hasApiOverride,
  setApiOverride,
  getCloudEnvId,
  hasCloudEnvId,
  getCloudService,
  hasCloudService,
  hasCloudContainerConfig,
  setCloudContainerConfig,
  clearCloudContainerConfig,
  getCloudContainerConfig,
  getTransportMode,
  isCloudConfigured,
  getApiBaseUrl,
  getWebSocketBaseUrl,
  getRoleSpineAssets,
  getRoleSpineAnimationAliases,
};
