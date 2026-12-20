import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeSpokenDigits,
  parseVoiceListingTranscript,
} from '../../client/src/utils/voiceListingParser.js';

describe('Feature 1 Unit Tests: Multilingual Voice Transcript Parser', () => {
  it('normalizes Gujarati and Devanagari digits cleanly', () => {
    assert.equal(normalizeSpokenDigits('૫૦ કિલો ૩૦ રૂપિયા'), '50 કિલો 30 રૂપિયા');
    assert.equal(normalizeSpokenDigits('७५ किलो २५ रुपये'), '75 किलो 25 रुपये');
  });

  it('parses standard English voice listing phrase', () => {
    const res = parseVoiceListingTranscript('50 kg tomato at 30 rupees');
    assert.equal(res.values.availableStock, '50');
    assert.equal(res.values.unit, 'kg');
    assert.equal(res.values.pricePerUnit, '30');
    assert.equal(res.values.name, 'Tomatoes');
    assert.equal(res.values.category, 'vegetables');
  });

  it('parses organic flag, quintals, and high prices', () => {
    const res = parseVoiceListingTranscript('12 quintal organic wheat at 2450 rs');
    assert.equal(res.values.availableStock, '12');
    assert.equal(res.values.unit, 'quintal');
    assert.equal(res.values.pricePerUnit, '2450');
    assert.equal(res.values.isOrganic, true);
    assert.equal(res.values.name, 'Organic Wheat');
    assert.equal(res.values.category, 'grains');
  });

  it('parses Gujarati script & numerals accurately', () => {
    const res = parseVoiceListingTranscript('૫૦ કિલો ટામેટા ૩૫ રૂપિયા');
    assert.equal(res.values.availableStock, '50');
    assert.equal(res.values.unit, 'kg');
    assert.equal(res.values.pricePerUnit, '35');
    assert.equal(res.values.name, 'Tomatoes');
    assert.equal(res.values.category, 'vegetables');
  });

  it('parses Hindi script, dozens, and fruit crops accurately', () => {
    const res = parseVoiceListingTranscript('२० दर्जन आम ४८० रुपये');
    assert.equal(res.values.availableStock, '20');
    assert.equal(res.values.unit, 'dozen');
    assert.equal(res.values.pricePerUnit, '480');
    assert.equal(res.values.name, 'Mangoes');
    assert.equal(res.values.category, 'fruits');
  });

  it('preserves Indic combining vowel signs for unlisted fallback produce names', () => {
    const res = parseVoiceListingTranscript('25 kg ફ્લાવર 40 rupees');
    assert.equal(res.values.availableStock, '25');
    assert.equal(res.values.unit, 'kg');
    assert.equal(res.values.pricePerUnit, '40');
    assert.equal(res.values.name, 'ફ્લાવર');
  });

  it('handles empty or non-matching noise safely', () => {
    const emptyRes = parseVoiceListingTranscript('   ');
    assert.deepEqual(emptyRes.matchedFields, []);
    assert.deepEqual(emptyRes.values, {});
  });
});
