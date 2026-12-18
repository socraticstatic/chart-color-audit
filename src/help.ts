/** The CLI's --help text. Its own module so tests can read it without starting the CLI. */
export const HELP = `chart-color-audit: accessibility audit for chart color palettes

USAGE
  chart-color-audit --colors "#4E79A7,#F28E2B,#E15759" --bg "#fff"   zero-config audit
  chart-color-audit [--config chartaudit.config.json]                CI mode (config file)
  chart-color-audit init [--tokens <file>] [--write]                propose a config from your CSS
  chart-color-audit mcp                                              start the MCP server

OPTIONS
  --colors <list>   comma-separated palette colors (any CSS color syntax)
  --bg <color>      background the marks render on
  --mode <mode>     perceptual (default) | redundant-encodings | strict
  --config <path>   config file path (default ./chartaudit.config.json)
  --format <f>      stdout format: text (default) | json | markdown | sarif | github | svg
  --json            same as --format json
  --report <f>=<p>  also write format f to path p (- for stdout); repeatable.
                    With --report and no --format, stdout gets only reports sent to -
  --svg <file>      audit fills (or strokes) declared in an SVG chart
  --gray <policy>   advisory (default) | strict | print. print and strict hard-fail grayscale
  --marks <kind>    line | point | bar | area. With the chart context flags below
  --labeled         a label names the series: under 3:1 warns instead of failing
  --outlined        the mark has a stroke that carries the boundary
  --table           the data is also in a table: under 3:1 warns on any mark
  --adjacent        series touch (pie slices, unstroked stacks): pairs need 3:1
  --grid <color>    gridline or axis color, checked against each series
  --label <color>   text drawn on the marks, checked against each series
  --locked <slots>  1-based slots a suggestion must not move, comma-separated
  --scheme <s>      light (default) | dark. Chooses light-dark()
  --fail-on <bar>   fail (default): warnings exit 0. warn: warnings exit 3
  --color           color the text report (default: on a terminal, unless NO_COLOR)
  --no-color        never color it
  --help            this text
  --version         package version

CHECKS
  Pairwise OKLab dE separation under normal vision + deutan/protan/tritan
  (published Machado 2009 matrices, applied in linear RGB) + grayscale
  (photopic Rec. 709 luminance, advisory unless --gray strict), and
  WCAG 2.2 non-text contrast vs. the background.
  Exit 0 when the audit passes or only warns. Exit 1 on a hard failure.
  Exit 2 on bad input. Exit 3 on warnings only when --fail-on warn is set.`;
