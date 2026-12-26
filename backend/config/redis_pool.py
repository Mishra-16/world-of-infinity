from threading import Lock
from redis import BlockingConnectionPool


class SharedRedisPool(BlockingConnectionPool):
    _pools = {}
    _lock = Lock()

    @classmethod
    def from_url(cls, url, **kwargs):
        key = (
            url,
            tuple(sorted(
                (name, repr(value))
                for name, value in kwargs.items()
            )),
        )

        with cls._lock:
            if key not in cls._pools:
                cls._pools[key] = super().from_url(
                    url, **kwargs
                )

            return cls._pools[key]