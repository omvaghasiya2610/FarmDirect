/**
 * Deterministic multilingual voice-transcript parser for farmer produce listings.
 * Handles English, Gujarati (script + transliterated), and Hindi (script + transliterated)
 * without external APIs or LLM calls.
 */

const DIGIT_MAP = {
  // Gujarati digits ૦-૯
  '૦': '0',
  '૧': '1',
  '૨': '2',
  '૩': '3',
  '૪': '4',
  '૫': '5',
  '૬': '6',
  '૭': '7',
  '૮': '8',
  '૯': '9',
  // Devanagari digits ०-९
  '०': '0',
  '१': '1',
  '२': '2',
  '३': '3',
  '४': '4',
  '५': '5',
  '६': '6',
  '७': '7',
  '८': '8',
  '९': '9',
};

const UNIT_PATTERNS = [
  {
    unit: 'quintal',
    regex:
      /(?:quintals?|qtl|કવિન્ટલ|ક્વિન્ટલ|ક્વિંટલ|क्विंटल)/i,
  },
  {
    unit: 'dozen',
    regex: /(?:dozens?|doz|ડઝન|दर्जन)/i,
  },
  {
    unit: 'kg',
    regex:
      /(?:kilograms?|kilos?|kgs?|કિલોગ્રામ|કિગ્રા|કિલો|किलोग्राम|किग्रा|किलो)/i,
  },
];

const CROP_DICTIONARY = [
  {
    name: 'Organic Tomatoes',
    baseName: 'Tomatoes',
    category: 'vegetables',
    keywords: ['tomatoes', 'tomato', 'tamatar', 'tameta', 'ટમેટા', 'ટામેટા', 'ટમાટર', 'टमाटर'],
  },
  {
    name: 'Red Onions',
    baseName: 'Red Onions',
    category: 'vegetables',
    keywords: ['onions', 'onion', 'pyaz', 'pyaj', 'kanda', 'dungri', 'ડુંગળી', 'કાંદા', 'प्याज', 'कांदा'],
  },
  {
    name: 'Fresh Potatoes',
    baseName: 'Potatoes',
    category: 'vegetables',
    keywords: ['potatoes', 'potato', 'aloo', 'alu', 'bataka', 'batata', 'બટાકા', 'બટાટા', 'आलू'],
  },
  {
    name: 'Fresh Baby Spinach',
    baseName: 'Spinach',
    category: 'vegetables',
    keywords: ['spinach', 'palak', 'પાલક', 'पालक'],
  },
  {
    name: 'Okra (Bhindi)',
    baseName: 'Okra (Bhindi)',
    category: 'vegetables',
    keywords: ['okra', 'bhindi', 'ladyfinger', 'ભીંડા', 'भिंडी'],
  },
  {
    name: 'Fresh Brinjal',
    baseName: 'Brinjal',
    category: 'vegetables',
    keywords: ['brinjal', 'eggplant', 'baingan', 'ringan', 'રીંગણ', 'રિંગણ', 'बैंगन'],
  },
  {
    name: 'Green Chillies',
    baseName: 'Green Chillies',
    category: 'vegetables',
    keywords: ['chillies', 'chilli', 'chili', 'mirchi', 'marcha', 'મરચા', 'મરચાં', 'मिर्च', 'मिर्ची'],
  },
  {
    name: 'Carrots',
    baseName: 'Carrots',
    category: 'vegetables',
    keywords: ['carrots', 'carrot', 'gajar', 'ગાજર', 'गाजर'],
  },
  {
    name: 'Alphonso Mangoes',
    baseName: 'Mangoes',
    category: 'fruits',
    keywords: ['mangoes', 'mango', 'alphonso', 'kesar', 'aam', 'keri', 'કેરી', 'आम'],
  },
  {
    name: 'Fresh Strawberries',
    baseName: 'Strawberries',
    category: 'fruits',
    keywords: ['strawberries', 'strawberry', 'સ્ટ્રોબેરી', 'स्ट्रॉबेरी'],
  },
  {
    name: 'Farm Bananas',
    baseName: 'Bananas',
    category: 'fruits',
    keywords: ['bananas', 'banana', 'kela', 'kera', 'કેળા', 'કેળાં', 'केला', 'केले'],
  },
  {
    name: 'Pomegranates',
    baseName: 'Pomegranates',
    category: 'fruits',
    keywords: ['pomegranates', 'pomegranate', 'anar', 'dadum', 'દાડમ', 'अनार'],
  },
  {
    name: 'Fresh Guavas',
    baseName: 'Guavas',
    category: 'fruits',
    keywords: ['guavas', 'guava', 'amrud', 'jamfal', 'જામફળ', 'अमरूद'],
  },
  {
    name: 'Basmati Rice',
    baseName: 'Basmati Rice',
    category: 'grains',
    keywords: ['basmati', 'rice', 'chawal', 'chokha', 'ચોખા', 'ચામલ', 'चावल', 'बासमती'],
  },
  {
    name: 'Sharbati Wheat',
    baseName: 'Wheat',
    category: 'grains',
    keywords: ['wheat', 'gehu', 'ghau', 'ઘઉં', 'गेहूं', 'गेहूँ'],
  },
  {
    name: 'Finger Millet (Bajra)',
    baseName: 'Millet',
    category: 'grains',
    keywords: ['millet', 'ragi', 'bajra', 'bajri', 'jowar', 'બાજરી', 'રાગી', 'જુવાર', 'बाजरा', 'रागी'],
  },
];

