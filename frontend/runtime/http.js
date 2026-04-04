'use strict';

const config = require('./config');
const DEFAULT_TIMEOUT = 15000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getWx() {
  return typeof wx !== 'undefined' ? wx : null;
}

function encodeQuery(query) {
  if (!query) {
    return '';
  }

  const parts = [];
  Object.keys(query).forEach((key) => {
    const value = query[key];
    if (value === undefined || value === null || value === '') {
      return;
    }
    parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
  });

  return parts.length > 0 ? `?${parts.join('&')}` : '';
}

function buildPath(path, query) {
  const normalizedPath = path.charAt(0) === '/' ? path : `/${path}`;
  return `${normalizedPath}${encodeQuery(query)}`;
}

function buildUrl(path, query) {
  const baseUrl = config.getApiBaseUrl();
  return `${baseUrl}${buildPath(path, query)}`;
}

function normalizeResponsePayload(res) {
  if (!res || typeof res !== 'object') {
    return res;
  }

  if (Object.prototype.hasOwnProperty.call(res, 'data')) {
    const payload = res.data;
    if (payload && typeof payload === 'object' && Object.prototype.hasOwnProperty.call(payload, 'data')) {
      return payload.data;
    }
    return payload;
  }

  return res;
}

function requestViaCloud(options, headers) {
  const wxApi = getWx();
  if (!wxApi || !wxApi.cloud || !wxApi.cloud.callContainer) {
    return Promise.reject(new Error('wx.cloud.callContainer 不可用'));
  }

  const cloudConfig = config.getCloudContainerConfig();

  return new Promise((resolve, reject) => {
    wxApi.cloud.callContainer({
      config: {
        env: cloudConfig.envId || undefined,
      },
      path: buildPath(options.path, options.query),
      method: options.method || 'GET',
      header: Object.assign(
        {
          'X-WX-SERVICE': cloudConfig.service,
          'Content-Type': 'application/json',
        },
        headers
      ),
      data: options.data,
      success(res) {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(normalizeResponsePayload(res));
          return;
        }

        const message =
          (res.data && (res.data.error || res.data.message)) ||
          `HTTP ${res.statusCode}`;
        const error = new Error(`${options.method || 'GET'} ${buildPath(options.path, options.query)} ${message}`);
        error.statusCode = res.statusCode;
        error.response = res.data;
        reject(error);
      },
      fail(err) {
        reject(new Error(`${options.method || 'GET'} ${buildPath(options.path, options.query)} ${(err && err.errMsg) || '云调用失败'}`));
      },
    });
  });
}

function requestViaDirectHttp(options, headers) {
  const wxApi = getWx();
  if (!wxApi || !wxApi.request) {
    return Promise.reject(new Error('wx.request 不可用'));
  }

  return new Promise((resolve, reject) => {
    wxApi.request({
      url: buildUrl(options.path, options.query),
      method: options.method,
      data: options.data,
      timeout: options.timeout || DEFAULT_TIMEOUT,
      header: headers,
      success(res) {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(normalizeResponsePayload(res));
          return;
        }

        const message =
          (res.data && (res.data.error || res.data.message)) ||
          `HTTP ${res.statusCode}`;
        const error = new Error(`${options.method || 'GET'} ${buildPath(options.path, options.query)} ${message}`);
        error.statusCode = res.statusCode;
        error.response = res.data;
        reject(error);
      },
      fail(err) {
        reject(new Error(`${options.method || 'GET'} ${buildPath(options.path, options.query)} ${(err && err.errMsg) || '请求失败'}`));
      },
    });
  });
}

function shouldRetry(error, options, attempt) {
  if (attempt >= (options.retries || 0)) {
    return false;
  }

  if (error && error.statusCode >= 500) {
    return true;
  }

  const message = error && error.message ? error.message : '';
  if (message.indexOf('timeout') !== -1) {
    return true;
  }
  if (message.indexOf('fail') !== -1 && options.method === 'GET') {
    return true;
  }

  return false;
}

async function requestWithRetry(requestFn, options, headers) {
  let attempt = 0;
  let lastError = null;

  while (attempt <= (options.retries || 0)) {
    try {
      return await requestFn(options, headers);
    } catch (error) {
      lastError = error;
      if (!shouldRetry(error, options, attempt)) {
        throw error;
      }
      await sleep((attempt + 1) * 600);
      attempt += 1;
    }
  }

  throw lastError;
}

function request(options) {
  const method = options.method || 'GET';
  const token = options.token || '';
  const headers = Object.assign(
    { 'Content-Type': 'application/json' },
    options.headers || {}
  );

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const normalizedOptions = Object.assign(
    {
      timeout: DEFAULT_TIMEOUT,
      retries: method === 'GET' ? 1 : 0,
    },
    options,
    { method }
  );

  if (config.getTransportMode() === 'cloud-container') {
    return requestWithRetry(requestViaCloud, normalizedOptions, headers);
  }

  return requestWithRetry(requestViaDirectHttp, normalizedOptions, headers);
}

module.exports = {
  normalizeResponsePayload,
  request,
  buildPath,
  buildUrl,
};
