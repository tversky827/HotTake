-- =============================================================================
-- HOT TAKE — The Arena (part 1 of 2): enum values.
-- Kept in their own migration because a new enum value can't be used in the
-- same transaction that adds it.
-- =============================================================================
alter type public.post_kind add value if not exists 'debate';            -- a round in a Host vs Host debate
alter type public.notification_type add value if not exists 'debate_invite';
alter type public.notification_type add value if not exists 'debate_round';
alter type public.notification_type add value if not exists 'debate_result';
alter type public.notification_type add value if not exists 'personality_status';
