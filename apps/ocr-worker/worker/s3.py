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


def size(key):
    return _client().head_object(Bucket=_bucket(), Key=key)["ContentLength"]


def public_url(key):
    return os.environ.get("S3_PUBLIC_URL", "http://localhost:9000/msnhung").rstrip("/") + "/" + key


def put(key, data, content_type):
    """Uploads data and returns its public URL (S3_PUBLIC_URL + key)."""
    _client().put_object(Bucket=_bucket(), Key=key, Body=data, ContentType=content_type)
    return public_url(key)


def sha256(key):
    """Streams the object and returns its hex sha256 (dedupes identical files across tests)."""
    import hashlib

    h = hashlib.sha256()
    for chunk in _client().get_object(Bucket=_bucket(), Key=key)["Body"].iter_chunks(1 << 20):
        h.update(chunk)
    return h.hexdigest()


def download(key, path):
    _client().download_file(_bucket(), key, path)


def put_file(key, fileobj, content_type):
    _client().upload_fileobj(fileobj, _bucket(), key, ExtraArgs={"ContentType": content_type})
