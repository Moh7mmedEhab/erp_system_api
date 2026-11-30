/**
 * Renders the designed "Confirm your email address" transactional email.
 *
 * Source of truth for the layout: `design/email/verification-email.html`
 * (Harbor Design System v1.0) and `EMAIL_VERIFICATION_DESIGN.md` §12.
 *
 * This module is deliberately pure: no I/O and no `env` import, so the caller
 * supplies every merge value and the result is snapshot-testable. Required
 * values fail closed instead of shipping a sentence with a blank merge field.
 */

const HTML_ESCAPES = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
};

function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (character) => HTML_ESCAPES[character]);
}

function requiredString(value, field) {
    if (typeof value !== 'string' || value.trim().length === 0) {
        throw new Error(`renderVerificationEmail: ${field} is required`);
    }
    return value.trim();
}

function firstNameOf(name) {
    const trimmed = String(name ?? '').trim();
    if (!trimmed)
        return 'there';
    return trimmed.split(/\s+/)[0];
}

function wrapText(text, width = 72) {
    const words = String(text).split(/\s+/).filter(Boolean);
    const lines = [];
    let line = '';
    for (const word of words) {
        if (!line) {
            line = word;
        }
        else if (line.length + 1 + word.length <= width) {
            line += ` ${word}`;
        }
        else {
            lines.push(line);
            line = word;
        }
    }
    if (line)
        lines.push(line);
    return lines.join('\n');
}

function assertAbsoluteUrl(value) {
    let url;
    try {
        url = new URL(value);
    }
    catch {
        throw new Error('renderVerificationEmail: verifyUrl must be an absolute URL');
    }
    if (!['http:', 'https:'].includes(url.protocol)) {
        throw new Error('renderVerificationEmail: verifyUrl must use http or https');
    }
    const localHosts = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
    if (url.protocol !== 'https:' && !localHosts.has(url.hostname)) {
        throw new Error('renderVerificationEmail: verifyUrl must use HTTPS outside localhost');
    }
}

/**
 * @param {object} input
 * @param {string} [input.name]       Recipient's full name; the first token greets them.
 * @param {string} input.email        Address being confirmed (shown in the body).
 * @param {string} input.verifyUrl    Absolute verification link.
 * @param {number} input.ttlMinutes   Real token lifetime from config.
 * @param {string} [input.brandName]  Product wordmark used in copy and the subject.
 * @param {string} [input.brandMark]  Single character in the teal brand tile.
 * @param {string} [input.brandSuffix] Optional uppercase eyebrow after the wordmark.
 * @param {string} [input.supportEmail]
 * @param {string} [input.companyName]
 * @param {string} [input.companyAddress]
 * @returns {{ subject: string, html: string, text: string }}
 */
