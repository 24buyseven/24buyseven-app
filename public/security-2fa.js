// 24BuySeven — Two-Factor Authentication (RFC 6238 TOTP via Web Crypto) & Recovery Codes
// Secrets & recovery code hashes are scoped to the authenticated user record and never exposed publicly.

(function() {
  const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const MAX_ATTEMPTS = 5;
  const COOLDOWN_MS = 60000;
  let _failedCount = 0;
  let _lockedUntil = 0;
  let _pending2FASecret = '';

  function getErp() {
    return typeof erp !== 'undefined' ? erp : window.erp;
  }

  function randomBase32(len = 20) {
    const arr = new Uint8Array(len);
    crypto.getRandomValues(arr);
    let out = '';
    for (let i = 0; i < len; i++) out += BASE32_ALPHABET[arr[i] % 32];
    return out;
  }

  function base32ToBytes(b32) {
    const clean = String(b32 || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
    let bits = 0, val = 0;
    const out = [];
    for (let i = 0; i < clean.length; i++) {
      val = (val << 5) | BASE32_ALPHABET.indexOf(clean[i]);
      bits += 5;
      if (bits >= 8) {
        out.push((val >>> (bits - 8)) & 0xFF);
        bits -= 8;
      }
    }
    return new Uint8Array(out);
  }

  async function computeTotp(secretB32, stepOffset = 0) {
    const keyBytes = base32ToBytes(secretB32);
    const step = Math.floor(Date.now() / 1000 / 30) + stepOffset;
    const msg = new ArrayBuffer(8);
    const dv = new DataView(msg);
    dv.setUint32(4, step >>> 0, false);
    const cryptoKey = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
    const sig = new Uint8Array(await crypto.subtle.sign('HMAC', cryptoKey, msg));
    const offset = sig[sig.length - 1] & 0x0F;
    const bin = ((sig[offset] & 0x7F) << 24) | ((sig[offset + 1] & 0xFF) << 16) | ((sig[offset + 2] & 0xFF) << 8) | (sig[offset + 3] & 0xFF);
    return String(bin % 1000000).padStart(6, '0');
  }

  window.verifyTotpCode = async function(secretB32, codeRaw) {
    const code = String(codeRaw || '').replace(/\s+/g, '');
    if (!/^\d{6}$/.test(code)) return false;
    for (let w = -1; w <= 1; w++) {
      const expected = await computeTotp(secretB32, w);
      if (expected === code) return true;
    }
    return false;
  };

  async function sha256Hex(str) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(str || '').trim().toUpperCase()));
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
  }

  function makeRecoveryCodes() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const mk = () => {
      const r = new Uint8Array(8);
      crypto.getRandomValues(r);
      const s = Array.from(r, b => chars[b % chars.length]).join('');
      return `REC-${s.slice(0, 4)}-${s.slice(4, 8)}`;
    };
    return Array.from({ length: 6 }, mk);
  }

  window.renderProfile2FASection = function(u) {
    const enabled = Boolean(u && u.twoFactorEnabled && u.twoFactorSecret);
    return `
      <div style="border-top:1px solid var(--border);padding-top:10px;display:flex;flex-direction:column;gap:8px;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong class="font-display" style="font-size:13px;">Two-Factor Authentication (2FA)</strong>
          <span class="badge ${enabled ? 'badge-green' : ''}">${enabled ? 'Enabled' : 'Disabled'}</span>
        </div>
        <div class="text-muted" style="font-size:11.5px;">Protect your account with an Authenticator app (Google Authenticator / Authy) and one-time recovery codes.</div>
        ${enabled ? `
          <div class="grid-2">
            <button class="btn-outline" onclick="regenerate2FARecoveryCodes()">New Recovery Codes</button>
            <button class="btn-outline btn-danger-outline" onclick="disable2FAModal()">Disable 2FA</button>
          </div>
        ` : `
          <button class="btn-outline w-full" onclick="open2FASetupModal()">Enable Two-Factor Auth (2FA)</button>
        `}
      </div>
    `;
  };

  window.open2FASetupModal = function() {
    const st = getErp();
    const u = window.currentUser ? window.currentUser() : null;
    if (!u) return;
    _pending2FASecret = randomBase32(20);
    const label = encodeURIComponent(`24BuySeven:${u.email || u.username || u.name}`);
    const otpUri = `otpauth://totp/${label}?secret=${_pending2FASecret}&issuer=24BuySeven`;

    window.openModalHTML(`
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong class="font-display">Enable Two-Factor Auth (2FA)</strong>
        <button class="btn-outline" onclick="closeModal()">✕</button>
      </div>
      <div class="text-muted" style="font-size:12px;">1. Add this key to your Authenticator app (Google Authenticator, Authy, or 1Password):</div>
      <div class="card" style="background:var(--bg-elevated);text-align:center;border-color:var(--gold);">
        <div class="text-muted" style="font-size:11px;">Authenticator Setup Key (Base32)</div>
        <div class="font-display text-gold" style="font-size:15px;font-weight:700;letter-spacing:1.5px;word-break:break-all;margin:6px 0;">${_pending2FASecret}</div>
        <div style="display:flex;gap:6px;justify-content:center;flex-wrap:wrap;">
          <button class="btn-outline" style="min-height:28px;padding:3px 10px;font-size:11px;" onclick="navigator.clipboard?.writeText('${_pending2FASecret}'); showToast('Secret key copied')">Copy Key</button>
          <a class="btn-outline" style="min-height:28px;padding:3px 10px;font-size:11px;text-decoration:none;" href="${otpUri}">Open Authenticator App</a>
        </div>
      </div>
      <div>
        <label class="field-label" for="setup2faCode">2. Enter 6-Digit Authenticator Code to Verify</label>
        <input id="setup2faCode" class="input tabular" inputmode="numeric" maxlength="6" placeholder="000000" />
      </div>
      <button class="btn-primary w-full" onclick="verifyAndEnable2FA()">Verify &amp; Enable 2FA</button>
    `);
  };

  window.verifyAndEnable2FA = async function() {
    const code = (document.getElementById('setup2faCode')?.value || '').trim();
    if (!_pending2FASecret) return;
    const ok = await window.verifyTotpCode(_pending2FASecret, code);
    if (!ok) {
      window.showToast('Invalid 6-digit authenticator code. Check device time and try again.');
      return;
    }
    const u = window.currentUser ? window.currentUser() : null;
    if (!u) return;
    const codes = makeRecoveryCodes();
    const hashes = await Promise.all(codes.map(c => sha256Hex(c)));
    u.twoFactorEnabled = true;
    u.twoFactorSecret = _pending2FASecret;
    u.twoFactorRecoveryHashes = hashes;
    _pending2FASecret = '';
    if (window.logAudit) window.logAudit(`Enabled 2FA for ${u.name}`);
    if (window.saveERP) window.saveERP();

    window.openModalHTML(`
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong class="font-display text-green">2FA Enabled ✓</strong>
        <button class="btn-outline" onclick="closeModal()">✕</button>
      </div>
      <div class="text-muted" style="font-size:12px;">Save these one-time <strong>Recovery Codes</strong> in a safe place. Each code can be used once if you lose access to your authenticator:</div>
      <div class="card" style="background:var(--bg-elevated);display:grid;grid-template-columns:1fr 1fr;gap:6px;font-family:monospace;font-size:12px;">
        ${codes.map(c => `<div style="padding:4px 6px;border:1px solid var(--border);border-radius:6px;text-align:center;">${c}</div>`).join('')}
      </div>
      <button class="btn-outline w-full" onclick="navigator.clipboard?.writeText('${codes.join('\\n')}'); showToast('Recovery codes copied')">Copy All Recovery Codes</button>
      <button class="btn-primary w-full" onclick="closeModal()">Done</button>
    `);
  };

  window.regenerate2FARecoveryCodes = async function() {
    const u = window.currentUser ? window.currentUser() : null;
    if (!u || !u.twoFactorEnabled) return;
    const codes = makeRecoveryCodes();
    u.twoFactorRecoveryHashes = await Promise.all(codes.map(c => sha256Hex(c)));
    if (window.logAudit) window.logAudit(`Regenerated 2FA recovery codes for ${u.name}`);
    if (window.saveERP) window.saveERP();
    window.openModalHTML(`
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong class="font-display">New Recovery Codes</strong>
        <button class="btn-outline" onclick="closeModal()">✕</button>
      </div>
      <div class="text-muted" style="font-size:12px;">Previous recovery codes are now invalid. Save these new codes:</div>
      <div class="card" style="background:var(--bg-elevated);display:grid;grid-template-columns:1fr 1fr;gap:6px;font-family:monospace;font-size:12px;">
        ${codes.map(c => `<div style="padding:4px 6px;border:1px solid var(--border);border-radius:6px;text-align:center;">${c}</div>`).join('')}
      </div>
      <button class="btn-primary w-full" onclick="closeModal()">Done</button>
    `);
  };

  window.disable2FAModal = function() {
    window.openModalHTML(`
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong class="font-display">Disable 2FA</strong>
        <button class="btn-outline" onclick="closeModal()">✕</button>
      </div>
      <div class="text-muted">Enter your current 6-digit authenticator code (or a recovery code) to disable Two-Factor Authentication:</div>
      <input id="disable2faCode" class="input" placeholder="6-digit code or REC-XXXX-XXXX" />
      <button class="btn-primary w-full" style="background:var(--red);color:#fff;" onclick="confirmDisable2FA()">Confirm Disable 2FA</button>
    `);
  };

  window.confirmDisable2FA = async function() {
    const code = (document.getElementById('disable2faCode')?.value || '').trim();
    const u = window.currentUser ? window.currentUser() : null;
    if (!u || !u.twoFactorEnabled) return;
    let ok = await window.verifyTotpCode(u.twoFactorSecret, code);
    if (!ok && Array.isArray(u.twoFactorRecoveryHashes)) {
      const h = await sha256Hex(code);
      ok = u.twoFactorRecoveryHashes.includes(h);
    }
    if (!ok) { window.showToast('Invalid verification code.'); return; }
    u.twoFactorEnabled = false;
    u.twoFactorSecret = '';
    u.twoFactorRecoveryHashes = [];
    if (window.logAudit) window.logAudit(`Disabled 2FA for ${u.name}`);
    if (window.saveERP) window.saveERP();
    window.closeModal();
    window.showToast('Two-Factor Authentication disabled');
  };

  // --- Login 2FA Challenge ---
  let _login2FACallback = null;
  let _login2FASecret = '';
  let _login2FAHashes = [];

  window.prompt2FAChallenge = function(secret, hashes, onVerified) {
    _login2FACallback = onVerified;
    _login2FASecret = secret;
    _login2FAHashes = Array.isArray(hashes) ? hashes : [];
    window.openModalHTML(`
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong class="font-display">Two-Factor Verification</strong>
        <button class="btn-outline" onclick="closeModal()">✕</button>
      </div>
      <div class="text-muted">Enter the 6-digit code from your Authenticator app, or a one-time recovery code:</div>
      <input id="login2faCode" class="input tabular" placeholder="000000 or REC-XXXX-XXXX" onkeydown="if(event.key==='Enter') submit2FAChallenge()" />
      <button class="btn-primary w-full" onclick="submit2FAChallenge()">Verify &amp; Sign In</button>
    `);
  };

  window.submit2FAChallenge = async function() {
    if (Date.now() < _lockedUntil) {
      const secs = Math.ceil((_lockedUntil - Date.now()) / 1000);
      window.showToast(`Too many failed attempts. Wait ${secs}s.`);
      return;
    }
    const code = (document.getElementById('login2faCode')?.value || '').trim();
    let ok = await window.verifyTotpCode(_login2FASecret, code);
    let usedRecoveryIdx = -1;
    if (!ok && _login2FAHashes.length) {
      const h = await sha256Hex(code);
      usedRecoveryIdx = _login2FAHashes.indexOf(h);
      if (usedRecoveryIdx !== -1) ok = true;
    }
    if (!ok) {
      _failedCount++;
      if (_failedCount >= MAX_ATTEMPTS) {
        _lockedUntil = Date.now() + COOLDOWN_MS;
        _failedCount = 0;
      }
      window.showToast('Incorrect 2FA code. Please try again.');
      return;
    }
    _failedCount = 0;
    window.closeModal();
    if (_login2FACallback) {
      const cb = _login2FACallback;
      _login2FACallback = null;
      await cb(usedRecoveryIdx);
    }
  };
})();
