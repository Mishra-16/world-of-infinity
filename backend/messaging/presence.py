from threading import Lock


_connections = {}
_presence_lock = Lock()


def register_connection(user_id, channel_name):
    with _presence_lock:
        connections = _connections.setdefault(
            user_id, set()
        )

        was_online = bool(connections)
        connections.add(channel_name)

        return not was_online


def unregister_connection(user_id, channel_name):
    with _presence_lock:
        connections = _connections.get(user_id)

        if not connections:
            return False

        if channel_name not in connections:
            return False

        connections.remove(channel_name)

        if connections:
            return False

        _connections.pop(user_id, None)

        return True


def is_user_online(user_id):
    with _presence_lock:
        return bool(_connections.get(user_id))


def get_online_user_ids():
    with _presence_lock:
        return set(_connections)