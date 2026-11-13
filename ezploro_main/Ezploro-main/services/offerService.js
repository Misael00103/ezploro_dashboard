import { BASE_URL, API_URL_OFFERS, API_URL_OFFERS_ACTIVE, API_URL_OFFERS_BY_ID, API_URL_OFFERS_VALIDATE_PROMO, API_URL_OFFERS_USE_PROMO } from '../config';
import AsyncStorage from '@react-native-async-storage/async-storage';

const deduplicateOffersList = (list) => {
  if (!Array.isArray(list)) return list;
  const seenIds = new Set();
  const seenTitles = new Set();
  const seenPromoCodes = new Set();
  const unique = [];

  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const id = String(item.id || item.offer_id || item._id || '').trim();
    const title = String(item.title || item.name || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const promoCode = String(item.promo_code || item.promoCode || '').trim().toUpperCase();

    if (id && seenIds.has(id)) continue;
    if (promoCode && seenPromoCodes.has(promoCode)) continue;
    if (title && seenTitles.has(title)) continue;

    if (id) seenIds.add(id);
    if (promoCode) seenPromoCodes.add(promoCode);
    if (title) seenTitles.add(title);
    unique.push(item);
  }

  return unique;
};

const normalizeResponse = (data) => {
  if (!data) return [];
  if (Array.isArray(data)) {
    return deduplicateOffersList(data);
  }
  if (data && Array.isArray(data.offers)) {
    return { ...data, offers: deduplicateOffersList(data.offers) };
  }
  if (data && Array.isArray(data.data)) {
    return { ...data, data: deduplicateOffersList(data.data) };
  }
  return data;
};

const offerService = {
  // Helper para obtener headers con token
  async getHeaders() {
    const token = await AsyncStorage.getItem('token');
    return {
      'Content-Type': 'application/json',
      ...(token && { 'Authorization': `Bearer ${token}` }),
    };
  },
  // Obtener todas las ofertas
  async getOffers(params = {}) {
    try {
      const queryString = new URLSearchParams(params).toString();
      const primaryUrl = queryString ? `${API_URL_OFFERS}?${queryString}` : API_URL_OFFERS;
      const headers = await this.getHeaders();
      
      let response = await fetch(primaryUrl, {
        method: 'GET',
        headers,
      });

      if (!response.ok && response.status === 404) {
        const fallbackUrl = queryString ? `${BASE_URL}/offer/rewards/offers?${queryString}` : `${BASE_URL}/offer/rewards/offers`;
        response = await fetch(fallbackUrl, {
          method: 'GET',
          headers,
        });
      }
      
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      
      const data = await response.json();
      return normalizeResponse(data);
    } catch (error) {
      console.error('Error fetching offers:', error);
      throw error;
    }
  },

  // Obtener ofertas activas
  async getActiveOffers(params = {}) {
    try {
      const queryString = new URLSearchParams(params).toString();
      const primaryUrl = queryString ? `${API_URL_OFFERS_ACTIVE}?${queryString}` : API_URL_OFFERS_ACTIVE;
      const headers = await this.getHeaders();
      
      let response = await fetch(primaryUrl, {
        method: 'GET',
        headers,
      });

      if (!response.ok && response.status === 404) {
        const fallbackUrl = queryString ? `${BASE_URL}/offer/rewards/offers?${queryString}` : `${BASE_URL}/offer/rewards/offers`;
        response = await fetch(fallbackUrl, {
          method: 'GET',
          headers,
        });
      }
      
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      
      const data = await response.json();
      return normalizeResponse(data);
    } catch (error) {
      console.error('Error fetching active offers:', error);
      throw error;
    }
  },

  // Obtener oferta por ID
  async getOfferById(id) {
    try {
      const url = API_URL_OFFERS_BY_ID.replace(':id', id);
      const headers = await this.getHeaders();
      
      const response = await fetch(url, {
        method: 'GET',
        headers,
      });
      
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      
      const data = await response.json();
      return data;
    } catch (error) {
      console.error('Error fetching offer by ID:', error);
      throw error;
    }
  },

  // Validar código promocional
  async validatePromoCode(promoCode) {
    try {
      const url = API_URL_OFFERS_VALIDATE_PROMO.replace(':promo_code', promoCode);
      const headers = await this.getHeaders();
      
      const response = await fetch(url, {
        method: 'GET',
        headers,
      });
      
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      
      const data = await response.json();
      return data;
    } catch (error) {
      console.error('Error validating promo code:', error);
      throw error;
    }
  },

  // Usar código promocional
  async usePromoCode(promoCode, userId) {
    try {
      const url = API_URL_OFFERS_USE_PROMO.replace(':promo_code', promoCode);
      const headers = await this.getHeaders();
      
      const response = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({ user_id: userId }),
      });
      
      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || `HTTP error! status: ${response.status}`);
      }
      
      const data = await response.json();
      return data;
    } catch (error) {
      console.error('Error using promo code:', error);
      throw error;
    }
  }
};

export default offerService;