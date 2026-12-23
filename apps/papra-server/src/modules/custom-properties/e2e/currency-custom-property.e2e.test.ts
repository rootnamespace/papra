import type { DocumentCustomPropertyForApi } from '../custom-properties.models';
import type { CustomPropertyDefinition } from '../custom-properties.types';
import { describe, expect, test } from 'vitest';
import { createInMemoryDatabase } from '../../app/database/database.test-utils';
import { createServer } from '../../app/server';
import { createTestServerDependencies } from '../../app/server.test-utils';
import { overrideConfig } from '../../config/config.test-utils';
import { ORGANIZATION_ROLES } from '../../organizations/organizations.constants';

const USER_ID = 'usr_111111111111111111111111';
const ORG_ID = 'org_222222222222222222222222';
const DOC_ID = 'doc_333333333333333333333333';

async function setupApp() {
  const { db } = await createInMemoryDatabase({
    users: [{ id: USER_ID, email: 'user@example.com' }],
    organizations: [{ id: ORG_ID, name: 'Org 1' }],
    organizationMembers: [
      { organizationId: ORG_ID, userId: USER_ID, role: ORGANIZATION_ROLES.OWNER },
    ],
    documents: [
      {
        id: DOC_ID,
        organizationId: ORG_ID,
        name: 'invoice.txt',
        originalName: 'invoice.txt',
        mimeType: 'text/plain',
        originalStorageKey: 'org/originals/invoice.txt',
        originalSha256Hash: 'hash',
      },
    ],
  });

  const { app } = createServer(
    createTestServerDependencies({ db, config: overrideConfig({ env: 'test' }) }),
  );

  const createCurrencyProperty = async (body: Record<string, unknown>) =>
    app.request(
      `/api/organizations/${ORG_ID}/custom-properties`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Invoice Total', type: 'currency', ...body }),
      },
      { loggedInUserId: USER_ID },
    );

  return { db, app, createCurrencyProperty };
}

describe('currency custom property e2e', () => {
  test('a currency property definition stores its currency code in the definition config', async () => {
    const { createCurrencyProperty } = await setupApp();

    const response = await createCurrencyProperty({ currencyCode: 'EUR' });

    expect(response.status).to.eql(200);

    const { propertyDefinition } = (await response.json()) as {
      propertyDefinition: CustomPropertyDefinition;
    };

    expect(propertyDefinition).to.deep.include({
      type: 'currency',
      key: 'invoicetotal',
      config: { currencyCode: 'EUR' },
    });
  });

  test('a currency code is required and must be a valid ISO 4217 code', async () => {
    const { createCurrencyProperty } = await setupApp();

    expect((await createCurrencyProperty({})).status).to.eql(400);
    expect((await createCurrencyProperty({ currencyCode: 'NOPE' })).status).to.eql(400);
    expect((await createCurrencyProperty({ currencyCode: 'eur' })).status).to.eql(400);
  });

  test('the currency code can be updated', async () => {
    const { app, createCurrencyProperty } = await setupApp();

    const createResponse = await createCurrencyProperty({ currencyCode: 'EUR' });
    const { propertyDefinition } = (await createResponse.json()) as {
      propertyDefinition: CustomPropertyDefinition;
    };

    const updateResponse = await app.request(
      `/api/organizations/${ORG_ID}/custom-properties/${propertyDefinition.id}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Invoice Total', currencyCode: 'USD' }),
      },
      { loggedInUserId: USER_ID },
    );

    expect(updateResponse.status).to.eql(200);

    const { propertyDefinition: updated } = (await updateResponse.json()) as {
      propertyDefinition: CustomPropertyDefinition;
    };

    expect(updated.config).to.eql({ currencyCode: 'USD' });
  });

  test('an amount can be set on a document and is returned as a number', async () => {
    const { app, createCurrencyProperty } = await setupApp();

    const createResponse = await createCurrencyProperty({ currencyCode: 'EUR' });
    const { propertyDefinition } = (await createResponse.json()) as {
      propertyDefinition: CustomPropertyDefinition;
    };

    const valueUrl = `/api/organizations/${ORG_ID}/documents/${DOC_ID}/custom-properties/${propertyDefinition.id}`;

    const invalidResponse = await app.request(
      valueUrl,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ value: '12.50' }),
      },
      { loggedInUserId: USER_ID },
    );

    expect(invalidResponse.status).to.eql(400);

    const setResponse = await app.request(
      valueUrl,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ value: 1234.5 }),
      },
      { loggedInUserId: USER_ID },
    );

    expect(setResponse.status).to.eql(204);

    const getResponse = await app.request(
      `/api/organizations/${ORG_ID}/documents/${DOC_ID}`,
      { method: 'GET' },
      { loggedInUserId: USER_ID },
    );
    const { document } = (await getResponse.json()) as {
      document: { customProperties: DocumentCustomPropertyForApi[] };
    };

    expect(document.customProperties).to.eql([
      {
        key: 'invoicetotal',
        name: 'Invoice Total',
        type: 'currency',
        displayOrder: 0,
        value: 1234.5,
      },
    ]);
  });
});
