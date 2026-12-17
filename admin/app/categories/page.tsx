import { requireStaff } from '@/lib/staff';
import { supabaseServer } from '@/lib/supabase';
import { Flash, one, type SearchParams } from '@/components/Flash';
import { upsertCategory } from '../actions';

type Category = { id: number; slug: string; name: string; sort_order: number; is_active: boolean; post_count: number };

export default async function Categories({ searchParams }: { searchParams: SearchParams }) {
  const staff = await requireStaff();
  const isAdmin = staff.role === 'admin';
  const sp = await searchParams;
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc('admin_list_categories');
  const rows = (data ?? []) as Category[];
  return (
    <>
      <h1>Categories</h1>
      <Flash ok={one(sp.ok)} error={one(sp.error) ?? error?.message} />
      {!isAdmin ? <p className="muted">Only admins can change categories.</p> : null}
      <table>
        <thead><tr><th>Name</th><th>Slug</th><th>Order</th><th>Takes</th><th>Status</th></tr></thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.id}>
              <td colSpan={isAdmin ? 5 : undefined}>
                {isAdmin ? (
                  <form action={upsertCategory} className="inline">
                    <input type="hidden" name="back" value="/categories" />
                    <input name="name" defaultValue={c.name} required aria-label="Name" />
                    <input name="slug" defaultValue={c.slug} readOnly aria-label="Slug" style={{ width: 130 }} className="dim" />
                    <input name="sort_order" type="number" defaultValue={c.sort_order} aria-label="Sort order" style={{ width: 70 }} />
                    <span className="small dim" style={{ width: 70 }}>{c.post_count} takes</span>
                    <select name="is_active" defaultValue={String(c.is_active)} aria-label="Active"><option value="true">Active</option><option value="false">Hidden</option></select>
                    <button>Save</button>
                  </form>
                ) : c.name}
              </td>
              {!isAdmin ? <><td className="small">{c.slug}</td><td>{c.sort_order}</td><td>{c.post_count}</td><td>{c.is_active ? 'active' : 'hidden'}</td></> : null}
            </tr>
          ))}
        </tbody>
      </table>
      {isAdmin ? (
        <div className="card" style={{ marginTop: 20 }}>
          <h2 style={{ marginTop: 0 }}>Add a category</h2>
          <form action={upsertCategory} className="inline">
            <input type="hidden" name="back" value="/categories" />
            <input name="name" placeholder="Name" required />
            <input name="slug" placeholder="slug" pattern="[a-z0-9-]{2,32}" required />
            <input name="sort_order" type="number" defaultValue={100} style={{ width: 70 }} />
            <input type="hidden" name="is_active" value="true" />
            <button className="primary">Add</button>
          </form>
        </div>
      ) : null}
    </>
  );
}
