# Kagemi Supabase Database Architecture

Clean domain grouping of all tables in `public`:

## Identity & Access
- `profiles` (139 rows, 51+ cols) — Display Name (`full_name`, editable anytime) + Username (`username`, case-insensitive unique, locked once every 6 months via trigger)
- `user_frame_inventory` — Owned/unlocked avatar frames
- `user_suspensions`, `blocked_users`, `mod_applications`, `reports` — Trust & Safety

## Social / OtakuVerse
- `social_posts` (25 rows) — Feed posts with trigger-synced `likes_count`, `comments_count`, `is_pinned`, `updated_at`
- `social_comments` — Threaded comments (`parent_id`) with trigger-synced `likes_count`
- `social_comment_likes` — Persistent likes for individual comments
- `social_likes`, `social_bookmarks` — Post interactions
- `follows` — Social graph with trigger-synced `follower_count` / `following_count`
- `v_trending_social_posts` — Ranked velocity view for Home page Community section

## Clans & Messaging
- `clans`, `clan_members`, `clan_requests` *(unused duplicate `clan_join_requests` cleaned up safely by migration)*
- `chat_conversations`, `chat_participants`, `chat_messages`
- `watch_rooms`, `room_members`, `room_messages`

## Media & Comments (Nholm Comment Engine)
- `comments` (32 rows) — Comments for anime, drama, donghua, movies, shorts, and `news_*`
- `comment_reactions`, `comment_reports`, `shorts_likes`, `anime_ratings`

## Library & Resume State
- `watchlist`, `readlist`
- `user_continue_watching`, `user_continue_reading`

## System & AI
- `notifications`, `guild_boards`, `guild_notices`, `site_config`, `system_apis`
- `alpha_memories`, `voice_models`, `voice_packs`, `_schema_migrations`
