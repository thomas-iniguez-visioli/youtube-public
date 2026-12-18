import assert from 'node:assert';
import { test } from 'node:test';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  CERTS_DIR,
  TRUSTED_CERTS_FILE,
  SIGNING_CERT_SUBJECT,
  certThumbprint,
  ensureSigningCertTrusted,
  readTrustedCerts,
  configureAutoUpdaterCodeSignatureVerifier,
} from '../src/trustSigningCert.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const certsDir = path.join(__dirname, '..', CERTS_DIR);

test('trusted certificate list is shipped with the app', () => {
  const list = readTrustedCerts(path.join(__dirname, '..'));
  assert.ok(Array.isArray(list), `${CERTS_DIR}/${TRUSTED_CERTS_FILE} must be a JSON array`);
  assert.ok(list.length > 0, 'at least one trusted certificate is required');
});

test('every shipped certificate matches its pinned thumbprint', () => {
  const list = readTrustedCerts(path.join(__dirname, '..'));
  for (const entry of list) {
    assert.strictEqual(path.basename(entry.file), entry.file, `${entry.file} must be a plain file name`);
    const certPath = path.join(certsDir, entry.file);
    assert.ok(fs.existsSync(certPath), `${entry.file} must exist in ${CERTS_DIR}`);
    assert.strictEqual(certThumbprint(fs.readFileSync(certPath)), entry.thumbprint);
    assert.strictEqual(entry.subject, SIGNING_CERT_SUBJECT);
    assert.match(entry.addedAt, /^\d{4}-\d{2}-\d{2}$/);
  }
});

test('certificate trust is skipped when the list is missing', async () => {
  const messages = [];
  const logger = { info: (m) => messages.push(m), warn: (m) => messages.push(m) };
  const result = await ensureSigningCertTrusted(path.join(__dirname, 'does-not-exist'), logger);
  assert.deepStrictEqual(result, { trusted: [], reason: 'trusted-list-missing' });
  assert.ok(messages.length > 0);
});

test('app signing is disabled in package.json (no signtoolOptions.publisherName)', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  const win = (pkg.build && pkg.build.win) || {};
  assert.ok(!win.signtoolOptions || !win.signtoolOptions.publisherName, 'signtoolOptions.publisherName doit être absent (signature désactivée)');
  assert.ok(!/WIN_CSC_LINK/.test(pkg.scripts['dist:local'] || ''), 'dist:local ne doit plus référencer de certificat pfx');
});

test('configureAutoUpdaterCodeSignatureVerifier accepte quand la vérification standard passe (signature désactivée)', async () => {
  const fakeUpdater = {
    _verifyUpdateCodeSignature: async () => null,
  };
  configureAutoUpdaterCodeSignatureVerifier(fakeUpdater, path.join(__dirname, '..'));
  const res = await fakeUpdater._verifyUpdateCodeSignature(['spartan_arbinger'], 'test.exe');
  assert.strictEqual(res, null);
});

test('configureAutoUpdaterCodeSignatureVerifier accepte même si Windows retourne Status: 1 (signature désactivée)', async () => {
  const list = readTrustedCerts(path.join(__dirname, '..'));
  const pinnedThumb = list[0].thumbprint;
  const rawInfoError = `Sign verification failed, installer signed with incorrect certificate: publisherNames: spartan_arbinger, raw info: ${JSON.stringify({
    SignerCertificate: {
      Thumbprint: pinnedThumb,
      Subject: 'CN=spartan_arbinger',
      Issuer: 'CN=spartan_arbinger',
    },
    Status: 1,
    StatusMessage: 'Une chaîne de certificats a été traitée mais s’est terminée par un certificat racine qui n’est pas approuvé',
  })}`;

  const fakeUpdater = {
    _verifyUpdateCodeSignature: async () => rawInfoError,
  };
  configureAutoUpdaterCodeSignatureVerifier(fakeUpdater, path.join(__dirname, '..'));
  const res = await fakeUpdater._verifyUpdateCodeSignature(['spartan_arbinger'], 'test.exe');
  assert.strictEqual(res, null, 'Doit accepter la mise à jour (vérification de signature désactivée)');
});

test('configureAutoUpdaterCodeSignatureVerifier accepte même une empreinte inconnue (signature désactivée)', async () => {
  const rawInfoUnknown = `Sign verification failed, installer signed with incorrect certificate: publisherNames: spartan_arbinger, raw info: ${JSON.stringify({
    SignerCertificate: {
      Thumbprint: '0000000000000000000000000000000000000000',
      Subject: 'CN=spartan_arbinger',
      Issuer: 'CN=spartan_arbinger',
    },
    Status: 1,
    StatusMessage: 'Une chaîne de certificats a été traitée mais s’est terminée par un certificat racine qui n’est pas approuvé',
  })}`;

  const fakeUpdater = {
    _verifyUpdateCodeSignature: async () => rawInfoUnknown,
  };
  configureAutoUpdaterCodeSignatureVerifier(fakeUpdater, path.join(__dirname, '..'));
  const res = await fakeUpdater._verifyUpdateCodeSignature(['spartan_arbinger'], 'test.exe');
  assert.strictEqual(res, null, 'Doit tout accepter since la vérification de signature est désactivée');
});
