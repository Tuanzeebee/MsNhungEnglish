"""S3-compatible storage (SeaweedFS in dev, S3/R2 in prod), same env vars as the API."""

import functools
import os

import boto3


@functools.cache
def _client():
    ssl = os.environ.get("S3_USE_SSL", "false").lower() in ("1", "true", "yes")
    return boto3.client(
        "s3",
        endpoint_url=("https://" if ssl else "http://") + os.environ.get("S3_ENDPOINT", "localhost:9000"),
        aws_access_key_id=os.environ.get("S3_ACCESS_KEY"),
        aws_secret_access_key=os.environ.get("S3_SECRET_KEY"),
        region_name="us-east-1",
    )


def _bucket():
    return os.environ.get("S3_BUCKET", "msnhung")


def get(key):
    return _client().get_object(Bucket=_bucket(), Key=key)["Body"].read()


def put(key, data, content_type):
    """Uploads data and returns its public URL (S3_PUBLIC_URL + key)."""
    _client().put_object(Bucket=_bucket(), Key=key, Body=data, ContentType=content_type)
    return os.environ.get("S3_PUBLIC_URL", "http://localhost:9000/msnhung").rstrip("/") + "/" + key
