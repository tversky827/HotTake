/**
 * Types mirroring the Postgres composite types / RPC results in
 * supabase/migrations/*_api_read.sql. Keep in sync with the SQL.
 */
export type Rating = 1 | 2 | 3 | 4 | 5;
export type PostKind = 'take' | 'challenge' | 'debate';
export type ModerationStatus = 'published' | 'under_review' | 'removed';
export type FeedType = 'for_you' | 'trending' | 'following' | 'latest';
export type DiscoverList = 'trending' | 'controversial' | 'top_rated' | 'newest';

export type PostCard = {
  id: string;
  kind: PostKind;
  parent_post_id: string | null;
  parent_body: string | null;
  category_id: number;
  category_slug: string;
  category_name: string;
  body: string;
  is_anonymous: boolean;
  image_path: string | null;
  link_url: string | null;
  is_sponsored: boolean;
  moderation_status: ModerationStatus;
  created_at: string;
  /** Always null for anonymous posts — enforced by the server. */
  author_id: string | null;
  author_username: string | null;
  author_display_name: string | null;
  author_avatar_path: string | null;
  author_is_verified: boolean;
  is_mine: boolean;
  rating_count: number;
  avg_rating: number | null;
  r1: number;
  r2: number;
  r3: number;
  r4: number;
  r5: number;
  comment_count: number;
  challenge_count: number;
  share_count: number;
  /** Null until enough ratings exist. */
  controversy: number | null;
  my_rating: Rating | null;
  cursor_score: number;
  // ---- Arena (supabase/migrations/*_arena.sql) ----
  /** True only for public takes by a Verified Personality. */
  author_is_personality: boolean;
  author_public_role: string | null;
  subcategory_id: number | null;
  subcategory_name: string | null;
  agree_count: number;
  disagree_count: number;
  undecided_count: number;
  /** Only populated on personality takes. */
  my_agreement: Agreement | null;
  debate_id: string | null;
  debate_topic: string | null;
  debate_round_type: DebateRoundType | null;
  debate_side: BattleSide | null;
};

export type RatingResult = Pick<PostCard, 'rating_count' | 'avg_rating' | 'r1' | 'r2' | 'r3' | 'r4' | 'r5' | 'controversy' | 'my_rating'>;

export type CommentCard = {
  id: string;
  post_id: string | null;
  battle_id: string | null;
  parent_id: string | null;
  depth: number;
  body: string | null;
  is_anonymous: boolean;
  is_deleted: boolean;
  author_id: string | null;
  author_username: string | null;
  author_display_name: string | null;
  author_avatar_path: string | null;
  author_is_verified: boolean;
  is_mine: boolean;
  is_op: boolean;
  like_count: number;
  reply_count: number;
  liked_by_me: boolean;
  created_at: string;
  cursor_score: number;
};

export type ProfileCard = {
  id: string;
  username: string;
  display_name: string | null;
  bio: string | null;
  avatar_path: string | null;
  is_verified: boolean;
  is_creator: boolean;
  created_at: string;
  follower_count: number;
  following_count: number;
  take_count: number;
  ratings_received: number;
  avg_rating_received: number | null;
  reputation: number;
  best_post_id: string | null;
  is_me: boolean;
  i_follow: boolean;
  follows_me: boolean;
  i_blocked: boolean;
  i_muted: boolean;
  is_personality: boolean;
};

export type MyAccount = {
  id: string;
  username: string | null;
  display_name: string | null;
  bio: string | null;
  avatar_path: string | null;
  role: 'user' | 'moderator' | 'admin';
  status: 'active' | 'suspended' | 'banned' | 'deleted';
  suspended_until: string | null;
  is_verified: boolean;
  is_creator: boolean;
  onboarded_at: string | null;
  username_changed_at: string | null;
  interests: number[];
};

export type Category = { id: number; slug: string; name: string; emoji: string | null; sort_order: number };

