import { describe, expect, it } from 'vitest';
import { renderVerificationEmail } from '../../src/modules/auth/emails/verification-email.js';

const base = {
    name: 'Sara Ali',
    email: 'sara.ali@example.com',
    verifyUrl: 'https://app.example.com/verify-email?token=abc123',
    ttlMinutes: 60,
};

describe('renderVerificationEmail', () => {
    it('renders the subject, HTML and plain-text parts without merge placeholders', () => {
        const { subject, html, text } = renderVerificationEmail(base);

        expect(subject).toBe('Verify your email for ERP System');
        expect(html).toContain('Hi Sara,');
        expect(html).toContain('sara.ali@example.com');
        expect(html).toContain('This link works once and expires in 60 minutes.');
        expect(html).toContain(base.verifyUrl);
        expect(text).toContain('Hi Sara,');
        expect(text).toContain(base.verifyUrl);
        expect(text).toContain('This link works once and expires in 60 minutes.');
        expect(html).not.toContain('{{');
        expect(text).not.toContain('{{');
    });

    it('includes the inbox preheader, dark-mode declarations and the single primary action', () => {
        const { html } = renderVerificationEmail(base);

        expect(html).toContain('Confirm this address to finish setting up your ERP System account.');
        expect(html).toContain('<meta name="color-scheme" content="light dark">');
        expect(html).toContain('@media (prefers-color-scheme: dark)');
        expect(html).toContain('Confirm email address</a>');
        expect(html).toContain('Button not working? Paste this link into your browser.');
    });

    it('escapes every user-controlled merge value', () => {
        const { html, text } = renderVerificationEmail({
            ...base,
            name: '<img src=x onerror=alert(1)>',
            email: 'sara"@example.com',
            brandName: 'Acme & Sons',
            supportEmail: 'help@example.com',
            companyAddress: '<script>alert(1)</script>',
        });

        expect(html).not.toContain('<img');
        expect(html).toContain('&lt;img');
        expect(html).toContain('sara&quot;@example.com');
        expect(html).toContain('Acme &amp; Sons');
        expect(html).not.toContain('<script>alert(1)</script>');
        expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
        // The plain-text part is not HTML, so it keeps the original characters.
        expect(text).toContain('sara"@example.com');
    });

    it('falls back to "there" when the recipient has no name', () => {
        const { html, text } = renderVerificationEmail({ ...base, name: '   ' });

        expect(html).toContain('Hi there,');
        expect(text).toContain('Hi there,');
    });

    it('uses the first token of a full name for the greeting', () => {
        const { html } = renderVerificationEmail({ ...base, name: '  Sara  Ali  ' });

        expect(html).toContain('Hi Sara,');
        expect(html).not.toContain('Hi Sara Ali,');
    });

    it('uses the configured brand mark, suffix and support identity', () => {
        const { subject, html } = renderVerificationEmail({
            ...base,
            brandName: 'Harbor',
            brandMark: 'H',
            brandSuffix: 'ERP',
            supportEmail: 'support@harbor.example',
            companyName: 'Harbor ERP',
            companyAddress: '12 Corniche Road, Alexandria',
        });

        expect(subject).toBe('Verify your email for Harbor');
        expect(html).toContain('>H</td>');
        expect(html).toContain('>ERP</td>');
        expect(html).toContain('mailto:support@harbor.example');
        expect(html).toContain('Harbor ERP &middot; 12 Corniche Road, Alexandria');
    });

    it('omits the suffix cell and address line when they are not configured', () => {
        const { html } = renderVerificationEmail({ ...base, brandSuffix: '', companyAddress: '' });

        expect(html).not.toContain('class="dm-suffix"');
        expect(html).toContain('ERP System');
        expect(html).not.toContain('&middot;');
    });

    it('fails closed when a required merge value is missing', () => {
        expect(() => renderVerificationEmail({ ...base, email: '' })).toThrow(/email is required/);
        expect(() => renderVerificationEmail({ ...base, verifyUrl: '' })).toThrow(/verifyUrl is required/);
        expect(() => renderVerificationEmail({ ...base, ttlMinutes: 0 })).toThrow(/ttlMinutes/);
        expect(() => renderVerificationEmail({ ...base, brandName: ' ' })).toThrow(/brandName is required/);
    });

    it('requires HTTPS outside localhost', () => {
        expect(() => renderVerificationEmail({
            ...base,
            verifyUrl: 'http://app.example.com/verify-email?token=abc123',
        })).toThrow(/HTTPS outside localhost/);

        expect(() => renderVerificationEmail({
            ...base,
            verifyUrl: 'http://localhost:3000/verify-email?token=abc123',
        })).not.toThrow();
    });
});
