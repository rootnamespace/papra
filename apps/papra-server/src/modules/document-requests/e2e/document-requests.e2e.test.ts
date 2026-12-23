import type { Document } from '../../documents/documents.types';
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
const TAG_ID = 'tag_333333333333333333333333';
const OTHER_ORG_TAG_ID = 'tag_777777777777777777777777';

type ApiDocumentRequest = {
  id: string;
  token: string;
  url: string;
  title: string;
  description: string | null;
  isPasswordProtected: boolean;
  isEnabled: boolean;
  maxUploads: number | null;
  uploadsCount: number;
  tagIds: string[];
  passwordHash?: unknown;
};

async function setupApp() {
  const { db } = await createInMemoryDatabase({
    users: [
      { id: USER_ID, email: 'user@example.com' },
      { id: OTHER_USER_ID, email: 'other@example.com' },
    ],
    organizations: [
      { id: ORG_ID, name: 'Acme' },
      { id: OTHER_ORG_ID, name: 'Other org' },
    ],
    organizationMembers: [
      { organizationId: ORG_ID, userId: USER_ID, role: ORGANIZATION_ROLES.OWNER },
      { organizationId: OTHER_ORG_ID, userId: OTHER_USER_ID, role: ORGANIZATION_ROLES.OWNER },
    ],
    tags: [
      { id: TAG_ID, organizationId: ORG_ID, name: 'From clients', color: '#000000' },
      { id: OTHER_ORG_TAG_ID, organizationId: OTHER_ORG_ID, name: 'Secret', color: '#000000' },
    ],
  });

  const { app } = createServer(
    createTestServerDependencies({
      db,
      config: overrideConfig({ env: 'test', documentsStorage: { driver: 'in-memory' } }),
    }),
  );

  const createRequest = async (body: Record<string, unknown>, userId = USER_ID) => {
    const response = await app.request(
      `/api/organizations/${ORG_ID}/document-requests`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
      { loggedInUserId: userId },
    );

    return {
      response,
      ...((await response.clone().json()) as { documentRequest: ApiDocumentRequest }),
    };
  };

  const updateRequest = async (documentRequestId: string, body: Record<string, unknown>) =>
    app.request(
      `/api/organizations/${ORG_ID}/document-requests/${documentRequestId}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
      { loggedInUserId: USER_ID },
    );

  const upload = async ({
    token,
    content = 'this is an invoice',
    fileName = 'invoice.txt',
    accessToken,
    fields = {},
  }: {
    token: string;
    content?: string;
    fileName?: string;
    accessToken?: string;
    fields?: Record<string, string>;
  }) => {
    const formData = new FormData();

    for (const [name, value] of Object.entries(fields)) {
      formData.append(name, value);
    }

    formData.append('file', new File([content], fileName, { type: 'text/plain' }));
    const body = new Response(formData);

    return app.request(`/api/document-requests/${token}/upload`, {
      method: 'POST',
      headers: {
        ...Object.fromEntries(body.headers.entries()),
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: await body.arrayBuffer(),
    });
  };

  const getOrganizationDocuments = async () => {
    const response = await app.request(
      `/api/organizations/${ORG_ID}/documents`,
      { method: 'GET' },
      { loggedInUserId: USER_ID },
    );

    const { documents } = (await response.json()) as {
      documents: (Document & { tags: { id: string }[] })[];
    };

    return { documents };
  };

  return { app, db, createRequest, updateRequest, upload, getOrganizationDocuments };
}

describe('document requests e2e', () => {
  test('a member can create a request link and anyone with the link can upload a document to the organization', async () => {
    const { app, createRequest, upload, getOrganizationDocuments } = await setupApp();

    const { response, documentRequest } = await createRequest({
      title: 'Tax documents 2026',
      description: 'Please upload your W-2 and 1099 forms.',
      tagIds: [TAG_ID],
    });

    expect(response.status).to.eql(201);
    expect(documentRequest).to.deep.include({
      title: 'Tax documents 2026',
      description: 'Please upload your W-2 and 1099 forms.',
      isPasswordProtected: false,
      isEnabled: true,
      uploadsCount: 0,
      tagIds: [TAG_ID],
    });
    expect(documentRequest.passwordHash).to.eql(undefined);
    expect(documentRequest.url).to.match(/\/request\/[a-z0-9]{64}$/i);

    const publicResponse = await app.request(`/api/document-requests/${documentRequest.token}`);

    expect(publicResponse.status).to.eql(200);
    expect(await publicResponse.json()).to.eql({
      documentRequest: {
        title: 'Tax documents 2026',
        description: 'Please upload your W-2 and 1099 forms.',
        organizationName: 'Acme',
        maxFileSize: 25 * 1024 * 1024,
      },
    });

    const uploadResponse = await upload({
      token: documentRequest.token,
      fields: { uploaderName: 'Jane Doe', message: 'Here is my W-2.' },
    });

    expect(uploadResponse.status).to.eql(204);

    const { documents } = await getOrganizationDocuments();

    expect(documents).to.have.length(1);
    expect(documents[0]?.name).to.eql('invoice.txt');
    expect(documents[0]?.notes).to.eql(
      'Uploaded by Jane Doe through the document request "Tax documents 2026".\n\nHere is my W-2.',
    );
    expect(documents[0]?.tags.map(({ id }) => id)).to.eql([TAG_ID]);

    const listResponse = await app.request(
      `/api/organizations/${ORG_ID}/document-requests`,
      { method: 'GET' },
      { loggedInUserId: USER_ID },
    );
    const { documentRequests } = (await listResponse.json()) as {
      documentRequests: ApiDocumentRequest[];
    };

    expect(documentRequests).to.have.length(1);
    expect(documentRequests[0]?.uploadsCount).to.eql(1);
  });

  test('without uploader details, the notes only mention the request', async () => {
    const { createRequest, upload, getOrganizationDocuments } = await setupApp();

    const { documentRequest } = await createRequest({ title: 'Receipts' });
    await upload({ token: documentRequest.token, fields: { uploaderName: '  ', message: '' } });

    const { documents } = await getOrganizationDocuments();

    expect(documents[0]?.notes).to.eql('Uploaded through the document request "Receipts".');
  });

  test('a password protected request requires a verified access token to view and upload', async () => {
    const { app, createRequest, upload, getOrganizationDocuments } = await setupApp();

    const { documentRequest } = await createRequest({ title: 'Contracts', password: 'hunter2' });

    expect(documentRequest.isPasswordProtected).to.eql(true);

    expect((await app.request(`/api/document-requests/${documentRequest.token}`)).status).to.eql(
      401,
    );
    expect((await upload({ token: documentRequest.token })).status).to.eql(401);

    const verify = async (password: string) =>
      app.request(`/api/document-requests/${documentRequest.token}/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });

    expect((await verify('wrong')).status).to.eql(401);

    const verifyResponse = await verify('hunter2');
    expect(verifyResponse.status).to.eql(200);
    const { accessToken } = (await verifyResponse.json()) as { accessToken: string };

    const publicResponse = await app.request(`/api/document-requests/${documentRequest.token}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    expect(publicResponse.status).to.eql(200);

    expect((await upload({ token: documentRequest.token, accessToken })).status).to.eql(204);
    expect((await getOrganizationDocuments()).documents).to.have.length(1);
  });

  test('a request stops accepting uploads once its max number of files is reached', async () => {
    const { app, createRequest, upload, getOrganizationDocuments } = await setupApp();

    const { documentRequest } = await createRequest({ title: 'One file', maxUploads: 1 });

    expect((await upload({ token: documentRequest.token, content: 'first' })).status).to.eql(204);

    const secondUpload = await upload({ token: documentRequest.token, content: 'second' });
    expect(secondUpload.status).to.eql(410);
    expect(await secondUpload.json()).to.deep.include({
      error: {
        code: 'document_request.upload_limit_reached',
        message: 'This document request has reached its maximum number of uploads.',
      },
    });

    expect((await app.request(`/api/document-requests/${documentRequest.token}`)).status).to.eql(
      410,
    );
    expect((await getOrganizationDocuments()).documents).to.have.length(1);
  });

  test('uploading a file the organization already has succeeds without revealing it or using an upload slot', async () => {
    const { app, createRequest, upload, getOrganizationDocuments } = await setupApp();

    const { documentRequest } = await createRequest({ title: 'Invoices', maxUploads: 2 });

    expect((await upload({ token: documentRequest.token })).status).to.eql(204);
    expect(
      (await upload({ token: documentRequest.token, fields: { uploaderName: 'Mallory' } })).status,
    ).to.eql(204);

    const { documents } = await getOrganizationDocuments();
    expect(documents).to.have.length(1);
    expect(documents[0]?.notes).to.eql('Uploaded through the document request "Invoices".');

    const listResponse = await app.request(
      `/api/organizations/${ORG_ID}/document-requests`,
      { method: 'GET' },
      { loggedInUserId: USER_ID },
    );
    const { documentRequests } = (await listResponse.json()) as {
      documentRequests: ApiDocumentRequest[];
    };

    expect(documentRequests[0]?.uploadsCount).to.eql(1);
  });

  test('disabled, expired and unknown request links do not accept uploads', async () => {
    const { app, createRequest, updateRequest, upload } = await setupApp();

    const { documentRequest } = await createRequest({ title: 'Disabled soon' });
    expect((await updateRequest(documentRequest.id, { isEnabled: false })).status).to.eql(200);
    expect((await upload({ token: documentRequest.token })).status).to.eql(410);

    const { documentRequest: expiredRequest } = await createRequest({
      title: 'Expired',
      expiresAt: new Date('2020-01-01').toISOString(),
    });
    expect((await upload({ token: expiredRequest.token })).status).to.eql(410);

    const unknownToken = 'a'.repeat(64);
    expect((await app.request(`/api/document-requests/${unknownToken}`)).status).to.eql(404);
    expect((await upload({ token: unknownToken })).status).to.eql(404);
  });

  test('a request can be updated, including its tags, and deleted', async () => {
    const { app, createRequest, updateRequest } = await setupApp();

    const { documentRequest } = await createRequest({ title: 'Draft', tagIds: [TAG_ID] });

    const updateResponse = await updateRequest(documentRequest.id, {
      title: 'Final',
      description: null,
      maxUploads: 5,
      tagIds: [],
    });

    expect(updateResponse.status).to.eql(200);
    const { documentRequest: updated } = (await updateResponse.json()) as {
      documentRequest: ApiDocumentRequest;
    };
    expect(updated).to.deep.include({ title: 'Final', maxUploads: 5, tagIds: [] });

    const deleteResponse = await app.request(
      `/api/organizations/${ORG_ID}/document-requests/${documentRequest.id}`,
      { method: 'DELETE' },
      { loggedInUserId: USER_ID },
    );
    expect(deleteResponse.status).to.eql(204);

    expect((await app.request(`/api/document-requests/${documentRequest.token}`)).status).to.eql(
      404,
    );
  });

  test('requests are isolated per organization', async () => {
    const { app, createRequest, updateRequest } = await setupApp();

    const { response: crossOrgTagResponse } = await createRequest({
      title: 'Sneaky',
      tagIds: [OTHER_ORG_TAG_ID],
    });
    expect(crossOrgTagResponse.status).to.eql(404);

    const { documentRequest } = await createRequest({ title: 'Ours' });
    expect((await updateRequest(documentRequest.id, { tagIds: [OTHER_ORG_TAG_ID] })).status).to.eql(
      404,
    );

    const { response: nonMemberResponse } = await createRequest({ title: 'Nope' }, OTHER_USER_ID);
    expect(nonMemberResponse.status).to.eql(403);

    const otherOrgUpdate = await app.request(
      `/api/organizations/${OTHER_ORG_ID}/document-requests/${documentRequest.id}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isEnabled: false }),
      },
      { loggedInUserId: OTHER_USER_ID },
    );
    expect(otherOrgUpdate.status).to.eql(404);
  });
});
