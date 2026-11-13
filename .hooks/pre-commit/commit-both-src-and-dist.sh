# Inspired by @fnesveda's package_json_check

#!/bin/bash

# A hook to verify that you're not committing package-lock.json files
# without also committing a package.json file, or vice-versa.


# Get the revision we should diff against
if git rev-parse --verify HEAD >/dev/null 2>&1
then
    # There are some commits already, diff against HEAD
    DIFF_AGAINST=HEAD
else
    # Initial commit, diff against an empty tree object
    DIFF_AGAINST=$(git hash-object -t tree /dev/null)
fi

# The check is successful at first
CHECK_STATUS=0

# Get the folders which should be checked (they contain package.json in them)
CHECKED_FOLDERS=$(ls src/*/package.json | sed 's/package.json//g')

# Check each folder if it has package.json or package-lock.json staged, and take action
for FOLDER in $CHECKED_FOLDERS; do
    pushd "${FOLDER}" > /dev/null

    # Check the folder only if it doesn't have package-lock.json in its .gitignore
    if ! grep -qs '^package-lock.json' .gitignore; then
        # Check if package.json and package-lock.json were modified in that directory
        MODIFIED_FILES=$(git diff --cached --name-only --diff-filter=ACMR --relative ${DIFF_AGAINST} -- "./package.json" "./package-lock.json")

        echo "${MODIFIED_FILES}" | grep -q 'package.json'
        PACKAGE_JSON_MODIFIED=$?

        echo "${MODIFIED_FILES}" | grep -q 'package-lock.json'
        PACKAGE_LOCK_JSON_MODIFIED=$?

        if [ $PACKAGE_LOCK_JSON_MODIFIED -ne $PACKAGE_JSON_MODIFIED ]; then
            CHECK_STATUS=1
            if [ $PACKAGE_LOCK_JSON_MODIFIED -eq 0 ]; then
                echo "The folder ${FOLDER} has \"package-lock.json\" staged for commit, but not \"package.json\"."
            else
                echo "The folder ${FOLDER} has \"package.json\" staged for commit, but not \"package-lock.json\"."
            fi
        fi
    fi

    popd > /dev/null
done

# If the check failed, fail the whole script
if [ $CHECK_STATUS -ne 0 ]; then
    echo "You are commiting a \"package-lock.json\" file without changing a \"package.json\" file, or vice-versa."
    echo "This is generally not a good idea, as it just leads to merge conflicts."
    exit 1
fi
