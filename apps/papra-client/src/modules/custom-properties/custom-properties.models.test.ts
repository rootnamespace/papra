import { describe, expect, test } from 'vitest';
import { isEmptyPropertyValue } from './custom-properties.models';

describe('custom-properties models', () => {
  describe('isEmptyPropertyValue', () => {
    test('null, undefined, empty strings and empty arrays are considered empty', () => {
      expect(isEmptyPropertyValue(null)).to.eql(true);
      expect(isEmptyPropertyValue(undefined)).to.eql(true);
      expect(isEmptyPropertyValue('')).to.eql(true);
      expect(isEmptyPropertyValue([])).to.eql(true);
    });

    test('falsy but set values like false and 0 are not considered empty', () => {
      expect(isEmptyPropertyValue(false)).to.eql(false);
      expect(isEmptyPropertyValue(0)).to.eql(false);
      expect(isEmptyPropertyValue('INV-001')).to.eql(false);
      expect(isEmptyPropertyValue([{ optionId: 'opt_1', name: 'A' }])).to.eql(false);
    });
  });
});
