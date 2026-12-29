import logging
import threading
import time
from collections import defaultdict, deque
from typing import Optional

from fastapi import HTTPException, status

from app.core.config import settings

logger = logging.getLogger(__name__)


class RateLimiter:
    """Redis-backed sliding window rate limiter with thread-safe in-memory fallback."""

    def __init__(self) -> None:
        self._redis = None
        self._redis_checked_at: float = 0.0
        self._redis_retry_interval: float = 30.0
        self._local_lock = threading.Lock()
        self._local_buckets: dict[str, deque[float]] = defaultdict(deque)

    def _get_redis(self):
        now = time.monotonic()
        if self._redis is not None:
            return self._redis
        if now - self._redis_checked_at < self._redis_retry_interval:
            return None
        self._redis_checked_at = now
        try:
            import redis

            client = redis.Redis.from_url(
                settings.REDIS_URL,
                socket_connect_timeout=0.5,
                socket_timeout=0.5,
                decode_responses=True,
            )
            client.ping()
            self._redis = client
            logger.info("RateLimiter connected to Redis")
            return self._redis
        except Exception:
            self._redis = None
            return None

    def is_redis_connected(self) -> bool:
        client = self._get_redis()
        if not client:
            return False
        try:
            return bool(client.ping())
        except Exception:
            self._redis = None
            return False

    def reset_local(self) -> None:
        with self._local_lock:
            self._local_buckets.clear()

    def check(self, key: str, limit: int, window_seconds: int) -> tuple[bool, int, int]:
        """Returns (allowed, remaining, retry_after_seconds)."""
        if not settings.RATE_LIMIT_ENABLED:
            return True, limit, 0

        client = self._get_redis()
        if client is not None:
            try:
                now_ms = int(time.time() * 1000)
                window_start = now_ms - (window_seconds * 1000)
                redis_key = f"ailms:rl:{key}"
                pipe = client.pipeline()
                pipe.zremrangebyscore(redis_key, 0, window_start)
                pipe.zcard(redis_key)
                pipe.zadd(redis_key, {f"{now_ms}-{time.monotonic_ns()}": now_ms})
                pipe.expire(redis_key, window_seconds + 5)
                results = pipe.execute()
                current_count = int(results[1])
                if current_count >= limit:
                    # remove the entry we optimistically added
                    client.zremrangebyscore(redis_key, now_ms, now_ms)
                    return False, 0, max(1, window_seconds)
                return True, max(0, limit - current_count - 1), 0
            except Exception as exc:
                logger.warning("Redis rate limiter fallback to memory: %s", exc)
                self._redis = None

        now = time.monotonic()
        cutoff = now - window_seconds
        with self._local_lock:
            bucket = self._local_buckets[key]
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if len(bucket) >= limit:
                retry_after = max(1, int(bucket[0] + window_seconds - now) + 1)
                return False, 0, retry_after
            bucket.append(now)
            return True, max(0, limit - len(bucket)), 0

    def enforce(self, key: str, limit: int, window_seconds: int, message: Optional[str] = None) -> None:
        allowed, _, retry_after = self.check(key, limit, window_seconds)
        if not allowed:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=message or f"Rate limit exceeded. Try again in {retry_after} seconds.",
                headers={"Retry-After": str(retry_after)},
            )

    @property
    def backend_name(self) -> str:
        return "redis" if self._redis is not None else "in-memory"


rate_limiter = RateLimiter()
