Fixtures the fake registry serves, laid out as a `bynk registry` directory:
`config.json`, `index/<org>/<package>` (index files) and `dl/<hex>` (archives).
Slice 1 adds packages built and signed by `bynk registry` and `bynk publish`, so
the UI's archive parsing and signature checks agree with the CLI byte for byte.
