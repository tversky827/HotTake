'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { supabaseServer } from '@/lib/supabase';
import { safeBack, untilFromDuration, withFlash } from '@/lib/flash';

// Every action is a thin call to an admin_* RPC. Permissions, validation and
// audit logging all happen in Postgres; this file only shapes form input.

type Rpc = { name: string; args: Record<string, unknown> };

const str = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === 'string' && v.trim() !== '' ? v.trim() : null;
};

async function run(form: FormData, rpc: Rpc | (() => Rpc | string), okMessage: string): Promise<never> {
  const back = safeBack(form.get('back'));
  const call = typeof rpc === 'function' ? rpc() : rpc;
  if (typeof call === 'string') redirect(withFlash(back, 'error', call));
  const sb = await supabaseServer();
  const { error } = await sb.rpc(call.name, call.args);
  revalidatePath(back.split('?')[0]);
  redirect(withFlash(back, error ? 'error' : 'ok', error ? error.message : okMessage));
}

// ---- auth ---------------------------------------------------------------
export async function signIn(form: FormData) {
  const sb = await supabaseServer();
  const { error } = await sb.auth.signInWithPassword({ email: str(form, 'email') ?? '', password: str(form, 'password') ?? '' });
  if (error) redirect(withFlash('/login', 'error', 'Wrong email or password.'));
  redirect('/');
}

export async function signOut() {
  const sb = await supabaseServer();
  await sb.auth.signOut();
  redirect('/login');
}

// ---- content ------------------------------------------------------------
export async function setContentStatus(form: FormData) {
  const status = str(form, 'status');
  return run(form, () =>
    status === 'removed' && !str(form, 'reason')
      ? 'Give a reason for removing this. The author is told.'
      : { name: 'admin_set_content_status', args: { p_target_type: str(form, 'target_type'), p_target_id: str(form, 'target_id'), p_status: status, p_reason: str(form, 'reason') } },
    status === 'removed' ? 'Content removed.' : 'Content restored.');
}

export async function dismissReport(form: FormData) {
  return run(form, { name: 'admin_dismiss_report', args: { p_report_id: str(form, 'report_id'), p_note: str(form, 'note') } }, 'Report dismissed.');
}

export async function actOnAuthor(form: FormData) {
  const status = str(form, 'status');
  return run(form, () => {
    const until = status === 'suspended' ? untilFromDuration(str(form, 'duration')) : null;
    if (status === 'suspended' && !until) return 'Pick a suspension length.';
    return { name: 'admin_act_on_author', args: { p_target_type: str(form, 'target_type'), p_target_id: str(form, 'target_id'), p_status: status, p_until: until, p_reason: str(form, 'reason') } };
  }, status === 'banned' ? 'Author banned.' : 'Author suspended.');
}

export async function revealAuthor(form: FormData) {
  const back = safeBack(form.get('back'));
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc('admin_reveal_author', {
    p_target_type: str(form, 'target_type'), p_target_id: str(form, 'target_id'), p_reason: str(form, 'reason'),
  });
  if (error) redirect(withFlash(back, 'error', error.message));
  const row = Array.isArray(data) ? data[0] : data;
  redirect(withFlash(back, 'ok', `Author: @${row?.username ?? 'unknown'} (this reveal has been logged)`));
}

// ---- users --------------------------------------------------------------
export async function setUserStatus(form: FormData) {
  const status = str(form, 'status');
  return run(form, () => {
    const until = status === 'suspended' ? untilFromDuration(str(form, 'duration')) : null;
    if (status === 'suspended' && !until) return 'Pick a suspension length.';
    if (status !== 'active' && !str(form, 'reason')) return 'Give a reason.';
    return { name: 'admin_set_user_status', args: { p_user_id: str(form, 'user_id'), p_status: status, p_until: until, p_reason: str(form, 'reason') } };
  }, status === 'active' ? 'User reinstated.' : status === 'banned' ? 'User banned.' : 'User suspended.');
}

export async function setUserFlags(form: FormData) {
  const bool = (k: string) => (form.get(k) === null ? null : form.get(k) === 'true');
  return run(form, {
    name: 'admin_set_user_flags',
    args: { p_user_id: str(form, 'user_id'), p_is_verified: bool('is_verified'), p_is_creator: bool('is_creator'), p_role: str(form, 'role'), p_reason: str(form, 'reason') },
  }, 'User updated.');
}

// ---- appeals ------------------------------------------------------------
export async function resolveAppeal(form: FormData) {
  return run(form, { name: 'admin_resolve_appeal', args: { p_appeal_id: str(form, 'appeal_id'), p_overturn: form.get('overturn') === 'true', p_note: str(form, 'note') } }, 'Appeal resolved.');
}

// ---- daily debates & categories ------------------------------------------
export async function upsertDailyDebate(form: FormData) {
  return run(form, () => {
    const date = str(form, 'date');
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return 'Pick a date.';
    const q = str(form, 'question');
    if (!q || q.length < 5 || q.length > 200) return 'The question must be 5–200 characters.';
    const cat = str(form, 'category_id');
    return { name: 'admin_upsert_daily_debate', args: { p_date: date, p_question: q, p_description: str(form, 'description'), p_category_id: cat ? Number(cat) : null, p_sponsor_name: str(form, 'sponsor_name') } };
  }, 'Daily Debate saved.');
}

export async function upsertCategory(form: FormData) {
  return run(form, () => {
    const slug = str(form, 'slug');
    if (!slug || !/^[a-z0-9-]{2,32}$/.test(slug)) return 'Slug: 2–32 lowercase letters, numbers or dashes.';
    return { name: 'admin_upsert_category', args: { p_slug: slug, p_name: str(form, 'name'), p_sort_order: Number(str(form, 'sort_order') ?? 100), p_is_active: form.get('is_active') === 'true' } };
  }, 'Category saved.');
}
