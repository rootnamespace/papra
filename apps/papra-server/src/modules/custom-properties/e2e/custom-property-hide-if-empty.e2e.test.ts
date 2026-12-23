import type { CustomPropertyDefinition } from '../custom-properties.types';
import { describe, expect, test } from 'vitest';
import { createInMemoryDatabase } from '../../app/database/database.test-utils';
import { createServer } from '../../app/server';
import { createTestServerDependencies } from '../../app/server.test-utils';
import { overrideConfig } from '../../config/config.test-utils';
import { ORGANIZATION_ROLES } from '../../organizations/organizations.constants';

const USER_ID = 'usr_111111111111111111111111';
const ORG_ID = 'org_222222222222222222222222';

async function setupApp() {
  const { db } = await createInMemoryDatabase({
    users: [{ id: USER_ID, email: 'user@example.com' }],
    organizations: [{ id: ORG_ID, name: 'Org 1' }],
    organizationMembers: [
      { organizationId: ORG_ID, userId: USER_ID, role: ORGANIZATION_ROLES.OWNER },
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
        body: JSON.stringify({ name: 'Invoice Number', type: 'text', ...body }),
      },
      { loggedInUserId: USER_ID },
    );

    return {
      response,
      ...((await response.json()) as { propertyDefinition: CustomPropertyDefinition }),
    };
  };

  return { app, createProperty };
}

describe('custom property hide if empty e2e', () => {
  test('property definitions are not hidden when empty by default', async () => {
    const { createProperty } = await setupApp();

    const { propertyDefinition } = await createProperty({});

    expect(propertyDefinition.hideIfEmpty).to.eql(false);
  });

  test('hide if empty can be enabled on creation and toggled on update', async () => {
    const { app, createProperty } = await setupApp();

    const { propertyDefinition } = await createProperty({ hideIfEmpty: true });

    expect(propertyDefinition.hideIfEmpty).to.eql(true);

    const updateResponse = await app.request(
      `/api/organizations/${ORG_ID}/custom-properties/${propertyDefinition.id}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hideIfEmpty: false }),
      },
      { loggedInUserId: USER_ID },
    );

    expect(updateResponse.status).to.eql(200);

    const { propertyDefinition: updated } = (await updateResponse.json()) as {
      propertyDefinition: CustomPropertyDefinition;
    };

    expect(updated.hideIfEmpty).to.eql(false);
  });

  test('hide if empty must be a boolean', async () => {
    const { createProperty } = await setupApp();

    const { response } = await createProperty({ hideIfEmpty: 'yes' });

    expect(response.status).to.eql(400);
  });
});
