const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { connectDB, disconnectDB } = require('../database/db');
const { createApp } = require('../server');
const { populate } = require('../database/seed');
const { ResourceVersion } = require('../model');

test('returned drafts keep their ID, archive feedback and require fresh approvals', async t => {
  const name = 'nexus_test_' + randomUUID();
  const db = await connectDB('mongodb://127.0.0.1:27017/' + name);
  const server = createApp().listen(0, '127.0.0.1');
  t.after(async () => {
    server.close();
    if (db.name === name) await db.dropDatabase();
    await disconnectDB();
  });
  await populate();
  const url = 'http://127.0.0.1:' + server.address().port + '/api/knowledge/versions';
  const call = async (actor, path, body, expected = 200) => {
    const response = await fetch(url + path, {
      method: body ? 'POST' : 'GET',
      body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json', 'x-person-id': actor },
    });
    const data = await response.json();
    assert.equal(response.status, expected, JSON.stringify(data.error));
    return data.version || data;
  };
  const author = 'P-1004', reviewer = 'P-1005', steward = 'P-1003';
  const original = { title: 'Reporting', content: 'First', applicability: 'K-12' };
  const legacy = await call(author, '', original, 201);
  await ResourceVersion.collection.updateOne({ versionId: legacy.versionId }, { $unset: { previousSubmissions: 1 } });
  const legacyPath = '/' + legacy.versionId;
  const requested = await call(reviewer, legacyPath + '/reviews', {
    reviewedVersionId: legacy.versionId, outcome: 'CHANGES_REQUESTED', round: 0, notes: 'Add readings',
  }, 201);
  assert.equal(requested.status, 'CHANGES_REQUESTED');
  const resubmitted = await call(author, legacyPath + '/submit', {
    ...original, revision: requested.__v, content: 'Added readings',
  });
  assert.equal(resubmitted.previousSubmissions[0].reviews[0].notes, 'Add readings');
  const old = await call(author, '', original, 201);
  const oldPath = '/' + old.versionId;
  await call(reviewer, oldPath + '/reviews', { reviewedVersionId: old.versionId, outcome: 'REJECTED' }, 201);
  await ResourceVersion.collection.updateOne({ versionId: old.versionId }, {
    $set: { status: 'IN_REVIEW' },
    $push: { statusHistory: { status: 'IN_REVIEW', at: new Date(), by: author } },
  });
  const again = await call(reviewer, oldPath);
  assert.equal(again.reviews.length, 0);
  assert.equal(again.previousSubmissions[0].reviews[0].outcome, 'REJECTED');
  await call(reviewer, oldPath + '/reviews', { reviewedVersionId: old.versionId, outcome: 'REJECTED', round: 1 }, 201);
  const filtered = await call(author, '?status=REJECTED');
  assert.ok(filtered.results.some(row => row.versionId === old.versionId));
  const v = await call(author, '', { ...original, requiredApprovals: 2 }, 201);
  const path = '/' + v.versionId;
  const review = (who, outcome, round, expected = 201) => call(who, path + '/reviews', {
    reviewedVersionId: v.versionId, round, outcome, notes: 'Check the readings',
  }, expected);
  await review(steward, 'APPROVED', 0);
  const rejected = await review(reviewer, 'REJECTED', 0);
  assert.equal(rejected.status, 'REJECTED');
  const changes = { ...original, revision: rejected.__v, content: 'Corrected' };
  await call(steward, path + '/draft', changes, 403);
  const draft = await call(author, path + '/draft', changes);
  assert.equal(draft.status, 'DRAFT');
  assert.equal(draft.approvals, 0);
  assert.equal(draft.previousSubmissions[0].content, 'First');
  assert.equal(draft.previousSubmissions[0].reviews[1].notes, 'Check the readings');
  await call(author, path + '/submit', changes, 409);
  await call(author, path + '/submit', { ...changes, revision: draft.__v });
  await review(reviewer, 'APPROVED', 0, 409);
  const returned = await review(reviewer, 'CHANGES_REQUESTED', 1);
  assert.equal(returned.status, 'CHANGES_REQUESTED');
  await call(author, path + '/submit', { ...changes, revision: returned.__v, content: 'Final' });
  assert.equal((await review(reviewer, 'APPROVED', 2)).status, 'IN_REVIEW');
  const approved = await review(steward, 'APPROVED', 2);
  assert.equal(approved.status, 'APPROVED');
  assert.equal(approved.content, 'Final');
  assert.equal(approved.versionId, v.versionId);
  assert.equal(await ResourceVersion.countDocuments({ resourceId: v.resourceId }), 1);
  await call(author, path + '/draft', { ...changes, revision: approved.__v }, 409);
});
