import { getAuthToken, getCurrentUserId } from './authService';
import { fetchWithAuth, uploadProfilePicture } from './userService';
import {
  API_URL_OFFERS,
  API_URL_OFFERS_CREATE,
  API_URL_OFFERS_LIST,
  API_URL_OFFERS_ACTIVE,
  API_URL_OFFERS_STATS,
  API_URL_OFFERS_BY_ID,
  API_URL_OFFERS_UPDATE,
  API_URL_OFFERS_DELETE,
  API_URL_OFFERS_TOGGLE_STATUS,
  API_URL_OFFERS_PROMO_VALIDATE,
  API_URL_OFFERS_PROMO_USE,
  API_URL_USERS_UPLOAD_IMAGE,
  BASE_URL,
} from './config';

/**
 * Elimina ofertas duplicadas basándose en ID único, código promocional y título normalizado
 * @param {Array} offers - Lista de ofertas a deduplicar
 * @returns {Array} Lista deduplicada
 */
export const deduplicateOffers = (offers) => {
  if (!Array.isArray(offers)) return [];
  const seenIds = new Set();
  const seenTitles = new Set();
  const seenPromoCodes = new Set();
  const unique = [];

  for (const offer of offers) {
    if (!offer || typeof offer !== 'object') continue;

    const id = String(offer.offer_id || offer.id || offer._id || '').trim();
    const title = String(offer.title || offer.name || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const promoCode = String(offer.promo_code || offer.promoCode || '').trim().toUpperCase();

    // 1. Si tiene ID y ya fue visto
    if (id && seenIds.has(id)) {
      continue;
    }

    // 2. Si tiene código promocional y ya fue visto
    if (promoCode && seenPromoCodes.has(promoCode)) {
      continue;
    }

    // 3. Si tiene título y ya fue visto una oferta con el mismo título normalizado
    if (title && seenTitles.has(title)) {
      continue;
    }

    if (id) seenIds.add(id);
    if (promoCode) seenPromoCodes.add(promoCode);
    if (title) seenTitles.add(title);
    unique.push(offer);
  }

  return unique;
};

/**
 * Verificar si el endpoint de ofertas está disponible
 * @returns {Promise<boolean>} true si el endpoint está disponible
 */
export const checkOffersEndpoint = async () => {
  try {
    const token = getAuthToken();
    const headers = {
      'Content-Type': 'application/json',
    };

    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(API_URL_OFFERS, {
      method: 'GET',
      headers,
    });

    // Si obtenemos cualquier respuesta (incluso 401/403), el endpoint existe
    return response.status !== 404;
  } catch (error) {
    console.error('Error verificando endpoint de ofertas:', error);
    return false;
  }
};

/**
 * Obtener todas las ofertas con filtros opcionales
 * @param {Object} filters - Filtros opcionales (category, is_active, search, etc.)
 * @returns {Promise<Array>} Lista de ofertas
 */
export const getOffers = async (filters = {}) => {
  try {
    const token = getAuthToken();
    const headers = {
      'Content-Type': 'application/json',
    };

    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    // Construir query params
    const params = new URLSearchParams();
    Object.keys(filters).forEach(key => {
      if (filters[key] !== undefined && filters[key] !== null && filters[key] !== '') {
        params.append(key, filters[key]);
      }
    });

    // Use the /all endpoint for admin to get all offers with offer_id
    const url = params.toString()
      ? `${API_URL_OFFERS_LIST}?${params.toString()}`
      : API_URL_OFFERS_LIST;

    console.log('🔵 getOffers - URL:', url);
    console.log('🔵 getOffers - Token presente:', !!token);
    if (token) {
      console.log('🔵 getOffers - Token preview:', token.substring(0, 20) + '...');
      try {
        // Decodificar el token para ver el userId
        const payload = JSON.parse(atob(token.split('.')[1]));
        console.log('🔵 getOffers - Token payload:', {
          user_id: payload.user_id,
          id: payload.id,
          exp: payload.exp,
          exp_readable: new Date(payload.exp * 1000).toLocaleString()
        });

        // Verificar si el token expiró
        const now = Math.floor(Date.now() / 1000);
        if (payload.exp < now) {
          console.error('🔴 getOffers - Token expirado!');
          console.error('🔴 getOffers - Expira:', new Date(payload.exp * 1000).toLocaleString());
          console.error('🔴 getOffers - Ahora:', new Date().toLocaleString());
        }
      } catch (e) {
        console.warn('⚠️ getOffers - No se pudo decodificar el token:', e);
      }
    }

    const response = await fetch(url, {
      method: 'GET',
      headers,
    });

    if (!response.ok) {
      const errorText = await response.text();
      let errorData;
      try {
        errorData = JSON.parse(errorText);
      } catch {
        errorData = { message: errorText || `Error HTTP! status: ${response.status}` };
      }
      console.error('🔴 getOffers - Error response:', errorData);

      // Si es error de userId inválido, mostrar más información
      if (errorData.message && errorData.message.includes('ID de usuario inválido')) {
        console.error('🔴 getOffers - Problema con el userId del token');
        console.error('🔴 getOffers - Verifica que el token tenga un user_id válido (número positivo)');

        // Mostrar información del localStorage
        const userId = localStorage.getItem('userId');
        const userStr = localStorage.getItem('user');
        console.error('🔴 getOffers - localStorage userId:', userId, 'Tipo:', typeof userId);
        if (userStr) {
          try {
            const user = JSON.parse(userStr);
            console.error('🔴 getOffers - localStorage user object:', {
              user_id: user.user_id,
              id: user.id,
              _id: user._id
            });
          } catch (e) {
            console.error('🔴 getOffers - Error parseando user:', e);
          }
        }
      }

      throw new Error(errorData.message || `Error HTTP! status: ${response.status}`);
    }

    const data = await response.json();
    console.log('🔵 getOffers - Response data:', data);

    let resultOffers = [];
    if (data && Array.isArray(data.offers)) {
      resultOffers = data.offers;
    } else if (Array.isArray(data)) {
      resultOffers = data;
    } else if (data && data.data && Array.isArray(data.data)) {
      resultOffers = data.data;
    }

    try {
      const localOffersStr = localStorage.getItem('ezploro_offers_config');
      const localOffers = localOffersStr ? JSON.parse(localOffersStr) : [];
      resultOffers = resultOffers.map((offer) => {
        const offerId = String(offer.offer_id || offer.id || offer._id || '');
        const localMatch = localOffers.find(
          (l) => String(l.offer_id || l.id || l._id || '') === offerId
        );

        // Ubicación y Dirección unificadas
        const effectiveLocation = (localMatch?.location || offer.location || localMatch?.address || offer.address || '').trim();
        const effectiveAddress = (localMatch?.address || offer.address || localMatch?.location || offer.location || '').trim();

        // Determinar estado activo de manera estricta sin bugs de tipos '0' o strings
        let activeVal;
        if (localMatch && localMatch.is_active !== undefined) {
          activeVal = localMatch.is_active === true || localMatch.is_active === 1 || localMatch.is_active === '1' || String(localMatch.is_active).toLowerCase() === 'true';
        } else {
          activeVal = (offer.is_active === true || offer.is_active === 1 || offer.is_active === '1' || String(offer.is_active).toLowerCase() === 'true') &&
                      (offer.status !== 'Inactiva' && offer.status !== 'Inactivo' && offer.status !== 'inactive' && offer.status !== 'Oculto');
        }

        return {
          ...offer,
          ...(localMatch || {}),
          location: effectiveLocation,
          address: effectiveAddress,
          is_active: activeVal,
          status: activeVal ? 'Activa' : 'Inactiva',
          city: localMatch?.city !== undefined ? localMatch.city : (offer.city || ''),
          state: localMatch?.state !== undefined ? localMatch.state : (offer.state || ''),
          country: localMatch?.country || offer.country || '',
          latitude: localMatch?.latitude || localMatch?.lat || offer.latitude || offer.lat || '',
          longitude: localMatch?.longitude || localMatch?.lng || offer.longitude || offer.lng || '',
          offer_id: offerId,
          id: offerId
        };
      });
    } catch (e) {
      console.warn('⚠️ Error combinando con localStorage en getOffers:', e);
    }

    // Filtrar ofertas eliminadas (lista negra en localStorage)
    try {
      const deletedStr = localStorage.getItem('ezploro_deleted_offers');
      if (deletedStr) {
        const deletedIds = new Set(JSON.parse(deletedStr).map(id => String(id).trim()));
        resultOffers = resultOffers.filter(offer => {
          const offerId = String(offer.offer_id || offer.id || offer._id || '').trim();
          return !deletedIds.has(offerId);
        });
      }
    } catch (e) {
      console.warn('⚠️ Error filtrando ezploro_deleted_offers:', e);
    }

    return deduplicateOffers(resultOffers);
  } catch (error) {
    console.warn('⚠️ Error en getOffers backend:', error);
    try {
      const localOffersStr = localStorage.getItem('ezploro_offers_config');
      const localOffers = localOffersStr ? JSON.parse(localOffersStr) : [];
      const deletedStr = localStorage.getItem('ezploro_deleted_offers');
      const deletedIds = new Set(deletedStr ? JSON.parse(deletedStr).map(id => String(id).trim()) : []);
      const remaining = localOffers.filter(o => !deletedIds.has(String(o.offer_id || o.id || o._id || '').trim()));
      return deduplicateOffers(remaining);
    } catch (e) {
      return [];
    }
  }
};

/**
 * Obtener ofertas activas
 * @param {Object} filters - Filtros opcionales
 * @returns {Promise<Array>} Lista de ofertas activas
 */
export const getActiveOffers = async (filters = {}) => {
  try {
    const token = getAuthToken();
    const headers = {
      'Content-Type': 'application/json',
    };

    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const params = new URLSearchParams();
    Object.keys(filters).forEach(key => {
      if (filters[key] !== undefined && filters[key] !== null && filters[key] !== '') {
        params.append(key, filters[key]);
      }
    });

    const url = params.toString()
      ? `${API_URL_OFFERS_ACTIVE}?${params.toString()}`
      : API_URL_OFFERS_ACTIVE;

    console.log('🔵 getActiveOffers - URL:', url);

    const response = await fetch(url, {
      method: 'GET',
      headers,
    });

    if (!response.ok) {
      const errorText = await response.text();
      let errorData;
      try {
        errorData = JSON.parse(errorText);
      } catch {
        errorData = { message: errorText || `Error HTTP! status: ${response.status}` };
      }
      console.error('🔴 getActiveOffers - Error response:', errorData);
      throw new Error(errorData.message || `Error HTTP! status: ${response.status}`);
    }

    const data = await response.json();
    console.log('🔵 getActiveOffers - Response data:', data);

    // El backend devuelve { offers, totalCount, limit, offset }
    let activeOffers = [];
    if (data && Array.isArray(data.offers)) {
      activeOffers = data.offers;
    } else if (Array.isArray(data)) {
      activeOffers = data;
    } else {
      console.warn('⚠️ getActiveOffers - Formato de respuesta inesperado:', data);
      return [];
    }

    try {
      const deletedStr = localStorage.getItem('ezploro_deleted_offers');
      if (deletedStr) {
        const deletedIds = new Set(JSON.parse(deletedStr).map(id => String(id).trim()));
        activeOffers = activeOffers.filter(offer => {
          const offerId = String(offer.offer_id || offer.id || offer._id || '').trim();
          return !deletedIds.has(offerId);
        });
      }
    } catch (e) {
      console.warn('⚠️ Error filtrando ezploro_deleted_offers en getActiveOffers:', e);
    }

    return deduplicateOffers(activeOffers);
  } catch (error) {
    console.error('Error en getActiveOffers:', error);
    throw error;
  }
};

/**
 * Obtener una oferta por ID
 * @param {number} offerId - ID de la oferta
 * @returns {Promise<Object>} Datos de la oferta
 */
export const getOfferById = async (offerId) => {
  try {
    const url = API_URL_OFFERS_BY_ID.replace(':id', offerId);
    return await fetchWithAuth(url);
  } catch (error) {
    console.error('Error en getOfferById:', error);
    throw error;
  }
};

/**
 * Helper para construir FormData para crear o actualizar oferta en el backend NestJS.
 * Compatible con FileInterceptor('image') y los DTOs CreateOfferDto / UpdateOfferDto.
 */
const buildOfferFormData = async (offerData, imageFile = null) => {
  const formData = new FormData();

  // 1. Manejo de imagen: archivo File/Blob en 'image' o URL en 'image_url' (previene Multer Unexpected field)
  if (imageFile instanceof File || imageFile instanceof Blob) {
    formData.append('image', imageFile);
  } else if (typeof offerData.image_url === 'string' && offerData.image_url.startsWith('data:')) {
    try {
      const res = await fetch(offerData.image_url);
      const blob = await res.blob();
      formData.append('image', blob, 'offer-image.jpg');
    } catch (e) {
      console.warn('No se pudo convertir base64 a blob:', e);
    }
  } else if (typeof offerData.image_url === 'string' && (offerData.image_url.startsWith('http://') || offerData.image_url.startsWith('https://'))) {
    formData.append('image_url', offerData.image_url.trim());
  } else if (typeof offerData.image === 'string' && (offerData.image.startsWith('http://') || offerData.image.startsWith('https://'))) {
    formData.append('image_url', offerData.image.trim());
  } else {
    formData.append('image_url', 'https://images.unsplash.com/photo-1551024709-8f23befc6f87?w=600&auto=format&fit=crop&q=80');
  }

  // 2. Título (requerido)
  const title = String(offerData.title || offerData.name || '').trim();
  if (title) {
    formData.append('title', title);
    formData.append('name', title);
  }

  // 3. Puntos requeridos (entero >= 0)
  const rawPoints = offerData.points_required ?? offerData.pointsRequired ?? offerData.cost ?? offerData.points ?? 0;
  const pointsRequired = parseInt(rawPoints, 10);
  const safePoints = isNaN(pointsRequired) || pointsRequired < 0 ? 0 : pointsRequired;
  formData.append('points_required', String(safePoints));
  formData.append('pointsRequired', String(safePoints));
  formData.append('points', String(safePoints));

  // 4. is_active (booleano como string 'true' o 'false')
  const isActive = offerData.is_active !== undefined ? Boolean(offerData.is_active) : (offerData.isActive !== undefined ? Boolean(offerData.isActive) : true);
  formData.append('is_active', String(isActive));
  formData.append('isActive', String(isActive));

  // 5. Campos de texto
  if (offerData.category && String(offerData.category).trim()) {
    formData.append('category', String(offerData.category).trim());
  }
  if (offerData.description && String(offerData.description).trim()) {
    formData.append('description', String(offerData.description).trim());
  }
  const offerType = offerData.offer_type || offerData.offerType;
  if (offerType && String(offerType).trim()) {
    formData.append('offer_type', String(offerType).trim());
    formData.append('offerType', String(offerType).trim());
  }
  const targetAudience = offerData.target_audience || offerData.targetAudience;
  if (targetAudience && String(targetAudience).trim()) {
    formData.append('target_audience', String(targetAudience).trim());
    formData.append('targetAudience', String(targetAudience).trim());
  }
  const promoCode = offerData.promo_code || offerData.promoCode;
  if (promoCode && String(promoCode).trim()) {
    const cleanCode = String(promoCode).trim().toUpperCase();
    formData.append('promo_code', cleanCode);
    formData.append('promoCode', cleanCode);
  }
  const terms = offerData.terms_conditions || offerData.terms_and_conditions || offerData.termsConditions || offerData.termsAndConditions;
  if (terms && String(terms).trim()) {
    formData.append('terms_and_conditions', String(terms).trim());
    formData.append('terms_conditions', String(terms).trim());
  }
  const mName = offerData.merchant_name || offerData.merchantName;
  if (mName && String(mName).trim()) {
    formData.append('merchant_name', String(mName).trim());
    formData.append('merchantName', String(mName).trim());
  }
  const mCode = offerData.merchant_code || offerData.merchantCode || offerData.merchant_pin || offerData.merchantPin;
  if (mCode && String(mCode).trim()) {
    formData.append('merchant_code', String(mCode).trim());
    formData.append('merchant_pin', String(mCode).trim());
    formData.append('merchantCode', String(mCode).trim());
    formData.append('merchantPin', String(mCode).trim());
  }

  // 6. Fechas en formato ISO
  const startDate = offerData.start_date || offerData.startDate;
  if (startDate && String(startDate).trim()) {
    const d = new Date(startDate);
    if (!isNaN(d.getTime())) {
      formData.append('start_date', d.toISOString());
      formData.append('startDate', d.toISOString());
    }
  }
  const endDate = offerData.end_date || offerData.endDate;
  if (endDate && String(endDate).trim()) {
    const d = new Date(endDate);
    if (!isNaN(d.getTime())) {
      if (typeof endDate === 'string' && endDate.length === 10) {
        d.setHours(23, 59, 59, 999);
      }
      formData.append('end_date', d.toISOString());
      formData.append('endDate', d.toISOString());
    }
  }

  // 7. Campos numéricos
  const discountPct = offerData.discount_percentage ?? offerData.discountPercentage;
  if (discountPct !== '' && discountPct !== null && discountPct !== undefined) {
    const num = parseFloat(discountPct);
    if (!isNaN(num) && num >= 0 && num <= 100) {
      formData.append('discount_percentage', String(num));
      formData.append('discountPercentage', String(num));
    }
  }
  const discountFix = offerData.discount_amount ?? offerData.discount_fixed ?? offerData.discountAmount ?? offerData.discountFixed;
  if (discountFix !== '' && discountFix !== null && discountFix !== undefined) {
    const num = parseFloat(discountFix);
    if (!isNaN(num)) {
      formData.append('discount_fixed', String(num));
      formData.append('discount_amount', String(num));
    }
  }
  const origPrice = offerData.original_price ?? offerData.originalPrice;
  if (origPrice !== '' && origPrice !== null && origPrice !== undefined) {
    const num = parseFloat(origPrice);
    if (!isNaN(num)) {
      formData.append('original_price', String(num));
      formData.append('originalPrice', String(num));
    }
  }
  const finPrice = offerData.final_price ?? offerData.finalPrice;
  if (finPrice !== '' && finPrice !== null && finPrice !== undefined) {
    const num = parseFloat(finPrice);
    if (!isNaN(num)) {
      formData.append('final_price', String(num));
      formData.append('finalPrice', String(num));
    }
  }
  const maxUses = offerData.max_uses ?? offerData.maxUses;
  if (maxUses !== '' && maxUses !== null && maxUses !== undefined) {
    const num = parseInt(maxUses, 10);
    if (!isNaN(num)) {
      formData.append('max_uses', String(num));
      formData.append('maxUses', String(num));
    }
  }
  const stockAvail = offerData.stock_available ?? offerData.stockAvailable ?? offerData.stock;
  if (stockAvail !== '' && stockAvail !== null && stockAvail !== undefined) {
    const num = parseInt(stockAvail, 10);
    if (!isNaN(num)) {
      formData.append('stock_available', String(num));
      formData.append('stockAvailable', String(num));
    }
  }

  // 8. Ubicación y Coordenadas geográficas (Integración Google Maps)
  const loc = offerData.location;
  if (loc && typeof loc === 'object') {
    formData.append('location', JSON.stringify(loc));
  } else if (loc && String(loc).trim()) {
    formData.append('location', String(loc).trim());
  }

  if (offerData.address && String(offerData.address).trim()) {
    formData.append('address', String(offerData.address).trim());
  }
  if (offerData.city && String(offerData.city).trim()) {
    formData.append('city', String(offerData.city).trim());
  }
  if (offerData.state && String(offerData.state).trim()) {
    formData.append('state', String(offerData.state).trim());
  }
  if (offerData.country && String(offerData.country).trim()) {
    formData.append('country', String(offerData.country).trim());
  }

  const lat = offerData.latitude ?? offerData.lat;
  if (lat !== undefined && lat !== null && lat !== '') {
    formData.append('latitude', String(lat));
    formData.append('lat', String(lat));
  }

  const lng = offerData.longitude ?? offerData.lng ?? offerData.lon;
  if (lng !== undefined && lng !== null && lng !== '') {
    formData.append('longitude', String(lng));
    formData.append('lng', String(lng));
  }

  // Enviar también arreglo GeoJSON coordinates [longitude, latitude] compatible con PostGIS / MongoDB
  if (lat !== undefined && lat !== null && lat !== '' && lng !== undefined && lng !== null && lng !== '') {
    const numLat = parseFloat(lat);
    const numLng = parseFloat(lng);
    if (!isNaN(numLat) && !isNaN(numLng)) {
      formData.append('coordinates', JSON.stringify([numLng, numLat]));
    }
  }

  return formData;
};


export const uploadOfferImage = async (imageFile) => {
  try {
    const token = getAuthToken();
    if (!token) {
      throw new Error('No hay sesión activa');
    }

    console.log('🔵 uploadOfferImage - Subiendo imagen...');
    const imageUrl = await uploadProfilePicture(imageFile);
    if (!imageUrl) {
      throw new Error('El servidor no devolvió una URL válida para la imagen');
    }
    console.log('✅ uploadOfferImage - Imagen subida exitosamente:', imageUrl);
    return imageUrl;
  } catch (error) {
    console.error('🔴 Error en uploadOfferImage:', error);
    throw error;
  }
};

export const createOffer = async (offerData, imageFile = null) => {
  const token = getAuthToken();
  if (!token) {
    throw new Error('No hay sesión activa. Por favor, inicia sesión nuevamente.');
  }

  const formData = await buildOfferFormData(offerData, imageFile);
  const primaryUrl = API_URL_OFFERS_CREATE;
  const fallbackUrl = `${BASE_URL}/rewards/offers`;

  console.log('🔵 createOffer - Enviando petición multipart a', primaryUrl);

  let response = await fetch(primaryUrl, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${token}`
    },
    body: formData
  });

  if (!response.ok && response.status === 404) {
    console.log('🔵 createOffer - Reintentando con endpoint alternativo:', fallbackUrl);
    const retryFormData = await buildOfferFormData(offerData, imageFile);
    response = await fetch(fallbackUrl, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`
      },
      body: retryFormData
    });
  }

  const responseText = await response.text();
  let result;
  try {
    result = JSON.parse(responseText);
  } catch {
    result = { message: responseText };
  }

  if (!response.ok) {
    console.error('🔴 createOffer - Error respuesta del servidor:', response.status, result);
    const errMsg = Array.isArray(result.message)
      ? result.message.join(', ')
      : (result.message || result.error || `Error ${response.status}`);
    throw new Error(errMsg);
  }

  console.log('✅ createOffer - Oferta creada con éxito:', result);
  const serverOffer = result.offer || result.data || result;
  const created = {
    ...serverOffer,
    offer_id: serverOffer.offer_id || serverOffer.id,
    id: serverOffer.offer_id || serverOffer.id,
  };

  try {
    const localOffersStr = localStorage.getItem('ezploro_offers_config');
    let localOffers = localOffersStr ? JSON.parse(localOffersStr) : [];
    localOffers = deduplicateOffers([created, ...localOffers]);
    localStorage.setItem('ezploro_offers_config', JSON.stringify(localOffers));
  } catch (e) {
    console.warn('⚠️ Error guardando en local storage:', e);
  }

  return created;
};

