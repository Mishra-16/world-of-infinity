from uuid import uuid4

from django.core.exceptions import ImproperlyConfigured

from .test_settings import *
from .settings import REDIS_URL as APPLICATION_REDIS_URL


if not APPLICATION_REDIS_URL:
    raise ImproperlyConfigured(
        "Redis integration tests require REDIS_URL."
    )


REDIS_URL = APPLICATION_REDIS_URL

TEST_RUN_ID = uuid4().hex

PRESENCE_KEY_PREFIX = (
    f"infinity:presence:integration:{TEST_RUN_ID}"
)

CHANNEL_LAYERS = {
    "default": {
        "BACKEND": "channels_redis.core.RedisChannelLayer",
        "CONFIG": {
    "hosts": [
        {
        "address": REDIS_URL,
        "socket_timeout": 15,
        "socket_connect_timeout": 5,
        }
    ],
            "prefix": f"infinity_test_channels_{TEST_RUN_ID}",
            "expiry": 15,
            "group_expiry": 60,
        },
    },
}