export type NotificationType =
  | 'comment' | 'reply' | 'challenge' | 'follow' | 'rating_milestone'
  | 'battle_won' | 'battle_engagement' | 'moderation' | 'daily_debate'
  | 'debate_invite' | 'debate_round' | 'debate_result' | 'personality_status';

export type NotificationItem = {
  id: string;
  type: NotificationType;
  created_at: string;
  read_at: string | null;
  post_id: string | null;
  comment_id: string | null;
  battle_id: string | null;
  data: Record<string, unknown>;
  actor_id: string | null;
  actor_username: string | null;
  actor_display_name: string | null;
  actor_avatar_path: string | null;
  post_preview: string | null;
  debate_id: string | null;
};

export type UserSettings = {
  default_post_visibility: 'public' | 'anonymous';
  notify_comments: boolean;
  notify_replies: boolean;
  notify_challenges: boolean;
  notify_follows: boolean;
  notify_milestones: boolean;
  notify_battles: boolean;
  notify_daily_debate: boolean;
  push_enabled: boolean;
  analytics_opt_in: boolean;
};

export type UserListItem = { id: string; username: string; display_name: string | null; avatar_path: string | null; is_verified?: boolean };

export type ReportReason = 'harassment' | 'hate' | 'violence' | 'spam' | 'sexual' | 'impersonation' | 'personal_info' | 'other';
export type ReportTarget = 'post' | 'comment' | 'user' | 'battle';

/** Keyset cursor shared by all paginated RPCs. */
export type Cursor = { score: number; id: string } | null;

// ---- Battles (supabase/migrations/*_battle_cards.sql) -----------------------
export type BattleSide = 'a' | 'b';
export type BattleStatus = 'open' | 'voting' | 'closed' | 'cancelled';
export type BattleFilter = 'active' | 'open' | 'voting' | 'closed' | 'mine';

export type BattleCard = {
  id: string;
  topic: string;
  status: BattleStatus;
  category_id: number | null;
  category_name: string | null;
  created_at: string;
  voting_ends_at: string | null;
  voting_hours: number;
  total_votes: number;
  /** Null until the viewer votes, is a participant, or the battle closes. */
  votes_a: number | null;
  votes_b: number | null;
  votes_visible: boolean;
  comment_count: number;
  winner_side: BattleSide | null;
  is_sponsored: boolean;
  sponsor_name: string | null;
  a_user_id: string | null;
  a_username: string | null;
  a_display_name: string | null;
  a_avatar_path: string | null;
  a_is_verified: boolean;
  a_body: string | null;
  b_user_id: string | null;
  b_username: string | null;
  b_display_name: string | null;
  b_avatar_path: string | null;
  b_is_verified: boolean;
  b_body: string | null;
  invited_username: string | null;
  my_vote: BattleSide | null;
  my_side: BattleSide | null;
  can_join: boolean;
};

// ---- Daily debate ------------------------------------------------------------
export type Stance = 'agree' | 'disagree' | 'nuanced';
export type DailyDebate = {
  id: string;
  debate_date: string;
  question: string;
  description: string | null;
  category_id: number | null;
  is_sponsored: boolean;
  sponsor_name: string | null;
  agree_count: number;
  disagree_count: number;
  nuanced_count: number;
  my_post_id: string | null;
};

// ---- Leaderboards ------------------------------------------------------------
export type LeaderboardBoard = 'takes' | 'debaters' | 'battles' | 'creators' | 'active';
export type LeaderboardPeriod = 'daily' | 'weekly' | 'all';
export type LeaderboardRow = {
  rank: number;
  /** Null for anonymous takes on the takes board. */
  user_id: string | null;
  username: string | null;
  display_name: string | null;
  avatar_path: string | null;
  is_verified: boolean | null;
  post_id: string | null;
  value: number;
  label: string | null;
};

