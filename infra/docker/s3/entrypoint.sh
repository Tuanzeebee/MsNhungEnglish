#!/bin/sh
# Dev S3 (SeaweedFS). Writes the identity config from env so no keys live in the repo,
# starts the server, then creates the bucket once the S3 gateway answers.
set -eu
cat > /tmp/s3.json <<JSON
{
  "identities": [
    { "name": "app", "credentials": [{ "accessKey": "${S3_ACCESS_KEY}", "secretKey": "${S3_SECRET_KEY}" }],
      "actions": ["Admin", "Read", "Write", "List", "Tagging"] },
    { "name": "anonymous", "actions": ["Read:${S3_BUCKET}"] }
  ]
}
JSON
weed server -dir=/data -ip=localhost -ip.bind=0.0.0.0 -master.volumeSizeLimitMB=256 -volume.max=0 \
  -s3 -s3.port=8333 -s3.config=/tmp/s3.json &
pid=$!
until wget -q -O /dev/null http://localhost:8333/healthz 2>/dev/null; do sleep 1; done
# Only S3_BUCKET is readable by anonymous visitors (above). The private one holds the files of exams for sale.
for b in "${S3_BUCKET}" "${S3_PRIVATE_BUCKET}"; do
  echo "s3.bucket.create -name $b" | weed shell -master=localhost:9333 >/dev/null 2>&1 || true
done
touch /tmp/ready && echo "S3 ready, buckets ${S3_BUCKET}, ${S3_PRIVATE_BUCKET}"
wait $pid
