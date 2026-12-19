# Bike shop deals banner monitor

Checks one page per selected shop, without following links or rendering JavaScript.  
shops selects built-in targets; omit it to check all targets. targets optionally replaces the presets with an object keyed by shop name, each containing url and selector.  
First observations produce BASELINE records; later observations produce UNCHANGED or CHANGED records.  
Changing a target URL or selector establishes a new baseline instead of reporting a site change.  
stateStoreName defaults to bike-deals-monitor, a named Apify key-value store shared across runs. Use a distinct name for independent monitors and do not overlap runs against the same store.  
State advances only after all targets and dataset writes succeed. Missing or empty selectors and HTTP failures fail the run; failed checks never erase baselines.  
Built-in selectors can become outdated. Override targets when shop markup changes.  
Bike24 may return an Akamai challenge instead of its homepage; this HTTP-only monitor cannot complete browser challenges, and changing selectors will not resolve that block.  
This monitors banner changes, not individual product prices, and does not send notifications or schedule itself.

## Dataset fields

* **shop** `string` — Configured shop name.
* **url** `string` — Monitored page URL.
* **selector** `string` — CSS selector used to locate banner regions.
* **status** `string` — Comparison with the previous successful check for the same URL and selector.
* **checkedAt** `string` — Time of this check in UTC.
* **previousCheckedAt** `string | null` — Time of the previous check, or null on a new baseline.
* **previousHash** `string | null` — Previous snapshot hash, or null on a new baseline.
* **contentHash** `string` — Hash of the current banner snapshot.
* **snapshot** `array` — Text, links and images grouped by matching banner region.