# Before making the repository public

1. Select the repository-wide license and stage it with the intended release files.
2. Review the index with `git diff --cached --stat` and `git diff --cached`.
3. Run `npm run check:public-release` from the repository root in a full Git checkout.
   The command checks the index for required fixtures, environment files, symlinks,
   and known credential patterns. It also checks credential patterns in blobs
   reachable from `HEAD`, without printing matched values.
4. Review the intended branch history and run the development checks in
   [CONTRIBUTING.md](CONTRIBUTING.md). The release check is not an exhaustive
   secrets audit. Rotate any credentials that were exposed; deleting a file in
   a new commit does not remove its earlier versions.
5. Publish only the intended branch. Do not mirror the repository or share its
   `.git` directory; local checkpoint refs are outside the check.

The preflight's offline regression suite uses temporary Git repositories and a
synthetic license. It does not publish this repository or select release terms.
Run it with Python 3.11 or newer:

```sh
python3 -m unittest discover -s scripts -p 'test_check_public_release.py' -v
```