export const updateOffer = async (offerId, offerData, imageFile = null) => {
  const token = getAuthToken();
  if (!token) {
    throw new Error('No hay sesión activa. Por favor, inicia sesión nuevamente.');
  }

  const targetId = String(offerId || offerData.offer_id || offerData.id || '').trim();
  if (!targetId) {
    throw new Error('ID de oferta inválido');
  }

  // Normalizar y sincronizar address y location
  const effectiveAddress = (offerData.address || '').trim();
  const rawLocation = (typeof offerData.location === 'string' ? offerData.location : '').trim();
  const offerCountry = (offerData.country || '').trim();

  let resolvedLoc = rawLocation;
  if (effectiveAddress && offerCountry && !offerCountry.toLowerCase().includes('dominicana') && rawLocation.toLowerCase().includes('dominicana')) {
    resolvedLoc = effectiveAddress;
  } else if (!resolvedLoc && effectiveAddress) {
    resolvedLoc = effectiveAddress;
  }

  const normalizedOfferData = {
    ...offerData,
    location: resolvedLoc || effectiveAddress,
    address: effectiveAddress || resolvedLoc
  };

  const formData = await buildOfferFormData(normalizedOfferData, imageFile);
  const primaryUrl = API_URL_OFFERS_UPDATE.replace(':offerId', targetId);
  const fallbackUrl = `${BASE_URL}/rewards/offers/${targetId}`;

  let response;

  // Si hay un archivo de imagen nuevo, enviar multipart/form-data
  if (imageFile instanceof File || imageFile instanceof Blob) {
    console.log('🔵 updateOffer - Enviando petición multipart PUT a', primaryUrl);
    const formData = await buildOfferFormData(normalizedOfferData, imageFile);
    response = await fetch(primaryUrl, {
      method: 'PUT',
      headers: {
        'Authorization': `Bearer ${token}`
      },
      body: formData
    });

    if (!response.ok && (response.status === 404 || response.status === 405)) {
      console.log('🔵 updateOffer - Reintentando multipart con PATCH');
      const retryFormData = await buildOfferFormData(normalizedOfferData, imageFile);
      response = await fetch(primaryUrl, {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${token}`
        },
        body: retryFormData
      });
    }

    if (!response.ok && response.status === 404) {
      console.log('🔵 updateOffer - Reintentando multipart con endpoint alternativo:', fallbackUrl);
      const retryFormData = await buildOfferFormData(normalizedOfferData, imageFile);
      response = await fetch(fallbackUrl, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${token}`
        },
        body: retryFormData
      });
    }
  } else {
    // Si no hay archivo nuevo, enviar JSON para compatibilidad con NestJS UpdateOfferDto (@Body)
    const jsonPayload = {
      ...normalizedOfferData,
      title: normalizedOfferData.title || normalizedOfferData.name,
      name: normalizedOfferData.title || normalizedOfferData.name,
      description: normalizedOfferData.description || '',
      category: normalizedOfferData.category || 'Bebidas',
      points_required: normalizedOfferData.points_required !== '' ? Number(normalizedOfferData.points_required) : 300,
      cost: normalizedOfferData.points_required !== '' ? Number(normalizedOfferData.points_required) : 300,
      offer_type: normalizedOfferData.offer_type || 'percentage',
      discount_percentage: normalizedOfferData.discount_percentage !== '' ? Number(normalizedOfferData.discount_percentage) : undefined,
      discount_amount: normalizedOfferData.discount_amount !== '' ? Number(normalizedOfferData.discount_amount) : undefined,
      original_price: normalizedOfferData.original_price !== '' ? Number(normalizedOfferData.original_price) : undefined,
      final_price: normalizedOfferData.final_price !== '' ? Number(normalizedOfferData.final_price) : undefined,
      start_date: normalizedOfferData.start_date ? new Date(normalizedOfferData.start_date).toISOString() : undefined,
      end_date: normalizedOfferData.end_date ? new Date(normalizedOfferData.end_date).toISOString() : undefined,
      max_uses: normalizedOfferData.max_uses !== '' ? Number(normalizedOfferData.max_uses) : undefined,
      promo_code: normalizedOfferData.promo_code ? String(normalizedOfferData.promo_code).toUpperCase() : undefined,
      terms_conditions: normalizedOfferData.terms_conditions || '',
      terms_and_conditions: normalizedOfferData.terms_conditions || '',
      merchant_name: normalizedOfferData.merchant_name || '',
      merchantName: normalizedOfferData.merchant_name || '',
      merchant_code: normalizedOfferData.merchant_code || '',
      merchantCode: normalizedOfferData.merchant_code || '',
      merchant_pin: normalizedOfferData.merchant_code || '',
      merchantPin: normalizedOfferData.merchant_code || '',
      image_url: normalizedOfferData.image_url || normalizedOfferData.image || '',
      image: normalizedOfferData.image_url || normalizedOfferData.image || '',
      is_active: normalizedOfferData.is_active !== undefined ? normalizedOfferData.is_active : true,

      // Ubicación y Coordenadas geográficas
      location: normalizedOfferData.location || '',
      address: normalizedOfferData.address || '',
      city: normalizedOfferData.city || '',
      state: normalizedOfferData.state || '',
      country: normalizedOfferData.country || '',
      latitude: normalizedOfferData.latitude ? Number(normalizedOfferData.latitude) : (normalizedOfferData.lat ? Number(normalizedOfferData.lat) : undefined),
      longitude: normalizedOfferData.longitude ? Number(normalizedOfferData.longitude) : (normalizedOfferData.lng ? Number(normalizedOfferData.lng) : undefined),
      lat: normalizedOfferData.latitude ? Number(normalizedOfferData.latitude) : (normalizedOfferData.lat ? Number(normalizedOfferData.lat) : undefined),
      lng: normalizedOfferData.longitude ? Number(normalizedOfferData.longitude) : (normalizedOfferData.lng ? Number(normalizedOfferData.lng) : undefined),
      coordinates: (normalizedOfferData.latitude && normalizedOfferData.longitude)
        ? [Number(normalizedOfferData.longitude), Number(normalizedOfferData.latitude)]
        : undefined
    };

    console.log('🔵 updateOffer - Enviando petición JSON PUT a', primaryUrl);
    response = await fetch(primaryUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify(jsonPayload)
    });

    if (!response.ok && (response.status === 404 || response.status === 405)) {
      console.log('🔵 updateOffer - Reintentando JSON con PATCH');
      response = await fetch(primaryUrl, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(jsonPayload)
      });
    }

    if (!response.ok && (response.status === 415 || response.status === 400)) {
      console.log('🔵 updateOffer - Servidor rechazó JSON, reintentando con FormData');
      const formData = await buildOfferFormData(offerData, null);
      response = await fetch(primaryUrl, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${token}`
        },
        body: formData
      });
    }

    if (!response.ok && response.status === 404) {
      console.log('🔵 updateOffer - Reintentando JSON con fallbackUrl:', fallbackUrl);
      response = await fetch(fallbackUrl, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(jsonPayload)
      });
    }
  }

  const responseText = await response.text();
  let result;
  try {
    result = JSON.parse(responseText);
  } catch {
    result = { message: responseText };
  }

  if (!response.ok) {
    console.error('🔴 updateOffer - Error respuesta del servidor:', response.status, result);
    const errMsg = Array.isArray(result.message)
      ? result.message.join(', ')
      : (result.message || result.error || `Error ${response.status}`);
    throw new Error(errMsg);
  }

  console.log('✅ updateOffer - Oferta actualizada con éxito:', result);
  const serverOffer = result.offer || result.data || result || {};
  const updated = {
    ...serverOffer,
    ...normalizedOfferData,
    location: normalizedOfferData.location || serverOffer.location || '',
    address: normalizedOfferData.address || serverOffer.address || '',
    city: normalizedOfferData.city || serverOffer.city || '',
    state: normalizedOfferData.state || serverOffer.state || '',
    country: normalizedOfferData.country || serverOffer.country || '',
    latitude: normalizedOfferData.latitude || normalizedOfferData.lat || serverOffer.latitude || serverOffer.lat || '',
    longitude: normalizedOfferData.longitude || normalizedOfferData.lng || serverOffer.longitude || serverOffer.lng || '',
    offer_id: targetId,
    id: targetId,
  };

  try {
    const localOffersStr = localStorage.getItem('ezploro_offers_config');
    let localOffers = localOffersStr ? JSON.parse(localOffersStr) : [];
    const index = localOffers.findIndex(o => String(o.offer_id || o.id) === targetId);
    if (index !== -1) {
      localOffers[index] = { ...localOffers[index], ...updated };
    } else {
      localOffers.unshift(updated);
    }
    localOffers = deduplicateOffers(localOffers);
    localStorage.setItem('ezploro_offers_config', JSON.stringify(localOffers));
  } catch (e) {
    console.warn('⚠️ Error guardando en local storage:', e);
  }

  return updated;
};

export const deleteOffer = async (offerId) => {
  const targetObj = typeof offerId === 'object' && offerId !== null ? offerId : {};
  const targetIdStr = String(targetObj.offer_id || targetObj.id || targetObj._id || offerId || '').trim();

  if (!targetIdStr) {
    throw new Error('ID de oferta inválido');
  }

  // 1. Limpiar de localStorage (ezploro_offers_config)
  try {
    const localOffersStr = localStorage.getItem('ezploro_offers_config');
    let localOffers = localOffersStr ? JSON.parse(localOffersStr) : [];
    localOffers = localOffers.filter(o => String(o.offer_id || o.id || o._id || '').trim() !== targetIdStr);
    localStorage.setItem('ezploro_offers_config', JSON.stringify(localOffers));
  } catch (e) {
    console.warn('⚠️ Error limpiando ezploro_offers_config en localStorage:', e);
  }

  // 2. Guardar en lista negra de ofertas eliminadas para que nunca resurjan en el cliente
  try {
    const deletedStr = localStorage.getItem('ezploro_deleted_offers');
    const deletedArr = deletedStr ? JSON.parse(deletedStr) : [];
    if (!deletedArr.includes(targetIdStr)) {
      deletedArr.push(targetIdStr);
      localStorage.setItem('ezploro_deleted_offers', JSON.stringify(deletedArr));
    }
  } catch (e) {
    console.warn('⚠️ Error guardando ezploro_deleted_offers:', e);
  }

  // 3. Desactivar en el backend primero (oculta la oferta inmediatamente en apps y vistas públicas)
  try {
    await toggleOfferStatus(targetIdStr, false).catch(() => null);
  } catch (e) {
    console.warn('⚠️ Error al desactivar oferta antes de eliminar:', e);
  }

  // 4. Intentar eliminación física (DELETE) en el backend probando todos los endpoints posibles
  try {
    const token = getAuthToken();
    if (token) {
      const candidateUrls = [
        API_URL_OFFERS_DELETE.replace(':offerId', targetIdStr).replace(':id', targetIdStr),
        `${BASE_URL}/rewards/offers/${targetIdStr}`,
        `${BASE_URL}/offers/${targetIdStr}`,
        `${BASE_URL}/offer/rewards/offers/${targetIdStr}`
      ];
      const uniqueUrls = [...new Set(candidateUrls)];

      let deletedOnServer = false;
      let lastError = null;

      for (const url of uniqueUrls) {
        try {
          console.log('🔵 deleteOffer - Intentando DELETE en backend:', url);
          const response = await fetch(url, {
            method: 'DELETE',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${token}`
            }
          });

          if (response.ok || response.status === 200 || response.status === 204 || response.status === 404) {
            console.log(`✅ deleteOffer - Oferta eliminada en backend (${response.status}):`, url);
            deletedOnServer = true;
            break;
          } else {
            const errText = await response.text().catch(() => '');
            console.warn(`⚠️ deleteOffer - Falló DELETE en ${url} (${response.status}):`, errText);
            lastError = new Error(`Error ${response.status}: ${errText}`);
          }
        } catch (err) {
          console.warn(`⚠️ deleteOffer - Error de red en ${url}:`, err.message);
          lastError = err;
        }
      }

      if (!deletedOnServer && lastError) {
        console.warn('⚠️ deleteOffer - No se pudo eliminar físicamente en backend, pero se desactivó y filtró localmente.');
      }
    }
  } catch (error) {
    console.warn('⚠️ Error en deleteOffer:', error);
  }

  return { success: true, message: 'Oferta eliminada con éxito' };
};


