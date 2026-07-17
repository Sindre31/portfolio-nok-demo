import type { MetadataRoute } from 'next';

// Installable-PWA manifest. Contains only app branding — no user data. On
// iOS, an installed app's storage is exempt from Safari's 7-day eviction of
// localStorage, which is the main reason to install this.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Portfolio / NOK',
    short_name: 'Portfolio',
    start_url: '/',
    display: 'standalone',
    background_color: '#0A0D10',
    theme_color: '#0D1114',
    icons: [
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' },
      { src: '/apple-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  };
}
