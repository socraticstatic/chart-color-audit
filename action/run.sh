#!/usr/bin/env bash
# Runs the audit for the GitHub Action in one pass: the human report and the
# annotations go to the log, the Markdown report to the job summary, the JSON
# result feeds the step outputs, and SARIF goes where `sarif-file` says.
set -uo pipefail

if [ -n "${INPUT_CLI:-}" ]; then
  read -r -a CLI <<< "$INPUT_CLI"
else
  CLI=(npx --yes "chart-color-audit@${INPUT_VERSION}")
fi

ARGS=()
if [ -n "${INPUT_COLORS:-}" ]; then
  ARGS+=(--colors "$INPUT_COLORS" --bg "${INPUT_BACKGROUND:-}")
else
  ARGS+=(--config "${INPUT_CONFIG:-chartaudit.config.json}")
fi
if [ -n "${INPUT_MODE:-}" ]; then
  ARGS+=(--mode "$INPUT_MODE")
fi

RESULT="${RUNNER_TEMP:-/tmp}/chart-color-audit-result.json"
ARGS+=(--format text --report "json=$RESULT" --report github=-)
if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  ARGS+=(--report "markdown=$GITHUB_STEP_SUMMARY")
fi
if [ -n "${INPUT_SARIF:-}" ]; then
  mkdir -p "$(dirname "$INPUT_SARIF")"
  ARGS+=(--report "sarif=$INPUT_SARIF")
fi

"${CLI[@]}" "${ARGS[@]}"
code=$?
# 0 pass, 1 findings, anything else is a usage or input error already printed.
if [ "$code" -ne 0 ] && [ "$code" -ne 1 ]; then
  exit "$code"
fi

node "$GITHUB_ACTION_PATH/action/summary.mjs" "$RESULT" || exit 2
if [ -n "${INPUT_SARIF:-}" ] && [ -n "${GITHUB_OUTPUT:-}" ]; then
  echo "sarif-file=$(cd "$(dirname "$INPUT_SARIF")" && pwd)/$(basename "$INPUT_SARIF")" >> "$GITHUB_OUTPUT"
fi

if [ "$code" -eq 1 ] && [ "${INPUT_FAIL:-true}" = "false" ]; then
  echo "Findings reported. fail-on-findings is false, so the job continues."
  exit 0
fi
exit "$code"
