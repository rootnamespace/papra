import type { CustomPropertiesRepository } from '../custom-properties.repository';
import type { CustomPropertiesOptionsRepository } from './custom-properties-options.repository';
import { safely } from '@corentinth/chisels';
import { isUniqueConstraintError } from '../../shared/db/constraints.models';
import { createError } from '../../shared/errors/errors';
import { isNil } from '../../shared/utils';
import { CUSTOM_PROPERTY_TYPES } from '../custom-properties.constants';
import { generatePropertyKey } from '../custom-properties.repository.models';
import { createCustomPropertyDefinitionNotFoundError } from '../custom-properties.errors';
import {
  createCustomPropertyOptionsNotSupportedError,
  createCustomPropertySelectOptionNotFoundError,
} from './custom-properties-options.errors';

export async function ensureOptionExists({
  propertyDefinitionId,
  optionId,
  customPropertiesOptionsRepository,
}: {
  propertyDefinitionId: string;
  optionId: string;
  customPropertiesOptionsRepository: CustomPropertiesOptionsRepository;
}) {
  const { option } = await customPropertiesOptionsRepository.getSelectOption({
    optionId,
    propertyDefinitionId,
  });

  if (!option) {
    throw createCustomPropertySelectOptionNotFoundError();
  }
}

export async function ensureOptionsExist({
  propertyDefinitionId,
  optionIds,
  customPropertiesOptionsRepository,
}: {
  propertyDefinitionId: string;
  optionIds: string[];
  customPropertiesOptionsRepository: CustomPropertiesOptionsRepository;
}) {
  const { options } = await customPropertiesOptionsRepository.getSelectOptions({
    optionsIds: optionIds,
    propertyDefinitionId,
  });

  const existingOptionIds = new Set(options.map((option) => option.id));

  for (const optionId of optionIds) {
    if (!existingOptionIds.has(optionId)) {
      throw createCustomPropertySelectOptionNotFoundError();
    }
  }
}

const SELECT_LIKE_TYPES: string[] = [
  CUSTOM_PROPERTY_TYPES.SELECT,
  CUSTOM_PROPERTY_TYPES.MULTI_SELECT,
];

// Adds a single option, e.g. from the document view. An option with the same key (names are compared
// case and punctuation insensitively) is reused instead, so concurrent additions of the same name converge.
export async function addSelectOption({
  propertyDefinitionId,
  organizationId,
  name,
  customPropertiesRepository,
  customPropertiesOptionsRepository,
}: {
  propertyDefinitionId: string;
  organizationId: string;
  name: string;
  customPropertiesRepository: CustomPropertiesRepository;
  customPropertiesOptionsRepository: CustomPropertiesOptionsRepository;
}) {
  const { definition } = await customPropertiesRepository.getPropertyDefinitionById({
    propertyDefinitionId,
    organizationId,
  });

  if (!definition) {
    throw createCustomPropertyDefinitionNotFoundError();
  }

  if (!SELECT_LIKE_TYPES.includes(definition.type)) {
    throw createCustomPropertyOptionsNotSupportedError();
  }

  const key = generatePropertyKey({ name });
  const { option: existingOption } = await customPropertiesOptionsRepository.getSelectOptionByKey({
    key,
    propertyDefinitionId,
  });

  if (existingOption) {
    return { option: existingOption, isCreated: false };
  }

  const [result, error] = await safely(
    customPropertiesOptionsRepository.createSelectOption({ name, propertyDefinitionId }),
  );

  if (isUniqueConstraintError({ error })) {
    const { option } = await customPropertiesOptionsRepository.getSelectOptionByKey({
      key,
      propertyDefinitionId,
    });

    if (option) {
      return { option, isCreated: false };
    }
  }

  if (error) {
    throw error;
  }

  if (isNil(result.option)) {
    throw createError({
      message: 'Failed to create custom property select option',
      code: 'custom_property_select_option.create_failed',
      statusCode: 500,
      isInternal: true,
    });
  }

  return { option: result.option, isCreated: true };
}
