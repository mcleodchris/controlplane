/**
 * OpenAI API Module
 */

import { apiClient } from './client.js';

export const openaiApi = {
  async generatePostDescription(title, content) {
    const response = await apiClient.post('/openai/generate-post-description', { title, content });
    return response?.description || '';
  },

  /**
   * Generate alt text for an image
   * @param {string} imageUrl - URL of the image
   * @returns {Promise<string>} - Generated alt text
   */
  async generateAltText(imageUrl) {
    const response = await apiClient.post('/openai/generate-alt-text', {
      imageUrl,
    });
    return response?.altText || response?.description || '';
  },
};
