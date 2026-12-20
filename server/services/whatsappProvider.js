import twilio from 'twilio';

let customTwilioClientFactory = null;

/**
 * Allows injecting a mock Twilio client in automated tests without network calls.
 */
export function setTwilioClientFactory(factory) {
  customTwilioClientFactory = factory;
}

export function resetTwilioClientFactory() {
  customTwilioClientFactory = null;
}

/**
 * Validates and formats a phone number into E.164 WhatsApp format (`whatsapp:+91XXXXXXXXXX`).
 * Rejects malformed or too-short numbers by returning ''.
 */
export function formatWhatsAppAddress(rawPhone) {
  if (!rawPhone) return '';
  let cleaned = String(rawPhone).trim();
  if (cleaned.startsWith('whatsapp:')) {
    cleaned = cleaned.slice('whatsapp:'.length).trim();
  }

  // Keep leading + and digits only
  const stripped = cleaned.replace(/[\s\-()]/g, '');
  let normalized;

  if (/^\+[1-9]\d{9,14}$/.test(stripped)) {
    normalized = stripped;
  } else if (/^[6-9]\d{9}$/.test(stripped)) {
    normalized = `+91${stripped}`;
  } else if (/^91[6-9]\d{9}$/.test(stripped)) {
    normalized = `+${stripped}`;
  } else {
    return '';
  }

  return `whatsapp:${normalized}`;
}

export function hasValidTwilioCredentials() {
  const sid = process.env.TWILIO_ACCOUNT_SID || '';
  const token = process.env.TWILIO_AUTH_TOKEN || '';
  const from = process.env.TWILIO_WHATSAPP_FROM || '';
  return (
    sid.startsWith('AC') &&
    !sid.includes('placeholder') &&
    !sid.includes('your_twilio') &&
    Boolean(token) &&
    !token.includes('placeholder') &&
    !token.includes('your_twilio') &&
    from.startsWith('whatsapp:+')
  );
}

export function isTwilioConfigured() {
  return (
    process.env.ENABLE_WHATSAPP_NOTIFICATIONS === 'true' &&
    hasValidTwilioCredentials()
  );
}

export function getTwilioConfigDiagnostic() {
  if (process.env.ENABLE_WHATSAPP_NOTIFICATIONS !== 'true') {
    return 'WhatsApp notifications are disabled in server/.env (ENABLE_WHATSAPP_NOTIFICATIONS is not "true").';
  }
  const sid = (process.env.TWILIO_ACCOUNT_SID || '').trim();
  const token = (process.env.TWILIO_AUTH_TOKEN || '').trim();
  const from = (process.env.TWILIO_WHATSAPP_FROM || '').trim();

  if (sid.startsWith('SK')) {
    return 'TWILIO_ACCOUNT_SID starts with "SK" (Twilio API Key SID). Replace lines 18–19 in server/.env with your main Account SID ("AC...") and Auth Token from Twilio Console Home → Account Info, and set TWILIO_WHATSAPP_FROM=whatsapp:+14155238886.';
  }
  if (!sid.startsWith('AC') || sid.includes('placeholder') || sid.includes('your_twilio')) {
    return 'TWILIO_ACCOUNT_SID is missing or still a placeholder (must start with "AC").';
  }
  if (!token || token.includes('placeholder') || token.includes('your_twilio')) {
    return 'TWILIO_AUTH_TOKEN is missing or still a placeholder.';
  }
  if (!from.startsWith('whatsapp:+')) {
    return 'TWILIO_WHATSAPP_FROM must be set in WhatsApp E.164 format (e.g. whatsapp:+14155238886 for Twilio Sandbox).';
  }
  return '';
}

function getJoinedSandboxNumbersSet() {
  const raw = process.env.TWILIO_SANDBOX_JOINED_NUMBERS || '';
  if (!raw.trim()) return null;
  const set = new Set();
  for (const part of raw.split(',')) {
    const addr = formatWhatsAppAddress(part.trim());
    if (addr) set.add(addr);
  }
  return set.size > 0 ? set : null;
}

function sanitizeErrorMessage(err) {
  let msg = err?.message || 'Twilio WhatsApp API error';
  const secrets = [process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN].filter(
    (s) => s && s.length > 6
  );
  for (const secret of secrets) {
    msg = msg.split(secret).join('[REDACTED]');
  }
  return msg;
}

/**
 * Default Twilio WhatsApp Sandbox Provider.
 * Can be swapped at runtime via setWhatsAppProvider() for testing or other vendors.
 */
