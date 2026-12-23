import * as v from 'valibot';
import { defineCustomPropertyType, ensureRow } from '../custom-property-definition.models';

// ISO 4217 codes supported by the runtime, e.g. 'EUR', 'USD'
export const currencyCodeSchema = v.picklist(Intl.supportedValuesOf('currency'));

export const currencyCustomPropertyDefinition = defineCustomPropertyType({
  typeName: 'currency',

  definition: {
    createExtraSchema: v.object({
      currencyCode: currencyCodeSchema,
    }),

    buildCreateConfig: ({ apiInput: { currencyCode } }) => ({ currencyCode }),

    updateExtraSchema: v.object({
      currencyCode: v.optional(currencyCodeSchema),
    }),

    buildUpdateConfig: ({ apiInput: { currencyCode }, existingConfig }) =>
      currencyCode ? { ...existingConfig, currencyCode } : undefined,
  },

  value: {
    inputSchema: v.pipe(v.number(), v.finite()),

    toDb: ({ value }) => ({ numberValue: value }),

    fromDb: ensureRow(({ row }) => row.value.numberValue),
  },
});
