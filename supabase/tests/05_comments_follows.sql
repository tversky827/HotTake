-- Commenting, replying, depth limits, likes, following, notifications prefs.
select tests.create_user('op_user') as op \gset
select tests.create_user('commenter1') as c1 \gset
select tests.create_user('commenter2') as c2 \gset

set role authenticated;
select tests.claims(:'op');
select public.create_post('Remote work is overrated.', 7::smallint) as post \gset

select tests.claims(:'c1');
select public.create_comment('Hard disagree — commutes are the overrated part.', :'post') as top \gset
select tests.claims(:'c2');
select public.create_comment('Depends on the job.', null, null, :'top') as reply1 \gset
select tests.claims(:'c1');
select public.create_comment('Fair.', null, null, :'reply1') as reply2 \gset
select tests.claims(:'c2');
select public.create_comment('Too deep?', null, null, :'reply2') as reply3 \gset

reset role;
select tests.ok((select depth from public.comments where id = :'reply2') = 2, 'depth 2 allowed');
select tests.ok((select depth from public.comments where id = :'reply3') = 2, 'replies beyond max depth are flattened');
select tests.ok((select comment_count from public.post_stats where post_id = :'post') = 4, 'post comment_count maintained');
select tests.ok((select reply_count from public.comments where id = :'top') = 1, 'reply_count maintained');
set role authenticated;

select tests.claims(:'op');
select tests.ok((select count(*) from public.get_comments(:'post')) = 1, 'get_comments returns top-level only');
select tests.ok((select count(*) from public.get_replies(:'top')) = 1, 'get_replies returns children');
select tests.ok(exists (select 1 from public.get_notifications() where type = 'comment' and actor_id = :'c1'), 'OP notified of comment');
select tests.claims(:'c1');
select tests.ok(exists (select 1 from public.get_notifications() where type = 'reply' and actor_id = :'c2'), 'commenter notified of reply');

-- likes
select tests.claims(:'op');
select tests.ok(public.toggle_comment_like(:'top') = true, 'like comment');
select tests.ok((select like_count from public.get_comments(:'post') where id = :'top') = 1, 'like counted');
select tests.ok((select liked_by_me from public.get_comments(:'post') where id = :'top'), 'liked_by_me true');
select tests.ok(public.toggle_comment_like(:'top') = false, 'unlike comment');
select tests.claims(:'c1');
select tests.throws($$select public.toggle_comment_like('$$ || :'top' || $$')$$, 'self_like', 'cannot like own comment');

-- sort newest vs top both work
select tests.ok((select count(*) from public.get_comments(:'post', null, 'newest')) = 1, 'newest sort works');

-- delete a comment that has replies => placeholder
select public.delete_comment(:'top');
select tests.ok((select is_deleted and body is null and author_id is null from public.get_comments(:'post') where id = :'top'),
                'deleted comment with replies shows as placeholder');

-- follow
select tests.claims(:'c2');
select public.follow_user(:'op');
select public.follow_user(:'op');   -- idempotent
select tests.ok((select follower_count from public.get_profile('op_user')) = 1, 'follow counted once');
select tests.ok((select i_follow from public.get_profile('op_user')), 'i_follow true');
select tests.throws($$select public.follow_user('$$ || :'c2' || $$')$$, 'self_follow', 'cannot follow self');
select public.unfollow_user(:'op');
select tests.ok((select follower_count from public.get_profile('op_user')) = 0, 'unfollow');

-- notification preferences respected
select tests.claims(:'op');
select public.update_settings('{"notify_follows": false}');
select tests.claims(:'c2');
select public.follow_user(:'op');
select tests.claims(:'op');
select tests.ok((select count(*) from public.get_notifications() where type = 'follow') = 1,
                'second follow notification suppressed by prefs (only the earlier one exists)');

-- mute conversation
select public.set_conversation_muted(:'post', true);
select tests.claims(:'c1');
select public.create_comment('Another thought.', :'post');
select tests.claims(:'op');
select tests.ok((select count(*) from public.get_notifications() where type = 'comment') = 1, 'muted conversation stops notifications');

-- mark read
select public.mark_notifications_read();
select tests.ok(public.get_unread_notification_count() = 0, 'mark all read');
reset role;
