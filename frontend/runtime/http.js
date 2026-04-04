'use strict';

const config = require('./config');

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

function buildUrl(path, query) {
  const baseUrl = config.getApiBaseUrl();
  const normalizedPath = path.charAt(0) === '/' ? path : `/${path}`;
  return `${baseUrl}${normalizedPath}${encodeQuery(query)}`;
}

function request(options) {
  const wxApi = getWx();
  if (!wxApi || !wxApi.request) {
    return Promise.reject(new Error('wx.request 不可用'));
  }

  const method = options.method || 'GET';
  const token = options.token || '';
  const headers = Object.assign(
    { 'Content-Type': 'application/json' },
    options.headers || {}
  );

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  return new Promise((resolve, reject) => {
    wxApi.request({
      url: buildUrl(options.path, options.query),
      method,
      data: options.data,
      timeout: options.timeout || 8000,
      header: headers,
      success(res) {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve(res.data);
          return;
        }

        const message =
          (res.data && (res.data.error || res.data.message)) ||
          `HTTP ${res.statusCode}`;
        const error = new Error(message);
        error.statusCode = res.statusCode;
        error.response = res.data;
        reject(error);
      },
      fail(err) {
        reject(new Error((err && err.errMsg) || '请求失败'));
      },
    });
  });
}

module.exports = {
  request,
  buildUrl,
};
