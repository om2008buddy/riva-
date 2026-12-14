export const SUPABASE_URL = 'https://plfdlntvhzwkotnrshtm.supabase.co';
export const SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBsZmRsbnR2aHp3a290bnJzaHRtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY1Mjc2NTgsImV4cCI6MjExMjEwMzY1OH0.y2NTabMkrPtLeogWM7rZpl7P7bpWVd4UtnSCSa9L0VE';

export const PAYMENT_MODES = ['Cash', 'Card', 'Net Banking', 'UPI', 'Cheque'];

export const BUSINESSES = {
  riva_fashion: {
    id: 'riva_fashion',
    name: 'Riva Fashion Bazar',
    tagline: 'Apparel & Couture Billing Ledger',
    badge: 'RFB',
    logoSvg: `
      <svg viewBox="0 0 48 48" width="38" height="38" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <rect x="4" y="4" width="40" height="40" rx="11" stroke="currentColor" stroke-width="2"/>
        <path d="M14.5 33.5V14.5H24.2C28.4 14.5 31 16.8 31 20.3C31 23.2 29.1 25.2 26.2 25.8L32 33.5H26.9L21.7 26.2H18.7V33.5H14.5ZM18.7 22.6H23.8C25.6 22.6 26.7 21.7 26.7 20.3C26.7 18.8 25.6 18 23.8 18H18.7V22.6Z" fill="currentColor"/>
        <circle cx="34.5" cy="14.5" r="2.2" fill="currentColor"/>
      </svg>
    `,
  },
  shreenath_fancy_les: {
    id: 'shreenath_fancy_les',
    name: 'Shreenath Fancy Lace',
    tagline: 'Lace, Borders & Trims Ledger',
    badge: 'SFL',
    logoSvg: `
      <svg viewBox="0 0 48 48" width="38" height="38" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <path d="M24 5L28.8 11.2L36.5 9.8L37.5 17.5L43.2 22.2L39.4 29L41.2 36.5L33.6 38.4L29.8 44L24 40.2L18.2 44L14.4 38.4L6.8 36.5L8.6 29L4.8 22.2L10.5 17.5L11.5 9.8L19.2 11.2L24 5Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
        <circle cx="24" cy="24" r="9" stroke="currentColor" stroke-width="1.8"/>
        <path d="M24 18C26.2 20.5 27.3 22.5 27.3 24.3C27.3 26.2 25.8 27.8 24 27.8C22.2 27.8 20.7 26.2 20.7 24.3C20.7 22.5 21.8 20.5 24 18Z" fill="currentColor"/>
      </svg>
    `,
  },
};
