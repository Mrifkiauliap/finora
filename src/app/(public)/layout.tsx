import { PublicFooter } from '@/components/public/PublicFooter';
import { PublicNavbar } from '@/components/public/PublicNavbar';

export default function PublicLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[120] focus:inline-flex focus:items-center focus:h-10 focus:px-4 focus:rounded-lg focus:bg-[var(--accent-primary)] focus:text-[var(--accent-foreground)] focus:font-semibold focus:text-sm focus:shadow-[var(--overlay-shadow)]"
      >
        Langsung ke konten utama
      </a>
      <PublicNavbar />
      <main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none">
        {children}
      </main>
      <PublicFooter />
    </div>
  );
}
