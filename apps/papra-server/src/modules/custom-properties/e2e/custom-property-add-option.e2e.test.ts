import type {
  CustomPropertyDefinition,
  CustomPropertySelectOption,
} from '../custom-properties.types';
import { describe, expect, test } from 'vitest';
import { createInMemoryDatabase } from '../../app/database/database.test-utils';
import { createServer } from '../../app/server';
import { createTestServerDependencies } from '../../app/server.test-utils';
import { overrideConfig } from '../../config/config.test-utils';
import { ORGANIZATION_ROLES } from '../../organizations/organizations.constants';

const USER_ID = 'usr_111111111111111111111111';
const OTHER_USER_ID = 'usr_999999999999999999999999';
const ORG_ID = 'org_222222222222222222222222';
const OTHER_ORG_ID = 'org_888888888888888888888888';

type DefinitionWithOptions = CustomPropertyDefinition & { options: CustomPropertySelectOption[] };

async function setupApp() {
  const { db } = await createInMemoryDatabase({
    users: [
      { id: USER_ID, email: 'user@example.com' },
      { id: OTHER_USER_ID, email: 'other@example.com' },
    ],
    organizations: [
      { id: ORG_ID, name: 'Org 1' },
      { id: OTHER_ORG_ID, name: 'Org 2' },
    ],
    organizationMembers: [
      { organizationId: ORG_ID, userId: USER_ID, role: ORGANIZATION_ROLES.OWNER },
      { organizationId: OTHER_ORG_ID, userId: OTHER_USER_ID, role: ORGANIZATION_ROLES.OWNER },
    ],
  });

  const { app } = createServer(
    createTestServerDependencies({ db, config: overrideConfig({ env: 'test' }) }),
  );

  const createProperty = async (body: Record<string, unknown>) => {
    const response = await app.request(
      `/api/organizations/${ORG_ID}/custom-properties`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
      { loggedInUserId: USER_ID },
    );

    const { propertyDefinition } = (await response.json()) as {
      propertyDefinition: CustomPropertyDefinition;
    };

    return { propertyDefinition };
  };

  const addOption = async ({
    propertyDefinitionId,
    name,
    organizationId = ORG_ID,
    userId = USER_ID,
  }: {
    propertyDefinitionId: string;
    name: unknown;
    organizationId?: string;
    userId?: string;
  }) =>
    app.request(
      `/api/organizations/${organizationId}/custom-properties/${propertyDefinitionId}/options`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      },
      { loggedInUserId: userId },
    );

  const getDefinition = async (propertyDefinitionId: string) => {
    const response = await app.request(
      `/api/organizations/${ORG_ID}/custom-properties/${propertyDefinitionId}`,
      { method: 'GET' },
      { loggedInUserId: USER_ID },
    );

    return (await response.json()) as { definition: DefinitionWithOptions };
  };

  return { app, createProperty, addOption, getDefinition };
}

describe('custom property add select option e2e', () => {
  test('an option can be added to a select property, after the existing options which are kept untouched', async () => {
    const { createProperty, addOption, getDefinition } = await setupApp();

    const { propertyDefinition } = await createProperty({
      name: 'Status',
      type: 'select',
      options: [{ name: 'Draft' }, { name: 'Final' }],
    });
    const { definition: before } = await getDefinition(propertyDefinition.id);

    const response = await addOption({
      propertyDefinitionId: propertyDefinition.id,
      name: ' Archived ',
    });

    expect(response.status).to.eql(201);
    const { option } = (await response.json()) as { option: CustomPropertySelectOption };
    expect(option).to.deep.include({ name: 'Archived', key: 'archived', displayOrder: 2 });

    const { definition: after } = await getDefinition(propertyDefinition.id);
    expect(after.options.map(({ name }) => name)).to.eql(['Draft', 'Final', 'Archived']);
    expect(after.options.slice(0, 2).map(({ id }) => id)).to.eql(
      before.options.map(({ id }) => id),
    );
  });

  test('works for multi-select properties', async () => {
    const { createProperty, addOption } = await setupApp();

    const { propertyDefinition } = await createProperty({
      name: 'Labels',
      type: 'multi_select',
      options: [{ name: 'Urgent' }],
    });

    const response = await addOption({
      propertyDefinitionId: propertyDefinition.id,
      name: 'Later',
    });

    expect(response.status).to.eql(201);
  });

  test('adding a name that matches an existing option returns that option instead of creating a duplicate', async () => {
    const { createProperty, addOption, getDefinition } = await setupApp();

    const { propertyDefinition } = await createProperty({
      name: 'Status',
      type: 'select',
      options: [{ name: 'In progress' }],
    });
    const { definition } = await getDefinition(propertyDefinition.id);

    const response = await addOption({
      propertyDefinitionId: propertyDefinition.id,
      name: 'in-progress',
    });

    expect(response.status).to.eql(200);
    const { option } = (await response.json()) as { option: CustomPropertySelectOption };
    expect(option.id).to.eql(definition.options[0]?.id);

    const { definition: after } = await getDefinition(propertyDefinition.id);
    expect(after.options).to.have.length(1);
  });

  test('options can only be added to select-like properties of the organization', async () => {
    const { createProperty, addOption } = await setupApp();

    const { propertyDefinition: textProperty } = await createProperty({
      name: 'Notes',
      type: 'text',
    });
    const textResponse = await addOption({ propertyDefinitionId: textProperty.id, name: 'Nope' });
    expect(textResponse.status).to.eql(400);
    expect(await textResponse.json()).to.deep.include({
      error: {
        code: 'custom_property_definition.options_not_supported',
        message: 'Options can only be added to select and multi-select properties.',
      },
    });

    const { propertyDefinition: selectProperty } = await createProperty({
      name: 'Status',
      type: 'select',
      options: [{ name: 'Draft' }],
    });

    expect((await addOption({ propertyDefinitionId: selectProperty.id, name: '' })).status).to.eql(
      400,
    );

    const otherOrgResponse = await addOption({
      propertyDefinitionId: selectProperty.id,
      name: 'Sneaky',
      organizationId: OTHER_ORG_ID,
      userId: OTHER_USER_ID,
    });
    expect(otherOrgResponse.status).to.eql(404);

    const nonMemberResponse = await addOption({
      propertyDefinitionId: selectProperty.id,
      name: 'Sneaky',
      userId: OTHER_USER_ID,
    });
    expect(nonMemberResponse.status).to.eql(403);
  });
});
