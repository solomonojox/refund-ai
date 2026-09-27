import type { Metadata } from 'next';
import AiStatus from '@/components/AiStatus';
import Nav from '@/components/Nav';
import './globals.css';

export const metadata: Metadata = {
  title: 'Refund help | WORKNOON',
  description: 'Request a refund and get a decision on your order.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="topbar">
          <div className="topbar__brand">
            <span className="brand">WORKNOON</span>
          </div>
          <Nav />
          <AiStatus />
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
