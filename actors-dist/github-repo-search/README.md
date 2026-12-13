# GitHub repository search

Uses GitHub's repository search API, sorted by descending stars.  
Searches successive overlapping star ranges to go beyond the API's 1,000-result cap.  
Repository IDs are deduplicated across pages, star ranges, and queries.  
More than 1,000 matches at one star count can still be truncated; warnings and SEARCH_SUMMARY report this.  
GitHub's incomplete_results flag also marks the search incomplete.  
Supply a GitHub token for higher rate limits. Authentication and permission failures stop the run.

## Output example

* **id** `number`
* **owner** `string`
* **name** `string`
* **url** `string`
* **fork** `boolean`
* **description** `string`
* **homepage** `string`
* **size** `number`
* **stars** `number`
* **open_issues** `number`
* **forks** `number`
* **language** `string`
* **archived** `boolean`
* **disabled** `boolean`
* **created_at** `string`
* **updated_at** `string`
* **pushed_at** `string`