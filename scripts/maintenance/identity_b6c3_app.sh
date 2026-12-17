#!/usr/bin/env bash
# Exact-source ephemeral app. No hosted admin key, DB password, mounts or
# deployment token is ever passed to the candidate container.
set -euo pipefail
REF=lwrrrphakpbjhbzljqhn
HOST="$REF.supabase.co"
SHA=ec7c6a4123c4bb43d217748a565fba50a9c84d58
IMAGE=sss-identity-b6c3-app:qa
NET=sss-identity-b6c3-qa
BRIDGE=sssb6c3qa
CHAIN=SSS_B6C3_OUT
CONTAINER=sss-identity-b6c3-app
test "${GITHUB_ACTIONS:-}" = true
test "${GITHUB_REF:-}" = refs/heads/main
test "${GITHUB_REF_PROTECTED:-}" = true
test "${GITHUB_REPOSITORY:-}" = ctimaru/steel-sales-ai
test "${GITHUB_EVENT_NAME:-}" = issue_comment
test "${GITHUB_ACTOR_ID:-}" = 22219219
test "${GITHUB_RUN_ATTEMPT:-}" = 1
case "${1:-}" in
  build)
    test "$(git -C identity-source rev-parse HEAD)" = "$SHA"
    context="$(mktemp -d "$RUNNER_TEMP/identity-app.XXXXXX")"
    trap 'rm -rf "$context"' EXIT
    git -C identity-source archive "$SHA" | tar -xf - -C "$context"
    docker pull node:22-bookworm-slim >/dev/null
    base="$(docker image inspect --format '{{index .RepoDigests 0}}' node:22-bookworm-slim)"
    [[ "$base" =~ ^node@sha256:[a-f0-9]{64}$ ]]
    cat > "$context/Identity.Dockerfile" <<'DOCKER'
ARG BASE
FROM ${BASE}
ENV NEXT_TELEMETRY_DISABLED=1
COPY --chown=node:node . /app
WORKDIR /app/apps/web
USER node
RUN node -e 'if(process.versions.node.split(".")[0]!=="22")process.exit(1)' && npm ci --no-audit --no-fund
CMD ["npm","run","dev","--","--hostname","0.0.0.0","--port","3000"]
DOCKER
    # Build uses only tracked source and lockfile, no credentials or hosted env.
    docker build --build-arg BASE="$base" --file "$context/Identity.Dockerfile" --tag "$IMAGE" "$context" >"$RUNNER_TEMP/identity-app-build.log" 2>&1 || { echo "Identity container build failed"; exit 1; }
    printf 'IDENTITY_B6C3_IMAGE_PASS source=%s base=%s\n' "$SHA" "$base"
    ;;
  start)
    [[ "${STAGING_IDENTITY_PUBLISHABLE_KEY:-}" =~ ^sb_publishable_[A-Za-z0-9_-]+$ ]]
    export NEXT_PUBLIC_SUPABASE_URL="https://$HOST"
    export NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="$STAGING_IDENTITY_PUBLISHABLE_KEY"
    # Runtime egress permits only TLS to the resolved staging API address.
    # No production URL, provider key, host filesystem or Docker socket.
    ip="$(getent ahostsv4 "$HOST" | awk 'NR==1 {print $1}')"
    python3 -c 'import ipaddress,sys; assert ipaddress.IPv4Address(sys.argv[1]).is_global' "$ip"
    docker network create --driver bridge --ipv6=false --opt "com.docker.network.bridge.name=$BRIDGE" "$NET" >/dev/null
    sudo iptables -w -N "$CHAIN"
    sudo iptables -w -A "$CHAIN" -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT
    sudo iptables -w -A "$CHAIN" -d "$ip/32" -p tcp --dport 443 -j ACCEPT
    sudo iptables -w -A "$CHAIN" -j REJECT
    sudo iptables -w -I DOCKER-USER 1 -i "$BRIDGE" -j "$CHAIN"
    sudo iptables -w -I INPUT 1 -i "$BRIDGE" -m conntrack --ctstate NEW -j REJECT
    sudo iptables -w -C DOCKER-USER -i "$BRIDGE" -j "$CHAIN"
    docker run --detach --name "$CONTAINER" --network "$NET" --add-host "$HOST:$ip" --dns 127.0.0.1 \
      --publish 127.0.0.1:3000:3000 --cap-drop ALL --security-opt no-new-privileges \
      --pids-limit 512 --memory 6g --env NEXT_PUBLIC_SUPABASE_URL --env NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY \
      --env NEXT_PUBLIC_SITE_URL=http://127.0.0.1:3000 \
      --env WORKER_URL=http://127.0.0.1:9 --env FLOW1_LOCAL_PROVIDER=false \
      --env NETWORK_VISUAL_FIXTURE=false --env NETWORK_FRONTEND_ENABLED=true \
      --env COMPANY_DISCOVERY_ENABLED=false --env SEMANTIC_INDEX_ENABLED=false \
      --env CRAWL_IT3_ENABLED=false --env NEXT_TELEMETRY_DISABLED=1 "$IMAGE" >/dev/null
    # Prove real hosted TLS and credential-free blocked egress before seeding.
    docker exec "$CONTAINER" node -e 'fetch(process.env.NEXT_PUBLIC_SUPABASE_URL+"/auth/v1/settings",{headers:{apikey:process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY},redirect:"error",signal:AbortSignal.timeout(15000)}).then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))'
    docker exec "$CONTAINER" node -e 'fetch("https://1.1.1.1/",{signal:AbortSignal.timeout(3000)}).then(()=>process.exit(1),()=>process.exit(0))'
    for attempt in $(seq 1 60); do
      if curl --silent --fail --max-time 8 http://127.0.0.1:3000/login >/dev/null; then
        echo "IDENTITY_B6C3_APP_PASS isolated candidate + staging TLS"
        exit 0
      fi
      sleep 2
    done
    echo "Identity candidate application startup failed"
    exit 1
    ;;
  stop)
    # Ephemeral runner; no other project/container is affected.
    docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
    if docker inspect "$CONTAINER" >/dev/null 2>&1; then
      echo "Identity candidate container still running"
      exit 1
    fi
    sudo iptables -w -D DOCKER-USER -i "$BRIDGE" -j "$CHAIN" 2>/dev/null || true
    sudo iptables -w -D INPUT -i "$BRIDGE" -m conntrack --ctstate NEW -j REJECT 2>/dev/null || true
    sudo iptables -w -F "$CHAIN" 2>/dev/null || true
    sudo iptables -w -X "$CHAIN" 2>/dev/null || true
    docker network rm "$NET" >/dev/null 2>&1 || true
    rm -f "$RUNNER_TEMP/identity-app-build.log"
    echo "IDENTITY_B6C3_APP_STOPPED"
    ;;
  *) exit 2 ;;
esac
