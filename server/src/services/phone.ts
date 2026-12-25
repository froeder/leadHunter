export interface NormalizedPhone {
  formatted: string | null;
  digits: string | null;
  whatsappUrl: string | null;
}

export function normalizeBrazilianPhone(raw: string | null | undefined): NormalizedPhone {
  if (!raw) {
    return { formatted: null, digits: null, whatsappUrl: null };
  }

  let digits = raw.replace(/\D/g, '');
  if (!digits) {
    return { formatted: null, digits: null, whatsappUrl: null };
  }

  // Strip leading 0 used in long-distance dialing (e.g., 018...)
  if (digits.startsWith('0') && (digits.length === 11 || digits.length === 12)) {
    digits = digits.slice(1);
  }

  // Add Brazil country code when missing (10 digits landline or 11 digits mobile)
  if ((digits.length === 10 || digits.length === 11) && !digits.startsWith('55')) {
    digits = `55${digits}`;
  }

  // Validate plausible Brazilian phone (55 + 2-digit DDD + 8 or 9 digits)
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
    const ddd = digits.slice(2, 4);
    const local = digits.slice(4);
    const formatted =
      local.length === 9
        ? `(${ddd}) ${local.slice(0, 5)}-${local.slice(5)}`
        : `(${ddd}) ${local.slice(0, 4)}-${local.slice(4)}`;

    // In Brazil both mobile and landline numbers frequently run WhatsApp Business
    return {
      formatted,
      digits,
      whatsappUrl: `https://wa.me/${digits}`,
    };
  }

  // International or unusual format: preserve trimmed raw value
  return {
    formatted: raw.trim(),
    digits,
    whatsappUrl: digits.length >= 10 ? `https://wa.me/${digits}` : null,
  };
}

export function buildWhatsappMessageUrl(
  whatsappUrl: string | null | undefined,
  message: string,
): string | null {
  if (!whatsappUrl) return null;
  const separator = whatsappUrl.includes('?') ? '&' : '?';
  return `${whatsappUrl}${separator}text=${encodeURIComponent(message)}`;
}
