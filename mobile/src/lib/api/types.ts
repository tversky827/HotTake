/**
 * Types mirroring the Postgres composite types / RPC results in
 * supabase/migrations/*_api_read.sql. Keep in sync with the SQL.
 */
export type Rating = 1 | 2 | 3 | 4 | 5;
export type PostKind = 'take' | 'challenge';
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
  | 'battle_won' | 'battle_engagement' | 'moderation' | 'daily_debate';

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
