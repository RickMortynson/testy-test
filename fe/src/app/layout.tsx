import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Event Dashboard',
  description: 'Realtime event feed demo',
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
