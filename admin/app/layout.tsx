import type { Metadata } from 'next';
import Link from 'next/link';
import './globals.css';
import { getStaff } from '@/lib/staff';
import { isConfigured } from '@/lib/supabase';
import { signOut } from './actions';

export const metadata: Metadata = { title: 'Hot Take Admin', robots: { index: false, follow: false } };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  if (!isConfigured) {
    return (
      <html lang="en"><body><div className="center"><div className="card">
        <h1>Not configured</h1>
        <p className="muted">Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY (see admin/.env.example).</p>
      </div></div></body></html>
    );
  }
  const staff = await getStaff();
  return (
    <html lang="en">
      <body>
        {staff ? (
          <div className="shell">
            <nav className="side" aria-label="Admin">
              <div className="brand"><img src="/logo.svg" alt="" width={24} height={24} style={{ verticalAlign: 'middle', marginRight: 6 }} />HOT TAKE ADMIN</div>
              <Link href="/">Overview</Link>
              <Link href="/reports">Reports</Link>
              <Link href="/review">Review queue</Link>
              <Link href="/users">Users</Link>
              <Link href="/appeals">Appeals</Link>
              <Link href="/debates">Daily Debates</Link>
              <Link href="/personalities">Personalities</Link>
              <Link href="/arena">Arena debates</Link>
              <Link href="/categories">Categories</Link>
              <Link href="/audit">Audit log</Link>
              <div className="who">
                @{staff.username} · {staff.role}
                <form action={signOut}><button style={{ marginTop: 8 }}>Sign out</button></form>
              </div>
            </nav>
            <main>{children}</main>
          </div>
        ) : (
          children
        )}
      </body>
    </html>
  );
}
