#!/bin/sh
# First-boot init for tamam-letta: if the agents don't exist yet, create CoS + L&D and
# write their ids + the WS token to the shared secrets dir so tamam-api can route to them.
set -e
SECRETS=/run/tamam
[ -d "$SECRETS" ] || mkdir -p "$SECRETS"

# ensure WS token exists (compose may seed it; else generate)
[ -s "$SECRETS/ws-token" ] || (head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n' > "$SECRETS/ws-token")

export LETTA_LOCAL_BACKEND_EXPERIMENTAL=1
export LETTA_LOCAL_BACKEND_DIR=/root/.letta/lc-local-backend

if [ ! -s "$SECRETS/agents" ]; then
  COS=$(letta agents create --name Tam-CoS --model deepseek/deepseek-flash --personality blank \
    --description "Tamam chief-of-staff Tam" --tags "tamam,cos" | python3 -c 'import sys,json;print(json.load(sys.stdin)["id"])')
  LD=$(letta agents create --name Tam-LD --model deepseek/deepseek-flash --personality blank \
    --description "Tamam L&D specialist Tam" --tags "tamam,specialist,ld" | python3 -c 'import sys,json;print(json.load(sys.stdin)["id"])')
  echo "cos=$COS" > "$SECRETS/agents"
  echo "ld=$LD" >> "$SECRETS/agents"
fi

source "$SECRETS/agents"
exec letta server --listen ws://0.0.0.0:8283 --ws-auth capability-token --ws-token-file "$SECRETS/ws-token"
