# shared logging, validation and state updates
# source: . ./common.sh

REPOS_DIR="${REPOS_DIR:-/repos}"
: "${DEPLOYMENT_ID:=-}"

log_info()  { echo "[$(date '+%Y-%m-%d %H:%M:%S')] [INFO]  [$DEPLOYMENT_ID] $1" >&2; }
log_warn()  { echo "[$(date '+%Y-%m-%d %H:%M:%S')] [WARN]  [$DEPLOYMENT_ID] $1" >&2; }
log_error() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] [ERROR] [$DEPLOYMENT_ID] $1" >&2; }

validate_args() {
  while [ "$#" -gt 0 ]; do
    name="$1"
    value="$2"
    shift 2
    if [ -z "$value" ]; then
      log_error "Missing required argument: $name"
      exit 1
    fi
  done
}

# Hardened `docker run` options shared by deploy.sh and rollback.sh, so a rolled-back
# container gets the same env file, limits and security settings as a normal deploy.
# Usage: build_run_opts NAME HOST_PORT CONTAINER_PORT [ENV_FILE]
#        docker run "${RUN_OPTS[@]}" IMAGE
build_run_opts() {
  local name="$1" host_port="$2" container_port="$3" env_file="${4:-}"
  RUN_OPTS=(-d --restart unless-stopped -p "$host_port:$container_port" --name "$name"
    --memory="512m" --cpus="1.0"
    --security-opt=no-new-privileges:true
    --cap-drop=ALL --cap-add=NET_BIND_SERVICE
    --user=1000:1000
    --tmpfs /var/cache/nginx:uid=1000,gid=1000,size=32M
    --tmpfs /var/run:uid=1000,gid=1000,size=16M
    --tmpfs /tmp:uid=1000,gid=1000,size=64M)
  if [ -n "$env_file" ] && [ -f "$env_file" ] && [ -r "$env_file" ]; then
    RUN_OPTS+=(--env-file "$env_file")
  fi
}

# Prints a free TCP port on localhost (20000-29999), or nothing if none is found in 50 tries.
# Used by Safe Rollout for the candidate container.
find_free_port() {
  local i p
  for i in $(seq 1 50); do
    p=$((20000 + RANDOM % 10000))
    if ! (exec 3<>"/dev/tcp/127.0.0.1/$p") 2>/dev/null; then
      echo "$p"
      return 0
    fi
  done
  return 1
}

_build_json() {
  if command -v jq >/dev/null 2>&1; then
    if [ -n "${2:-}" ]; then
      jq -n --arg s "$1" --arg r "$2" '{state: $s, failure_reason: $r}' 2>/dev/null
    else
      jq -n --arg s "$1" '{state: $s}' 2>/dev/null
    fi
  elif command -v python3 >/dev/null 2>&1; then
    if [ -n "${2:-}" ]; then
      STATE="$1" REASON="$2" python3 -c "import os,json,sys; sys.stdout.write(json.dumps({'state':os.environ['STATE'],'failure_reason':os.environ['REASON']}))" 2>/dev/null
    else
      STATE="$1" python3 -c "import os,json,sys; sys.stdout.write(json.dumps({'state':os.environ['STATE']}))" 2>/dev/null
    fi
  fi
}

update_state() {
  state="$1"
  failure_reason="${2:-}"
  if [ -n "${BACKEND_URL:-}" ] && [ -n "${SENTINEL_API_KEY:-}" ] && [ -n "${DEPLOYMENT_ID:-}" ]; then
    json_data=$(_build_json "$state" "$failure_reason")
    if [ -z "$json_data" ]; then
      log_error "Failed to build JSON payload for update_state"
      return
    fi
    http_code=$(curl -s -o /dev/null -w "%{http_code}" -X PATCH "$BACKEND_URL/deployments/$DEPLOYMENT_ID/state" \
      -H "Content-Type: application/json" \
      -H "x-api-key: $SENTINEL_API_KEY" \
      -d "$json_data" || true)
    # A failed state report (backend restarting, network blip) must never abort the pipeline.
    if [ "$http_code" != "200" ]; then
      log_warn "update_state ($state) returned HTTP $http_code"
    fi
  fi
}