// ---- The Arena -----------------------------------------------------------------
export type Agreement = 'agree' | 'disagree' | 'undecided';
export type AgreementResult = { agree_count: number; disagree_count: number; undecided_count: number; my_agreement: Agreement | null };
export type ArenaSort = 'trending' | 'discussed' | 'controversial' | 'top' | 'latest';
export type DebateRoundType = 'opening' | 'rebuttal' | 'final';

export type Subcategory = { id: number; slug: string; name: string };
export type ArenaCategory = {
  id: number;
  slug: string;
  name: string;
  description: string | null;
  color: string | null;
  icon: string | null;
  sort_order: number;
  subcategories: Subcategory[];
};

export type PersonalitySort = 'trending' | 'followers' | 'new' | 'featured';
export type PersonalityListItem = {
  id: string;
  username: string;
  display_name: string | null;
  avatar_path: string | null;
  cover_path: string | null;
  public_role: string | null;
  affiliation: string | null;
  is_verified: boolean;
  category_ids: number[];
  follower_count: number;
  take_count: number;
  trending_score: number;
  is_featured: boolean;
  i_follow: boolean;
};

export type PersonalityLink = { label?: string | null; url: string };
export type PersonalityDetail = {
  id: string;
  public_role: string | null;
  affiliation: string | null;
  cover_path: string | null;
  links: PersonalityLink[];
  verified_at: string | null;
  categories: Array<{ id: number; slug: string; name: string; color: string | null }>;
  take_count: number;
  debate_count: number;
  battle_count: number;
  ratings_received: number;
  avg_quality: number | null;
  agree_total: number;
  disagree_total: number;
  undecided_total: number;
  trending_score: number;
};

export type PersonalityApplicationStatus = 'pending' | 'approved' | 'rejected' | 'withdrawn';
export type MyPersonalityStatus = {
  is_personality: boolean;
  application_id: string | null;
  application_status: PersonalityApplicationStatus | null;
  review_note: string | null;
  submitted_at: string | null;
  reviewed_at: string | null;
};

export type DebateStatus = 'invited' | 'active' | 'voting' | 'closed' | 'declined' | 'cancelled';
export type DebateFilter = 'active' | 'closed' | 'mine' | 'invites' | 'all';
export type DebateSideInfo = {
  user_id: string;
  username: string;
  display_name: string | null;
  avatar_path: string | null;
  public_role: string | null;
  position: string | null;
  accepted: boolean;
};
export type ArenaDebate = {
  id: string;
  topic: string;
  category_id: number;
  category_name: string;
  category_color: string | null;
  subcategory_name: string | null;
  status: DebateStatus;
  include_finals: boolean;
  voting_ends_at: string | null;
  created_at: string;
  updated_at: string;
  side_a: DebateSideInfo;
  side_b: DebateSideInfo;
  round_count: number;
  next_side: BattleSide | null;
  is_participant: boolean;
  my_role: BattleSide | null;
  votes_visible: boolean;
  /** Null until the split is visible to this viewer (they voted, take part, or voting closed). */
  votes_a: number | null;
  votes_b: number | null;
  total_votes: number;
  my_vote: BattleSide | null;
  i_follow: boolean;
  follower_count: number;
  quality_a: number | null;
  quality_b: number | null;
  is_featured: boolean;
};

export type PersonalityAnalytics = {
  days: number;
  followers_total: number;
  followers_gained: number;
  posts_in_period: number;
  ratings_total: number;
  avg_quality: number | null;
  agree: number;
  disagree: number;
  undecided: number;
  comments_total: number;
  challenges_total: number;
  shares_total: number;
  engagement_per_post: number | null;
  debate_invites: number;
  debates_participated: number;
  debates_won: number;
  /** We do not track impressions; the UI must not show views. */
  views_tracked: false;
  daily: Array<{ day: string; followers_gained: number; ratings: number; agreement_votes: number; comments: number }> | null;
  top_posts: Array<{
    id: string; body: string; rating_count: number; avg_rating: number | null;
    agree_count: number; disagree_count: number; undecided_count: number; comment_count: number; share_count: number;
  }>;
};
