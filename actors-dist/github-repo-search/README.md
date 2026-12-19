# GitHub repository search

Uses GitHub's repository search API, sorted by descending stars.  
Searches successive overlapping star ranges to go beyond the API's 1,000-result cap.  
Repository IDs are deduplicated across pages, star ranges, and queries.  
More than 1,000 matches at one star count can still be truncated; warnings and SEARCH_SUMMARY report this.  
GitHub's incomplete_results flag also marks the search incomplete.  
Supply a GitHub token for higher rate limits. Authentication and permission failures stop the run.

## Dataset fields

* **id** `number` — Numeric GitHub repository ID.
* **owner** `string` — Login of the owning account or organization.
* **name** `string` — Repository name without the owner.
* **url** `string` — Repository page URL.
* **fork** `boolean` (optional) — Whether the repository is a fork.
* **description** `string | null` (optional) — Repository description.
* **homepage** `string | null` (optional) — Project homepage URL.
* **size** `number` (optional) — Repository size in KiB.
* **stars** `number` — Number of stargazers.
* **open_issues** `number` (optional) — Open issues and pull requests combined.
* **forks** `number` (optional) — Number of forks.
* **language** `string | null` (optional) — Primary programming language.
* **archived** `boolean` (optional) — Whether the owner archived the repository.
* **disabled** `boolean` (optional) — Whether GitHub disabled the repository.
* **created_at** `string` (optional) — Repository creation time.
* **updated_at** `string` (optional) — Last repository update time.
* **pushed_at** `string | null` (optional) — Time of the most recent push.