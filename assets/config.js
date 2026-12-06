// ===== Edit this file to change site settings =====
window.SITE_CONFIG = {
  // Google Apps Script web-app URL (Deploy → Web app → copy the URL ending in /exec)
  BOOKING_ENDPOINT: 'https://script.google.com/macros/s/AKfycbxCxZkC7HEpHho0dny-kYbUyVl9HsOeoW3FNVStUkmqYrAsoi3uLv4tix7WfmbTmaQ/exec',

  // Mobile payments (shown first on the payment page). Remove a line to hide it.
  MOBILE_PAY: [
    { name: 'bKash', number: '01785307680', type: 'Send Money', color: '#e2136e' },
    { name: 'Nagad', number: '01785307680', type: 'Send Money', color: '#f6921e' }
  ],

  // Bank payment details — each line gets its own Copy button.
  BANK: [
    { label: 'Account Number', value: '1082098320001' },
    { label: 'Account Name',   value: 'SAJEEB KUMAR RAY' },
    { label: 'Bank Name',      value: 'BRAC Bank PLC' },
    { label: 'Branch Name',    value: 'RAJSHAHI BRANCH' },
    { label: 'Routing Number', value: '060811934' },
    { label: 'SWIFT Code',     value: 'BRAKBDDH' }
  ],

  // Topics: cv / sop (batch or individual) and the combo package (3 individual sessions).
  SERVICES: {
    batch:         { name: 'CV Batch Session',         topic: 'cv',    batch: true,  minutes: 90, fee: 1499, oldFee: null, duration: '1.5 hours' },
    individual:    { name: 'CV Individual Session',    topic: 'cv',    batch: false, minutes: 60, fee: 1499, oldFee: 1999, duration: '1 hour' },
    sopBatch:      { name: 'SOP Batch Session',        topic: 'sop',   batch: true,  minutes: 90, fee: 1499, oldFee: null, duration: '1.5 hours' },
    sopIndividual: { name: 'SOP Individual Session',   topic: 'sop',   batch: false, minutes: 60, fee: 1499, oldFee: 1999, duration: '1 hour' },
    combo:         { name: 'CV + SOP + Email Package', topic: 'combo', batch: false, minutes: 60, fee: 2999, oldFee: 4500, duration: '3 sessions × 1 hour' }
  },
  // Names used by earlier bookings, so they still block their time slots.
  LEGACY_NAMES: { 'Batch Session': 'batch', 'Individual Session': 'individual' },

  // Booking windows (Bangladesh Standard Time, minutes from midnight)
  WINDOWS: {
    weekday: [[17 * 60, 20 * 60]],
    weekend: [[9 * 60, 13 * 60], [17 * 60, 20 * 60]]
  },
  // Batch sessions: Sunday nights only, fixed start times (every 90 minutes)
  BATCH: { days: [0], windows: [[17 * 60, 20 * 60]], step: 90 },
  SLOT_STEP_MIN: 30,     // start times every 30 minutes
  BOOK_AHEAD_DAYS: 45    // how far ahead students can request
};
