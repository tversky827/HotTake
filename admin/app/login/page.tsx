import { redirect } from 'next/navigation';
import { Flash, one, type SearchParams } from '@/components/Flash';
import { getStaff } from '@/lib/staff';
import { supabaseServer } from '@/lib/supabase';
import { signIn, signOut } from '../actions';

export default async function Login({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  if (await getStaff()) redirect('/');
  const sb = await supabaseServer();
  const { data } = await sb.auth.getUser();
  return (
    <div className="center">
      <div className="card" style={{ width: 360 }}>
        <h1>Hot Take Admin</h1>
        <Flash error={one(sp.error)} />
        {data.user ? (
          <>
            <p className="muted">This account doesn’t have moderator access.</p>
            <form action={signOut}><button>Sign out</button></form>
          </>
        ) : (
          <form action={signIn} className="stack">
            <input name="email" type="email" placeholder="Email" autoComplete="username" required />
            <input name="password" type="password" placeholder="Password" autoComplete="current-password" required />
            <button className="primary">Sign in</button>
            <p className="dim small">Use your Hot Take account. Only moderators and admins can get in.</p>
          </form>
        )}
      </div>
    </div>
  );
}
