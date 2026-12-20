import i18n from './index';

const PRODUCE_TRANSLATIONS = {
  'Organic Roma Tomatoes': {
    gu: 'ઓર્ગેનિક રોમા ટામેટા',
    hi: 'ऑर्गेनिक रोमा टमाटर',
  },
  'Fresh Baby Spinach': {
    gu: 'તાજી બેબી પાલક',
    hi: 'ताज़ा बेबी पालक',
  },
  'Nashik Red Onions': {
    gu: 'નાશિક લાલ ડુંગળી',
    hi: 'नासिक लाल प्याज',
  },
  'Ratnagiri Alphonso Mangoes': {
    gu: 'રત્નાગિરી આફૂસ કેરી',
    hi: 'रत्नागिरी अल्फांसो आम',
  },
  'Mahabaleshwar Strawberries': {
    gu: 'મહાબળેશ્વર સ્ટ્રોબેરી',
    hi: 'महाबलेश्वर स्ट्रॉबेरी',
  },
  'Organic Finger Millet (Ragi)': {
    gu: 'ઓર્ગેનિક રાગી (નાગલી)',
    hi: 'ऑर्गेनिक रागी (मंडुआ)',
  },
  'Aged Himalayan Basmati Rice': {
    gu: 'જૂના હિમાલયન બાસમતી ચોખા',
    hi: 'पुराना हिमालयी बासमती चावल',
  },
  'Sharbati Whole Wheat': {
    gu: 'શરબતી આખા ઘઉં',
    hi: 'शरबती साबुत गेहूं',
  },
  'Pre-Harvest Estate Alphonso Crate': {
    gu: 'પ્રી-હાર્વેસ્ટ આફૂસ કેરી ક્રેટ',
    hi: 'प्री-हार्वेस्ट अल्फांसो आम क्रेट',
  },
  'Pre-Harvest Early Baby Carrots': {
    gu: 'પ્રી-હાર્વેસ્ટ તાજા બેબી ગાજર',
    hi: 'प्री-हार्वेस्ट बेबी गाजर',
  },
  'Imperfect Heirloom Tomatoes (Flash Rescue)': {
    gu: 'અસમાન હેરલૂમ ટામેટા (ફ્લેશ રેસ્ક્યુ)',
    hi: 'असमान हेयरलूम टमाटर (फ़्लैश रेस्क्यू)',
  },
  'Surplus Orchard Bananas (Flash Rescue)': {
    gu: 'વધારાના બગીચાના કેળા (ફ્લેશ રેસ્ક્યુ)',
    hi: 'अतिरिक्त बागान केले (फ़्लैश रेस्क्यू)',
  },
  'Organic Tomatoes': { gu: 'ઓર્ગેનિક ટામેટા', hi: 'ऑर्गेनिक टमाटर' },
  Tomatoes: { gu: 'ટામેટા', hi: 'टमाटर' },
  'Red Onions': { gu: 'લાલ ડુંગળી', hi: 'लाल प्याज' },
  Potatoes: { gu: 'બટાકા', hi: 'आलू' },
  Spinach: { gu: 'પાલક', hi: 'पालक' },
  'Okra (Bhindi)': { gu: 'ભીંડા', hi: 'भिंडी' },
  Brinjal: { gu: 'રીંગણ', hi: 'बैंगन' },
  'Green Chillies': { gu: 'લીલા મરચા', hi: 'हरी मिर्च' },
  Carrots: { gu: 'ગાજર', hi: 'गाजर' },
  Mangoes: { gu: 'કેરી', hi: 'आम' },
  Strawberries: { gu: 'સ્ટ્રોબેરી', hi: 'स्ट्रॉबेरी' },
  Bananas: { gu: 'કેળા', hi: 'केले' },
  Pomegranates: { gu: 'દાડમ', hi: 'अनार' },
  Guavas: { gu: 'જામફળ', hi: 'अमरूद' },
  'Basmati Rice': { gu: 'બાસમતી ચોખા', hi: 'बासमती चावल' },
  Wheat: { gu: 'ઘઉં', hi: 'गेहूं' },
  Millet: { gu: 'બાજરી / રાગી', hi: 'बाजरा / रागी' },
};

