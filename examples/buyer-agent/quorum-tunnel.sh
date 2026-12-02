#!/bin/bash
# Only forwards local loopback ports to the existing committee's read endpoints.
set -euo pipefail
destination=${HANDO_COMMITTEE_SSH:-root@201.18.198.162}
options=(-o BatchMode=yes -o ExitOnForwardFailure=yes -o ServerAliveInterval=20)
identity=${HANDO_COMMITTEE_SSH_IDENTITY:-"$HOME/.ssh/hackathon_vps"}
options+=(-i "$identity")
members=$(ssh "${options[@]}" "$destination" 'docker network inspect fhish_relayer --format "{{range .Containers}}{{println .Name .IPv4Address}}{{end}}"')
for i in 0 1 2; do
  address=$(awk -v name="fhish-node$i-1" '$1==name {split($2,ip,"/");print ip[1]}' <<< "$members")
  [[ "$address" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "Missing committee endpoint $i."; exit 1; }
  options+=(-L "127.0.0.1:$((18710+i)):$address:$((8710+i))")
done
exec ssh "${options[@]}" -NT "$destination"