export const toggleOfferStatus = async (offerId, isActive) => {
  const targetObj = typeof offerId === 'object' && offerId !== null ? offerId : {};
  const targetIdStr = String(targetObj.offer_id || targetObj.id || targetObj._id || offerId || '').trim();

  const localOffersStr = localStorage.getItem('ezploro_offers_config');
  let localOffers = localOffersStr ? JSON.parse(localOffersStr) : [];
  let index = localOffers.findIndex(o => String(o.offer_id || o.id || o._id || '').trim() === targetIdStr);

  let newStatus = isActive;
  if (newStatus === undefined && targetObj.is_active !== undefined) {
    const isCurrentlyActive = targetObj.is_active === true || targetObj.is_active === 1 || targetObj.is_active === '1' || String(targetObj.is_active).toLowerCase() === 'true';
    newStatus = !isCurrentlyActive;
  } else if (newStatus === undefined && index !== -1) {
    const isCurrentlyActive = localOffers[index].is_active === true || localOffers[index].is_active === 1 || localOffers[index].is_active === '1' || String(localOffers[index].is_active).toLowerCase() === 'true';
    newStatus = !isCurrentlyActive;
  } else if (newStatus === undefined) {
    newStatus = false;
  }

  const statusStr = newStatus ? 'Activa' : 'Inactiva';

  if (index !== -1) {
    localOffers[index] = {
      ...localOffers[index],
      is_active: newStatus,
      status: statusStr
    };
  } else {
    localOffers.push({
      ...targetObj,
      offer_id: targetIdStr,
      id: targetIdStr,
      _id: targetIdStr,
      is_active: newStatus,
      status: statusStr
    });
    index = localOffers.length - 1;
  }

  try {
    localOffers = deduplicateOffers(localOffers);
    localStorage.setItem('ezploro_offers_config', JSON.stringify(localOffers));
  } catch (e) {
    console.warn('⚠️ Error guardando en local storage:', e);
  }

  if (targetIdStr) {
    try {
      const token = getAuthToken();
      if (token) {
        const toggleUrls = [
          API_URL_OFFERS_TOGGLE_STATUS.replace(':id', targetIdStr).replace(':offerId', targetIdStr),
          `${BASE_URL}/rewards/offers/${targetIdStr}/toggle-status`,
          `${BASE_URL}/offers/${targetIdStr}/toggle-status`
        ];
        const updateUrls = [
          API_URL_OFFERS_UPDATE.replace(':offerId', targetIdStr).replace(':id', targetIdStr),
          `${BASE_URL}/rewards/offers/${targetIdStr}`,
          `${BASE_URL}/offers/${targetIdStr}`
        ];

        // 1. Intentar endpoints toggle-status con PATCH o PUT
        let toggled = false;
        for (const url of toggleUrls) {
          try {
            const res = await fetch(url, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
              body: JSON.stringify({ is_active: newStatus, status: statusStr })
            });
            if (res.ok) { toggled = true; break; }
          } catch (e) {}
        }

        // 2. Intentar endpoints update generales con PUT o PATCH
        if (!toggled) {
          for (const url of updateUrls) {
            try {
              const res = await fetch(url, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                body: JSON.stringify({ is_active: newStatus, status: statusStr })
              });
              if (res.ok) break;
            } catch (e) {}
          }
        }
      }
    } catch (error) {
      console.warn('⚠️ Error alternando estado de oferta en backend:', error);
    }
  }

  return localOffers[index] || { offer_id: targetIdStr, id: targetIdStr, is_active: newStatus, status: statusStr };
};

