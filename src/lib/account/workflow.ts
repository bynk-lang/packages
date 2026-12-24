import type { TrustedPublisher } from "./api";

/**
 * A GitHub Actions workflow that publishes as `publisher`, with no stored
 * secret: the job's OIDC token is exchanged for a publish token that lasts 15
 * minutes (bynk-lang/registry, "Trusted publishing").
 */
export function publishWorkflow(registry: string, org: string, publisher: Pick<TrustedPublisher, "environment">): string {
  // JSON strings are YAML strings, so a name can't break out of its line.
  const environment = publisher.environment === null ? "" : `    environment: ${JSON.stringify(publisher.environment)}\n`;
  return `name: Publish
on:
  push:
    tags: ["v*"]
jobs:
  publish:
    runs-on: ubuntu-latest
${environment}    permissions:
      id-token: write
      contents: read
    steps:
      - uses: actions/checkout@v7
      - uses: bynk-lang/setup-bynk@v2
      - name: Publish
        run: |
          oidc=$(curl -sSf -H "Authorization: bearer $ACTIONS_ID_TOKEN_REQUEST_TOKEN" \\
            "$ACTIONS_ID_TOKEN_REQUEST_URL&audience=bynk-registry" | jq -r .value)
          token=$(curl -sSf -X POST ${new URL("/_/account/trusted/exchange", registry)} \\
            -H "authorization: Bearer $oidc" -H 'content-type: application/json' \\
            -d '{"org":"${org}"}' | jq -r .token)
          BYNK_REGISTRY_BYNK_TOKEN="$token" bynk publish
`;
}
