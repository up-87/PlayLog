#!/bin/sh
# Names the proxies in front of PlayLog that may say who the client is: PLAYLOG_TRUSTED_PROXIES
# holds their addresses or networks, separated by commas or spaces. Only their X-Forwarded-For and
# X-Forwarded-Proto count; without any, every client is the address that connected.
set -eu
dir=/etc/nginx/playlog
: > "$dir/real-ip.conf"
: > "$dir/trusted-proxies.geo"
for proxy in $(printf '%s' "${PLAYLOG_TRUSTED_PROXIES:-}" | tr ',' ' '); do
    case "$proxy" in
        *[!0-9A-Fa-f:./]*)
            echo "PLAYLOG_TRUSTED_PROXIES: \"$proxy\" is no address or network." >&2
            exit 1
            ;;
    esac
    echo "set_real_ip_from $proxy;" >> "$dir/real-ip.conf"
    echo "$proxy 1;" >> "$dir/trusted-proxies.geo"
done
