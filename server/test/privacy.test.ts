import { env, exports } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';

import { accountDeletionPage, privacyPolicy } from '../src/privacy';

const worker = (exports as unknown as { default: Fetcher }).default;

describe('the privacy policy', () => {
  it('is a public HTML page that explains deletion', async () => {
    const response = await worker.fetch('https://api.test/privacy');
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toContain('text/html');
    const page = await response.text();
    expect(page).toContain('Brain Brawlers privacy policy');
    expect(page).toContain('Delete account');
  });

  it('shows the configured developer and contact, escaped', () => {
    const page = privacyPolicy({ ...env, PRIVACY_DEVELOPER: 'Ideaverse <Games>', PRIVACY_CONTACT: 'privacy@example.com' });
    expect(page).toContain('Ideaverse &#60;Games&#62;');
    expect(page).toContain('mailto:privacy@example.com');
    expect(privacyPolicy({ ...env, PRIVACY_CONTACT: undefined })).toContain('the contact email on the app’s store page');
  });

  it('has a public account-deletion page for Google Play: in the game, or by email', async () => {
    const response = await worker.fetch('https://api.test/delete-account');
    expect(response.status).toBe(200);
    const page = await response.text();
    expect(page).toContain('Delete your Brain Brawlers account');
    expect(page).toContain('Delete permanently');
    expect(accountDeletionPage({ ...env, PRIVACY_CONTACT: 'privacy@example.com' })).toContain('mailto:privacy@example.com?subject=Delete');
  });
});
