import { supabase } from '../supabase';
import type {
  BattleCard, BattleFilter, BattleSide, DailyDebate, LeaderboardBoard, LeaderboardPeriod, LeaderboardRow, Stance,
  Category, CommentCard, Cursor, DiscoverList, FeedType, MyAccount, NotificationItem, PostCard, ProfileCard,
  Rating, RatingResult, ReportReason, ReportTarget, UserListItem, UserSettings,
  Agreement, AgreementResult, ArenaCategory, ArenaDebate, ArenaSort, DebateFilter, MyPersonalityStatus,
  PersonalityAnalytics, PersonalityDetail, PersonalityLink, PersonalityListItem, PersonalitySort, Subcategory,
} from './types';

/**
 * Thin typed wrappers over the Supabase RPC API. All business rules live on
 * the server; these just shape arguments and results.
 */
export const PAGE_SIZE = 20;

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

const cursorArgs = (c: Cursor) => ({ p_cursor_score: c?.score ?? null, p_cursor_id: c?.id ?? null });

export const nextCursor = <T extends { cursor_score: number; id: string }>(page: T[], size = PAGE_SIZE): Cursor =>
  page.length < size ? null : { score: page[page.length - 1].cursor_score, id: page[page.length - 1].id };

// ---- Feeds & posts ---------------------------------------------------------
export const api = {
  getFeed: (feed: FeedType, cursor: Cursor) =>
    rpc<PostCard[]>('get_feed', { p_feed: feed, ...cursorArgs(cursor), p_limit: PAGE_SIZE }),

  getDiscover: (list: DiscoverList, cursor: Cursor, categoryId?: number | null) =>
    rpc<PostCard[]>('get_discover', { p_list: list, p_category_id: categoryId ?? null, ...cursorArgs(cursor), p_limit: PAGE_SIZE }),

  getPost: async (id: string) => {
    const row = await rpc<PostCard | null>('get_post', { p_post_id: id });
    return row && row.id ? row : null;
  },

  getChallenges: (postId: string, cursor: Cursor) =>
    rpc<PostCard[]>('get_challenges', { p_post_id: postId, ...cursorArgs(cursor), p_limit: PAGE_SIZE }),

  getUserPosts: (userId: string, kind: 'take' | 'challenge', includeAnonymous: boolean, cursor: Cursor) =>
    rpc<PostCard[]>('get_user_posts', {
      p_user_id: userId, p_kind: kind, p_include_anonymous: includeAnonymous, ...cursorArgs(cursor), p_limit: PAGE_SIZE,
    }),

  searchPosts: (q: string, cursor: Cursor) =>
    rpc<PostCard[]>('search_posts', { p_query: q, ...cursorArgs(cursor), p_limit: PAGE_SIZE }),

  createPost: (input: {
    body: string; categoryId: number; isAnonymous: boolean; parentPostId?: string | null;
    imagePath?: string | null; linkUrl?: string | null; dailyDebateId?: string | null; stance?: Stance | null;
    subcategoryId?: number | null;
  }) =>
    rpc<string>('create_post', {
      p_body: input.body,
      p_category_id: input.categoryId,
      p_is_anonymous: input.isAnonymous,
      p_parent_post_id: input.parentPostId ?? null,
      p_image_path: input.imagePath ?? null,
      p_link_url: input.linkUrl ?? null,
      p_daily_debate_id: input.dailyDebateId ?? null,
      p_stance: input.stance ?? null,
      p_subcategory_id: input.subcategoryId ?? null,
    }),

  deletePost: (id: string) => rpc<void>('delete_post', { p_post_id: id }),

  ratePost: async (id: string, value: Rating) => {
    const rows = await rpc<RatingResult[]>('rate_post', { p_post_id: id, p_value: value });
    return rows[0];
  },

  clearRating: (id: string) => rpc<void>('clear_rating', { p_post_id: id }),

  recordShare: (id: string, channel?: string) => rpc<void>('record_share', { p_post_id: id, p_channel: channel ?? null }),

  // ---- Comments -------------------------------------------------------------
  getComments: (postId: string, sort: 'top' | 'newest', cursor: Cursor) =>
    rpc<CommentCard[]>('get_comments', { p_post_id: postId, p_sort: sort, ...cursorArgs(cursor), p_limit: PAGE_SIZE }),

  getReplies: (commentId: string, after?: string | null) =>
    rpc<CommentCard[]>('get_replies', { p_comment_id: commentId, p_after: after ?? null, p_limit: 50 }),

  createComment: (input: { body: string; postId?: string | null; battleId?: string | null; parentId?: string | null }) =>
    rpc<string>('create_comment', {
      p_body: input.body,
      p_post_id: input.parentId ? null : input.postId ?? null,
      p_battle_id: input.parentId ? null : input.battleId ?? null,
      p_parent_id: input.parentId ?? null,
    }),

  getBattleComments: (battleId: string, sort: 'top' | 'newest', cursor: Cursor) =>
    rpc<CommentCard[]>('get_comments', { p_battle_id: battleId, p_sort: sort, ...cursorArgs(cursor), p_limit: PAGE_SIZE }),

  deleteComment: (id: string) => rpc<void>('delete_comment', { p_comment_id: id }),
  toggleCommentLike: (id: string) => rpc<boolean>('toggle_comment_like', { p_comment_id: id }),

  // ---- Battles --------------------------------------------------------------
  getBattles: (filter: BattleFilter, before: string | null) =>
    rpc<BattleCard[]>('get_battles', { p_status: filter, p_before: before, p_limit: PAGE_SIZE }),
  getBattle: async (id: string) => {
    const row = await rpc<BattleCard | null>('get_battle', { p_battle_id: id });
    return row && row.id ? row : null;
  },
  getUserBattles: (userId: string, before: string | null) =>
    rpc<BattleCard[]>('get_user_battles', { p_user_id: userId, p_before: before, p_limit: PAGE_SIZE }),
  createBattle: (input: { topic: string; body: string; categoryId?: number | null; invitedUserId?: string | null; votingHours?: number }) =>
    rpc<string>('create_battle', {
      p_topic: input.topic,
      p_body: input.body,
      p_category_id: input.categoryId ?? null,
      p_invited_user_id: input.invitedUserId ?? null,
      p_voting_hours: input.votingHours ?? 24,
    }),
  joinBattle: (id: string, body: string) => rpc<void>('join_battle', { p_battle_id: id, p_body: body }),
  voteBattle: async (id: string, side: BattleSide) => {
    const rows = await rpc<Array<{ votes_a: number; votes_b: number; my_vote: BattleSide }>>('vote_battle', { p_battle_id: id, p_side: side });
    return rows[0];
  },

  // ---- Daily debate & leaderboards -------------------------------------------
  getDailyDebate: async () => {
    const rows = await rpc<DailyDebate[]>('get_daily_debate', { p_date: null });
    return rows[0] ?? null;
  },
  getDailyDebatePosts: (debateId: string, stance: Stance | null, cursor: Cursor) =>
    rpc<PostCard[]>('get_daily_debate_posts', { p_debate_id: debateId, p_stance: stance, ...cursorArgs(cursor), p_limit: PAGE_SIZE }),
  getLeaderboard: (board: LeaderboardBoard, period: LeaderboardPeriod) =>
    rpc<LeaderboardRow[]>('get_leaderboard', { p_board: board, p_period: period, p_limit: 50 }),

  // ---- Profiles & social ----------------------------------------------------
  getMyAccount: async () => {
    const rows = await rpc<MyAccount[]>('get_my_account');
    return rows[0] ?? null;
  },
  getProfile: async (username: string) => {
    const row = await rpc<ProfileCard | null>('get_profile', { p_username: username });
    return row && row.id ? row : null;
  },
  getProfileById: async (id: string) => {
    const row = await rpc<ProfileCard | null>('get_profile', { p_user_id: id });
    return row && row.id ? row : null;
  },
  searchUsers: (q: string) => rpc<UserListItem[]>('search_users', { p_query: q, p_limit: 20 }),
  checkUsername: (username: string) => rpc<'available' | 'taken' | 'reserved' | 'inappropriate' | 'invalid_format'>('check_username', { p_username: username }),

  completeOnboarding: (input: { username: string; displayName: string; interests: number[]; bio?: string | null; avatarPath?: string | null }) =>
    rpc<void>('complete_onboarding', {
      p_username: input.username,
      p_display_name: input.displayName,
      p_interests: input.interests,
      p_bio: input.bio ?? null,
      p_avatar_path: input.avatarPath ?? null,
      p_accept_terms: true,
    }),
  updateProfile: (input: { displayName: string; bio?: string | null; avatarPath?: string | null }) =>
    rpc<void>('update_profile', { p_display_name: input.displayName, p_bio: input.bio ?? null, p_avatar_path: input.avatarPath ?? null }),
  changeUsername: (username: string) => rpc<void>('change_username', { p_username: username }),
  setInterests: (ids: number[]) => rpc<void>('set_interests', { p_interests: ids }),

  follow: (userId: string) => rpc<void>('follow_user', { p_user_id: userId }),
  unfollow: (userId: string) => rpc<void>('unfollow_user', { p_user_id: userId }),
  block: (userId: string) => rpc<void>('block_user', { p_user_id: userId }),
  unblock: (userId: string) => rpc<void>('unblock_user', { p_user_id: userId }),
  mute: (userId: string) => rpc<void>('mute_user', { p_user_id: userId }),
  unmute: (userId: string) => rpc<void>('unmute_user', { p_user_id: userId }),
  getBlocked: () => rpc<UserListItem[]>('get_blocked_users'),
  getMuted: () => rpc<UserListItem[]>('get_muted_users'),
  setConversationMuted: (postId: string, muted: boolean) => rpc<void>('set_conversation_muted', { p_post_id: postId, p_muted: muted }),

  report: (target: ReportTarget, id: string, reason: ReportReason, details?: string) =>
    rpc<void>('report_content', { p_target_type: target, p_target_id: id, p_reason: reason, p_details: details ?? null }),
  submitAppeal: (message: string) => rpc<string>('submit_appeal', { p_message: message }),

  // ---- Settings & notifications --------------------------------------------
  getCategories: () => rpc<Category[]>('get_categories'),
  getSettings: async () => {
    const { data, error } = await supabase.from('user_settings').select('*').single();
    if (error) throw error;
    return data as UserSettings;
  },
  updateSettings: (patch: Partial<UserSettings>) => rpc<void>('update_settings', { p_settings: patch }),

  getNotifications: (before?: string | null) =>
    rpc<NotificationItem[]>('get_notifications', { p_before: before ?? null, p_limit: 30 }),
  getUnreadCount: () => rpc<number>('get_unread_notification_count'),
  markNotificationsRead: (ids?: string[]) => rpc<void>('mark_notifications_read', { p_ids: ids ?? null }),
  registerPushToken: (token: string, platform: 'ios' | 'android') => rpc<void>('register_push_token', { p_token: token, p_platform: platform }),
  registerDevice: (deviceId: string) => rpc<void>('register_device', { p_device_id: deviceId }),
  trackEvents: (events: unknown[]) => rpc<void>('track_events', { p_events: events }),

  // ---- The Arena ------------------------------------------------------------
  getArenaCategories: () => rpc<ArenaCategory[]>('get_arena_categories'),
  getSubcategories: (categoryId: number) => rpc<Subcategory[]>('get_subcategories', { p_category_id: categoryId }),
  getArenaFeed: (sort: ArenaSort, cursor: Cursor, opts?: { categoryId?: number | null; subcategoryId?: number | null; includeRounds?: boolean }) =>
    rpc<PostCard[]>('get_arena_feed', {
      p_sort: sort,
      p_category_id: opts?.categoryId ?? null,
      p_subcategory_id: opts?.subcategoryId ?? null,
      ...cursorArgs(cursor),
      p_limit: PAGE_SIZE,
      p_include_rounds: opts?.includeRounds ?? false,
    }),
  getPersonalities: (opts?: { categoryId?: number | null; sort?: PersonalitySort; limit?: number; offset?: number }) =>
    rpc<PersonalityListItem[]>('get_personalities', {
      p_category_id: opts?.categoryId ?? null,
      p_sort: opts?.sort ?? 'trending',
      p_limit: opts?.limit ?? 20,
      p_offset: opts?.offset ?? 0,
    }),
  getPersonality: async (userId: string) => {
    const rows = await rpc<PersonalityDetail[]>('get_personality', { p_user_id: userId });
    return rows[0] ?? null;
  },
  getPersonalityBattles: (categoryId?: number | null) =>
    rpc<BattleCard[]>('get_personality_battles', { p_category_id: categoryId ?? null, p_limit: 20 }),

  setAgreement: async (postId: string, stance: Agreement) => {
    const rows = await rpc<AgreementResult[]>('set_agreement', { p_post_id: postId, p_stance: stance });
    return rows[0];
  },
  clearAgreement: async (postId: string) => {
    const rows = await rpc<AgreementResult[]>('clear_agreement', { p_post_id: postId });
    return rows[0];
  },

  getMyPersonalityStatus: async () => {
    const rows = await rpc<MyPersonalityStatus[]>('get_my_personality_status');
    return rows[0] ?? null;
  },
  submitPersonalityApplication: (input: {
    publicRole: string; affiliation?: string | null; links: PersonalityLink[]; categoryIds: number[]; evidence: string;
  }) =>
    rpc<string>('submit_personality_application', {
      p_public_role: input.publicRole,
      p_affiliation: input.affiliation ?? null,
      p_links: input.links,
      p_category_ids: input.categoryIds,
      p_evidence: input.evidence,
    }),
  withdrawPersonalityApplication: () => rpc<void>('withdraw_personality_application'),
  updatePersonalityProfile: (input: {
    publicRole: string; affiliation?: string | null; links: PersonalityLink[]; coverPath?: string | null; categoryIds: number[];
  }) =>
    rpc<void>('update_personality_profile', {
      p_public_role: input.publicRole,
      p_affiliation: input.affiliation ?? null,
      p_links: input.links,
      p_cover_path: input.coverPath ?? null,
      p_category_ids: input.categoryIds,
    }),
  getPersonalityAnalytics: (days = 30) => rpc<PersonalityAnalytics>('get_personality_analytics', { p_days: days }),

  getDebates: (filter: DebateFilter, opts?: { categoryId?: number | null; userId?: string | null; before?: string | null; limit?: number }) =>
    rpc<ArenaDebate[]>('get_debates', {
      p_filter: filter,
      p_category_id: opts?.categoryId ?? null,
      p_user_id: opts?.userId ?? null,
      p_before: opts?.before ?? null,
      p_limit: opts?.limit ?? PAGE_SIZE,
    }),
  getDebate: (id: string) => rpc<ArenaDebate | null>('get_debate', { p_debate_id: id }),
  getDebateRounds: (id: string) => rpc<PostCard[]>('get_debate_rounds', { p_debate_id: id }),
  createDebate: (input: {
    opponentId: string; topic: string; position: string; categoryId: number; subcategoryId?: number | null;
    includeFinals?: boolean; votingHours?: number;
  }) =>
    rpc<string>('create_debate', {
      p_opponent_id: input.opponentId,
      p_topic: input.topic,
      p_my_position: input.position,
      p_category_id: input.categoryId,
      p_subcategory_id: input.subcategoryId ?? null,
      p_include_finals: input.includeFinals ?? true,
      p_voting_hours: input.votingHours ?? 48,
    }),
  respondToDebate: (id: string, accept: boolean, position?: string | null) =>
    rpc<string>('respond_to_debate', { p_debate_id: id, p_accept: accept, p_position: position ?? null }),
  submitDebateRound: (id: string, body: string, linkUrl?: string | null) =>
    rpc<string>('submit_debate_round', { p_debate_id: id, p_body: body, p_link_url: linkUrl ?? null }),
  endDebate: (id: string) => rpc<void>('end_debate', { p_debate_id: id }),
  voteDebate: async (id: string, side: BattleSide) => {
    const rows = await rpc<Array<{ votes_a: number; votes_b: number; my_vote: BattleSide }>>('vote_debate', { p_debate_id: id, p_side: side });
    return rows[0];
  },
  setDebateFollow: (id: string, follow: boolean) => rpc<void>('set_debate_follow', { p_debate_id: id, p_follow: follow }),
};
