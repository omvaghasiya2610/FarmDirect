import { getRazorpayCredentialsStatus } from '../services/paymentService.js';

/**
 * Validates Razorpay Test Mode and Twilio WhatsApp Sandbox environment variables.
 * Never logs raw API secrets or auth tokens.
 */
export function validateIntegrationConfig({ log = true } = {}) {
  const warnings = [];
  const errors = [];

  if (process.env.NODE_ENV === 'production') {
    const mongoUri = String(process.env.MONGO_URI || '').trim();
    const jwtSecret = String(process.env.JWT_SECRET || '').trim();

    if (!mongoUri) {
      errors.push(
        'MONGO_URI is required when NODE_ENV=production (set your MongoDB Atlas connection string).'
      );
    }

    if (
      !jwtSecret ||
      jwtSecret.length < 16 ||
      /change-this|your_secret|replace_with|farmdirect-dev-secret/i.test(jwtSecret)
    ) {
      errors.push(
        'JWT_SECRET must be set to a strong non-placeholder secret (at least 16 characters) in production.'
      );
    }

    if (!process.env.CLIENT_URL && !process.env.RENDER_EXTERNAL_URL) {
      warnings.push(
        'CLIENT_URL is not set; same-origin requests remain allowed, set CLIENT_URL if hosting frontend separately.'
      );
    }
  }

  const rzpStatus = getRazorpayCredentialsStatus();
  if (rzpStatus.liveModeBlocked) {
    errors.push(rzpStatus.reason);
  } else if (!rzpStatus.configured) {
    warnings.push(
      `${rzpStatus.reason} Default Razorpay checkout will reject requests until fixed (demo_sandbox is available only via explicit selection).`
    );
  }

  const whatsappEnabled = process.env.ENABLE_WHATSAPP_NOTIFICATIONS === 'true';
  const twilioSid = process.env.TWILIO_ACCOUNT_SID || '';
  const twilioToken = process.env.TWILIO_AUTH_TOKEN || '';
  const twilioFrom = process.env.TWILIO_WHATSAPP_FROM || '';

  if (!whatsappEnabled) {
    warnings.push(
      'WhatsApp notifications are disabled (ENABLE_WHATSAPP_NOTIFICATIONS is not "true"). Notifications will be logged as disabled without breaking orders.'
    );
  } else {
    const missingTwilio = [];
    if (twilioSid.startsWith('SK')) {
      warnings.push(
        'TWILIO_ACCOUNT_SID starts with "SK" (Twilio API Key SID). Twilio requires your main Account SID starting with "AC" and Auth Token from Twilio Console → Account Info.'
      );
    } else if (
      !twilioSid.startsWith('AC') ||
      twilioSid.includes('placeholder') ||
      twilioSid.includes('your_twilio')
    ) {
      missingTwilio.push('TWILIO_ACCOUNT_SID');
    }
    if (
      !twilioToken ||
      twilioToken.includes('placeholder') ||
      twilioToken.includes('your_twilio')
    ) {
      missingTwilio.push('TWILIO_AUTH_TOKEN');
    }
    if (!twilioFrom || !twilioFrom.startsWith('whatsapp:+')) {
      missingTwilio.push('TWILIO_WHATSAPP_FROM');
    }

    if (missingTwilio.length > 0) {
      warnings.push(
        `ENABLE_WHATSAPP_NOTIFICATIONS=true, but missing/invalid Twilio config: ${missingTwilio.join(
          ', '
        )}. WhatsApp dispatches will be recorded as failed until configured.`
      );
    }
  }

  if (log && process.env.NODE_ENV !== 'test') {
    for (const errMsg of errors) {
      console.error(`[Config Error] ${errMsg}`);
    }
    for (const warnMsg of warnings) {
      console.warn(`[Config Notice] ${warnMsg}`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    razorpayTestConfigured: rzpStatus.configured,
    whatsappEnabled,
  };
}
