import { supabase } from '../supabase';

const PAGE_SIZE = 500;
const FOLLOW_UP_REVIEW_DAYS = 7;
const FOLLOW_UP_STATUSES = new Set(['completed', 'no_activity', 'not_done']);

const fetchAllPages = async (createQuery) => {
  const rows = [];
  let page = 0;

  while (true) {
    const from = page * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;
    const { data, error } = await createQuery()
      .order('id', { ascending: true })
      .range(from, to);
    if (error) throw error;

    const pageRows = data || [];
    rows.push(...pageRows);
    if (pageRows.length < PAGE_SIZE) return rows;
    page += 1;
  }
};

export const listFarmerFollowUpState = async () => {
  const resolvedAfter = new Date(
    Date.now() - FOLLOW_UP_REVIEW_DAYS * 24 * 60 * 60 * 1000
  ).toISOString();
  const [pending, recentlyResolved] = await Promise.all([
    fetchAllPages(() =>
      supabase
        .from('farmer_followups')
        .select('id, farmer_id, title, due_date, note, status, created_at, resolved_at')
        .eq('status', 'pending')
        .order('due_date', { ascending: true })
    ),
    fetchAllPages(() =>
      supabase
        .from('farmer_followups')
        .select('id, farmer_id, status, resolved_at')
        .in('status', Array.from(FOLLOW_UP_STATUSES))
        .gte('resolved_at', resolvedAfter)
        .order('resolved_at', { ascending: false })
    ),
  ]);
  return { pending, recentlyResolved };
};

export const createFarmerFollowUp = async ({ farmerId, title, dueDate, note }) => {
  const { data, error } = await supabase
    .from('farmer_followups')
    .insert({
      farmer_id: farmerId,
      title: String(title || '').trim(),
      due_date: dueDate,
      note: String(note || '').trim(),
    })
    .select('id, farmer_id, title, due_date, note, status, created_at, resolved_at')
    .single();

  if (error) throw error;
  return data;
};

export const updateFarmerFollowUp = async (id, updates) => {
  const payload = {};
  if (updates.title !== undefined) payload.title = String(updates.title).trim();
  if (updates.dueDate !== undefined) payload.due_date = updates.dueDate;
  if (updates.note !== undefined) payload.note = String(updates.note).trim();
  if (updates.status !== undefined) {
    if (!FOLLOW_UP_STATUSES.has(updates.status)) {
      throw new Error('สถานะงานติดตามไม่ถูกต้อง');
    }
    payload.status = updates.status;
  }

  const { data, error } = await supabase
    .from('farmer_followups')
    .update(payload)
    .eq('id', id)
    .select('id, farmer_id, title, due_date, note, status, created_at, resolved_at')
    .single();

  if (error) throw error;
  return data;
};
