/**
 * Images API Module
 */

import { apiClient } from './client.js';

export const imagesApi = {
  list({ offset, q, signal }) {
    const params = new URLSearchParams({ limit: 48, offset });
    if (q) params.set('q', q);
    return apiClient.get(`/images/list?${params}`, { signal });
  },

  /**
   * Get a specific image by index
   */
  async get(index) {
    return apiClient.get(`/images/image/${index}`);
  },
};
