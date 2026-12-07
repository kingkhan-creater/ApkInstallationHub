import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const blueprint = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8')
) as {
  entities: Record<string, { required?: string[]; properties: Record<string, unknown> }>;
  firestore: Record<string, unknown>;
};

const rulesText = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');

describe('Firestore Security Rules & Blueprint Invariants', () => {
  it('enforces global default-deny catch-all and strict ID validation', () => {
    expect(rulesText).toContain('match /{document=**}');
    expect(rulesText).toContain('allow read, write: if false;');
    expect(rulesText).toContain('function isValidId(id)');
    expect(rulesText).toContain("id.matches('^[a-zA-Z0-9_\\\\-]+$')");
  });

  it('requires verified emails and isolates user PII and historical SHA-256 checksums', () => {
    expect(rulesText).toContain('request.auth.token.email_verified == true');
    expect(rulesText).toContain('allow get: if isValidId(uid) && (isOwner(uid) || isAdmin());');
    expect(rulesText).toContain("existing().apkFileSha256 == '' || incoming().apkFileSha256 == existing().apkFileSha256");
  });

  it('keeps firebase-blueprint entities synchronized with firestore.rules validation helpers', () => {
    const requiredEntities = [
      'UserProfile',
      'AdminGrant',
      'DeveloperProfile',
      'Category',
      'AppListing',
      'ReleaseRecord',
      'AppMediaRecord',
      'ApkAssetRecord',
      'ReportRecord',
      'DownloadEvent',
      'PlatformSettings',
      'AuditLog',
    ];
    for (const entityName of requiredEntities) {
      expect(blueprint.entities[entityName]).toBeDefined();
    }
    expect(rulesText).toContain('match /media/{mediaId}');
    expect(rulesText).toContain('function isValidImageRef(val, maxLen)');
    expect(rulesText).toContain('showOnHome');
    expect(rulesText).toContain('showRepoPublicly');
    expect(rulesText).toContain('sourceType');
    expect(rulesText).toContain('showFDroidCatalog');
    expect(blueprint.entities.PlatformSettings.properties.showFDroidCatalog).toBeDefined();
    expect(Object.keys(blueprint.firestore).length).toBeGreaterThanOrEqual(12);
  });
});