class TwilioWhatsAppProvider {
  async sendMessage({ to, body, sandboxJoined }) {
    if (process.env.ENABLE_WHATSAPP_NOTIFICATIONS === 'false') {
      return {
        success: false,
        disabled: true,
        nonRetryable: true,
        error: 'WhatsApp notifications disabled (ENABLE_WHATSAPP_NOTIFICATIONS=false)',
      };
    }

    const formattedTo = formatWhatsAppAddress(to);
    if (!formattedTo) {
      return {
        success: false,
        nonRetryable: true,
        error:
          'Invalid recipient phone number (expected international format e.g. +919876543210)',
      };
    }

    // Legacy local unit-test fallback only when flag is unset in test env (keeps Phase 5 tests intact)
    if (
      process.env.ENABLE_WHATSAPP_NOTIFICATIONS === undefined &&
      process.env.NODE_ENV === 'test' &&
      !hasValidTwilioCredentials()
    ) {
      const mockId = `SM_sandbox_${Date.now().toString(36)}_${Math.random()
        .toString(36)
        .slice(2, 7)}`;
      return {
        success: true,
        providerMessageId: mockId,
        deliveryStatus: 'queued',
        simulated: true,
      };
    }

    if (process.env.ENABLE_WHATSAPP_NOTIFICATIONS !== 'true') {
      return {
        success: false,
        disabled: true,
        nonRetryable: true,
        error: 'WhatsApp notifications disabled (set ENABLE_WHATSAPP_NOTIFICATIONS=true)',
      };
    }

    if (!hasValidTwilioCredentials()) {
      const sid = process.env.TWILIO_ACCOUNT_SID || '';
      const hint = sid.startsWith('SK')
        ? 'TWILIO_ACCOUNT_SID starts with "SK" (Twilio API Key SID). Replace it with your Account SID starting with "AC" and Auth Token from Twilio Console → Account Info.'
        : 'Missing or invalid Twilio Sandbox credentials (TWILIO_ACCOUNT_SID starting with AC..., TWILIO_AUTH_TOKEN, TWILIO_WHATSAPP_FROM).';
      return {
        success: false,
        nonRetryable: true,
        error: hint,
      };
    }

    // Enforce optional Twilio Sandbox allowlist if configured
    const joinedSet = getJoinedSandboxNumbersSet();
    if (joinedSet && !sandboxJoined && !joinedSet.has(formattedTo)) {
      const sender = process.env.TWILIO_WHATSAPP_FROM || 'whatsapp:+14155238886';
      return {
        success: false,
        nonRetryable: true,
        error: `Recipient (${formattedTo.replace('whatsapp:', '')}) has not joined the Twilio WhatsApp Sandbox (${sender.replace('whatsapp:', '')}).`,
      };
    }

    const client = customTwilioClientFactory
      ? customTwilioClientFactory(
          process.env.TWILIO_ACCOUNT_SID,
          process.env.TWILIO_AUTH_TOKEN
        )
      : twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);

    try {
      const msg = await client.messages.create({
        from: process.env.TWILIO_WHATSAPP_FROM || 'whatsapp:+14155238886',
        to: formattedTo,
        body,
      });

      return {
        success: true,
        providerMessageId: msg.sid,
        deliveryStatus: msg.status || 'queued',
        simulated: false,
      };
    } catch (err) {
      const code = err?.code;
      const cleanErr = sanitizeErrorMessage(err);

      // Twilio 63015 = Channel did not find recipient / not joined Twilio Sandbox
      if (code === 63015 || /63015|not joined|sandbox/i.test(cleanErr)) {
        return {
          success: false,
          nonRetryable: true,
          error: `Twilio Sandbox recipient has not joined (${code || 'sandbox'}). Customer must send the join code to ${process.env.TWILIO_WHATSAPP_FROM || 'whatsapp:+14155238886'} first.`,
        };
      }

      // Twilio 21211 / 21608 / Trial verified-recipient restriction = permanent client config error
      if (
        code === 21211 ||
        code === 21608 ||
        /verified recipient|trial phone number/i.test(cleanErr)
      ) {
        return {
          success: false,
          nonRetryable: true,
          error: `${cleanErr} (Sender: ${(process.env.TWILIO_WHATSAPP_FROM || '').replace('whatsapp:', '')})`,
        };
      }

      // Transient or 5xx API failures can retry
      throw new Error(cleanErr);
    }
  }
}

let activeProvider = new TwilioWhatsAppProvider();

/**
 * Swap the underlying WhatsApp transport provider (e.g., Meta Cloud API or test stub).
 */
export function setWhatsAppProvider(provider) {
  activeProvider = provider;
}

export function resetWhatsAppProvider() {
  activeProvider = new TwilioWhatsAppProvider();
}

export function getWhatsAppProvider() {
  return activeProvider;
}