const ORGANIC_REGEX =
  /(?:\borganic\b|\bjaivik\b|જૈવિક|ઓર્ગેનિક|ઓર્ગેનીક|जैविक|ऑर्गेनिक)/i;

export function normalizeSpokenDigits(text) {
  if (!text) return '';
  return String(text).replace(/[૦-૯०-९]/g, (ch) => DIGIT_MAP[ch] ?? ch);
}

/**
 * Parse a spoken produce listing phrase into candidate ProductFormModal fields.
 *
 * Examples supported:
 *  - "50 kg tomato at 30 rupees"
 *  - "100 quintal organic wheat at 2500 rs"
 *  - "૫૦ કિલો ટામેટા ૩૦ રૂપિયા"
 *  - "40 किलो आलू 25 रुपये प्रति किलो"
 */
export function parseVoiceListingTranscript(transcript = '') {
  const normalized = normalizeSpokenDigits(transcript).trim();
  const values = {};
  const matchedFields = [];

  if (!normalized) {
    return { values, matchedFields, rawTranscript: '' };
  }

  const lower = normalized.toLowerCase();

  // 1. Organic flag detection
  if (ORGANIC_REGEX.test(normalized)) {
    values.isOrganic = true;
    matchedFields.push('isOrganic');
  }

  // 2. Extract quantity + unit first (e.g., "50 kg", "50 किलो", "૧૨ ડઝન")
  const unitGroup =
    'quintals?|qtl|dozens?|doz|kilograms?|kilos?|kgs?|કવિન્ટલ|ક્વિન્ટલ|ક્વિંટલ|ડઝન|કિલોગ્રામ|કિગ્રા|કિલો|क्विंटल|दर्जन|किलोग्राम|किग्रा|किलो';
  const qtyUnitRegex = new RegExp(
    `(\\d+(?:\\.\\d+)?)\\s*(${unitGroup})(?=$|[\\s,./!?])`,
    'i'
  );
  const qtyUnitMatch = normalized.match(qtyUnitRegex);

  let consumedQtyNumber = null;
  if (qtyUnitMatch) {
    const qtyNum = Number(qtyUnitMatch[1]);
    if (Number.isFinite(qtyNum) && qtyNum >= 0) {
      values.availableStock = String(qtyNum);
      matchedFields.push('availableStock');
      consumedQtyNumber = qtyUnitMatch[0];
    }

    const matchedUnitRaw = qtyUnitMatch[2];
    for (const entry of UNIT_PATTERNS) {
      if (entry.regex.test(matchedUnitRaw)) {
        values.unit = entry.unit;
        matchedFields.push('unit');
        break;
      }
    }
  } else {
    // Detect unit mentioned independently even without leading number
    for (const entry of UNIT_PATTERNS) {
      if (entry.regex.test(normalized)) {
        values.unit = entry.unit;
        matchedFields.push('unit');
        break;
      }
    }
  }

  // 3. Extract price per unit
  // Strip already matched `<qty> <unit>` segment so we don't confuse stock with price
  const withoutQtyUnit = consumedQtyNumber
    ? normalized.replace(consumedQtyNumber, ' ')
    : normalized;

  const pricePrefixRegex =
    /(?:@|at\s+(?:rs\.?\s*|₹\s*)?|rate\s+|price\s+|rs\.?\s*|inr\s*|₹\s*|bhav\s+|રૂ\.?\s*|રૂપિયા\s*|रुपये\s*|रुपए\s*|भाव\s*)(\d+(?:\.\d+)?)/i;
  const priceSuffixRegex =
    /(\d+(?:\.\d+)?)\s*(?:rs\.?|rupees?|inr|₹|રૂપિયા|રૂ|रुपये|रुपए|रु\.?)(?=$|[\s,./!?])/i;

  const prefixMatch = withoutQtyUnit.match(pricePrefixRegex);
  const suffixMatch = withoutQtyUnit.match(priceSuffixRegex);
  let extractedPrice = null;

  if (prefixMatch) {
    extractedPrice = Number(prefixMatch[1]);
  } else if (suffixMatch) {
    extractedPrice = Number(suffixMatch[1]);
  } else if (consumedQtyNumber) {
    // If `<qty> <unit>` already matched cleanly, any remaining standalone number is likely price
    const leftoverNum = withoutQtyUnit.match(/(?:^|\s)(\d+(?:\.\d+)?)(?=$|[\s,./!?])/);
    if (leftoverNum) {
      extractedPrice = Number(leftoverNum[1]);
    }
  } else {
    // No unit spoken: first standalone number -> quantity, second -> price
    const allNumbers = [...normalized.matchAll(/\d+(?:\.\d+)?/g)].map((m) =>
      Number(m[0])
    );
    if (allNumbers.length >= 1 && Number.isFinite(allNumbers[0])) {
      values.availableStock = String(allNumbers[0]);
      matchedFields.push('availableStock');
    }
    if (allNumbers.length >= 2 && Number.isFinite(allNumbers[1])) {
      extractedPrice = allNumbers[1];
    }
  }

  if (Number.isFinite(extractedPrice) && extractedPrice > 0) {
    values.pricePerUnit = String(extractedPrice);
    matchedFields.push('pricePerUnit');
  }

  // 4. Match crop name & category from multilingual dictionary
  let matchedCrop = null;
  for (const crop of CROP_DICTIONARY) {
    const found = crop.keywords.some((kw) => {
      if (/^[a-z\s]+$/i.test(kw)) {
        const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return new RegExp(`(?:^|[^a-z])${escaped}(?:$|[^a-z])`, 'i').test(lower);
      }
      return normalized.includes(kw);
    });
    if (found) {
      matchedCrop = crop;
      break;
    }
  }

  if (matchedCrop) {
    values.name = values.isOrganic
      ? `Organic ${matchedCrop.baseName}`
      : matchedCrop.baseName;
    values.category = matchedCrop.category;
    matchedFields.push('name', 'category');
  } else {
    // Clean residual phrase after removing numbers, units, price cues, and filler prepositions
    const cleanedName = normalized
      .replace(qtyUnitRegex, ' ')
      .replace(pricePrefixRegex, ' ')
      .replace(priceSuffixRegex, ' ')
      .replace(ORGANIC_REGEX, ' ')
      .replace(/\d+(?:\.\d+)?/g, ' ')
      .replace(
        /\b(?:at|for|per|rs|rupees|inr|rate|price|sell|selling|add|list|have|of|in|by|prati|bhav|kilo|kg|quintal|dozen)\b/gi,
        ' '
      )
      .replace(/(?:ના|ને|થી|માં|પર|પ્રતિ|ના ભાવે|का|के|की|में|पर|प्रति|के भाव)/g, ' ')
      .replace(/[^\p{L}\p{M}\s-]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (cleanedName.length >= 2) {
      const titled = cleanedName
        .split(' ')
        .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
        .join(' ');
      values.name = values.isOrganic ? `Organic ${titled}` : titled;
      matchedFields.push('name');
    }
  }

  return {
    values,
    matchedFields: [...new Set(matchedFields)],
    rawTranscript: transcript,
  };
}
