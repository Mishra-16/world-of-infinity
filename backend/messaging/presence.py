import time
from functools import lru_cache
from threading import Lock

import redis
from django.conf import settings
from config.redis_pool import SharedRedisPool



_connections = {}
_presence_lock = Lock()


@lru_cache(maxsize=4)
def get_redis_client(url):
    pool = SharedRedisPool.from_url(
        url,
        decode_responses=True,
        max_connections=8,
        timeout=5,
        socket_connect_timeout=5,
        socket_timeout=5,
        health_check_interval=30,
    )

    return redis.Redis(connection_pool=pool)


def get_presence_keys(user_id):
    prefix = settings.PRESENCE_KEY_PREFIX

    return (
        f"{prefix}:connections:{user_id}",
        f"{prefix}:users",
    )


UPDATE_CONNECTION = """
local now = tonumber(redis.call('TIME')[1])

local user_id = ARGV[1]
local channel = ARGV[2]
local ttl = tonumber(ARGV[3])
local operation = ARGV[4]

redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now)

local before = redis.call('ZCARD', KEYS[1])
local exists = redis.call('ZSCORE', KEYS[1], channel)
local result = 0

if operation == 'register' then
    redis.call('ZADD', KEYS[1], now + ttl, channel)

    if before == 0 then
        result = 1
    end

elseif operation == 'renew' then
    if exists then
        redis.call('ZADD', KEYS[1], now + ttl, channel)
        result = 1
    end

elseif operation == 'unregister' then
    if exists then
        redis.call('ZREM', KEYS[1], channel)

        if redis.call('ZCARD', KEYS[1]) == 0 then
            result = 1
        end
    end
end

local latest = redis.call(
    'ZREVRANGE', KEYS[1], 0, 0, 'WITHSCORES'
)

if #latest > 0 then
    redis.call('ZADD', KEYS[2], latest[2], user_id)
    redis.call('EXPIREAT', KEYS[1], tonumber(latest[2]))
else
    redis.call('DEL', KEYS[1])
    redis.call('ZREM', KEYS[2], user_id)
end

return result
"""


def update_redis_connection(user_id, channel_name, operation):
    client = get_redis_client(settings.REDIS_URL)
    connection_key, users_key = get_presence_keys(user_id)

    return bool(client.eval(
        UPDATE_CONNECTION,
        2,
        connection_key,
        users_key,
        str(user_id),
        channel_name,
        settings.PRESENCE_TTL,
        operation,
    ))


def register_connection(user_id, channel_name):
    if settings.REDIS_URL:
        return update_redis_connection(
            user_id, channel_name, "register"
        )

    with _presence_lock:
        connections = _connections.setdefault(user_id, set())

        was_online = bool(connections)
        connections.add(channel_name)

        return not was_online


def unregister_connection(user_id, channel_name):
    if settings.REDIS_URL:
        return update_redis_connection(
            user_id, channel_name, "unregister"
        )

    with _presence_lock:
        connections = _connections.get(user_id)

        if not connections or channel_name not in connections:
            return False

        connections.remove(channel_name)

        if connections:
            return False

        _connections.pop(user_id, None)

        return True


def renew_connection(user_id, channel_name):
    if settings.REDIS_URL:
        return update_redis_connection(
            user_id, channel_name, "renew"
        )

    with _presence_lock:
        return channel_name in _connections.get(user_id, set())


def is_user_online(user_id):
    if settings.REDIS_URL:
        client = get_redis_client(settings.REDIS_URL)
        _, users_key = get_presence_keys(user_id)

        return bool(client.eval(
            """
            local now = tonumber(redis.call('TIME')[1])
            local expiry = redis.call('ZSCORE', KEYS[1], ARGV[1])

            if expiry and tonumber(expiry) > now then
                return 1
            end

            return 0
            """,
            1,
            users_key,
            str(user_id),
        ))

    with _presence_lock:
        return bool(_connections.get(user_id))


def get_online_user_ids():
    if settings.REDIS_URL:
        client = get_redis_client(settings.REDIS_URL)
        users_key = f"{settings.PRESENCE_KEY_PREFIX}:users"

        users = client.eval(
            """
            local now = tonumber(redis.call('TIME')[1])

            redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now)

            return redis.call('ZRANGE', KEYS[1], 0, -1)
            """,
            1,
            users_key,
        )

        return {int(user_id) for user_id in users}

    with _presence_lock:
        return set(_connections)

# Connected sockets still receive messages while away. Keep chat activity
# separate so any foreground device can keep its owner online.
_idle = {}
_absent = {}


def activity_key(uid):
    return f"{settings.PRESENCE_KEY_PREFIX}:idle:{uid}"


def activity_states(ids):
    """True for any active connection, None for away, False for logged out."""
    now = time.time()
    if settings.REDIS_URL:
        client = get_redis_client(settings.REDIS_URL)
        pipe = client.pipeline(transaction=False)
        for uid in ids:
            connections, _ = get_presence_keys(uid)
            pipe.zrangebyscore(connections, now, "+inf")
            pipe.zrangebyscore(activity_key(uid), now, "+inf")
            pipe.exists(activity_key(uid) + ":absent")
        results = iter(pipe.execute())
        states = {}
        for uid in ids:
            live, idle, absent = next(results), next(results), next(results)
            states[uid] = True if set(live).difference(idle) else None if live or absent else False
        return states

    with _presence_lock:
        for uid in list(_absent):
            if _absent[uid] <= now:
                del _absent[uid]
        states = {}
        for uid in ids:
            live = _connections.get(uid, set())
            if live.difference(_idle.get(uid, ())):
                states[uid] = True
            else:
                states[uid] = None if live or uid in _absent else False
        return states


def record_activity(uid, channel, active, disconnected=False, logout=False):
    lifetime = int(settings.SIMPLE_JWT["REFRESH_TOKEN_LIFETIME"].total_seconds())
    if settings.REDIS_URL:
        key = activity_key(uid)
        now = time.time()
        pipe = get_redis_client(settings.REDIS_URL).pipeline()
        pipe.zremrangebyscore(key, "-inf", now)
        if active or disconnected:
            pipe.zrem(key, channel)
        else:
            pipe.zadd(key, {channel: now + settings.PRESENCE_TTL})
            pipe.expire(key, settings.PRESENCE_TTL)
        if disconnected:
            if logout:
                pipe.delete(key + ":absent")
            else:
                pipe.set(key + ":absent", "1", ex=lifetime)
        pipe.execute()
    else:
        with _presence_lock:
            if not active and not disconnected:
                _idle.setdefault(uid, set()).add(channel)
            elif uid in _idle:
                _idle[uid].discard(channel)
                if not _idle[uid]:
                    del _idle[uid]
            if disconnected:
                if logout:
                    _absent.pop(uid, None)
                else:
                    _absent[uid] = time.time() + lifetime
