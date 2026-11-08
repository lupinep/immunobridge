import ServiceWorker from '../components/ServiceWorker';
import './globals.css';

export const metadata = {
  title: 'ImmunoBridge',
  description: 'Clinical English ↔ Hausa translation for immunization campaigns in Nasarawa State, Nigeria.',
  manifest: '/manifest.json',
  appleWebApp: { capable: true, title: 'ImmunoBridge', statusBarStyle: 'default' },
  icons: { icon: '/favicon.ico', apple: '/icon-192.png' },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#E5F3EF',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        {children}
        <ServiceWorker />
      </body>
    </html>
  );
}
