/**
 * Base API Client with Authentication
 */

import { auth } from '../utils/auth.js';
import { store } from '../state/store.js';

class ApiError extends Error {
  constructor(message, status, data = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

class ApiClient {
  constructor() {
    this._baseUrl = this._getBaseUrl();
    this._timeout = 30000; // 30 seconds
  }

  /**
   * Get API base URL from environment
   */
  _getBaseUrl() {
    // Check window.ENV first (runtime injection)
    if (window.ENV?.API_BASE_URL && !window.ENV.API_BASE_URL.startsWith('$')) {
      return window.ENV.API_BASE_URL;
    }
    // Fallback to Vite env
    return import.meta.env?.VITE_API_BASE_URL || 'http://localhost:3000';
  }

  /**
   * Get auth headers
   */
  _getHeaders(customHeaders = {}) {
    const headers = {
      'Accept': 'application/json',
      ...customHeaders,
    };

    const token = auth.getToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    return headers;
  }

  /**
   * Make a request with timeout
   */
  async _fetch(url, options = {}) {
    const controller = new AbortController();
    const abort = () => controller.abort();
    const timeoutId = setTimeout(abort, this._timeout);
    const { signal } = options;
    if (signal?.aborted) abort();
    else signal?.addEventListener('abort', abort);

    try {
      return await fetch(url, {
        ...options,
        signal: controller.signal,
      });
    } catch (error) {
      if (error.name === 'AbortError' && !signal?.aborted) {
        throw new ApiError('Request timeout', 0);
      }
      throw error;
    } finally {
      clearTimeout(timeoutId);
      signal?.removeEventListener('abort', abort);
    }
  }

  /**
   * Handle response
   */
  async _handleResponse(response) {
    // Handle 401 - Unauthorized
    if (response.status === 401) {
      auth.clearToken();
      // Concurrent failures must not tear down the login form a second time.
      if (store.getState('auth').isAuthenticated) {
        store.setState({ auth: { isAuthenticated: false, token: null, expired: true } });
      }
      throw new ApiError('Unauthorized', 401);
    }

    // Handle 204 - No Content
    if (response.status === 204) {
      return null;
    }

    // Handle 202 - Accepted (async operation)
    if (response.status === 202) {
      let location = response.headers.get('Location');
      // When CORS hides Location, Mage also sends the URL in its JSON body.
      if (!location && response.headers.get('Content-Type')?.includes('application/json')) {
        const data = await response.json().catch(() => null);
        if (typeof data?.url === 'string') location = data.url;
      }
      return { accepted: true, location };
    }

    // Try to parse JSON
    let data;
    const contentType = response.headers.get('Content-Type') || '';

    if (contentType.includes('application/json')) {
      try {
        data = await response.json();
      } catch {
        data = null;
      }
    } else {
      data = await response.text();
    }

    // Handle error responses
    if (!response.ok) {
      const message = data?.error || data?.message || `HTTP ${response.status}`;
      throw new ApiError(message, response.status, data);
    }

    return data;
  }

  /**
   * GET request
   */
  async get(path, options = {}) {
    const url = `${this._baseUrl}${path}`;
    const response = await this._fetch(url, {
      method: 'GET',
      headers: this._getHeaders(options.headers),
      signal: options.signal,
    });
    return this._handleResponse(response);
  }

  /**
   * POST request (JSON body)
   */
  async post(path, body = null, options = {}) {
    const url = `${this._baseUrl}${path}`;
    const headers = this._getHeaders({
      'Content-Type': 'application/json',
      ...options.headers,
    });

    const response = await this._fetch(url, {
      method: 'POST',
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    return this._handleResponse(response);
  }

  /**
   * POST request with FormData (for file uploads)
   */
  async postForm(path, formData, options = {}) {
    const url = `${this._baseUrl}${path}`;
    // Don't set Content-Type - browser will set it with boundary
    const headers = this._getHeaders(options.headers);
    delete headers['Content-Type'];

    const response = await this._fetch(url, {
      method: 'POST',
      headers,
      body: formData,
    });
    return this._handleResponse(response);
  }

  /**
   * PUT request
   */
  async put(path, body = null, options = {}) {
    const url = `${this._baseUrl}${path}`;
    const headers = this._getHeaders({
      'Content-Type': 'application/json',
      ...options.headers,
    });

    const response = await this._fetch(url, {
      method: 'PUT',
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    return this._handleResponse(response);
  }

  /**
   * DELETE request
   */
  async delete(path, options = {}) {
    const url = `${this._baseUrl}${path}`;
    const response = await this._fetch(url, {
      method: 'DELETE',
      headers: this._getHeaders(options.headers),
    });
    return this._handleResponse(response);
  }

  /**
   * Check if the current token is valid
   */
  async checkAuth() {
    if (!auth.hasToken()) return false;

    try {
      const response = await this.post('/authcheck');
      return response?.valid === true;
    } catch {
      return false;
    }
  }
}

// Export singleton instance
export const apiClient = new ApiClient();
export { ApiError };
