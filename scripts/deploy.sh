#!/bin/bash
set -euo pipefail
. ./common.sh

REPO_NAME="${1:-}"
DEPLOYMENT_ID="${2:-}"
HOST_PORT="${3:-}"
CONTAINER_PORT="${4:-}"
HEALTH_PATH="${5:-}"
ENV_FILE="${6:-}"

validate_args "REPO_NAME" "$REPO_NAME" "DEPLOYMENT_ID" "$DEPLOYMENT_ID" "HOST_PORT" "$HOST_PORT" "CONTAINER_PORT" "$CONTAINER_PORT" "HEALTH_PATH" "$HEALTH_PATH"

log_info "Starting deploy for $REPO_NAME"

REPO_DIR="$REPOS_DIR/$REPO_NAME"
BUILDS_DIR="$REPO_DIR/builds"
BUILD_FILE="$BUILDS_DIR/current_build.txt"
ACTIVE_CONTAINER_FILE="$REPO_DIR/active_container.txt"
ACTIVE_IMAGE_FILE="$REPO_DIR/active_image.txt"
PREVIOUS_IMAGE_FILE="$REPO_DIR/previous_image.txt"
HOST_PORT_FILE="$REPO_DIR/host_port.txt"
CONTAINER_PORT_FILE="$REPO_DIR/container_port.txt"

if [ ! -f "$BUILD_FILE" ]; then
    log_error "Build file not found: $BUILD_FILE"
    update_state "FAILED_AT_DEPLOY"
    exit 1
fi

IMAGE_TAG=$(cat "$BUILD_FILE")
log_info "Current image tag: $IMAGE_TAG"

# --- Safe Rollout (SAFE_ROLLOUT=1, default off) ---------------------------------------------
# Start the new image on a spare port and prove it is healthy BEFORE it replaces the running
# version. If it is not healthy, the running version is left untouched and we exit with 20
# (pipeline.sh then skips rollback: there is nothing to roll back).
SAFE_ROLLOUT="${SAFE_ROLLOUT:-0}"
if [ "$SAFE_ROLLOUT" = "1" ] && [ -f "$ACTIVE_CONTAINER_FILE" ]; then
    LIVE_CONTAINER=$(cat "$ACTIVE_CONTAINER_FILE")
    LIVE_RUNNING=$(docker inspect -f '{{.State.Running}}' "$LIVE_CONTAINER" 2>/dev/null || echo "false")
    if [ "$LIVE_RUNNING" = "true" ]; then
        CAND_NAME="${REPO_NAME}-candidate"
        CAND_PORT=$(find_free_port || true)
        if [ -z "$CAND_PORT" ]; then
            log_warn "Safe Rollout: no free port for a candidate — deploying directly"
        else
            cleanup_candidate() { docker rm -f "$CAND_NAME" >/dev/null 2>&1 || true; }
            trap cleanup_candidate EXIT
            trap 'exit 143' TERM INT
            cleanup_candidate   # leftover from an interrupted deploy
            log_info "Safe Rollout: starting candidate $CAND_NAME on port $CAND_PORT"
            build_run_opts "$CAND_NAME" "$CAND_PORT" "$CONTAINER_PORT" "$ENV_FILE"
            CAND_OK=1
            docker run "${RUN_OPTS[@]}" "$IMAGE_TAG" >/dev/null || CAND_OK=0
            if [ "$CAND_OK" = "1" ]; then
                ./verify.sh "$REPO_NAME" "$DEPLOYMENT_ID" "http://localhost:$CAND_PORT$HEALTH_PATH" || CAND_OK=0
            fi
            cleanup_candidate
            trap - EXIT
            if [ "$CAND_OK" != "1" ]; then
                log_error "Safe Rollout: new version failed health checks — the running version was NOT replaced"
                update_state "FAILED_AT_VERIFY" "New version failed health checks before the switch; previous version is still running"
                exit 20
            fi
            log_info "Safe Rollout: candidate is healthy — switching to the new version"
        fi
    fi
fi
# ----------------------------------------------------------------------------------------------

# Save previous image info before deploying new one
if [ -f "$ACTIVE_CONTAINER_FILE" ]; then
    OLD_CONTAINER=$(cat "$ACTIVE_CONTAINER_FILE")
    if docker inspect "$OLD_CONTAINER" > /dev/null 2>&1; then
        if [ -f "$ACTIVE_IMAGE_FILE" ]; then
            OLD_IMAGE=$(cat "$ACTIVE_IMAGE_FILE")
            echo "$OLD_IMAGE" > "$PREVIOUS_IMAGE_FILE"
            log_info "Saved previous image: $OLD_IMAGE"
        fi
        docker rm -f "$OLD_CONTAINER" || { update_state "FAILED_AT_DEPLOY"; exit 1; }
        log_info "Removed old container: $OLD_CONTAINER"
    else
        log_warn "Old container '$OLD_CONTAINER' not found — skipping stop/rm"
    fi
else
    log_info "No active container found. First deployment."
fi

build_run_opts "$REPO_NAME" "$HOST_PORT" "$CONTAINER_PORT" "$ENV_FILE"
if [ -n "$ENV_FILE" ] && [ -f "$ENV_FILE" ] && [ -r "$ENV_FILE" ]; then
    log_info "Using env file: $ENV_FILE"
fi
docker run "${RUN_OPTS[@]}" "$IMAGE_TAG" || { update_state "FAILED_AT_DEPLOY"; exit 1; }

echo "$REPO_NAME" > "$ACTIVE_CONTAINER_FILE" || { update_state "FAILED_AT_DEPLOY" "Cannot write active_container_file"; exit 1; }
echo "$IMAGE_TAG" > "$ACTIVE_IMAGE_FILE" || { update_state "FAILED_AT_DEPLOY" "Cannot write active_image_file"; exit 1; }
echo "$HOST_PORT" > "$HOST_PORT_FILE" || { update_state "FAILED_AT_DEPLOY" "Cannot write host_port_file"; exit 1; }
echo "$CONTAINER_PORT" > "$CONTAINER_PORT_FILE" || { update_state "FAILED_AT_DEPLOY" "Cannot write container_port_file"; exit 1; }
echo "$HEALTH_PATH" > "$REPO_DIR/health_path.txt" || { update_state "FAILED_AT_DEPLOY" "Cannot write health_path"; exit 1; }

update_state "DEPLOYED"
log_info "Deploy completed successfully"
exit 0