export function renderVerificationEmail({
    name,
    email,
    verifyUrl,
    ttlMinutes,
    brandName = 'ERP System',
    brandMark,
    brandSuffix = '',
    supportEmail = 'support@erp.local',
    companyName,
    companyAddress = '',
}) {
    const recipientEmail = requiredString(email, 'email');
    const url = requiredString(verifyUrl, 'verifyUrl');
    assertAbsoluteUrl(url);
    if (!Number.isInteger(ttlMinutes) || ttlMinutes <= 0) {
        throw new Error('renderVerificationEmail: ttlMinutes must be a positive integer');
    }
    const brand = requiredString(brandName, 'brandName');
    const support = requiredString(supportEmail, 'supportEmail');
    const mark = String(brandMark || brand.charAt(0)).trim().slice(0, 2).toUpperCase();
    const suffix = String(brandSuffix ?? '').trim();
    const company = requiredString(companyName || brand, 'companyName');
    const address = String(companyAddress ?? '').trim();
    const firstName = firstNameOf(name);
    const escapedUrl = escapeHtml(url);
    const escapedEmail = escapeHtml(recipientEmail);
    const escapedBrand = escapeHtml(brand);
    const escapedSupport = escapeHtml(support);

    const subject = `Verify your email for ${brand}`;
    const preheader = `Confirm this address to finish setting up your ${brand} account. The link works once and expires in ${ttlMinutes} minutes.`;
    const companyLineHtml = address
        ? `${escapeHtml(company)} &middot; ${escapeHtml(address)}`
        : escapeHtml(company);
    const companyLineText = address ? `${company} - ${address}` : company;
    const suffixCell = suffix
        ? `<td class="dm-suffix" style="padding-left:10px; font-family:'IBM Plex Sans','Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:12px; line-height:24px; font-weight:500; letter-spacing:0.08em; text-transform:uppercase; color:#8FA0B8;">${escapeHtml(suffix)}</td>`
        : '';

    const html = `<!doctype html>
<html lang="en" dir="ltr" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="x-apple-disable-message-reformatting">
  <meta name="color-scheme" content="light dark">
  <meta name="supported-color-schemes" content="light dark">
  <meta name="format-detection" content="telephone=no,address=no,email=no,date=no,url=no">
  <title>Confirm your email address</title>
  <!--[if mso]>
  <xml>
    <o:OfficeDocumentSettings>
      <o:PixelsPerInch>96</o:PixelsPerInch>
    </o:OfficeDocumentSettings>
  </xml>
  <style>
    body, table, td, a { font-family: 'Segoe UI', Arial, sans-serif !important; }
  </style>
  <![endif]-->
  <style>
    /* Essential styles are inline. This block is progressive enhancement only. */
    html, body { margin: 0 !important; padding: 0 !important; height: 100% !important; width: 100% !important; }
    * { -ms-text-size-adjust: 100%; -webkit-text-size-adjust: 100%; }
    table { border-collapse: collapse !important; mso-table-lspace: 0pt; mso-table-rspace: 0pt; }
    img { border: 0; height: auto; line-height: 100%; outline: none; text-decoration: none; -ms-interpolation-mode: bicubic; }
    a { text-decoration-skip-ink: auto; }

    /* Hidden preheader: the inbox preview line. */
    .preheader {
      display: none !important;
      visibility: hidden;
      opacity: 0;
      color: transparent;
      height: 0;
      width: 0;
      max-height: 0;
      max-width: 0;
      overflow: hidden;
      mso-hide: all;
      font-size: 1px;
      line-height: 1px;
    }

    @media screen and (max-width: 600px) {
      .container { width: 100% !important; }
      .pad-x { padding-left: 20px !important; padding-right: 20px !important; }
      .h1 { font-size: 20px !important; line-height: 28px !important; }
      .btn-a { display: block !important; }
    }

    @media (prefers-color-scheme: dark) {
      .dm-canvas { background-color: #0B1220 !important; }
      .dm-card { background-color: #111A2B !important; border-color: #243248 !important; }
      .dm-header { background-color: #070C16 !important; }
      .dm-h1 { color: #E7ECF4 !important; }
      .dm-text { color: #E7ECF4 !important; }
      .dm-secondary { color: #A9B6C9 !important; }
      .dm-muted { color: #8494AB !important; }
      .dm-divider { background-color: #1B2740 !important; }
      .dm-box { background-color: #172238 !important; border-color: #243248 !important; }
      .dm-btn { background-color: #2DB4BF !important; }
      .dm-btn-a { color: #04202A !important; }
      .dm-link { color: #5CCAD4 !important; }
      .dm-wordmark { color: #E7ECF4 !important; }
      .dm-suffix { color: #7384A0 !important; }
    }
  </style>
</head>
<body class="dm-canvas" style="margin:0; padding:0; width:100%; background-color:#F5F7FA;">

  <!-- Preheader: shown in the inbox list, never in the body. -->
  <div class="preheader">${escapeHtml(preheader)}</div>

  <table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0" class="dm-canvas" style="background-color:#F5F7FA;">
    <tr>
      <td align="center" style="padding:32px 12px;">

        <!--[if mso]><table role="presentation" width="600" border="0" cellpadding="0" cellspacing="0"><tr><td><![endif]-->
        <table role="presentation" width="600" border="0" cellpadding="0" cellspacing="0" class="container" style="width:600px; max-width:600px;">

          <!-- Brand band: navy structure, 56 px, matches the app's top bar -->
          <tr>
            <td class="dm-header" bgcolor="#0B1F3A" style="background-color:#0B1F3A; border-radius:8px 8px 0 0; padding:0 24px; height:56px;">
              <table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0">
                <tr>
                  <td align="left" style="height:56px; vertical-align:middle;">
                    <table role="presentation" border="0" cellpadding="0" cellspacing="0">
                      <tr>
                        <td width="24" height="24" bgcolor="#0E7C86" style="width:24px; height:24px; background-color:#0E7C86; border-radius:6px; text-align:center; vertical-align:middle; font-family:'IBM Plex Sans','Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:13px; line-height:24px; font-weight:600; color:#FFFFFF;">${escapeHtml(mark)}</td>
                        <td style="padding-left:10px; font-family:'IBM Plex Sans','Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:15px; line-height:24px; font-weight:600; letter-spacing:-0.01em; color:#FFFFFF; white-space:nowrap;" class="dm-wordmark">${escapedBrand}</td>
                        ${suffixCell}
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Card body -->
          <tr>
            <td class="dm-card pad-x" bgcolor="#FFFFFF" style="background-color:#FFFFFF; border:1px solid #D9DFE8; border-top:0; border-radius:0 0 8px 8px; padding:32px;">

              <h1 class="h1 dm-h1" style="margin:0 0 16px 0; font-family:'IBM Plex Sans','Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:24px; line-height:32px; font-weight:600; letter-spacing:-0.01em; color:#0F1B2D;">Confirm your email address</h1>

              <p class="dm-text" style="margin:0 0 16px 0; font-family:'IBM Plex Sans','Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:16px; line-height:24px; font-weight:400; color:#0F1B2D;">Hi ${escapeHtml(firstName)},</p>

              <p class="dm-text" style="margin:0 0 24px 0; font-family:'IBM Plex Sans','Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:16px; line-height:24px; font-weight:400; color:#0F1B2D;">
                Confirm <strong style="font-weight:600;">${escapedEmail}</strong> to finish setting up your ${escapedBrand} account.
              </p>

              <!-- Primary action: one per email -->
              <table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0">
                <tr>
                  <td class="dm-btn" align="center" bgcolor="#0E7C86" style="background-color:#0E7C86; border-radius:6px;">
                    <a href="${escapedUrl}" class="dm-btn-a btn-a" style="display:block; padding:15px 24px; font-family:'IBM Plex Sans','Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:15px; line-height:20px; font-weight:500; color:#FFFFFF; text-decoration:none; border-radius:6px; mso-line-height-rule:exactly;">Confirm email address</a>
                  </td>
                </tr>
              </table>

              <p class="dm-secondary" style="margin:12px 0 24px 0; font-family:'IBM Plex Sans','Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:13px; line-height:20px; font-weight:400; color:#44536A;">
                This link works once and expires in ${ttlMinutes} minutes.
              </p>

              <!-- Fallback link: the button is never the only way in -->
              <table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0">
                <tr>
                  <td class="dm-box" bgcolor="#EEF2F7" style="background-color:#EEF2F7; border:1px solid #E6EBF2; border-radius:6px; padding:12px;">
                    <p class="dm-secondary" style="margin:0 0 6px 0; font-family:'IBM Plex Sans','Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:12px; line-height:16px; font-weight:600; color:#44536A;">
                      Button not working? Paste this link into your browser.
                    </p>
                    <p style="margin:0; font-family:'IBM Plex Mono',ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; font-size:12px; line-height:18px; font-weight:400; color:#0A6A73; word-break:break-all;">
                      <a href="${escapedUrl}" class="dm-link" style="color:#0A6A73; text-decoration:underline;">${escapedUrl}</a>
                    </p>
                  </td>
                </tr>
              </table>

              <table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0">
                <tr>
                  <td class="dm-divider" bgcolor="#E6EBF2" style="background-color:#E6EBF2; height:1px; line-height:1px; font-size:1px; padding:0;">&nbsp;</td>
                </tr>
              </table>

              <p class="dm-secondary" style="margin:24px 0 0 0; font-family:'IBM Plex Sans','Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:13px; line-height:20px; font-weight:400; color:#44536A;">
                If you didn&rsquo;t sign up for ${escapedBrand}, you can ignore this email. No account is activated until an address is confirmed.
              </p>

            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td class="pad-x" style="padding:24px 8px 0 8px;">
              <p class="dm-muted" style="margin:0 0 8px 0; font-family:'IBM Plex Sans','Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:12px; line-height:18px; font-weight:400; color:#5B6B82;">
                You&rsquo;re receiving this because this address was used to create an account with ${escapedBrand}. This is a one-time transactional message.
              </p>
              <p class="dm-muted" style="margin:0 0 8px 0; font-family:'IBM Plex Sans','Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:12px; line-height:18px; font-weight:400; color:#5B6B82;">
                Need help? <a href="mailto:${escapedSupport}" class="dm-link" style="color:#0A6A73; text-decoration:underline;">${escapedSupport}</a>
              </p>
              <p class="dm-muted" style="margin:0; font-family:'IBM Plex Sans','Segoe UI',Roboto,Helvetica,Arial,sans-serif; font-size:12px; line-height:18px; font-weight:400; color:#5B6B82;">
                ${companyLineHtml}
              </p>
            </td>
          </tr>

        </table>
        <!--[if mso]></td></tr></table><![endif]-->

      </td>
    </tr>
  </table>
</body>
</html>`;

    const text = [
        'Confirm your email address',
        `Hi ${firstName},`,
        wrapText(`Confirm ${recipientEmail} to finish setting up your ${brand} account:`),
        url,
        `This link works once and expires in ${ttlMinutes} minutes.`,
        wrapText(`If you didn't sign up for ${brand}, you can ignore this email. No account is activated until an address is confirmed.`),
        `Need help? ${support}`,
        wrapText(companyLineText),
    ].join('\n\n') + '\n';

    return { subject, html, text };
}
