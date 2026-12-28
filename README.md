# World of Infinity

[Open the live app](https://world-of-infinity.onrender.com/) · [Explore the backend](./backend) · [Explore the frontend](./src)

World of Infinity is a real-time chat application for private conversations and group discussions. An administrator reviews each friend request before the two people can start a private chat. Once connected, they can exchange messages, photos, videos, and voice notes.

> The backend runs on Render’s free tier. After a period of inactivity, the first request can take 50 seconds or longer.

## How it works

1. **Create an account.** Sign in with a username or email address and set a profile picture.
2. **Find a friend.** Search for a user and send a friend request. The administrator can see both usernames and approve or reject the request.
3. **Start a conversation.** Open a private chat with an approved friend or create a group. Online indicators, unread counts, and message receipts help participants follow the conversation.
4. **Manage messages.** Reply, edit, forward, delete, or react to messages. Share media and play voice notes directly in the chat.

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
| [backend/accounts](./backend/accounts) | Accounts, authentication, and profiles |
| [backend/friendships](./backend/friendships) | Friend requests and approval rules |
| [backend/messaging](./backend/messaging) | Personal chats, groups, WebSockets, and presence |
| [backend/messaging/attachment_views.py](./backend/messaging/attachment_views.py) | Authorization checks for private media |
| [backend/config/redis_pool.py](./backend/config/redis_pool.py) | Redis connection reuse |
| [backend/config/neon_storage.py](./backend/config/neon_storage.py) | Object storage configuration |

## Deployment notes

The frontend and backend deploy separately. Keep database credentials, Redis credentials, and storage secrets in the backend environment. Never commit a populated `.env` file or expose secrets through Vite.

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

## Author

[Gaurav Mishra](https://github.com/Mishra-16)
