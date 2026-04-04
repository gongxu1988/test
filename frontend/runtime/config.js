'use strict';

const API_OVERRIDE_KEY = 'mini_runtime_api_base_url';
const SESSION_TOKEN_KEY = 'mini_runtime_token';
const SESSION_USER_ID_KEY = 'mini_runtime_user_id';

const PROD_API_URL = 'https://REPLACE_WITH_CLOUD_DOMAIN.ap-shanghai.run.tcloudbase.com';
const DEV_API_URL = 'http://127.0.0.1:8080';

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

function isCloudConfigured() {
  return PROD_API_URL.indexOf('REPLACE_WITH_CLOUD_DOMAIN') === -1;
}

function getApiBaseUrl() {
  const override = getApiOverride();
  if (override) {
    return override;
  }

  if (isCloudConfigured()) {
    return normalizeBaseUrl(PROD_API_URL);
  }

  return normalizeBaseUrl(DEV_API_URL);
}

function getWebSocketBaseUrl() {
  return getApiBaseUrl().replace(/^http/i, 'ws');
}

module.exports = {
  API_OVERRIDE_KEY,
  SESSION_TOKEN_KEY,
  SESSION_USER_ID_KEY,
  PROD_API_URL,
  DEV_API_URL,
  readStorage,
  writeStorage,
  removeStorage,
  hasApiOverride,
  setApiOverride,
  isCloudConfigured,
  getApiBaseUrl,
  getWebSocketBaseUrl,
};
