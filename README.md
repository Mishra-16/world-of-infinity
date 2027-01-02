# World of Infinity

**[Open World of Infinity ↗](https://world-of-infinity.onrender.com/)** · [Explore the backend](./backend) · [Explore the frontend](./src)

World of Infinity is a real-time chat application for private conversations and group discussions. An administrator reviews each friend request before the two people can start a private chat. Once connected, they can exchange messages, photos, videos, and voice notes.

> The backend runs on Render’s free tier. After a period of inactivity, the first request can take 50 seconds or longer.

## How it works

1. **Create an account.** Sign in with a username or email address and set a profile picture.
2. **Find a friend.** Search for a user and send a friend request. The administrator can see both usernames and approve or reject the request.
3. **Start a conversation.** Open a private chat with an approved friend or create a group. Online indicators, unread counts, and message receipts help participants follow the conversation.
4. **Manage messages.** Reply, edit, forward, delete, or react to messages. Share media and play voice notes directly in the chat.

## Features

### Conversations

- **Private and group chats.** See who is online, when someone is typing, and which messages have been delivered or read. Recent activity moves a conversation up the list.
- **Search and navigation.** Search within a conversation, jump to a pinned message, or select a quoted reply to scroll back to the original.
- **Message controls.** React with emoji, edit a message, delete it for yourself or everyone where permitted, or clear your chat history.
- **Forwarding.** Select one or more messages, search for friends and groups, and add an optional note. The recipient summary keeps the first name you selected and counts the others. After forwarding, the last destination opens.

### Photos, video and audio

Preview and edit media before sending. Crop a photo, draw on it, or add a caption. Single photos and videos keep their proportions, including when forwarded. Multiple photos appear together in an album. Record and play voice notes directly in the conversation.

### Dashboard and account

- **Overview.** A time-based greeting and shortcuts to people, chats and groups sit alongside friend, request and conversation counts. The layout adapts to phone, tablet and desktop screens.
- **Profile and privacy.** Update your picture, name, username and About text. Control whether friends can see your online status and change your password in Settings.
- **Notifications.** An open private or group conversation silences in-app message banners and sounds. Elsewhere, including the chat list, banners and sounds follow separate preferences. Browser audio permissions may require a click or tap first.
- **Administration.** Administrators review the sender and recipient of each pending request. Django enforces the approval requirement before private messaging begins.

[View the messaging and interface changes on GitHub](https://github.com/Mishra-16/world-of-infinity/commit/0aeeaf6)

## Architecture

| Component | Technology | Responsibility |
| --- | --- | --- |
| Web client | React, Vite | Responsive dashboard, conversations, and session recovery |
| API | Django, Django REST Framework, Simple JWT | Authentication, friendship approvals, message history, and attachment permissions |
| Real-time messaging | Django Channels, Daphne, WebSockets | Deliver live events to connected clients |
| Shared state | Redis | Channel layer, caching, and online presence |
| Database | Neon PostgreSQL | Store accounts, friendships, groups, and messages |
| Media | Neon Object Storage, boto3, django-storages | Persist profile pictures and private attachments across deployments |
| Hosting | Render | Serve the frontend as a static site and the Django ASGI backend as a web service |

## Engineering decisions

### Keeping users signed in during temporary failures

Intermittent API failures disrupted unread-message updates. Render logs showed `redis.exceptions.MaxClientsReachedError` when Redis reached its client connection limit. A separate issue in the React session recovery flow made the disruption worse. When the current-user request failed during a page refresh, the app cleared the saved session even if the credentials were still valid.

The backend now reuses Redis connection pools and limits their size. The frontend distinguishes temporary request failures from expired sessions so users can retry without losing their saved login.

[Review the Redis and session changes](https://github.com/Mishra-16/world-of-infinity/commit/115b2c7)

### Keeping media available after redeployment

Files on a temporary server filesystem can disappear when a deployment replaces the running instance. The Django storage backends use a private, S3-compatible Neon bucket to keep uploads independent of the application server.

| Object prefix | Access through the app |
| --- | --- |
| `profiles/profile_pictures/` | Django serves supported profile images through the profile picture route. |
| `private_chat/attachments/` | An authenticated endpoint checks the requester’s access to the message before streaming the file. |

For a personal attachment, the requester must be an active participant and the two users must still be friends. Group attachments require current group membership. Messages hidden by the requester or deleted for everyone are excluded. The chat storage backend blocks direct file URLs.

[Review the storage integration](https://github.com/Mishra-16/world-of-infinity/commit/9ae99c9)

## Code guide

| Path | Start here for |
| --- | --- |
| [src/App.jsx](./src/App.jsx) | Session restoration and screen transitions |
| [DashboardPage.jsx](./src/pages/DashboardPage.jsx) | Navigation, WebSocket events and active chat state |
| [ForwardSelection.jsx](./src/components/ForwardSelection.jsx) | Recipient selection and forwarding previews |
| [MediaEditor.jsx](./src/components/MediaEditor.jsx) | Media editing and captions |
| [MessageNotifications.jsx](./src/components/MessageNotifications.jsx) | Message banners and sound preferences |
| [backend/accounts](./backend/accounts) | Accounts, authentication, and profiles |
| [backend/friendships](./backend/friendships) | Friend requests and approval rules |
| [backend/messaging](./backend/messaging) | Personal chats, groups, WebSockets, and presence |
| [backend/messaging/attachment_views.py](./backend/messaging/attachment_views.py) | Authorization checks for private media |
| [backend/config/redis_pool.py](./backend/config/redis_pool.py) | Redis connection reuse |
| [backend/config/neon_storage.py](./backend/config/neon_storage.py) | Object storage configuration |

## Deployment notes

The frontend and backend deploy separately. Keep database credentials, Redis credentials, and storage secrets in the backend environment. Never commit a populated `.env` file or expose secrets through Vite.

Set `VITE_API_BASE_URL` to the public backend API URL ending in `/api` before building the frontend. The client derives the WebSocket URL from this setting.

Run `python manage.py migrate` from `backend/` against the deployment database before serving the updated messaging API. The [forwarding and albums migration](./backend/messaging/migrations/0006_forward_albums.py) adds `is_forwarded` and `album_id` to private and group messages. Verify that `python manage.py showmigrations messaging` lists `[X] 0006_forward_albums`.

| Backend setting | Purpose |
| --- | --- |
| `DJANGO_SECRET_KEY`, `DJANGO_DEBUG` | Use a unique secret and disable debug mode in production. |
| `DJANGO_ALLOWED_HOSTS`, `DJANGO_ALLOWED_ORIGINS` | Configure the backend hostname and trusted frontend origins. |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_SSLMODE` | Connect Django to PostgreSQL over TLS. |
| `REDIS_URL` | Connect to the production Redis service. |
| `USE_NEON_STORAGE` | Set to `True` to enable object storage. |
| `AWS_ENDPOINT_URL_S3`, `AWS_REGION`, `AWS_STORAGE_BUCKET_NAME` | Select the Neon storage endpoint, region, and private bucket. |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | Authenticate the backend to the S3-compatible storage service. |

### Verification checklist

With dependencies installed and the backend environment configured, run these checks from the repository root.

```sh
(cd backend && python manage.py check)
(cd backend && python manage.py makemigrations --check --dry-run)
npm run build
```

For an end-to-end check, use two accounts in separate browser sessions.

- Send a friend request and confirm the administrator can review it before a connection is created.
- Exchange messages in personal and group chats. Leave one chat, send a message from the other account, and check the unread count before and after reopening it.
- Refresh both sessions and verify that valid logins survive. Check the backend logs for Redis connection errors.
- Upload a profile photo and a voice note. Reopen both after the next deployment to verify persistence.
- Confirm that an unrelated account cannot retrieve a private attachment.
- Forward a photo album to a friend and a group. Check the recipient summary, the last conversation opened and the album layout after refresh.
- Enable both notification preferences. With audio allowed, compare an incoming message on Overview with one inside an open conversation.
- Sign out and refresh. Confirm that the login screen returns.

## Author

[Gaurav Mishra](https://github.com/Mishra-16)