const FARM_TRANSLATIONS = {
  'Green Valley Organic Farm': {
    gu: 'ગ્રીન વેલી ઓર્ગેનિક ફાર્મ',
    hi: 'ग्रीन वैली ऑर्गेनिक फ़ार्म',
  },
  'Sahyadri Orchard & Grains': {
    gu: 'સહ્યાદ્રિ ઓર્ચાર્ડ એન્ડ ગ્રેન્સ',
    hi: 'सह्याद्रि ऑर्चर्ड एंड ग्रेन्स',
  },
  'Golden Harvest Fields': {
    gu: 'ગોલ્ડન હાર્વેસ્ટ ફિલ્ડ્સ',
    hi: 'गोल्डन हार्वेस्ट फ़ील्ड्स',
  },
  'Local Farm': {
    gu: 'સ્થાનિક ખેતર',
    hi: 'स्थानीय खेत',
  },
};

const PLACE_TRANSLATIONS = {
  Nashik: { gu: 'નાશિક', hi: 'नासिक' },
  Pune: { gu: 'પુણે', hi: 'पुणे' },
  Mumbai: { gu: 'મુંબઈ', hi: 'मुंबई' },
  Ludhiana: { gu: 'લુધિયાણા', hi: 'लुधियाना' },
  Maharashtra: { gu: 'મહારાષ્ટ્ર', hi: 'महाराष्ट्र' },
  Punjab: { gu: 'પંજાબ', hi: 'पंजाब' },
  Gujarat: { gu: 'ગુજરાત', hi: 'गुजरात' },
  Karnataka: { gu: 'કર્ણાટક', hi: 'कर्नाटक' },
  India: { gu: 'ભારત', hi: 'भारत' },
};

export function getActiveLang() {
  const lang = i18n.language;
  return ['en', 'gu', 'hi'].includes(lang) ? lang : 'en';
}

export function localizeProduceName(name) {
  const lang = getActiveLang();
  if (!name || lang === 'en') return name || '';
  return PRODUCE_TRANSLATIONS[name]?.[lang] || name;
}

export function localizeFarmName(farmName) {
  const lang = getActiveLang();
  if (!farmName || lang === 'en') return farmName || '';
  return FARM_TRANSLATIONS[farmName]?.[lang] || farmName;
}

export function localizePlace(place) {
  const lang = getActiveLang();
  if (!place || lang === 'en') return place || '';
  return PLACE_TRANSLATIONS[place]?.[lang] || place;
}

export function localizeCategory(category) {
  return i18n.t(`domain.categories.${category}`, { defaultValue: category });
}

export function localizeUnit(unit) {
  return i18n.t(`domain.units.${unit}`, { defaultValue: unit });
}

export function localizeOrderStatus(status) {
  return i18n.t(`domain.orderStatus.${status}`, { defaultValue: status });
}

export function localizePaymentStatus(status) {
  return i18n.t(`domain.paymentStatus.${status}`, { defaultValue: status });
}

export function localizePaymentMethod(method) {
  return i18n.t(`domain.paymentMethod.${method}`, { defaultValue: method });
}

export function localizeRole(role) {
  return i18n.t(`domain.roles.${role}`, { defaultValue: role });
}

export function localizeApprovalStatus(status) {
  return i18n.t(`domain.approvalStatus.${status}`, { defaultValue: status });
}

export function localizeBulkStatus(status) {
  return i18n.t(`domain.bulkStatus.${status}`, {
    defaultValue: String(status || '').replace(/_/g, ' '),
  });
}

export function localizeRecurring(val) {
  return i18n.t(`domain.recurring.${val}`, { defaultValue: val });
}

export function localizeHarvestStatus(status) {
  return i18n.t(`domain.harvestStatus.${status}`, { defaultValue: status });
}

export function localizeRescueReason(reason) {
  return i18n.t(`domain.rescueReason.${reason}`, { defaultValue: reason });
}

export function localizeTimeSlot(slot) {
  return i18n.t(`domain.timeSlots.${slot}`, { defaultValue: slot });
}
