'use strict';

const API_OVERRIDE_KEY = 'mini_runtime_api_base_url';
const CLOUD_ENV_ID_KEY = 'mini_runtime_cloud_env_id';
const CLOUD_SERVICE_KEY = 'mini_runtime_cloud_service';
const SESSION_TOKEN_KEY = 'mini_runtime_token';
const SESSION_USER_ID_KEY = 'mini_runtime_user_id';

const PROD_API_URL = 'https://REPLACE_WITH_CLOUD_DOMAIN.ap-shanghai.run.tcloudbase.com';
const DEV_API_URL = 'http://127.0.0.1:8080';
const DEFAULT_CLOUD_ENV_ID = 'prod-2g7hirs35f17b2dc';
const DEFAULT_CLOUD_SERVICE = 'golang-sw1s';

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
  if (hasCloudContainerConfig()) {
    return 'cloud-container';
  }

  if (hasApiOverride()) {
    return 'direct-http';
  }

  return 'direct-http';
}

function isCloudConfigured() {
  return PROD_API_URL.indexOf('REPLACE_WITH_CLOUD_DOMAIN') === -1;
}

function getApiBaseUrl() {
  if (getTransportMode() === 'cloud-container') {
    if (isCloudConfigured()) {
      return normalizeBaseUrl(PROD_API_URL);
    }
    return '';
  }

  const override = getApiOverride();
  if (override) {
    return override;
  }
  return normalizeBaseUrl(DEV_API_URL);
}

function getWebSocketBaseUrl() {
  return getApiBaseUrl().replace(/^http/i, 'ws');
}

module.exports = {
  API_OVERRIDE_KEY,
  CLOUD_ENV_ID_KEY,
  CLOUD_SERVICE_KEY,
  SESSION_TOKEN_KEY,
  SESSION_USER_ID_KEY,
  PROD_API_URL,
  DEV_API_URL,
  DEFAULT_CLOUD_ENV_ID,
  DEFAULT_CLOUD_SERVICE,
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
};