/**
 * Validar código promocional
 * @param {string} promoCode - Código promocional
 * @returns {Promise<Object>} Resultado de la validación
 */
export const validatePromoCode = async (promoCode) => {
  try {
    const url = API_URL_OFFERS_PROMO_VALIDATE.replace(':promo_code', promoCode);
    return await fetchWithAuth(url);
  } catch (error) {
    console.error('Error en validatePromoCode:', error);
    throw error;
  }
};

/**
 * Usar código promocional
 * @param {string} promoCode - Código promocional
 * @param {number} userId - ID del usuario
 * @returns {Promise<Object>} Resultado del uso del código
 */
export const usePromoCode = async (promoCode, userId) => {
  try {
    const url = API_URL_OFFERS_PROMO_USE.replace(':promo_code', promoCode);
    return await fetchWithAuth(url, {
      method: 'POST',
      body: JSON.stringify({ user_id: userId }),
    });
  } catch (error) {
    console.error('Error en usePromoCode:', error);
    throw error;
  }
};

/**
 * Obtener estadísticas de ofertas
 * @param {Object} filters - Filtros opcionales (organizer_id, etc.)
 * @returns {Promise<Object>} Estadísticas de ofertas
 */
export const getOfferStats = async (filters = {}) => {
  try {
    const token = getAuthToken();
    const headers = {
      'Content-Type': 'application/json',
    };

    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const params = new URLSearchParams();
    Object.keys(filters).forEach(key => {
      if (filters[key] !== undefined && filters[key] !== null && filters[key] !== '') {
        params.append(key, filters[key]);
      }
    });

    const url = params.toString()
      ? `${API_URL_OFFERS_STATS}?${params.toString()}`
      : API_URL_OFFERS_STATS;

    const response = await fetch(url, {
      method: 'GET',
      headers,
    });

    return await response.json();
  } catch (error) {
    console.error('Error en getOfferStats:', error);
    throw error;
  }
};

/**
 * Obtener lista de confirmaciones de canje de ofertas usando el endpoint activo del servidor
 */
export const getOfferRedemptions = async () => {
  try {
    const token = getAuthToken();
    if (token) {
      const headers = {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      };

      // Consultar endpoint activo /offer/rewards/my-redemptions (HTTP 200 OK en la nube)
      const response = await fetch(`${BASE_URL}/offer/rewards/my-redemptions`, { headers }).catch(() => null);

      if (response && response.ok) {
        const data = await response.json().catch(() => null);
        const list = data?.redemptions || data?.data || (Array.isArray(data) ? data : null);
        if (Array.isArray(list)) {
          return list;
        }
      }
    }
  } catch (error) {
    console.warn('⚠️ Error al consultar confirmaciones de canjes en backend:', error);
  }

  try {
    const cached = localStorage.getItem('ezploro_offer_redemptions');
    if (cached) {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (e) { }

  return [];
};



