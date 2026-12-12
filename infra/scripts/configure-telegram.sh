#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
secrets_file="$repo_root/secrets/monitoring.env"

if [[ -e "$secrets_file" ]]; then
  printf 'Refusing to overwrite %s\n' "$secrets_file" >&2
  exit 1
fi

for command_name in curl jq; do
  if ! command -v "$command_name" >/dev/null 2>&1; then
    printf 'Missing required command: %s\n' "$command_name" >&2
    exit 1
  fi
done

read -r -s -p 'Paste the Telegram bot token: ' telegram_token
printf '\n'

if [[ -z "$telegram_token" ]]; then
  printf 'The token cannot be empty.\n' >&2
  exit 1
fi

telegram_get() {
  local method=$1
  printf 'url = "https://api.telegram.org/bot%s/%s"\n' "$telegram_token" "$method" |
    curl --silent --show-error --fail --config -
}

bot_response="$(telegram_get getMe)"
if [[ "$(jq -r '.ok // false' <<<"$bot_response")" != "true" ]]; then
  printf 'Telegram rejected the bot token.\n' >&2
  exit 1
fi

bot_username="$(jq -r '.result.username' <<<"$bot_response")"
printf 'Validated bot @%s.\n' "$bot_username"
printf 'Add @%s to a channel as a posting administrator, or to a group as a member.\n' "$bot_username"
printf 'After adding it, publish a new message there (for example: setup).\n'
read -r -p 'Press Enter after the message has been published. '

updates_response="$(telegram_get getUpdates)"
chat_id="$(
  jq -r '
    [
      .result[]
      | (.channel_post // .edited_channel_post // .message // .edited_message // empty)
      | select(.chat.type == "channel" or .chat.type == "supergroup" or .chat.type == "group")
      | .chat.id
    ]
    | last // empty
  ' <<<"$updates_response"
)"
chat_title="$(
  jq -r '
    [
      .result[]
      | (.channel_post // .edited_channel_post // .message // .edited_message // empty)
      | select(.chat.type == "channel" or .chat.type == "supergroup" or .chat.type == "group")
      | .chat.title
    ]
    | last // empty
  ' <<<"$updates_response"
)"

if [[ -z "$chat_id" ]]; then
  printf 'No recent channel or group message was visible to the bot.\n' >&2
  printf 'Confirm the bot is a member, publish another message, and run this command again.\n' >&2
  exit 1
fi

umask 077
printf 'TELEGRAM_BOT_TOKEN=%s\nTELEGRAM_CHAT_ID=%s\n' \
  "$telegram_token" "$chat_id" >"$secrets_file"
chmod 600 "$secrets_file"

test_response="$(
  printf 'url = "https://api.telegram.org/bot%s/sendMessage"\n' "$telegram_token" |
    curl --silent --show-error --fail --config - \
      --data-urlencode "chat_id=$chat_id" \
      --data-urlencode 'text=✅ SayedStack monitoring connection configured.'
)"

if [[ "$(jq -r '.ok // false' <<<"$test_response")" != "true" ]]; then
  printf 'The secret was stored, but Telegram rejected the test notification.\n' >&2
  exit 1
fi

unset telegram_token bot_response updates_response test_response
printf 'Connected to Telegram destination "%s" and created %s with mode 600.\n' \
  "$chat_title" "$secrets_file"
